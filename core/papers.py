"""自测 mock papers: sites/<subject>/papers/<term>[/<edition>]/<id>.json (format and checks: tools/papers.py).

/papers/<id> (Chinese app) shows a paper to accounts holding its subject and term: answered online (the page gets
the items without answers; /api/papers/<id>/submit grades them on the server, keeps the attempt in paper_attempts
and returns every answer and explanation) or printed (?print=paper, ?print=answers for the key). 简答 and 作文 are
scored by the student against the reference answer (/api/papers/attempts/<id>/self).
"""

import json, re, time, unicodedata
from fractions import Fraction
from pathlib import Path
from flask import abort, jsonify, redirect, render_template, request, url_for
from . import account_store as store, accounts
from .app import GRADES, admin_signed_in, db, json_body, json_fail as fail, limited

ROOT = Path(__file__).resolve().parent.parent
SUBJECTS = {"chinese": "语文", "math": "数学", "english": "英语"}
EDITIONS = {"bsd": "北师大版", "rj": "人教版"}
KIND_ORDER = {"unit": 0, "mid": 1, "final": 2}
KIND_NAMES = {"unit": "单元卷", "mid": "期中卷", "final": "期末卷"}
AUTO = ("choice", "judge", "fill", "calc")
# Off: only a signed-in admin sees the papers (portal cards and pages), to review them in place before they go online.
LIVE = True
_cache = {"stamp": None, "papers": {}}


def _stamp():
    files = sorted(p for s in SUBJECTS for p in (ROOT / "sites" / s / "papers").rglob("*.json"))
    return files, tuple((str(p), p.stat().st_mtime) for p in files)


def all_papers():
    """id -> paper (parsed JSON), re-read when a file changes."""
    files, stamp = _stamp()
    if stamp != _cache["stamp"]:
        found = {}
        for path in files:
            paper = json.loads(path.read_text(encoding="utf-8"))
            found[paper["id"]] = paper
        _cache.update(stamp=stamp, papers=found)
    return _cache["papers"]


def unit_key(unit):
    """Sort key of a unit: 1, 2 … or U1 / M1-M2 by their first number."""
    m = re.search(r"\d+", str(unit or ""))
    return int(m.group()) if m else 0


def label(paper):
    if paper["kind"] == "unit":
        return paper.get("unitName") or f"第{paper['unit']}单元"
    return KIND_NAMES[paper["kind"]].replace("卷", "")


def visible():
    return LIVE or admin_signed_in()


def for_term(grade, acct, edition):
    """{subject: [paper summaries]} of one term (math: one edition), with the account's best and last score."""
    out = {s: [] for s in SUBJECTS}
    if not visible():
        return out
    best = {}
    if acct:
        for pid, score, total, at in db().execute(
            "SELECT paper_id,score,total,created_at FROM paper_attempts WHERE account_id=? ORDER BY id", (acct["id"],)
        ):
            b = best.setdefault(pid, {"best": score, "last": score, "total": total, "count": 0})
            b.update(best=max(b["best"], score), last=score, count=b["count"] + 1)
    for p in all_papers().values():
        if p["term"] != grade or (p["subject"] == "math" and p.get("edition") != edition):
            continue
        out[p["subject"]].append(
            {
                "id": p["id"],
                "kind": p["kind"],
                "kind_name": KIND_NAMES[p["kind"]],
                "label": label(p),
                "title": p["title"],
                "minutes": p["minutes"],
                "score": best.get(p["id"]),
            }
        )
    for papers in out.values():
        papers.sort(key=lambda x: (KIND_ORDER[x["kind"]], unit_key(all_papers()[x["id"]].get("unit"))))
    return out


def allowed(paper, acct):
    if not LIVE:
        return admin_signed_in()
    return bool(acct) and paper["term"] in accounts.terms(acct, paper["subject"])


def public_item(it):
    """An item as the answering page sees it: no answers, references or explanations."""
    keep = ("id", "type", "score", "prompt", "text", "options", "unit", "audio", "figure", "requirement")
    out = {k: it[k] for k in keep if k in it}
    if it["type"] == "fill":
        out["blanks"] = len(it["answers"])
    return out


def public_paper(paper):
    return {
        "id": paper["id"],
        "sections": [
            {k: sec[k] for k in ("title", "instruction", "passage") if sec.get(k)} | {"items": [public_item(i) for i in sec["items"]]}
            for sec in paper["sections"]
        ],
    }


HALF = str.maketrans("０１２３４５６７８９．／－＋（）：，。", "0123456789./-+():,.")


def norm(text):
    """What counts as the same written answer: width, spaces, case and trailing punctuation do not matter."""
    text = unicodedata.normalize("NFKC", str(text)).translate(HALF).strip()
    text = re.sub(r"^(-?\d+)\s+(\d+/\d+)$", r"\1又\2", text)  # a mixed number typed with a space: 1 1/2
    text = re.sub(r"\s+", "", text).lower()
    return text.rstrip("。.!！?？;；,，")


def number(text):
    try:
        if re.fullmatch(r"-?\d+(\.\d+)?", text):
            return Fraction(text)
        m = re.fullmatch(r"(-?\d+)/(\d+)", text)
        if m and int(m.group(2)):
            return Fraction(int(m.group(1)), int(m.group(2)))
        m = re.fullmatch(r"(-?)(\d+)又(\d+)/(\d+)", text)  # 带分数 2又1/3
        if m and int(m.group(4)):
            value = int(m.group(2)) + Fraction(int(m.group(3)), int(m.group(4)))
            return -value if m.group(1) else value
        return None
    except (ValueError, ZeroDivisionError):
        return None


