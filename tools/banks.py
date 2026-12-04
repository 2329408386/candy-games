"""Question banks: the single source of every game's questions.

  python tools/banks.py --check    validate every bank, its file format and the generated docs (run by the tests)
  python tools/banks.py --fix      rewrite banks in the canonical format and regenerate docs/<site>/*.md

Each game has sites/<site>/banks/<game>.json:
  type       renderer in shared-static/pk/ ("choice", "blanks", "tiles", "expand", "edit", "measure", "read",
             "handwrite" or "modes": hands-on modes mixed with choice questions, see types/modes.js)
  draw       how each player's 20 questions are drawn (see draw_plans); pk-core.js scales it to the 5—30 chosen in 设置
  ui         per-game options for the renderer (task, instruction, blankOptions, lettered, allowUnusedCards,
             joiner: text between word cards, units/unitNames: the start page offers 期末综合 or one unit)
English questions may add unit (one of ui.units), audio (a recording in sites/<site>/static/audio/, transcript
audioText), pictures (options shown as pictures) and figure "pic" with pic (pictures drawn under the question).
  meta       provenance shared by all questions
  questions  every question has id, explanation and source.label (shown above the question);
             source.detailTitle/source.detail are shown under the feedback
"""

import argparse, json, math, re, sys
from collections import Counter
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from sites import SITES  # noqa: E402

PER_PLAYER = 20
FACTORS = {"毫米": 1, "厘米": 10, "分米": 100, "米": 1000, "千米": 1000000}
EIGHT = {
    (0, -1): "北",
    (1, -1): "东北",
    (1, 0): "东",
    (1, 1): "东南",
    (0, 1): "南",
    (-1, 1): "西南",
    (-1, 0): "西",
    (-1, -1): "西北",
}
BLANK = re.compile(r"\[(\d+)\]")
RHETORICAL_MARKS = ("难道", "怎么", "什么", "吗", "呢", "？")
NEGATIONS = ("不", "没", "没有", "不能", "不会", "不肯", "从不")


def bank_path(site, game):
    return ROOT / "sites" / site / "banks" / f"{game}.json"


def load(site, game):
    return json.loads(bank_path(site, game).read_text(encoding="utf-8"))


# ---- canonical file format: short values stay on one line, everything else is expanded ----
def dumps(value, indent=0, width=118):
    flat = json.dumps(value, ensure_ascii=False)
    if not isinstance(value, (dict, list)) or len(flat) + indent <= width and indent > 0:
        return flat
    pad, inner = " " * indent, " " * (indent + 1)
    if isinstance(value, dict):
        if not value:
            return "{}"
        items = [f"{inner}{json.dumps(k, ensure_ascii=False)}: {dumps(v, indent + 1, width)}" for k, v in value.items()]
        return "{\n" + ",\n".join(items) + "\n" + pad + "}"
    if not value:
        return "[]"
    return "[\n" + ",\n".join(inner + dumps(v, indent + 1, width) for v in value) + "\n" + pad + "]"


def canonical(bank):
    return dumps(bank) + "\n"


# ---- drawing ----
def draw_key(q, by):
    return "/".join(str(q.get(field)) for field in by)


def draw_plans(bank):
    """Every per-player quota the game may use: [{key: count}], or [None] for a plain random draw."""
    draw = bank["draw"]
    if "count" in draw:
        return [None]
    return draw.get("alternatives") or [draw["counts"]]


# ---- per-type checks; each returns a list of problems for one question ----
def audio_dir(site):
    return ROOT / "sites" / site / "static" / "audio"


def check_english(q, bank, site):
    """Fields shared by the English games: unit, audio and pictures (picture names are checked in test_engine.cjs)."""
    errors = []
    units = bank["ui"].get("units")
    if units and q.get("unit") not in units:
        errors.append(f"unit 不在 ui.units 中：{q.get('unit')}")
    if "audio" in q:
        if not q.get("audioText"):
            errors.append("有录音但缺少 audioText")
        if not (audio_dir(site) / q["audio"]).is_file():
            errors.append(f"缺少录音文件 {q['audio']}（运行 tools/english_audio.py）")
    if q.get("figure") == "pic" and not q.get("pic"):
        errors.append("figure 为 pic 但缺少 pic")
    return errors


def check_choice(q, bank, game):
    errors = []
    options = q.get("options") or []
    if not isinstance(q.get("prompt"), str) or not q["prompt"]:
        errors.append("缺少题干")
    if len(options) < 2 or len(set(map(str, options))) != len(options):
        errors.append(f"选项少于2个或重复：{options}")
    if q.get("answer") not in options:
        errors.append(f"答案 {q.get('answer')!r} 不在选项中")
    if "focus" in q:
        start, length = q["focus"]
        if not (0 <= start and length > 0 and start + length <= len(q["prompt"])):
            errors.append(f"focus 越界：{q['focus']}")
        elif q.get("blank") and q["prompt"].count(q["prompt"][start : start + length]) > 1:
            errors.append("挖空的字在句中其他位置出现，答案会被看到")
    elif q.get("blank"):
        errors.append("blank 需要 focus")
    if q.get("blank") and q["prompt"][q["focus"][0] : q["focus"][0] + q["focus"][1]] != q["answer"]:
        errors.append("空格处原字与答案不一致")
    if "targetWord" in q and q["prompt"][q["focus"][0]] not in q["targetWord"]:
        errors.append("标出的字不在目标词中")
    if game == "grammar":
        if len(options) != 3:
            errors.append("句子小侦探每题应有3个选项")
        if q.get("prompt", "").count("___") != 1:
            errors.append("句子小侦探的题干应有且只有一处 ___")
    if game == "similar-char":
        if not 3 <= len(options) <= 5:
            errors.append("形近字题应有3~5个选项（2~4个干扰字）")
        if q.get("origin") not in ("textbook", "extension"):
            errors.append("缺少 origin")
    if game == "conversion":
        given = (
            sum(v * FACTORS[u] for v, u in zip(q["givenParts"], q["givenUnits"]))
            if "givenParts" in q
            else q["given"] * FACTORS[q["fromUnit"]]
        )
        if given != q["answer"] * FACTORS[q["toUnit"]]:
            errors.append(f"换算答案错误：{q['prompt']} = {q['answer']}{q['toUnit']}")
    if game == "mental":
        expected = q["a"] + q["b"] if q["operator"] == "+" else q["a"] - q["b"]
        if expected != q["answer"]:
            errors.append(f"口算答案错误：{q['a']}{q['operator']}{q['b']}={q['answer']}")
    if game == "directions":
        if q["category"] == "eight":
            dx, dy = q["target"]["x"] - q["ref"]["x"], q["target"]["y"] - q["ref"]["y"]
            sign = (dx > 0) - (dx < 0), (dy > 0) - (dy < 0)
            if abs(dx) != abs(dy) and dx and dy or EIGHT.get(sign) != q["answer"]:
                errors.append(f"方向答案错误：{q['answer']}")
        else:
            target = (q["ref"]["clock"] + 6) % 12 if q["target"].get("center") else q["target"]["clock"]
            if q["ref"].get("center"):
                target = q["target"]["clock"]
            expected = (target - q["heading"]) % 12 or 12
            if expected != q["answer"]:
                errors.append(f"几点钟方向答案错误：{q['answer']}，应为{expected}")
    return errors


def check_blanks(q, bank, game):
    errors, options = [], set(bank["ui"]["blankOptions"])
    slots = [int(i) for i in BLANK.findall(q["text"])]
    if slots != list(range(len(slots))) or not slots:
        errors.append("横线编号必须从[0]起连续")
    capacities = q.get("capacities", [1] * len(slots))
    for answers in [q["answers"]] + q.get("acceptedAnswers", []):
        if len(answers) != len(slots) or len(capacities) != len(slots):
            errors.append("答案数与横线数不一致")
            continue
        for answer, capacity in zip(answers, capacities):
            if len(answer) != capacity or not set(answer) <= options:
                errors.append(f"答案 {answer!r} 与横线容量 {capacity} 或可选符号不符")
    if q["acceptedAnswers"][0] != q["answers"] if "acceptedAnswers" in q else False:
        errors.append("acceptedAnswers 第一项必须是标准答案")
    filled = BLANK.sub(lambda m: q["answers"][int(m.group(1))], q["text"])
    if filled != q["complete"]:
        errors.append(f"填入答案后与完整句不一致：{filled}")
    return errors


