"""Marking the handwritten part of a 测试 paper (core/papers.py) in the essay worker (core/essay/worker.py).

An attempt waits 'queued' in paper_attempts. The worker claims it ('grading'), then:
- sends the handwriting images of 填空 / 计算 / 简答 (and typed 简答, and the photos of an English 写作) to the
  model, a few items per request (CHUNK images), with each item's question, key and score; the model reads what is
  written and marks it, with a short red-pen comment. A 填空 / 计算 answer is right when what was read matches the key
  as typed answers are matched (papers.same); a different number is never right; otherwise the model's verdict holds
  (八分之三 for 3/8 …). 简答 and 写作 get the model's points (0.5 steps, at most the item's score);
- waits for a Chinese 写作, graded as an essay (core/essay/solo.py): its points are the essay's share of its maximum.
Marks are saved after every request, so a retry only asks again for what is still unmarked. The step is 试卷批改
(llm STEPS "paper"), or 照片识别 (ocr) when that is not configured; like essays, the attempt waits while neither is
configured or today's budget is spent. Failures that may pass are retried after worker.RETRY_DELAYS; then the attempt
is 'failed' and the student can ask for 重新批改.
"""

import base64, json, logging, re, time
from . import paper_bank, papers
from .essay import llm

CHUNK = 10
STALE = 900
WAIT_ESSAY = 20
RETRY_DELAYS = (30, 120, 600)
COMMENT_MAX = 40
log = logging.getLogger("essay-worker")

SYSTEM = """你是一位耐心、严格的小学{subject}老师，正在用红笔批改学生的试卷。学生的答案是手写在屏幕上的（图片），或者打字写的。
每道题给出：题号、题型、题目、标准答案（或参考答案和评分要点）、分值，以及学生的答案。
请对每道题：
1. 先照原样识别学生写的内容（read），不要替学生改正，看不清的字用 ? 代替；什么都没写就是空字符串。
2. 判断对错或给分：
   - 填空：每个空单独判断（blanks 数组，按空的顺序），意思和标准答案完全一样才算对（数学里 0.5 和 1/2、八分之三和 3/8 算一样；语文的字写错、少笔画算错）。
   - 计算：只看最后的得数（以及单位，题目已给单位的不用写），right 为 true 或 false。
   - 简答：对照参考答案和评分要点给分 points（0 到分值，可以给 0.5 分），意思对就给分，不要求和参考答案一字不差。
   - 写作：按题目要求、内容、语言和书写给分 points（0 到分值，可以给 0.5 分）。
3. 写一句红笔批注 comment（不超过 30 个字，对学生说话，用“你”）：答对的可以简短鼓励或不写；答错的指出错在哪里、正确的想法是什么。不要提到“AI”或“模型”。
只回答一个 JSON 对象，格式：
{{"items": [{{"id": "题号", "read": "识别的内容（填空题每空用 | 分开）", "blanks": [true, false], "right": true, "points": 2, "comment": "批注"}}]}}
填空题必须有 blanks；计算题必须有 right；简答和写作必须有 points。每道题都要回答，id 照抄题号。"""

TYPE_NAMES = {"fill": "填空", "calc": "计算", "short": "简答", "writing": "写作"}


def step(d):
    return "paper" if llm.configured(d, "paper") else "ocr"


def configured(d):
    return llm.configured(d, "paper") or llm.configured(d, "ocr")


def image_part(data, mime):
    return {"type": "image_url", "image_url": {"url": f"data:{mime};base64," + base64.b64encode(data).decode()}}


def question_text(it):
    """The item as the model sees it: question, key and score."""
    t = it["type"]
    lines = [f"【{it['id']}】{TYPE_NAMES[t]}，{it['score']:g} 分"]
    if it.get("ctx"):
        lines.append(it["ctx"])
    if t == "fill":
        lines.append("题目：" + re.sub(r"\[(\d+)\]", lambda m: f"（第{int(m[1]) + 1}空）", paper_bank.unmark(it["text"])))
        lines.append("标准答案：" + "；".join(f"第{k + 1}空 " + " 或 ".join(acc) for k, acc in enumerate(it["answers"])))
    elif t == "calc":
        lines.append("题目：" + paper_bank.unmark(it.get("prompt")))
        lines.append("标准得数：" + " 或 ".join(it["answers"]) + (f"（单位 {it['unit']} 已印在答题处）" if it.get("unit") else ""))
    elif t == "short":
        lines.append("题目：" + paper_bank.unmark(it.get("prompt")))
        if it.get("reference"):
            lines.append("参考答案：" + it["reference"])
        if it.get("points"):
            pts = it["points"]
            lines.append("评分要点：" + ("；".join(map(str, pts)) if isinstance(pts, list) else str(pts)))
    elif t == "writing":
        lines.append("题目：" + paper_bank.unmark(it.get("prompt")))
        if it.get("requirement"):
            lines.append("要求：" + it["requirement"])
        if it.get("reference"):
            lines.append("写作提示：" + it["reference"])
    return "\n".join(lines)


