"""测试 papers: sites/<subject>/papers/<term>[/<edition>]/<id>.json (format and checks: tools/papers.py).

Papers are fixed: every term has one paper per unit, three 期中 papers and five 期末 papers (`set` 1-3 / 1-5), each with
its own questions. /papers/<id> (Chinese app) shows an account holding the paper's subject and term a copy of it kept in
paper_draws (core/paper_bank.py), so an attempt is marked against exactly what was shown. The page gets the items
without answers. Choice and judge are clicked; 填空, 计算 and 简答 are written by hand on the screen
(or typed, if the student switches to the keyboard); 写作 is written on paper and photographed.

/api/papers/<id>/submit takes the answers (multipart: JSON "answers", a PNG per handwritten answer "ink:<item>" or
"ink:<item>:<blank>", photos "photo:<item>") and makes a paper_attempts row. Clicked and typed 填空 / 计算 answers are
graded at once; when nothing else is left the attempt is done. Otherwise it is 'queued' and the essay worker
(core/paper_grading.py) reads the handwriting, grades 简答 and English writing with a model, waits for a Chinese 写作
graded as an essay (core/essay/solo.py, scope "paper"), and writes the red-pen marks. /papers/attempts/<id> shows the
marked paper (polling while it is graded); ?print=1 is the same for printing or saving as PDF (导出试卷).
?print=paper / ?print=answers print the paper blank or with its key. Pages speak of 老师 marking, never "AI".
"""

import io, json, re, shutil, time, unicodedata
from fractions import Fraction
from pathlib import Path
from flask import abort, jsonify, redirect, render_template, request, send_file, url_for
from . import accounts, paper_bank
from .app import GRADES, admin_signed_in, data_dir, db, json_fail as fail, limited

ROOT = Path(__file__).resolve().parent.parent
SUBJECTS = {"chinese": "语文", "math": "数学", "english": "英语"}
EDITIONS = {"bsd": "北师大版", "rj": "人教版"}
KIND_ORDER = {"unit": 0, "mid": 1, "final": 2}
KIND_NAMES = {"unit": "单元卷", "mid": "期中卷", "final": "期末卷"}
CLICK = ("choice", "judge")
INK = ("fill", "calc", "short")
INK_BYTES = 400 * 1024
INK_FILES = 160
UPLOAD_BYTES = 40 * 1024 * 1024
DRAW_HOURS = 24  # an unfinished draw is shown again (same items) for this long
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
    return KIND_NAMES[paper["kind"]].replace("卷", "") + f"（{'一二三四五'[paper.get('set', 1) - 1]}）"


def title_of(paper):
    """The paper's title as pages show it: 自测卷 is now 测试卷."""
    return paper["title"].replace("自测", "测试")


def young(paper):
    """一、二年级: bigger type and room for pinyin over the characters."""
    return paper["term"][1] in "12" and paper.get("layout") == "exam"


def visible():
    return LIVE or admin_signed_in()


def for_term(grade, acct, edition):
    """{subject: [paper summaries]} of one term (math: one edition), with the account's best and last score."""
    out = {s: [] for s in SUBJECTS}
    if not visible():
        return out
    best = {}
    if acct:
        for pid, score, total, status in db().execute(
            "SELECT paper_id,score,total,status FROM paper_attempts WHERE account_id=? ORDER BY id", (acct["id"],)
        ):
            b = best.setdefault(pid, {"best": None, "last": None, "total": total, "count": 0, "grading": False})
            if status == "done":
                b.update(best=score if b["best"] is None else max(b["best"], score), last=score, count=b["count"] + 1)
            b["grading"] = status in ("queued", "grading")
    for p in all_papers().values():
        if p["term"] != grade or (p["subject"] == "math" and p.get("edition") != edition):
            continue
        out[p["subject"]].append(
            {
                "id": p["id"],
                "kind": p["kind"],
                "kind_name": KIND_NAMES[p["kind"]],
                "label": label(p),
                "title": title_of(p),
                "minutes": p["minutes"],
                "score": best.get(p["id"]),
            }
        )
    for papers in out.values():
        papers.sort(key=lambda x: (KIND_ORDER[x["kind"]], unit_key(all_papers()[x["id"]].get("unit")), all_papers()[x["id"]].get("set", 1)))
    return out


