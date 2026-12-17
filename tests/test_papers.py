"""测试 papers (core/papers.py): a fresh draw from the bank each time (core/paper_bank.py), clicked and typed answers
marked at once, handwriting marked by the teacher in the essay worker (core/paper_grading.py), the marked paper."""

import io, json, random, re
import pytest
from conftest import KEYS, SiteClient
from test_essay import models, run_worker  # noqa: F401 (models is a fixture)
from PIL import Image


@pytest.fixture
def live(monkeypatch):
    from core import papers

    monkeypatch.setattr(papers, "LIVE", True)
    return papers


def first_paper(papers, subject, term="g3-t1", want=None):
    return next(
        p for p in sorted(papers.all_papers().values(), key=lambda p: p["id"])
        if p["subject"] == subject and p["term"] == term and (want is None or want(p))
    )


def page_data(c, pid):
    page = c.get("/papers/" + pid).get_data(as_text=True)
    data = json.loads(page.split("window.PAPER = ")[1].split(";")[0])
    cfg = json.loads(page.split("window.PAPER_CFG = ")[1].split(";</script>")[0])
    return data, cfg, page


def draw_body(db, draw_id):
    return json.loads(db.execute("SELECT body FROM paper_draws WHERE id=?", (draw_id,)).fetchone()[0])


def items(body):
    return [it for sec in body["sections"] for it in sec["items"]]


def right_answers(body, typed=True):
    out = {}
    for it in items(body):
        if it["type"] in ("choice", "judge"):
            out[it["id"]] = it["answer"]
        elif typed and it["type"] == "fill":
            out[it["id"]] = [a[0] for a in it["answers"]]
        elif typed and it["type"] == "calc":
            out[it["id"]] = it["answers"][0] + (it.get("unit") or "")
    return out


def ink():
    buf = io.BytesIO()
    Image.new("RGB", (120, 60), "white").save(buf, "PNG")
    return buf.getvalue()


def submit(c, pid, draw, answers, files=None):
    token = c.token()
    data = {"answers": json.dumps(answers, ensure_ascii=False), "draw": str(draw), "csrf": token}
    for name, blob in (files or {}).items():
        data[name] = (io.BytesIO(blob), name.split(":")[0] + ".png")
    return c.c.post(f"/api/papers/{pid}/submit", data=data, headers={"X-CSRF-Token": token}, content_type="multipart/form-data")


def test_papers_wait_for_launch(db, monkeypatch):
    from core import papers

    monkeypatch.setattr(papers, "LIVE", False)
    pid = first_paper(papers, "chinese")["id"]
    c = SiteClient("chinese")
    c.activate()
    assert c.get("/papers/" + pid).status_code == 404 and "/papers/" not in c.get("/").get_data(as_text=True)
    admin = SiteClient("chinese")
    admin.login()
    assert admin.get("/papers/" + pid).status_code == 200 and admin.get(f"/papers/{pid}?print=answers").status_code == 200


def test_draw_kept_until_answered_and_answers_hidden(db, live):
    pid = first_paper(live, "math")["id"]
    assert SiteClient("chinese").get("/papers/" + pid).status_code == 403
    c = SiteClient("chinese")
    c.activate(KEYS["math"])
    data, cfg, page = page_data(c, pid)
    sent = json.dumps(data, ensure_ascii=False)
    assert '"explanation"' not in sent and '"answers"' not in sent and '"answer"' not in sent and '"src"' not in sent
    assert "测试卷" in page and "自测" not in page and "data-back" in page
    assert page_data(c, pid)[1]["draw"] == cfg["draw"], "a reload shows the same draw"
    r = c.get(f"/papers/{pid}?new=1")
    assert r.status_code == 302 and page_data(c, pid)[1]["draw"] != cfg["draw"]
    body = draw_body(db, page_data(c, pid)[1]["draw"])
    printed = c.get(f"/papers/{pid}?print=answers").get_data(as_text=True)
    assert all(it["explanation"] in printed for it in items(body) if it.get("explanation") and "<" not in it["explanation"] and "&" not in it["explanation"])