def parts_of(aid, it, mark):
    """The message parts of one item still to mark: its text, then the student's answer (images or typed text)."""
    folder = papers.data_dir() / "paper-ink" / str(aid)
    out = [{"type": "text", "text": question_text(it)}]
    images = 0
    if it["type"] == "fill":
        for k, b in enumerate(mark["blanks"]):
            if b.get("pending") and not b.get("ink"):
                out.append({"type": "text", "text": f"学生第{k + 1}空打字写的（照抄，只判对错）：{b.get('read') or '（空）'}"})
            elif b.get("pending"):
                out.append({"type": "text", "text": f"学生第{k + 1}空写的："})
                out.append(image_part((folder / f"{it['id']}-{k}.png").read_bytes(), "image/png"))
                images += 1
            else:
                out.append({"type": "text", "text": f"学生第{k + 1}空（已批改，照抄即可）：{b.get('read') or '（空）'}"})
    elif mark.get("ink"):
        out.append({"type": "text", "text": "学生写的："})
        out.append(image_part((folder / f"{it['id']}.png").read_bytes(), "image/png"))
        images += 1
    elif it["type"] == "writing":
        for n in range(mark.get("photos", 0)):
            out.append({"type": "text", "text": f"学生作文照片第{n + 1}张："})
            out.append(image_part((folder / f"{it['id']}-photo{n}.jpg").read_bytes(), "image/jpeg"))
            images += 1
    else:
        out.append({"type": "text", "text": "学生打字写的：" + (mark.get("read") or "")})
    return out, images


def to_ask(body, marks):
    """Items the model still has to mark (a Chinese 写作 goes to the essay grader instead)."""
    return [it for it in papers.items(body) if marks.get(it["id"], {}).get("pending") and not marks[it["id"]].get("essay")]


def chunks(aid, todo, marks):
    batch, parts, count = [], [], 0
    for it in todo:
        p, n = parts_of(aid, it, marks[it["id"]])
        if batch and count + n > CHUNK:
            yield batch, parts
            batch, parts, count = [], [], 0
        batch.append(it)
        parts += p
        count += n
    if batch:
        yield batch, parts


def parse(content, batch):
    data = llm.parse_json(content)
    got = data.get("items")
    if not isinstance(got, list):
        raise ValueError("缺少 items")
    by_id = {str(x.get("id")): x for x in got if isinstance(x, dict)}
    for it in batch:
        x = by_id.get(it["id"])
        if not x:
            raise ValueError(f"缺少第 {it['id']} 题")
        if it["type"] == "fill" and not isinstance(x.get("blanks"), list):
            raise ValueError(f"第 {it['id']} 题缺少 blanks")
        if it["type"] in ("short", "writing") and not isinstance(x.get("points"), (int, float)):
            raise ValueError(f"第 {it['id']} 题缺少 points")
    return by_id


def comment_of(x):
    c = x.get("comment") if isinstance(x.get("comment"), str) else ""
    c = re.sub(r"\s+", " ", c).strip()
    return c[:COMMENT_MAX]


def judged(read, accepted, model_right, unit=None):
    """A written answer against the key: matching as typed answers do wins; a different number is wrong; otherwise
    the model's verdict (八分之三 for 3/8 …)."""
    read = papers.strip_unit(read or "", unit)
    if not papers.norm(read):
        return False
    if papers.same(read, accepted):
        return True
    if papers.number(papers.norm(read)) is not None and all(papers.number(papers.norm(a)) is not None for a in accepted):
        return False
    return bool(model_right)


def apply(it, mark, x):
    """The model's answer x into the item's mark."""
    t = it["type"]
    mark["comment"] = comment_of(x)
    if t == "fill":
        reads = str(x.get("read") or "").split("|")
        flags = x.get("blanks") or []
        for k, b in enumerate(mark["blanks"]):
            if not b.get("pending"):
                continue
            read = b["read"] if b.get("how") == "typed" else reads[k].strip() if k < len(reads) else ""
            b.update(read=read[:60], right=judged(read, it["answers"][k], k < len(flags) and flags[k] is True), pending=False)
        papers.settle_fill(it, mark)
        if mark["right"]:
            mark["comment"] = mark["comment"] if len(mark["comment"]) <= 12 else ""
    elif t == "calc":
        read = str(x.get("read") or "").strip()
        ok = judged(read, it["answers"], x.get("right") is True, it.get("unit"))
        mark.update(read=read[:80], right=ok, points=it["score"] if ok else 0, pending=False)
    else:
        pts = max(0.0, min(float(it["score"]), round(float(x["points"]) * 2) / 2))
        mark.update(read=str(x.get("read") or mark.get("read") or "").strip()[:600], points=pts, right=pts >= it["score"], pending=False)