def allowed(paper, acct):
    if not LIVE:
        return admin_signed_in()
    return bool(acct) and paper["term"] in accounts.terms(acct, paper["subject"])


def public_item(it):
    """An item as the answering page sees it: no answers, references or explanations."""
    keep = ("id", "type", "score", "prompt", "text", "options", "unit", "audio", "figure", "requirement") + EXAM_KEYS
    out = {k: it[k] for k in keep if k in it}
    if it["type"] == "fill":
        out["blanks"] = len(it["answers"])
        if it.get("blank") == "grid":
            out["boxes"] = [len(a[0]) for a in it["answers"]]
    return out


def public_paper(pid, body):
    return {
        "id": pid,
        "layout": body.get("layout"),
        "sections": [
            {k: sec[k] for k in paper_bank.SECTION_KEYS if sec.get(k)} | {"items": [public_item(i) for i in sec["items"]]}
            for sec in body["sections"]
        ],
    }


# ---- exam layout (语文, like a printed 检测卷): numbered questions across the paper, parts (1)(2), boxes and tables ----
EXAM_KEYS = ("no", "stem", "sub", "bank", "table", "blank", "lines", "grid", "left", "right")
NUMERALS = "一二三四五六七八九十"
DOT = re.compile(r"\{([^{}\n]{1,4})\}")


RUBY = re.compile(r"\{([^{}|\n]+)\|([^{}\n]+)\}")
HAN = re.compile(r"[\u3400-\u9fff]")
EMOJI = re.compile(r"([\U0001F300-\U0001FAFF\u2600-\u27BF][\uFE0F\u200D\U0001F300-\U0001FAFF]*)")
BLANK = re.compile(r"\[(\d+)(?:\|([^\]\n]+))?\]")  # [0] or, with pinyin over it, [0|shān shuǐ]


def _ruby(m):
    """{汉字|hàn zì}: pinyin over each character (over the whole run when the counts differ)."""
    base, syl = m[1], m[2].split()
    if sum(1 for c in base if HAN.match(c)) != len(syl):
        return f"<ruby>{base}<rt>{m[2]}</rt></ruby>"
    it = iter(syl)
    return "".join(f"<ruby>{c}<rt>{next(it)}</rt></ruby>" if HAN.match(c) else c for c in base)


def rich(text):
    """Escaped text with {汉字|hàn zì} as pinyin over the characters, {字} as a 加点字 (a dot under it), pictures
    (emoji) drawn large and line breaks kept."""
    from markupsafe import Markup, escape

    out = RUBY.sub(_ruby, str(escape(text or "")))
    out = DOT.sub(r'<span class="dot">\1</span>', out)
    out = EMOJI.sub(r'<span class="pic">\1</span>', out)
    return Markup(out.replace("\n", "<br>"))


def plain(text):
    """Text without the {字} / {汉字|pinyin} marks, for places that show plain text."""
    return DOT.sub(r"\1", RUBY.sub(r"\1", text or ""))


def heading(sec):
    """The 大题 a section belongs to: its group ("四、阅读理解") or its own title."""
    return sec.get("group") or sec["title"]


def exam_sections(body, marks=None, young=False):
    """The sections as the exam layout shows them: each with its questions ({no, stem, score, items, bare}), its
    score, and on the first section of a group the group's heading and score. bare (一、二年级): the section is one
    question without a stem, its title says what to do, so the question is shown without a number line."""
    marks = marks or {}
    out, groups = [], {}
    for sec in body["sections"]:
        qs = []
        for it in sec["items"]:
            if qs and it.get("no") is not None and qs[-1]["no"] == it.get("no"):
                qs[-1]["items"].append(it)
            else:
                qs.append({"no": it.get("no"), "stem": it.get("stem"), "items": [it]})
        for q in qs:
            q["score"] = sum(i["score"] for i in q["items"])
            q["bare"] = young and len(qs) == 1 and not q["stem"]
        score = sum(q["score"] for q in qs)
        g = groups.setdefault(heading(sec), {"score": 0, "got": 0})
        g["score"] += score
        g["got"] += sum((marks.get(i["id"]) or {}).get("points") or 0 for q in qs for i in q["items"])
        out.append(dict(sec, questions=qs, score=score, group_head=sec.get("group") if sec.get("group") and (not out or out[-1].get("group") != sec["group"]) else None))
    for sec in out:
        if sec["group_head"]:
            sec["group_score"] = groups[sec["group"]]["score"]
    table = [{"label": h.split("、")[0] if "、" in h else str(n + 1), "score": g["score"], "got": round(g["got"], 1)} for n, (h, g) in enumerate(groups.items())]
    return out, table