def same(given, accepted):
    g = norm(given)
    if not g:
        return False
    for a in accepted:
        a = norm(a)
        if g == a:
            return True
        ng, na = number(g), number(a)
        if ng is not None and na is not None and ng == na:
            return True
    return False


def grade_item(it, answer):
    """(points, right) for one auto-graded item; fill items earn their share per right blank."""
    t = it["type"]
    if t == "choice":
        ok = answer == it["answer"]
        return (it["score"] if ok else 0), ok
    if t == "judge":
        ok = answer is it["answer"]
        return (it["score"] if ok else 0), ok
    if t == "fill":
        given = answer if isinstance(answer, list) else []
        right = [i < len(given) and isinstance(given[i], str) and same(given[i], acc) for i, acc in enumerate(it["answers"])]
        share = it["score"] / len(it["answers"])
        return round(share * sum(right), 2), all(right)
    if t == "calc":
        ok = isinstance(answer, str) and same(answer.replace(it.get("unit") or "\0", ""), it["answers"])
        return (it["score"] if ok else 0), ok
    return 0, None


def items(paper):
    return [it for sec in paper["sections"] for it in sec["items"]]


def result_payload(paper, answers, selfs=None):
    """Per item: the answer given, right or not, points, the key and explanation; plus the totals."""
    selfs = selfs or {}
    out, auto, total = [], 0, 0
    for it in items(paper):
        given = answers.get(it["id"])
        if it["type"] in AUTO:
            pts, ok = grade_item(it, given)
            auto += pts
        else:
            raw = selfs.get(it["id"])
            pts = max(0, min(it["score"], raw)) if isinstance(raw, (int, float)) else 0
            ok = None
        total += pts
        out.append(
            {
                "id": it["id"],
                "points": pts,
                "right": ok,
                "answer": it.get("answer"),
                "answers": it.get("answers"),
                "reference": it.get("reference"),
                "points_hint": it.get("points"),
                "explanation": it.get("explanation", ""),
            }
        )
    return {"items": out, "auto": round(auto, 2), "score": round(total, 2), "total": paper["total"]}


def blanks(text, answers=None):
    """A fill item's text for print: each [n] becomes a line to write on, or (answer key) the first accepted answer."""
    from markupsafe import Markup, escape

    def one(m):
        i = int(m.group(1))
        if answers is not None and i < len(answers):
            return f'<u class="filled">{escape(answers[i][0])}</u>'
        return '<span class="blank"></span>'

    return Markup(re.sub(r"\[(\d+)\]", one, str(escape(text))))


def register(app):
    app.jinja_env.filters["blanks"] = blanks
    @app.get("/papers/<pid>")
    def paper_page(pid):
        paper = all_papers().get(pid)
        if not paper or not visible():
            abort(404)
        acct = accounts.current_account()
        if not allowed(paper, acct):
            return render_template("denied.html"), 403
        mode = request.args.get("print")
        meta = {
            "subject": SUBJECTS[paper["subject"]],
            "term": GRADES[paper["term"]],
            "edition": EDITIONS.get(paper.get("edition")),
        }
        if mode in ("paper", "answers"):
            return render_template("paper_print.html", paper=paper, meta=meta, answers=mode == "answers")
        last = acct and db().execute(
            "SELECT * FROM paper_attempts WHERE account_id=? AND paper_id=? ORDER BY id DESC LIMIT 1", (acct["id"], pid)
        ).fetchone()
        return render_template(
            "paper.html",
            paper=paper,
            meta=meta,
            data=public_paper(paper),
            audio_root="/english/static/audio/",
            can_submit=bool(acct),
            last=last and {"id": last["id"], "score": last["score"], "total": last["total"]},
        )

    @app.post("/api/papers/<pid>/submit")
    def paper_submit(pid):
        paper = all_papers().get(pid)
        acct = accounts.current_account()
        if not paper or not acct or not allowed(paper, acct):
            return fail("没有这张试卷的权限", 403)
        if limited("paper_submit", 60, 600):
            return fail("交卷太频繁了，请稍后再试", 429)
        answers = json_body().get("answers")
        if not isinstance(answers, dict):
            return fail("答案格式不正确")
        ids = {it["id"] for it in items(paper)}
        answers = {k: v for k, v in answers.items() if k in ids and isinstance(v, (str, bool, list)) and len(json.dumps(v)) < 2000}
        result = result_payload(paper, answers)
        cur = db().execute(
            "INSERT INTO paper_attempts(account_id,paper_id,score,total,auto_score,answers,created_at) VALUES(?,?,?,?,?,?,?)",
            (acct["id"], pid, result["score"], paper["total"], result["auto"], json.dumps(answers, ensure_ascii=False), int(time.time())),
        )
        db().commit()
        return jsonify(**result, attempt=cur.lastrowid)

    @app.post("/api/papers/attempts/<int:aid>/self")
    def paper_self(aid):
        acct = accounts.current_account()
        row = acct and db().execute("SELECT * FROM paper_attempts WHERE id=? AND account_id=?", (aid, acct["id"])).fetchone()
        paper = row and all_papers().get(row["paper_id"])
        if not paper:
            return fail("找不到这次作答", 404)
        scores = json_body().get("scores")
        if not isinstance(scores, dict):
            return fail("分数格式不正确")
        selfs = {k: float(v) for k, v in scores.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}
        result = result_payload(paper, json.loads(row["answers"]), selfs)
        db().execute("UPDATE paper_attempts SET score=? WHERE id=?", (result["score"], aid))
        db().commit()
        return jsonify(**result, attempt=aid)