def essay_mark(d, it, mark):
    """A Chinese 写作 graded as an essay: True when it is done (marked), False while the essay is still being graded."""
    row = d.execute("SELECT status FROM ess_submissions WHERE id=?", (mark["essay"],)).fetchone()
    if not row:
        mark.update(points=0, right=False, pending=False, comment="作文没有找到")
        return True
    if row["status"] == "failed":
        mark.update(points=0, right=False, pending=False, comment="作文照片没能看清楚，这次没有批改")
        return True
    if row["status"] not in ("published", "review"):
        return False
    rev = d.execute("SELECT ai,final FROM ess_reviews WHERE submission_id=?", (mark["essay"],)).fetchone()
    review = json.loads(rev["final"] or rev["ai"]) if rev else None
    if not review:
        return False
    top = sum(dim["max"] for dim in review["dims"].values()) or 1
    pts = round(it["score"] * review["total"] / top * 2) / 2
    mark.update(points=pts, right=pts >= it["score"], pending=False, comment=(review.get("summary") or "")[:COMMENT_MAX], level=review.get("level"))
    return True


def claim(d):
    now = int(time.time())
    d.execute("BEGIN IMMEDIATE")
    d.execute("UPDATE paper_attempts SET status='queued' WHERE status='grading' AND locked_at<?", (now - STALE,))
    row = d.execute(
        "SELECT * FROM paper_attempts WHERE status='queued' AND run_after<=? ORDER BY run_after,id LIMIT 1", (now,)
    ).fetchone()
    if row:
        d.execute("UPDATE paper_attempts SET status='grading',locked_at=? WHERE id=?", (now, row["id"]))
    d.commit()
    return row


def later(d, aid, seconds, error=""):
    d.execute("UPDATE paper_attempts SET status='queued',run_after=?,error=? WHERE id=?", (int(time.time()) + seconds, error[:500], aid))
    d.commit()


def run_next(d, budget_spent=lambda d: False):
    """Marks one waiting attempt; returns False when there was none."""
    row = claim(d)
    if not row:
        return False
    try:
        run(d, row, budget_spent)
    except Exception:  # never let one attempt kill the worker thread
        log.exception("paper attempt %s crashed", row["id"])
        d.rollback()
        d.execute("UPDATE paper_attempts SET status='failed',error='内部错误' WHERE id=?", (row["id"],))
        d.commit()
    return True


def run(d, row, budget_spent):
    aid = row["id"]
    draw = d.execute("SELECT body FROM paper_draws WHERE id=?", (row["draw_id"],)).fetchone()
    paper = papers.all_papers().get(row["paper_id"])
    if not draw or not paper:
        d.execute("UPDATE paper_attempts SET status='failed',error='试卷不见了' WHERE id=?", (aid,))
        d.commit()
        return
    body = json.loads(draw["body"])
    result = json.loads(row["result"]) if row["result"] else {"items": {}}
    marks = result["items"]
    todo = to_ask(body, marks)
    if todo:
        if not configured(d):
            return later(d, aid, 60, "not_configured")
        if budget_spent(d):
            return later(d, aid, 60, "budget")
        system = SYSTEM.format(subject=papers.SUBJECTS[paper["subject"]])
        for batch, parts in chunks(aid, todo, marks):
            try:
                by_id, _ = llm.chat(
                    d,
                    step(d),
                    [{"role": "system", "content": system}, {"role": "user", "content": parts + [{"type": "text", "text": "请批改以上各题，只回答 JSON。"}]}],
                    json_mode=False,
                    parse=lambda content, batch=batch: parse(content, batch),
                    license_id=0,
                )
            except llm.LLMError as e:
                tries = row["tries"] + 1
                if e.retry and tries <= len(RETRY_DELAYS):
                    d.execute("UPDATE paper_attempts SET tries=? WHERE id=?", (tries, aid))
                    return later(d, aid, RETRY_DELAYS[tries - 1], str(e))
                d.execute("UPDATE paper_attempts SET status='failed',tries=?,error=? WHERE id=?", (tries, str(e)[:500], aid))
                d.commit()
                log.warning("paper attempt %s failed: %s", aid, e)
                return
            for it in batch:
                apply(it, marks[it["id"]], by_id[it["id"]])
            papers.finish(d, aid, body, marks, status="grading")
            d.commit()
    waiting = False
    for it in papers.items(body):
        m = marks.get(it["id"], {})
        if m.get("pending") and m.get("essay") and not essay_mark(d, it, m):
            waiting = True
    if waiting:
        papers.finish(d, aid, body, marks, status="grading")
        d.commit()
        return later(d, aid, WAIT_ESSAY)
    papers.finish(d, aid, body, marks, status="done")
    d.execute("UPDATE paper_attempts SET error='' WHERE id=?", (aid,))
    d.commit()