def key_of(it):
    """An item's answer as the answer sheet prints it."""
    t = it["type"]
    if t == "choice":
        return "ABCD"[it["options"].index(it["answer"])] if it["answer"] in it["options"] else str(it["answer"])
    if t == "judge":
        return "√" if it["answer"] else "×"
    if t == "fill":
        return "　".join(a[0] for a in it["answers"])
    if t == "calc":
        return it["answers"][0] + (it.get("unit") or "")
    if t == "short":
        return it.get("reference") or ""
    if t == "match":
        return "；".join(f"{plain(l)}—{plain(a)}" for l, a in zip(it["left"], it["answer"]))
    return it.get("reference") or "略"


HALF = str.maketrans("０１２３４５６７８９．／－＋（）：，。", "0123456789./-+():,.")


def norm(text):
    """What counts as the same written answer: width, spaces, case and trailing punctuation do not matter."""
    text = unicodedata.normalize("NFKC", str(text)).translate(HALF).strip()
    text = re.sub(r"^(-?\d+)\s+(\d+/\d+)$", r"\1又\2", text)  # a mixed number typed with a space: 1 1/2
    text = re.sub(r"\s+", "", text).lower()
    stripped = text.rstrip("。.!！?？;；,，")
    return stripped or text  # a punctuation answer (标点) is the mark itself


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


def items(body):
    return [it for sec in body["sections"] for it in sec["items"]]


def strip_unit(text, unit):
    return text.replace(unit, "") if unit else text


# ---- draws ----
def new_draw(acct, paper):
    body = paper_bank.draw(paper)
    cur = db().execute(
        "INSERT INTO paper_draws(account_id,paper_id,body,created_at) VALUES(?,?,?,?)",
        (acct["id"] if acct else 0, paper["id"], json.dumps(body, ensure_ascii=False), int(time.time())),
    )
    db().commit()
    return cur.lastrowid, body


def current_draw(acct, paper, fresh=False):
    """(draw id, body): the account's unfinished draw of this paper from the last DRAW_HOURS, or a new one."""
    if acct and not fresh:
        row = db().execute(
            "SELECT id,body FROM paper_draws WHERE account_id=? AND paper_id=? AND attempt_id IS NULL AND created_at>? ORDER BY id DESC LIMIT 1",
            (acct["id"], paper["id"], int(time.time()) - DRAW_HOURS * 3600),
        ).fetchone()
        if row:
            return row["id"], json.loads(row["body"])
    return new_draw(acct, paper)


# ---- grading what needs no model ----
def ink_dir(aid):
    path = data_dir() / "paper-ink" / str(aid)
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    return path


def mark_click(it, answer):
    if it["type"] == "choice":
        ok = isinstance(answer, str) and answer == it["answer"]
    else:
        ok = isinstance(answer, bool) and answer is it["answer"]
    return {"right": ok, "points": it["score"] if ok else 0, "given": answer, "how": "click"}


