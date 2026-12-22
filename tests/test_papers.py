"""测试 papers (core/papers.py): fixed papers (core/paper_bank.py keeps the copy shown), clicked and typed answers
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
    assert page_data(c, pid)[1]["draw"] == cfg["draw"], "a reload shows the same copy"
    assert "换一套题" not in page and "?new=1" not in page
    body = draw_body(db, cfg["draw"])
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


def test_papers_are_fixed_and_sets_differ():
    from core import paper_bank, papers

    every = papers.all_papers()
    paper = every["math-g5t1-bsd-final"]
    body = paper_bank.draw(paper)
    assert [(it["id"], it.get("prompt") or it.get("text"), it.get("options")) for it in items(body)] == [
        (it["id"], it.get("prompt") or it.get("text"), it.get("options")) for it in items(paper)
    ], "same questions, order and options every time"
    # one paper per unit, three 期中 and five 期末 per term (math: per edition), labelled by set
    term = [p for p in every.values() if p["subject"] == "math" and p["term"] == "g5-t1" and p["edition"] == "bsd"]
    assert sorted(p["set"] for p in term if p["kind"] == "mid") == [1, 2, 3]
    assert sorted(p["set"] for p in term if p["kind"] == "final") == [1, 2, 3, 4, 5]
    assert papers.label(every["math-g5t1-bsd-mid2"]) == "期中（二）" and every["math-g5t1-bsd-final5"]["title"].endswith("（五）")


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


def test_exam_layout_pages(db, live):
    """语文 检测卷 layout: questions numbered across the paper with stems and parts, word boxes and tables; the print
    copy has the score table, 密封线 and 方格稿纸; the answer sheet lists the keys by question; marking sees context."""
    from core import paper_bank, papers

    pid = "chinese-g3t1-final"
    paper = live.all_papers()[pid]
    assert paper["layout"] == "exam"
    c = SiteClient("chinese")
    c.activate()
    data, cfg, page = page_data(c, pid)
    assert data["layout"] == "exam" and "随机" not in page
    shown = items(data)
    assert all("answer" not in it and "answers" not in it and "reference" not in it and "ctx" not in it for it in shown)
    assert any(it.get("stem") for it in shown) and any(it.get("sub") == "(1)" for it in shown)
    assert any(it.get("bank") for it in shown) and any(it.get("table") for it in shown)
    assert [it["no"] for it in shown] == sorted(it["no"] for it in shown) and shown[0]["no"] == 1
    # the passage and the stem go to the teacher with a reading question
    body = draw_body(db, cfg["draw"])
    reading = next(it for sec in body["sections"] if sec.get("passage") for it in sec["items"] if it["type"] == "short")
    assert "阅读材料" in reading["ctx"] and "本题题干" in reading["ctx"]
    assert body["layout"] == "exam" and paper_bank.draw(paper)["layout"] == "exam"
    blank = c.get(f"/papers/{pid}?print=paper").get_data(as_text=True)
    assert 'class="score-table"' in blank and 'class="seal"' in blank and 'class="grid-paper"' in blank
    assert '<span class="dot">' in blank and 'class="paren"' in blank and "习作要求" in blank
    key = c.get(f"/papers/{pid}?print=answers").get_data(as_text=True)
    first_choice = next(it for it in items(paper) if it["type"] == "choice")
    assert "参考答案及评分标准" in key and papers.key_of(first_choice) in "ABCD" and 'class="seal"' not in key
    # answered: the marked paper has the score table with each 大题's points
    r = submit(c, pid, cfg["draw"], right_answers(body))
    aid = r.get_json()["attempt"]
    marked = c.get(f"/papers/attempts/{aid}").get_data(as_text=True)
    assert 'class="score-table"' in marked and "（一）课内阅读" in marked and "四、阅读理解" in marked
    db.execute("UPDATE paper_attempts SET status='queued' WHERE id=?", (aid,))
    db.commit()
    assert 'class="score-table"' not in c.get(f"/papers/attempts/{aid}").get_data(as_text=True), "no scores while the teacher marks"
    # a typed blank that is not in the key is not marked wrong at once: the teacher decides (语文 has many right wordings)
    _, cfg2, _ = page_data(c, pid)
    body2 = draw_body(db, cfg2["draw"])
    fill = next(it for it in items(body2) if it["type"] == "fill")
    aid2 = submit(c, pid, cfg2["draw"], {fill["id"]: ["另一种说法"] + [a[0] for a in fill["answers"][1:]]}).get_json()["attempt"]
    result = json.loads(db.execute("SELECT result,status FROM paper_attempts WHERE id=?", (aid2,)).fetchone()[0])
    blank = result["items"][fill["id"]]["blanks"][0]
    assert blank == {"read": "另一种说法", "pending": True, "how": "typed"}
    from core.paper_grading import parts_of
    parts, images = parts_of(aid2, fill, result["items"][fill["id"]])
    assert images == 0 and any("另一种说法" in p.get("text", "") for p in parts)


def test_exam_text_and_checks():
    import importlib.util, sys
    from pathlib import Path
    from core.papers import exam_sections, rich

    assert str(rich("加点{字}<b>\n下一行")) == '加点<span class="dot">字</span>&lt;b&gt;<br>下一行'
    spec = importlib.util.spec_from_file_location("paper_tools", Path(__file__).resolve().parent.parent / "tools" / "papers.py")
    tools = importlib.util.module_from_spec(spec)
    sys.modules["paper_tools"] = tools
    spec.loader.exec_module(tools)
    base = {"subject": "chinese", "term": "g3-t1", "kind": "unit", "layout": "exam"}
    item = lambda iid, no, **kw: {"id": iid, "no": no, "type": "judge", "prompt": "题目" + iid, "answer": True, "score": 50, "explanation": "解析"} | kw
    good = base | {"sections": [{"title": "一、字词", "items": [item("a", 1), item("b", 2)]}]}
    assert tools.check_exam("p", good) == []
    gap = base | {"sections": [{"title": "一、字词", "items": [item("a", 1), item("b", 3)]}]}
    assert any("题号" in e for e in tools.check_exam("p", gap))
    split = base | {"sections": [{"title": "一、字词", "items": [item("a", 1), item("b", 2), item("c", 1)]}]}
    assert any("挨在一起" in e for e in tools.check_exam("p", split))
    assert any("sub" in e for e in tools.check_exam_item(item("a", 1, sub="1"), "p"))
    secs, table = exam_sections({"sections": [{"title": "一、字词", "items": [item("a", 1)]}, {"group": "二、阅读", "title": "（一）课内", "items": [item("b", 2)]}]}, {"a": {"points": 50}})
    assert [t["label"] for t in table] == ["一", "二"] and table[0]["got"] == 50 and secs[1]["group_head"] == "二、阅读"


def test_young_marks_and_match(tmp_path):
    """一、二年级: {汉字|pinyin} puts pinyin over each character, [0|pinyin] over a blank, blank grid draws 田字格
    boxes, and a 连线 item is marked pair by pair."""
    from core import papers as P
    import importlib.util, sys
    from pathlib import Path

    html = str(P.rich("{秋天|qiū tiān}来了🍎"))
    assert "<ruby>秋<rt>qiū</rt></ruby><ruby>天<rt>tiān</rt></ruby>" in html and 'class="pic">🍎' in html
    assert P.plain("{秋天|qiū tiān}的{美}") == "秋天的美"
    out = str(P.blanks("写字：[0|shān]", None, "grid", [["山"]]))
    assert 'class="py">shān' in out and out.count("<i></i>") == 1
    it = {"id": "1-1", "type": "match", "score": 4, "left": ["🍎", "🍌"], "right": ["苹果", "香蕉", "梨"], "answer": ["苹果", "香蕉"]}
    m = P.first_marks({"sections": [{"items": [it]}]}, {"1-1": ["苹果", "梨"]}, {}, {})["1-1"]
    assert m["points"] == 2 and not m["right"] and m["pairs"][0]["right"]
    spec = importlib.util.spec_from_file_location("tp", Path(__file__).resolve().parent.parent / "tools" / "papers.py")
    T = importlib.util.module_from_spec(spec); spec.loader.exec_module(T)
    assert T.check_item(dict(it, prompt="连一连", explanation="x"), "w") == []
    assert T.check_item(dict(it, prompt="连一连", explanation="x", answer=["苹果", "桃"]), "w")
    assert T.check_exam_item({"no": 1, "type": "fill", "blank": "grid", "answers": [["山"]], "text": "{天|tiān}[0]"}, "w") == []
    assert T.check_exam_item({"no": 1, "type": "fill", "text": "{天空|tiān}[0]", "answers": [["x"]]}, "w")