def tile_order_ok(cards, answer, use_all, joiner=""):
    """Can the answer be spelled by joining distinct cards with joiner (all of them when use_all)?"""
    texts = [c["text"] for c in cards]

    def search(rest, left, first):
        if not rest:
            return not use_all or not left
        if not first:
            if not rest.startswith(joiner):
                return False
            rest = rest[len(joiner) :]
        return any(rest.startswith(t) and search(rest[len(t) :], left[:i] + left[i + 1 :], False) for i, t in enumerate(left))

    return search(answer, texts, True)


def tile_keep_ok(cards, answer):
    """Can the answer be obtained by keeping some cards in their order?"""
    texts = [c["text"] for c in cards]

    def search(i, rest):
        if i == len(texts):
            return not rest
        return search(i + 1, rest) or rest.startswith(texts[i]) and search(i + 1, rest[len(texts[i]) :])

    return search(0, answer)


def expand_answers(q):
    """Every sentence the slots allow: each slot puts one of its words at one of its positions, positions distinct."""
    tokens, results = q["tokens"], []

    def walk(i, placed):
        if i == len(q["slots"]):
            ins = dict(placed)
            text = "".join(ins.get(k, "") + t for k, t in enumerate(tokens)) + ins.get(len(tokens), "")
            if text not in results:
                results.append(text)
            return
        slot = q["slots"][i]
        for pos in slot["positions"]:
            for word in slot["words"]:
                if pos not in dict(placed) and word not in dict(placed).values():
                    walk(i + 1, placed + [(pos, word)])

    walk(0, [])
    return results


def check_expand(q, bank, game):
    errors, tokens = [], q.get("tokens", [])
    if "".join(tokens) != q.get("base"):
        errors.append("tokens 拼起来不等于原句")
    slots = q.get("slots", [])
    if len(slots) < 2:
        errors.append("至少要扩写两处")
    words = [w for s in slots for w in s["words"]]
    for s in slots:
        if not s["positions"] or not all(0 <= p <= len(tokens) for p in s["positions"]):
            errors.append(f"插入位置超出范围：{s}")
    if not set(words) <= set(q.get("cards", [])):
        errors.append("扩写用词不在词卡中")
    if len(set(q.get("cards", []))) != len(q.get("cards", [])):
        errors.append("词卡重复")
    if len(q.get("cards", [])) - len(set(words)) < 2:
        errors.append("至少要有两张干扰词卡")
    expected = expand_answers(q) if not errors else []
    if not errors and q.get("answers") != expected:
        errors.append(f"answers 应为 slots 的全部组合：{expected[:3]}…")
    if not q["source"].get("type") or q.get("origin") not in ("textbook", "extension"):
        errors.append("缺少 origin 或来源类型")
    return errors


def check_tiles(q, bank, game):
    errors, kind = [], q.get("kind")
    if not q.get("answers"):
        return ["缺少答案"]
    if kind in ("order", "keep"):
        ids = [c["id"] for c in q["cards"]]
        if len(set(ids)) != len(ids):
            errors.append("词卡 id 重复")
    for answer in q["answers"]:
        tail = q.get("tail", "")
        if kind == "order" and not (
            answer.endswith(tail)
            and tile_order_ok(
                q["cards"], answer[: len(answer) - len(tail)], not bank["ui"].get("allowUnusedCards"), bank["ui"].get("joiner", "")
            )
        ):
            errors.append(f"词卡拼不出答案：{answer}")
        if kind == "keep" and not (answer.endswith(tail) and tile_keep_ok(q["cards"], answer[: len(answer) - len(tail)])):
            errors.append(f"按顺序选词卡得不到答案：{answer}")
        if kind == "keep" and answer == q["prompt"]:
            errors.append("答案与原句相同，没有缩写")
    if kind == "keep":
        if "".join(c["text"] for c in q["cards"]) + q.get("tail", "") != q["prompt"]:
            errors.append("词卡按顺序拼起来不等于原句")
        if q.get("origin") not in ("textbook", "extension"):
            errors.append("缺少 origin")
        for c in q["cards"]:
            if c["text"] in NEGATIONS and not all(c["text"] in a for a in q["answers"]):
                errors.append(f"否定词“{c['text']}”应当保留")
    if kind not in ("order", "keep"):
        errors.append(f"未知题型 {kind}")
    if game == "rhetorical":
        texts = [c["text"] for c in q["cards"]]
        missing = [m for m in RHETORICAL_MARKS if m in q["prompt"] and m not in texts and m not in q["answers"][0]]
        if missing:
            errors.append(f"原句里的反问词没有放进词卡：{'、'.join(missing)}")
    return errors


def apply_edit(q, e):
    """The sentence after one edit; mirrors applyEdit in shared-static/pk/types/edit.js."""
    texts = {t["id"]: t["text"] for t in q["tokens"]}
    if e["kind"] == "insert":
        return q["original"][: e["position"]] + e["value"] + q["original"][e["position"] :]
    if e["kind"] == "swap":
        a, b = e["first"], e["second"]
        return "".join(texts[b] if t["id"] == a else texts[a] if t["id"] == b else t["text"] for t in q["tokens"])
    replacement = "" if e["kind"] == "delete" else e["value"]
    return "".join(replacement if t["id"] == e["target"] else t["text"] for t in q["tokens"])


def check_edit(q, bank, game):
    errors = [] if q.get("category") and q.get("subtype") else ["缺少 category 或 subtype"]
    if "".join(t["text"] for t in q["tokens"]) != q["original"]:
        errors.append("字词块拼不回原句")
    if q["original"] == q["corrected"]:
        errors.append("原句与改正句相同")
    starts = {0}
    for t in q["tokens"]:
        starts.add(max(starts) + len(t["text"]))
    results = []
    for e in q["accepted"]:
        if e["kind"] in ("replace", "insert") and e["value"] not in q["candidates"]:
            errors.append(f"字词卡中没有 {e['value']}")
        if e["kind"] == "insert" and e["position"] not in starts:
            errors.append(f"插入位置 {e['position']} 不在字词块之间")
        results.append(apply_edit(q, e))
    # accepted[0] is the standard correction; any further edits are other fixes that also keep the meaning.
    if not results or results[0] != q["corrected"]:
        errors.append(f"标准修改得不到改正句：{results[:1]}")
    if q["original"] in results or len(set(results)) != len(results):
        errors.append("其他改法与原句或彼此重复")
    return errors


def check_measure(q, bank, game):
    errors, units, parts = [], q["answerUnits"], q["answerParts"]
    if q["endMm"] - q["startMm"] != q["lengthMm"] or not 0 <= q["startMm"] < q["endMm"] <= q["rulerLengthMm"]:
        errors.append("起点、终点与长度不一致或超出尺子")
    if sum(v * FACTORS[u] for v, u in zip(parts, units)) != q["lengthMm"]:
        errors.append("答案各部分加起来不等于长度")
    if len(units) == 2:
        big, small = FACTORS[units[0]], FACTORS[units[1]]
        if big // small != 10:
            errors.append(f"复名数应使用相邻单位：{units}")
        if parts[1] >= big // small:
            errors.append("小单位部分应小于进率")
    if q["answer"] != "".join(f"{v}{u}" for v, u in zip(parts, units)):
        errors.append(f"answer 文本与各部分不一致：{q['answer']}")
    return errors


def check_read(q, bank, game):
    """读句子: the sentence the child reads (text), its meaning (zh) and the model reading (audio = text)."""
    errors = []
    if not q.get("text") or not q.get("zh"):
        errors.append("缺少 text 或 zh")
    if not q.get("audio") or q.get("audioText") != q.get("text"):
        errors.append("示范录音的 audioText 必须与 text 相同")
    return errors


HANDWRITE_KINDS = {"upper-to-lower": 1, "lower-to-upper": 1}


def check_handwrite(q, bank, game):
    """字母奇妙屋: answer is the letters to write, one per box ("Bb", "b" or "B")."""
    errors = []
    answer = q.get("answer", "")
    if q.get("kind") not in HANDWRITE_KINDS:
        return [f"未知 kind {q.get('kind')}"]
    if len(answer) != HANDWRITE_KINDS[q["kind"]] or not answer.isascii() or not answer.isalpha():
        errors.append(f"answer 应为 {HANDWRITE_KINDS[q['kind']]} 个字母：{answer}")
    elif len(answer) == 2 and (answer[0] != answer[0].upper() or answer[1] != answer[0].lower()):
        errors.append(f"两格题应先大写后小写：{answer}")
    if q["kind"] == "upper-to-lower" and q.get("shown") != answer.upper():
        errors.append("shown 应为对应大写")
    if q["kind"] == "lower-to-upper" and q.get("shown") != answer.lower():
        errors.append("shown 应为对应小写")
    if q.get("audio"):
        errors.append("字母奇妙屋不播放读音，不应有 audio")
    return errors