def first_marks(body, answers, inks, photos):
    """Per item, what can be marked now; items still waiting for the teacher (the worker) have "pending": True.
    inks: set of "item" / "item:k" names with a handwriting image; photos: {item: count}."""
    out = {}
    for it in items(body):
        iid, t = it["id"], it["type"]
        given = answers.get(iid)
        if t in CLICK:
            out[iid] = mark_click(it, given) if given is not None else {"right": False, "points": 0, "given": None, "how": "empty"}
        elif t == "match":  # 连线: the right-hand item picked for each left-hand one
            picked = given if isinstance(given, list) else []
            pairs = [{"given": picked[k] if k < len(picked) and isinstance(picked[k], str) else None} for k in range(len(it["left"]))]
            for k, pr in enumerate(pairs):
                pr["right"] = pr["given"] == it["answer"][k]
            got = sum(pr["right"] for pr in pairs)
            how = "click" if any(pr["given"] for pr in pairs) else "empty"
            out[iid] = {"pairs": pairs, "right": got == len(pairs), "points": round(it["score"] * got / len(pairs), 2), "how": how}
        elif t == "fill":
            typed = given if isinstance(given, list) else []
            blanks = []
            for k, acc in enumerate(it["answers"]):
                if f"{iid}:{k}" in inks:
                    blanks.append({"ink": f"{iid}:{k}", "pending": True})
                elif k < len(typed) and isinstance(typed[k], str) and typed[k].strip():
                    ok = same(typed[k], acc)
                    if not ok and body.get("layout") == "exam":  # many 语文 blanks have more right answers than the key lists: the teacher decides
                        blanks.append({"read": typed[k].strip()[:60], "pending": True, "how": "typed"})
                    else:
                        blanks.append({"read": typed[k].strip()[:60], "right": ok, "how": "typed"})
                else:
                    blanks.append({"read": "", "right": False, "how": "empty"})
            out[iid] = {"blanks": blanks, "pending": any(b.get("pending") for b in blanks)}
        elif t == "calc":
            if iid in inks:
                out[iid] = {"ink": iid, "pending": True}
            elif isinstance(given, str) and given.strip():
                ok = same(strip_unit(given, it.get("unit")), it["answers"])
                out[iid] = {"read": given.strip()[:80], "right": ok, "points": it["score"] if ok else 0, "how": "typed"}
            else:
                out[iid] = {"read": "", "right": False, "points": 0, "how": "empty"}
        elif t == "short":
            if iid in inks:
                out[iid] = {"ink": iid, "pending": True}
            elif isinstance(given, str) and given.strip():
                out[iid] = {"read": given.strip()[:600], "pending": True, "how": "typed"}
            else:
                out[iid] = {"read": "", "right": False, "points": 0, "how": "empty", "comment": "没有作答"}
        elif t == "writing":
            if photos.get(iid):
                out[iid] = {"photos": photos[iid], "pending": True}
            else:
                out[iid] = {"right": False, "points": 0, "how": "empty", "comment": "没有上传作文照片"}
        if t == "fill" and not out[iid]["pending"]:
            settle_fill(it, out[iid])
    return out


def settle_fill(it, mark):
    """A fill item's points once every blank is marked: its share per right blank."""
    share = it["score"] / len(it["answers"])
    mark["points"] = round(share * sum(1 for b in mark["blanks"] if b.get("right")), 2)
    mark["right"] = all(b.get("right") for b in mark["blanks"])
    mark["pending"] = False


def pending(marks):
    return [iid for iid, m in marks.items() if m.get("pending")]


def totals(body, marks):
    score = sum(m.get("points") or 0 for m in marks.values())
    return round(score, 2)


def summary(body, marks):
    """老师的总评: what went well and what to go over, from the marks (no model needed)."""
    lost = []
    right_sections = []
    for sec in body["sections"]:
        full = sum(it["score"] for it in sec["items"])
        got = sum(marks.get(it["id"], {}).get("points") or 0 for it in sec["items"])
        name = paper_bank.bare_title(sec["title"])
        if got >= full - 1e-6:
            right_sections.append(name)
        elif full:
            lost.append((full - got, name, sum(1 for it in sec["items"] if not marks.get(it["id"], {}).get("right"))))
    score = totals(body, marks)
    total = sum(it["score"] for it in items(body))
    rate = score / total if total else 0
    head = "真棒！" if rate >= 0.95 else "很不错！" if rate >= 0.85 else "有进步的空间，加油！" if rate >= 0.6 else "别灰心，把错题弄懂就是进步！"
    parts = [head]
    if right_sections:
        parts.append("「" + "」「".join(right_sections[:3]) + "」全对" + ("等" if len(right_sections) > 3 else "") + "。")
    lost.sort(reverse=True)
    if lost:
        parts.append("重点复习「" + "」「".join(name for _, name, _ in lost[:2]) + "」，先看红笔批注和解析，再把错题重做一遍。")
    return "".join(parts)


def finish(d, aid, body, marks, status="done"):
    score = totals(body, marks)
    result = {"items": marks, "summary": summary(body, marks) if status == "done" else ""}
    auto = round(sum(m.get("points") or 0 for m in marks.values() if m.get("how") in ("click", "typed")), 2)
    d.execute(
        "UPDATE paper_attempts SET score=?,auto_score=?,result=?,status=?,graded_at=? WHERE id=?",
        (score, auto, json.dumps(result, ensure_ascii=False), status, int(time.time()) if status == "done" else None, aid),
    )


