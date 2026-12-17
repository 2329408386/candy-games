"""测试题库: every test paper is drawn afresh each time from a small bank (core/papers.py stores each draw).

A paper's sections keep their titles, instructions, number of items and the score of each slot; what fills the slots
is drawn from the section's pool:
- the paper's own items of that section;
- a 单元卷 (unit): the text-only questions of the same unit from the game banks (sites/<subject>/banks), as choice
  items for a choice section and (数学) one-blank fill items for a fill section. Units: 数学 units.json (the games of the
  unit), 语文 the lessons of units.json, 英语 each question's "unit" (U1, M1 …; "M1-M2" covers both);
- a 期中卷 / 期末卷: the same type of items from that term's unit papers (期中: the first half of the units), outside
  reading passages.
At most half of a section's slots go to items from outside the paper, so a draw always keeps some of the paper's own.
A section with a reading passage, or whose items are not all of one type, keeps its items (shuffled when they do not
depend on each other's order). Choice options are shuffled too: answers are the option texts, not letters.
"""

import json, random, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SUBJECTS = ("chinese", "math", "english")
_cache = {"stamp": None, "banks": {}}
TEXT_KEYS = {"id", "category", "prompt", "options", "answer", "explanation", "source", "calc", "unit", "origin", "focus", "blank", "mode"}
FILL_KEYS = {"id", "category", "prompt", "fields", "explanation", "source", "calc", "mode", "unit"}
CJK_UNITS = "一二三四五六七八九十"


def _bank_files():
    return sorted(p for s in SUBJECTS for p in (ROOT / "sites" / s / "banks").glob("*.json"))


def _stamp():
    files = _bank_files()
    extra = [ROOT / "sites" / s / "units.json" for s in ("chinese", "math")]
    return files, tuple((str(p), p.stat().st_mtime) for p in files + extra if p.exists())


def unit_number(text):
    """'第三单元 万以内数的认识' -> 3, 'U2' -> 2, 3 -> 3."""
    if isinstance(text, int):
        return text
    m = re.search(r"\d+", str(text or ""))
    if m:
        return int(m.group())
    m = re.search(r"第([一二三四五六七八九十]+)单元", str(text or ""))
    if not m:
        return None
    s = m.group(1)
    if s == "十":
        return 10
    if s.startswith("十"):
        return 10 + CJK_UNITS.index(s[1]) + 1
    if s.endswith("十"):
        return (CJK_UNITS.index(s[0]) + 1) * 10
    return CJK_UNITS.index(s[0]) + 1


def as_choice(q):
    """A bank question as a paper choice item, or None when it needs more than text (a figure, audio, cards …)."""
    if set(q) - TEXT_KEYS or q.get("mode") not in (None, "choice"):
        return None
    opts, answer, prompt = q.get("options"), q.get("answer"), q.get("prompt")
    if not (isinstance(prompt, str) and prompt.strip() and isinstance(opts, list) and 2 <= len(opts) <= 4):
        return None
    if not all(isinstance(o, str) and o.strip() for o in opts) or len(set(opts)) != len(opts) or answer not in opts:
        return None
    if not (isinstance(q.get("explanation"), str) and q["explanation"].strip()):
        return None
    if q.get("focus") is not None and not q.get("blank"):
        return None  # the game marks a character in the sentence and asks about it: plain text cannot show which
    if q.get("blank"):
        # 语文: the focused characters are what is asked for; the game shows a blank there
        focus = q.get("focus")
        if not (isinstance(focus, list) and len(focus) == 2 and all(isinstance(x, int) for x in focus)):
            return None
        a, n = focus
        if not (0 <= a and a + n <= len(prompt)):
            return None
        prompt = prompt[:a] + "（　　）" + prompt[a + n :]
    return {"type": "choice", "prompt": prompt.strip(), "options": opts, "answer": answer, "explanation": q["explanation"].strip()}


def as_fill(q):
    """A one-blank 数学 bank question (mode fill, one field) as a paper fill item, or None."""
    if set(q) - FILL_KEYS or q.get("mode") != "fill":
        return None
    fields, prompt = q.get("fields"), q.get("prompt")
    if not (isinstance(fields, list) and len(fields) == 1 and isinstance(fields[0], dict) and isinstance(prompt, str)):
        return None
    f = fields[0]
    answer = f.get("answer")
    if isinstance(answer, (int, float)) and not isinstance(answer, bool):
        answer = str(answer)
    if not (isinstance(answer, str) and answer.strip()) or set(f) - {"before", "after", "answer", "unit"}:
        return None
    if not (isinstance(q.get("explanation"), str) and q["explanation"].strip()):
        return None
    before, after = str(f.get("before") or ""), str(f.get("after") or f.get("unit") or "")
    text = f"{prompt.strip()} {before}[0]{after}".strip()
    if "[" in prompt:
        return None
    return {"type": "fill", "text": text, "answers": [[answer.strip()]], "explanation": q["explanation"].strip()}