def oral_division(total, count):
    """Division taught by 三年级上册: 表内除法（24÷3）, 每一位都能整除（84÷4）, or 整十整百 ÷ 一位数（240÷3）."""
    if total % count:
        return False
    if count < 10 and total // count < 10:
        return True
    if all(int(d) % count == 0 for d in str(total)):
        return True
    trimmed = total
    while trimmed % 10 == 0:
        trimmed //= 10
    return total != trimmed and count < 10 and trimmed % count == 0


def angle_class(points, i):
    """Exact kind of a polygon's vertex from its coordinates; None when too close to a right angle to judge by eye."""
    n = len(points)
    (x, y), (ax, ay), (bx, by) = points[i], points[i - 1], points[(i + 1) % n]
    u, v = (ax - x, ay - y), (bx - x, by - y)
    dot = u[0] * v[0] + u[1] * v[1]
    if dot == 0:
        return "right"
    deg = math.degrees(math.acos(dot / (math.hypot(*u) * math.hypot(*v))))
    if abs(deg - 90) < 15:
        return None
    return "acute" if deg < 90 else "obtuse"


def is_convex(points):
    n, signs = len(points), set()
    for i in range(n):
        (ax, ay), (bx, by), (cx, cy) = points[i], points[(i + 1) % n], points[(i + 2) % n]
        cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx)
        if cross:
            signs.add(cross > 0)
    return len(signs) == 1


KIND_NAME = {"right": "直角", "acute": "锐角", "obtuse": "钝角"}
CUT_CORNERS = {"two-corners": 3, "corner-side": 4, "two-sides": 5}


def deg_kind(deg):
    return "right" if deg == 90 else "acute" if deg < 90 else "obtuse"


def check_outfit(q):
    errors = []
    calc = q.get("calc")
    if q.get("mode") == "dress":
        names = [i["name"] for i in q["tops"] + q["bottoms"]]
        if len(set(names)) != len(names):
            errors.append("衣服名字重复")
        if len(q["tops"]) * len(q["bottoms"]) > 9:
            errors.append("换装题最多 9 套，否则点不完")
    elif q["category"] == "missing":
        all_lines = {f"{t['name']}＋{b['name']}" for t in q["rows"][0]["items"] for b in q["rows"][1]["items"]}
        gone = all_lines - set(q["table"])
        if gone != {q["answer"]} or len(q["table"]) != len(all_lines) - 1:
            errors.append(f"记录表应正好漏一套：{gone}")
        if any(o != q["answer"] and o not in q["table"] for o in q["options"]):
            errors.append("干扰项应是记录表里已有的搭配")
    elif calc["kind"] == "product":
        if math.prod(calc["factors"]) != q["answer"]:
            errors.append(f"搭配数错误：{calc['factors']} → {q['answer']}")
        if "rows" in q and [len(r["items"]) for r in q["rows"]] != calc["factors"]:
            errors.append("图上的件数和算式不一致")
        if "route" in q and [q["route"]["n1"], q["route"]["n2"]] != calc["factors"]:
            errors.append("路线图的条数和算式不一致")
    elif calc["kind"] == "quotient":
        if calc["known"] * q["answer"] != calc["total"]:
            errors.append(f"反推错误：{calc}")
    return errors


def check_angles(q):
    errors = []
    fig = q.get("fig", {})
    if q.get("mode") == "turn":
        if q["start"] % q["step"] or not q["step"] <= q["start"] <= 180 - q["step"]:
            errors.append("起始角度不在转动范围内")
        if deg_kind(q["start"]) == q["target"]:
            errors.append("一开始就已经符合要求")
        if q["target"] == "right" and 90 % q["step"]:
            errors.append("每次转动的角度转不到直角")
    elif q.get("mode") == "pick":
        points = q["points"]
        if not is_convex(points):
            errors.append("图形不是凸多边形，角的类别难以判断")
        kinds = [angle_class(points, i) for i in range(len(points))]
        if None in kinds:
            errors.append(f"有接近直角的角，不好辨认：{kinds}")
        if [i for i, k in enumerate(kinds) if k == q["target"]] != q["answer"]:
            errors.append(f"答案和坐标算出的不一致：{kinds} → {q['answer']}")
        if not q["answer"]:
            errors.append("没有可选的角")
    elif fig.get("kind") == "angle":
        if KIND_NAME[deg_kind(fig["deg"])] != q["answer"]:
            errors.append(f"看图辨角答案错误：{fig['deg']} → {q['answer']}")
    elif fig.get("kind") == "clock":
        h = fig["hour"]
        if KIND_NAME[deg_kind(min(h, 12 - h) * 30)] != q["answer"]:
            errors.append(f"钟面角答案错误：{h}时 → {q['answer']}")
    elif fig.get("kind") == "compare":
        a, b = fig["a"]["deg"], fig["b"]["deg"]
        if ("角①大" if a > b else "角②大" if b > a else "一样大") != q["answer"]:
            errors.append(f"比较角的答案错误：{a}、{b} → {q['answer']}")
    elif fig.get("kind") == "rays":
        n = len(fig["rays"])
        if n * (n - 1) // 2 != q["answer"]:
            errors.append(f"数角错误：{n} 条线 → {q['answer']}")
    elif fig.get("kind") == "poly":
        points = fig["points"]
        want = len(points) if q["count"] == "all" else [angle_class(points, i) for i in range(len(points))].count(q["count"])
        if want != q["answer"]:
            errors.append(f"数角错误：应为 {want}")
    elif fig.get("kind") == "cut":
        if CUT_CORNERS[fig["cut"]] != q["answer"]:
            errors.append(f"剪角答案错误：{fig['cut']} → {q['answer']}")
    return errors


def check_odometer(q):
    errors = []
    # 三年级的孩子算一千以内的数：题里出现的里程、读数、答案都不超过 1000。
    text = json.dumps({k: v for k, v in q.items() if k != "source"}, ensure_ascii=False)
    big = sorted({int(n) for n in re.findall(r"\d+", text) if int(n) > 1000})
    if big:
        errors.append(f"出现超过 1000 的数：{big}")
    stops = q.get("stops")
    if stops and [s["km"] for s in stops] != sorted({s["km"] for s in stops}):
        errors.append("里程应从小到大且不重复")
    calc = q.get("calc", {})
    km = [s["km"] for s in stops] if stops else []
    want = None
    if q.get("mode") == "drive":
        if abs(km[q["answer"]] - km[q["from"]]) != q["km"] or q["answer"] == q["from"]:
            errors.append(f"开到哪一站错误：{q['km']} → {q['answer']}")
        return errors
    kind = calc.get("kind")
    if kind == "between":
        want = km[calc["to"]] - km[calc["from"]]
    elif kind == "sum":
        want = km[calc["to"]] - km[calc["from"]]
    elif kind == "round":
        want = 2 * (km[calc["to"]] - km[calc["from"]])
    elif kind == "back":
        want = (km[calc["far"]] - km[calc["from"]]) + (km[calc["far"]] - km[calc["to"]])
    elif kind == "meaning":
        a, b = calc["from"], calc["to"]
        if f"{km[b]}－{km[a]}" not in q["prompt"] or q["answer"] != f"{stops[a]['name']}—{stops[b]['name']}":
            errors.append("算式和答案的两站不一致")
        if any(o.split("—")[0] == o.split("—")[1] for o in q["options"]):
            errors.append("选项的两站相同")
    elif kind == "reading":
        r = [x["value"] for x in q["readings"]]
        if r != sorted(r):
            errors.append("读数应递增")
        want = r[calc["to"]] - r[calc["from"]]
    elif kind == "before":
        want = q["readings"][0]["value"] - calc["driven"]
    elif kind == "enough":
        need = calc["target"] - q["readings"][-1]["value"]
        if ("够" if calc["fuel"] >= need else "不够") != q["answer"] or need <= 0:
            errors.append(f"够不够错误：还要 {need}，能跑 {calc['fuel']}")
    else:
        errors.append(f"未知的里程题：{kind}")
    if want is not None:
        if q["fields"][0]["answer"] != str(want):
            errors.append(f"路程错误：应为 {want}，题库 {q['fields'][0]['answer']}")
        if kind in ("between", "reading", "before") and not 0 < want <= 1000:
            errors.append(f"结果超出范围：{want}")
    return errors


FORMULA = str.maketrans({"×": "*", "÷": "/", "＋": "+", "－": "-"})