# ---- requests ----
def read_inks(names):
    """The handwriting images uploaded: {name: PNG bytes}, checked to be small PNGs."""
    from PIL import Image, UnidentifiedImageError

    out = {}
    files = [(k, f) for k, f in request.files.items(multi=True) if k.startswith("ink:")]
    if len(files) > INK_FILES:
        raise ValueError("手写的答案太多了")
    for key, f in files:
        name = key[4:]
        if name not in names:
            continue
        data = f.read(INK_BYTES + 1)
        if len(data) > INK_BYTES:
            raise ValueError("有一处手写答案的图片太大了")
        try:
            img = Image.open(io.BytesIO(data))
            if img.format != "PNG" or img.width * img.height > 4_000_000:
                raise ValueError
        except (UnidentifiedImageError, OSError, ValueError):
            raise ValueError("手写答案的图片格式不对，请刷新后再试") from None
        out[name] = data
    return out


def read_item_photos(iid):
    from .essay import read_photos

    return read_photos(field=f"photo:{iid}")


def create_essay(acct, paper, it, photos, aid):
    """A Chinese 写作 item graded like an essay (core/essay/solo.py), outside the student's essay allowance."""
    from .essay import solo

    lid = accounts.site_license(acct)["id"]
    year, term = int(paper["term"][1]), int(paper["term"][-1])
    topic = {
        "title": re.sub(r"\s+", " ", it.get("prompt") or "我的作文")[:40],
        "genre": "",
        "intro": (it.get("prompt") or "")[:400],
        "requirement": (it.get("requirement") or "")[:400],
    }
    return solo.create_solo(year, topic, "", photos, license_id=lid, scope=f"paper:{aid}", trial=False)


def attempt_of(aid, acct):
    row = acct and db().execute("SELECT * FROM paper_attempts WHERE id=? AND account_id=?", (aid, acct["id"])).fetchone()
    if not row and admin_signed_in():
        row = db().execute("SELECT * FROM paper_attempts WHERE id=?", (aid,)).fetchone()
    return row


def blanks(text, answers=None, style=None, key=None):
    """A fill item's text for print: each [n] becomes a line to write on (style paren: brackets, grid: 田字格 boxes,
    one per character of the key), or (answer key) the first accepted answer; [n|pinyin] has the pinyin over it."""
    from markupsafe import Markup, escape

    def one(m):
        i = int(m.group(1))
        if answers is not None and i < len(answers):
            shown = f'<u class="filled">{escape(answers[i][0])}</u>'
        elif style == "grid":
            shown = '<span class="tzg">' + "<i></i>" * (len(key[i][0]) if key and i < len(key) else 2) + "</span>"
        elif style == "paren" or style is True:
            shown = '<span class="paren">（<i></i>）</span>'
        else:
            shown = '<span class="blank"></span>'
        return f'<span class="py-blank"><span class="py">{m.group(2)}</span>{shown}</span>' if m.group(2) else shown

    return Markup(BLANK.sub(one, str(rich(text))))


def marked_blanks(text, iid, mark, answers, ink_url):
    """A fill item's text on the marked paper: each [n] shows what was written (the handwriting or the typed text), a
    red ✓ or ✗ and, when wrong, the right answer in red."""
    from markupsafe import Markup, escape

    blanks_ = (mark or {}).get("blanks") or []

    def one(m):
        k = int(m.group(1))
        b = blanks_[k] if k < len(blanks_) else {}
        if b.get("ink"):
            shown = f'<img class="ink" src="{escape(ink_url(b["ink"]))}" alt="{escape(b.get("read") or "手写答案")}">'
        else:
            shown = escape(b.get("read") or "") or "&nbsp;&nbsp;&nbsp;&nbsp;"
        if b.get("pending"):
            out = f'<span class="mb">{shown}</span>'
            return f'<span class="py-blank"><span class="py">{m.group(2)}</span>{out}</span>' if m.group(2) else out
        tick = '<i class="rp ok">✓</i>' if b.get("right") else '<i class="rp no">✗</i>'
        fix = "" if b.get("right") or k >= len(answers) else f'<b class="rp fix">{escape(answers[k][0])}</b>'
        out = f'<span class="mb{" wrong" if not b.get("right") else ""}">{shown}{tick}</span>{fix}'
        return f'<span class="py-blank"><span class="py">{m.group(2)}</span>{out}</span>' if m.group(2) else out

    return Markup(BLANK.sub(one, str(rich(text))))