TEXT_FILL_KEYS = {"id", "origin", "text", "answers", "complete", "explanation", "source", "unit", "category"}


def as_text_fill(q):
    """A 语文 bank question written as text with [0] blanks (标点, 的地得 …) as a paper fill item, or None."""
    if set(q) - TEXT_FILL_KEYS:
        return None
    text, answers = q.get("text"), q.get("answers")
    if not (isinstance(text, str) and isinstance(answers, list) and answers and all(isinstance(a, str) and a for a in answers)):
        return None
    if sorted(int(n) for n in re.findall(r"\[(\d+)\]", text)) != list(range(len(answers))):
        return None
    if not (isinstance(q.get("explanation"), str) and q["explanation"].strip()):
        return None
    return {"type": "fill", "text": text, "answers": [[a] for a in answers], "explanation": q["explanation"].strip()}


def _lesson_units():
    """语文: term -> lesson -> unit number (units.json)."""
    path = ROOT / "sites" / "chinese" / "units.json"
    out = {}
    for term, units in json.loads(path.read_text(encoding="utf-8")).items():
        for u in units:
            for lesson in u.get("lessons", []):
                out.setdefault(term, {}).setdefault(lesson, u["unit"])
    return out


def _load():
    files, stamp = _stamp()
    if stamp == _cache["stamp"]:
        return _cache["banks"]
    banks = {}  # (subject, term, edition or "", unit) -> {"choice": [...], "fill": [...]}
    lessons = _lesson_units()
    math_units = json.loads((ROOT / "sites" / "math" / "units.json").read_text(encoding="utf-8"))
    game_slots = {}  # 数学 game -> [(edition, term, unit)]
    for edition, terms in math_units.items():
        for term, units in terms.items():
            for i, u in enumerate(units, 1):
                for game in u["games"]:
                    game_slots.setdefault(game, []).append((edition, term, i))

    from sites import CHINESE, ENGLISH

    terms_of_games = {"chinese": CHINESE.game_grades, "english": ENGLISH.game_grades}

    def add(key, kind, item):
        banks.setdefault(key, {"choice": [], "fill": []})[kind].append(item)

    for path in files:
        subject = path.parent.parent.name
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except ValueError:
            continue
        questions = data.get("questions") if isinstance(data, dict) else None
        if not isinstance(questions, list):
            continue
        m = re.match(r"g(\d)t(\d)-", path.name)
        term = f"g{m[1]}-t{m[2]}" if m else terms_of_games.get(subject, {}).get(path.stem)
        for q in questions:
            if not isinstance(q, dict):
                continue
            item = as_choice(q)
            kind = "choice"
            if not item and subject == "math":
                item, kind = as_fill(q), "fill"
            if not item:
                continue
            item["src"] = f"bank:{path.stem}:{q.get('id', '')}"
            if subject == "math":
                for edition, t, unit in game_slots.get(path.stem, []):
                    add(("math", t, edition, unit), kind, item)
            elif subject == "chinese" and term:
                unit = unit_number(q.get("unit")) or lessons.get(term, {}).get((q.get("source") or {}).get("lesson"))
                if unit:
                    add(("chinese", term, "", unit), kind, item)
            elif subject == "english" and term and q.get("unit"):
                add(("english", term, "", str(q["unit"]).upper()), kind, item)
    _cache.update(stamp=stamp, banks=banks)
    return banks


FAMILIES = [
    # (subject, type, pattern of the section title, family, game-bank items fit) — sections of one family share items
    ("chinese", "choice", r"字词选择|字词小能手|字词百花园|句子练习|句子小能手|句子训练营|字词句运用|^选一选$|认一认，选一选", "cn-choice", True),
    ("chinese", "fill", r"看拼音", "cn-pinyin", False),
    ("chinese", "fill", r"积累|背一背|默写", "cn-recite", False),
    ("chinese", "judge", r"判断", "cn-judge", False),
    ("english", "choice", r"单项选择|情景交际|选择题", "en-choice", True),
    ("english", "fill", r"根据提示补全句子|补全句子和对话", "en-hint", False),
    ("math", "choice", r"选择|选一选", "m-choice", True),
    ("math", "fill", r"填空|填一填", "m-fill", True),
    ("math", "judge", r"判断", "m-judge", False),
    ("math", "calc", r"口算|直接写出得数", "m-oral", False),
    ("math", "calc", r"解决问题", "m-word", False),
    ("math", "calc", r"脱式计算", "m-steps", False),
    ("math", "calc", r"竖式|笔算", "m-vertical", False),
]


def bare_title(title):
    """'三、字词小能手（选择）。' -> '字词小能手'."""
    title = re.sub(r"^[一二三四五六七八九十]+[、.．]\s*", "", title or "")
    title = re.sub(r"[（(][^）)]*[）)]", "", title)
    return title.strip().rstrip("。.")


