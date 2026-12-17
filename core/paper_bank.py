"""测试 papers are answered as written: a paper's copy for one sitting (core/papers.py keeps it in paper_draws, so
an attempt is marked against exactly what was shown) and section titles for the 总评."""

import re


def bare_title(title):
    """'三、字词小能手（选择）。' -> '字词小能手'."""
    title = re.sub(r"^[一二三四五六七八九十]+[、.．]\s*", "", title or "")
    title = re.sub(r"[（(][^）)]*[）)]", "", title)
    return title.strip().rstrip("。.")


def draw(paper):
    """The paper as it is answered: {"sections": [...]} with every item complete (answers included), in the paper's
    order and with its options as written; each item keeps "src", where it came from."""
    return {
        "sections": [
            {k: sec[k] for k in ("title", "instruction", "passage") if sec.get(k)}
            | {"items": [dict(it, src=f"{paper['id']}:{it['id']}") for it in sec["items"]]}
            for sec in paper["sections"]
        ]
    }