def test_clicked_and_typed_marked_at_once(db, live):
    paper = first_paper(live, "math", want=lambda p: all(i["type"] in ("choice", "judge", "fill", "calc") for s in p["sections"] for i in s["items"]))
    pid = paper["id"]
    c = SiteClient("chinese")
    c.activate(KEYS["math"])
    _, cfg, _ = page_data(c, pid)
    body = draw_body(db, cfg["draw"])
    r = submit(c, pid, cfg["draw"], right_answers(body))
    assert r.status_code == 200, r.get_json()
    aid = r.get_json()["attempt"]
    assert c.get(f"/api/papers/attempts/{aid}/state").get_json() == {"status": "done", "score": 100}
    page = c.get(f"/papers/attempts/{aid}").get_data(as_text=True)
    assert "score-ring" in page and ">100<" in page and "导出试卷" in page and "AI" not in page
    assert "?print=1" in page and c.get(f"/papers/attempts/{aid}?print=1").status_code == 200
    again = submit(c, pid, cfg["draw"], {})
    assert again.get_json()["attempt"] == aid, "a draw is answered once"
    # a new draw answered wrong scores 0, with the right answers in red
    _, cfg2, _ = page_data(c, pid)
    assert cfg2["draw"] != cfg["draw"]
    aid2 = submit(c, pid, cfg2["draw"], {}).get_json()["attempt"]
    marked = c.get(f"/papers/attempts/{aid2}").get_data(as_text=True)
    assert c.get(f"/api/papers/attempts/{aid2}/state").get_json()["score"] == 0 and "rp fix" in marked and "重点复习" in marked
    assert "最好 100 分" in c.get(f"/?s=math&grade=g3-t1&edition={paper['edition']}&p=test").get_data(as_text=True)
    other = SiteClient("chinese")
    other.activate()
    assert other.get(f"/papers/attempts/{aid}").status_code == 404 and other.get(f"/api/papers/attempts/{aid}/state").status_code == 404


def test_handwriting_marked_by_the_teacher(models, db, live, monkeypatch):
    from core.essay import llm

    paper = first_paper(live, "math", want=lambda p: any(i["type"] == "calc" for s in p["sections"] for i in s["items"]))
    pid = paper["id"]
    c = SiteClient("chinese")
    c.activate(KEYS["math"])
    _, cfg, _ = page_data(c, pid)
    body = draw_body(db, cfg["draw"])
    fill = next(it for it in items(body) if it["type"] == "fill")
    calcs = [it for it in items(body) if it["type"] == "calc"][:2]
    answers = {k: v for k, v in right_answers(body).items() if k not in {fill["id"]} | {it["id"] for it in calcs}}
    files = {f"ink:{fill['id']}:{k}": ink() for k in range(len(fill["answers"]))}
    files |= {f"ink:{it['id']}": ink() for it in calcs}
    asked = []

    def post(row, req):
        system = req["messages"][0]["content"]
        assert "试卷" in system
        text = "".join(p["text"] for p in req["messages"][1]["content"] if p["type"] == "text")
        asked.append(sum(1 for p in req["messages"][1]["content"] if p["type"] == "image_url"))
        out = []
        for it in items(body):
            if f"【{it['id']}】" not in text:
                continue
            if it["type"] == "fill":
                out.append({"id": it["id"], "read": "|".join(a[0] for a in it["answers"]), "blanks": [True] * len(it["answers"]), "comment": "很好"})
            elif it is calcs[0] or it["id"] == calcs[0]["id"]:
                out.append({"id": it["id"], "read": it["answers"][0], "right": True, "comment": ""})
            else:  # the model says right, but the number read is not the answer: still wrong
                out.append({"id": it["id"], "read": "99999", "right": True, "comment": "再算一遍"})
        return json.dumps({"items": out}, ensure_ascii=False), 100, 0, 50

    monkeypatch.setattr(llm, "post", post)
    r = submit(c, pid, cfg["draw"], answers, files)
    assert r.status_code == 200, r.get_json()
    aid = r.get_json()["attempt"]
    assert c.get(f"/api/papers/attempts/{aid}/state").get_json()["status"] == "queued"
    waiting = c.get(f"/papers/attempts/{aid}").get_data(as_text=True)
    assert "老师正在批改" in waiting and "score-ring" not in waiting
    run_worker()
    state = c.get(f"/api/papers/attempts/{aid}/state").get_json()
    lost = calcs[1]["score"] if len(calcs) > 1 else 0
    assert state["status"] == "done" and abs(state["score"] - (100 - lost)) < 0.01 and asked
    page = c.get(f"/papers/attempts/{aid}").get_data(as_text=True)
    assert "老师认出你写的是" in page and "/ink/" in page and (not lost or "再算一遍" in page)
    name = f"{fill['id']}-0".replace(":", "-")
    assert c.get(f"/papers/attempts/{aid}/ink/{name}").mimetype == "image/png"
    assert SiteClient("chinese").get(f"/papers/attempts/{aid}/ink/{name}").status_code == 404