def family(subject, sec):
    """(family, game-bank items fit): sections of one family take each other's items; any other section only its own
    title's (listening sections also by title: what is asked differs)."""
    kind, title = section_type(sec), bare_title(sec.get("title"))
    for s, t, pattern, name, bank in FAMILIES:
        if s == subject and t == kind and re.search(pattern, title):
            return name, bank
    return f"{subject}-{kind}-{title}", False


def bank_items(paper, kind):
    """Game-bank items of a unit paper's unit, as paper items of kind choice / fill."""
    if paper["kind"] != "unit":
        return []
    banks = _load()
    if paper["subject"] == "english":
        units = [u.upper() for u in re.findall(r"[UM]\d+", str(paper.get("unit") or "").upper())]
        m = re.fullmatch(r"([UM])(\d+)-[UM](\d+)", str(paper.get("unit") or "").upper())
        if m:
            units = [f"{m[1]}{n}" for n in range(int(m[2]), int(m[3]) + 1)]
        keys = [("english", paper["term"], "", u) for u in units]
    else:
        keys = [(paper["subject"], paper["term"], paper.get("edition") or "", unit_number(paper.get("unit")))]
    out = []
    for key in keys:
        out += banks.get(key, {}).get(kind, [])
    return out


def section_type(sec):
    types = {it["type"] for it in sec["items"]}
    return types.pop() if len(types) == 1 else None


SHARED = re.compile(r"上题|上一题|前一题|上面的|下面的词|方框|每个词只用一次|选词")


def poolable(sec):
    """A section whose items stand alone: no reading passage or word box, one type, no item that refers to another."""
    if sec.get("passage") or not section_type(sec) or section_type(sec) == "writing" or SHARED.search(sec.get("instruction") or ""):
        return False
    return not any(SHARED.search(it.get("prompt", "") + it.get("text", "")) for it in sec["items"])


def sibling_items(paper, all_papers, fam, with_audio):
    """期中 / 期末: items of the same family from the term's unit papers (期中: the first half of its units)."""
    if paper["kind"] == "unit":
        return []
    units = [
        p
        for p in all_papers.values()
        if p["kind"] == "unit" and p["subject"] == paper["subject"] and p["term"] == paper["term"] and p.get("edition") == paper.get("edition")
    ]
    units.sort(key=lambda p: unit_number(p.get("unit")) or 0)
    if paper["kind"] == "mid":
        units = units[: max(1, (len(units) + 1) // 2)]
    out = []
    for p in units:
        for sec in p["sections"]:
            if not poolable(sec) or family(p["subject"], sec)[0] != fam:
                continue
            for it in sec["items"]:
                if bool(it.get("audio")) == with_audio:
                    out.append(dict(it, src=f"{p['id']}:{it['id']}"))
    return out


def outside_items(paper, sec, all_papers):
    """Items a poolable section may draw besides its own."""
    fam, bank = family(paper["subject"], sec)
    with_audio = any(it.get("audio") for it in sec["items"])
    out = bank_items(paper, section_type(sec)) if bank and not with_audio else []
    out += sibling_items(paper, all_papers, fam, with_audio)
    seen = {json.dumps([it.get("prompt"), it.get("text")], ensure_ascii=False) for it in sec["items"]}
    return [it for it in out if json.dumps([it.get("prompt"), it.get("text")], ensure_ascii=False) not in seen]


def draw(paper, all_papers, rng=None):
    """A fresh copy of the paper: {"sections": [...]} with every item complete (answers included) and numbered
    "<section>.<n>" like the paper files; each item keeps "src", where it came from."""
    rng = rng or random.Random()
    sections = []
    for si, sec in enumerate(paper["sections"], 1):
        own = [dict(it, src=f"{paper['id']}:{it['id']}") for it in sec["items"]]
        slots = [it["score"] for it in sec["items"]]
        if poolable(sec):
            outside = outside_items(paper, sec, all_papers)
            n = len(own)
            k = min(len(outside), n // 2)  # at most half from outside: the rest are the paper's own
            picked = rng.sample(own, n - k) + rng.sample(outside, k)
            rng.shuffle(picked)
        else:
            picked = own
        items = []
        for i, (it, score) in enumerate(zip(picked, slots), 1):
            it = dict(it, id=f"{si}.{i}", score=score)
            if it["type"] == "choice" and not re.search(r"以上|都不对|都对|都正确|都错", "".join(map(str, it["options"]))):
                it["options"] = rng.sample(it["options"], len(it["options"]))
            items.append(it)
        sections.append({k: sec[k] for k in ("title", "instruction", "passage") if sec.get(k)} | {"items": items})
    return {"sections": sections}


def pool_sizes(paper, all_papers):
    """Per section: (slots, items it may be drawn from) — for the tests and checks."""
    return [
        (len(sec["items"]), len(sec["items"]) + (len(outside_items(paper, sec, all_papers)) if poolable(sec) else 0))
        for sec in paper["sections"]
    ]