def eval_formula(text):
    if not re.fullmatch(r"[\d×÷＋－()]+", text):
        raise ValueError(text)
    return eval(text.translate(FORMULA), {"__builtins__": {}})  # text is limited to digits and operators above


def check_shop(q):
    errors = []
    calc = q.get("calc", {})
    if q.get("mode") == "cart":
        total = sum(q["items"][o["item"]]["price"] * o["count"] for o in q["order"])
        if str(total) != str(q["total"]):
            errors.append(f"总价错误：应为 {total}")
        if len({o["item"] for o in q["order"]}) != len(q["order"]):
            errors.append("订单重复")
    elif q["category"] == "enough":
        cost = calc["price"] * calc["count"]
        if q.get("mode") == "fill":
            if str(abs(calc["wallet"] - cost)) != q["fields"][0]["answer"]:
                errors.append("找零或差额错误")
            if calc["wallet"] < cost and "差" not in q["prompt"]:
                errors.append("钱不够却没问还差多少")
        elif ("够" if calc["wallet"] >= cost else "不够") != q["answer"]:
            errors.append(f"够不够错误：{cost} 元，有 {calc['wallet']} 元")
    elif q["category"] == "most":
        n, r = q["fields"][0]["answer"], q["fields"][1]["answer"]
        if calc["wallet"] != int(n) * calc["price"] + int(r) or not 0 <= int(r) < calc["price"]:
            errors.append("最多买几个错误")
        if calc["price"] > 9 or int(n) > 9:
            errors.append("超出表内除法范围")
    elif q["category"] == "price":
        if int(q["fields"][0]["answer"]) * calc["count"] != calc["total"]:
            errors.append("单价错误")
        if not oral_division(calc["total"], calc["count"]):
            errors.append(f"{calc['total']}÷{calc['count']} 超出三上的除法范围")
    elif q["category"] == "formula":
        if eval_formula(q["answer"]) != q["result"]:
            errors.append(f"算式错误：{q['answer']} ≠ {q['result']}")
        if [o for o in q["options"] if o != q["answer"] and eval_formula(o) == q["result"]]:
            errors.append("干扰算式的结果也对")
    elif q["category"] == "deal":
        each = {s["name"]: s["total"] / s["count"] for s in q["stores"]}
        cheapest = min(each.values())
        if [n for n, v in each.items() if v == cheapest] != [q["answer"]]:
            errors.append(f"最便宜的店错误：{each}")
        for s in q["stores"]:
            if not oral_division(s["total"], s["count"]):
                errors.append(f"{s['total']}÷{s['count']} 超出三上的除法范围")
    return errors