def test_unconfigured_waits_and_failed_can_retry(db, live, monkeypatch):
    from core.essay import llm

    db.execute("DELETE FROM ess_steps")
    db.commit()
    paper = first_paper(live, "math", want=lambda p: any(i["type"] == "calc" for s in p["sections"] for i in s["items"]))
    c = SiteClient("chinese")
    c.activate(KEYS["math"])
    _, cfg, _ = page_data(c, paper["id"])
    body = draw_body(db, cfg["draw"])
    calc = next(it for it in items(body) if it["type"] == "calc")
    aid = submit(c, paper["id"], cfg["draw"], {}, {f"ink:{calc['id']}": ink()}).get_json()["attempt"]
    run_worker()
    row = db.execute("SELECT status,error FROM paper_attempts WHERE id=?", (aid,)).fetchone()
    assert tuple(row) == ("queued", "not_configured")
    db.execute("UPDATE paper_attempts SET status='failed' WHERE id=?", (aid,))
    db.commit()
    assert "重新批改" in c.get(f"/papers/attempts/{aid}").get_data(as_text=True)
    assert c.post(f"/api/papers/attempts/{aid}/retry", json={}).status_code == 200
    assert db.execute("SELECT status FROM paper_attempts WHERE id=?", (aid,)).fetchone()[0] == "queued"


def test_answer_forms():
    from core.paper_grading import judged
    from core.papers import same

    assert same("１．５", ["3/2"]) and same("1 1/2", ["3/2"]) and same("1又1/2", ["3/2"]) and not same("11/2", ["3/2"])
    assert same(" 正方形。", ["正方形"]) and not same("", ["0"]) and same("？", ["？"])
    assert judged("36元", ["36"], False, "元") and not judged("37", ["36"], True) and judged("八分之三", ["3/8"], True)
    assert not judged("", ["3/8"], True) and not judged("白日依山近", ["白日依山尽"], False)


def test_draws_keep_the_paper_shape():
    from core import paper_bank, papers

    every = papers.all_papers()
    for pid in ("math-g5t1-bsd-u1", "math-g5t1-bsd-final", "chinese-g3t1-mid", "english-g4t1-u2"):
        paper = every[pid]
        seen = set()
        for seed in range(6):
            body = paper_bank.draw(paper, every, random.Random(seed))
            assert [len(s["items"]) for s in body["sections"]] == [len(s["items"]) for s in paper["sections"]]
            assert abs(sum(it["score"] for it in items(body)) - paper["total"]) < 0.01
            for it in items(body):
                if it["type"] == "choice":
                    assert it["answer"] in it["options"] and len(set(it["options"])) == len(it["options"])
            seen.add(tuple(it["src"] for it in items(body)))
        assert len(seen) > 1, f"{pid} always draws the same items"
    # a 语文 bank question that blanks a character does not show it
    q = {"id": "x", "prompt": "我是中国人（rén）。", "focus": [4, 1], "blank": True, "options": ["人", "入"], "answer": "人", "explanation": "解析"}
    assert paper_bank.as_choice(q)["prompt"] == "我是中国（　　）（rén）。"
    assert paper_bank.as_choice({**q, "blank": False}) is None


def test_home_tabs_header_and_back(db, live):
    c = SiteClient("chinese")
    c.activate()
    home = c.get("/").get_data(as_text=True)
    assert 'data-part="test"' in home and 'data-part="essay"' in home and ">测试<" in home and "自测" not in home
    assert "敏而惠学" in home and "data-back" not in home and "header-grade" in home
    assert "榜单" in home and "排行" not in home
    essay = c.get("/?p=essay").get_data(as_text=True)
    assert 'id="essay-chinese" role="tabpanel" aria-labelledby="pt-essay-chinese" data-part-panel="essay">' in essay
    me = c.get("/me").get_data(as_text=True)
    assert "data-back" in me and "返回上一步" in me
    msg = c.get("/messages").get_data(as_text=True)
    assert "敏而惠学团队" in msg
