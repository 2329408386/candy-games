"""测试 papers are answered as written: a paper's copy for one sitting (core/papers.py keeps it in paper_draws, so
an attempt is marked against exactly what was shown) and section titles for the 总评."""

import re


def bare_title(title):
    """'三、字词小能手（选择）。' -> '字词小能手'."""
    title = re.sub(r"^[一二三四五六七八九十]+[、.．]\s*", "", title or "")
    title = re.sub(r"[（(][^）)]*[）)]", "", title)
    return title.strip().rstrip("。.")


SECTION_KEYS = ("title", "instruction", "passage", "group", "passageTitle")


MARKS = re.compile(r"\{([^{}|\n]+)(?:\|[^{}\n]+)?\}")


def unmark(text):
    """Text without the 拼音 / 加点字 marks ({秋天|qiū tiān} → 秋天, {字} → 字): what the teacher reads."""
    return MARKS.sub(r"\1", re.sub(r"\[(\d+)\|[^\]\n]+\]", r"[\1]", text or ""))


def context(sec, it, stem):
    """What the teacher needs besides the item itself to mark it (exam layout): the question's stem and, for a
    written answer about a passage, the passage."""
    parts = []
    if stem and stem != it.get("stem"):
        parts.append("本题题干：" + stem)
    elif it.get("stem"):
        parts.append("本题题干：" + it["stem"])
    if sec.get("passage") and it["type"] in ("fill", "short"):
        parts.append("阅读材料" + (f"《{sec['passageTitle']}》" if sec.get("passageTitle") else "") + "：" + sec["passage"][:2000])
    if it.get("table"):
        parts.append("表格：" + " / ".join("｜".join(map(str, row)) for row in it["table"]))
    return unmark("\n".join(parts))


def draw(paper):
    """The paper as it is answered: {"sections": [...]} with every item complete (answers included), in the paper's
    order and with its options as written; each item keeps "src", where it came from, and (exam layout) "ctx", what
    the teacher needs to mark it besides the item."""
    exam = paper.get("layout") == "exam"
    sections = []
    for sec in paper["sections"]:
        out, stem, no = [], None, None
        for it in sec["items"]:
            if it.get("no") != no:
                no, stem = it.get("no"), it.get("stem")
            one = dict(it, src=f"{paper['id']}:{it['id']}")
            if exam and (ctx := context(sec, it, stem)):
                one["ctx"] = ctx
            out.append(one)
        sections.append({k: sec[k] for k in SECTION_KEYS if sec.get(k)} | {"items": out})
    return {"layout": "exam", "sections": sections} if exam else {"sections": sections}