def check_decimals(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "pay":
        if int(Decimal(q["priceText"].removesuffix("元")) * 100) != q["fen"]:
            errors.append(f"价格和分数不一致：{q['priceText']} / {q['fen']}")
    elif q.get("mode") == "stick":
        if not 0 < q["answer"] < q["metres"] * 10 or Decimal(calc["metres"]) * 10 != q["answer"]:
            errors.append(f"尺上位置错误：{calc} → {q['answer']}")
        if str(calc["metres"]) not in q["prompt"]:
            errors.append("题干里没有要找的小数")
    elif kind == "bug":
        if Decimal(q["fields"][0]["answer"]) * 10 != q["dm"]:
            errors.append(f"小虫位置错误：{q['dm']}分米 → {q['fields'][0]['answer']}米")
    elif kind == "convert":
        got = sum(Decimal(f["answer"]) * w for f, w in zip(q["fields"], calc["weights"]))
        if got != calc["value"]:
            errors.append(f"改写错误：应为 {calc['value']}，算得 {got}")
    elif kind == "compare":
        a, b = calc["a"], calc["b"]
        if (">" if a > b else "<" if a < b else "=") != q["answer"]:
            errors.append(f"比大小错误：{a}、{b} → {q['answer']}")
    elif kind == "cheapest":
        low = min(calc["prices"].values())
        if [k for k, v in calc["prices"].items() if v == low] != [q["answer"]]:
            errors.append(f"最便宜的店错误：{calc['prices']}")
    elif kind == "add" or kind == "sub":
        a, b = Decimal(calc["a"]), Decimal(calc["b"])
        want = a + b if kind == "add" else a - b
        if want != Decimal(q["fields"][0]["answer"]) or want < 0:
            errors.append(f"小数加减错误：{a}、{b} → {q['fields'][0]['answer']}")
        if a.as_tuple().exponent < -1 or b.as_tuple().exponent < -1:
            errors.append("加减只用一位小数")
    elif kind == "gate":
        gate = q["gate"]
        high = Decimal(str(gate["truck"])) + Decimal(str(gate["load"]))
        if high == Decimal(str(gate["limit"])) or ("能" if high < Decimal(str(gate["limit"])) else "不能") != q["answer"]:
            errors.append(f"限高判断错误：{gate} → {q['answer']}")
    return errors


# ---- 四年级上册 ----
CN_DIGITS = "零一二三四五六七八九"
LEVELS = ["", "万", "亿"]
PLACES = ["个位", "十位", "百位", "千位", "万位", "十万位", "百万位", "千万位", "亿位", "十亿位", "百亿位", "千亿位"]
UNITS = ["一", "十", "百", "千", "万", "十万", "百万", "千万", "亿", "十亿", "百亿", "千亿"]


def read_cn(n):
    """How a number is read aloud (四位分级): each level's trailing 0s are silent, a run of 0s inside or at the start
    of a level reads as one 零. 3080007 → 三百零八万零七; 120000 → 十二万."""
    if n == 0:
        return "零"
    groups, out, pending = [], "", False
    while n:
        groups.append(n % 10000)
        n //= 10000
    for level in range(len(groups) - 1, -1, -1):
        g, first = groups[level], level == len(groups) - 1
        if g == 0:  # a whole level of 0s between read digits: one 零 if anything is read after it
            pending = True
            continue
        for i, unit in ((3, "千"), (2, "百"), (1, "十"), (0, "")):
            d = g // 10**i % 10
            if d == 0:
                pending = pending or bool(out)
                continue
            if pending:
                out += "零"
            pending = False
            out += ("" if first and i == 1 and d == 1 and g < 20 else CN_DIGITS[d]) + unit
        out += LEVELS[level]
        pending = False  # a level's own trailing 0s stay silent
    return out


def round_to(n, unit):
    """四舍五入 to whole 万 (10**4) or 亿 (10**8), in that unit."""
    return (n + unit // 2) // unit


def check_bignum(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    n = q.get("number")
    if q.get("mode") == "beads":
        if not 0 < n < 10**9:
            errors.append("计数器只有亿位到个位 9 档")
        if calc.get("say") == "reading" and read_cn(n) not in q["prompt"]:
            errors.append(f"题干读法和数不一致：{read_cn(n)}")
    elif kind == "toread":
        if q["answer"] != read_cn(n):
            errors.append(f"读法错误：{n} 读作 {read_cn(n)}")
    elif kind == "zeros":
        want = [o for o in q["options"] if read_cn(int(o)).count("零") == calc["zeros"]]
        if want != [q["answer"]]:
            errors.append(f"读 {calc['zeros']} 个零的数应正好一个：{want}")
    elif kind == "write":
        if q["fields"][0]["answer"] != str(n) or (calc.get("say") == "reading" and read_cn(n) not in q["prompt"]):
            errors.append(f"写数错误：{read_cn(n)} 写作 {n}")
    elif kind == "parts":
        if sum(c * 10**p for p, c in calc["parts"]) != n or q["fields"][0]["answer"] != str(n):
            errors.append("由几个计数单位组成的数算错了")
    elif kind in ("place", "means"):
        s = str(n)
        p = len(s) - 1 - calc["index"]
        d = int(s[calc["index"]])
        want = PLACES[p] if kind == "place" else f"{d}个{UNITS[p]}"
        if d != calc["digit"] or s.count(str(d)) != 1 or q["answer"] != want:
            errors.append(f"数位答案错误：应为 {want}")
    elif kind == "fact":
        pass  # 概念题：答案在选项中即可（check_choice 已查）
    elif kind == "compare":
        a, b = calc["a"], calc["b"]
        if q["answer"] != (">" if a > b else "<" if a < b else "="):
            errors.append(f"比大小错误：{a} ? {b}")
    elif kind == "largest":
        want = max(int(o) for o in q["options"]) if calc["want"] == "max" else min(int(o) for o in q["options"])
        if int(q["answer"]) != want:
            errors.append("最大／最小的数选错了")
    elif kind in ("cards-max", "cards-min"):
        cards = sorted(calc["cards"], reverse=True)
        if kind == "cards-min":
            cards = sorted(calc["cards"])
            first = min(c for c in cards if c)
            cards.remove(first)
            cards = [first] + cards
        want = int("".join(map(str, cards)))
        if int(q["answer"]) != want or any(sorted(str(o)) != sorted("".join(map(str, calc["cards"]))) for o in q["options"]):
            errors.append(f"数字卡片答案错误：应为 {want}")
    elif kind == "exact":
        unit = calc["unit"]
        if n % unit or q["fields"][0]["answer"] != str(n // unit):
            errors.append("改写错误或不是整万／整亿数")
    elif kind == "approx":
        unit = calc["unit"]
        if n % unit == 0 or q["fields"][0]["answer"] != str(round_to(n, unit)):
            errors.append(f"近似数错误：应为 {round_to(n, unit)}")
    elif kind == "box":
        unit, target = calc["unit"], calc["target"]
        ok = [d for d in range(10) if round_to(int(calc["pattern"].replace("□", str(d))), unit) == target]
        want = max(ok) if calc["want"] == "max" else min(ok)
        if not ok or int(q["answer"]) != want:
            errors.append(f"□ 里应填 {ok}")
    elif kind == "symbol":
        if q["answer"] != ("＝" if calc["exact"] else "≈") or (n % calc["unit"] == 0) != calc["exact"]:
            errors.append("＝和≈判断错误")
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


def check_barchart(q):
    """条形统计图: answers recomputed from q.chart (items, scale, cells)."""
    errors = []
    c = q.get("chart") or {}
    kind = q.get("calc", {}).get("kind")
    scale, cells, unit = c.get("scale"), c.get("cells"), c.get("unit")
    items = c.get("items", [])
    answer = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")

    def fmt(x):
        return str(int(x)) if x == int(x) else str(x)

    if c:
        values = [v for it in items for v in ([it["a"], it["b"]] if "a" in it else [it["value"]])]
        if any(v <= 0 or v > scale * cells for v in values):
            errors.append(f"有数据画不进 {cells} 格（每格 {scale}）：{values}")
        if any(v * 2 % scale for v in values):
            errors.append("有数据不是整格或半格")
        if len({it["name"] for it in items}) != len(items):
            errors.append("项目名称重复")
    if q.get("mode") == "drawbar":
        heights = [it["value"] // scale for it in items]
        if any(it["value"] % scale for it in items):
            errors.append("画直条的数据必须是每格代表数的整数倍")
        want = "、".join(f"{it['name']} {k} 格" for it, k in zip(items, heights)) + f"（每格 {scale} {unit}）"
        if q.get("answerText") != want:
            errors.append(f"answerText 应为 {want}")
        if not 3 <= len(items) <= 5:
            errors.append("画直条题应有 3～5 个项目")
    elif kind == "value":
        if answer != str(items[q["calc"]["item"]]["value"]):
            errors.append("读数答案错误")
    elif kind in ("most", "least"):
        vals = [it["value"] for it in items]
        pick = max(vals) if kind == "most" else min(vals)
        names = [it["name"] for it in items if it["value"] == pick]
        if names != [answer]:
            errors.append(f"最多／最少应唯一且为 {names}")
    elif kind == "diff":
        vals = [it["value"] for it in items]
        if answer != str(max(vals) - min(vals)):
            errors.append("相差答案错误")
    elif kind == "sum":
        if answer != str(sum(it["value"] for it in items)):
            errors.append("总和答案错误")
    elif kind == "two":
        a, b = q["calc"]["items"]
        if a == b or answer != str(items[a]["value"] + items[b]["value"]):
            errors.append("两项之和答案错误")
    elif kind == "avg":
        total = sum(it["value"] for it in items)
        if total * 2 % len(items) or answer != fmt(total / len(items)):
            errors.append(f"平均数错误：应为 {total / len(items)}")
        if bool(q.get("decimal")) != (total % len(items) != 0):
            errors.append("平均数是小数时要有 decimal，整数时不要")
    elif kind == "total":
        key = "ab"[q["calc"]["series"]]
        if answer != str(sum(it[key] for it in items)):
            errors.append("某组总数错误")
    elif kind == "maxdiff":
        diffs = [abs(it["a"] - it["b"]) for it in items]
        best = [it["name"] for it, d in zip(items, diffs) if d == max(diffs)]
        if best != [answer]:
            errors.append(f"相差最多应唯一且为 {best}")
    elif kind == "who":
        it = items[q["calc"]["item"]]
        sa, sb = c["series"]
        if it["a"] == it["b"] or answer != f"{sa if it['a'] > it['b'] else sb}多 {abs(it['a'] - it['b'])} {unit}":
            errors.append("谁多、多多少答案错误")
    elif kind == "legend":
        if answer != c["series"][q["calc"]["series"]]:
            errors.append("图例答案错误")
    elif kind == "item":
        it = items[q["calc"]["item"]]
        if answer != str(it["a"] + it["b"]):
            errors.append("两组之和答案错误")
    elif kind == "scale":
        data, n = q["calc"]["data"], q["calc"]["cells"]
        fits = [int(o) for o in q["options"] if max(data) <= int(o) * n]
        if not fits or int(answer) != min(fits) or str(max(data)) not in q["prompt"]:
            errors.append(f"每格代表数应选能画下的最小的：{fits}")
    elif kind == "fact":
        pass
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


MUL_SPOTS = ["个位乘得的积算错了", "十位乘得的积算错了", "十位乘得的积没有和十位对齐", "最后相加算错了"]


def mul_nocarry(a, m):
    """a×m with every carry forgotten (the slip the 找错 questions show)."""
    s = str(a)
    return int(str(int(s[0]) * m) + "".join(str(int(c) * m % 10) for c in s[1:]))


def mul_change(f1, f2):
    num = den = 1
    for op, n in (f1, f2):
        if op == "乘":
            num *= n
        elif op == "除以":
            den *= n
    if num == den:
        return "积不变"
    if num % den == 0:
        return f"积乘 {num // den}"
    return f"积除以 {den // num}" if den % num == 0 else None


def check_multiply(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    a, b = q.get("a"), q.get("b")
    if q.get("mode") == "column":
        want = [str(a * (b % 10)), str(a * (b // 10) * 10), str(a * b)]
        if not 10 <= b <= 99 or b % 10 == 0:
            errors.append("竖式题的第二个乘数应是个位不为 0 的两位数")
        if q["rows"] != want:
            errors.append(f"竖式各步应为 {want}")
        if q.get("answerText") != f"{a}×{b}＝{a * b}（{want[0]}，{want[1]}）":
            errors.append("answerText 和竖式不一致")
    elif kind == "zeros":
        a0, b0, z = calc["a0"], calc["b0"], calc["zeros"]
        za, zb = len(str(a)) - len(str(a).rstrip("0")), len(str(b)) - len(str(b).rstrip("0"))
        if a != a0 * 10**za or b != b0 * 10**zb or za + zb != z or a0 % 10 == 0 or b0 % 10 == 0:
            errors.append("末尾有 0 的乘法：0 前面的数或 0 的个数不对")
        if [f["answer"] for f in q["fields"]] != [str(a0 * b0), str(a * b)]:
            errors.append(f"应为 {a0 * b0} 和 {a * b}")
    elif kind == "product":
        if q["fields"][0]["answer"] != str(a * b):
            errors.append(f"口算错误：{a}×{b}＝{a * b}")
    elif kind == "scale":
        na, nb = calc["na"], calc["nb"]
        if f"{calc['a']}×{calc['b']}＝{calc['a'] * calc['b']}" not in q["prompt"] or q["fields"][0]["answer"] != str(na * nb):
            errors.append(f"积的变化规律算错了：{na}×{nb}＝{na * nb}")
        ratio = na * nb / (calc["a"] * calc["b"])
        if not (ratio == 1 or ratio == int(ratio) or (1 / ratio) == int(1 / ratio)):
            errors.append("积变化的倍数不是整数")
    elif kind == "words":
        if q["answer"] != mul_change(calc["f1"], calc["f2"]):
            errors.append(f"积的变化应为 {mul_change(calc['f1'], calc['f2'])}")
    elif kind == "about":
        a, b, ra, rb = calc["a"], calc["b"], calc["ra"], calc["rb"]
        if ra % 100 or rb % 10 or abs(a - ra) > 5 or abs(b - rb) > 2:
            errors.append("估算的近似数不合理")
        if q["answer"] != str(ra * rb) or str(a * b) in map(str, q["options"]):
            errors.append(f"估算答案应为 {ra * rb}，选项里不能有准确值")
    elif kind == "enough":
        p, n, money = calc["price"], calc["count"], calc["money"]
        up = -(-p // 10) * 10 * (-(-n // 10) * 10)
        down = p // 10 * 10 * (n // 10 * 10)
        want = "够" if p * n <= money else "不够"
        if q["answer"] != want:
            errors.append(f"够不够判断错误：{p}×{n}＝{p * n}，带 {money}")
        if want == "够" and up > money or want == "不够" and down <= money:
            errors.append("估算不能直接判断够不够（估大／估小后结论不确定）")
    elif kind == "bug":
        err, sheet = calc["error"], q["sheet"]
        ones, tens = b % 10, b // 10
        r1 = mul_nocarry(a, ones) if err == 0 else a * ones
        r2 = mul_nocarry(a, tens) * 10 if err == 1 else a * tens * 10
        rows = [str(r1), str(r2 // 10) if err == 2 else str(r2)]
        total = int(rows[0]) + int(rows[1])
        if sheet[:2] != rows or (err == 3) == (int(sheet[2]) == total) or int(sheet[2]) == a * b:
            errors.append(f"找错竖式和错误类型 {err} 不一致：{sheet}")
        if err < 2 and r1 == a * ones and r2 == a * tens * 10:
            errors.append("这道竖式没有进位，看不出“忘了进位”")
        if q["answer"] not in (MUL_SPOTS[err], str(a * b)):
            errors.append(f"找错答案应为 {MUL_SPOTS[err]} 或 {a * b}")
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


# 数量关系小达人 (四年级上册·加法模型和乘法模型). Exec'd into tools/banks.py's namespace (uses eval_formula).
MODEL_RELATIONS = {
    "total": "总量＝分量＋分量",
    "part": "分量＝总量－分量",
    "cost": "总价＝单价×数量",
    "price": "单价＝总价÷数量",
    "count": "数量＝总价÷单价",
    "distance": "路程＝速度×时间",
    "speed": "速度＝路程÷时间",
    "time": "时间＝路程÷速度",
}
MODEL_ASK = {"add": ("total", "part"), "price": ("cost", "price", "count"), "trip": ("distance", "speed", "time")}
MODEL_METHOD = {"总价": "单价×数量", "单价": "总价÷数量", "数量": "总价÷单价", "路程": "速度×时间", "速度": "路程÷时间", "时间": "路程÷速度"}


def model_unknown(fig):
    """The one unknown of a figure, worked out from the other numbers; also returns any problem found."""
    if fig["kind"] == "bar":
        total, (a, b) = fig["total"], (p["value"] for p in fig["parts"])
        nones = [total, a, b].count(None)
        if nones != 1:
            return None, "线段图应正好一个“？”"
        if total is None:
            return a + b, ""
        known = a if b is None else b
        return (total - known, "") if total > known else (None, "总量应大于分量")
    if fig["kind"] == "shop":
        price, count, total = fig["price"], fig["count"], fig["total"]
        if [price, count, total].count(None) != 1:
            return None, "购物图应正好一个“？”"
        if total is None:
            return price * count, ""
        divisor = count if price is None else price
        if total % divisor:
            return None, "除不尽"
        if not (divisor < 10 or divisor % 10 == 0 and (divisor < 100 or divisor % 100 == 0)):
            return None, f"除数 {divisor} 不是一位数或整十、整百数，四年级上册还没学"
        return total // divisor, ""
    if fig["kind"] == "road":
        speed, time, dist = fig["speed"], fig["time"], fig["distance"]
        if [speed, time, dist].count(None) != 1:
            return None, "路程图应正好一个“？”"
        if dist is None:
            return speed * time, ""
        divisor = time if speed is None else speed
        if dist % divisor:
            return None, "除不尽"
        if not (divisor < 10 or divisor % 10 == 0 and (divisor < 100 or divisor % 100 == 0)):
            return None, f"除数 {divisor} 不是一位数或整十、整百数，四年级上册还没学"
        return dist // divisor, ""
    return None, f"未知的图：{fig['kind']}"


def check_models(q):
    errors = []
    calc = q.get("calc", {})
    if q.get("mode") == "relation":
        ask, fig = q["ask"], q["fig"]
        if ask not in MODEL_ASK.get(q["category"], ()):
            errors.append(f"{q['category']} 类不该求 {ask}")
        if q["relation"] != MODEL_RELATIONS[ask]:
            errors.append(f"关系式应为 {MODEL_RELATIONS[ask]}")
        rel = q["relations"]
        if len(rel) != 3 or len(set(rel)) != 3 or q["relation"] not in rel:
            errors.append("关系式选项应为 3 个不同的、含正确的一个")
        want, problem = model_unknown(fig)
        if problem:
            errors.append(problem)
        elif q["fields"][0]["answer"] != str(want):
            errors.append(f"答案应为 {want}")
        missing = {"total": fig.get("total"), "part": next((p["value"] for p in fig.get("parts", []) if p["value"] is None), 0),
                   "cost": fig.get("total"), "price": fig.get("price"), "count": fig.get("count"),
                   "distance": fig.get("distance"), "speed": fig.get("speed"), "time": fig.get("time")}[ask]
        if missing is not None:
            errors.append("图上的“？”不是要求的量")
        if str(want) not in q.get("answerText", ""):
            errors.append("answerText 里没有答案")
    elif calc.get("kind") == "formula":
        valid = set(MODEL_RELATIONS.values())
        good = [o for o in q["options"] if o in valid]
        picked = good if calc["want"] == "right" else [o for o in q["options"] if o not in valid]
        if picked != [q["answer"]]:
            errors.append(f"应正好一个{'正确' if calc['want'] == 'right' else '错误'}的关系式：{picked}")
    elif calc.get("kind") == "method":
        if q["answer"] != MODEL_METHOD[calc["ask"]]:
            errors.append(f"求{calc['ask']}应为 {MODEL_METHOD[calc['ask']]}")
        a, op, b = q["answer"][:2], q["answer"][2], q["answer"][3:]
        twin = b + op + a if op == "×" else None
        if twin in q["options"]:
            errors.append("干扰项和答案只是交换了因数")
    elif calc.get("kind") == "role":
        if q["answer"] != calc["role"]:
            errors.append("答案和 calc.role 不一致")
    elif calc.get("kind") == "expr":
        values = [eval_formula(o) for o in q["options"]]
        if eval_formula(q["answer"]) != calc["value"] or values.count(calc["value"]) != 1:
            errors.append(f"列式答案错误或有两个选项得数相同：{values}")
    elif calc.get("kind") == "bar":
        want, problem = model_unknown(q["fig"])
        values = [eval_formula(o) for o in q["options"]]
        if problem or eval_formula(q["answer"]) != want or values.count(want) != 1:
            errors.append(f"线段图列式错误：应得 {want}，{problem}")
    else:
        errors.append(f"未知的 calc：{calc.get('kind')}")
    return errors


# ---- 量角小能手 ----
def angle_kind_cn(d):
    return "锐角" if 0 < d < 90 else "直角" if d == 90 else "钝角" if 90 < d < 180 else "平角" if d == 180 else "周角" if d == 360 else None


SET_SQUARE_SUMS = {a + b: (min(a, b), max(a, b)) for a in (30, 60, 90) for b in (45, 90)}  # 一块各用一个角拼在一起
SET_SQUARE_ANGLES = {30, 45, 60, 90} | set(SET_SQUARE_SUMS) | {15}  # 15° 可以相减得到，不当作“拼不出”


def check_protractor(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    mode = q.get("mode")
    deg_text = lambda t: int(str(t).rstrip("°"))
    if mode in ("gauge", "drawangle"):
        d = q["deg"]
        if not (0 < d < 180 and d != 90) or q["base"] not in ("right", "left") or q["answerText"] != f"{d}°":
            errors.append(f"量角／画角数据不对：{d} {q.get('base')}")
        if mode == "drawangle" and (q["start"] == d or q["start"] == 180 - d or not 0 <= q["start"] <= 180):
            errors.append("画角的起始位置不能就是答案或另一圈的读数")
    elif kind == "deg":
        if q["answer"] != angle_kind_cn(calc["deg"]):
            errors.append(f"角的分类错误：{calc['deg']}° 是{angle_kind_cn(calc['deg'])}")
    elif kind == "fig":
        d = q["fig"]["deg"]
        if q["answer"] != angle_kind_cn(d) or (d not in (90, 180, 360) and abs(d - 90) < 25):
            errors.append(f"看图分类错误或太接近直角：{d}")
    elif kind == "fact":
        if q["answer"] not in ("对", "不对"):
            errors.append("判断题答案应为对／不对")
    elif kind == "can":
        good = [o for o in q["options"] if deg_text(o) in SET_SQUARE_ANGLES]
        if good != [q["answer"]]:
            errors.append(f"能拼出的角应正好一个：{good}")
    elif kind == "cannot":
        bad = [o for o in q["options"] if deg_text(o) not in SET_SQUARE_ANGLES]
        if bad != [q["answer"]]:
            errors.append(f"拼不出的角应正好一个：{bad}")
    elif kind == "pair":
        sums = {o: sum(int(x) for x in re.findall(r"\d+", o)) for o in q["options"]}
        if [o for o, s in sums.items() if s == calc["target"]] != [q["answer"]] or calc["target"] not in SET_SQUARE_SUMS:
            errors.append(f"拼角用的两个角不对：{sums}")
    elif kind == "times":
        if q["fields"][0]["answer"] != str(int(calc["n"] * calc["unit"])):
            errors.append("角的换算错误")
    elif kind == "contains":
        if q["fields"][0]["answer"] != str(calc["big"] // calc["small"]):
            errors.append("角的换算错误")
    elif kind == "clock":
        h = q["hour"]
        if q["fields"][0]["answer"] != str(min(h, 12 - h) * 30):
            errors.append(f"钟面角错误：{h} 时")
    elif kind == "split":
        f = q["fig"]
        if f["total"] not in (90, 180) or not 0 < f["a"] < f["total"] or q["fields"][0]["answer"] != str(f["total"] - f["a"]):
            errors.append("平角／直角分成两个角，算错了")
    elif kind == "compare":
        a, b = q["fig"]["a"]["deg"], q["fig"]["b"]["deg"]
        if q["answer"] != ("角①大" if a > b else "角②大" if b > a else "一样大"):
            errors.append(f"比较角的大小错误：{a}、{b}")
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


LINES_CIRCLED = "①②③④⑤⑥"


def _vec(p, q):
    return (q[0] - p[0], q[1] - p[1])


def _cross(u, v):
    return u[0] * v[1] - u[1] * v[0]


def _on_segment(p, s):
    a, b = s
    return (
        _cross(_vec(a, p), _vec(a, b)) == 0
        and min(a[0], b[0]) <= p[0] <= max(a[0], b[0])
        and min(a[1], b[1]) <= p[1] <= max(a[1], b[1])
    )


def quad_kind(points):
    """平行四边形 (two pairs of parallel opposite sides), 梯形 (exactly one) or other."""
    s = [_vec(points[i], points[(i + 1) % 4]) for i in range(4)]
    n = (_cross(s[0], s[2]) == 0) + (_cross(s[1], s[3]) == 0)
    return "parallelogram" if n == 2 else "trapezoid" if n == 1 else "other"


def lines_grid_ok(q, point):
    """Whether tapping lattice point `point` draws the asked line through P (any point on it counts)."""
    p, ab = q["p"], _vec(q["a"], q["b"])
    v = _vec(p, point)
    if v == (0, 0):
        return False
    if q["kind"] == "parallel":
        return _cross(v, ab) == 0
    return v[0] * ab[0] + v[1] * ab[1] == 0


def check_lines(q):
    errors = []
    cat = q["category"]
    if q.get("mode") == "grid":
        cols, rows = q["cols"], q["rows"]
        inside = lambda pt: 0 <= pt[0] < cols and 0 <= pt[1] < rows
        if not all(inside(q[k]) for k in ("a", "b", "p", "sample")) or q["a"] == q["b"]:
            errors.append("A、B、P 或示例点不在方格纸上")
        on_ab = _cross(_vec(q["a"], q["p"]), _vec(q["a"], q["b"])) == 0
        if q["kind"] == "parallel" and on_ab:
            errors.append("画平行线时点 P 不能在直线 AB 上")
        if on_ab and not _on_segment(q["p"], (q["a"], q["b"])):
            errors.append("点 P 在 AB 的延长线上，不好看")
        if on_ab != ("在直线 AB 上" in q["prompt"]):
            errors.append("题干是否说 P 在 AB 上和坐标不一致")
        if not lines_grid_ok(q, q["sample"]):
            errors.append(f"示例点 {q['sample']} 不对")
        if ("垂线" in q["prompt"]) != (q["kind"] == "perp"):
            errors.append("题干和 kind 不一致")
        good = [(x, y) for x in range(cols) for y in range(rows) if lines_grid_ok(q, (x, y))]
        if len(good) < 2:
            errors.append("方格纸上可点的正确格点太少")
    elif q.get("mode") == "quads":
        kinds = [quad_kind(s) for s in q["shapes"]]
        if not all(is_convex(s) for s in q["shapes"]):
            errors.append("有图形不是凸四边形")
        want = [i for i, k in enumerate(kinds) if k == q["target"]]
        if want != q["answer"] or not 0 < len(want) < len(kinds):
            errors.append(f"答案和坐标算出的不一致：{kinds} → {q['answer']}")
        names = "、".join(LINES_CIRCLED[i] for i in want)
        if not q["answerText"].endswith(names):
            errors.append("answerText 和答案不一致")
        if q["target"] == "parallelogram" and "长方形" not in q["prompt"]:
            errors.append("找平行四边形的题要说明长方形、正方形也算")
    elif cat == "height":
        f = q["fig"]
        base, top = f["base"], f["top"]
        bv = _vec(*base)
        if _cross(bv, _vec(*top)) != 0:
            errors.append("底和对边不平行")
        ok = []
        for i, (p1, p2) in enumerate(f["segs"]):
            sv = _vec(p1, p2)
            perp = sv[0] * bv[0] + sv[1] * bv[1] == 0
            ends = (_on_segment(p1, base) and _on_segment(p2, top)) or (_on_segment(p2, base) and _on_segment(p1, top))
            if perp and ends:
                ok.append(LINES_CIRCLED[i])
        if ok != [q["answer"]] or q["options"] != list(LINES_CIRCLED[: len(f["segs"])]):
            errors.append(f"高的答案应为 {ok}")
        kind = quad_kind(f["points"])
        if (kind == "parallelogram") != ("平行四边形" in q["prompt"]) or kind == "other":
            errors.append(f"图形是 {kind}，和题干不一致")
    elif cat == "distance" and "fig" in q:
        f = q["fig"]
        a, (l1, l2) = f["a"], f["line"]
        lv = _vec(l1, l2)
        if _cross(_vec(l1, a), lv) == 0:
            errors.append("点 A 在直线上")
        lengths = [(e[0] - a[0]) ** 2 + (e[1] - a[1]) ** 2 for e in f["ends"]]
        perp = [LINES_CIRCLED[i] for i, e in enumerate(f["ends"]) if _vec(a, e)[0] * lv[0] + _vec(a, e)[1] * lv[1] == 0]
        shortest = [LINES_CIRCLED[i] for i, n in enumerate(lengths) if n == min(lengths)]
        if not all(_cross(_vec(l1, e), lv) == 0 for e in f["ends"]):
            errors.append("线段的另一端不在直线上")
        if perp != [q["answer"]] or shortest != [q["answer"]]:
            errors.append(f"最短的是 {shortest}，垂直的是 {perp}")
    return errors


MODE_CHECKS = {
    "outfit": check_outfit,
    "angles": check_angles,
    "odometer": check_odometer,
    "shop": check_shop,
    "decimals": check_decimals,
    "bignum": check_bignum,
    "lines": check_lines,
    "protractor": check_protractor,
    "models": check_models,
    "multiply": check_multiply,
    "barchart": check_barchart,
}


def check_modes(q, bank, game):
    mode = q.get("mode")
    errors = []
    if mode is None:
        errors += check_choice(q, bank, game)
    elif not q.get("prompt"):
        errors.append("缺少题干")
    if mode == "fill":
        for field in q.get("fields") or [{}]:
            if not re.fullmatch(r"\d+(\.\d+)?", str(field.get("answer"))):
                errors.append(f"填空答案不是数字：{field}")
    return errors + MODE_CHECKS[game](q)


def modes_answer(q):
    mode = q.get("mode")
    if mode is None:
        return q.get("answerText", f"{q['answer']}{q.get('optionSuffix', '')}")
    if mode == "fill":
        return q.get("answerText") or " ".join(f.get("before", "") + f["answer"] + f.get("unit", "") for f in q["fields"])
    if mode == "dress":
        return f"{len(q['tops'])}×{len(q['bottoms'])}＝{len(q['tops']) * len(q['bottoms'])} 套"
    if mode == "turn":
        return KIND_NAME[q["target"]]
    if mode == "pick":
        return "、".join("ABCDEFGH"[i] for i in q["answer"]) + f"（{q['shape']}）"
    if mode == "drive":
        return q["stops"][q["answer"]]["name"]
    if mode == "cart":
        return q["calcText"]
    if mode == "pay":
        return q["priceText"]
    if mode == "stick":
        return f"{q['answer']} 分米处"
    if mode == "beads":
        return str(q["number"])
    if "answerText" in q:  # 四年级上册的动手题把答案文字存在题里，由各自的 check_* 核对
        return q["answerText"]
    raise ValueError(mode)


CHECKS = {
    "choice": check_choice,
    "blanks": check_blanks,
    "tiles": check_tiles,
    "expand": check_expand,
    "edit": check_edit,
    "measure": check_measure,
    "read": check_read,
    "handwrite": check_handwrite,
    "modes": check_modes,
}


def check_bank(site, game, bank):
    errors = []
    questions = bank["questions"]
    ids = [q.get("id") for q in questions]
    for qid, n in Counter(ids).items():
        if n > 1:
            errors.append(f"题号重复：{qid}")
    if bank.get("type") not in CHECKS:
        return errors + [f"未知题型 {bank.get('type')}"]
    for q in questions:
        problems = []
        if not isinstance(q.get("explanation"), str) or not q["explanation"].strip():
            problems.append("缺少解析")
        if not isinstance(q.get("source", {}).get("label"), str):
            problems.append("缺少 source.label")
        if bool(q.get("source", {}).get("detail")) != bool(q.get("source", {}).get("detailTitle")):
            problems.append("source.detail 与 detailTitle 必须同时出现")
        problems += CHECKS[bank["type"]](q, bank, game)
        if site == "english":
            problems += check_english(q, bank, site)
        errors += [f"{q.get('id')}：{p}" for p in problems]
    units = bank["ui"].get("units")
    if units:
        pools = Counter(q.get("unit") for q in questions)
        for unit in units:
            if pools[unit] < PER_PLAYER:
                errors.append(f"单元 {unit} 只有 {pools[unit]} 题，单元闯关不够一人20题")
    for plan in draw_plans(bank):
        if plan is None:
            if len(questions) < 2 * PER_PLAYER:
                errors.append("题量不足两人各20题")
            continue
        if sum(plan.values()) != PER_PLAYER:
            errors.append(f"抽题配额合计应为{PER_PLAYER}：{plan}")
        pools = Counter(draw_key(q, bank["draw"]["by"]) for q in questions)
        for key, count in plan.items():
            if pools[key] < 2 * count:
                errors.append(f"抽题分类 {key} 只有 {pools[key]} 题，不够两人各 {count} 题")
    return errors


# ---- generated docs ----
def doc_rows(site, game, bank):
    t = bank["type"]
    for q in bank["questions"]:
        src = q["source"]
        if t == "choice":
            prompt = q["prompt"]
            if "focus" in q:
                s, n = q["focus"]
                prompt = prompt[:s] + ("（ ）" if q.get("blank") else f"【{prompt[s:s + n]}】") + prompt[s + n :]
            answer = q.get("answerText", q["answer"])
            if q.get("audioText"):
                prompt += f"（录音：{q['audioText']}）"
            if q.get("picText"):
                prompt += f"（{q['picText']}）"
            shown = "图片：" if q.get("pictures") else "选项："
            yield f"- {q['id']}：{prompt} {shown}{' / '.join(map(str, q['options']))} 答案：**{answer}**"
        elif t == "blanks":
            alt = (
                "；也接受 " + " 或 ".join(" / ".join(a) for a in q["acceptedAnswers"][1:])
                if q.get("acceptedAnswers")
                else ""
            )
            yield f"- {q['id']}：{BLANK.sub('（ ）', q['text'])} 答案：**{' / '.join(q['answers'])}**{alt}"
        elif t == "expand":
            more = f"（共{len(q['answers'])}种正确写法）" if len(q["answers"]) > 1 else ""
            others = "、".join(w for w in q["cards"] if w not in {x for s in q["slots"] for x in s["words"]})
            yield f"- {q['id']}：{q['base']} 答案：**{q['answers'][0]}**{more}　干扰词：{others}"
        elif t == "tiles":
            shown = q["prompt"] + ("（词卡：" + " / ".join(c["text"] for c in q["cards"]) + "）" if bank["ui"].get("joiner") else "")
            yield f"- {q['id']}：{shown} 答案：**{'；或 '.join(q['answers'])}**"
        elif t == "edit":
            others = [apply_edit(q, e) for e in q["accepted"][1:]]
            also = "；也接受 " + " 或 ".join(others) if others else ""
            yield f"- {q['id']}（{q['category']}·{q['subtype']}）：{q['original']} → **{q['corrected']}**{also}"
        elif t == "read":
            yield f"- {q['id']}（{q['unit']}）：**{q['text']}** {q['zh']}"
        elif t == "handwrite":
            yield f"- {q['id']}：{q['prompt']} 答案：**{q['answer']}**"
        elif t == "modes":
            options = f" 选项：{' / '.join(map(str, q['options']))}" if "options" in q else ""
            yield f"- {q['id']}（{q['category']}）：{q['prompt']}{options} 答案：**{modes_answer(q)}**"
        elif t == "measure":
            yield (
                f"- {q['id']}：{q['object']}，起点{q['startMm']}毫米，终点{q['endMm']}毫米，"
                f"长{q['lengthMm']}毫米；答案 **{q['answer']}**"
            )
        yield f"  - 解析：{q['explanation']}　来源：{src['label']}"


def render_doc(site, game, bank):
    title = SITES[site].games[game]
    plans = draw_plans(bank)
    if plans == [None]:
        draw = "每人从全部题目中随机抽题（默认20题，设置里可改5—30题），双方不重复。"
    else:
        draw = (
            "每人默认20题（设置里可改5—30题，按比例抽），按分类抽取，双方不重复："
            + "；或 ".join("、".join(f"{k}×{v}" for k, v in plan.items() if v) for plan in plans)
            + "。"
        )
    counts = Counter(draw_key(q, bank["draw"].get("by", [])) for q in bank["questions"]) if "by" in bank["draw"] else {}
    lines = [
        f"# {title}题库复核清单",
        "",
        "> 本文件由 `python tools/banks.py --fix` 根据 "
        f"`sites/{site}/banks/{game}.json` 生成，请修改题库后重新生成，不要直接编辑。",
        "",
        f"共 {len(bank['questions'])} 题。{draw}",
    ]
    if bank["meta"].get("notes"):
        lines += [""] + [f"- {note}" for note in bank["meta"]["notes"]]
    if counts:
        lines += ["", "| 分类 | 题数 |", "|---|---:|"] + [f"| {k} | {v} |" for k, v in sorted(counts.items())]
    lines += ["", "## 逐题清单", ""] + list(doc_rows(site, game, bank))
    return "\n".join(lines) + "\n"


def doc_path(site, game):
    return ROOT / "docs" / site / f"{SITES[site].games[game]}题库.md"


def main():
    p = argparse.ArgumentParser()
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--check", action="store_true")
    g.add_argument("--fix", action="store_true")
    a = p.parse_args()
    problems, stale = [], []
    expected_docs = set()
    for site, config in SITES.items():
        for game in config.games:
            path = bank_path(site, game)
            if not path.exists():
                problems.append(f"{site}/{game}：缺少题库文件 {path.relative_to(ROOT)}")
                continue
            text = path.read_text(encoding="utf-8")
            bank = json.loads(text)
            problems += [f"{site}/{game} {e}" for e in check_bank(site, game, bank)]
            doc = doc_path(site, game)
            expected_docs.add(doc)
            outputs = {path: canonical(bank), doc: render_doc(site, game, bank)}
            for target, content in outputs.items():
                current = target.read_text(encoding="utf-8") if target.exists() else None
                if current != content:
                    stale.append(target)
                    if a.fix:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        target.write_text(content, encoding="utf-8")
    extra = [d for d in (ROOT / "docs").rglob("*题库.md") if d not in expected_docs]
    for p_ in problems:
        print("✗", p_)
    if a.fix:
        for d in extra:
            d.unlink()
        for target in stale:
            print("rewrite", target.relative_to(ROOT))
    elif stale or extra:
        for target in stale + extra:
            print("过期：", target.relative_to(ROOT))
        print("题库格式或生成的文档已过期，请运行 python tools/banks.py --fix")
    if problems or (a.check and (stale or extra)):
        sys.exit(1)
    print("题库检查通过")


if __name__ == "__main__":
    main()