def register(app):
    app.jinja_env.filters["blanks"] = blanks
    app.jinja_env.filters["rich"] = rich
    app.jinja_env.globals["exam_sections"] = exam_sections
    app.jinja_env.globals["key_of"] = key_of
    app.jinja_env.globals["marked_blanks"] = marked_blanks

    def meta_of(paper):
        return {
            "subject": SUBJECTS[paper["subject"]],
            "term": GRADES[paper["term"]],
            "edition": EDITIONS.get(paper.get("edition")),
        }

    def home_of(paper):
        return f"/?s={paper['subject']}&grade={paper['term']}" + (f"&edition={paper['edition']}" if paper.get("edition") else "") + "&p=test"

    @app.get("/papers/<pid>")
    def paper_page(pid):
        paper = all_papers().get(pid)
        if not paper or not visible():
            abort(404)
        acct = accounts.current_account()
        if not allowed(paper, acct):
            return render_template("denied.html"), 403
        draw_id, body = current_draw(acct, paper)
        mode = request.args.get("print")
        shown = dict(paper, title=title_of(paper), sections=body["sections"])
        if mode in ("paper", "answers"):
            page = "paper_exam_print.html" if paper.get("layout") == "exam" else "paper_print.html"
            return render_template(page, paper=shown, meta=meta_of(paper), answers=mode == "answers", young=young(paper))
        last = acct and db().execute(
            "SELECT id,score,total,status FROM paper_attempts WHERE account_id=? AND paper_id=? ORDER BY id DESC LIMIT 1", (acct["id"], pid)
        ).fetchone()
        return render_template(
            "paper.html",
            paper=shown,
            meta=meta_of(paper),
            data=public_paper(pid, body),
            draw_id=draw_id,
            audio_root="/english/static/audio/",
            can_submit=bool(acct),
            young=young(paper),
            home=home_of(paper),
            last=last and dict(last),
        )

    @app.post("/api/papers/<pid>/submit")
    def paper_submit(pid):
        request.max_content_length = UPLOAD_BYTES
        paper = all_papers().get(pid)
        acct = accounts.current_account()
        if not paper or not acct or not allowed(paper, acct):
            return fail("没有这张试卷的权限", 403)
        if limited("paper_submit", 30, 600):
            return fail("交卷太频繁了，请稍后再试", 429)
        try:
            answers = json.loads(request.form.get("answers") or "{}")
            draw_id = int(request.form.get("draw") or 0)
        except ValueError:
            return fail("答案格式不正确")
        if not isinstance(answers, dict):
            return fail("答案格式不正确")
        d = db()
        draw = d.execute(
            "SELECT * FROM paper_draws WHERE id=? AND account_id=? AND paper_id=?", (draw_id, acct["id"], pid)
        ).fetchone()
        if not draw:
            return fail("这套题已经过期了，请刷新页面重新做", 409)
        if draw["attempt_id"]:
            return jsonify(ok=True, attempt=draw["attempt_id"], url=url_for("attempt_page", aid=draw["attempt_id"]))
        body = json.loads(draw["body"])
        by_id = {it["id"]: it for it in items(body)}
        answers = {k: v for k, v in answers.items() if k in by_id and isinstance(v, (str, bool, list)) and len(json.dumps(v)) < 2000}
        names = set()
        for it in by_id.values():
            if it["type"] == "fill":
                names |= {f"{it['id']}:{k}" for k in range(len(it["answers"]))}
            elif it["type"] in ("calc", "short"):
                names.add(it["id"])
        try:
            inks = read_inks(names)
            photos = {}
            for it in by_id.values():
                if it["type"] == "writing":
                    got = read_item_photos(it["id"])
                    if got:
                        photos[it["id"]] = got
        except ValueError as e:
            return fail(str(e))
        marks = first_marks(body, answers, set(inks), {k: len(v) for k, v in photos.items()})
        now = int(time.time())
        d.execute("BEGIN IMMEDIATE")
        try:
            if d.execute("SELECT attempt_id FROM paper_draws WHERE id=?", (draw_id,)).fetchone()[0]:
                raise ValueError("这套题已经交过了")
            aid = d.execute(
                "INSERT INTO paper_attempts(account_id,paper_id,score,total,auto_score,answers,created_at,draw_id,status,run_after)"
                " VALUES(?,?,0,?,0,?,?,?,'queued',?)",
                (acct["id"], pid, paper["total"], json.dumps(answers, ensure_ascii=False), now, draw_id, now),
            ).lastrowid
            folder = ink_dir(aid)
            for name, data in inks.items():
                (folder / f"{name.replace(':', '-')}.png").write_bytes(data)
            for iid, got in photos.items():
                if paper["subject"] == "chinese":
                    marks[iid]["essay"] = create_essay(acct, paper, by_id[iid], got, aid)
                else:
                    for n, (data, w, h) in enumerate(got):
                        (folder / f"{iid}-photo{n}.jpg").write_bytes(data)
            d.execute("UPDATE paper_draws SET attempt_id=? WHERE id=?", (aid, draw_id))
            finish(d, aid, body, marks, status="queued" if pending(marks) else "done")
        except ValueError as e:
            d.rollback()
            shutil.rmtree(data_dir() / "paper-ink" / str(locals().get("aid", "x")), ignore_errors=True)
            return fail(str(e))
        d.commit()
        return jsonify(ok=True, attempt=aid, url=url_for("attempt_page", aid=aid))

    @app.get("/papers/attempts/<int:aid>")
    def attempt_page(aid):
        acct = accounts.current_account()
        row = attempt_of(aid, acct)
        paper = row and all_papers().get(row["paper_id"])
        if not paper:
            abort(404)
        draw = db().execute("SELECT body FROM paper_draws WHERE id=?", (row["draw_id"],)).fetchone() if row["draw_id"] else None
        if not draw:  # an attempt from before draws: the paper as it was
            body = {"sections": paper["sections"]}
        else:
            body = json.loads(draw["body"])
        result = json.loads(row["result"]) if row["result"] else {"items": {}, "summary": ""}
        essays = {}
        for iid, m in result["items"].items():
            if m.get("essay"):
                essays[iid] = url_for("solo_result", sid=m["essay"])
        return render_template(
            "paper_result.html",
            paper=dict(paper, title=title_of(paper)),
            body=body,
            meta=meta_of(paper),
            attempt=dict(row),
            marks=result["items"],
            summary=result.get("summary", ""),
            essays=essays,
            ink_url=lambda name: url_for("attempt_ink", aid=aid, name=name.replace(":", "-")),
            photo_url=lambda iid, n: url_for("attempt_ink", aid=aid, name=f"{iid}-photo{n}"),
            printing=request.args.get("print") == "1",
            young=young(paper),
            home=home_of(paper),
        )

    @app.get("/api/papers/attempts/<int:aid>/state")
    def attempt_state(aid):
        row = attempt_of(aid, accounts.current_account())
        if not row:
            return fail("找不到这次作答", 404)
        return jsonify(status=row["status"], score=row["score"])

    @app.post("/api/papers/attempts/<int:aid>/retry")
    def attempt_retry(aid):
        acct = accounts.current_account()
        row = attempt_of(aid, acct)
        if not row or row["account_id"] != (acct and acct["id"]):
            return fail("找不到这次作答", 404)
        if row["status"] != "failed":
            return fail("这张卷子不需要重新批改")
        db().execute("UPDATE paper_attempts SET status='queued',tries=0,run_after=?,error='' WHERE id=?", (int(time.time()), aid))
        db().commit()
        return jsonify(ok=True)

    @app.get("/papers/attempts/<int:aid>/ink/<name>")
    def attempt_ink(aid, name):
        if not re.fullmatch(r"[\w.-]+", name) or not attempt_of(aid, accounts.current_account()):
            abort(404)
        for ext, mime in (("png", "image/png"), ("jpg", "image/jpeg")):
            path = data_dir() / "paper-ink" / str(aid) / f"{name}.{ext}"
            if path.exists():
                return send_file(path, mimetype=mime, max_age=86400)
        abort(404)
