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
EDITION_SPECIFIC = re.compile(r"第[一二三四五六七八九十\d]{1,2}单元|北师|人教|[一二三四五六]年级[上下]册")
RHETORICAL_MARKS = ("难道", "怎么", "什么", "吗", "呢", "？")
NEGATIONS = ("不", "没", "没有", "不能", "不会", "不肯", "从不")


def base_game(game):
    """Chinese games of terms other than 三年级上册 are named <term>-<game> (g4t1-poetry); checks key on <game>."""
    return re.sub(r"^g\dt\d-", "", game)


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
    if base_game(game) == "similar-char":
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
    if base_game(game) == "rhetorical":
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


def _dd_exact(text):
    """'7.56' → Fraction, exact."""
    from fractions import Fraction

    return Fraction(text)


def _dd_places(text):
    return len(text.split(".")[1]) if "." in text else 0


def _dd_round(value, places):
    """四舍五入 a Fraction to `places` decimals, as text with exactly that many decimals."""
    from fractions import Fraction

    scaled = math.floor(value * 10**places + Fraction(1, 2))
    whole, part = divmod(scaled, 10**places)
    return f"{whole}.{part:0{places}d}"


def check_decidiv(q):
    """小数除法搬家记: every answer recomputed with exact fractions."""
    from fractions import Fraction

    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    answer = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    if q.get("mode") == "shift":
        a, b = _dd_exact(q["dividend"]), _dd_exact(q["divisor"])
        if q["moves"] != _dd_places(q["divisor"]) or q["moves"] < 1:
            errors.append(f"除数 {q['divisor']} 要移 {_dd_places(q['divisor'])} 位，题里写的是 {q['moves']}")
        shifted = b * 10 ** q["moves"]
        if shifted.denominator != 1 or shifted >= 100:
            errors.append("移动后的除数应是不超过两位的整数")
        if a / b != _dd_exact(q["quotient"]) or _dd_places(q["quotient"]) > 2:
            errors.append(f"商错误或超过两位小数：应为 {a / b}")
        if q["quotient"] not in q.get("answerText", ""):
            errors.append("answerText 里没有商")
    elif kind == "exact":
        a, b = _dd_exact(calc["a"]), _dd_exact(calc["b"])
        if a / b != _dd_exact(answer):
            errors.append(f"商错误：{calc['a']}÷{calc['b']}＝{a / b}")
        if f"{calc['a']}÷{calc['b']}" not in q["fields"][0].get("before", ""):
            errors.append("算式和题里的数不一致")
        if not q.get("decimal") and _dd_exact(answer).denominator != 1:
            errors.append("小数答案要有 decimal 键盘")
    elif kind == "top":
        quotient = _dd_exact(calc["a"]) / _dd_exact(calc["b"])
        place = 0 if quotient >= 1 else next(p for p in range(1, 6) if quotient * 10**p >= 1)
        if quotient >= 10 or answer != ["个位", "十分位", "百分位", "千分位", "万分位"][place]:
            errors.append(f"商的最高位错误：商是 {quotient}")
    elif kind == "keep":
        a, b, a2 = _dd_exact(calc["a"]), _dd_exact(calc["b"]), _dd_exact(calc["a2"])
        if a2 / _dd_exact(answer) != a / b:
            errors.append("商不变性质填错了")
    elif kind == "vsdividend":
        a, b = _dd_exact(calc["a"]), _dd_exact(calc["b"])
        if answer != (">" if a / b > a else "<" if a / b < a else "="):
            errors.append("商和被除数比大小错误")
    elif kind == "divmul":
        a, b = _dd_exact(calc["a"]), _dd_exact(calc["b"])
        if answer != (">" if a / b > a * b else "<" if a / b < a * b else "="):
            errors.append("除和乘比大小错误")
    elif kind == "twodivisors":
        a, b1, b2 = _dd_exact(calc["a"]), _dd_exact(calc["b1"]), _dd_exact(calc["b2"])
        if answer != (">" if a / b1 > a / b2 else "<" if a / b1 < a / b2 else "="):
            errors.append("两个商比大小错误")
    elif kind == "round":
        quotient = _dd_exact(calc["a"]) / _dd_exact(calc["b"])
        want = _dd_round(quotient, calc["places"])
        if answer != want:
            errors.append(f"近似数错误：应为 {want}")
        if (quotient * 10 ** (calc["places"] + 1)).denominator == 1:
            errors.append("商不用四舍五入就能写出来，不是求近似数的题")
    elif kind in ("ceil", "floor"):
        quotient = _dd_exact(calc["a"]) / _dd_exact(calc["b"])
        want = math.ceil(quotient) if kind == "ceil" else math.floor(quotient)
        if answer != str(want) or quotient.denominator == 1:
            errors.append(f"{'进一法' if kind == 'ceil' else '去尾法'}答案应为 {want}")
    elif kind == "fact":
        pass  # 概念题：答案在选项中即可（check_choice 已查）
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


def trees_count(intervals, rule):
    """植树问题: trees for a number of intervals; both ends +1, neither end −1, one end or a closed loop = intervals."""
    return intervals + 1 if rule == "both" else intervals - 1 if rule == "none" else intervals


def check_trees(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    got = Decimal(q["fields"][0]["answer"]) if q.get("mode") == "fill" else None
    if q.get("mode") == "fill" and ("." in q["fields"][0]["answer"]) != bool(q.get("decimal")):
        errors.append("小数答案要有 decimal，整数答案不要")
    want = None
    if q.get("mode") == "plant":
        n, gap, rule, shape = q["n"], q["gap"], q["rule"], q["shape"]
        if q["length"] != n * gap or str(q["length"]) not in q["prompt"] or str(gap) not in q["prompt"]:
            errors.append("总长、间距和间隔数对不上")
        if not 3 <= n <= 12:
            errors.append("间隔数要在 3～12 之间，手机上才点得开")
        if (shape == "road") == (rule == "loop") or shape not in ("road", "circle", "square"):
            errors.append("小路用两端规则，封闭图形用 loop")
        if shape == "square" and n % 4:
            errors.append("正方形一周的点数要是 4 的倍数")
        if q["count"] != trees_count(n, rule) or f"＝{q['count']}（棵）" not in q["answerText"]:
            errors.append(f"棵数应为 {trees_count(n, rule)}")
        return errors
    if kind == "count":
        if calc["length"] % calc["gap"]:
            errors.append("总长不是间距的整数倍")
        want = trees_count(calc["length"] // calc["gap"], calc["rule"]) * calc["sides"]
    elif kind == "length":
        k, rule = calc["count"], calc["rule"]
        want = (k - 1 if rule == "both" else k + 1 if rule == "none" else k) * calc["gap"]
    elif kind == "gap":
        n = calc["count"] - 1
        if calc["length"] % n:
            errors.append("间距不是整数")
        want = calc["length"] // n
    elif kind == "which":
        right = {"both": "棵数＝间隔数＋1", "none": "棵数＝间隔数－1"}.get(calc["rule"], "棵数＝间隔数")
        if q["answer"] != right:
            errors.append(f"应选 {right}")
        return errors
    elif kind == "saw":
        times = calc["pieces"] - 1
        want = {"time": times * calc["per"], "times": times, "pieces": calc["pieces"]}[calc["ask"]]
    elif kind == "stairs":
        a, t, b = calc["a"], calc["t"], calc["b"]
        if t % (a - 1):
            errors.append("每层时间不是整数")
        want = (b - 1) * (t // (a - 1))
    elif kind == "outer":
        want = calc["side"] * 4 - 4
    elif kind == "side":
        want = (calc["outer"] + 4) // 4
        if (calc["outer"] + 4) % 4:
            errors.append("最外层人数不对")
    elif kind == "total":
        want = calc["side"] ** 2
    elif kind == "fromouter":
        want = ((calc["outer"] + 4) // 4) ** 2
    elif kind == "queue":
        total = (calc["people"] - 1) * calc["spacing"] + calc["bridge"]
        if total % calc["speed"]:
            errors.append("时间不是整数")
        want = total // calc["speed"]
    elif kind == "convoy-length":
        want = calc["cars"] * calc["carlen"] + (calc["cars"] - 1) * calc["gap"]
    elif kind == "convoy":
        total = calc["cars"] * calc["carlen"] + (calc["cars"] - 1) * calc["gap"] + calc["bridge"]
        if total % calc["speed"]:
            errors.append("时间不是整数")
        want = total // calc["speed"]
    elif kind == "tier":
        want = Decimal(calc["basePrice"]) + (calc["amount"] - calc["baseCount"]) * Decimal(calc["extra"])
    else:
        return errors + [f"未知的 calc：{kind}"]
    if got != Decimal(want):
        errors.append(f"答案应为 {want}，题库里是 {got}")
    return errors


def dm_eval(expr):
    """Exact value of an arithmetic expression over decimals (digits, . + - * / and brackets only)."""
    if not re.fullmatch(r"[\d.+\-*/() ]+", expr):
        raise ValueError(expr)
    code = re.sub(r"\d+(?:\.\d+)?", lambda m: f"D('{m.group(0)}')", expr)
    return eval(code, {"__builtins__": {}, "D": Decimal})


def dm_fmt(d):
    s = format(Decimal(d), "f")
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s or "0"


def dm_places(s):
    return len(s.split(".")[1]) if "." in s else 0


DM_LAWS = {"乘法交换律", "乘法结合律", "乘法分配律", "减法的性质", "除法的性质", "去括号", "加法交换律", "加法结合律"}


def check_decimul(q):
    """小数乘法点点看: every answer recomputed with Decimal."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "dot":
        a, b = q["a"], q["b"]
        n = dm_places(a) + dm_places(b)
        product = Decimal(a) * Decimal(b)
        if q["places"] != n:
            errors.append(f"小数位数应为 {n}")
        if q["digits"] != str(int(a.replace(".", "")) * int(b.replace(".", ""))):
            errors.append("整数乘的积算错了")
        if q["full"] != format(product.quantize(Decimal(1).scaleb(-n)), "f"):
            errors.append("未化简的积写错了")
        if q["answer"] != dm_fmt(product) or q["answerText"] != f"{a}×{b}＝{q['answer']}":
            errors.append(f"积应为 {dm_fmt(product)}")
        if f"{q['digits']}" not in q["prompt"]:
            errors.append("题干里的整数积和 digits 不一致")
        return errors
    answer = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    if kind == "product":
        if Decimal(answer) != dm_eval(calc["expr"]):
            errors.append(f"得数应为 {dm_fmt(dm_eval(calc['expr']))}")
        base = calc.get("base")
        if base and base[0] * base[1] != base[2]:
            errors.append("已知的整数乘法算错了")
    elif kind == "change":
        want = {"1": "积不变"}.get(calc["factor"])
        f = Decimal(calc["factor"])
        if want is None:
            want = f"积乘 {dm_fmt(f)}" if f > 1 else f"积除以 {dm_fmt(1 / f)}"
        if answer != want:
            errors.append(f"积的变化应为 {want}")
    elif kind == "compare":
        k = Decimal(calc["k"])
        if answer != (">" if k > 1 else "<" if k < 1 else "="):
            errors.append("积与原数比大小答错了")
    elif kind == "round":
        exact = dm_eval(calc["expr"])
        r = exact.quantize(Decimal(1).scaleb(-calc["places"]), rounding="ROUND_HALF_UP")
        if answer != format(r, "f") or exact == r:
            errors.append(f"近似数应为 {r}（且要真的需要取近似）")
    elif kind == "updown":
        t, e = calc["total"], calc["each"]
        want = t // e + (1 if calc["way"] == "up" else 0)
        if not t % e or answer != str(want):
            errors.append(f"进一法／去尾法答案应为 {want}")
    elif kind == "law":
        if dm_eval(calc["left"]) != dm_eval(calc["right"]):
            errors.append("等号两边不相等")
        if answer != calc["law"] or answer not in DM_LAWS or not all(o in DM_LAWS for o in q["options"]):
            errors.append("定律名称不在列表里")
    elif kind == "fact":
        pass
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


CHANCE_COLORS = {"red": "红", "yellow": "黄", "blue": "蓝", "green": "绿", "white": "白"}
CHANCE_MAX = 12


def chance_ok(q, counts):
    """Same rules as PK.modes.bag in types/chance.js: counts is {colour: n}."""
    total = sum(counts.values())
    if not total or (q.get("total") and total != q["total"]):
        return False
    for r in q["rules"]:
        if r.get("is") == "all" and counts[r["color"]] != total:
            return False
        if r.get("is") == "none" and counts[r["color"]]:
            return False
        if r.get("is") == "some" and not 0 < counts[r["color"]] < total:
            return False
        if r.get("cmp") == "gt" and not counts[r["a"]] > counts[r["b"]]:
            return False
        if r.get("cmp") == "eq" and not (counts[r["a"]] == counts[r["b"]] > 0):
            return False
        if r.get("cmp") == "most" and not all(counts[r["a"]] > counts[c] for c in q["colors"] if c != r["a"]):
            return False
        if r.get("cmp") == "least" and not all(counts[r["a"]] < counts[c] for c in q["colors"] if c != r["a"]):
            return False
    return True


def chance_solutions(q):
    """Every filling of the bag (at most CHANCE_MAX balls) that meets the rules."""
    import itertools

    out = []
    for combo in itertools.product(range(CHANCE_MAX + 1), repeat=len(q["colors"])):
        if 0 < sum(combo) <= CHANCE_MAX and chance_ok(q, dict(zip(q["colors"], combo))):
            out.append(combo)
    return out


def chance_text(counts):
    return "、".join(f"{CHANCE_COLORS[c]}球{n}个" for c, n in counts.items() if n) or "没有球"


DICE_SETS = {
    "单数": {1, 3, 5}, "双数": {2, 4, 6}, "大于3": {4, 5, 6}, "小于3": {1, 2}, "大于4": {5, 6}, "小于4": {1, 2, 3},
    "1或2": {1, 2}, "5或6": {5, 6}, "3的倍数": {3, 6}, "不是3的倍数": {1, 2, 4, 5}, "小于5": {1, 2, 3, 4}, "大于2": {3, 4, 5, 6},
}


def check_chance(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fig = q.get("fig", {})
    counts = fig.get("counts")
    answer = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    word = lambda n, total: "一定" if n == total else "不可能" if n == 0 else "可能"
    if q.get("mode") == "bag":
        sols = chance_solutions(q)
        if not sols:
            errors.append("没有满足要求的放法")
        example = dict(zip(q["colors"], calc.get("example", [])))
        if not example or not chance_ok(q, example):
            errors.append("calc.example 不满足要求")
        elif q.get("answerText") != "例如：" + chance_text(example):
            errors.append("answerText 应写出 calc.example")
    elif kind == "event":
        if answer not in ("一定", "可能", "不可能"):
            errors.append("答案应是 一定／可能／不可能")
    elif kind == "bagsure":
        if answer != word(counts.get(calc["color"], 0), sum(counts.values())):
            errors.append(f"摸到{calc['color']}球应是 {word(counts.get(calc['color'], 0), sum(counts.values()))}")
    elif kind == "spinsure":
        n = fig["sectors"].count(calc["color"])
        if answer != word(n, len(fig["sectors"])):
            errors.append("转盘一定／可能／不可能判断错误")
    elif kind in ("bagmost", "bagleast"):
        pick = max if kind == "bagmost" else min
        best = pick(counts.values())
        names = [CHANCE_COLORS[c] + "球" for c, n in counts.items() if n == best]
        if names != [answer] or best == 0:
            errors.append(f"最大／最小应唯一：{names}")
    elif kind == "spinmost":
        tally = {c: fig["sectors"].count(c) for c in dict.fromkeys(fig["sectors"])}
        best = max(tally.values())
        names = [CHANCE_COLORS[c] + "色" for c, n in tally.items() if n == best]
        if names != [answer]:
            errors.append(f"转盘最大应唯一：{names}")
    elif kind == "bagsbest":
        totals = {sum(b["counts"].values()) for b in fig["bags"]}
        reds = [b["counts"].get(calc["color"], 0) for b in fig["bags"]]
        best = [b["name"] + " 号袋" for b, r in zip(fig["bags"], reds) if r == max(reds)]
        if len(totals) != 1 or best != [answer]:
            errors.append(f"各袋总数要相同、最多的袋子唯一：{best}")
    elif kind == "judge":
        n, total = counts.get(calc["color"], 0), sum(counts.values())
        right = word(n, total) == calc["claim"]
        if answer != ("对" if right else "不对"):
            errors.append("判断对错答案错误")
    elif kind == "bagfair":
        a, b = counts.get(calc["a"], 0), counts.get(calc["b"], 0)
        if answer != ("公平" if a == b else "不公平"):
            errors.append("公平判断错误")
    elif kind == "spinfair":
        a, b = fig["sectors"].count(calc["a"]), fig["sectors"].count(calc["b"])
        if answer != ("公平" if a == b else "不公平"):
            errors.append("转盘公平判断错误")
    elif kind == "dicefair":
        a, b = DICE_SETS[calc["a"]], DICE_SETS[calc["b"]]
        if a & b or answer != ("公平" if len(a) == len(b) else "不公平"):
            errors.append("骰子游戏公平判断错误")
    elif kind == "addfair":
        a, b = counts.get(calc["more"], 0), counts.get(calc["less"], 0)
        if a <= b or answer != str(a - b):
            errors.append(f"再放几个才公平：应为 {a - b}")
    elif kind == "removefair":
        a, b = counts.get(calc["more"], 0), counts.get(calc["less"], 0)
        if a <= b or answer != str(a - b):
            errors.append(f"拿走几个才公平：应为 {a - b}")
    elif kind == "fixfair":
        good = [o for o, (c, d) in calc["moves"].items()
                if (lambda k: k.get(calc["a"], 0) == k.get(calc["b"], 0) > 0)({**counts, c: counts.get(c, 0) + d})]
        if good != [answer]:
            errors.append(f"能变公平的改法应正好一个：{good}")
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


LETTERS_OPS = ("+", "−", "×", "÷")


def letters_eval(tokens, values):
    """Exact value of an expression of number/letter/operator/bracket tokens; None when it is not a whole expression
    or divides by 0. A tiny recursive-descent parser, no eval()."""
    from fractions import Fraction

    pos = [0]

    def factor():
        i = pos[0]
        if i >= len(tokens):
            raise ValueError
        t = tokens[i]
        if t == "(":
            pos[0] += 1
            v = expr()
            if pos[0] >= len(tokens) or tokens[pos[0]] != ")":
                raise ValueError
            pos[0] += 1
            return v
        if t in LETTERS_OPS or t == ")":
            raise ValueError
        pos[0] += 1
        if re.fullmatch(r"\d+(\.\d+)?", t):
            return Fraction(t)
        if t not in values:
            raise ValueError
        return Fraction(values[t])

    def term():
        v = factor()
        while pos[0] < len(tokens) and tokens[pos[0]] in ("×", "÷"):
            op = tokens[pos[0]]
            pos[0] += 1
            w = factor()
            if op == "÷" and w == 0:
                raise ZeroDivisionError
            v = v * w if op == "×" else v / w
        return v

    def expr():
        v = term()
        while pos[0] < len(tokens) and tokens[pos[0]] in ("+", "−"):
            op = tokens[pos[0]]
            pos[0] += 1
            w = term()
            v = v + w if op == "+" else v - w
        return v

    try:
        v = expr()
    except (ValueError, ZeroDivisionError):
        return None
    return v if pos[0] == len(tokens) else None


def letters_show(tokens):
    return "".join(("" if k == 0 or t == ")" or tokens[k - 1] == "(" else " ") + t for k, t in enumerate(tokens))


def letters_same(q, tokens):
    for values in q["tests"]:
        a, b = letters_eval(tokens, values), letters_eval(q["target"], values)
        if a is None or b is None or a != b:
            return False
    return True


def check_letters(q):
    from fractions import Fraction

    errors = []
    calc = q.get("calc", {})
    if q.get("mode") == "expr":
        target, tokens = q["target"], q["tokens"]
        letters = sorted({t for t in target if re.fullmatch(r"[a-z]", t)})
        if any(t not in tokens for t in target):
            errors.append(f"标准式子用到的卡片不在卡片里：{target}")
        if len(set(tokens)) != len(tokens):
            errors.append("卡片重复")
        if len(q["tests"]) < 3 or any(sorted(v) != letters for v in q["tests"]):
            errors.append("代入检验的取值要至少 3 组，且正好覆盖式子里的字母")
        values = [letters_eval(target, v) for v in q["tests"]]
        if any(v is None for v in values):
            errors.append("标准式子不完整或除以 0")
        elif any(v <= 0 or v.denominator != 1 for v in values):
            errors.append(f"代入的取值要让标准式子得正整数（提示里会给孩子看）：{values}")
        if q.get("answerText") != letters_show(target):
            errors.append(f"answerText 应为 {letters_show(target)}")
        if not q.get("wrong"):
            errors.append("缺少典型错误 wrong")
        for w in q.get("wrong", []):
            if any(t not in tokens for t in w):
                errors.append(f"典型错误用到的卡片不在卡片里：{w}")
            if letters_same(q, w):
                errors.append(f"典型错误和标准式子等价，判不出来：{letters_show(w)}")
    elif calc.get("kind") == "subst":
        values = {k: Fraction(v) for k, v in calc["values"].items()}
        v = letters_eval(calc["expr"], values)
        want = str(v.numerator) if v is not None and v.denominator == 1 else (str(float(v)).rstrip("0").rstrip(".") if v is not None else None)
        if v is None or q["fields"][0]["answer"] != want:
            errors.append(f"代入求值答案错误：应为 {want}")
        if v is not None and Fraction(want) != v:
            errors.append("结果不是有限小数")
        if bool(q.get("decimal")) != ("." in str(want)):
            errors.append("小数答案要有 decimal，整数不要")
        for k, val in calc["values"].items():
            if f"{k}＝{val}" not in q["prompt"]:
                errors.append(f"题干没有写出 {k}＝{val}")
    elif calc.get("kind") == "shortmul":
        nums = [f for f in calc["factors"] if not re.fullmatch(r"[a-z]", f)]
        lets = [f for f in calc["factors"] if re.fullmatch(r"[a-z]", f)]
        coef = 1
        for n in nums:
            coef *= Fraction(n)
        head = "" if coef == 1 else (str(coef) if coef.denominator == 1 else str(float(coef)))
        want = head + "".join(lets)
        if q["answer"] != want:
            errors.append(f"简写答案错误：应为 {want}")
        if "×".join(calc["factors"]) not in q["prompt"]:
            errors.append("题干里的乘法和 calc 不一致")
    elif calc.get("kind") == "fact":
        pass
    else:
        errors.append(f"未知的 calc：{calc.get('kind')}")
    return errors


MOTION_TURN = {"cw90": lambda x, y: (-y, x), "ccw90": lambda x, y: (y, -x), "r180": lambda x, y: (-x, -y), "flip": lambda x, y: (-x, y)}
MOTION_AXES = {"正方形": "4 条", "长方形": "2 条", "等边三角形": "3 条", "等腰三角形": "1 条", "圆": "无数条", "半圆": "1 条",
               "平行四边形": "没有对称轴", "等腰梯形": "1 条", "直角梯形": "没有对称轴", "正五边形": "5 条", "正六边形": "6 条", "五角星": "5 条"}
MOTION_TILES = {"长方形", "正方形", "平行四边形", "任意梯形", "任意三角形", "正六边形", "等边三角形", "直角梯形"}
MOTION_NO_TILES = {"圆", "正五边形", "五角星"}


def motion_image(shape, kind):
    out = []
    for x, y in shape:
        cx, cy = MOTION_TURN[kind](x + 0.5, y + 0.5)
        out.append((round(cx - 0.5), round(cy - 0.5)))
    return sorted(out)


def motion_offset_text(dx, dy):
    parts = []
    if dx:
        parts.append(f"向{'右' if dx > 0 else '左'}平移 {abs(dx)} 格")
    if dy:
        parts.append(f"向{'下' if dy > 0 else '上'}平移 {abs(dy)} 格")
    return "、再".join(parts)


def check_motion(q):
    """图形变变变: mirror images, slide offsets, rotations, 对称轴 counts and 密铺 recomputed from the stored figures."""
    errors = []
    mode, calc = q.get("mode"), q.get("calc", {})
    kind = calc.get("kind")
    if mode == "mirror":
        a, cols, rows = q["axis"], q["cols"], q["rows"]
        given = [tuple(c) for c in q["given"]]
        want = sorted((2 * a["at"] - 1 - x, y) if a["dir"] == "v" else (x, 2 * a["at"] - 1 - y) for x, y in given)
        if sorted(tuple(c) for c in q["target"]) != want:
            errors.append("target 不是 given 关于对称轴的对称图形")
        if any(not (0 <= x < cols and 0 <= y < rows) for x, y in given + want):
            errors.append("有格子画在方格纸外面")
        sides = {(x if a["dir"] == "v" else y) < a["at"] for x, y in given}
        if len(sides) != 1:
            errors.append("给出的半个图形跨过了对称轴")
        # copying the half without flipping must be a wrong answer, or the question cannot tell the two apart
        lo = min(x if a["dir"] == "v" else y for x, y in want)
        glo = min(x if a["dir"] == "v" else y for x, y in given)
        moved = sorted((x + lo - glo, y) if a["dir"] == "v" else (x, y + lo - glo) for x, y in given)
        if moved == want:
            errors.append("半个图形自己就左右对称，平移过去也算对，换一个图形")
        if not str(len(want)) in q.get("answerText", ""):
            errors.append("answerText 里的格数不对")
    elif mode == "slide":
        shape, cols, rows = q["shape"], q["cols"], q["rows"]
        for pos in (q["start"], q["target"]):
            if any(not (0 <= x + pos[0] < cols and 0 <= y + pos[1] < rows) for x, y in shape):
                errors.append("图形有一部分在方格纸外面")
        dx, dy = q["target"][0] - q["start"][0], q["target"][1] - q["start"][1]
        if not (dx or dy) or q.get("answerText") != motion_offset_text(dx, dy):
            errors.append(f"answerText 应为 {motion_offset_text(dx, dy)}")
    elif kind == "slidefig":
        f = q["fig"]
        dx, dy = f["target"][0] - f["start"][0], f["target"][1] - f["start"][1]
        if q["answer"] != motion_offset_text(dx, dy):
            errors.append(f"平移答案应为 {motion_offset_text(dx, dy)}")
    elif kind == "rotimg":
        f = q["fig"]
        imgs = [motion_image(f["shape"], k) for k in f["cands"]]
        if sorted(f["cands"]) != sorted(MOTION_TURN) or len({tuple(m) for m in imgs}) != 4:
            errors.append("四个候选图形应各不相同（顺 90°、逆 90°、180°、翻转）")
        if q["answer"] != "ABCD"[f["cands"].index(calc["ask"])] or calc["ask"] == "flip":
            errors.append("旋转题答案和候选图形不一致")
        r = f.get("r", 3)
        if any(not (-r <= x < r and -r <= y < r) for m in imgs + [sorted(map(tuple, f["shape"]))] for x, y in m):
            errors.append("图形画出了方格（方格是旋转中心 O 四周各 r 格）")
    elif kind == "clock":
        steps = calc["deg"] // 30
        end = (calc["start"] + (steps if calc["cw"] else -steps) - 1) % 12 + 1
        if q["answer"] != str(end):
            errors.append(f"指针应指向 {end}")
    elif kind == "clockdir":
        steps = (calc["end"] - calc["start"]) % 12 if calc["cw"] else (calc["start"] - calc["end"]) % 12
        if steps * 30 != calc["deg"] or q["answer"] != f"{'顺' if calc['cw'] else '逆'}时针旋转 {calc['deg']}°":
            errors.append("旋转方向或角度和钟面不一致")
    elif kind == "axes":
        if q["answer"] != MOTION_AXES[calc["name"]]:
            errors.append(f"{calc['name']}的对称轴应为 {MOTION_AXES[calc['name']]}")
    elif kind == "dist":
        want = calc["d"] * (2 if calc["twice"] else 1)
        if q["fields"][0]["answer"] != str(want) or q["fig"]["d"] != calc["d"] or calc["d"] >= q["fig"]["half"]:
            errors.append(f"距离应为 {want} 格")
    elif kind == "cantile":
        name = calc["name"]
        ok = name in MOTION_TILES
        if name not in MOTION_TILES | MOTION_NO_TILES or q["answer"] != ("能" if ok else "不能"):
            errors.append(f"{name}{'能' if ok else '不能'}单独密铺")
    elif kind == "corner":
        if 360 % calc["deg"] or q["fields"][0]["answer"] != str(360 // calc["deg"]) or f"{calc['deg']}°" not in q["prompt"]:
            errors.append("公共顶点处的角数算错了")
    elif kind == "fact":
        pass
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


AREA_UNITS = {("公顷", "平方米"): 10000, ("平方千米", "公顷"): 100, ("平方千米", "平方米"): 1000000}


def area_num(text):
    from fractions import Fraction

    return Fraction(str(text))


def area_valid_sets(q):
    """(base…, height) sets that really fit, worked out from the coordinates: a height is perpendicular to the line
    of a labelled side and runs from the opposite vertex to its foot on that line; a side perpendicular to both
    parallel sides of a trapezoid is itself a height."""
    pts, segs = q["pts"], {s["id"]: s for s in q["segs"]}

    def vec(s):
        (ax, ay), (bx, by) = pts[s["a"]], pts[s["b"]]
        return bx - ax, by - ay

    def on_line(p, s):
        (ax, ay), (bx, by) = pts[s["a"]], pts[s["b"]]
        return abs((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)) < 1e-6

    def perp(s, t):
        u, v = vec(s), vec(t)
        return abs(u[0] * v[0] + u[1] * v[1]) < 1e-6

    sides = [s for s in segs.values() if s["kind"] == "side"]
    heights = [s for s in segs.values() if s["kind"] == "height"]
    found = []
    if q["shape"] in ("para", "tri"):
        for h in heights:
            for s in sides:
                if perp(h, s) and (on_line(pts[h["a"]], s) or on_line(pts[h["b"]], s)):
                    found.append(sorted([s["id"], h["id"]]))
    else:
        top, bottom = segs["AD"], segs["BC"]
        for h in heights + sides:
            if h["id"] in ("AD", "BC"):
                continue
            if perp(h, bottom) and perp(h, top):
                found.append(sorted(["AD", "BC", h["id"]]))
    return sorted(found)


def check_area(q):
    import math

    errors = []
    mode, calc = q.get("mode"), q.get("calc", {})
    ans = area_num(q["fields"][0]["answer"]) if mode == "fill" else None
    if mode == "pickbase":
        pts = q["pts"]
        for s in q["segs"]:
            (ax, ay), (bx, by) = pts[s["a"]], pts[s["b"]]
            if abs(math.hypot(bx - ax, by - ay) - float(area_num(s["len"]))) > 1e-6:
                errors.append(f"{s['id']} 标的长度 {s['len']} 和图上不一致")
        valid = area_valid_sets(q)
        if valid != sorted(sorted(v) for v in q["valid"]):
            errors.append(f"可选的底和高应为 {valid}")
        poly = [pts[k] for k in ("ABC" if q["shape"] == "tri" else "ABCD")]
        shoelace = abs(sum(poly[i][0] * poly[i - 1][1] - poly[i - 1][0] * poly[i][1] for i in range(len(poly)))) / 2
        if abs(shoelace - float(area_num(q["area"]))) > 1e-6:
            errors.append(f"面积应为 {shoelace}")
        lens = {s["id"]: area_num(s["len"]) for s in q["segs"]}
        for v in q["valid"]:
            if q["shape"] == "trap":
                h = [x for x in v if x not in ("AD", "BC")][0]
                got = (lens["AD"] + lens["BC"]) * lens[h] / 2
            else:
                got = lens[v[0]] * lens[v[1]] / (2 if q["shape"] == "tri" else 1)
            if got != area_num(q["area"]):
                errors.append(f"用 {v} 算出的面积是 {got}")
        if bool(q.get("decimal")) != (area_num(q["area"]).denominator != 1):
            errors.append("面积是小数时要有 decimal")
    elif q.get("category") == "calc" and mode == "fill":
        k = calc["kind"]
        g = {x: area_num(calc[x]) for x in ("a", "h", "t", "b", "s") if x in calc}
        want = {
            "para": lambda: g["a"] * g["h"],
            "tri": lambda: g["a"] * g["h"] / 2,
            "trap": lambda: (g["t"] + g["b"]) * g["h"] / 2,
            "tri-h": lambda: g["s"] * 2 / g["a"],
            "para-h": lambda: g["s"] / g["a"],
            "trap-h": lambda: g["s"] * 2 / (g["t"] + g["b"]),
            "half": lambda: g["s"] / 2,
            "double": lambda: g["s"] * 2,
        }[k]()
        if want != ans:
            errors.append(f"答案应为 {want}")
        if any(calc[x] not in q["prompt"] for x in calc if x != "kind"):
            errors.append("题干里的数和 calc 不一致")
    elif mode == "fill" and q.get("figure") == "area-combo":
        c = q["combo"]
        k = c["kind"]
        want = {
            "L": lambda: c["W"] * c["H"] - c["w"] * c["h"],
            "house": lambda: area_num(c["w"] * c["h"]) + area_num(c["w"] * c["t"]) / 2,
            "shade": lambda: area_num(c["W"] * c["H"]) - area_num(c["a"] * c["b"]) / 2,
            "trap": lambda: area_num((2 * c["a"] + c["d"]) * c["h"]) / 2,
        }[k]()
        if want != ans:
            errors.append(f"组合图形面积应为 {want}")
        if k == "L" and not (0 < c["w"] < c["W"] and 0 < c["h"] < c["H"]):
            errors.append("缺口比长方形还大")
        if k == "shade" and not (c["a"] <= c["W"] and c["b"] <= c["H"]):
            errors.append("三角形超出长方形")
    elif mode == "fill" and q.get("figure") == "area-grid":
        full, part = {tuple(c) for c in q["full"]}, {tuple(c) for c in q["part"]}
        if full & part or len(full) != len(q["full"]) or len(part) != len(q["part"]):
            errors.append("整格和不满一格的格子重复")
        if area_num(len(full)) + area_num(len(part)) / 2 != ans:
            errors.append(f"估算应为 {len(full)}＋{len(part)}÷2")
        if not full or not part:
            errors.append("要有整格也要有不满一格的格子")
    elif mode == "fill" and q.get("figure") == "area-logs":
        t, b = q["logs"]["top"], q["logs"]["bottom"]
        n = b - t + 1
        want = n if q["logs"]["ask"] == "layers" else (t + b) * n // 2
        if not 1 <= t < b or want != ans or str(t) not in q["prompt"] or str(b) not in q["prompt"]:
            errors.append(f"圆木堆答案应为 {want}")
        if q["logs"]["ask"] == "total" and f"{n} 层" not in q["prompt"]:
            errors.append("题干层数不对")
    elif calc.get("kind") == "conv":
        a, b, v = calc["from"], calc["to"], area_num(calc["v"])
        want = v * AREA_UNITS[(a, b)] if (a, b) in AREA_UNITS else v / AREA_UNITS[(b, a)]
        if want != ans:
            errors.append(f"换算应为 {want}")
    elif calc.get("kind") == "fact":
        pass
    else:
        errors.append("未知的题目类型")
    if mode == "fill" and bool(q.get("decimal")) != (ans.denominator != 1):
        errors.append("答案是小数时要有 decimal，整数时不要")
    return errors


VIEW_DIRS = {"front": "前面", "left": "左面", "top": "上面"}


def views_norm(cells):
    if not cells:
        return []
    c0, r0 = min(c for c, r in cells), min(r for c, r in cells)
    return sorted([c - c0, r - r0] for c, r in set(map(tuple, cells)))


def views_of(h, kind):
    """小小观察员 views of a height grid h[d][x] (d=0 front row): squares [col, row], row 0 at the bottom. From the
    left the back row is on the viewer's left and the front row on the right; from the top the front row is at the
    bottom."""
    D, W = len(h), len(h[0])
    if kind == "front":
        return views_norm([(x, z) for x in range(W) for z in range(max(h[d][x] for d in range(D)))])
    if kind == "left":
        return views_norm([(D - 1 - d, z) for d in range(D) for z in range(max(h[d]))])
    return views_norm([(x, d) for d in range(D) for x in range(W) if h[d][x]])


def views_counts(given, W, D):
    """Cube totals of every height grid (heights ≤ 3) whose views match `given`."""
    sums = []
    if "top" in given:
        top = {tuple(c) for c in given["top"]}
        cells = [(d, x) for d in range(D) for x in range(W) if (x, d) in top]
        grids = []
        for hs in __import__("itertools").product(range(1, 4), repeat=len(cells)):
            h = [[0] * W for _ in range(D)]
            for (d, x), v in zip(cells, hs):
                h[d][x] = v
            grids.append(h)
    else:
        grids = [[list(hs[d * W:(d + 1) * W]) for d in range(D)] for hs in __import__("itertools").product(range(4), repeat=W * D)]
    for h in grids:
        if all(views_of(h, k) == given[k] for k in given):
            sums.append(sum(map(sum, h)))
    return sums


def check_views(q):
    errors = []
    mode, kind = q.get("mode"), q.get("calc", {}).get("kind")
    if mode == "stack":
        h = q["solution"]
        if len(h) != q["depth"] or any(len(r) != q["w"] or any(not 0 <= v <= 3 for v in r) for r in h):
            errors.append("参考搭法和方格大小不符")
        elif any(views_of(h, k) != v for k, v in q["need"].items()):
            errors.append("参考搭法看到的图形和题目不一致")
        if "front" not in q["need"] or len(q["need"]) < 2:
            errors.append("搭积木至少给两个方向，且要有前面")
        if len(views_of(h, "front")) and max(c for c, r in views_of(h, "front")) + 1 != q["w"]:
            errors.append("每一列都要有小正方体")
        if max(c for c, r in views_of(h, "left")) + 1 != q["depth"]:
            errors.append("每一排都要有小正方体")
        name = lambda d: "前排" if d == 0 else "后排" if d == len(h) - 1 else "中排"
        rows = "；".join(f"{name(d)}从左到右 " + "、".join(map(str, h[d])) + " 层" for d in range(len(h) - 1, -1, -1))
        if q.get("answerText") != "一种搭法：" + rows:
            errors.append("answerText 应写出参考搭法")
    elif kind in ("see", "pair", "which"):
        h = q["shape"]
        D, W = len(h), len(h[0])
        for x in range(W):
            for d in range(1, D):
                if h[d][x] and any(h[e][x] >= h[d][x] for e in range(d)):
                    errors.append("立体图里有一摞被前面挡住，看不出来")
        vs = {k: views_of(h, k) for k in VIEW_DIRS}
        if kind == "see":
            pics = q["pics"]
            if len({str(p) for p in pics}) != len(pics):
                errors.append("候选图形有重复")
            hits = ["ABCD"[i] for i, p in enumerate(pics) if p == vs[calc_dir(q)]]
            if hits != [q["answer"]] or q.get("answerText") != "图" + q["answer"] or len(pics) != 4:
                errors.append(f"正确的图形应正好一个且为 {hits}")
        elif kind == "pair":
            pairs = [(a, b) for a, b in (("front", "top"), ("front", "left"), ("left", "top")) if vs[a] == vs[b]]
            want = f"{VIEW_DIRS[pairs[0][0]]}和{VIEW_DIRS[pairs[0][1]]}" if len(pairs) == 1 else "三个方向看到的都不同" if not pairs else None
            if q["answer"] != want:
                errors.append(f"相同的方向应为 {want}")
        else:
            hits = [VIEW_DIRS[k] for k, v in vs.items() if v == q["pics"][0]]
            if hits != [q["answer"]]:
                errors.append(f"这个图形是从 {hits} 看到的")
    elif kind == "count":
        sums = views_counts(q["given"], q["w"], q["depth"])
        want = max(sums) if q["calc"]["want"] == "max" else min(sums) if sums else None
        if not sums or q["fields"][0]["answer"] != str(want) or min(sums) == max(sums):
            errors.append(f"最多／最少个数应为 {want}")
        if ("最多" if q["calc"]["want"] == "max" else "最少") not in q["prompt"]:
            errors.append("题干的最多／最少和答案不一致")
    elif kind != "fact":
        errors.append(f"未知的 calc：{kind}")
    return errors


def calc_dir(q):
    return q["calc"]["dir"]


NINES_DIGITS = "零一二三四五六七八九"


def nines_chant(a, b):
    """乘法口诀 for a × b: smaller number first, 得 under 10, 十几 for 10–19, no 零 for whole tens (五八四十)."""
    d, s, l = NINES_DIGITS, min(a, b), max(a, b)
    p = s * l
    if p < 10:
        tail = "得" + d[p]
    elif p < 20:
        tail = "十" + (d[p % 10] if p % 10 else "")
    else:
        tail = d[p // 10] + "十" + (d[p % 10] if p % 10 else "")
    return d[s] + d[l] + tail


def check_nines(q):
    """七八九口诀: recompute every answer from q.calc (and q.a/q.b for chant); every question uses 7, 8 or 9."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    big = {7, 8, 9}
    fields = [f["answer"] for f in q.get("fields", [])]
    want, used = None, set()
    if q.get("mode") == "chant":
        a, b = q["a"], q["b"]
        used = {a, b}
        if q["answer"] != nines_chant(a, b) or q["answer"] not in q["answerText"]:
            errors.append(f"口诀应为 {nines_chant(a, b)}")
        show = q.get("show", "") + q["prompt"]
        nums = {int(x) for x in __import__("re").findall(r"\d+", show)}
        if not nums & ({a, b} | {a * b}) or not ({a, b} <= nums or a * b in nums):
            errors.append("题目里没有这道算式的数")
        if a * b > 81:
            errors.append("积超过 81")
    elif kind == "blank":
        s, l = calc["s"], calc["l"]
        used = {s, l}
        text = nines_chant(s, l)
        blank = text[:calc["pos"]] + "（　）" + text[calc["pos"] + 1:]
        if blank not in q["prompt"]:
            errors.append("题目里的口诀不对")
        want = [l if calc["pos"] == 1 else s]
    elif kind == "which":
        used = {calc["a"], calc["b"]}
        if q["answer"] != nines_chant(calc["a"], calc["b"]):
            errors.append(f"应选 {nines_chant(calc['a'], calc['b'])}")
        if len(set(q["options"])) != len(q["options"]):
            errors.append("选项重复")
    elif kind == "four":
        s, l = calc["s"], calc["l"]
        used = {s, l}
        want = [l, s]
        if f"“{nines_chant(s, l)}”" not in q["prompt"]:
            errors.append("题目里的口诀不对")
    elif kind == "mul":
        used = {calc["a"], calc["b"]}
        want = [calc["a"] * calc["b"]]
    elif kind == "missing":
        k, p = calc["known"], calc["p"]
        if p % k:
            errors.append("除不尽")
        used = {k, p // k}
        want = [p // k]
    elif kind == "compare":
        import re
        val = lambda t: eval(t.replace("×", "*")) if re.fullmatch(r"\d+(×\d+)?", t) else None
        lv, rv = val(calc["left"]), val(calc["right"])
        used = {int(x) for x in re.findall(r"\d+", calc["left"])}
        sign = "＞" if lv > rv else "＜" if lv < rv else "＝"
        if q["answer"] != sign:
            errors.append(f"应选 {sign}")
    elif kind == "mix":
        a, b = calc["a"], calc["b"]
        used = {a, b}
        v = a * b + a if calc["op"] == "+" else a * b - a
        if v > 100:
            errors.append("超过 100")
        want = [v]
    elif kind in ("div", "think"):
        p, d = calc["p"], calc["d"]
        used = {d, p // d}
        if p % d:
            errors.append("有余数")
        want = [p // d]
    elif kind == "divisor":
        p, qv = calc["p"], calc["q"]
        used = {qv, p // qv}
        if p % qv:
            errors.append("有余数")
        want = [p // qv]
    elif kind == "dividend":
        used = {calc["q"], calc["d"]}
        want = [calc["q"] * calc["d"]]
    elif kind == "meaning":
        p, d = calc["p"], calc["d"]
        used = {d, p // d}
        if p % d:
            errors.append("有余数")
        want = [d, p // d, p // d]
    elif kind == "pick":
        if calc["op"] == "×":
            a, b = calc["a"], calc["b"]
            used, right = {a, b}, f"{a}×{b}＝{a * b}"
        else:
            p, by = calc["p"], calc["by"]
            used, right = {by, p // by}, f"{p}÷{by}＝{p // by}"
            if p % by:
                errors.append("有余数")
        if q["answer"] != right:
            errors.append(f"应选 {right}")
    elif kind == "word":
        if calc["op"] == "×":
            used, want = {calc["a"], calc["b"]}, [calc["a"] * calc["b"]]
        else:
            p, d = calc["p"], calc["d"]
            used, want = {d, p // d}, [p // d]
            if p % d:
                errors.append("有余数")
    else:
        errors.append(f"不认识的 calc.kind：{kind}")
    if want is not None and [str(w) for w in want] != fields:
        errors.append(f"答案应为 {want}")
    if used and not used & big:
        errors.append("没有用到 7、8、9")
    if used and max(used) * min(used) > 81:
        errors.append("超出表内乘法")
    return errors


TIMES_CN = "零一二三四五六七八九"


def times_kou(a, b):
    """乘法口诀, smaller number first: 一一得一, 二五一十, 三四十二, 四六二十四."""
    a, b = min(a, b), max(a, b)
    p = a * b
    if p < 10:
        tail = "得" + TIMES_CN[p]
    elif p == 10:
        tail = "一十"
    elif p < 20:
        tail = "十" + TIMES_CN[p % 10]
    else:
        tail = TIMES_CN[p // 10] + "十" + (TIMES_CN[p % 10] if p % 10 else "")
    return TIMES_CN[a] + TIMES_CN[b] + tail


def times_eval(expr):
    """Value of a small expression of whole numbers with ×＋－ (先乘后加减), or None if it is not one."""
    s = expr.replace("×", "*").replace("＋", "+").replace("－", "-")
    if not re.fullmatch(r"\d+([*+-]\d+)*", s):
        return None
    return eval(s)  # only digits and * + - reach here


def check_times(q):
    """乘法口诀屋: every answer recomputed from q.calc (or the array's rows and columns)."""
    errors = []
    kind = q.get("calc", {}).get("kind")
    c = q.get("calc", {})
    if q.get("mode") == "array":
        n, m = q["rows"], q["cols"]
        if not (1 <= n <= 6 and 1 <= m <= 6):
            errors.append("行数和每行个数要在 1～6 之间")
        if q["product"] != n * m:
            errors.append(f"积应为 {n * m}")
        if str(n * m) not in q["answerText"] or f"摆 {n} 行，每行 {m} 个" not in q["answerText"]:
            errors.append("answerText 要写出摆法和积")
        if "＋" in q["prompt"]:
            if not q["prompt"].startswith("＋".join([str(m)] * n) + " "):
                errors.append(f"加法算式应是 {n} 个 {m} 相加")
        elif not (str(n) in q["prompt"] and str(m) in q["prompt"]):
            errors.append("题干里没有两个数")
        if q["swap"] != q["prompt"].startswith(f"用小圆片摆出 {n}×{m}，"):
            errors.append("只有单独的乘法算式才两种摆法都对")
        return errors
    if q.get("mode") is None and len(q.get("options", [])) < 3:
        errors.append("选择题至少 3 个选项")
    got = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    want = None
    if kind == "add2mul":
        m, n = c["m"], c["n"]
        if got not in (f"{m}×{n}", f"{n}×{m}") or q["prompt"].split(" ")[0] != "＋".join([str(m)] * n):
            errors.append("加法改写成乘法不对")
        if f"{m}×{n}" in q["options"] and f"{n}×{m}" in q["options"] and m != n:
            errors.append("两种写法都在选项里")
        return errors
    if kind == "means":
        want = f"{c['b']} 个 {c['a']} 相加"
        if f"{c['a']} 个 {c['b']} 相加" in q["options"]:
            errors.append("另一种意义也在选项里")
    elif kind == "read":
        want = f"{c['a']} 乘 {c['b']} 等于 {c['a'] * c['b']}"
    elif kind == "name":
        want = "积" if c["ask"] == "product" else "乘数"
    elif kind == "words":
        a, b = c["a"], c["b"]
        want = str(a + b if c["how"] == "plus" else a * b)
    elif kind == "same":
        for o in q["options"]:
            parts = o.split("＋")
            if (len(set(parts)) == 1) != (o == got):
                errors.append(f"选项 {o} 能否改写成乘法判断不对")
        return errors
    elif kind == "kou_product":
        want = str(c["a"] * c["b"])
        if not q["prompt"].startswith("把乘法口诀填完整：" + times_kou(c["a"], c["b"])[:2]):
            errors.append("口诀开头不对")
    elif kind == "kou_factor":
        want = str(c["b"])
        k = times_kou(c["a"], c["b"])
        if q["fields"][0].get("unit") != k[2:] or q["fields"][0].get("before") != k[0]:
            errors.append("口诀填空的前后文字不对")
    elif kind == "which_kou":
        want = times_kou(c["a"], c["b"])
    elif kind == "kou_eq":
        a, b, p = c["a"], c["b"], c["a"] * c["b"]
        want = f"{a}×{b}＝{p} 和 {b}×{a}＝{p}" if a != b else f"{a}×{b}＝{p}"
        if f"“{times_kou(a, b)}”" not in q["prompt"]:
            errors.append("题干口诀不对")
        for o in q["options"]:
            if o == want:
                continue
            for eq in o.split(" 和 "):
                left, right = eq.split("＝")
                if "×" in left and times_eval(left) == int(right):
                    errors.append(f"错误选项 {o} 其实是对的")
    elif kind == "mul":
        want = str(c["a"] * c["b"])
    elif kind == "missing":
        want = str(c["a"])
    elif kind == "cmp":
        p = c["a"] * c["b"]
        want = ">" if p > c["c"] else "<" if p < c["c"] else "="
    elif kind == "pic_total":
        want = str(sum(q["fig"]["groups"]))
    elif kind == "pic_expr":
        total = sum(q["fig"]["groups"])
        for o in q["options"]:
            v = times_eval(o)
            if v is None or (v == total) != (o == got):
                errors.append(f"选项 {o} 和图里的总数 {total} 对不上")
        return errors
    elif kind == "expr":
        want = str(times_eval(c["expr"]))
        if not 0 <= int(want) <= 100:
            errors.append("乘加乘减的结果要在 0～100")
    else:
        return errors + [f"未知 calc.kind：{kind}"]
    if got != want:
        errors.append(f"答案应为 {want}")
    for x in ("a", "b"):
        if x in c and not 1 <= c[x] <= 6:
            errors.append("乘数只用 1～6")
    return errors


# 厘米和米: the right answer of every key question, and how long each 选单位 item can sensibly be (in 厘米).
CM_KEYS = {
    "short": "厘米", "long": "米", "cm": "厘米", "m": "米", "usem": "操场跑道一圈的长", "usecm": "文具盒的长",
    "ends": "2 个", "true": "线段是直的", "false": "线段可以是弯的", "first": "摆尺子", "last": "写长度", "next": "画直线",
    "order": "摆尺子→找刻度→标端点→画直线→写长度", "zero": "0", "broken": "能，用右端的刻度减去 3",
    "zha1": "1 拃", "bu1": "1 步", "tuo1": "1 庹", "zha2": "把手张开，大拇指尖到中指尖", "bu2": "走路时一只脚向前迈出一次",
    "tuo2": "两臂平伸，两个中指尖之间", "desk": "拃", "book": "拃", "room": "步", "hall": "步", "rope": "庹",
    "head": "软尺", "waist": "软尺", "bookruler": "直尺", "pencilr": "直尺", "jump": "卷尺", "class": "卷尺",
    "height": "身高", "differ": "每个人的 1 拃长短不一样", "name": "身体尺",
}
CM_ITEMS = {  # item: (shortest, longest) in 厘米
    "一支铅笔长": (10, 25), "教室的门高": (180, 300), "课桌高": (50, 90), "旗杆高": (500, 2000), "一本数学书长": (18, 30),
    "黑板长": (200, 600), "小明身高": (100, 160), "一棵大树高": (300, 3000), "一根跳绳长": (150, 400), "一块橡皮长": (2, 8),
    "一张床长": (150, 250), "一支牙刷长": (12, 22), "一座楼房高": (600, 10000), "一根筷子长": (18, 30),
}


def cm_len(pair):
    return pair[0] * (100 if pair[1] == "米" else 1)


def check_cm(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "span":
        mx, start = q["max"], q["start"]
        if mx not in (12, 15) or not 0 <= start < mx:
            errors.append("直尺是 0—12 或 0—15 厘米，起点要在尺子上")
        if q["kind"] == "read":
            n = q["end"] - start
            if not (0 < q["end"] <= mx and n >= 2):
                errors.append("物体要在尺子上，至少 2 厘米")
            if start == n:
                errors.append("左端刻度不能等于长度（读左端的错误会被判对）")
            want = f"{q['end']}－{start}＝{n}（厘米）" if start else f"右端对着 {q['end']}，长 {n} 厘米"
            if q["answerText"] != want or str(n) not in q["explanation"]:
                errors.append(f"答案应为 {want}")
        elif q["kind"] == "draw":
            n = q["len"]
            if not (n >= 2 and start + n <= mx) or f"{n} 厘米" not in q["prompt"] or (start and f"对着 {start}" not in q["prompt"]):
                errors.append("线段要画得下，题干要写清长度和起点")
            if start and start in (n, 2 * n):
                errors.append("起点不能等于长度或长度的 2 倍（画到“长度”那格或往左画会和正确答案混淆）")
            if f"画到 {start + n}" not in q["answerText"]:
                errors.append(f"应画到 {start + n}")
        else:
            errors.append("span 题的 kind 只能是 read 或 draw")
        return errors
    if kind == "key":
        want = CM_KEYS.get(calc["key"])
        if want is None or q["answer"] != want:
            errors.append(f"答案应为 {want}")
        return errors
    if kind == "unit":
        item, num = calc["item"].rsplit(" ", 1)
        lo, hi = CM_ITEMS[item]
        fits = [u for u in ("厘米", "米") if lo <= int(num) * (100 if u == "米" else 1) <= hi]
        if fits != [q["answer"]]:
            errors.append(f"合适的单位是 {fits}，题库里是 {q['answer']}")
        return errors
    if kind == "cmp":
        a, b = cm_len(calc["a"]), cm_len(calc["b"])
        want = "＞" if a > b else "＜" if a < b else "＝"
        if q["answer"] != want:
            errors.append(f"应为 {want}")
        return errors
    if kind == "diff":
        if q["answer"] != f"{calc['b'] - calc['a']} 厘米":
            errors.append(f"应为 {calc['b'] - calc['a']} 厘米")
        return errors
    got = int(q["fields"][0]["answer"])
    if kind == "conv":
        want = calc["m"] * 100 if "m" in calc else calc["cm"] // 100
        unit = "厘米" if "m" in calc else "米"
    elif kind == "arith":
        a, b = cm_len(calc["a"]), cm_len(calc["b"])
        r = a + b if calc["op"] == "+" else a - b
        unit = calc["unit"]
        if r <= 0 or r > 100 or (unit == "米" and r % 100):
            errors.append("结果要在 1—100 厘米之间（化成米时要正好是整米）")
        want = r // 100 if unit == "米" else r
    elif kind == "segs":
        shape = q["shape"]
        want = {"triangle": 3, "square": 4, "square-diag": 5}.get(shape) or q["points"] * (q["points"] - 1) // 2
        unit = "条"
    elif kind == "ends":
        want, unit = 2, "个"
    else:
        return errors + [f"未知的 calc：{kind}"]
    if got != want or q["fields"][0]["unit"] != unit:
        errors.append(f"答案应为 {want}{unit}，题库里是 {got}{q['fields'][0]['unit']}")
    return errors


SHARE_CN = "零一二三四五六七八九"


def share_rhyme(a, b):
    """乘法口诀, smaller factor first: 二三得六, 二五一十, 三四十二, 四六二十四."""
    a, b = sorted((a, b))
    p, cn = a * b, SHARE_CN
    if p < 10:
        tail = "得" + cn[p]
    elif p == 10:
        tail = "一十"
    else:
        t, u = divmod(p, 10)
        tail = ("十" if t == 1 else cn[t] + "十") + (cn[u] if u else "")
    return cn[a] + cn[b] + tail


def share_in_table(a, b):
    """a÷b with divisor and quotient 1—6 and no remainder."""
    return b > 0 and a % b == 0 and 1 <= b <= 6 and 1 <= a // b <= 6


def check_share(q):
    errors = []
    c = q.get("calc") or {}
    kind = c.get("kind")
    mode = q.get("mode")
    ans = q["fields"][0]["answer"] if mode == "fill" else q.get("answer")
    ansn = lambda: int(q["fields"][0]["answer"])

    def need(cond, msg):
        if not cond:
            errors.append(msg)

    if mode == "deal":
        t = q["total"]
        need(q.get("kind") in ("plates", "bags"), "deal 的 kind 不对")
        if q.get("kind") == "plates":
            need(share_in_table(t, q["n"]), f"{t}÷{q['n']} 不在 1—6 的表内")
            need(str(q["answer"]) == str(t // q["n"]), "deal 答案不对")
            need(q.get("holder") in ("plate", "kid", "box"), "holder 不对")
            need(f"{t}÷{q['n']}＝{t // q['n']}" in q["answerText"], "answerText 算式不对")
        else:
            need(share_in_table(t, q["size"]), f"{t}÷{q['size']} 不在 1—6 的表内")
            need(str(q["answer"]) == str(t // q["size"]), "deal 答案不对")
            need(bool(q.get("bag")), "缺少 bag 量词")
            need(f"{t}÷{q['size']}＝{t // q['size']}" in q["answerText"], "answerText 算式不对")
        need(str(t) in q["prompt"], "题干里没有总数")
        need(t <= 36 and q.get("item") and q.get("unit") and q.get("name") and q.get("ask"), "deal 缺字段")
        return errors

    if kind == "fair_pick":
        sets = q["fig"]["sets"]
        equal = [s["label"] for s in sets if len(set(s["groups"])) == 1 and sum(s["groups"]) == c["total"]]
        need(len(equal) == 1 and ans == equal[0], f"平均分的图应正好一幅且为答案：{equal}")
        need(all(sum(s["groups"]) == c["total"] for s in sets), "每幅图的总数应相同")
    elif kind == "fair_yesno":
        need(ans == ("是" if len(set(c["parts"])) == 1 else "不是"), "是不是平均分判断错")
    elif kind == "fair_move":
        g = q["fig"]["sets"][0]["groups"]
        need(len(g) == 2 and (g[0] - g[1]) % 2 == 0 and g[0] != g[1], "移动题两盘的差应为偶数")
        need(ansn() == abs(g[0] - g[1]) // 2, "移动个数不对")
    elif kind == "fair_fact":
        need(ans == c["answer"], "概念题答案不一致")
    elif kind == "read_say":
        a, b, r = c["a"], c["b"], c["c"]
        need(share_in_table(a, b) and a // b == r, "读法题算式不对")
        need(ans == f"{a} 除以 {b} 等于 {r}", "读法答案不对")
    elif kind == "read_name":
        a, b, r = c["a"], c["b"], c["c"]
        need(share_in_table(a, b) and a // b == r and len({a, b, r}) == 3, "名称题算式不对或数字重复")
        role = {a: "被除数", b: "除数", r: "商"}[c["ask"]]
        need(ans == role, "名称答案不对")
    elif kind == "read_parts":
        a, b, r = c["a"], c["b"], c["c"]
        need(share_in_table(a, b) and a // b == r, "算式不对")
        need(ansn() == {"dividend": a, "divisor": b, "quotient": r}[c["ask"]], "名称填空答案不对")
    elif kind == "read_fig":
        t, n, s = c["total"], c["n"], c["size"]
        need(t == n * s and share_in_table(t, n) and share_in_table(t, s), "图的算式不对")
        need(q["fig"]["sets"][0]["groups"] == [s] * n, "图和算式不一致")
        right = f"{t}÷{n}＝{s}" if c["by"] == "parts" else f"{t}÷{s}＝{n}"
        need(ans == right, f"看图写算式答案应为 {right}")
    elif kind == "read_mean":
        a, b, r = c["a"], c["b"], c["c"]
        need(share_in_table(a, b) and a // b == r, "算式不对")
        need(ansn() == (b if c["ask"] == "parts" else r), "除法含义答案不对")
    elif kind == "quot_div":
        need(share_in_table(c["a"], c["b"]) and ansn() == c["a"] // c["b"], "口算答案不对")
    elif kind == "quot_think":
        a, b = c["a"], c["b"]
        need(share_in_table(a, b) and [int(f["answer"]) for f in q["fields"]] == [a // b] * 2, "想乘算除答案不对")
    elif kind == "quot_rhyme":
        a, b = c["a"], c["b"]
        need(share_in_table(a, b) and ans == share_rhyme(b, a // b), "口诀答案不对")
        need(len(set(q["options"])) == len(q["options"]), "口诀选项重复")
    elif kind == "quot_missing":
        a, b, r = c["a"], c["b"], c["c"]
        need(a == b * r and 1 <= b <= 6 and 1 <= r <= 6, "算式不对")
        need(ansn() == {"dividend": a, "divisor": b, "factor": r}[c["ask"]], "求未知数答案不对")
    elif kind == "story_each":
        need(share_in_table(c["total"], c["n"]) and ansn() == c["total"] // c["n"], "每份数不对")
    elif kind == "story_parts":
        need(share_in_table(c["total"], c["size"]) and ansn() == c["total"] // c["size"], "份数不对")
    elif kind == "story_two":
        t = c["x"] * c["y"]
        need(t <= 36 and share_in_table(t, c["n"]) and ansn() == t // c["n"], "两步题答案不对")
    elif kind == "story_pick":
        need(ans == c["expr"], "选算式答案不对")
        x, op, y = c["x"], c["op"], c["y"]
        need((op == "×" and ans == f"{x}×{y}") or (op == "÷" and share_in_table(x, y) and ans == f"{x}÷{y}"), "算式不对")
    else:
        errors.append(f"未知 calc.kind：{kind}")
    return errors


# ---- 方向小向导 (compass, 二年级上册 校园小导游) ----
# Maps: q.map = {rows, cols, north: up|right|down|left (where the 北 arrow points on screen), spots: [{name, icon, r, c}]}.
COMPASS_DIRS = ["北", "东", "南", "西"]  # clockwise
COMPASS_SCREEN = ["up", "right", "down", "left"]  # clockwise on screen
COMPASS_STEP = {"up": (-1, 0), "right": (0, 1), "down": (1, 0), "left": (0, -1)}
COMPASS_OPP = {"北": "南", "南": "北", "东": "西", "西": "东"}


def compass_turn(d, k):
    """The direction k quarter turns clockwise from d."""
    return COMPASS_DIRS[(COMPASS_DIRS.index(d) + k) % 4]


def compass_step(d, north="up"):
    """Screen (dr, dc) of one step towards compass direction d on a map whose 北 arrow points `north`."""
    return COMPASS_STEP[COMPASS_SCREEN[(COMPASS_SCREEN.index(north) + COMPASS_DIRS.index(d)) % 4]]


def compass_dir_of(a, b, north="up"):
    """Compass direction of cell a seen from cell b (same row or column), else None."""
    dr, dc = a[0] - b[0], a[1] - b[1]
    if (dr == 0) == (dc == 0):
        return None
    unit = (dr // abs(dr), 0) if dr else (0, dc // abs(dc))
    for d in COMPASS_DIRS:
        if compass_step(d, north) == unit:
            return d


def compass_face(face, ask):
    """Facing `face`: the direction in front of / behind / to the left / right of the child."""
    return compass_turn(face, {"前": 0, "右": 1, "后": 2, "左": 3}[ask])


COMPASS_SUN = {"早晨": "东", "傍晚": "西"}
COMPASS_FACTS = {
    "clockwise": "和钟表指针转动的方向一样",
    "mapway": "上北下南、左西右东",
    "first": "先确定一个方向",
    "needle": "北",
    "mapleft": "西",
    "mapdown": "南",
    "mapright": "东",
    "pair": "北",
    "sunrise": "东",
    "sunset": "西",
}


def compass_solve(q):
    """Positions of q.items from q.clues, each clue 'a 紧挨着在 b 的 dir 面'; None when a clue lands off the map,
    on a taken cell, or names an unknown place."""
    m = q["map"]
    pos = {s["name"]: (s["r"], s["c"]) for s in m["spots"]}
    for cl in q["clues"]:
        if cl["b"] not in pos or cl["a"] in pos:
            return None
        dr, dc = compass_step(cl["dir"], m["north"])
        r, c = pos[cl["b"]][0] + dr, pos[cl["b"]][1] + dc
        if not (0 <= r < m["rows"] and 0 <= c < m["cols"]) or (r, c) in pos.values():
            return None
        pos[cl["a"]] = (r, c)
    return pos


def check_compass(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    m = q.get("map")
    spots = {s["name"]: (s["r"], s["c"]) for s in m["spots"]} if m else {}
    if m and len(set(spots.values())) != len(spots):
        errors.append("地图上两个地方在同一格")
    if q.get("mode") == "place":
        pos = compass_solve(q)
        names = [it["name"] for it in q["items"]]
        if pos is None:
            return errors + ["提示放不下（出界、重叠或参照物未知）"]
        if sorted(cl["a"] for cl in q["clues"]) != sorted(names):
            errors.append("每个要放的建筑应正好有一条提示")
        want = [[pos[n][0], pos[n][1]] for n in names]
        if q.get("answer") != want:
            errors.append(f"answer 应为 {want}")
        text = "；".join(f"{n}在第{r + 1}行第{c + 1}列" for n, (r, c) in zip(names, want))
        if q.get("answerText") != text:
            errors.append(f"answerText 应为 {text}")
        return errors
    answer = q.get("answer")
    expect = None
    if kind in ("dir", "walk"):
        expect = compass_dir_of(spots[calc["a"]], spots[calc["b"]], m["north"])
    elif kind == "next":
        dr, dc = compass_step(calc["dir"], m["north"])
        r, c = spots[calc["b"]]
        hit = [n for n, p in spots.items() if p == (r + dr, c + dc)]
        expect = hit[0] if hit else None
    elif kind == "most":
        dr, dc = compass_step(calc["dir"], m["north"])
        score = {n: p[0] * dr + p[1] * dc for n, p in spots.items()}
        best = max(score.values())
        tops = [n for n, v in score.items() if v == best]
        expect = tops[0] if len(tops) == 1 else None
    elif kind == "sun":
        face = COMPASS_SUN[calc["time"]]
        if calc["face"] == "背对":
            face = COMPASS_OPP[face]
        expect = compass_face(face, calc["ask"])
    elif kind == "opp":
        expect = COMPASS_OPP[calc["d"]]
    elif kind == "face":
        expect = compass_face(calc["face"], calc["ask"])
    elif kind == "turn":
        expect = compass_turn(calc["face"], {"右": 1, "后": 2, "左": 3}[calc["turn"]])
    elif kind == "sign":
        arms = q["sign"]
        north_arm = calc["north"]
        full = {COMPASS_SCREEN[(COMPASS_SCREEN.index(north_arm) + i) % 4]: COMPASS_DIRS[i] for i in range(4)}
        for arm, label in arms.items():
            if label not in ("?", "") and label != full[arm]:
                errors.append(f"方向牌 {arm} 臂应是 {full[arm]}")
        if arms.get(calc["ask"]) != "?" or list(arms.values()).count("?") != 1:
            errors.append("问号应正好在所问的那一臂")
        if not any(v not in ("?", "") for v in arms.values()):
            errors.append("方向牌至少要标出一个方向")
        expect = full[calc["ask"]]
    elif kind == "fact":
        expect = COMPASS_FACTS.get(calc["fact"])
    else:
        errors.append(f"未知 calc.kind {kind}")
    if expect is None:
        errors.append("按图算不出唯一答案")
    elif answer != expect:
        errors.append(f"答案应为 {expect}")
    return errors


SORTING_BY = {"color": "颜色", "shape": "形状", "size": "大小", "use": "用途"}


def sorting_fits(item, where):
    """True when the item has every tag of `where` ({} fits everything)."""
    return all(item.get("tags", {}).get(k) == v for k, v in where.items())


def sorting_places(items, bins):
    """The basket index of each item, or None when an item fits no basket or more than one."""
    out = []
    for it in items:
        hits = [i for i, b in enumerate(bins) if sorting_fits(it, b["where"])]
        out.append(hits[0] if len(hits) == 1 else None)
    return out


def sorting_count(items, where):
    return sum(1 for it in items if sorting_fits(it, where))


def sorting_uniform_keys(groups):
    """Tags by which the groups were made: one value inside every group, different values across groups."""
    keys = set.intersection(*[set(it.get("tags", {})) for g in groups for it in g["items"]])
    out = []
    for k in sorted(keys):
        vals = []
        for g in groups:
            vs = {it["tags"][k] for it in g["items"]}
            if len(vs) != 1:
                break
            vals.append(vs.pop())
        else:
            if len(set(vals)) == len(vals):
                out.append(k)
    return out


def sorting_tree(items, by, path=()):
    """Counts of the layered sorting: {"n": total, "kids": {value: subtree}} following the tag keys in `by`."""
    node = {"n": len(items), "kids": {}}
    if by:
        k = by[0]
        for v in dict.fromkeys(it["tags"][k] for it in items):
            node["kids"][v] = sorting_tree([it for it in items if it["tags"][k] == v], by[1:])
    return node


def sorting_text(items, bins, places):
    return "；".join(f"{b['label']}：" + "、".join(it["name"] for it, p in zip(items, places) if p == i) for i, b in enumerate(bins))


def check_sorting(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fig = q.get("fig", {})
    answer = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    for it in q.get("items", []) + fig.get("items", []) + [it for g in fig.get("groups", []) for it in g["items"]]:
        if not it.get("name") or not (it.get("e") or it.get("shape")):
            errors.append(f"物品缺少名字或图：{it}")
    if q.get("mode") == "bins":
        places = sorting_places(q["items"], q["bins"])
        if None in places:
            errors.append("有物品不属于任何筐或属于几个筐")
        elif places != q.get("answer"):
            errors.append(f"answer 应是 {places}")
        elif q.get("answerText") != sorting_text(q["items"], q["bins"], places):
            errors.append("answerText 应写出每个筐里的物品")
        elif any(p not in places for p in range(len(q["bins"]))):
            errors.append("有空筐")
        if not 4 <= len(q["items"]) <= 12 or not 2 <= len(q["bins"]) <= 4:
            errors.append("物品 4—12 个、筐 2—4 个")
        if len({it["name"] for it in q["items"]}) != len(q["items"]):
            errors.append("物品名字重复")
    elif kind == "byWhat":
        keys = sorting_uniform_keys(fig["groups"])
        if len(keys) != 1 or SORTING_BY[keys[0]] != answer:
            errors.append(f"分类标准应唯一：{keys}")
        if any(o not in SORTING_BY.values() for o in q["options"]):
            errors.append("选项应是分类标准")
    elif kind == "wrongOne":
        bad = [it["name"] for g in fig["groups"] for it in g["items"] if not sorting_fits(it, g["where"])]
        if bad != [answer]:
            errors.append(f"放错的应正好一个：{bad}")
        names = [it["name"] for g in fig["groups"] for it in g["items"]]
        if any(o not in names for o in q["options"]):
            errors.append("选项应是图里的物品")
    elif kind == "badWay":
        bad = [w for w, bins in calc["ways"].items() if None in sorting_places(fig["items"], bins)]
        if bad != [answer] or set(q["options"]) != set(calc["ways"]):
            errors.append(f"不对的分法应正好一个：{bad}")
    elif kind == "count":
        items = fig["items"]
        for f, where in zip(q["fields"], calc["where"]):
            if f["answer"] != str(sorting_count(items, where)):
                errors.append(f"{where} 应有 {sorting_count(items, where)} 个")
        if len(q["fields"]) != len(calc["where"]) or len(items) > 20:
            errors.append("空的个数和 calc.where 不一致，或物品超过 20 个")
    elif kind == "diff":
        items = fig["items"]
        ns = [sorting_count(items, {calc["by"]: v}) for v in dict.fromkeys(it["tags"][calc["by"]] for it in items)]
        if answer != str(max(ns) - min(ns)) or ns.count(max(ns)) != 1 or ns.count(min(ns)) != 1:
            errors.append(f"最多比最少多 {max(ns) - min(ns)}，且最多、最少都要唯一：{ns}")
    elif kind == "tree":
        node = sorting_tree(fig["items"], fig["by"])
        for v in calc["path"]:
            node = node["kids"][v]
        if answer != str(node["n"]):
            errors.append(f"{calc['path']} 应有 {node['n']} 个")
    elif kind == "classes":
        n = len({tuple(it["tags"][k] for k in calc["by"]) for it in fig["items"]})
        if answer != str(n):
            errors.append(f"一共分成 {n} 类")
    elif kind == "idea":
        if answer not in q["options"]:
            errors.append("答案不在选项里")
    else:
        errors.append(f"未知的 calc：{kind}")
    return errors


BONDS_OPS = str.maketrans({"＋": "+", "－": "-", "−": "-", "＝": "="})


def bonds_run(expr):
    """Value of a + / − chain read left to right, and whether every step stays in 0..10 (一年级上册：10 以内)."""
    expr = expr.translate(BONDS_OPS).replace(" ", "")
    if not re.fullmatch(r"\d+([+-]\d+)*", expr):
        return None, False
    nums = [int(x) for x in re.split(r"[+-]", expr)]
    v, ok = nums[0], 0 <= nums[0] <= 10
    for op, x in zip(re.findall(r"[+-]", expr), nums[1:]):
        v = v + x if op == "+" else v - x
        ok = ok and 0 <= x <= 10 and 0 <= v <= 10
    return v, ok


def bonds_solve(lhs, rhs):
    """All x in 0..10 that make lhs = rhs true, one side holding a single "?"."""
    out = []
    for x in range(11):
        a, ok_a = bonds_run(lhs.replace("?", str(x)))
        b, ok_b = bonds_run(rhs.replace("?", str(x)))
        if a is not None and a == b and ok_a and ok_b:
            out.append(x)
    return out


def bonds_equation(text):
    """'3＋4＝7' -> (lhs, rhs, true?)."""
    lhs, _, rhs = text.translate(BONDS_OPS).replace(" ", "").partition("=")
    a, _ = bonds_run(lhs)
    b, _ = bonds_run(rhs)
    return lhs, rhs, a is not None and a == b


def check_bonds(q):
    errors = []
    calc = q.get("calc") or {}
    kind = calc.get("kind")
    for n in re.findall(r"\d+", q.get("prompt", "")):
        if int(n) > 10:
            errors.append(f"题干里的数超过 10：{n}")
    if q.get("mode") == "split":
        n, given = q.get("n"), q.get("given")
        if not (isinstance(n, int) and 2 <= n <= 10):
            errors.append(f"分一分的总数应为 2—10：{n}")
            return errors
        if f"{n} " not in q["prompt"]:
            errors.append("题干里没有总数")
        if given:
            v = given.get("value")
            if given.get("side") not in ("left", "right") or not (isinstance(v, int) and 1 <= v <= n - 1):
                errors.append(f"给出的一份不对：{given}")
            else:
                left, right = (v, n - v) if given["side"] == "left" else (n - v, v)
                if q.get("answerText") != f"{n} 分成 {left} 和 {right}":
                    errors.append(f"answerText 应为“{n} 分成 {left} 和 {right}”：{q.get('answerText')}")
                want = f"{n} 分成 {v} 和几" if given["side"] == "left" else f"{n} 分成几和 {v}"
                if want not in q["prompt"]:
                    errors.append(f"题干应问“{want}”")
        else:
            ways = "、".join(f"{k} 和 {n - k}" for k in range(1, n))
            if ways not in q.get("answerText", ""):
                errors.append("answerText 应列出全部分法")
        return errors
    if q.get("mode") == "fill":
        if kind != "eq" or len(q["fields"]) != 1:
            return errors + ["填空题应为一个空，calc.kind 为 eq"]
        sols = bonds_solve(calc["lhs"], calc["rhs"])
        if sols != [int(q["fields"][0]["answer"])]:
            errors.append(f"{calc['lhs']}＝{calc['rhs']} 的解是 {sols}，答案写的是 {q['fields'][0]['answer']}")
        fig = q.get("fig")
        if q.get("figure") == "bonds-tree":
            top, left, right = fig["top"], fig["left"], fig["right"]
            known = [x for x in (top, left, right) if x != "?"]
            if [top, left, right].count("?") != 1:
                errors.append("分合图应有且只有一个“？”")
            elif top == "?" and left + right != int(q["fields"][0]["answer"]):
                errors.append("分合图：上面应是两数之和")
            elif top != "?" and top - known[1] != int(q["fields"][0]["answer"]):
                errors.append("分合图：？应是上面减去另一个数")
        if q.get("figure") == "bonds-brace":
            if fig["a"] + fig["b"] != fig["total"]:
                errors.append("大括号图的总数不对")
            want = fig["total"] if fig["ask"] == "total" else fig[fig["ask"]]
            if int(q["fields"][0]["answer"]) != want:
                errors.append(f"大括号图问的是 {fig['ask']}，答案应为 {want}")
        if q.get("figure") == "bonds-scene":
            steps = fig["steps"]
            v = steps[0]["n"]
            for s, op in zip(steps[1:], [c for c in calc["lhs"] if c in "+-"]):
                if s.get("gone", False) != (op == "-"):
                    errors.append("图里划掉的应该正好是减去的那步")
                v = v + s["n"] if op == "+" else v - s["n"]
            if v != int(q["fields"][0]["answer"]):
                errors.append("图里的数算出来和答案不一样")
        return errors
    # choice questions
    ans, opts = q.get("answer"), q.get("options") or []
    if kind == "cmp":
        a, _ = bonds_run(calc["a"])
        b, _ = bonds_run(calc["b"])
        want = ">" if a > b else "<" if a < b else "="
        if ans != want:
            errors.append(f"{calc['a']} 和 {calc['b']} 比，应填 {want}")
    elif kind == "notbond":
        n = calc["n"]
        sums = {o: sum(int(x) for x in re.findall(r"\d+", o)) for o in opts}
        bad = [o for o, s in sums.items() if s != n]
        if bad != [ans]:
            errors.append(f"不能组成 {n} 的应只有答案一组：{bad}")
    elif kind == "nosplit":
        if ans not in (0, 1) or any(o in (0, 1) for o in opts if o != ans):
            errors.append("只有 0 和 1 不能分成两个比它小的数，选项里应只有一个")
    elif kind == "brace":
        a, b, ask = calc["a"], calc["b"], calc["ask"]
        T = a + b
        fig = q.get("fig") or {}
        if (fig.get("a"), fig.get("b"), fig.get("total"), fig.get("ask")) != (a, b, T, ask):
            errors.append("大括号图和 calc 不一致")
        for o in opts:
            lhs, rhs, true = bonds_equation(o)
            if ask == "total":
                ok = true and re.fullmatch(rf"({a}\+{b}|{b}\+{a})", lhs) and rhs == str(T)
            else:
                known, want = (b, a) if ask == "a" else (a, b)
                ok = true and lhs == f"{T}-{known}" and rhs == str(want)
            if bool(ok) != (o == ans):
                errors.append(f"算式 {o} {'应该是对的' if ok else '不该是答案'}")
    else:
        errors.append(f"未知的 calc：{calc}")
    return errors


LINEUP_SIDE = {"left": "左", "right": "右"}


def lineup_wanted(q, side=None):
    side = side or q["side"]
    size = len(q["animals"])
    order = list(range(size)) if side == "left" else list(range(size - 1, -1, -1))
    return sorted([order[q["n"] - 1]] if q["kind"] == "nth" else order[: q["n"]])


def lineup_nums(q):
    import re as _re
    return [int(x) for x in _re.findall(r"\d+", q.get("prompt", ""))]


def check_lineup(q):
    errors = []
    calc = q.get("calc") or {}
    kind = calc.get("kind")
    ans = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    if any(n > 10 for n in lineup_nums(q)):
        errors.append("一年级上册这款只用 0—10 的数")
    if q.get("mode") == "queue":
        a = q["animals"]
        if not 5 <= len(a) <= 10 or len(set(a)) != len(a):
            errors.append("小动物要 5—10 只且各不相同")
        if q["side"] not in LINEUP_SIDE or q["kind"] not in ("nth", "first") or not 1 <= q["n"] <= len(a):
            errors.append("圈一圈的方向、种类或数不对")
            return errors
        if q["answer"] != lineup_wanted(q):
            errors.append(f"圈一圈答案应为 {lineup_wanted(q)}")
        s = LINEUP_SIDE[q["side"]]
        want_prompt = f"从{s}边数，第 {q['n']} 只是谁？圈出它。" if q["kind"] == "nth" else f"圈出{s}边的 {q['n']} 只。"
        if q["prompt"] != want_prompt:
            errors.append("题干和方向、数不一致")
        if q["kind"] == "nth" and lineup_wanted(q, "left") == lineup_wanted(q, "right"):
            errors.append("两边数到同一只，看不出方向错")
        if not q.get("answerText"):
            errors.append("缺少 answerText")
        return errors
    if kind == "count":
        r = q["fig"]["rows"][0]
        if str(r["n"]) != ans:
            errors.append("数一数答案和图不一致")
    elif kind == "zero":
        if ans != "0" or not q["fig"]["rows"][0].get("empty"):
            errors.append("一个也没有应填 0")
    elif kind == "seq":
        seq, gap = calc["seq"], calc["gap"]
        step = seq[1] - seq[0]
        if step not in (1, -1) or any(seq[i + 1] - seq[i] != step for i in range(len(seq) - 1)) or min(seq) < 0:
            errors.append("数的顺序不是连续的数")
        if str(seq[gap]) != ans:
            errors.append("顺序填空答案不对")
        shown = "、".join("（ ）" if i == gap else str(v) for i, v in enumerate(seq))
        if q.get("fig", {}).get("text") != shown:
            errors.append("题干里的数列和 calc 不一致")
    elif kind == "sym":
        x, y = calc["a"], calc["b"]
        if ans != (">" if x > y else "<" if x < y else "=") or q.get("fig", {}).get("text") != f"{x} ○ {y}":
            errors.append("比大小符号不对")
    elif kind == "more":
        r1, r2 = q["fig"]["rows"]
        x, y = r1["n"], r2["n"]
        if (x, y) != (calc["a"], calc["b"]):
            errors.append("比多少的图和 calc 不一致")
        if (x == y) != (ans == "一样多"):
            errors.append("比多少答案不对")
        names = q["prompt"].split("，")[0].split("和")
        if x != y and ans != (names[0] if x > y else names[1]) + "多":
            errors.append("多的那种东西不对")
    elif kind == "than":
        ref, bigger = calc["ref"], calc["bigger"]
        ok = [o for o in q["options"] if (int(o) > ref if bigger else int(o) < ref)]
        if ok != [ans]:
            errors.append(f"比 {ref} {'大' if bigger else '小'} 的选项应只有一个：{ok}")
    elif kind == "mouth":
        if ans != str(max(calc["a"], calc["b"])):
            errors.append("开口应对着大数")
        sym = ">" if calc["a"] > calc["b"] else "<"
        if f"{calc['a']} {sym} {calc['b']}" not in q["prompt"]:
            errors.append("开口题的算式不对")
    elif kind == "ahead":
        if ans != str(calc["n"] - 1):
            errors.append("排第 n，前面有 n－1 人")
    elif kind == "both":
        if ans != str(calc["f"] + calc["b"] - 1):
            errors.append("从两头数，一共是两个名次相加减 1")
    elif kind == "around":
        if ans != str(calc["f"] + calc["b"] + 1):
            errors.append("前面、后面的人加上自己")
    elif kind == "place":
        a, i = q["fig"]["animals"], calc["i"]
        pos = i + 1 if calc["side"] == "left" else len(a) - i
        if ans != str(pos) or a[i] not in q["prompt"] or len(set(a)) != len(a):
            errors.append(f"排第几应为 {pos}")
    elif kind == "howmany":
        if ans != (f"1 只" if calc["nth"] else f"{calc['n']} 只"):
            errors.append("“第几只”圈 1 只，“几只”圈几只")
    elif kind in ("add", "sub"):
        x, y = calc["a"], calc["b"]
        val = x + y if kind == "add" else x - y
        if ans != str(val) or not 0 <= val <= 10:
            errors.append(f"算一算答案应为 {val}")
        rows = q["fig"]["rows"]
        pics = sum(r["n"] for r in rows) - sum(r.get("gone", 0) for r in rows)
        if pics != val:
            errors.append("图里剩下的个数和答案不一致")
    else:
        errors.append(f"未知 calc：{kind}")
    return errors


TEENS_D = "零一二三四五六七八九"


def teens_read(n):
    return "二十" if n == 20 else "十" if n == 10 else "十" + TEENS_D[n - 10] if n > 10 else TEENS_D[n]


def teens_made_of(n):
    return f"{n // 10} 个十" + (f"和 {n % 10} 个一" if n % 10 else "")


def check_teens(q):
    """小棒数一数: every answer is recomputed from q.calc (and q.n for 摆小棒)."""
    errors, calc = [], q.get("calc") or {}
    kind, mode = calc.get("kind"), q.get("mode")
    nums = lambda: [f["answer"] for f in q.get("fields", [])]
    want = lambda *xs: nums() == [str(x) for x in xs] or errors.append(f"填空答案应为 {xs}，现为 {nums()}")
    if mode == "rods":
        n = q.get("n")
        if not isinstance(n, int) or not 10 <= n <= 20:
            return [f"摆小棒的数应在 10—20：{n}"]
        t, o = n // 10, n % 10
        if q.get("ask") not in ("show", "write"):
            errors.append("ask 应为 show 或 write")
        text = f"十位放 {t} 捆，个位放 {o} 根" + (f"，是 {n}" if q.get("ask") == "write" else "")
        if q.get("answerText") != text:
            errors.append(f"answerText 应为 {text}")
        form, p = q.get("form"), q["prompt"]
        given = {"digits": f"摆出 {n}。", "reading": f"“{teens_read(n)}”", "compose": teens_made_of(n),
                 "next": f"比 {n - 1} 大 1", "prev": f"比 {n + 1} 小 1"}.get(form)
        if not given or given not in p:
            errors.append(f"题干和 n={n}、form={form} 对不上")
        if (form in ("compose", "next", "prev")) != (q.get("ask") == "write"):
            errors.append("说出组成或大小关系的题要填数（ask=write），直接给数的不用")
        return errors
    if mode == "fill":
        if kind == "count":
            r = q.get("rods") or {}
            if q.get("figure") != "teens-rods" or r.get("tens", 0) * 10 + r.get("ones", 0) != calc["n"] or r.get("ones", 0) > 9:
                errors.append("小棒图和数对不上")
            want(calc["n"])
        elif kind == "digits":
            want(calc["n"] // 10, calc["n"] % 10)
        elif kind == "compose":
            want(calc["n"] // 10, calc["n"] % 10)
        elif kind == "make":
            if teens_made_of(calc["n"]) not in q["prompt"]:
                errors.append("题干的组成不对")
            want(calc["n"])
        elif kind == "tens":
            want(calc["n"] // 10)
        elif kind == "seq":
            seq, k = calc["seq"], calc["k"]
            if any(abs(b - a) != 1 or (b - a) != (seq[1] - seq[0]) for a, b in zip(seq, seq[1:])) or not all(0 <= x <= 20 for x in seq):
                errors.append(f"数列不是连续的数：{seq}")
            f = q["fields"][0]
            shown = f.get("before", "") + "（）" + f.get("unit", "")
            if shown != "、".join(map(str, seq[:k])) + "、（）" + ("、" + "、".join(map(str, seq[k + 1:])) if seq[k + 1:] else ""):
                errors.append("数列显示不对")
            want(seq[k])
        elif kind == "near":
            want(calc["n"] - 1, calc["n"] + 1)
        elif kind == "expr":
            a, op, b = calc["a"], calc["op"], calc["b"]
            r = a + b if op == "+" else a - b
            if not (0 <= r <= 20) or (op == "+" and a % 10 + b % 10 >= 10 and 10 not in (a, b)) or (op == "-" and b != 10 and b > a % 10):
                errors.append("超出范围或要进位/退位")
            if f"{a} {'＋' if op == '+' else '－'} {b}" not in q["prompt"]:
                errors.append("题干算式不对")
            want(r)
        elif kind == "between":
            a, b = calc["a"], calc["b"]
            if q.get("line") != [a, b] or f"{a} 和 {b} 之间" not in q["prompt"]:
                errors.append("数轴或题干不对")
            want(b - a - 1)
        elif kind == "queue":
            if f"前面有 {calc['front']} 人，后面有 {calc['back']} 人" not in q["prompt"]:
                errors.append("题干人数不对")
            want(calc["front"] + calc["back"] + 1)
        elif kind == "through":
            want(calc["b"] - calc["a"] + 1)
        else:
            errors.append(f"未知填空类型 {kind}")
        return errors
    if mode is None:
        if kind == "read":
            want_ans = teens_read(calc["n"])
        elif kind == "write":
            want_ans = str(calc["n"])
            if f"“{teens_read(calc['n'])}”" not in q["prompt"]:
                errors.append("题干读法不对")
        elif kind == "first":
            want_ans = "个位"
        elif kind == "cmp":
            a, b = calc["a"], calc["b"]
            want_ans = ">" if a > b else "<" if a < b else "="
        elif kind == "most":
            want_ans = str(max(calc["group"]) if calc["big"] else min(calc["group"]))
            if sorted(map(str, calc["group"])) != sorted(q["options"]):
                errors.append("选项应是这几个数")
        elif kind == "name":
            a, op, b, num = calc["a"], calc["op"], calc["b"], calc["num"]
            r = a + b if op == "+" else a - b
            if op == "+":
                if num == r == a or num == r == b:
                    errors.append("数字有歧义")
                want_ans = "和" if num == r else "加数" if num in (a, b) else None
            else:
                roles = [name for name, x in (("被减数", a), ("减数", b), ("差", r)) if x == num]
                want_ans = roles[0] if len(roles) == 1 else None
            if want_ans is None:
                errors.append(f"{num} 在算式里不是唯一的角色")
        elif kind == "method":
            want_ans = f"{calc['b']}－{calc['a']}－1"
        else:
            return [f"未知选择题类型 {kind}"]
        if q.get("answer") != want_ans:
            errors.append(f"答案应为 {want_ans}，现为 {q.get('answer')}")
        return errors
    return [f"未知 mode {mode}"]


def maketen_plan(a, b, target):
    """凑十: the addend at index target is filled up to 10; the other is split into (10 − it) and the rest."""
    t, s = (a, b)[target], (a, b)[1 - target]
    return t, s, 10 - t, s - (10 - t)


def maketen_way(a, b, target):
    t, s = (a, b)[target], (a, b)[1 - target]
    return "拆小数凑大数" if t >= s else "拆大数凑小数"


def check_maketen(q):
    """凑十小能手: every sum is a 进位加法 of two addends 1–9 (11–18); answers are recomputed from q.calc / q fields."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    a, b = (q["a"], q["b"]) if q.get("mode") == "tenframe" else (calc.get("a"), calc.get("b"))
    if a is not None and b is not None:
        if not (1 <= a <= 9 and 1 <= b <= 9 and 11 <= a + b <= 18):
            errors.append(f"{a}＋{b} 不是 20 以内两个一位数的进位加法")
            return errors
        if not (str(a) in q["prompt"] and str(b) in q["prompt"]) and kind not in ("brace", "missing", "way"):
            errors.append("题干里没有两个加数")
    fields = [f["answer"] for f in q.get("fields", [])]
    if q.get("mode") == "tenframe":
        t, s, need, rest = maketen_plan(a, b, q["target"])
        if q["answer"] != a + b:
            errors.append(f"和应为 {a + b}")
        if not (1 <= need < s):
            errors.append("拆出的数不对")
        if q["answerText"] != f"{s} 分成 {need} 和 {rest}，{t}＋{need}＝10，10＋{rest}＝{a + b}":
            errors.append("answerText 和凑十过程不一致")
        if q.get("way") != maketen_way(a, b, q["target"]):
            errors.append(f"方法应为 {maketen_way(a, b, q['target'])}")
        colors = ("红", "蓝")
        if f"把{colors[1 - q['target']]}点移到{colors[q['target']]}框里" not in q["prompt"]:
            errors.append("题干的颜色和要凑满的框不一致")
    elif kind == "split":
        t, s, need, rest = maketen_plan(a, b, calc["target"])
        vals = {"1": need, "2": rest, "3": a + b}
        want = [str(vals[c]) for c in calc["blanks"]]
        if fields != want:
            errors.append(f"填空应为 {want}")
        if q.get("bond") != {"a": a, "b": b, "target": calc["target"], "blanks": calc["blanks"]}:
            errors.append("配图和题目不一致")
        if not q["prompt"].startswith(maketen_way(a, b, calc["target"])):
            errors.append("题干的方法不对")
    elif kind == "add":
        if fields != [str(a + b)]:
            errors.append(f"应为 {a + b}")
    elif kind == "compare":
        n = calc["n"]
        want = "＞" if a + b > n else "＜" if a + b < n else "＝"
        if q["answer"] != want or f"{a}＋{b} ○ {n}" not in q["prompt"]:
            errors.append(f"应为 {want}")
    elif kind == "missing":
        if fields != [str(a)] or f"（　）＋{b}＝{a + b}" not in q["prompt"]:
            errors.append(f"括号里应填 {a}")
    elif kind == "which":
        need = 10 - a
        if q["answer"] != f"先把 {a} 凑成 10，再加 {b - need}":
            errors.append("凑十法的说法不对")
    elif kind == "need":
        if q["answer"] != 10 - calc["a"]:
            errors.append(f"应为 {10 - calc['a']}")
    elif kind == "way":
        if q["answer"] != maketen_way(a, b, calc["target"]):
            errors.append(f"应为 {maketen_way(a, b, calc['target'])}")
        if q.get("bond") != {"a": a, "b": b, "target": calc["target"], "blanks": ""}:
            errors.append("配图和题目不一致")
    elif kind in ("total", "brace"):
        p = q.get("pics", {})
        if fields != [str(a + b)] or (p.get("left"), p.get("right")) != (a, b):
            errors.append(f"一共应为 {a + b}，配图要画 {a} 和 {b}")
        if kind == "brace" and not p.get("brace"):
            errors.append("看图题要画大括号")
    elif kind == "swap":
        p = q.get("pics", {})
        if q["answer"] != f"{b}＋{a}＝{a + b}" or (p.get("left"), p.get("right")) != (a, b):
            errors.append(f"应为 {b}＋{a}＝{a + b}")
        for o in q["options"]:
            if o != q["answer"]:
                left, right = o.split("＝")
                x, op, y = re.match(r"(\d+)([＋－])(\d+)", left).groups()
                if (int(x) + int(y) if op == "＋" else int(x) - int(y)) != int(right):
                    errors.append(f"干扰项算式算错了：{o}")
                if op == "＋" and sorted((int(x), int(y))) == sorted((a, b)):
                    errors.append(f"干扰项也是对的：{o}")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


SOLIDS_NAME = {"cuboid": "长方体", "cube": "正方体", "cyl": "圆柱", "ball": "球"}
SOLIDS_KIND = {v: k for k, v in SOLIDS_NAME.items()}
# Everyday objects: name -> (solid, drawing variant, decoration). types/solids.js draws q items from k/v/deco/c.
SOLIDS_OBJECTS = {
    "牙膏盒": ("cuboid", "long", "label"),
    "粉笔盒": ("cuboid", "box", "label"),
    "书": ("cuboid", "flat", "book"),
    "砖": ("cuboid", "brick", ""),
    "牛奶盒": ("cuboid", "tall", "label"),
    "文具盒": ("cuboid", "long", ""),
    "鞋盒": ("cuboid", "box", ""),
    "橡皮": ("cuboid", "flat", ""),
    "魔方": ("cube", "cube", "grid"),
    "骰子": ("cube", "cube", "dice"),
    "礼物盒": ("cube", "cube", "ribbon"),
    "易拉罐": ("cyl", "can", "band"),
    "茶叶罐": ("cyl", "can", "label"),
    "薯片筒": ("cyl", "tube", "band"),
    "电池": ("cyl", "small", "cap"),
    "圆木": ("cyl", "lie", "wood"),
    "蜡烛": ("cyl", "tube", "flame"),
    "皮球": ("ball", "big", "stripe"),
    "篮球": ("ball", "big", "lines"),
    "乒乓球": ("ball", "small", ""),
    "玻璃球": ("ball", "small", "shine"),
}
SOLIDS_VARIANTS = {
    "cuboid": {"long", "box", "flat", "brick", "tall"},
    "cube": {"cube"},
    "cyl": {"can", "tube", "small", "lie", "short"},
    "ball": {"big", "mid", "small"},
}
# What a 圈一圈 rule takes: the set of solids it accepts.
SOLIDS_RULES = {
    "roll": {"cyl", "ball"},
    "noroll": {"cuboid", "cube"},
    "anyroll": {"ball"},
    "flat6": {"cuboid", "cube"},
}
# 说特征 facts: id -> (prompt, answer, distractors)
SOLIDS_FACTS = {
    "f-cuboid": ("长长方方的，有 6 个平平的面，面有大有小。它是什么图形？", "长方体", ["正方体", "圆柱", "球"]),
    "f-cube": ("四四方方的，有 6 个平平的面，面的大小都一样。它是什么图形？", "正方体", ["长方体", "圆柱", "球"]),
    "f-cyl": ("直直的，上下一样粗，上下两个面是一样大的圆。它是什么图形？", "圆柱", ["长方体", "正方体", "球"]),
    "f-ball": ("圆圆的，很光滑，放在桌上能向任意方向滚。它是什么图形？", "球", ["圆柱", "正方体", "长方体"]),
    "n-cuboid": ("长方体有几个平平的面？", "6", ["4", "5", "8"]),
    "n-cube": ("正方体有几个平平的面？", "6", ["4", "5", "8"]),
    "n-cyl": ("圆柱上下有几个圆圆的面？", "2", ["1", "3", "6"]),
    "face-cube": ("正方体的 6 个面，大小怎么样？", "都一样大", ["有大有小", "上面最大", "下面最大"]),
    "face-cuboid": ("长方体的面，大小怎么样？", "有大有小", ["都一样大", "都是圆的", "没有平平的面"]),
    "face-cyl": ("圆柱上下两个圆面，大小怎么样？", "一样大", ["上面大", "下面大", "不是圆的"]),
    "thick-cyl": ("圆柱的上面和下面，粗细怎么样？", "一样粗", ["上面粗", "下面粗", "中间粗"]),
    "skin-ball": ("球的表面是什么样的？", "弯弯的、光滑的", ["平平的", "有 6 个面", "有尖尖的角"]),
    "flat-ball": ("下面哪个图形一个平平的面也没有？", "球", ["长方体", "正方体", "圆柱"]),
    "same-face": ("哪个图形 6 个面都一样大？", "正方体", ["长方体", "圆柱", "球"]),
    "two-circle": ("哪个图形有两个一样大的圆面？", "圆柱", ["球", "正方体", "长方体"]),
    "long-face": ("哪个图形有 6 个平平的面，但面有大有小？", "长方体", ["正方体", "圆柱", "球"]),
    "cube-vs-cuboid": ("长方体和正方体，都有几个平平的面？", "6", ["4", "2", "8"]),
    "tf-cube": ("魔方的 6 个面一样大，它是正方体。说得对吗？", "对", ["错"]),
    "tf-ball": ("球有平平的面。说得对吗？", "错", ["对"]),
    "tf-cyl": ("圆柱上面粗、下面细。说得对吗？", "错", ["对"]),
    "tf-cuboid": ("长方体的面有大有小。说得对吗？", "对", ["错"]),
    # 滚一滚 and 拼一拼
    "r-any": ("哪个图形能向任意方向滚动？", "球", ["圆柱", "正方体", "长方体"]),
    "r-cylway": ("圆柱怎样放，推一下就能滚起来？", "平放（躺着）", ["立着放", "怎么放都不能滚"]),
    "r-stand": ("易拉罐立在桌上，轻轻推一下，它会滚起来吗？", "不会滚起来", ["会向任意方向滚", "会一直滚个不停"]),
    "r-lie": ("把易拉罐躺着放在桌上，轻轻推一下，会怎样？", "滚起来", ["一动不动", "立起来"]),
    "r-slope": ("把皮球放在斜坡上，会怎样？", "滚下去", ["停着不动", "立起来"]),
    "r-stack": ("哪个图形最不容易一个一个堆高？", "球", ["正方体", "长方体", "立着的圆柱"]),
    "r-stack2": ("要搭得又高又稳，最好用哪种积木？", "正方体", ["球", "躺着的圆柱", "乒乓球"]),
    "r-two-cubes": ("把两个一样大的正方体拼在一起，拼成的是什么图形？", "长方体", ["正方体", "圆柱", "球"]),
    "r-cyls": ("用几个一样的小圆柱一个一个摞起来，能拼成什么？", "更高的圆柱", ["球", "正方体", "长方体"]),
    "r-hide": ("用积木搭好一个东西，只从前面看，能看到它的全部吗？", "不能，要换几个方向看", ["能，看一眼就全看到了"]),
    "r-hide2": ("从前面看一个正方体，最多能看到它的几个面？", "3", ["6", "1", "4"]),
}


def solids_item_errors(it):
    errors = []
    k = it.get("k")
    if k not in SOLIDS_NAME:
        return [f"物体的图形不对：{it}"]
    if it.get("v") not in SOLIDS_VARIANTS[k]:
        errors.append(f"{it.get('name')} 的画法 {it.get('v')} 不是 {SOLIDS_NAME[k]}")
    name = it.get("name", "")
    if name in SOLIDS_OBJECTS and SOLIDS_OBJECTS[name][0] != k:
        errors.append(f"{name} 应是 {SOLIDS_NAME[SOLIDS_OBJECTS[name][0]]}")
    if not name:
        errors.append("物体缺少名字")
    return errors


def solids_takes(target, k):
    if target["kind"] == "shape":
        return k == target["shape"]
    return k in SOLIDS_RULES[target["kind"]]


def solids_mark_answer(q):
    return [i for i, it in enumerate(q["items"]) if solids_takes(q["target"], it["k"])]


def solids_text(q, answer):
    return "要圈：" + "、".join(q["items"][i]["name"] for i in answer)


def solids_tower_items(fig):
    return [it for col in fig.get("cols", []) for it in col]


def check_solids(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fig = q.get("fig", {})
    items = q.get("items", []) + fig.get("items", []) + solids_tower_items(fig) + ([fig["item"]] if "item" in fig else [])
    for it in items:
        errors += solids_item_errors(it)
    answer = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    if q.get("mode") == "solid":
        want = solids_mark_answer(q)
        if want != q.get("answer"):
            errors.append(f"answer 应是 {want}")
        if not want or len(want) == len(q["items"]):
            errors.append("要圈的不能是零个或全部")
        if not 6 <= len(q["items"]) <= 9:
            errors.append("物体应有 6—9 个")
        if len({it["name"] for it in q["items"]}) != len(q["items"]):
            errors.append("物体名字重复")
        if q.get("answerText") != solids_text(q, want):
            errors.append("answerText 应写出要圈的物体")
    elif kind == "name":
        if answer != SOLIDS_NAME[fig["item"]["k"]]:
            errors.append(f"答案应是 {SOLIDS_NAME[fig['item']['k']]}")
        if sorted(q["options"]) != sorted(SOLIDS_NAME.values()):
            errors.append("选项应是四种图形")
    elif kind == "which":
        hits = [i for i, it in enumerate(fig["items"]) if it["k"] == SOLIDS_KIND[calc["shape"]]]
        if len(hits) != 1 or answer != "ABCD"[hits[0]]:
            errors.append(f"只能有一个 {calc['shape']}，答案应是它的字母")
        if q["options"] != list("ABCD"[: len(fig["items"])]):
            errors.append("选项应是图下的字母")
    elif kind == "object":
        k = SOLIDS_OBJECTS[calc["name"]][0]
        if answer != SOLIDS_NAME[k]:
            errors.append(f"{calc['name']} 应是 {SOLIDS_NAME[k]}")
        if fig.get("item", {}).get("name") != calc["name"]:
            errors.append("配图不是题里的物体")
    elif kind == "fact":
        prompt, right, wrong = SOLIDS_FACTS[calc["fact"]]
        if answer != right or q["prompt"] != prompt:
            errors.append(f"特征题 {calc['fact']} 的题干或答案不对")
        if any(o != right and o not in wrong for o in q["options"]):
            errors.append("选项不在这道特征题的选项表里")
    elif kind in ("count", "towercount"):
        pool = fig["items"] if kind == "count" else solids_tower_items(fig)
        n = len(pool) if calc.get("shape") == "all" else sum(1 for it in pool if it["k"] == SOLIDS_KIND[calc["shape"]])
        if str(n) != str(answer):
            errors.append(f"数出来应是 {n}")
        if not 1 <= n <= 10:
            errors.append("个数应在 1—10")
    elif kind == "pickobj":
        # 哪个能滚／不能滚: exactly one option obeys the rule
        hits = [o for o in q["options"] if SOLIDS_OBJECTS[o][0] in SOLIDS_RULES[calc["rule"]]]
        if hits != [answer]:
            errors.append(f"符合 {calc['rule']} 的选项应只有答案：{hits}")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


PERCENT_ZHE = {"九": 90, "八": 80, "七": 70, "六": 60, "五": 50, "八五": 85, "七五": 75, "九五": 95, "六五": 65}


PERCENT_CONCEPT = {
    "下面哪个分数不能写成百分数？": "一根绳子长 47/100 米",
    "关于百分数，下面说法正确的是哪一个？": "百分数可以大于 100%",
    "写百分数“百分之四十点五”，正确的是：": "40.5%",
    "下面哪一个百分率有可能超过 100%？": "今年产量比去年的增长率",
    "“六（2）班的出勤率是 96%”，表示什么？": "出勤人数占全班人数的 96%",
    "求发芽率时，单位“1”（总量）是哪个量？": "试验的种子总粒数",
    "求利息，正确的公式是哪一个？": "利息＝本金×利率×存期",
    "存款到期，一共能取出的钱可以怎样算？": "本金×（1＋利率×存期）",
    "1000 元存 2 年，按年利率 2% 计算。小明列式 1000×2%，他算出的是什么？": "1 年的利息",
}


def percent_fmt(x):
    from decimal import Decimal

    return format(Decimal(x).normalize(), "f")


def percent_num(s):
    """'0.6' | '62%' | '3/5' → Decimal."""
    from decimal import Decimal
    from fractions import Fraction

    s = str(s)
    if s.endswith("%"):
        return Decimal(s[:-1]) / 100
    if "/" in s:
        f = Fraction(s)
        return Decimal(f.numerator) / Decimal(f.denominator)
    return Decimal(s)


def percent_frac_text(f):
    return str(f.numerator) if f.denominator == 1 else f"{f.numerator}/{f.denominator}"


def check_percent(q):
    """百分数小店: every answer is recomputed from q.calc with Decimal / Fraction."""
    from decimal import Decimal
    from fractions import Fraction

    errors = []
    c = q.get("calc") or {}
    kind = c.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    fmt = percent_fmt

    def want_field(v):
        if fields != [fmt(v)]:
            errors.append(f"答案应为 {fmt(v)}，现在是 {fields}")
        if "." in fmt(v) and not q.get("decimal"):
            errors.append("小数答案要有小数点键")

    if q.get("mode") == "hundred":
        t = q.get("target")
        if not (isinstance(t, int) and 1 <= t <= 99) or q.get("answer") != str(t) or q.get("kind") not in ("shade", "read"):
            errors.append("百格图题的 target/answer/kind 不对")
        if q.get("kind") == "read" and not q.get("ask"):
            errors.append("看百格图的题要填百分数")
        if kind == "shade" and (f"{t}%" not in q["prompt"] or q.get("ask")):
            errors.append("题干里的百分数和要涂的格数不一致")
        if kind == "shadefrom":
            if percent_num(c["value"]) * 100 != t or c["value"] not in q["prompt"] or not q.get("ask"):
                errors.append(f"{c['value']} 应涂 {percent_num(c['value']) * 100} 格")
        if not q.get("answerText", "").startswith((f"涂 {t} 格", f"{t}%")):
            errors.append("answerText 和格数不一致")
    elif kind == "d2p":
        want_field(Decimal(c["x"]) * 100)
        if f"{c['x']} ＝" not in q["prompt"]:
            errors.append("题干里没有这个小数")
    elif kind == "p2d":
        want_field(Decimal(c["p"]) / 100)
    elif kind == "f2p":
        f = Fraction(c["f"])
        v = Decimal(f.numerator) / Decimal(f.denominator) * 100
        if v != v.quantize(Decimal("0.1")):
            errors.append("分数化成的百分数应是有限的")
        want_field(v)
    elif kind == "p2f":
        f = Fraction(int(c["p"]), 100)
        if q.get("mode") != "fracfill" or [x.get("frac") for x in q["fields"]] != [True] or fields != [percent_frac_text(f)]:
            errors.append(f"应为最简分数 {percent_frac_text(f)}")
        if q.get("answerText") != percent_frac_text(f) or f.denominator == 1:
            errors.append("answerText 应为最简分数")
    elif kind == "readp":
        cn = "零一二三四五六七八九"
        p = c["p"]
        a, _, b = p.partition(".")
        n = int(a)

        def ri(n):
            if n < 10:
                return cn[n]
            if n < 20:
                return "十" + (cn[n % 10] if n % 10 else "")
            if n < 100:
                return cn[n // 10] + "十" + (cn[n % 10] if n % 10 else "")
            h, r = divmod(n, 100)
            return cn[h] + "百" + ("" if r == 0 else "零" + cn[r] if r < 10 else ri(r) if r >= 20 else "一" + ri(r))

        want = "百分之" + ri(n) + ("点" + "".join(cn[int(d)] for d in b) if b else "")
        if q.get("answer") != want:
            errors.append(f"读法应为 {want}")
    elif kind == "extreme":
        vals = {o: percent_num(o) for o in q["options"]}
        if len(set(vals.values())) != len(vals):
            errors.append("比大小的选项里有相等的数")
        pick = max if c["ask"] == "最大" else min
        if q.get("answer") != pick(vals, key=vals.get):
            errors.append(f"{c['ask']}的应是 {pick(vals, key=vals.get)}")
    elif kind == "rate":
        v = Decimal(c["part"]) / Decimal(c["total"]) * 100
        if v != v.quantize(Decimal("0.1")):
            errors.append("百分率除不尽")
        want_field(v)
        if str(c["total"]) not in q["prompt"]:
            errors.append("题干里没有总量")
    elif kind == "table":
        scores, line = q["table"]["scores"], q["table"]["line"]
        if line != c["line"] or f"{line} 分" not in q["prompt"]:
            errors.append("达标线和题干不一致")
        ok = sum(s >= line for s in scores)
        want_field(Decimal(ok) / len(scores) * 100)
        if not (0 < ok < len(scores)):
            errors.append("达标人数不能是 0 或全部")
    elif kind == "now":
        want_field(Decimal(c["orig"]) * PERCENT_ZHE[c["zhe"]] / 100)
        if q.get("tag") and (q["tag"]["orig"] != c["orig"] or q["tag"]["zhe"] != c["zhe"]):
            errors.append("价签和题干不一致")
    elif kind == "orig":
        want_field(Decimal(c["now"]) / PERCENT_ZHE[c["zhe"]] * 100)
    elif kind == "cheap":
        want_field(Decimal(c["orig"]) * (100 - PERCENT_ZHE[c["zhe"]]) / 100)
    elif kind == "zhe":
        r = Decimal(c["now"]) / Decimal(c["orig"]) * 100
        names = [k for k, v in PERCENT_ZHE.items() if v == r]
        if not names or q.get("answer") != names[0] + "折":
            errors.append(f"应为 {r}% 对应的折扣")
    elif kind == "compare":
        pa = Decimal(c["orig"]) * PERCENT_ZHE[c["zhe"]] / 100
        pb = Decimal(c["orig"]) - c["off"]
        want = "甲店" if pa < pb else "乙店" if pb < pa else "一样便宜"
        if q.get("answer") != want:
            errors.append(f"应为 {want}")
    elif kind in ("interest", "total"):
        i = Decimal(c["p"]) * Decimal(c["r"]) / 100 * c["y"]
        want_field(i if kind == "interest" else Decimal(c["p"]) + i)
        if f"年利率 {c['r']}%" not in q["prompt"]:
            errors.append("题干要写“按年利率 x% 计算”")
    elif kind == "role":
        if q.get("answer") != c["role"]:
            errors.append("名称不对")
    elif kind == "concept":
        if q.get("mode") is not None:
            errors.append("概念题应是选择题")
        elif PERCENT_CONCEPT.get(q["prompt"]) != q.get("answer"):
            errors.append(f"概念题答案应为 {PERCENT_CONCEPT.get(q['prompt'])}")
    else:
        errors.append(f"未知的 calc.kind：{kind}")
    if q.get("mode") in ("fill", "fracfill") and not fields:
        errors.append("缺少填空")
    return errors


# 圆的测量: recompute every answer from q["calc"] with π = 3.14 (Decimal); key questions from CIRCLE_KEYS.
from decimal import Decimal as _CircleD
from fractions import Fraction as _CircleF

CIRCLE_PI = _CircleD("3.14")
CIRCLE_KEYS = {
    "parts_true1": "同一个圆里，所有的半径都相等", "axes": "无数条", "decide": "半径", "compass": "圆心",
    "derive": "πr 和 r", "scale": "4 倍",
    "sdef": "一条弧和经过这条弧两端的两条半径", "sbig": "圆心角的大小", "svertex": "圆心角",
    "tparts": "两条直道和两个半圆形跑道", "tstart": "外道的半圆部分更长", "twidth": "每条跑道的宽度都相等",
}


def circle_num(x):
    return _CircleD(str(x))


def circle_fill_value(q):
    c, P = q["calc"], CIRCLE_PI
    k = c["kind"]
    g = lambda name: circle_num(c[name])
    if k == "d":
        return 2 * g("r")
    if k == "r":
        return g("d") / 2
    if k == "C_d":
        return P * g("d")
    if k == "C_r":
        return 2 * P * g("r")
    if k == "d_C":
        return g("C") / P
    if k == "r_C":
        return g("C") / P / 2
    if k == "semiC":
        return P * g("d") / 2 + g("d")
    if k == "wheel":
        return P * g("d") * c["n"]
    if k == "S_r":
        return P * g("r") ** 2
    if k == "S_d":
        return P * (g("d") / 2) ** 2
    if k == "S_C":
        return P * (g("C") / P / 2) ** 2
    if k == "semiS":
        return P * g("r") ** 2 / 2
    if k == "ring":
        return P * (g("R") ** 2 - g("r") ** 2)
    if k == "sectorS":
        return P * g("r") ** 2 * c["angle"] / 360
    if k == "lap":
        return 2 * circle_num(c["L"]) + P * c["d"]
    if k == "field":
        return circle_num(c["L"]) * c["d"] + P * (circle_num(c["d"]) / 2) ** 2
    if k == "gap":
        return 2 * P * g("w")
    return None


def check_circle(q):
    errors = []
    c = q.get("calc", {})
    k = c.get("kind")
    mode = q.get("mode")
    if mode == "scribe":
        r = circle_num(q["r"])
        if not (_CircleD("0.5") <= r <= 6 and (r * 2) == int(r * 2)):
            errors.append("半径要在 0.5—6 厘米之间，是 0.5 的倍数（圆规一格 0.5 厘米）")
        want = {"r": r, "d": 2 * r, "C": 2 * CIRCLE_PI * r, "S": CIRCLE_PI * r * r}.get(q.get("given"))
        if want is None or circle_num(q["value"]) != want:
            errors.append(f"已知条件 {q.get('given')}＝{q.get('value')} 与半径 {r} 不符（应为 {want}）")
        elif format(want.normalize(), "f") not in q["prompt"]:
            errors.append("题干里没有写出已知的数")
        if q.get("points"):
            names = [p["name"] for p in q["points"]]
            if q.get("centre") not in names or f"以点 {q['centre']} 为圆心" not in q["prompt"]:
                errors.append("圆心要是方格纸上的一个点，并写进题干")
            for p in q["points"]:  # grid paper 24 × 13 cm; every point can hold a circle up to r = 6
                if not (6 <= p["x"] <= 18 and 6 <= p["y"] <= 7):
                    errors.append(f"点 {p['name']} 太靠边，半径 6 厘米的圆会超出方格纸")
        if f"张开 {format(r.normalize(), 'f')} 厘米" not in q["answerText"] or (q.get("points") and q["centre"] not in q["answerText"]):
            errors.append("answerText 应写出两脚张开的距离（和圆心）")
        return errors
    if mode == "fracfill":
        fr = _CircleF(c["angle"], 360)
        want = f"{fr.numerator}/{fr.denominator}"
        f = q["fields"][0]
        if not f.get("frac") or f["answer"] != want or q.get("answerText") != want:
            errors.append(f"扇形占圆面积的 {want}")
        if fr.denominator == 1:
            errors.append("分数填空的答案不能是整数")
        return errors
    if mode == "fill":
        v = circle_fill_value(q)
        if v is None:
            return ["未知的计算类型"]
        if -v.normalize().as_tuple().exponent > 2:
            errors.append(f"得数 {v} 超过两位小数")
        got = circle_num(q["fields"][0]["answer"])
        if got != v:
            errors.append(f"答案应为 {v.normalize()}，题库里是 {got}")
        if not q.get("decimal"):
            errors.append("圆的计算题都开小数点键（整数答案也开，免得键盘泄露答案）")
        if format(v.normalize(), "f") not in q["explanation"]:
            errors.append("解析里没有得数")
        return errors
    if k == "seg":
        segs = {s["kind"]: s["name"] for s in q["fig"]["segs"]}
        if sorted(segs) != ["chord", "diameter", "inner", "radius"]:
            errors.append("图里要有直径、半径、不过圆心的弦和端点在圆内的线段各一条")
        if q["answer"] != "线段 " + segs.get(c["want"], "?"):
            errors.append(f"答案应为线段 {segs.get(c['want'])}")
        return errors
    if k == "key":
        if CIRCLE_KEYS.get(c["key"]) != q["answer"]:
            errors.append(f"答案应为 {CIRCLE_KEYS.get(c['key'])}")
        return errors
    return [f"未知的题型 {k}"]


from fractions import Fraction as fracmul_F

FRACMUL_TOKEN = re.compile(r"\s*(?:(\d+)又(\d+)/(\d+)|(\d+)/(\d+)|(\d+\.\d+)|(\d+)|([+−×÷()]))")


def fracmul_num(text):
    """'3/4' | '2又1/3' | '0.6' | '5' → Fraction (None if not a number)."""
    m = re.fullmatch(r"(?:(\d+)又)?(\d+)/(\d+)", str(text).strip())
    if m:
        return fracmul_F(int(m.group(1) or 0)) + fracmul_F(int(m.group(2)), int(m.group(3)))
    if re.fullmatch(r"\d+(\.\d+)?", str(text).strip()):
        return fracmul_F(str(text).strip())
    return None


def fracmul_eval(expr):
    """Evaluate the bank's expression syntax (fractions a/b and 2又1/3, decimals, + − × ÷, parentheses)."""
    toks, pos = [], 0
    expr = expr.strip()
    while pos < len(expr):
        m = FRACMUL_TOKEN.match(expr, pos)
        if not m or m.end() == pos:
            raise ValueError(f"看不懂的算式：{expr}")
        g = m.groups()
        if g[0]:
            toks.append(fracmul_F(int(g[0])) + fracmul_F(int(g[1]), int(g[2])))
        elif g[3]:
            toks.append(fracmul_F(int(g[3]), int(g[4])))
        elif g[5]:
            toks.append(fracmul_F(g[5]))
        elif g[6]:
            toks.append(fracmul_F(int(g[6])))
        else:
            toks.append(g[7])
        pos = m.end()
    i = 0

    def expr_():
        nonlocal i
        v = term()
        while i < len(toks) and toks[i] in ("+", "−"):
            op = toks[i]
            i += 1
            w = term()
            v = v + w if op == "+" else v - w
        return v

    def term():
        nonlocal i
        v = atom()
        while i < len(toks) and toks[i] in ("×", "÷"):
            op = toks[i]
            i += 1
            w = atom()
            v = v * w if op == "×" else v / w
        return v

    def atom():
        nonlocal i
        t = toks[i]
        i += 1
        if t == "(":
            v = expr_()
            if toks[i] != ")":
                raise ValueError("括号不配对")
            i += 1
            return v
        if isinstance(t, str):
            raise ValueError(f"算式格式不对：{expr}")
        return t

    v = expr_()
    if i != len(toks):
        raise ValueError(f"算式没有算完：{expr}")
    return v


def fracmul_text(x):
    x = fracmul_F(x)
    return str(x.numerator) if x.denominator == 1 else f"{x.numerator}/{x.denominator}"


def fracmul_field_ok(f, value):
    """A fracfill field must hold exactly fracmul_text(value): frac fields lowest-terms fractions, plain fields integers."""
    want = fracmul_text(value)
    if f.get("answer") != want:
        return f"答案应为 {want}"
    if bool(f.get("frac")) != ("/" in want):
        return "分数答案要用分数框，整数答案用普通框"
    return ""


def check_fracmul(q):
    """分数乘法涂一涂: every answer is recomputed with Fraction from the structured fields."""
    errors = []
    mode, calc = q.get("mode"), q.get("calc", {})
    if mode == "shade":
        a, b = q["a"], q["b"]
        if not (1 <= a < b <= 8):
            errors.append("a/b 应是分母不超过 8 的真分数")
        if q["kind"] == "of":
            c, d = q["c"], q["d"]
            if not (1 <= c < d <= 8):
                errors.append("c/d 应是分母不超过 8 的真分数")
            want = fracmul_text(fracmul_F(a * c, b * d))
            if q["answer"] != want or q["answerText"] != f"{a}/{b} × {c}/{d} ＝ {want}":
                errors.append(f"积应为 {want}")
            if f"{a}/{b}" not in q["prompt"] or f"{c}/{d}" not in q["prompt"]:
                errors.append("题干里没有两个分数")
        elif q["kind"] == "times":
            n = q["n"]
            want = fracmul_text(fracmul_F(a * n, b))
            if q["answer"] != want or q["answerText"] != f"{a}/{b} × {n} ＝ {want}":
                errors.append(f"积应为 {want}")
            if f"{n} 个 {a}/{b}" not in q["prompt"]:
                errors.append("题干和图不一致")
        else:
            errors.append("未知的涂一涂类型")
        return errors
    if mode == "fracfill":
        for f in q["fields"]:
            if f.get("frac"):
                v = fracmul_num(f["answer"])
                if v is None or v.denominator == 1 or fracmul_text(v) != f["answer"]:
                    errors.append(f"分数答案不是最简分数：{f['answer']}")
            elif not re.fullmatch(r"\d+", str(f.get("answer"))):
                errors.append(f"整数框的答案不是整数：{f.get('answer')}")
    kind = calc.get("kind")
    if kind == "expr":
        expr = calc["expr"]
        if expr not in q["prompt"]:
            errors.append("题干里没有算式")
        val = fracmul_eval(expr)
        e = fracmul_field_ok(q["fields"][0], val)
        if e:
            errors.append(e)
        if q.get("answerText") != f"{expr} ＝ {fracmul_text(val)}":
            errors.append("answerText 和得数不一致")
    elif kind == "of":
        n, f = calc["n"], calc["f"]
        val = fracmul_F(n) * fracmul_num(f)
        if str(n) not in q["prompt"] or f not in q["prompt"]:
            errors.append("题干里没有这两个数")
        e = fracmul_field_ok(q["fields"][0], val)
        if e:
            errors.append(e)
    elif kind == "mean-times":
        want = f"{calc['n']} 个 {calc['a']}/{calc['b']} 相加的和是多少"
        if q["answer"] != want or f"{calc['a']}/{calc['b']} × {calc['n']}" not in q["prompt"]:
            errors.append(f"应为 {want}")
    elif kind == "mean-of":
        want = f"求 {calc['n']} 的 {calc['a']}/{calc['b']} 是多少"
        if q["answer"] != want or f"{calc['n']} × {calc['a']}/{calc['b']}" not in q["prompt"]:
            errors.append(f"应为 {want}")
    elif kind == "size":
        base, m = fracmul_num(calc["base"]), fracmul_num(calc["m"])
        prod = base * m
        want = "＞" if prod > base else "＜" if prod < base else "＝"
        if q["answer"] != want or f"{calc['base']} × {calc['m']} ○ {calc['base']}" not in q["prompt"]:
            errors.append(f"应为 {want}")
    elif kind == "law":
        left, right = calc["eq"].split("＝")
        if fracmul_eval(left) != fracmul_eval(right):
            errors.append("等式两边不相等")
        has_paren = "(" in calc["eq"]
        plus = "+" in calc["eq"]
        want = "乘法分配律" if plus else "乘法结合律" if has_paren else "乘法交换律"
        if q["answer"] != want or calc["law"] != want:
            errors.append(f"应为 {want}")
    else:
        errors.append(f"未知的题型：{kind}")
    return errors


NEGATIVE_CN = "零一二三四五六七八九"


def negative_show(n):
    """Display form: −3 (U+2212), 0, 5; decimals keep their digits."""
    if isinstance(n, float) and n.is_integer():
        n = int(n)
    return ("−" + str(abs(n))) if n < 0 else str(n)


def negative_cn(n):
    """读法 of an integer −99…99: −5 → 负五, 12 → 十二, 20 → 二十, 35 → 三十五."""
    a = abs(n)
    if a < 10:
        s = NEGATIVE_CN[a]
    else:
        t, o = divmod(a, 10)
        s = ("" if t == 1 else NEGATIVE_CN[t]) + "十" + (NEGATIVE_CN[o] if o else "")
    return ("负" if n < 0 else "") + s


# Concept statements: key → (the true statement, false statements). A "fact" question's answer must be the true one
# and every other option one of the false ones.
NEGATIVE_FACTS = {
    "zero": ("0 既不是正数，也不是负数", ["0 是正数", "0 是负数", "0 既是正数，也是负数"]),
    "plus": ("正数前面的“+”号可以省略不写", ["负数前面的“−”号可以省略不写", "正数前面一定要写“+”号", "带“−”号的数都比 0 大"]),
    "opposite": ("正数和负数可以表示相反意义的量", ["正数和负数表示的意义相同", "负数只能用来表示温度", "正数和负数不能表示钱数"]),
    "line": ("在数轴上，0 左边的数是负数，0 右边的数是正数", ["在数轴上，0 左边的数是正数", "在数轴上，负数都在 0 的右边", "在数轴上，越往左数越大"]),
    "farther": ("两个负数比较，离 0 越远的数越小", ["两个负数比较，离 0 越远的数越大", "负数都比 0 大", "−5 比 −3 大"]),
    "allneg": ("所有的负数都比 0 小", ["有的负数比 0 大", "所有的负数都比正数大", "负数一定比正数大"]),
    "biggestneg": ("最大的负整数是 −1", ["最大的负整数是 0", "最小的负整数是 −1", "最大的负整数是 −9"]),
    "smallestpos": ("最小的正整数是 1", ["最小的正整数是 0", "最小的正整数是 −1", "没有最小的正整数"]),
}

NEGATIVE_RANGE = {"line": (-10, 10), "thermo": (-20, 20)}


def check_negative(q):
    """负数温度计: every answer is recomputed from q.calc."""
    errors, calc = [], q.get("calc") or {}
    kind, mode = calc.get("kind"), q.get("mode")
    if not kind:
        return ["缺少 calc.kind"]
    if mode == "numline":
        lo, hi = q.get("min"), q.get("max")
        if q.get("kind") == "line":
            if not (NEGATIVE_RANGE["line"][0] <= lo < 0 < hi <= NEGATIVE_RANGE["line"][1]):
                errors.append(f"数轴范围不对：{lo}…{hi}")
            want = {
                "point": lambda: [calc["v"]],
                "shift": lambda: [calc["from"] + calc["d"]],
                "maxneg": lambda: [-1],
                "minpos": lambda: [1],
                "between": lambda: list(range(calc["a"] + 1, calc["b"])),
                "dist": lambda: [-calc["d"], calc["d"]],
                "negs": lambda: list(range(lo, 0)),
            }.get(kind)
            if not want:
                return errors + [f"未知的数轴题 {kind}"]
            ans = want()
            if sorted(q.get("answer") or []) != ans:
                errors.append(f"答案应为 {ans}，现为 {q.get('answer')}")
            if not ans or not all(lo <= v <= hi for v in ans):
                errors.append("答案的点不在数轴上")
            if bool(q.get("multi")) != (kind in ("between", "dist", "negs")):
                errors.append("能点几个点（multi）和题型不符")
            if kind == "shift" and (not q.get("dir") or q.get("from") != calc["from"]):
                errors.append("平移题要有 dir 和 from")
            if kind == "point" and negative_show(calc["v"]) not in q["prompt"]:
                errors.append("题干里没有要点的数")
            text = "点出 " + "、".join(negative_show(v) for v in ans)
        elif q.get("kind") == "thermo":
            if (lo, hi) != NEGATIVE_RANGE["thermo"]:
                errors.append("温度计应为 −20℃…20℃")
            if kind == "point":
                ans, start = calc["v"], 0
            elif kind == "change":
                ans, start = calc["start"] + calc["d"], calc["start"]
            else:
                return errors + [f"未知的温度计题 {kind}"]
            if q.get("answer") != ans or q.get("start") != start or ans == start:
                errors.append(f"温度计答案应为 {ans}、起点 {start}（且不能相同），现为 {q.get('answer')}、{q.get('start')}")
            if not lo <= ans <= hi:
                errors.append("答案超出温度计")
            text = f"调到 {negative_show(ans)}℃"
        else:
            return ["numline 的 kind 应为 line 或 thermo"]
        if q.get("answerText") != text:
            errors.append(f"answerText 应为 {text}")
        return errors
    if mode == "signfill":
        if kind == "opp":
            ans = calc["sign"] * calc["amount"]
            if str(calc["amount"]) not in q["prompt"] or str(calc["base"]) not in q["prompt"]:
                errors.append("题干里没有题目给的数")
        elif kind == "change":
            ans = calc["start"] + calc["d"]
        elif kind == "balance":
            ans = sum(calc["items"])
        else:
            return [f"未知的 signfill 题 {kind}"]
        f = (q.get("fields") or [{}])[0]
        if str(f.get("answer")) != str(ans):
            errors.append(f"答案应为 {ans}，现为 {f.get('answer')}")
        if q.get("answerText") != negative_show(ans) + f.get("unit", ""):
            errors.append("answerText 和答案不一致")
        return errors
    if mode == "fill":
        if kind == "diff":
            ans = calc["hi"] - calc["lo"]
        elif kind == "count":
            ans = sum(1 for v in calc["nums"] if (v < 0 if calc["want"] == "neg" else v > 0))
        elif kind == "alt":
            ans = calc["a"] - calc["b"]
        else:
            return [f"未知的填空题 {kind}"]
        if ans <= 0 or [f["answer"] for f in q["fields"]] != [str(ans)]:
            errors.append(f"填空答案应为 {ans}")
        return errors
    if mode is None:
        a, opts = q.get("answer"), q.get("options") or []
        if kind == "fact":
            true, false = NEGATIVE_FACTS[calc["key"]]
            if a != true or any(o != true and o not in false for o in opts):
                errors.append("概念题的答案或选项不对")
            return errors
        if kind == "cmp":
            want = ">" if calc["a"] > calc["b"] else "<" if calc["a"] < calc["b"] else "="
            if set(opts) != {">", "<", "="}:
                errors.append("比大小的选项应为 > < =")
            if f"{negative_show(calc['a'])} ○ {negative_show(calc['b'])}" not in q["prompt"]:
                errors.append("题干里的两个数和 calc 不一致")
        elif kind == "order":
            nums = calc["nums"]
            asc = sorted(nums)
            want = " < ".join(map(negative_show, asc)) if calc["dir"] == "asc" else " > ".join(map(negative_show, asc[::-1]))
            if len(set(nums)) != len(nums):
                errors.append("排序的数有重复")
            for o in opts:
                parts = [x.strip() for x in o.replace(">", "<").split("<")]
                if sorted(parts) != sorted(map(negative_show, nums)):
                    errors.append(f"排序选项 {o} 用的数不对")
        elif kind == "read":
            want = negative_cn(calc["v"]) + calc.get("unitRead", "")
        elif kind == "write":
            want = negative_show(calc["v"]) + calc.get("unit", "")
        elif kind == "coldest":
            rows = q["table"]["rows"]
            temps = {r[0]: calc["temps"][i] for i, r in enumerate(rows)}
            pick = min if calc["want"] == "min" else max
            want = pick(temps, key=temps.get)
            if list(temps.values()).count(temps[want]) > 1:
                errors.append("最冷/最热的城市不唯一")
            if [r[1] for r in rows] != [negative_show(t) + "℃" for t in calc["temps"]]:
                errors.append("表格里的气温和 calc 不一致")
        elif kind == "side":
            want = "左" if calc["a"] < calc["b"] else "右"
        elif kind == "thermo":
            want = negative_show(calc["v"]) + "℃"
            if (q.get("thermo") or {}).get("value") != calc["v"]:
                errors.append("温度计图和答案不一致")
        elif kind == "quality":
            ok = [v for v in calc["vals"] if abs(v - calc["std"]) <= calc["tol"]]
            if len(ok) != 1:
                errors.append("合格的应该正好一个")
            want = f"{ok[0]} 克" if ok else None
        elif kind == "pick":
            pool = [v for v in calc["nums"] if (v < 0 if calc["want"] == "neg" else v > 0)]
            if len(pool) != 1:
                errors.append("选数题只能有一个符合")
            want = negative_show(pool[0]) if pool else None
        else:
            return [f"未知的选择题 {kind}"]
        if a != want:
            errors.append(f"答案应为 {want}，现为 {a}")
        return errors
    return [f"未知的 mode {mode}"]


# ---- 数对找座位 (seats, 六年级上册 第一单元 位置确定) ----
# Grids: 列 c = 1..cols left→right, 行 r = 1..rows bottom→top (front→back in a classroom). 数对 (c, r): 先列后行.
# Every question carries q.calc; the answer is recomputed from it.


def seats_pair(c, r):
    return f"({c},{r})"


def seats_dir(deg):
    """Bearing name of a ray deg clockwise from 北 (never on an axis): ('北偏东', 30)."""
    if deg < 90:
        return "北偏东", deg
    if deg < 180:
        return "南偏东", 180 - deg
    if deg < 270:
        return "南偏西", deg - 180
    return "北偏西", 360 - deg


def seats_dir_text(deg):
    name, a = seats_dir(deg)
    return f"{name}{a}°"


SEATS_FACTS = {
    "order": "先列后行",
    "col_same": "第一个数相同",
    "row_same": "第二个数相同",
    "swap": "不是同一个位置",
    "lr": "行数不变，列数变",
    "ud": "列数不变，行数变",
    "need": "2 个",
    "colword": "竖排叫列",
    "rowword": "横排叫行",
    "steps": "先定观测点，再定方向，最后定距离",
    "both": "方向和距离",
}


def seats_in(grid, c, r):
    return 1 <= c <= grid["cols"] and 1 <= r <= grid["rows"]


def seats_answer(q):
    """Recompute the cells of a mode "seat" question."""
    k, g = q["kind"], q["grid"]
    if k == "find":
        return [list(q["target"])]
    if k == "near":
        c, r = q["star"]
        return [[c, r + (1 if q["side"] == "后" else -1)]]
    if k == "move":
        c, r = q["mark"]
        return [[c + q["shift"]["dx"], r + q["shift"]["dy"]]]
    if k == "set":
        n = q["n"]
        if q["line"] == "col":
            return [[n, r] for r in range(1, g["rows"] + 1)]
        return [[c, n] for c in range(1, g["cols"] + 1)]
    raise ValueError(k)


def seats_move_text(dx, dy):
    if dx:
        return f"向{'右' if dx > 0 else '左'}平移 {abs(dx)} 格"
    return f"向{'上' if dy > 0 else '下'}平移 {abs(dy)} 格"


def check_seats(q):
    errs = []
    mode = q.get("mode")
    calc = q.get("calc") or {}
    if mode == "seat":
        g = q["grid"]
        if g.get("style") not in ("seat", "plane") or not (2 <= g["cols"] <= 7 and 2 <= g["rows"] <= 6):
            errs.append(f"网格不合适：{g}")
        want = seats_answer(q)
        if sorted(map(tuple, q["answer"])) != sorted(map(tuple, want)):
            errs.append(f"答案应为 {want}，题里是 {q['answer']}")
        for c, r in want:
            if not seats_in(g, c, r):
                errs.append(f"答案 {(c, r)} 不在网格里")
        k = q["kind"]
        if k == "find" and seats_pair(*q["target"]) not in q["prompt"]:
            errs.append("题干里没有目标数对")
        if k == "find" and q["target"][0] == q["target"][1]:
            errs.append("目标数对两个数相同，看不出先列后行")
        if k == "near":
            if seats_pair(*q["star"]) not in q["prompt"] or q["side"] + "面" not in q["prompt"]:
                errs.append("题干里没有★的数对或前后")
        if k == "move":
            dx, dy = q["shift"]["dx"], q["shift"]["dy"]
            if bool(dx) == bool(dy):
                errs.append("平移只沿一个方向")
            if seats_move_text(dx, dy) not in q["prompt"]:
                errs.append("题干里没有平移的说法")
            for c, r in q["shape"]:
                if not seats_in(g, c, r) or not seats_in(g, c + dx, r + dy):
                    errs.append("图形平移后出界")
                    break
            if list(q["mark"]) not in [list(p) for p in q["shape"]]:
                errs.append("A 点不在图形上")
            back = [q["mark"][0] - dx, q["mark"][1] - dy]
            if seats_in(g, *back) and back == want[0]:
                errs.append("反方向和正确答案重合")
        if k == "set":
            word = f"第 {q['n']} {'列' if q['line'] == 'col' else '行'}" if calc.get("say") == "line" else None
            if word and word not in q["prompt"]:
                errs.append("题干里没有第几列/行")
            limit = g["cols"] if q["line"] == "col" else g["rows"]
            if not 1 <= q["n"] <= limit:
                errs.append("第几列/行超出网格")
        if not q.get("answerText") or seats_pair(*want[0]) not in q["answerText"]:
            errs.append("answerText 里没有答案数对")
        return errs
    kind = calc.get("kind")
    if mode == "fill":
        nums = [f["answer"] for f in q["fields"]]
        if kind == "read":
            it = next((it for it in q.get("items", []) if it.get("label") == calc["label"]), None)
            if not it:
                errs.append("图中没有这个物体")
            elif nums != [str(it["c"]), str(it["r"])]:
                errs.append(f"{calc['label']} 在 {seats_pair(it['c'], it['r'])}，答案是 {nums}")
            if calc["label"] not in q["prompt"]:
                errs.append("题干里没有物体名")
        elif kind == "shift":
            c, r, dx, dy = calc["c"], calc["r"], calc["dx"], calc["dy"]
            if nums != [str(c + dx), str(r + dy)]:
                errs.append(f"平移后应为 {seats_pair(c + dx, r + dy)}")
            if c + dx < 1 or r + dy < 1:
                errs.append("平移后出界")
            if seats_pair(c, r) not in q["prompt"] or seats_move_text(dx, dy) not in q["prompt"]:
                errs.append("题干里缺数对或平移")
        elif kind == "dist":
            want = calc["cm"] * calc["per"]
            if nums != [str(want)]:
                errs.append(f"实际距离应为 {want}")
        elif kind == "mapcm":
            if calc["m"] % calc["per"] or nums != [str(calc["m"] // calc["per"])]:
                errs.append("图上距离算错")
        else:
            errs.append(f"未知 calc：{calc}")
        return errs
    if mode is None:
        a = q["answer"]
        if len(q["options"]) < 3:
            errs.append("选项少于 3 个")
        if kind == "find":
            it = next((it for it in q.get("items", []) if [it["c"], it["r"]] == [calc["c"], calc["r"]]), None)
            if not it or a != it["label"]:
                errs.append("数对处的物体不是答案")
            if seats_pair(calc["c"], calc["r"]) not in q["prompt"]:
                errs.append("题干里没有数对")
            labels = [it["label"] for it in q.get("items", [])]
            if any(o not in labels for o in q["options"]):
                errs.append("选项里有图中没有的物体")
        elif kind == "pairof":
            it = next((it for it in q.get("items", []) if it.get("label") == calc["label"]), None)
            if not it or a != seats_pair(it["c"], it["r"]):
                errs.append("物体的数对不是答案")
        elif kind == "howmove":
            (c0, r0), (c1, r1) = calc["from"], calc["to"]
            dx, dy = c1 - c0, r1 - r0
            if bool(dx) == bool(dy) or a != seats_move_text(dx, dy):
                errs.append(f"应为 {seats_move_text(dx, dy) if bool(dx) != bool(dy) else '只沿一个方向'}")
        elif kind == "shiftpick":
            c, r, dx, dy = calc["c"], calc["r"], calc["dx"], calc["dy"]
            if a != seats_pair(c + dx, r + dy):
                errs.append("平移后的数对不对")
        elif kind == "fact":
            if a != SEATS_FACTS[calc["key"]]:
                errs.append(f"答案应为 {SEATS_FACTS[calc['key']]}")
        elif kind == "rowof":
            if a != f"第 {calc['n']} 行" or q["options"].count(f"第 {calc['n']} 列") != 1:
                errs.append("应为第几行，且干扰项含同数的列")
        elif kind == "colof":
            if a != f"第 {calc['n']} 列":
                errs.append("应为第几列")
        elif kind == "line":
            if a != calc["want"] or calc["want"] != ("竖着的一列" if calc["fixed"] == "c" else "横着的一行"):
                errs.append("一列/一行判断错")
        elif kind == "sameline":
            pts = calc["pts"]
            same_c = len({p[0] for p in pts}) == 1
            same_r = len({p[1] for p in pts}) == 1
            want = "同一列" if same_c else "同一行" if same_r else "不在同一列也不在同一行"
            if a != want:
                errs.append(f"应为 {want}")
        elif kind == "dir":
            ray = next((r for r in q["map"]["rays"] if r["name"] == calc["name"]), None)
            if not ray:
                errs.append("图中没有这个地点")
            elif a != seats_dir_text(ray["deg"]):
                errs.append(f"方向应为 {seats_dir_text(ray['deg'])}")
        elif kind == "where":
            ray = next((r for r in q["map"]["rays"] if r["name"] == a), None)
            if not ray or seats_dir_text(ray["deg"]) not in q["prompt"] or ray["cm"] * calc["per"] != calc["m"]:
                errs.append("按方向和距离找到的地点不对")
            hits = [] if not ray else [r for r in q["map"]["rays"] if seats_dir_text(r["deg"]) == seats_dir_text(ray["deg"]) and r["cm"] * calc["per"] == calc["m"]]
            if ray and len(hits) != 1:
                errs.append("满足条件的地点不唯一")
        elif kind == "back":
            name, ang = seats_dir(calc["deg"])
            opp = {"北偏东": "南偏西", "南偏西": "北偏东", "北偏西": "南偏东", "南偏东": "北偏西"}[name]
            want = f"{opp}{ang}°"
            if a != want + calc.get("tail", ""):
                errs.append(f"应为 {want}")
        elif kind == "distpick":
            if a != f"{calc['cm'] * calc['per']} 米" and a != f"{calc['cm'] * calc['per'] // 1000} 千米":
                errs.append("实际距离不对")
        else:
            errs.append(f"未知 calc：{calc}")
        return errs
    errs.append(f"未知 mode {mode}")
    return errs


from fractions import Fraction as fracdiv_F


def fracdiv_parse(s):
    """'3/8' | '2又1/3' | '5' | '0.25' → Fraction"""
    s = str(s).strip()
    if "又" in s:
        w, rest = s.split("又")
        return int(w) + fracdiv_F(rest)
    return fracdiv_F(s)


def fracdiv_fmt(x):
    x = fracdiv_F(x)
    return str(x.numerator) if x.denominator == 1 else f"{x.numerator}/{x.denominator}"


def fracdiv_chain(text):
    """'a ÷ b × c' (left to right, no brackets) → Fraction"""
    toks = text.split()
    v = fracdiv_parse(toks[0])
    for op, t in zip(toks[1::2], toks[2::2]):
        v = v * fracdiv_parse(t) if op == "×" else v / fracdiv_parse(t)
    return v


FRACDIV_FACTS = {"zero": "没有倒数", "one": "1", "pair": "3/5 和 5/3", "def": "对", "nat": "错",
                 "proper": "大于", "improper": "小于或等于"}


def check_fracdiv(q):
    """分数除法变乘法: every answer is recomputed with Fraction from q.calc (flip: from q.a and q.b)."""
    errors = []
    F = fracdiv_F
    for f in q.get("fields", []):
        ans = str(f["answer"])
        if f.get("frac"):
            v = fracdiv_parse(ans)
            if "又" in ans or v.denominator == 1 or fracdiv_fmt(v) != ans:
                errors.append(f"分数答案 {ans} 不是最简的非整数分数")
        elif not ans.isdigit():
            errors.append(f"整数空的答案 {ans} 不是整数")
    if q.get("mode") == "fracfill" and not any(f.get("frac") for f in q["fields"]):
        errors.append("fracfill 题没有分数空，应改用 fill")
    want = None
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "flip":
        a, b = fracdiv_parse(q["a"]), fracdiv_parse(q["b"])
        v = a / b
        if q["answer"] != fracdiv_fmt(v):
            errors.append(f"得数应为 {fracdiv_fmt(v)}")
        if f"{q['a']} ÷ {q['b']}" not in q["prompt"]:
            errors.append("题干里没有这道除法")
        if q["answerText"] != f"{q['a']} ÷ {q['b']} ＝ {q['a']} × {fracdiv_fmt(1 / b)} ＝ {fracdiv_fmt(v)}":
            errors.append("answerText 和计算过程不一致")
        if v == a * b or v == (1 / a) / b:
            errors.append("没翻除数或翻了被除数也能得到同样的数，题目分不出对错")
        return errors
    if kind == "recip":
        want = fracdiv_fmt(1 / fracdiv_parse(calc["x"]))
        if calc["x"] not in q["prompt"]:
            errors.append("题干里没有这个数")
    elif kind == "expr":
        want = fracdiv_fmt(fracdiv_chain(calc["expr"]))
        if calc["expr"] not in q["prompt"]:
            errors.append("题干里没有算式")
    elif kind == "whole":
        v = F(calc["k"]) / fracdiv_parse(calc["f"])
        want = fracdiv_fmt(v)
        if not (str(calc["k"]) in q["prompt"] and calc["f"] in q["prompt"]):
            errors.append("题干里没有已知量和分率")
    elif kind == "work":
        want = fracdiv_fmt(1 / (F(1, calc["a"]) + F(1, calc["b"])))
    elif kind == "rest":
        r = 1 - calc["k"] * (F(1, calc["a"]) + F(1, calc["b"]))
        if r <= 0:
            errors.append("合作后已经做完，不能问还剩几分之几")
        want = fracdiv_fmt(r)
    if want is not None:
        got = q["fields"][0]["answer"]
        if got != want:
            errors.append(f"答案应为 {want}，题库写的是 {got}")
        if want not in q.get("answerText", ""):
            errors.append("answerText 里没有正确答案")
        return errors
    if kind == "cmp":
        a, b = fracdiv_parse(calc["a"]), fracdiv_parse(calc["b"])
        sign = "＞" if a / b > a else "＜" if a / b < a else "＝"
        if q["answer"] != sign:
            errors.append(f"应选 {sign}")
        if f"{calc['a']} ÷ {calc['b']} ○ {calc['a']}" not in q["prompt"]:
            errors.append("比大小的算式和 calc 不一致")
    elif kind == "cmp2":
        a, b = fracdiv_parse(calc["a"]), fracdiv_parse(calc["b"])
        sign = "＞" if a / b > a * b else "＜" if a / b < a * b else "＝"
        if f"{calc['a']} ÷ {calc['b']} ○ {calc['a']} × {calc['b']}" not in q["prompt"]:
            errors.append("比大小的算式和 calc 不一致")
        if q["answer"] != sign:
            errors.append(f"应选 {sign}")
    elif kind == "lie":
        right = f"{calc['n']} × {calc['f']}" if calc["how"] == "mul" else f"{calc['n']} ÷ {calc['f']}"
        if q["answer"] != right:
            errors.append(f"列式应为 {right}")
        if not (str(calc["n"]) in q["prompt"] and calc["f"] in q["prompt"]):
            errors.append("题干里没有已知数")
    elif kind == "fact":
        if q["answer"] != FRACDIV_FACTS.get(calc["fact"]):
            errors.append(f"应选 {FRACDIV_FACTS.get(calc['fact'])}")
    else:
        errors.append(f"未知的 calc.kind：{kind}")
    return errors


def oral100_sign(op):
    return "＋" if op == "+" else "－"


def oral100_expr(a, op, b, space=True):
    return f"{a} {oral100_sign(op)} {b}" if space else f"{a}{oral100_sign(op)}{b}"


def oral100_val(a, op, b):
    return a + b if op == "+" else a - b


def oral100_carries(a, op, b):
    return a % 10 + b % 10 >= 10 if op == "+" else a % 10 < b % 10


def oral100_scope(a, op, b):
    """两位数 ± 一位数, 两位数 ± 整十数 or 整十 ± 整十, result 0—100. Returns '' or the problem."""
    if op not in ("+", "-") or not all(isinstance(x, int) for x in (a, b)):
        return f"算式不合法：{a} {op} {b}"
    if not 10 <= a <= 99:
        return f"第一个数应是两位数：{a}"
    if not (1 <= b <= 9 or (b % 10 == 0 and 10 <= b <= 90)):
        return f"第二个数应是一位数或整十数：{b}"
    if not 0 <= oral100_val(a, op, b) <= 100:
        return f"得数超出 0—100：{oral100_expr(a, op, b)}"
    return ""


def check_oral100(q):
    """口算小火车: every answer is recomputed from q.calc (摆一摆 from q.a/q.op/q.b)."""
    errors, calc = [], q.get("calc") or {}
    kind, mode = calc.get("kind"), q.get("mode")

    def expr_ok(a, op, b):
        bad = oral100_scope(a, op, b)
        if bad:
            errors.append(bad)
        return not bad

    if mode == "regroup":
        a, op, b = q.get("a"), q.get("op"), q.get("b")
        if kind != "expr" or (calc.get("a"), calc.get("op"), calc.get("b")) != (a, op, b):
            errors.append("calc 应与 a/op/b 一致")
        if not expr_ok(a, op, b):
            return errors
        r = oral100_val(a, op, b)
        if q.get("answer") != r:
            errors.append(f"answer 应为 {r}")
        want_kind = "tens" if b % 10 == 0 else "ones"
        if q.get("kind") != want_kind:
            errors.append(f"kind 应为 {want_kind}")
        if r > 99 or r < 1:
            errors.append("摆一摆的得数要能用 1—9 捆和 0—9 根摆出")
        tail = f"十位 {r // 10} 捆、个位 {r % 10} 根，{oral100_expr(a, op, b)}＝{r}"
        if not str(q.get("answerText", "")).endswith(tail):
            errors.append(f"answerText 应以“{tail}”结尾")
        given = (f"先摆好了 {a}。" + (f"再{'放上' if op == '+' else '拿走'} {b // 10} 捆小棒" if want_kind == "tens"
                                    else f"{'再放上' if op == '+' else '拿走'} {b} 根"))
        if given not in q.get("prompt", ""):
            errors.append("题干和算式对不上")
        return errors

    if mode == "fill":
        if kind not in ("expr", "story"):
            return [f"未知填空类型 {kind}"]
        a, op, b = calc.get("a"), calc.get("op"), calc.get("b")
        if not expr_ok(a, op, b):
            return errors
        fields = q.get("fields") or []
        if len(fields) != 1:
            return ["应只有一个空"]
        f = fields[0]
        if f.get("before") != f"{oral100_expr(a, op, b)} ＝":
            errors.append("空前的算式不对")
        if f.get("answer") != str(oral100_val(a, op, b)):
            errors.append(f"答案应为 {oral100_val(a, op, b)}，现为 {f.get('answer')}")
        if kind == "expr":
            if q.get("category") != ("add" if op == "+" else "sub"):
                errors.append("加法题放 add，减法题放 sub")
        else:
            form, p, u = calc.get("form"), q.get("prompt", ""), f.get("unit", "")
            want = {"total": ("+", [f"有 {a} {u}", f"又得到 {b} {u}", "一共"]),
                    "left": ("-", [f"有 {a} {u}", f"送给同学 {b} {u}", "还剩"]),
                    "diff": ("-", [f"有 {a} {u}", f"有 {b} {u}", "多几"])}.get(form)
            if not want:
                errors.append(f"未知情境 {form}")
            elif want[0] != op or not all(w in p for w in want[1]):
                errors.append("题干情境和算式对不上")
        return errors

    if mode is None:
        opts, ans, p = q.get("options") or [], q.get("answer"), q.get("prompt", "")
        if ans not in opts or len(set(opts)) != len(opts):
            errors.append("答案不在选项里或选项重复")
        if kind == "needcarry":
            op = calc.get("op")
            exprs = calc.get("exprs") or []
            if sorted(exprs) != sorted(opts):
                errors.append("选项应是这几道算式")
            hits = []
            for e in exprs:
                a, b = (int(x) for x in e.split(f" {oral100_sign(op)} "))
                expr_ok(a, op, b)
                if oral100_carries(a, op, b):
                    hits.append(e)
            if len(hits) != 1:
                errors.append(f"要进位/退位的算式应正好一道：{hits}")
            want_ans = hits[0] if hits else None
            if ("进位" if op == "+" else "退位") not in p:
                errors.append("题干应问进位（加）或退位（减）")
        elif kind == "first":
            a, op, b = calc["a"], calc["op"], calc["b"]
            expr_ok(a, op, b)
            if b > 9 or oral100_carries(a, op, b) or f"口算 {oral100_expr(a, op, b)}" not in p:
                errors.append("先算哪一步：应是不进位不退位的两位数加减一位数")
            want_ans = f"{a % 10}{oral100_sign(op)}{b}"
        elif kind == "tensplace":
            a, op, b = calc["a"], calc["op"], calc["b"]
            expr_ok(a, op, b)
            if b % 10 or f"口算 {oral100_expr(a, op, b)}" not in p:
                errors.append("整十数题的题干不对")
            want_ans = "十位"
        elif kind == "compose":
            n = calc["n"]
            if not 11 <= n <= 99 or n % 10 == 0 or f"{n} 是由" not in p:
                errors.append("组成题的数不对")
            want_ans = f"{n // 10} 个十和 {n % 10} 个一"
        elif kind == "carrytens":
            a, b = calc["a"], calc["b"]
            expr_ok(a, "+", b)
            if not oral100_carries(a, "+", b) or f"口算 {oral100_expr(a, '+', b)}" not in p:
                errors.append("进位题应要进位，题干要对")
            want_ans = str(a // 10 + 1)
        elif kind == "borrowones":
            a, b = calc["a"], calc["b"]
            expr_ok(a, "-", b)
            if not oral100_carries(a, "-", b) or f"口算 {oral100_expr(a, '-', b)}" not in p:
                errors.append("退位题应要退位，题干要对")
            want_ans = f"{a % 10 + 10}－{b}"
        elif kind == "storyexpr":
            a, op, b = calc["a"], calc["op"], calc["b"]
            expr_ok(a, op, b)
            right = oral100_expr(a, op, b, space=False)
            want_ans = right
            vals = []
            for o in opts:
                for s in "＋－":
                    if s in o:
                        x, y = (int(t) for t in o.split(s))
                        vals.append((o, x + y if s == "＋" else x - y))
            if any(v == oral100_val(a, op, b) for o, v in vals if o != right):
                errors.append("有干扰项的结果和正确算式一样")
            cue = {"+": ["有 {a} ", "又飞来 {b} "], "-": ["有 {a} ", " {b} "]}[op]
            if not all(c.format(a=a, b=b) in p for c in cue) or (op == "-") != ("拿走" in p or "少" in p):
                errors.append("题干和算式对不上")
        else:
            return [f"未知选择题类型 {kind}"]
        if want_ans is not None and ans != want_ans:
            errors.append(f"答案应为 {want_ans}，现为 {ans}")
        return errors
    return [f"未知 mode {mode}"]


PARTWHOLE_RULES = {"较大数－较小数＝（　）": "相差数", "较小数＋相差数＝（　）": "较大数", "较大数－相差数＝（　）": "较小数",
                   "总数－一个部分数＝（　）": "另一个部分数", "部分数＋部分数＝（　）": "总数"}
PARTWHOLE_IDEA = "更清楚地看出数量之间的关系"


def partwhole_nums(text):
    """Every whole number written in the text, in order."""
    import re
    return [int(n) for n in re.findall(r"\d+", text)]


def partwhole_bar(q):
    """画图找关系: the slots, the ？ position, the op and the answer must follow from the story numbers."""
    errors = []
    kind, place, ans = q.get("kind"), q.get("place", {}), q.get("answer")
    keys = [s["key"] for s in q.get("slots", [])]
    want_keys = ["whole", "p1", "p2"] if kind in ("whole", "part") else ["big", "small", "diff"]
    if keys != want_keys or set(place) != set(want_keys):
        return [f"格子应为 {want_keys}"]
    asks = [k for k in keys if place[k] == "?"]
    if len(asks) != 1:
        return ["要恰好有一个格子放 ？"]
    val = {k: (ans if place[k] == "?" else int(place[k])) for k in keys}
    if kind == "whole":
        rule = (asks == ["whole"], "+", val["p1"] + val["p2"] == val["whole"])
    elif kind == "part":
        rule = (asks == ["p2"], "-", val["p1"] + val["p2"] == val["whole"])
    elif kind == "compare":
        ask = q.get("ask")
        op = "+" if ask == "big" else "-"
        rule = (asks == [ask], op, val["small"] + val["diff"] == val["big"] and val["small"] < val["big"])
    else:
        return [f"未知的图 {kind}"]
    ok_ask, op, ok_val = rule
    if not ok_ask:
        errors.append("？ 放的位置和问题不一致")
    if q.get("op") != op:
        errors.append(f"应该用 {'加法' if op == '+' else '减法'}")
    if not ok_val:
        errors.append(f"图里的数不成立：{val}")
    lab = {s["key"]: s["label"] for s in q["slots"]}
    u = q.get("units", "")
    for k in keys:  # each known number sits next to its own name in the story
        if place[k] == "?":
            continue
        if k == "diff":
            hint = f"{lab[k]} {place[k]} {u}"
        elif k == "whole" and lab[k] == "原来":
            hint = f"有 {place[k]} {u}"
        elif k == "whole":
            hint = f"一共有 {place[k]} {u}"
        elif k == "p1" and lab["whole"] == "原来":
            hint = f" {place[k]} {u}。还剩"
        else:
            hint = f"{lab[k]}有 {place[k]} "
        if not q["prompt"].startswith(hint) and hint not in q["prompt"]:
            errors.append(f"「{lab[k]}」的数和题干对不上（{hint.strip()}）")
    known = [val[k] for k in keys if place[k] != "?"]
    if sorted(partwhole_nums(q["prompt"])) != sorted(known):
        errors.append("题干里的数和图里已知的数不一致")
    if sorted(q.get("chips", [])) != sorted(place[k] for k in keys):
        errors.append("数字卡片和图里的数不一致")
    a, b = (known if op == "+" else sorted(known, reverse=True))
    sign = "＋" if op == "+" else "－"
    got = a + b if op == "+" else a - b
    if got != ans:
        errors.append(f"得数应为 {got}")
    sent = f"{a}＋{b}＝{ans}（{q['units']}）" if op == "+" else f"{a}－{b}＝{ans}（{q['units']}）"
    if kind == "whole" or op == "-":
        if q.get("sentence") != sent:
            errors.append(f"算式应为 {sent}")
    elif q.get("sentence") != f"{val['small']}{sign}{val['diff']}＝{ans}（{q['units']}）":
        errors.append("算式应为 较小数＋相差数")
    labels = "、".join(f"{s['label']} {place[s['key']].replace('?', '？')}" for s in q["slots"])
    if q.get("answerText") != f"{labels}；{q.get('sentence')}":
        errors.append("answerText 和图、算式不一致")
    return errors


def check_partwhole(q):
    """数量关系图: numbers within 100; answers are recomputed from q.calc (partbar from the picture itself)."""
    errors = []
    if any(n > 100 for n in partwhole_nums(q["prompt"])):
        errors.append("数超过了 100")
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    if q.get("mode") == "partbar":
        errors += partwhole_bar(q)
        if not (0 < q.get("answer", 0) <= 100):
            errors.append("得数要在 100 以内")
    elif kind in ("add", "sub"):
        nums = calc["nums"]
        got = sum(nums) if kind == "add" else nums[0] - sum(nums[1:])
        if fields != [str(got)]:
            errors.append(f"应为 {got}")
        if not (0 < got <= 100):
            errors.append("得数要在 100 以内")
        if sorted(partwhole_nums(q["prompt"])) != sorted(nums + ([calc["extra"]] if "extra" in calc else [])):
            errors.append("题干里的数和算式不一致")
    elif kind == "rule":
        want = PARTWHOLE_RULES.get(calc["rule"])
        if q["answer"] != want or calc["rule"] not in q["prompt"]:
            errors.append(f"应为 {want}")
    elif kind == "which":
        a, b, c = calc["a"], calc["b"], calc["c"]
        if q["answer"] != f"{a} 和 {b}" or partwhole_nums(q["prompt"]) != [a, b, c]:
            errors.append(f"应为 {a} 和 {b}（{c} 用不着）")
    elif kind == "sentence":
        a, b, c = calc["a"], calc["b"], calc["c"]
        want = f"{a}＋{b}" if calc["op"] == "add" else f"{a}－{b}"
        if calc["op"] == "sub" and a <= b:
            errors.append("被减数要比减数大")
        if q["answer"] != want or partwhole_nums(q["prompt"]) != [a, b, c]:
            errors.append(f"应为 {want}")
    elif kind == "idea":
        if q["answer"] != PARTWHOLE_IDEA:
            errors.append(f"应为 {PARTWHOLE_IDEA}")
    else:
        errors.append(f"未知的 calc.kind {kind}")
    return errors


def breakten_ok(m, y):
    """十几减几的退位减法: 被减数 11–18, 减数 2–9 且比被减数的个位大."""
    return isinstance(m, int) and isinstance(y, int) and 11 <= m <= 18 and 2 <= y <= 9 and y > m - 10


def check_breakten(q):
    """破十小能手: every subtraction is a 十几减几 that needs 退位; answers are recomputed from q.calc / q fields."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    m, y = (q.get("m"), q.get("y")) if q.get("mode") == "tenbreak" else (calc.get("m"), calc.get("y"))
    if kind not in ("rhyme",):
        if not breakten_ok(m, y):
            return [f"{m}－{y} 不是十几减几的退位减法"]
        x, d = m - 10, m - y
    fields = [f["answer"] for f in q.get("fields", [])]
    if q.get("mode") == "tenbreak":
        if q["answer"] != d:
            errors.append(f"差应为 {d}")
        way = q.get("way")
        if way == "po":
            text = f"{m} 分成 10 和 {x}，10－{y}＝{10 - y}，{10 - y}＋{x}＝{d}"
            if f"用破十法算 {m}－{y}：在 10 个红点里划掉 {y} 个" not in q["prompt"]:
                errors.append("题干和破十法不一致")
        elif way == "ping":
            text = f"{y} 分成 {x} 和 {y - x}，{m}－{x}＝10，10－{y - x}＝{d}"
            if f"用平十法算 {m}－{y}：先划掉 {x} 个蓝点，再从红点里划掉 {y - x} 个" not in q["prompt"]:
                errors.append("题干和平十法不一致")
        else:
            return errors + ["way 应为 po 或 ping"]
        if q.get("answerText") != text:
            errors.append("answerText 和计算过程不一致")
    elif kind in ("po", "ping"):
        want = [str(x), str(10 - y), str(d)] if kind == "po" else [str(y - x), str(d)]
        if fields != want:
            errors.append(f"填空应为 {want}")
        if q.get("steps") != {"m": m, "y": y, "way": kind}:
            errors.append("配图和题目不一致")
        if f"{m}－{y}" not in q["prompt"] or ("破十法" if kind == "po" else "平十法") not in q["prompt"]:
            errors.append("题干和方法不一致")
    elif kind == "rhyme":
        want = {"po": "看大数，分出 10，一减一加", "ping": "看大数，分小数，连续相减"}.get(calc.get("way"))
        if q.get("answer") != want:
            errors.append(f"应为 {want}")
    elif kind == "which":
        want = {"po": "破十法", "ping": "平十法"}.get(calc.get("way"))
        if q.get("answer") != want:
            errors.append(f"应为 {want}")
        if q.get("steps") != {"m": m, "y": y, "way": calc.get("way"), "show": True}:
            errors.append("配图和题目不一致")
    elif kind in ("sub", "rule", "left", "extra", "diff"):
        if fields != [str(d)]:
            errors.append(f"应为 {d}")
        if kind == "rule" and f"十几减 {y}，是几加 {10 - y}。{m}－{y}＝{x}＋{10 - y}" not in q["prompt"]:
            errors.append("口诀和算式不一致")
        if kind == "left" and q.get("pics", {}).get("total") != m or kind == "left" and q["pics"].get("gone") != y:
            errors.append("配图和题目不一致")
        if kind in ("left", "extra", "diff") and not (str(m) in q["prompt"] and str(y) in q["prompt"]):
            errors.append("题干里没有这两个数")
        if kind == "extra" and str(calc.get("e")) not in q["prompt"]:
            errors.append("题干里没有多余的数")
        if kind == "sub" and f"{m}－{y}" not in q["prompt"]:
            errors.append("题干和算式不一致")
    elif kind == "think":
        if fields != [str(d), str(d)]:
            errors.append(f"应为 {d}、{d}")
        if f"想：{y}＋（　）＝{m}" not in q["prompt"]:
            errors.append("题干和算式不一致")
    elif kind == "compare":
        n = calc.get("n")
        want = "＞" if d > n else "＜" if d < n else "＝"
        if q.get("answer") != want:
            errors.append(f"应为 {want}")
        if f"{m}－{y} ○ {n}" not in q["prompt"]:
            errors.append("题干和算式不一致")
    elif kind == "minuend":
        if fields != [str(m)] or f"（　）－{y}＝{d}" not in q["prompt"]:
            errors.append(f"应为 {m}")
    elif kind == "subtrahend":
        if fields != [str(y)] or f"{m}－（　）＝{d}" not in q["prompt"]:
            errors.append(f"应为 {y}")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


VERTICAL_SIGN = {"+": "＋", "-": "－"}
VERTICAL_FIX = {"carry": "忘了进位 1", "borrow": "忘了减去退位的 1", "bigsmall": "个位用大数减小数",
                "align": "数位没有对齐", "right": "没有错，算对了"}


def vertical_calc(a, op, b):
    return a + b if op == "+" else a - b


def vertical_mark(a, op, b):
    """进位 (个位相加满十) / 退位 (个位不够减)."""
    return (a % 10 + b % 10 >= 10) if op == "+" else (a % 10 < b % 10)


def vertical_expr(a, op, b):
    return f"{a}{VERTICAL_SIGN[op]}{b}"


def vertical_range(a, op, b):
    """一年级下册: 两位数加减两位数或一位数, 得数 10–99."""
    errors = []
    if not (10 <= a <= 99 and 1 <= b <= 99):
        errors.append(f"{vertical_expr(a, op, b)} 不是两位数加减两位数或一位数")
    if not 10 <= vertical_calc(a, op, b) <= 99:
        errors.append(f"{vertical_expr(a, op, b)} 的得数不在 10—99 之间")
    return errors


def vertical_shown(a, op, b, kind):
    """The result written on a 找错 sheet for each kind of mistake."""
    r = vertical_calc(a, op, b)
    return {"right": r, "carry": r - 10, "borrow": r + 10,
            "bigsmall": (a // 10 - b // 10) * 10 + abs(a % 10 - b % 10),
            "align": vertical_calc(a, op, b * 10)}[kind]


def vertical_fix_kinds(a, op, b):
    """Which mistakes can happen in this calculation."""
    kinds = ["right"]
    if op == "+" and vertical_mark(a, op, b):
        kinds.append("carry")
    if op == "-" and vertical_mark(a, op, b):
        kinds += ["borrow", "bigsmall"]
    if b < 10:
        kinds.append("align")
    return kinds


def vertical_solutions(op, rows):
    """Digit assignments for ① ② that make the sheet a true column calculation (no leading 0)."""
    import itertools
    marks = [ch for ch in "①②" if any(ch in r for r in rows)]
    out = []
    for digits in itertools.product(range(10), repeat=len(marks)):
        sub = dict(zip(marks, map(str, digits)))
        rr = ["".join(sub.get(c, c) for c in r) for r in rows]
        if any(r[0] == "0" for r in rr) or any(not r.strip().isdigit() for r in rr):
            continue
        x, y, z = (int(r) for r in rr)
        if vertical_calc(x, op, y) == z:
            out.append([str(d) for d in digits])
    return out


def check_vertical(q):
    """竖式小工匠: every result is recomputed from the numbers in q / q.calc / q.sheet."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "vertical":
        a, op, b = q["a"], q["op"], q["b"]
        errors += vertical_range(a, op, b)
        r = vertical_calc(a, op, b)
        if q["answer"] != r:
            errors.append(f"得数应为 {r}")
        if q.get("mark") != vertical_mark(a, op, b):
            errors.append(f"进位/退位标记应为 {vertical_mark(a, op, b)}")
        if vertical_expr(a, op, b) not in q["prompt"]:
            errors.append("题干里没有这道算式")
        if not q.get("answerText", "").startswith(f"{vertical_expr(a, op, b)}＝{r}"):
            errors.append("answerText 和得数不一致")
        if f"得 {r}" not in q["explanation"]:
            errors.append("讲解里的得数不对")
    elif kind == "fix":
        a, op, b, err = calc["a"], calc["op"], calc["b"], calc["error"]
        errors += vertical_range(a, op, b)
        kinds = vertical_fix_kinds(a, op, b)
        if err not in kinds:
            errors.append(f"{vertical_expr(a, op, b)} 不会出现“{VERTICAL_FIX.get(err)}”这种错")
            return errors
        s = vertical_shown(a, op, b, err)
        rows = q["sheet"]["rows"]
        want_b = f"{b} " if err == "align" else f"{b:>2}"
        if rows != [f"{a:>2}", want_b, f"{s:>2}"] or not 10 <= s <= 99:
            errors.append(f"竖式图应写 {a}/{want_b}/{s}")
        if q["answer"] != VERTICAL_FIX[err]:
            errors.append(f"答案应为 {VERTICAL_FIX[err]}")
        clash = [k for k in kinds if k != err and k != "align" and vertical_shown(a, op, b, k) == s]
        if clash:
            errors.append(f"写出的得数也像“{VERTICAL_FIX[clash[0]]}”")
        if vertical_expr(a, op, b) not in q["prompt"]:
            errors.append("题干里没有这道算式")
    elif kind == "which":
        op = calc["op"]
        exprs = {vertical_expr(a, op, b): vertical_mark(a, op, b) for a, b in calc["options"]}
        if sorted(exprs) != sorted(q["options"]):
            errors.append("选项和 calc 不一致")
        for (a, b) in calc["options"]:
            errors += vertical_range(a, op, b)
        yes = [e for e, m in exprs.items() if m]
        if yes != [q["answer"]]:
            errors.append(f"要进位/退位的应只有 {q['answer']}，实际是 {yes}")
    elif kind == "blank":
        op, rows = calc["op"], q["sheet"]["rows"]
        sols = vertical_solutions(op, rows)
        want = [f["answer"] for f in q["fields"]]
        if sols != [want]:
            errors.append(f"竖式填空应只有一组答案 {want}，实际 {sols}")
        else:
            x, y, z = (int(r.replace("①", want[0]).replace("②", want[-1])) for r in rows)
            errors += vertical_range(x, op, y)
            if f"{vertical_expr(x, op, y)}＝{z}" not in q["answerText"]:
                errors.append("answerText 里的算式不对")
    elif kind in ("total", "left", "diff"):
        a, op, b = calc["a"], calc["op"], calc["b"]
        errors += vertical_range(a, op, b)
        if {"total": "+", "left": "-", "diff": "-"}[kind] != op:
            errors.append("加减法用错了")
        if str(q["fields"][0]["answer"]) != str(vertical_calc(a, op, b)):
            errors.append(f"答案应为 {vertical_calc(a, op, b)}")
        if f"{a}" not in q["prompt"] or f"{b}" not in q["prompt"]:
            errors.append("题干里没有两个数")
    elif kind != "rule":
        errors.append(f"未知的题型 {kind}")
    return errors


CHART100_D = "零一二三四五六七八九"


def chart100_read(n):
    if n == 100:
        return "一百"
    t, o = divmod(n, 10)
    if t == 0:
        return CHART100_D[o]
    return ("十" if t == 1 else CHART100_D[t] + "十") + (CHART100_D[o] if o else "")


def chart100_made_of(n):
    t, o = divmod(n, 10)
    if n == 100:
        return "10 个十"
    if t and o:
        return f"{t} 个十和 {o} 个一"
    return f"{t} 个十" if t else f"{o} 个一"


def chart100_cells(rows):
    return list(range(rows[0] * 10 + 1, rows[1] * 10 + 11))


CHART100_FACTS = {"最大的一位数是几？": 9, "最小的两位数是几？": 10, "最大的两位数是几？": 99, "最小的三位数是几？": 100,
                  "最大的一位数和最小的两位数相差几？": 1, "最大的一位数和最小的两位数的和是几？": 19,
                  "最大的两位数和最小的三位数相差几？": 1}


def check_chart100(q):
    """百数图寻宝: every answer is recomputed from q.calc (百数图: row r holds r*10+1 … r*10+10)."""
    errors, calc, mode = [], q.get("calc") or {}, q.get("mode")
    kind, p = calc.get("kind"), q.get("prompt", "")
    nums = lambda: [f["answer"] for f in q.get("fields", [])]
    want = lambda *xs: nums() == [str(x) for x in xs] or errors.append(f"填空答案应为 {xs}，现为 {nums()}")
    if mode == "chart":
        rows = q.get("rows") or []
        if len(rows) != 2 or not 0 <= rows[0] <= rows[1] <= 9 or rows[1] - rows[0] > 5:
            return [f"百数图窗口不对：{rows}"]
        cells = chart100_cells(rows)
        n, d = calc.get("n"), calc.get("d")
        if kind == "find":
            exp = [n]
            if f"点出 {n} " not in p:
                errors.append("题干里没有要找的数")
        elif kind == "step":
            exp = [n + d]
            if d not in (1, -1, 10, -10) or q.get("ring") != n:
                errors.append("step 题的 d 或圈出的数不对")
            if abs(d) == 1 and (n - 1) // 10 != (n + d - 1) // 10:
                errors.append("加减 1 的题不应跨行")
            if f"比 {n} {'大' if d > 0 else '少'} {abs(d)} 的数" not in p:
                errors.append("题干和 n、d 对不上")
        elif kind == "ones":
            exp = [r * 10 + d for r in range(rows[0], rows[1] + 1)]
            if f"个位是 {d} " not in p:
                errors.append("题干个位数字不对")
        elif kind == "tens":
            exp = list(range(d * 10, d * 10 + 10))
            if f"十位是 {d} " not in p:
                errors.append("题干十位数字不对")
        elif kind == "blank":
            exp = [n]
            if n not in (q.get("marks") or []) or f"应该是 {n} " not in p:
                errors.append("blank 题的数不在 ? 格里或题干不对")
        else:
            return [f"未知的百数图题：{kind}"]
        if q.get("answer") != sorted(exp):
            errors.append(f"答案应为 {sorted(exp)}，现为 {q.get('answer')}")
        if not all(x in cells for x in exp):
            errors.append("答案不在显示的几行里")
        if len(exp) > 10:
            errors.append("要点的格子太多")
        if kind != "find" and any(x in (q.get("hidden") or []) for x in exp):
            errors.append("答案格被藏起来了")
        if q.get("answerText") != "点出 " + "、".join(map(str, sorted(exp))):
            errors.append("answerText 不对")
        return errors
    if mode == "fill":
        if kind == "abacus":
            n = calc["n"]
            if q.get("abacus") != ([1, 0, 0] if n == 100 else [0, n // 10, n % 10]) or q.get("figure") != "chart100-abacus":
                errors.append("计数器和数对不上")
            want(n)
        elif kind == "make":
            if chart100_made_of(calc["n"]) + "组成" not in p:
                errors.append("题干的组成不对")
            want(calc["n"])
        elif kind == "split":
            if f"{calc['n']} 里" not in p:
                errors.append("题干的数不对")
            want(*divmod(calc["n"], 10))
        elif kind == "write":
            if f"“{chart100_read(calc['n'])}”" not in p:
                errors.append("题干读法不对")
            want(calc["n"])
        elif kind == "fact":
            if CHART100_FACTS.get(p) != calc["value"]:
                errors.append("最大最小的事实不对")
            want(calc["value"])
        elif kind == "seq":
            seq, k = calc["seq"], calc["k"]
            if any(abs(b - a) != 1 or (b - a) != (seq[1] - seq[0]) for a, b in zip(seq, seq[1:])) or not all(1 <= x <= 100 for x in seq):
                errors.append(f"数列不是连续的数：{seq}")
            f = q["fields"][0]
            shown = f.get("before", "") + "（）" + f.get("unit", "")
            if shown != "、".join(map(str, seq[:k])) + "、（）" + ("、" + "、".join(map(str, seq[k + 1:])) if seq[k + 1:] else ""):
                errors.append("数列显示不对")
            want(seq[k])
        elif kind == "adj":
            if f"和 {calc['n']} 相邻" not in p:
                errors.append("题干的数不对")
            want(calc["n"] - 1, calc["n"] + 1)
        elif kind == "grid":
            c, n, ch = calc["c"], calc["n"], q.get("chart") or {}
            cells = chart100_cells(ch.get("rows") or [0, 0])
            if abs(n - c) != 10 or c not in cells or n not in cells or ch.get("marks") != [n] or c in ch.get("hidden", []):
                errors.append("百数图填空的图不对")
            want(n)
        else:
            errors.append(f"未知的填空题：{kind}")
        return errors
    # choice
    ans = str(q.get("answer"))
    opts = [str(o) for o in q.get("options", [])]
    if len(opts) < 3 or len(set(opts)) != len(opts) or ans not in opts:
        errors.append("选项不对")
    if kind == "digit":
        n = calc["n"]
        exp = f"{n // 10} 个十"
    elif kind == "fact":
        exp = {"10tens": "100", "10ones": "10", "high": "从高位起"}[calc["fact"]]
    elif kind == "read":
        exp = chart100_read(calc["n"])
        if f"{calc['n']} 读作" not in p:
            errors.append("题干的数不对")
    elif kind == "write_choice":
        exp = str(calc["n"])
    elif kind == "cmp":
        a, b = calc["a"], calc["b"]
        exp = ">" if a > b else "<" if a < b else "="
        if f"{a} ○ {b}" not in p:
            errors.append("题干的数不对")
    elif kind == "most":
        ns = calc["ns"]
        exp = str(max(ns) if calc["big"] else min(ns))
        if sorted(opts) != sorted(map(str, ns)):
            errors.append("选项和数对不上")
    elif kind == "near":
        t, ns = calc["target"], calc["ns"]
        best = sorted(ns, key=lambda x: abs(x - t))
        if abs(best[0] - t) == abs(best[1] - t):
            errors.append("最接近的数不唯一")
        exp = str(best[0])
    elif kind == "much":
        a, b = calc["a"], calc["b"]
        exp = f"小明的卡片比小红{'多得多' if b - a >= 10 else '多一些'}"
        if 4 <= b - a <= 19:
            errors.append("相差的数不清楚是“多一些”还是“多得多”")
    else:
        return errors + [f"未知的选择题：{kind}"]
    if ans != exp:
        errors.append(f"答案应为 {exp}，现为 {ans}")
    return errors


RMB_WALLET_DENOMS = [5000, 2000, 1000, 500, 100, 50, 10]
RMB_FACTS = {
    "人民币的单位有哪些？": "元、角、分", "元、角、分中，最大的单位是？": "元", "元、角、分中，最小的单位是？": "分",
    "面值最大的人民币是？": "100 元", "面值最小的人民币是？": "1 分", "人民币分为哪两种？": "纸币和硬币",
}


def rmb_text(fen):
    """欢乐购物街: 分 (integer) → "3 元 5 角" / "8 角" / "0 元"."""
    y, j, f = fen // 100, fen // 10 % 10, fen % 10
    parts = [f"{v} {u}" for v, u in ((y, "元"), (j, "角"), (f, "分")) if v]
    return " ".join(parts) or "0 元"


def rmb_greedy(fen, denoms):
    out = []
    for d in sorted(denoms, reverse=True):
        while fen >= d:
            out.append(d)
            fen -= d
    return out if fen == 0 else None


def rmb_pieces_text(ps):
    bits = []
    for d in sorted(set(ps), reverse=True):
        bits.append(f"{ps.count(d)} {'张' if d >= 100 else '个'} {rmb_text(d)}")
    return "＋".join(bits)


def rmb_fields_value(fields):
    """the amount (分) the fill boxes spell out, e.g. [3 元][5 角] → 350."""
    scale = {"元": 100, "角": 10, "分": 1}
    try:
        return sum(int(f["answer"]) * scale[f["unit"]] for f in fields)
    except (KeyError, ValueError):
        return None


def check_rmb(q):
    """欢乐购物街: money is in 分; every answer is recomputed from q.calc (or the wallet fields)."""
    errors = []
    if q.get("mode") == "wallet":
        price, kind = q["price"], q["kind"]
        target = q["paid"] - price if kind == "change" else price
        if kind == "change" and not (q["paid"] > price):
            errors.append("付的钱要比物品的钱多")
        if q["target"] != target:
            errors.append(f"要放的钱应为 {rmb_text(target)}")
            return errors
        if not set(q["wallet"]) <= set(RMB_WALLET_DENOMS) or len(set(q["wallet"])) != len(q["wallet"]):
            errors.append("钱包里的面值不对")
        best = rmb_greedy(target, q["wallet"])
        if not best:
            errors.append("钱包里的钱凑不出这个数")
            return errors
        if q["fewest"] != len(best):
            errors.append(f"最少张数应为 {len(best)}")
        if rmb_text(price) not in q["prompt"] or (kind == "fewest") != ("最少" in q["prompt"]):
            errors.append("题干和价钱、题型不一致")
        if not (0 < target <= 10000):
            errors.append("钱数要在 100 元以内")
        want = {"change": f"找回 {rmb_text(target)}（{rmb_text(q.get('paid', 0))}－{rmb_text(price)}），比如 {rmb_pieces_text(best)}",
                "fewest": f"{rmb_pieces_text(best)}，一共 {len(best)} 张（个）",
                "exact": f"正好 {rmb_text(target)}，比如 {rmb_pieces_text(best)}"}.get(kind)
        if want is None:
            errors.append(f"未知 kind {kind}")
        elif q.get("answerText") != want:
            errors.append("answerText 和钱数不一致")
        return errors
    c = q.get("calc", {})
    k = c.get("kind")
    got = rmb_fields_value(q["fields"]) if q.get("fields") else None
    want = None
    if k == "fact":
        if RMB_FACTS.get(q["prompt"]) != q.get("answer"):
            errors.append(f"应为 {RMB_FACTS.get(q['prompt'])}")
    elif k == "count":
        if q.get("money") != c["money"]:
            errors.append("配图的钱和题目不一致")
        want = sum(c["money"])
    elif k == "decimal":
        fen = c["fen"]
        if f"{fen // 100}.{fen % 100:02d}".rstrip("0") != c["yuan"] or not q["prompt"].startswith(c["yuan"] + " 元"):
            errors.append("小数写法不对")
        want = fen
    elif k == "conv":
        want = c["fen"]
        if q["fields"][0]["unit"] != c["to"] or len(q["fields"]) != 1:
            errors.append(f"应换成{c['to']}")
    elif k == "cmp":
        a, b = c["a"], c["b"]
        sym = "＞" if a > b else "＜" if a < b else "＝"
        if q.get("answer") != sym:
            errors.append(f"应为 {sym}")
        if c["a_text"] not in (rmb_text(a), f"{a // 10} 角") or f"{c['a_text']} ○ {rmb_text(b)}" not in q["prompt"]:
            errors.append("题干和比较的钱数不一致")
    elif k in ("add", "sub"):
        a, b = c["a"], c["b"]
        want = a + b if k == "add" else a - b
        if f"{rmb_text(a)}{'＋' if k == 'add' else '－'}{rmb_text(b)}" not in q["prompt"]:
            errors.append("题干和算式不一致")
    elif k == "change":
        want = c["paid"] - c["price"]
        if f"{rmb_text(c['price'])}，付了 {rmb_text(c['paid'])}" not in q["prompt"]:
            errors.append("题干和钱数不一致")
    elif k == "cost":
        want = c["paid"] - c["back"]
        if f"付了 {rmb_text(c['paid'])}，找回 {rmb_text(c['back'])}" not in q["prompt"]:
            errors.append("题干和钱数不一致")
    elif k == "total":
        want = sum(c["prices"])
        if not all(rmb_text(p) in q["prompt"] for p in c["prices"]):
            errors.append("题干和价钱不一致")
    elif k == "enough":
        ans = "够" if sum(c["prices"]) <= c["have"] else "不够"
        if q.get("answer") != ans:
            errors.append(f"应为 {ans}")
        if not all(f"（{rmb_text(p)}）" in q["prompt"] for p in c["prices"]) or f"带了 {rmb_text(c['have'])}" not in q["prompt"]:
            errors.append("题干和钱数不一致")
    else:
        errors.append(f"未知 calc.kind {k}")
    if want is not None:
        if got != want:
            errors.append(f"应为 {rmb_text(want)}")
        elif any(f["answer"] == "0" for f in q["fields"]) and len(q["fields"]) > 1:
            errors.append("不要出 0 元或 0 角的空")
    if want is not None and not (0 < want <= 10000):
        errors.append("钱数要在 100 元以内")
    return errors


# ---- tangram / 七巧板拼拼看 (一年级下册 第一单元 认识平面图形) ----
# Every flat shape is {"s": tri | sq | rect | para | circle, "pts": [[x, y], ...] (circle: [[cx, cy]] plus "r"), "c", "name"}
# in the question's own viewBox (q.box / q.fig.box). The checker classifies each shape from its corners and compares it
# with "s", so a mislabelled drawing is caught; mode "pieces" answers are recomputed from the shapes.
TANGRAM_NAME = {"tri": "三角形", "sq": "正方形", "rect": "长方形", "para": "平行四边形", "circle": "圆"}
TANGRAM_KIND = {v: k for k, v in TANGRAM_NAME.items()}
# Everyday things whose face looks like a shape (认一认).
TANGRAM_OBJECTS = {
    "红领巾": "tri", "三角尺": "tri", "钟面": "circle", "硬币": "circle", "光盘": "circle",
    "黑板面": "rect", "课本封面": "rect", "门": "rect", "手帕": "sq", "魔方的一个面": "sq", "围棋盘": "sq",
}
# Things that can print a face (印一印): the shapes their faces give (a book's faces are all 长方形 here).
TANGRAM_PRINT = {
    "易拉罐": {"circle", "rect"}, "茶叶罐": {"circle", "rect"}, "魔方": {"sq"}, "骰子": {"sq"},
    "书": {"rect"}, "三角尺": {"tri"}, "皮球": set(),
}
# 说一说 facts: id -> (prompt, answer, distractors)
TANGRAM_FACTS = {
    # 长方形和正方形 (rect)
    "r-opp": ("长方形相对的两条边怎么样？", "一样长", ["不一样长", "都是斜的", "有一条是弯的"]),
    "r-sq4": ("正方形的 4 条边怎么样？", "都一样长", ["2 条长，2 条短", "都不一样长", "只有 2 条一样长"]),
    "r-rect-sides": ("长方形有几条边？", "4", ["3", "5", "6"]),
    "r-sq-corners": ("正方形有几个角？", "4", ["3", "5", "6"]),
    "r-tri-sides": ("三角形有几条边？", "3", ["2", "4", "5"]),
    "r-para-sides": ("平行四边形有几条边？", "4", ["3", "5", "6"]),
    "r-round": ("哪个图形没有直直的边？", "圆", ["三角形", "正方形", "长方形"]),
    "r-cut": ("把长方形沿着斜线剪开，得到 2 个什么图形？", "三角形", ["正方形", "长方形", "圆"]),
    "r-tf-rect4": ("长方形的 4 条边都一样长。对吗？", "不对", ["对"]),
    "r-tf-sq4": ("正方形的 4 条边都一样长。对吗？", "对", ["不对"]),
    "r-tf-opp": ("长方形相对的边一样长。对吗？", "对", ["不对"]),
    "r-tf-tilt": ("正方形斜着放，就不是正方形了。对吗？", "不对", ["对"]),
    "r-tf-circle": ("圆没有角。对吗？", "对", ["不对"]),
    # 面 (faces)
    "f-cube": ("正方体的 6 个面都是什么图形？", "正方形", ["长方形", "圆", "三角形"]),
    "f-cyl": ("圆柱上下两个面是什么图形？", "圆", ["正方形", "长方形", "三角形"]),
    "f-cuboid": ("长方体的面，大多是什么图形？", "长方形", ["圆", "三角形", "平行四边形"]),
    "f-cuboid4": ("长方体至少有几个面是长方形？", "4", ["2", "3", "1"]),
    "f-cube6": ("正方体有几个面？", "6", ["4", "5", "8"]),
    "f-cyl2": ("圆柱有几个圆圆的平面？", "2", ["1", "3", "4"]),
    "f-ball": ("球能印出一个平平的图形吗？", "不能", ["能"]),
    # 七巧板 (tangram)
    "t-pieces": ("一副七巧板有几块？", "7", ["5", "6", "8"]),
    "t-tri": ("七巧板里有几个三角形？", "5", ["3", "4", "7"]),
    "t-sq": ("七巧板里有几个正方形？", "1", ["2", "3", "4"]),
    "t-para": ("七巧板里有几个平行四边形？", "1", ["2", "3", "5"]),
    "t-kinds": ("七巧板里有哪几种图形？", "三角形、正方形、平行四边形", ["三角形、长方形、圆", "正方形、长方形、圆", "三角形、圆、平行四边形"]),
    "t-big": ("七巧板里最大的是哪两块？", "2 个大三角形", ["正方形和平行四边形", "2 个小三角形", "中三角形和正方形"]),
    "t-small": ("七巧板里最小的是哪两块？", "2 个小三角形", ["2 个大三角形", "正方形和平行四边形", "中三角形和正方形"]),
    "t-same": ("七巧板的 2 个大三角形，大小怎么样？", "一样大", ["不一样大", "一个大一个小"]),
    "t-norect": ("七巧板里有长方形吗？", "没有", ["有 1 个", "有 2 个"]),
    "t-round": ("用 2 个一样的小三角形，不能拼成什么？", "圆", ["正方形", "三角形", "平行四边形"]),
    "t-whole": ("七巧板是把一个什么图形分成 7 块？", "正方形", ["圆", "长方形", "平行四边形"]),
}
TANGRAM_SOLID_FACE = {"cuboid", "cube", "cyl"}


def tangram_area(sh):
    if sh["s"] == "circle":
        return 3.14159 * sh["r"] ** 2
    p = sh["pts"]
    return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))) / 2


def tangram_classify(sh):
    """What the corners really draw: tri | sq | rect | para | circle | other."""
    if sh.get("s") == "circle":
        return "circle" if len(sh.get("pts", [])) == 1 and sh.get("r", 0) > 0 else "other"
    p = sh.get("pts", [])
    if len(p) == 3:
        (ax, ay), (bx, by), (cx, cy) = p
        return "tri" if abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) > 1 else "other"
    if len(p) != 4:
        return "other"
    e = [(p[(i + 1) % 4][0] - p[i][0], p[(i + 1) % 4][1] - p[i][1]) for i in range(4)]
    ln = [(x * x + y * y) ** 0.5 for x, y in e]
    if min(ln) < 1:
        return "other"
    cross = lambda u, v: u[0] * v[1] - u[1] * v[0]
    dot = lambda u, v: u[0] * v[0] + u[1] * v[1]
    par = all(abs(cross(e[i], e[i + 2])) <= 0.02 * ln[i] * ln[i + 2] for i in (0, 1))
    if not par:
        return "other"
    right = abs(dot(e[0], e[1])) <= 0.02 * ln[0] * ln[1]
    equal = abs(ln[0] - ln[1]) <= 0.02 * max(ln)
    if right:
        return "sq" if equal else "rect"
    return "other" if equal else "para"  # a slanted rhombus is not used: too easy to call a 正方形


def tangram_shape_errors(sh, box):
    errors = []
    kind = tangram_classify(sh)
    if kind != sh.get("s"):
        errors.append(f"{sh.get('name')} 画出来是 {kind}，却标成 {sh.get('s')}")
    pts = sh.get("pts", [])
    r = sh.get("r", 0)
    w, h = box
    if any(not (-0.5 <= x - r and x + r <= w + 0.5 and -0.5 <= y - r and y + r <= h + 0.5) for x, y in pts):
        errors.append(f"{sh.get('name')} 超出画面")
    if not sh.get("c") or not sh.get("name"):
        errors.append("图形缺颜色或名字")
    if kind == "rect":
        e = [((pts[(i + 1) % 4][0] - pts[i][0]) ** 2 + (pts[(i + 1) % 4][1] - pts[i][1]) ** 2) ** 0.5 for i in range(2)]
        if max(e) / min(e) < 1.3:
            errors.append(f"{sh.get('name')} 长方形太接近正方形，看不出来")
    return errors


def tangram_mark_answer(q):
    """The indexes mode pieces wants marked."""
    t, shapes = q["target"], q["shapes"]
    if t["kind"] == "shape":
        return [i for i, sh in enumerate(shapes) if tangram_classify(sh) == t["shape"]]
    areas = [tangram_area(sh) for sh in shapes]
    want = max(areas) if t["kind"] == "biggest" else min(areas)
    return [i for i, a in enumerate(areas) if abs(a - want) <= 0.03 * want]


def tangram_text(q, ans):
    return f"要点 {len(ans)} 个：" + "、".join(q["shapes"][i]["name"] for i in ans) + "。"


def tangram_board_count(fig, shape):
    return len(fig["shapes"]) if shape == "all" else sum(1 for sh in fig["shapes"] if tangram_classify(sh) == shape)


def tangram_solid_face(fig):
    """The shape of the shaded face of a solid drawn by figure tangram-solid."""
    if fig["k"] == "cyl":
        return "circle"
    w, h, d = fig["dims"]
    a, b = {"front": (w, h), "top": (w, d), "side": (d, h)}[fig["face"]]
    return "sq" if a == b else "rect"


def check_tangram(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fig = q.get("fig", {})
    answer = q["fields"][0]["answer"] if q.get("mode") == "fill" else q.get("answer")
    if q.get("mode") == "pieces":
        for sh in q["shapes"]:
            errors += tangram_shape_errors(sh, q["box"])
        want = tangram_mark_answer(q)
        if want != q.get("answer"):
            errors.append(f"answer 应是 {want}")
        if not want or len(want) == len(q["shapes"]):
            errors.append("要点的不能是零个或全部")
        if q["target"]["kind"] in ("biggest", "smallest"):
            if len(want) != 2 or not all(sh.get("tan") for sh in q["shapes"]):
                errors.append("找最大／最小只用七巧板的 7 块，答案是 2 块")
        if not 5 <= len(q["shapes"]) <= 9:
            errors.append("图形应有 5—9 个")
        if len({sh["name"] for sh in q["shapes"]}) != len(q["shapes"]):
            errors.append("图形名字重复")
        if q.get("answerText") != tangram_text(q, want):
            errors.append("answerText 应写出要点的图形")
        return errors
    for sh in fig.get("items", []) + ([fig["shape"]] if "shape" in fig else []) + fig.get("shapes", []):
        errors += tangram_shape_errors(sh, fig.get("box", [100, 100]))
    if kind == "name":
        want = TANGRAM_NAME[tangram_classify(fig["shape"])]
        if answer != want:
            errors.append(f"答案应是 {want}")
        if any(o not in TANGRAM_KIND for o in q["options"]):
            errors.append("选项应是图形名")
    elif kind == "which":
        hits = [i for i, sh in enumerate(fig["items"]) if tangram_classify(sh) == TANGRAM_KIND[calc["shape"]]]
        if len(hits) != 1 or answer != "ABCD"[hits[0]]:
            errors.append(f"只能有一个{calc['shape']}，答案应是它的字母")
        if q["options"] != list("ABCD"[: len(fig["items"])]):
            errors.append("选项应是图下的字母")
    elif kind == "object":
        if answer != TANGRAM_NAME[TANGRAM_OBJECTS[calc["name"]]] or calc["name"] not in q["prompt"]:
            errors.append(f"{calc['name']} 应是 {TANGRAM_NAME[TANGRAM_OBJECTS[calc['name']]]}")
        if any(o not in TANGRAM_KIND for o in q["options"]):
            errors.append("选项应是图形名")
    elif kind == "fact":
        prompt, right, wrong = TANGRAM_FACTS[calc["fact"]]
        if answer != right or q["prompt"] != prompt:
            errors.append(f"说一说 {calc['fact']} 的题干或答案不对")
        if any(o != right and o not in wrong for o in q["options"]):
            errors.append("选项不在这道题的选项表里")
    elif kind == "grid":
        w, h = fig["w"], fig["h"]
        if calc.get("ask") == "shape":
            want = "正方形" if w == h else "长方形"
            if answer != want:
                errors.append(f"{w}×{h} 格应是 {want}")
        else:  # 对边一样长: the hidden side has as many squares as the side shown
            want = str(w if calc["ask"] == "bottom" else h)
            if str(answer) != want:
                errors.append(f"对边应是 {want} 格")
            if w == h:
                errors.append("对边题要用长方形")
        if not (1 <= w <= 8 and 1 <= h <= 6):
            errors.append("方格图太大")
    elif kind == "solid":
        if fig["k"] not in TANGRAM_SOLID_FACE:
            errors.append("未知立体图形")
        want = TANGRAM_NAME[tangram_solid_face(fig)]
        if answer != want:
            errors.append(f"涂色的面应是 {want}")
    elif kind == "print":
        hits = [o for o in q["options"] if TANGRAM_KIND[calc["shape"]] in TANGRAM_PRINT[o]]
        if hits != [answer]:
            errors.append(f"能印出{calc['shape']}的选项应只有答案：{hits}")
    elif kind == "count":
        n = tangram_board_count(fig, TANGRAM_KIND.get(calc["shape"], calc["shape"]))
        if str(n) != str(answer):
            errors.append(f"数出来应是 {n}")
        if not 1 <= n <= 20:
            errors.append("个数应在 1—20")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


CLOCK_SEC = {"时": 3600, "分": 60, "秒": 1}
CLOCK_FACTS = {"big": 12, "small": 5, "all": 60, "hands": 3, "fastest": "秒针", "short": "时针"}
CLOCK_MOVE = {("时针", "大格"): 1, ("时针", "圈"): 12, ("分针", "小格"): 1, ("分针", "大格"): 5, ("分针", "圈"): 60,
              ("秒针", "小格"): 1, ("秒针", "大格"): 5, ("秒针", "圈"): 60}
CLOCK_HAND_UNIT = {"时针": "时", "分针": "分", "秒针": "秒"}


def clock_text(h, m):
    return f"{h} 时 {m} 分" if m else f"{h} 时"


def clock_where(h, m):
    if m == 0:
        return f"时针指着 {h}，分针指着 12"
    hour = f"时针刚过 {h}，在 {h} 和 {h % 12 + 1} 之间"
    if m % 5 == 0:
        return f"{hour}，分针指着 {m // 5}（{m} 分）"
    return f"{hour}，分针指着 {m // 5 or 12} 后面第 {m % 5} 小格（{m} 分）"


def check_clock(q):
    """钟表小管家: every answer is recomputed from the times and quantities stored in the question."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]

    def ok_time(h, m):
        return isinstance(h, int) and isinstance(m, int) and 1 <= h <= 12 and 0 <= m <= 59

    if q.get("mode") == "hands":
        h, m = q.get("h"), q.get("m")
        if not ok_time(h, m) or (h, m) == (12, 0):
            return ["拨钟的时间要在 1—12 时、0—59 分之间，而且不能是开始的 12 时"]
        if clock_text(h, m) not in q["prompt"] and f"{h}:{m:02d}" not in q["prompt"]:
            errors.append("题干里没有要拨的时间")
        if q.get("answerText") != f"{clock_text(h, m)}：{clock_where(h, m)}":
            errors.append("answerText 和要拨的时间不一致")
        return errors
    if q.get("mode") not in (None, "fill"):
        return [f"未知 mode {q.get('mode')}"]
    if kind == "read":
        h, m = calc.get("h"), calc.get("m")
        if not ok_time(h, m):
            return ["时间不合理"]
        if q.get("figure") != "clock-face" or q.get("clock") != {"h": h, "m": m}:
            errors.append("钟面配图和时间不一致")
        if q.get("mode") == "fill":
            if fields != [str(h), str(m)]:
                errors.append(f"应填 {h} 时 {m} 分")
        elif q.get("answer") != clock_text(h, m):
            errors.append(f"答案应为 {clock_text(h, m)}")
    elif kind == "digital":
        h, m = calc["h"], calc["m"]
        if f"{h}:{m:02d}" not in q["prompt"] or q.get("answer") != clock_text(h, m):
            errors.append(f"{h}:{m:02d} 应是 {clock_text(h, m)}")
    elif kind == "fact":
        want = CLOCK_FACTS.get(calc.get("key"))
        got = fields[0] if q.get("mode") == "fill" else q.get("answer")
        if want is None or str(got) != str(want):
            errors.append(f"钟面知识答案应为 {want}")
    elif kind == "unit":
        if q.get("answer") != calc.get("unit") or sorted(q.get("options", [])) != sorted(CLOCK_SEC):
            errors.append("时间单位答案或选项不对")
    elif kind == "conv":
        n, a, b = calc["n"], calc["from"], calc["to"]
        want = n * CLOCK_SEC[a] / CLOCK_SEC[b]
        if want != int(want) or fields != [str(int(want))] or f"{n} {a}＝" not in q["prompt"]:
            errors.append(f"{n} {a} 应是 {want} {b}")
    elif kind == "move":
        hand, step, n = calc["hand"], calc["step"], calc["n"]
        per = CLOCK_MOVE.get((hand, step))
        if per is None or fields != [str(per * n)] or q["fields"][0].get("unit") != CLOCK_HAND_UNIT[hand]:
            errors.append(f"{hand}走 {n} {step}的答案不对")
        if hand not in q["prompt"]:
            errors.append("题干和指针不一致")
    elif kind == "cmp":
        (x, ux), (y, uy) = calc["a"], calc["b"]
        sa, sb = x * CLOCK_SEC[ux], y * CLOCK_SEC[uy]
        want = ">" if sa > sb else "<" if sa < sb else "="
        if q.get("answer") != want or not q["prompt"].startswith(f"{x} {ux} ○ {y} {uy}"):
            errors.append(f"比较应为 {want}")
    elif kind == "elapsed":
        (h1, m1), (h2, m2) = calc["from"], calc["to"]
        want = (h2 * 60 + m2) - (h1 * 60 + m1)
        if not 0 < want <= 60 or fields != [str(want)]:
            errors.append(f"经过时间应为 {want} 分")
        if f"{h1}:{m1:02d}" not in q["prompt"] or f"{h2}:{m2:02d}" not in q["prompt"]:
            errors.append("题干里的时间和算式不一致")
    elif kind == "sweep":
        a, b = calc["a"], calc["b"]
        if fields != [str(((b - a) % 12) * 5)] or f"从 {a} 走到 {b}" not in q["prompt"]:
            errors.append("分针走过的时间不对")
    elif kind == "hours":
        a, b = calc["a"], calc["b"]
        if fields != [str(b - a)] or not (f"{a} 时" in q["prompt"] and f"{b} 时" in q["prompt"]):
            errors.append("经过几时不对")
    elif kind == "end":
        (h, m0), add = calc["from"], calc["add"]
        e = m0 + add
        if e > 59 or q.get("answer") != clock_text(h, e) or clock_text(h, m0) not in q["prompt"] or f"{add} 分" not in q["prompt"]:
            errors.append(f"结束时间应为 {clock_text(h, e)}")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


def remain_ok(n, k):
    """表内有余数的除法: divisor 2–9, quotient 1–9, remainder 1..k-1."""
    return isinstance(n, int) and isinstance(k, int) and 2 <= k <= 9 and 1 <= n // k <= 9 and n % k >= 1


REMAIN_STEPS = ["商：试商", "乘：除数和商相乘", "减：被除数减去积", "比：余数和除数比一比"]


def check_remain(q):
    """余数小管家: every division is a 表内 division with a remainder; answers recomputed from q.calc / q fields."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    prompt = q.get("prompt", "")
    mode = q.get("mode")
    if mode in ("remain", "longdiv"):
        n, k = q.get("total"), q.get("n")
        if not remain_ok(n, k):
            return [f"{n}÷{k} 不是表内有余数的除法"]
        t, r = n // k, n % k
        if calc.get("n") != n or calc.get("k") != k:
            errors.append("calc 和题目里的数不一致")
        if mode == "remain":
            if q.get("kind") not in ("plates", "groups") or kind != q.get("kind"):
                errors.append("kind 应为 plates 或 groups")
            if not (n <= 32 and k <= 6):
                errors.append("分一分的东西太多，屏幕放不下")
            if q.get("kind") == "plates" and q.get("holder") not in ("plate", "kid", "box"):
                errors.append("holder 不对")
            want = f"{n}÷{k}＝{t}……{r}"
            if not str(q.get("answerText", "")).endswith(want):
                errors.append(f"answerText 应以“{want}”结尾")
            lead = f"平均分给 {k} " if q.get("kind") == "plates" else f"每 {k} "
            if not prompt.startswith(f"{n} ") or lead not in prompt:
                errors.append("题干和算式对不上")
        else:
            want = f"商 {t}，{k}×{t}＝{k * t}，{n}－{k * t}＝{r}：{n}÷{k}＝{t}……{r}"
            if q.get("answerText") != want:
                errors.append(f"answerText 应为 {want}")
            if f"{n}÷{k}" not in prompt or n < 10:
                errors.append("题干和算式对不上")
        return errors
    if kind in ("div", "up", "down", "share"):
        n, k = calc.get("n"), calc.get("k")
        if not remain_ok(n, k):
            return [f"{n}÷{k} 不是表内有余数的除法"]
        t, r = n // k, n % k
        want = {"div": [t, r], "up": [t + 1], "down": [t], "share": [t, r]}[kind]
        if fields != [str(x) for x in want]:
            errors.append(f"应为 {want}")
        if kind == "div" and f"{n}÷{k}＝（　）……（　）" not in prompt:
            errors.append("题干和算式对不上")
        if kind != "div" and not (str(n) in prompt and str(k) in prompt):
            errors.append("题干里没有这两个数")
        if kind == "up" and "至少" not in prompt or kind == "down" and "最多" not in prompt:
            errors.append("题干没有说“至少”或“最多”")
        if f"{n}÷{k}＝{t}……{r}" not in q.get("answerText", ""):
            errors.append("answerText 和算式不一致")
    elif kind == "maxrem":
        k = calc.get("k")
        if fields != [str(k - 1)] or f"除数是 {k}，" not in prompt:
            errors.append(f"应为 {k - 1}")
    elif kind in ("maxdividend", "mindividend"):
        k, t = calc.get("k"), calc.get("t")
        if f"（　）÷{k}＝{t}……（　）" not in prompt or not (2 <= k <= 9 and 1 <= t <= 9):
            errors.append("题干和算式对不上")
        want = [str(k - 1), str(k * t + k - 1)] if kind == "maxdividend" else [str(k * t + 1)]
        if fields != want:
            errors.append(f"应为 {want}")
    elif kind == "minrem":
        if fields != ["1"]:
            errors.append("最小的余数是 1")
    elif kind == "fact":
        if q.get("answer") != "余数一定比除数小":
            errors.append("应为 余数一定比除数小")
    elif kind == "wrong":
        k, t, r = calc.get("k"), calc.get("t"), calc.get("r")
        want = f"{k * t + r}÷{k}＝{t}……{r}"
        if r < k or q.get("answer") != want:
            errors.append(f"写错的算式应为 {want}")
        for o in q.get("options", []):
            if o == want:
                continue
            import re as _re
            m = _re.fullmatch(r"(\d+)÷(\d+)＝(\d+)……(\d+)", str(o))
            if not m:
                errors.append(f"选项 {o} 格式不对")
                continue
            a, b, c, d = map(int, m.groups())
            if not (b * c + d == a and 0 < d < b):
                errors.append(f"选项 {o} 也是错的")
    elif kind == "step":
        i = calc.get("i")
        if q.get("answer") != REMAIN_STEPS[i] or f"第{'一二三四'[i]}步" not in prompt:
            errors.append(f"应为 {REMAIN_STEPS[i]}")
    elif kind == "cmprem":
        (n1, k1), (n2, k2) = calc.get("a"), calc.get("b")
        if not (remain_ok(n1, k1) and remain_ok(n2, k2)):
            return ["不是表内有余数的除法"]
        r1, r2 = n1 % k1, n2 % k2
        want = "＞" if r1 > r2 else "＜" if r1 < r2 else "＝"
        if q.get("answer") != want:
            errors.append(f"应为 {want}")
        if f"{n1}÷{k1} 的余数 ○ {n2}÷{k2} 的余数" not in prompt:
            errors.append("题干和算式对不上")
    elif kind == "pattern":
        n, names = calc.get("n"), calc.get("names", [])
        k = len(names)
        if not remain_ok(n, k) or len(q.get("pattern", {}).get("items", [])) != k:
            return ["规律题的数不对"]
        if q.get("answer") != names[n % k - 1]:
            errors.append(f"应为 {names[n % k - 1]}")
        if f"第 {n} 个" not in prompt:
            errors.append("题干和算式对不上")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


ABACUS_D = "零一二三四五六七八九"
ABACUS_PL = ["千", "百", "十", ""]
ABACUS_NAMES = ["千位", "百位", "十位", "个位"]
ABACUS_CNT = ["千", "百", "十", "一"]


def abacus_digits(n):
    return [n // 1000 % 10, n // 100 % 10, n // 10 % 10, n % 10]


def abacus_read(n):
    """万以内数的读法: from the highest place; one 零 for one or more middle zeros; trailing zeros not read."""
    if n == 10000:
        return "一万"
    if n == 0:
        return "零"
    ds = abacus_digits(n)
    i = next(k for k, d in enumerate(ds) if d)
    if i == 2 and ds[2] == 1:
        return "十" + (ABACUS_D[ds[3]] if ds[3] else "")
    out, zero = "", False
    for k in range(i, 4):
        if ds[k] == 0:
            zero = True
        else:
            out += ("零" if zero else "") + ABACUS_D[ds[k]] + ABACUS_PL[k]
            zero = False
    return out


def abacus_made_of(n):
    parts = [f"{d} 个{ABACUS_CNT[k]}" for k, d in enumerate(abacus_digits(n)) if d]
    return parts[0] if len(parts) == 1 else "、".join(parts[:-1]) + "和 " + parts[-1]


def abacus_rods(n):
    out = []
    for k, d in enumerate(abacus_digits(n)):
        how = "不拨" if d == 0 else f"拨 {d} 颗下珠" if d < 5 else "拨 1 颗上珠" if d == 5 else f"拨 1 颗上珠和 {d - 5} 颗下珠"
        out.append(ABACUS_NAMES[k] + how)
    return "，".join(out)


def abacus_nice(n):
    """numbers whose reading is asked or given never have 2 in 千位/百位 (二千 / 两千 both heard)"""
    s = str(n)
    return not (len(s) >= 3 and "2" in s[: len(s) - 2])


ABACUS_FACTS = {"最小的两位数是几？": 10, "最大的两位数是几？": 99, "最小的三位数是几？": 100, "最大的三位数是几？": 999,
                "最小的四位数是几？": 1000, "最大的四位数是几？": 9999, "最小的五位数是几？": 10000, "最大的五位数是几？": 99999,
                "最大的三位数添上 1 是几？": 1000, "最大的四位数添上 1 是几？": 10000, "最小的四位数和最大的三位数相差几？": 1,
                "10 个一百是多少？": 1000, "10 个一千是多少？": 10000, "多少个一百是一千？": 10, "4 个千是多少？": 4000}
ABACUS_CHOICES = {"算盘中间把上珠和下珠隔开的横木叫什么？": "梁", "算盘上穿珠子的一根一根竖杆叫什么？": "档",
                  "算盘上，一颗上珠表示几？": "5", "算盘上，一颗下珠表示几？": "1", "算盘由框、梁、档、上珠和什么组成？": "下珠",
                  "从右边起，第三位是什么位？": "百位", "从右边起，第五位是什么位？": "万位"}


def check_abacus(q):
    """算盘数万千: every answer is recomputed from q.calc (readings by abacus_read)."""
    errors, calc, mode = [], q.get("calc") or {}, q.get("mode")
    kind, p, n = calc.get("kind"), q.get("prompt", ""), calc.get("n")
    nums = lambda: [f["answer"] for f in q.get("fields", [])]
    want = lambda *xs: nums() == [str(x) for x in xs] or errors.append(f"填空答案应为 {xs}，现为 {nums()}")
    if mode == "abacus":
        if not isinstance(n, int) or not 1 <= n <= 9999 or q.get("target") != n:
            return [f"算盘题的数不对：{n} / {q.get('target')}"]
        if kind == "digits":
            ok = p == f"在算盘上拨出 {n}。"
        elif kind == "words":
            ok = p == f"在算盘上拨出“{abacus_read(n)}”。" and abacus_nice(n)
        elif kind == "makeup":
            ok = p == f"拨出由 {abacus_made_of(n)}组成的数。"
        else:
            return [f"未知的算盘题：{kind}"]
        if not ok:
            errors.append("题干和要拨的数对不上")
        if q.get("answerText") != f"拨出 {n}：{abacus_rods(n)}":
            errors.append("answerText 不对")
        return errors
    if mode == "fill":
        if kind == "frame":
            if q.get("figure") != "abacus-frame" or q.get("abacus") != abacus_digits(n) or not 1 <= n <= 9999:
                errors.append("算盘图和数对不上")
            want(n)
        elif kind == "write":
            if p != f"“{abacus_read(n)}”写作几？" or not abacus_nice(n):
                errors.append("题干读法不对")
            want(n)
        elif kind == "make":
            if p != f"{abacus_made_of(n)}组成的数是几？":
                errors.append("题干的组成不对")
            want(n)
        elif kind == "split":
            if not p.startswith(f"{n} 由"):
                errors.append("题干的数不对")
            ds = abacus_digits(n)
            ks = [k for k in range(4) if ds[k]]
            want(*[ds[k] for k in ks])
            if [f.get("unit") for f in q.get("fields", [])] != [f"个{ABACUS_CNT[k]}" for k in ks]:
                errors.append("计数单位不对")
        elif kind in ("unit", "fact"):
            if ABACUS_FACTS.get(p) != calc.get("value"):
                errors.append("事实不对")
            want(calc.get("value"))
        else:
            errors.append(f"未知的填空题：{kind}")
        return errors
    # choice
    ans = str(q.get("answer"))
    opts = [str(o) for o in q.get("options", [])]
    if len(opts) < 3 or len(set(opts)) != len(opts) or ans not in opts:
        errors.append("选项不对")
    if kind == "read":
        exp = abacus_read(n)
        if p != f"{n} 读作什么？" or not abacus_nice(n):
            errors.append("题干的数不对")
        if len({o for o in opts}) != len(opts):
            errors.append("读法选项重复")
    elif kind == "write_choice":
        exp = str(n)
        if p != f"“{abacus_read(n)}”写作哪个数？" or not abacus_nice(n):
            errors.append("题干读法不对")
        if sum(1 for o in opts if o.isdigit() and abacus_read(int(o)) == abacus_read(n)) != 1:
            errors.append("有别的选项读法一样")
    elif kind in ("nozero", "onezero"):
        ns = calc.get("ns") or []
        if sorted(opts) != sorted(map(str, ns)):
            errors.append("选项和数对不上")
        hit = [x for x in ns if ("零" in abacus_read(x)) == (kind == "onezero")]
        if len(hit) != 1:
            return errors + [f"符合的数不唯一：{hit}"]
        exp = str(hit[0])
    elif kind == "digit":
        k = calc.get("k")
        d = abacus_digits(n)[k]
        if str(n).count(str(d)) != 1 or p != f"{n} 里的“{d}”表示什么？":
            errors.append("数字在这个数里不唯一或题干不对")
        exp = f"{d} 个{ABACUS_CNT[k]}"
    elif kind == "fact":
        exp = ABACUS_CHOICES.get(p)
        if exp is None:
            return errors + ["未知的算盘／数位题"]
    else:
        return errors + [f"未知的选择题：{kind}"]
    if ans != exp:
        errors.append(f"答案应为 {exp}，现为 {ans}")
    return errors


MULTDIV_WHICH = {"each_total": "乘法", "times": "乘法", "share": "除法", "contain": "除法", "ratio": "除法", "base": "除法"}
MULTDIV_MEANS = {"n": "相同加数的个数", "b": "相同的加数"}
MULTDIV_RULES = {"记忆口诀：求“多少”用乘法，求“几倍”用（　）。": "除法", "题目里有“平均分成……份”，一般用什么方法？": "除法",
                 "“每……一共……”、“几个几”的问题，一般用什么方法？": "乘法"}
MULTDIV_FACTS = {"0 乘任何数，得数是多少？": "0", "1 乘任何数，得数是多少？": "这个数本身",
                 "任何数除以 1，得数是多少？": "这个数本身", "0 除以任何不是 0 的数，得数是多少？": "0"}


def multdiv_nums(text):
    import re
    return [int(n) for n in re.findall(r"\d+", text)]


def multdiv_value(expr):
    """a×b or a÷b (exact) → int, else None"""
    import re
    m = re.fullmatch(r"(\d+)([×÷＋－])(\d+)", expr)
    if not m:
        return None
    a, s, b = int(m.group(1)), m.group(2), int(m.group(3))
    if s == "×":
        return a * b
    if s == "÷":
        return a // b if b and a % b == 0 else None
    return a + b if s == "＋" else a - b


def multdiv_solve(expr):
    """values 0..81 for □ that make expr (like □×7＝0) true"""
    left, right = expr.split("＝")
    out = []
    for v in range(82):
        sides = []
        for side in (left, right):
            side = side.replace("□", str(v))
            sides.append(int(side) if side.isdigit() else multdiv_value(side))
        if None not in sides and sides[0] == sides[1] and not ("÷0" in left.replace("□", str(v))):
            out.append(v)
    return out


def multdiv_table(*nums):
    """表内乘除法: factors 1–9"""
    return all(1 <= n <= 9 for n in nums)


def multdiv_groups(q):
    errors = []
    a, n, t, kind = q.get("a"), q.get("n"), q.get("t"), q.get("kind")
    A, B = q.get("names", ["", ""])
    u = q.get("unit", "")
    if t != a * n:
        errors.append(f"t 应为 {a}×{n}＝{a * n}")
    if not (2 <= a <= 9 and 2 <= n <= 9 and t <= 30):
        errors.append("动手题的数太大了（每份 2—9，份数 2—9，总数不超过 30）")
    if not q.get("item") or not u:
        errors.append("缺少图案或单位")
    if kind == "times":
        nums, sent = [a, n], f"{a}×{n}＝{t}（{u}）"
        text = f"摆 {n} 份，每份 {a} {u}；{sent}"
        want = f"{A}有 {a} {u}"
        ask = f"{B}的"
    elif kind == "ratio":
        nums, sent = [a, t], f"{t}÷{a}＝{n}"
        text = f"每 {a} {u}圈一份，圈了 {n} 份；{sent}，{B}的是{A}的 {n} 倍"
        want = f"{A}有 {a} {u}"
        ask = f"{B}有 {t} {u}"
    elif kind == "base":
        nums, sent = [t, n], f"{t}÷{n}＝{a}（{u}）"
        text = f"平均分成 {n} 份，每份 {a} {u}；{sent}"
        want = f"{A}有 {t} {u}"
        ask = f"是{B}的 {n} 倍"
    else:
        return errors + [f"未知的 kind {kind}"]
    if multdiv_nums(q["prompt"]) != nums:
        errors.append(f"题干里的数应为 {nums}")
    if want not in q["prompt"] or ask not in q["prompt"]:
        errors.append("题干和图里的名字、数对不上")
    if q.get("sentence") != sent:
        errors.append(f"算式应为 {sent}")
    if q.get("answerText") != text:
        errors.append(f"answerText 应为 {text}")
    return errors


def check_multdiv(q):
    """乘除小侦探: 表内乘除法; every answer is recomputed from q.calc (groups from a, n, t)."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    nums = multdiv_nums(q["prompt"])
    if any(x > 81 for x in nums):
        errors.append("数超过了 81")
    if q.get("mode") == "groups":
        errors += multdiv_groups(q)
    elif kind == "count":
        b, n = calc["b"], calc["n"]
        if q["prompt"] != f"{'＋'.join([str(b)] * n)} 表示几个 {b} 相加？" or fields != [str(n)]:
            errors.append(f"应为 {n} 个 {b}")
    elif kind == "product":
        b, n = calc["b"], calc["n"]
        if not multdiv_table(b, n) or fields != [str(b * n)] or nums[:2] != [n, b]:
            errors.append(f"应为 {b * n}")
    elif kind == "means":
        b, n, ask = calc["b"], calc["n"], calc["ask"]
        x = n if ask == "n" else b
        if b == n or q["answer"] != MULTDIV_MEANS[ask] or f"这里的 {x} 表示" not in q["prompt"] \
                or not q["prompt"].startswith("＋".join([str(b)] * n) + f" 可以写成 {n}×{b}"):
            errors.append(f"应为 {MULTDIV_MEANS[ask]}")
    elif kind == "div":
        t, d = calc["t"], calc["d"]
        if t % d or not multdiv_table(d, t // d):
            errors.append("要能用表内除法除尽")
        elif fields != [str(t // d)]:
            errors.append(f"应为 {t // d}")
        if nums[:2] != [t, d]:
            errors.append("题干里的数和算式不一致")
        if "pic" in q and (q["pic"]["groups"] * q["pic"]["each"] != t or q["pic"]["groups"] != d):
            errors.append("图和题干不一致")
    elif kind == "pic":
        g, e = calc["groups"], calc["each"]
        if fields != [str(g), str(g * e)] or q.get("pic", {}).get("groups") != g or q["pic"].get("each") != e:
            errors.append(f"应为 {g} 个 {e}，一共 {g * e}")
    elif kind == "mul":
        a, n = calc["a"], calc["n"]
        if not multdiv_table(a, n) or fields != [str(a * n)] or nums != [a, n]:
            errors.append(f"应为 {a}×{n}＝{a * n}")
    elif kind == "ratio":
        t, a = calc["t"], calc["a"]
        if t % a or not multdiv_table(a, t // a) or fields != [str(t // a)] or nums != [a, t]:
            errors.append(f"应为 {t}÷{a}")
    elif kind == "base":
        t, n = calc["t"], calc["n"]
        if t % n or not multdiv_table(n, t // n) or fields != [str(t // n)] or nums != [t, n]:
            errors.append(f"应为 {t}÷{n}")
    elif kind == "which":
        typ = calc["type"]
        if q["answer"] != MULTDIV_WHICH.get(typ):
            errors.append(f"应为 {MULTDIV_WHICH.get(typ)}")
        if calc["t"] != calc["a"] * calc["n"]:
            errors.append("数不成立")
    elif kind == "pick":
        typ, a, n, t = calc["type"], calc["a"], calc["n"], calc["t"]
        want = {"each_total": f"{a}×{n}", "times": f"{a}×{n}", "share": f"{t}÷{n}", "contain": f"{t}÷{a}",
                "ratio": f"{t}÷{a}", "base": f"{t}÷{n}"}.get(typ)
        if t != a * n or q["answer"] != want:
            errors.append(f"应为 {want}")
        if q["answer"] in [o for o in q["options"] if o != q["answer"]]:
            errors.append("选项重复")
    elif kind == "rule":
        if q["answer"] != MULTDIV_RULES.get(q["prompt"]):
            errors.append(f"应为 {MULTDIV_RULES.get(q['prompt'])}")
    elif kind == "fact":
        if q["answer"] != MULTDIV_FACTS.get(q["prompt"]):
            errors.append(f"应为 {MULTDIV_FACTS.get(q['prompt'])}")
    elif kind == "zero_of":
        zeros = [o for o in q["options"] if multdiv_value(o) == 0]
        if zeros != [q["answer"]]:
            errors.append("要恰好有一个选项得 0")
    elif kind == "blank":
        expr = calc["expr"]
        sol = multdiv_solve(expr)
        if len(sol) != 1:
            errors.append(f"□ 的答案不唯一：{sol}")
        elif fields != [str(sol[0])]:
            errors.append(f"应为 {sol[0]}")
        if q["prompt"] != f"填一填：{expr}":
            errors.append("题干和算式不一致")
    else:
        errors.append(f"未知的 calc.kind {kind}")
    return errors


APPROX_ROUND = {1: "几十", 10: "几百", 100: "几千"}
APPROX_EXACTNESS = {"超市营业员要收顾客多少钱": "精确计算", "春游前想知道大约要带多少钱": "估算",
                    "收银台要算出该找回多少钱": "精确计算"}
APPROX_CUES = ("大约", "可能", "差不多", "大概", "越", "接近")


def approx_round(n, unit):
    return (n + unit // 2) // unit * unit


def approx_val(text):
    """value of "3000＋500" / "1200" / "900－400" """
    text = str(text).replace("＋", "+").replace("－", "-")
    if "+" in text:
        a, b = text.split("+")
        return int(a) + int(b)
    if "-" in text:
        a, b = text.split("-")
        return int(a) - int(b)
    return int(text)


def approx_up(n):
    return -(-n // 100) * 100


def approx_down(n):
    return n // 100 * 100


def check_approx(q):
    """估一估比一比: every answer is recomputed from the question's numbers (q.calc, or n/lo/step, cards)."""
    errors, mode, p = [], q.get("mode"), q.get("prompt", "")
    calc = q.get("calc") or {}
    kind = calc.get("kind")
    nums = lambda: [f["answer"] for f in q.get("fields", [])]
    want = lambda *xs: nums() == [str(x) for x in xs] or errors.append(f"填空答案应为 {list(xs)}，现为 {nums()}")
    if mode == "nearline":
        n, lo, hi, step = q.get("n"), q.get("lo"), q.get("hi"), q.get("step")
        if step not in (1, 10, 100) or hi != lo + 10 * step or lo % (10 * step) or not lo < n < hi or n >= 10000:
            return [f"数线不对：{lo}—{hi}，每格 {step}，数 {n}"]
        if step > 1 and n % step * 2 == step:
            errors.append("数正好在两个刻度中间，最近的刻度不唯一")
        tick = approx_round(n, step) if step > 1 else n
        end = approx_round(n, 10 * step)
        if q.get("answer") != {"tick": tick, "end": end}:
            errors.append(f"答案应为刻度 {tick}、约是 {end}，现为 {q.get('answer')}")
        if f"{n} 大约在数线上" not in p or f"约是{APPROX_ROUND[step]}" not in p:
            errors.append("题干和数线对不上")
        if q.get("answerText") != f"离 {n} 最近的刻度是 {tick}；{n} 约是 {end}":
            errors.append("answerText 不对")
    elif mode == "order":
        cards, d = q.get("cards") or [], q.get("dir")
        if len(cards) < 3 or len(set(cards)) != len(cards) or any(not 0 < c < 10000 for c in cards):
            errors.append(f"数卡不对：{cards}")
        exp = sorted(cards, reverse=d == "down")
        if d not in ("up", "down") or q.get("answer") != exp:
            errors.append(f"顺序应为 {exp}")
        word = "从小到大" if d == "up" else "从大到小"
        if word not in p:
            errors.append("题干的顺序方向不对")
        sign = " ＜ " if d == "up" else " ＞ "
        if q.get("answerText") != sign.join(map(str, exp)):
            errors.append("answerText 不对")
    elif kind == "sign":
        a, b = approx_val(calc["left"]), approx_val(calc["right"])
        exp = ">" if a > b else "<" if a < b else "="
        if q.get("answer") != exp or q.get("options") != [">", "<", "="]:
            errors.append(f"答案应为 {exp}")
        if f"{calc['left']} ○ {calc['right']}" not in p:
            errors.append("题干和算式对不上")
    elif kind == "box":
        tpl, sign, other = calc["tpl"], calc["sign"], calc["other"]
        sols = [d for d in range(10) if tpl.replace("□", str(d))[0] != "0"
                and ((sign == "<" and int(tpl.replace("□", str(d))) < other) or (sign == ">" and int(tpl.replace("□", str(d))) > other))]
        if not sols or tpl.count("□") != 1:
            return ["□ 里没有能填的数"]
        want(max(sols) if calc["want"] == "max" else min(sols))
        shown = "＜" if sign == "<" else "＞"
        if f"{tpl} {shown} {other}" not in p or ("最大" if calc["want"] == "max" else "最小") not in p:
            errors.append("题干和式子对不上")
    elif kind == "most":
        ns = calc["nums"]
        exp = max(ns) if calc["want"] == "max" else min(ns)
        if q.get("answer") != exp or sorted(q.get("options", [])) != sorted(ns):
            errors.append(f"答案应为 {exp}，选项应为 {ns}")
    elif kind == "digits":
        ds = calc["digits"]
        import itertools
        made = [int("".join(map(str, p_))) for p_ in itertools.permutations(ds) if p_[0] != 0]
        want(max(made) if calc["want"] == "max" else min(made))
        if "、".join(map(str, ds)) not in p:
            errors.append("题干数字卡片不对")
    elif kind == "exact":
        cue = any(c in p for c in APPROX_CUES)
        if cue != calc["approx"]:
            errors.append("题里有没有“大约”“可能”这类词，和准确数/近似数对不上")
        if q.get("answer") != ("近似数" if calc["approx"] else "准确数") or str(calc["n"]) not in p:
            errors.append("准确数/近似数答案不对")
    elif kind == "round":
        n, unit = calc["n"], calc["to"]
        want(approx_round(n, unit))
        if f"{n} 约是{ {1000: '几千', 100: '几百', 10: '几十'}[unit]}" not in p:
            errors.append("题干和近似到的数位对不上")
    elif kind == "which":
        t, unit = calc["target"], calc["to"]
        good = [o for o in q.get("options", []) if approx_round(o, unit) == t]
        if good != [q.get("answer")]:
            errors.append(f"约是 {t} 的选项应只有答案一个，现为 {good}")
    elif kind == "calc":
        a, op, b = calc["a"], calc["op"], calc["b"]
        if a % 100 or b % 100:
            errors.append("不是整百、整千数")
        want(a + b if op == "+" else a - b)
        if f"{a}{'＋' if op == '+' else '－'}{b}" not in p:
            errors.append("题干和算式对不上")
    elif kind == "split":
        a, op, b, unit = calc["a"], calc["op"], calc["b"], calc["unit"]
        want(a // unit, b // unit, a + b if op == "+" else a - b)
        if a % unit or b % unit:
            errors.append("不是整百、整千数")
    elif kind == "enough":
        money, (a, b) = calc["money"], calc["prices"]
        exact_ok = a + b <= money
        if exact_ok and approx_up(a) + approx_up(b) > money:
            errors.append("往大估说明不了够")
        if not exact_ok and approx_down(a) + approx_down(b) <= money:
            errors.append("往小估说明不了不够")
        if q.get("answer") != ("够" if exact_ok else "不够") or f"带了 {money} 元" not in p or f"{a} 元" not in p or f"{b} 元" not in p:
            errors.append("够不够答案或题干不对")
    elif kind == "way":
        money, (a, b) = calc["money"], calc["prices"]
        ok = a + b <= money
        if ok != calc["enough"] or (ok and approx_up(a) + approx_up(b) > money) or (not ok and approx_down(a) + approx_down(b) <= money):
            errors.append("够不够和估法对不上")
        if q.get("answer") != ("往大估" if ok else "往小估"):
            errors.append("估大估小答案不对")
    elif kind == "prepare":
        a, b = calc["prices"]
        exp = approx_up(a) + approx_up(b)
        if q.get("answer") != exp:
            errors.append(f"答案应为 {exp}")
        if any(o != exp and o >= a + b for o in q.get("options", [])):
            errors.append("有别的选项也够，答案不唯一")
    elif kind == "exactness":
        if q.get("answer") != APPROX_EXACTNESS.get(calc["ask"]) or calc["ask"] not in p:
            errors.append("估算/精确计算答案不对")
    else:
        errors.append(f"未知题目类型 {mode or kind}")
    return errors


ADD10K_SIGN = {"+": "＋", "-": "－"}
ADD10K_FIX = {"carry": "忘了加进位的 1", "borrow": "忘了减去退位的 1", "bigsmall": "不够减时倒过来减了",
              "align": "数位没有对齐", "right": "没有错，算对了"}
ADD10K_PLACE = ["个位", "十位", "百位", "千位"]
ADD10K_FACTS = {"加数＝（　）": "和－另一个加数", "减数＝（　）": "被减数－差", "被减数＝（　）": "减数＋差",
                "差＝（　）": "被减数－减数"}


def add10k_calc(a, op, b):
    return a + b if op == "+" else a - b


def add10k_dig(n, i):
    return n // 10 ** i % 10


def add10k_marks(a, op, b):
    """Columns (1 = 十位, 2 = 百位) that get a carry 1 (a carry comes into them) or a borrow dot (they lend 1)."""
    out, c = [], 0
    for i in range(3):
        if op == "+":
            c = 1 if add10k_dig(a, i) + add10k_dig(b, i) + c >= 10 else 0
        else:
            c = 1 if add10k_dig(a, i) - c < add10k_dig(b, i) else 0
        if c and i < 2:
            out.append(i + 1)
    return out


def add10k_expr(a, op, b):
    return f"{a}{ADD10K_SIGN[op]}{b}"


def add10k_range(a, op, b, two_digit_b=False):
    """三位数加减三位数 (找错的数位没对齐题 b 是两位数); 加法的和最多 1998, 减法的差至少 100."""
    errors = []
    lo_b = 10 if two_digit_b else 100
    if not (100 <= a <= 999 and lo_b <= b <= 999):
        errors.append(f"{add10k_expr(a, op, b)} 不是三位数加减三位数")
    r = add10k_calc(a, op, b)
    if op == "-" and not 100 <= r <= 899:
        errors.append(f"{add10k_expr(a, op, b)} 的差应在 100—899")
    return errors


def add10k_shown(a, op, b, kind):
    r = add10k_calc(a, op, b)
    m = add10k_marks(a, op, b)
    if kind == "right":
        return r
    if kind == "carry":
        return r - 10 ** m[0] if m else None
    if kind == "borrow":
        return r + 10 ** m[0] if m else None
    if kind == "bigsmall":
        return sum(abs(add10k_dig(a, i) - add10k_dig(b, i)) * 10 ** i for i in range(3))
    if kind == "align":
        return add10k_calc(a, op, b * 10)


def add10k_fix_kinds(a, op, b):
    m, kinds = add10k_marks(a, op, b), ["right"]
    if op == "+" and m:
        kinds.append("carry")
    if op == "-" and m:
        kinds += ["borrow", "bigsmall"]
    if b < 100:
        kinds.append("align")
    return kinds


def add10k_up(n):
    return -(-n // 100) * 100


def add10k_down(n):
    return n // 100 * 100


def check_add10k(q):
    """万以内加减法: every answer is recomputed from the numbers in q / q.calc / q.sheet."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "colcalc":
        a, op, b = q["a"], q["op"], q["b"]
        errors += add10k_range(a, op, b)
        r = add10k_calc(a, op, b)
        if q["answer"] != r:
            errors.append(f"得数应为 {r}")
        if q.get("marks") != add10k_marks(a, op, b):
            errors.append(f"进位/退位标记应为 {add10k_marks(a, op, b)}")
        if add10k_expr(a, op, b) not in q["prompt"]:
            errors.append("题干里没有这道算式")
        if not q.get("answerText", "").startswith(f"{add10k_expr(a, op, b)}＝{r}"):
            errors.append("answerText 和得数不一致")
        for i in add10k_marks(a, op, b):
            if ADD10K_PLACE[i] not in q.get("answerText", ""):
                errors.append(f"answerText 没说{ADD10K_PLACE[i]}的标记")
        if f"得 {r}。" not in q["explanation"]:
            errors.append("讲解里的得数不对")
    elif kind == "how":
        a, op, b = calc["a"], calc["op"], calc["b"]
        errors += add10k_range(a, op, b)
        c = add10k_calc(a, op, b)
        if f"{add10k_expr(a, op, b)}＝{c}" not in q["prompt"]:
            errors.append("题干里的算式不对")
        S = ADD10K_SIGN
        good = ({f"{c}{S['-']}{a}", f"{c}{S['-']}{b}", f"{b}{S['+']}{a}"} if op == "+"
                else {f"{c}{S['+']}{b}", f"{a}{S['-']}{c}"})
        ok = [o for o in q["options"] if o in good]
        if ok != [q["answer"]]:
            errors.append(f"能用来验算的选项应只有答案，实际 {ok}")
    elif kind == "verify":
        e = calc["expr"]
        x, sign, y = (e.partition("－") if "－" in e else e.partition("＋"))
        val = int(x) - int(y) if sign == "－" else int(x) + int(y)
        if str(val) != q["fields"][0]["answer"]:
            errors.append(f"答案应为 {val}")
        if e not in q["prompt"]:
            errors.append("题干里没有验算的算式")
        import re
        m = re.search(r"验算 (\d+)([＋－])(\d+)＝(\d+)", q["prompt"])
        if not m:
            errors.append("题干里没有原算式")
        else:
            a, op, b, c = int(m[1]), "+" if m[2] == "＋" else "-", int(m[3]), int(m[4])
            if add10k_calc(a, op, b) != c:
                errors.append("原算式本身算错了")
            if val != (b if op == "+" else a):
                errors.append("验算结果应是另一个加数 / 被减数")
    elif kind == "judge":
        a, op, b, s = calc["a"], calc["op"], calc["b"], calc["shown"]
        errors += add10k_range(a, op, b)
        want = "算对了" if add10k_calc(a, op, b) == s else "算错了"
        if q["answer"] != want:
            errors.append(f"答案应为 {want}")
        if f"{add10k_expr(a, op, b)}＝{s}" not in q["prompt"]:
            errors.append("题干里的算式不对")
    elif kind == "box":
        form, a, op, b = calc["form"], calc["a"], calc["op"], calc["b"]
        errors += add10k_range(a, op, b)
        c = add10k_calc(a, op, b)
        S = ADD10K_SIGN[op]
        shown = {"p+b": f"□{S}{b}＝{c}", "a+p": f"{a}{S}□＝{c}", "p-b": f"□{S}{b}＝{c}", "a-p": f"{a}{S}□＝{c}"}[form]
        ans = a if form in ("p+b", "p-b") else b
        if shown not in q["prompt"]:
            errors.append(f"题干应为 {shown}")
        if q["fields"][0]["answer"] != str(ans):
            errors.append(f"□ 应为 {ans}")
        if op != ("+" if form in ("p+b", "a+p") else "-"):
            errors.append("form 和加减号不一致")
    elif kind == "fix":
        a, op, b, err = calc["a"], calc["op"], calc["b"], calc["error"]
        errors += add10k_range(a, op, b, two_digit_b=(err == "align"))
        kinds = add10k_fix_kinds(a, op, b)
        if err not in kinds:
            errors.append(f"{add10k_expr(a, op, b)} 不会出现“{ADD10K_FIX.get(err)}”这种错")
            return errors
        s = add10k_shown(a, op, b, err)
        want_b = (f"{b} " if err == "align" else f"{b}").rjust(4)
        if q["sheet"]["rows"] != [f"{a:>4}", want_b, f"{s:>4}"] or not 100 <= s <= 999:
            errors.append(f"竖式图应写 {a}/{want_b.strip()}/{s}")
        if q["answer"] != ADD10K_FIX[err]:
            errors.append(f"答案应为 {ADD10K_FIX[err]}")
        clash = [k for k in kinds if k not in (err, "align") and add10k_shown(a, op, b, k) == s]
        if clash:
            errors.append(f"写出的得数也像“{ADD10K_FIX[clash[0]]}”")
        if add10k_expr(a, op, b) not in q["prompt"]:
            errors.append("题干里没有这道算式")
    elif kind == "up":
        a, b = calc["a"], calc["b"]
        want = f"{add10k_up(a) + add10k_up(b)} 元"
        if q["answer"] != want:
            errors.append(f"答案应为 {want}")
        if f"{a} 元" not in q["prompt"] or f"{b} 元" not in q["prompt"]:
            errors.append("题干里没有两个价钱")
    elif kind == "enough":
        a, b, money = calc["a"], calc["b"], calc["money"]
        want = "够" if a + b <= money else "不够"
        if q["answer"] != want:
            errors.append(f"答案应为 {want}")
        # the estimate must decide it: 往高处估 still fits, or 往低处估 already too much
        if not (add10k_up(a) + add10k_up(b) <= money or add10k_down(a) + add10k_down(b) >= money):
            errors.append("这道够不够用估算判断不出来")
        if f"带了 {money} 元" not in q["prompt"]:
            errors.append("题干里没有带的钱")
    elif kind in ("total", "change", "left", "diff"):
        a, op, b = calc["a"], calc["op"], calc["b"]
        if {"total": "+", "change": "-", "left": "-", "diff": "-"}[kind] != op:
            errors.append("加减法用错了")
        r = add10k_calc(a, op, b)
        if not 1 <= r <= 999:
            errors.append("得数应在 1—999")
        if q["fields"][0]["answer"] != str(r):
            errors.append(f"答案应为 {r}")
        if f"{a}" not in q["prompt"] or f"{b}" not in q["prompt"]:
            errors.append("题干里没有两个数")
    elif kind == "rule":
        fact = next((v for k, v in ADD10K_FACTS.items() if q["prompt"].endswith("：" + k)), None)
        if fact is None:
            errors.append("不认识的关系题")
        elif q["answer"] != fact:
            errors.append(f"答案应为 {fact}")
    else:
        errors.append(f"未知的题型 {kind}")
    return errors


COVER_LEN = {"平方厘米": "厘米", "平方分米": "分米", "平方米": "米"}
COVER_RATE = {"平方厘米": 1, "平方分米": 100, "平方米": 10000}
COVER_NEAR1 = {"小骰子的一个面": "平方厘米", "电脑键盘上一个小按键": "平方厘米", "成人手掌": "平方分米",
               "魔方的一个面": "平方分米", "小方桌桌面": "平方米", "四个小朋友手拉手围成的正方形": "平方米"}
COVER_SUIT = {"一张邮票": "平方厘米", "课桌桌面": "平方分米", "教室地面": "平方米", "数学书封面": "平方分米",
              "一块黑板": "平方米", "橡皮的一个面": "平方厘米", "一个篮球场": "平方米", "一片树叶": "平方厘米"}
COVER_FACTS = {"meaning": "面积", "cm2": "1 平方厘米", "cannot": ("不能比，意义和单位都不同", "不对，周长和面积不能比")}
COVER_TASKS = {"给相框四周镶一圈金边，求金边有多长": "周长", "给桌面铺一块桌布，求桌布有多大": "面积",
               "沿着操场跑一圈，求跑了多少米": "周长", "给教室地面铺地砖，求地面有多大": "面积",
               "给菜地围一圈篱笆，求篱笆有多长": "周长", "给墙面刷油漆，求要刷的墙面有多大": "面积"}


def cover_bigger(na, nb):
    return "A 大" if na > nb else "B 大" if nb > na else "一样大"


def check_cover(q):
    """面积铺一铺: every answer is recomputed from the sizes, units and cells stored in the question."""
    errors = []
    mode = q.get("mode")
    if mode == "cover":
        w, h, unit, kind = q.get("w"), q.get("h"), q.get("unit"), q.get("kind")
        if not (isinstance(w, int) and isinstance(h, int) and 2 <= w <= 7 and 2 <= h <= 6):
            return ["铺一铺的长方形要在 2—7 格宽、2—6 格高之间"]
        if unit not in ("平方厘米", "平方分米") or kind not in ("full", "rowcol"):
            return ["铺一铺的单位或 kind 不对"]
        a = w * h
        if kind == "full":
            want = f"铺满要 {a} 个 1 {unit}的小正方形，面积是 {a} {unit}"
            if a == 2 * (w + h):
                errors.append("面积和周长的数相同，看不出是不是数成了周长")
        else:
            want = f"每行 {w} 个，{h} 行：{w}×{h}＝{a}（{unit}）"
        if q.get("answerText") != want:
            errors.append(f"answerText 应为 {want}")
        if f"1 {unit}" not in q.get("prompt", "") or f"{a} {unit}" not in q.get("explanation", ""):
            errors.append("题干或解析的单位、面积不对")
        return errors
    if mode not in (None, "fill"):
        return [f"未知 mode {mode}"]
    calc = q.get("calc", {})
    k = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    got = q.get("answer")
    if k == "near1":
        if got != COVER_NEAR1.get(calc["item"]) or calc["item"] not in q["prompt"]:
            errors.append(f"{calc['item']}大约是 1 {COVER_NEAR1.get(calc['item'])}")
    elif k == "suit":
        if got != COVER_SUIT.get(calc["item"]) or f"{calc['item']}的面积大约是 {calc['n']}（" not in q["prompt"]:
            errors.append(f"{calc['item']}应选 {COVER_SUIT.get(calc['item'])}")
    elif k == "fact":
        want = COVER_FACTS.get(calc.get("key"))
        if got not in (want if isinstance(want, tuple) else (want,)):
            errors.append(f"答案应为 {want}")
    elif k == "count":
        shapes = q.get("grid", {}).get("shapes", [])
        if q.get("figure") != "cover-grid" or len(shapes) != 2:
            return ["比一比要有 A、B 两个图形的方格图"]
        cells = [tuple(c) for s in shapes for c in s["cells"]]
        if len(cells) != len(set(cells)):
            errors.append("两个图形的方格重叠了")
        if got != cover_bigger(len(shapes[0]["cells"]), len(shapes[1]["cells"])):
            errors.append("比一比的答案和格数不一致")
    elif k == "rect":
        w, h, unit = calc["w"], calc["h"], calc["unit"]
        if fields != [str(w * h)] or q["fields"][0].get("unit") != unit:
            errors.append(f"面积应为 {w * h} {unit}")
        if f"{w} {COVER_LEN[unit]}" not in q["prompt"] or f"{h} {COVER_LEN[unit]}" not in q["prompt"]:
            errors.append("题干里的长、宽和算式不一致")
        if "rect" in q and q["rect"] != {"w": w, "h": h, "unit": COVER_LEN[unit]}:
            errors.append("配图的长、宽和题干不一致")
    elif k == "square":
        s, unit = calc["s"], calc["unit"]
        if fields != [str(s * s)] or q["fields"][0].get("unit") != unit or f"边长是 {s} {COVER_LEN[unit]}" not in q["prompt"]:
            errors.append(f"正方形面积应为 {s * s} {unit}")
        if q.get("rect") != {"w": s, "h": s, "unit": COVER_LEN[unit], "square": True}:
            errors.append("配图和边长不一致")
    elif k == "width":
        area, w, unit = calc["area"], calc["w"], calc["unit"]
        if area % w or fields != [str(area // w)] or f"面积是 {area} {unit}，长是 {w} {COVER_LEN[unit]}" not in q["prompt"]:
            errors.append(f"宽应为 {area / w}")
    elif k == "side":
        area, unit = calc["area"], calc["unit"]
        s = round(area ** 0.5)
        if s * s != area or fields != [str(s)] or f"面积是 {area} {unit}" not in q["prompt"]:
            errors.append("边长不对")
    elif k == "tiles":
        w, h = calc["w"], calc["h"]
        if fields != [str(w * h)] or f"长 {w} 分米、宽 {h} 分米" not in q["prompt"]:
            errors.append(f"应要 {w * h} 块")
    elif k == "conv":
        n, a, b = calc["n"], calc["from"], calc["to"]
        want = n * COVER_RATE[a] / COVER_RATE[b]
        if want != int(want) or fields != [str(int(want))] or q["fields"][0].get("unit") != b or f"{n} {a}＝" not in q["prompt"]:
            errors.append(f"{n} {a} 应是 {want} {b}")
        if max(COVER_RATE[a], COVER_RATE[b]) != 100 * min(COVER_RATE[a], COVER_RATE[b]):
            errors.append("只换相邻的两个面积单位")
    elif k == "cmp":
        (x, ux), (y, uy) = calc["a"], calc["b"]
        sa, sb = x * COVER_RATE[ux], y * COVER_RATE[uy]
        want = ">" if sa > sb else "<" if sa < sb else "="
        if got != want or f"{x} {ux} ○ {y} {uy}" not in q["prompt"]:
            errors.append(f"应填 {want}")
    elif k == "both":
        w, h, unit = calc["w"], calc["h"], calc["unit"]
        L = COVER_LEN[unit]
        if fields != [str(2 * (w + h)), str(w * h)] or [f.get("unit") for f in q["fields"]] != [L, unit]:
            errors.append(f"周长应为 {2 * (w + h)} {L}，面积应为 {w * h} {unit}")
        if q.get("rect") != {"w": w, "h": h, "unit": L} or f"长 {w} {L}，宽 {h} {L}" not in q["prompt"]:
            errors.append("题干、配图和长宽不一致")
    elif k == "task":
        want = COVER_TASKS.get(calc["task"])
        if got != want or calc["task"] not in q["prompt"]:
            errors.append(f"应是求{want}")
    elif k == "sameper":
        (w1, h1), (w2, h2) = calc["a"], calc["b"]
        if w1 + h1 != w2 + h2 or f"周长都是 {2 * (w1 + h1)} 厘米" not in q["prompt"]:
            errors.append("两个长方形的周长不相等")
        shapes = q.get("grid", {}).get("shapes", [])
        if [len(s["cells"]) for s in shapes] != [w1 * h1, w2 * h2]:
            errors.append("方格图和长方形的长宽不一致")
        if got != cover_bigger(w1 * h1, w2 * h2):
            errors.append("哪个面积大答错了")
    else:
        errors.append(f"未知 calc.kind {k}")
    if mode == "fill" and q.get("answerText") and not all(a in q["answerText"] for a in fields):
        errors.append("answerText 和填空答案不一致")
    return errors


CALENDAR_WD = "日一二三四五六"
CALENDAR_BIG = (1, 3, 5, 7, 8, 10, 12)
CALENDAR_SMALL = (4, 6, 9, 11)


def calendar_leap(y):
    return y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)


def calendar_len(y, m):
    return 31 if m in CALENDAR_BIG else 30 if m in CALENDAR_SMALL else 29 if calendar_leap(y) else 28


def calendar_wd(y, m, d):
    """weekday, Sunday = 0 (from the real calendar)"""
    import datetime
    return (datetime.date(y, m, d).weekday() + 1) % 7


def calendar_kind(m):
    return "大月" if m in CALENDAR_BIG else "小月" if m in CALENDAR_SMALL else "二月"


def check_calendar(q):
    """年月日的秘密: every answer is recomputed from the dates, years and times stored in the question."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    mode = q.get("mode")
    c = q.get("cal")
    if c is not None:
        y, m = c.get("year"), c.get("month")
        if not (isinstance(y, int) and isinstance(m, int) and 1 <= m <= 12):
            return ["日历的年月不对"]
        if c.get("first") != calendar_wd(y, m, 1) or c.get("len") != calendar_len(y, m):
            errors.append("日历的 1 日星期几或天数和真实日历不一致")
        if f"{m} 月" not in q["prompt"]:
            errors.append("题干里没有日历的月份")
    if mode == "calpick":
        if c is None:
            return ["翻日历题缺少 cal"]
        y, m, L = c["year"], c["month"], c["len"]
        k = q.get("kind")
        if k == "weekday":
            want = [d for d in range(1, L + 1) if calendar_wd(y, m, d) == q.get("wd")]
            if f"星期{CALENDAR_WD[q['wd']]}" not in q["prompt"]:
                errors.append("题干里的星期和 wd 不一致")
            if not q.get("answerText", "").startswith("、".join(map(str, want)) + " 日"):
                errors.append("answerText 和答案不一致")
        elif k == "after":
            d, n = q.get("day"), q.get("n")
            want = [d + n]
            if not (1 <= d <= L and 1 <= d + n <= L and 3 <= abs(n) <= 10):
                errors.append("日期超出这个月或天数不合理")
            if f"{m} 月 {d} 日" not in q["prompt"] or f"{abs(n)} 天" not in q["prompt"] or (("前" in q["prompt"]) != (n < 0)):
                errors.append("题干和 day、n 不一致")
            if not q.get("answerText", "").startswith(f"{m} 月 {d + n} 日（星期{CALENDAR_WD[calendar_wd(y, m, d + n)] if 1 <= d + n <= L else ''}）"):
                errors.append("answerText 和答案不一致")
        elif k == "last":
            want = [L]
            if q.get("count") != L or q.get("answerText") != f"{m} 月 {L} 日；这个月有 {L} 天":
                errors.append(f"这个月有 {L} 天")
        elif k == "span":
            want = sorted(q.get("answer", []))
            if len(want) != 2 or want[0] >= want[1] or want[1] > L:
                return errors + ["开始和结束的日子不对"]
            a, b = want
            if f"{m} 月 {a} 日到 {m} 月 {b} 日" not in q["prompt"] or "两头都算" not in q["prompt"]:
                errors.append("题干和开始、结束的日子不一致")
            if q.get("count") != b - a + 1 or not q.get("answerText", "").endswith(f"{b}－{a}＋1＝{b - a + 1}（天）"):
                errors.append(f"两头都算应是 {b - a + 1} 天")
        else:
            return errors + [f"未知翻日历题型 {k}"]
        if q.get("answer") != want:
            errors.append(f"应点 {want}")
        if q.get("count") is not None and not q.get("countBefore"):
            errors.append("要填天数的题缺少 countBefore")
        return errors
    if mode == "monthsort":
        ms = q.get("months", [])
        if not ms or len(set(ms)) != len(ms) or not all(1 <= x <= 12 for x in ms):
            return ["月份不对"]
        groups = {g: [x for x in ms if calendar_kind(x) == g] for g in ("大月", "小月", "二月")}
        want = "；".join(f"{g}：{'、'.join(f'{x} 月' for x in v)}" for g, v in groups.items() if v)
        if q.get("answerText") != want:
            errors.append(f"answerText 应为 {want}")
        return errors
    if mode not in (None, "fill"):
        return [f"未知 mode {mode}"]
    got = fields if mode == "fill" else q.get("answer")

    def want(x):
        if got != x:
            errors.append(f"答案应为 {x}")

    if kind == "kind":
        want({"大月": "大月", "小月": "小月", "二月": "既不是大月也不是小月"}[calendar_kind(calc["m"])])
    elif kind == "mlen":
        want([str(calendar_len(2025, calc["m"]))])
    elif kind == "fact":
        want([str({"months": 12, "big": 7, "small": 4, "plain": 365, "leapyear": 366, "laps": 2, "day": 24}[calc["key"]])])
    elif kind == "pair":
        a, b = calc["a"], calc["b"]
        if not (a in CALENDAR_BIG and b in CALENDAR_BIG and b == a % 12 + 1):
            errors.append("这两个月不都是大月")
        want(f"{a} 月和 {b} 月")
        for o in q.get("options", []):
            x, z = (int(s) for s in o.replace(" 月", "").split("和"))
            if o != q["answer"] and x in CALENDAR_BIG and z in CALENDAR_BIG:
                errors.append(f"干扰项 {o} 也都是大月")
    elif kind == "fist":
        want("大月")
    elif kind == "two":
        want([str(calendar_len(2025, calc["a"]) + calendar_len(2025, calc["b"]))])
    elif kind == "group":
        if not all(x in CALENDAR_SMALL for x in calc["ms"]):
            errors.append("答案里有不是小月的月份")
        want("、".join(f"{x} 月" for x in calc["ms"]))
        for o in q.get("options", []):
            xs = [int(s.replace(" 月", "")) for s in o.split("、")]
            if o != q["answer"] and all(x in CALENDAR_SMALL for x in xs):
                errors.append(f"干扰项 {o} 也全是小月")
    elif kind == "year":
        want("闰年" if calendar_leap(calc["y"]) else "平年")
        if f"{calc['y']} 年" not in q["prompt"]:
            errors.append("题干年份不对")
    elif kind == "which":
        leaps = [y for y in calc["years"] if calendar_leap(y)]
        if len(leaps) != 1:
            errors.append("选项里闰年不止一个")
        else:
            want(f"{leaps[0]} 年")
        if sorted(q.get("options", [])) != sorted(f"{y} 年" for y in calc["years"]):
            errors.append("选项和年份不一致")
    elif kind == "feb":
        want([str(calendar_len(calc["y"], 2))])
    elif kind == "feb29":
        want("闰年")
    elif kind == "rule":
        want("400")
    elif kind == "to24":
        h = calc["h"]
        word = calc["word"]
        base = int(word.split()[1].replace("时", ""))
        exp = base + 12 if word.startswith(("下午", "晚上")) and base < 12 else base
        if h != exp or word not in q["prompt"]:
            errors.append(f"{word} 应是 {exp} 时")
        want([str(exp)])
    elif kind == "to24m":
        word = calc["word"]
        hh, mm = (int(s) for s in word.split()[1].split(":"))
        exp = hh + 12 if word.startswith(("下午", "晚上")) else hh
        if word not in q["prompt"]:
            errors.append("题干时刻不对")
        want([str(exp), str(mm)])
    elif kind == "from24":
        h, mm = calc["h"], calc["m"]
        t = f"{h - 12}:{mm:02d}" if mm else f"{h - 12} 时"
        want(f"{'晚上' if h >= 19 else '下午'} {t}")
        if not q["prompt"].startswith(f"{h}:{mm:02d}"):
            errors.append("题干时刻不对")
        for o in q.get("options", []):
            if o != q["answer"] and o.split()[1] == t and o.split()[0] in ("下午", "晚上"):
                errors.append(f"干扰项 {o} 也对")
    elif kind == "midnight":
        want("0 时")
    elif kind == "elapsed":
        (h1, m1), (h2, m2) = calc["from"], calc["to"]
        mins = h2 * 60 + m2 - h1 * 60 - m1
        hh, mm = divmod(mins, 60)
        want([str(hh)] + ([str(mm)] if mm else []))
        if f"{h1}:{m1:02d}" not in q["prompt"] or f"{h2}:{m2:02d}" not in q["prompt"]:
            errors.append("题干时刻不对")
    elif kind == "strip":
        h, mm = calc["h"], calc["m"]
        if q.get("strip") != {"h": h, "m": mm} or q.get("figure") != "calendar-day":
            errors.append("时间尺配图不一致")
        want(f"{h}:{mm:02d}")
    elif kind == "after":
        s, n = calc["start"], calc["n"]
        want(f"星期{CALENDAR_WD[(s + n) % 7]}")
        if f"星期{CALENDAR_WD[s]}" not in q["prompt"] or f"{n} 天" not in q["prompt"]:
            errors.append("题干和星期、天数不一致")
    elif kind == "weeks":
        n = calc["n"]
        want([str(n // 7), str(n % 7)])
        if f"{n} 天" not in q["prompt"]:
            errors.append("题干天数不对")
    elif kind == "span":
        want([str(sum(calendar_len(calc["y"], x) for x in calc["ms"]))])
        if ("闰年" in q["prompt"]) != calendar_leap(calc["y"]) or (("平年" in q["prompt"]) and calendar_leap(calc["y"])):
            if 2 in calc["ms"]:
                errors.append("题干的平年闰年和年份不一致")
    elif kind == "cal":
        y, m = c["year"], c["month"]
        d0, d1 = calc["d0"], calc["d1"]
        want(f"星期{CALENDAR_WD[calendar_wd(y, m, d1)]}")
        if f"{m} 月 {d0} 日是星期{CALENDAR_WD[calendar_wd(y, m, d0)]}" not in q["prompt"] or f"{m} 月 {d1} 日" not in q["prompt"]:
            errors.append("题干里的日期和星期不对")
    elif kind == "first":
        want(f"星期{CALENDAR_WD[c['first']]}")
    else:
        errors.append(f"未知题型 {kind}")
    if mode is None and kind in ("after", "cal", "first") and len(set(q.get("options", []))) != len(q.get("options", [])):
        errors.append("选项重复")
    return errors


DECIMAL3_CN = "零一二三四五六七八九"
DECIMAL3_SIGN = {"+": "＋", "-": "－"}
DECIMAL3_FACTS = {"小数由整数部分、小数点和（　）组成。": "小数部分", "3.45 中间的“.”叫作（　）。": "小数点",
                  "小数加减法列竖式时，先要把（　）对齐。": "小数点", "算完小数加减法，得数里的小数点要（　）。": "和横线上的小数点对齐"}
DECIMAL3_PLACES = ["一位小数", "两位小数", "三位小数"]


def decimal3_int_read(n):
    if n < 10:
        return DECIMAL3_CN[n]
    t, o = divmod(n, 10)
    return ("" if t == 1 else DECIMAL3_CN[t]) + "十" + (DECIMAL3_CN[o] if o else "")


def decimal3_read(s):
    i, f = s.split(".")
    return decimal3_int_read(int(i)) + "点" + "".join(DECIMAL3_CN[int(c)] for c in f)


def decimal3_ok(s):
    """a decimal string with 1–2 places below 100"""
    return bool(re.fullmatch(r"\d{1,2}\.\d{1,2}", str(s))) and (len(s.split(".")[0]) == 1 or s[0] != "0")


def decimal3_fmt(d, places):
    return f"{d:.{places}f}"


def decimal3_unit_text(vals, names):
    return " ".join(f"{v} {n}" for v, n in zip(vals, names) if v)


def check_decimal3(q):
    from decimal import Decimal as D
    errors = []
    mode, cat, c = q.get("mode"), q.get("category"), q.get("calc") or {}
    if cat not in ("placecard", "readwrite", "convert", "compare", "addsub"):
        return [f"未知分类 {cat}"]
    if mode == "placecard":
        kind, (a, b, f) = q.get("kind"), q.get("parts", [None] * 3)
        if kind == "money":
            given, i, d1, d2, unit = decimal3_unit_text((a, b, f), ("元", "角", "分")), a, b, (f or None), "元"
        elif kind == "length":
            given, i, d1, d2, unit = decimal3_unit_text((a, b, f), ("米", "分米", "厘米")), a, b, (f or None), "米"
        elif kind == "plain":
            given = f"整数部分 {a}，小数点后第一位 {b}" + (f"，第二位 {f}" if f is not None else "")
            i, d1, d2, unit = a, b, f, ""
        else:
            return [f"数位表题 kind 不对：{kind}"]
        if not (0 <= i < 100 and 0 <= d1 <= 9 and (d2 is None or 0 <= d2 <= 9)):
            return ["数位表题的数超出范围"]
        if kind != "plain" and not (b or f):
            errors.append("改写的数要有小数部分")
        cells = ["" if i < 10 else str(i // 10), str(i % 10), str(d1), "" if d2 is None else str(d2)]
        x = f"{i}.{d1}" + ("" if d2 is None else str(d2))
        if q.get("cells") != cells:
            errors.append(f"数位表应是 {cells}")
        if q.get("answer") != x:
            errors.append(f"答案应是 {x}")
        if q.get("given") != given or q.get("unit") != unit:
            errors.append(f"卡片应写“{given}”，单位“{unit}”")
        want = f"{given}＝{x}{(' ' + unit) if unit else ''}" if kind != "plain" else x
        if q.get("answerText") != want:
            errors.append(f"answerText 应是“{want}”")
        if given not in q.get("prompt", "") + q.get("given", ""):
            errors.append("题干和卡片对不上")
        if x not in q.get("explanation", ""):
            errors.append("解析里要写出得数")
        return errors
    kind = c.get("kind")
    ans = q.get("answer")
    fields = q.get("fields") or []
    if kind == "read":
        x = c["x"]
        if not decimal3_ok(x) or ans != decimal3_read(x) or f"{x} 读作" not in q["prompt"]:
            errors.append(f"{x} 应读作 {decimal3_read(x)}")
    elif kind == "write":
        x = c["x"]
        if not decimal3_ok(x) or x.endswith("0") or fields[0]["answer"] != x or decimal3_read(x) not in q["prompt"]:
            errors.append(f"“{decimal3_read(x)}”应写作 {x}（不出末尾是 0 的写数题）")
    elif kind == "places":
        x = c["x"]
        if ans != DECIMAL3_PLACES[len(x.split(".")[1]) - 1] or x not in q["prompt"]:
            errors.append(f"{x} 是{DECIMAL3_PLACES[len(x.split('.')[1]) - 1]}")
    elif kind == "int":
        x = c["x"]
        if fields[0]["answer"] != x.split(".")[0] or x not in q["prompt"]:
            errors.append(f"{x} 的整数部分是 {x.split('.')[0]}")
    elif kind in ("fact", "rule"):
        if DECIMAL3_FACTS.get(q.get("prompt")) != ans:
            errors.append("知识题的答案和表里不一致")
    elif kind in ("d2money", "d2len"):
        x = c["x"]
        names = ("元", "角", "分") if kind == "d2money" else ("米", "分米", "厘米")
        want = [x.split(".")[0], x[-2], x[-1]]
        if not decimal3_ok(x) or len(x.split(".")[1]) != 2 or [f["answer"] for f in fields] != want \
                or [f.get("unit") for f in fields] != list(names) or not q["prompt"].startswith(f"{x} {names[0]}＝"):
            errors.append(f"{x} {names[0]} 应改写成 {want}")
    elif kind in ("money2d", "len2d"):
        vals = (c["y"], c["j"], c["f"]) if kind == "money2d" else (c["m"], c["dm"], c["cm"])
        names = ("元", "角", "分") if kind == "money2d" else ("米", "分米", "厘米")
        x = decimal3_fmt(D(vals[0]) + D(vals[1]) / 10 + D(vals[2]) / 100, 2 if vals[2] else 1)
        if fields[0]["answer"] != x or not q["prompt"].startswith(decimal3_unit_text(vals, names) + "＝"):
            errors.append(f"应改写成 {x} {names[0]}")
    elif kind == "cmp":
        a, b = D(c["a"]), D(c["b"])
        want = "＞" if a > b else "＜" if a < b else "＝"
        if ans != want or f"{c['a']} ○ {c['b']}" not in q["prompt"]:
            errors.append(f"{c['a']} ○ {c['b']} 应填 {want}")
    elif kind in ("max", "min"):
        nums = c["nums"]
        vals = [D(n) for n in nums]
        if len(set(vals)) != len(vals) or q.get("options") != nums:
            errors.append("排一排的数要互不相等，且就是选项")
        want = nums[vals.index(max(vals) if kind == "max" else min(vals))]
        if ans != want or ("最大" if kind == "max" else "最小") not in q["prompt"]:
            errors.append(f"应选 {want}")
    elif kind in ("expr", "story"):
        a, op, b = c["a"], c["op"], c["b"]
        places = max(len(a.split(".")[1]), len(b.split(".")[1]))
        r = D(a) + D(b) if op == "+" else D(a) - D(b)
        rs = decimal3_fmt(r, places)
        if r <= 0 or rs.endswith("0") or fields[0]["answer"] != rs:
            errors.append(f"{a}{DECIMAL3_SIGN[op]}{b} 应得 {rs}（得数末尾不出 0）")
        if not q.get("answerText", "").startswith(f"{a}{DECIMAL3_SIGN[op]}{b}＝{rs}"):
            errors.append("answerText 和算式对不上")
        if kind == "expr" and f"{a}{DECIMAL3_SIGN[op]}{b}＝" not in q["prompt"]:
            errors.append("题干和算式对不上")
        if kind == "story":
            for n in (a, b):
                shown = n[:-3] if n.endswith(".00") else n
                if shown not in q["prompt"]:
                    errors.append(f"题干里没有 {shown}")
        if q.get("figure") == "decimal3-column" and q.get("column") != {"a": a, "b": b, "op": op}:
            errors.append("竖式配图和算式对不上")
    else:
        errors.append(f"未知题目 kind {kind}")
    if mode is None and ans not in (q.get("options") or []):
        errors.append("答案不在选项里")
    return errors


TALLY_SURVEY = ["明确调查问题", "确定调查对象", "设计调查表", "选择调查方法和调查形式", "展开调查", "整理调查结果", "得出结论"]


# 概念题的答案（题干 → 答案），和生成脚本里的知识点一一对应
TALLY_FACTS = {
    "把两个有联系的单式统计表合并成一个统计表，这样的统计表叫作什么？": "复式统计表",
    "制作复式统计表，第一步要做什么？": "确定名称",
    "制作复式统计表，确定名称以后，下一步做什么？": "确定行数、列数及表头",
    "制作复式统计表，最后一步做什么？": "把数据填入相应栏中",
    "把“三(1)班最喜欢的水果统计表”和“三(2)班最喜欢的水果统计表”合并，复式统计表的名称最好是：": "三(1)班和三(2)班最喜欢的水果统计表",
    "要比较三(1)班和三(2)班喜欢各种水果的人数，用哪种表最方便？": "复式统计表",
    "下面哪两个单式统计表可以合并成一个复式统计表？": "男生、女生最喜欢的运动统计表",
    "复式统计表里“合计”一栏表示什么？": "把这一行（或这一列）的数加起来的和",
    "调查同学们最喜欢的季节，“确定调查对象”指的是：": "确定要问哪些同学",
    "下面哪个调查顺序是对的？": "明确问题→设计调查表→展开调查→整理结果",
    "要记录 23 个数据，用哪种方法记、数起来最方便？": "画“正”字",
}


def tally_zheng(n):
    """n written with 正 strokes: every 5 is 正, the rest 一 丅 下 止."""
    return "正" * (n // 5) + ["", "一", "丅", "下", "止"][n % 5]


def tally_grid(t):
    """复式统计表 numbers with the 合计 column and the 合计 row."""
    grid = [list(r) + [sum(r)] for r in t["cells"]]
    grid.append([sum(r[c] for r in grid) for c in range(len(t["cols"]) + 1)])
    return grid


def check_tally(q):
    """统计小调查: tallies, table blanks, segment counts and table readings are recomputed from the question data."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    if q.get("mode") == "tally":
        cats, votes, ask = q.get("cats", []), q.get("votes", []), q.get("ask", [])
        if not 3 <= len(cats) <= 4:
            errors.append("类别应有 3—4 种")
        if not 12 <= len(votes) <= 25:
            errors.append("投票卡片应有 12—25 张")
        if any(not isinstance(v, int) or not 0 <= v < len(cats) for v in votes):
            return errors + ["投票卡片指向不存在的类别"]
        counts = [votes.count(i) for i in range(len(cats))]
        if min(counts) < 1:
            errors.append("每一种至少要有 1 票")
        if len(ask) != len(fields) or any(not 0 <= k < len(cats) for k in ask):
            return errors + ["ask 和填空对不上"]
        if fields != [str(counts[k]) for k in ask]:
            errors.append(f"填空应为 {[counts[k] for k in ask]}")
        for f, k in zip(q["fields"], ask):
            if f.get("before") != cats[k]["name"]:
                errors.append("填空前的名称和类别对不上")
            if cats[k]["name"] not in q["prompt"] and len(ask) == 1:
                errors.append("题干没有说要填哪一种")
        text = "，".join(f"{c['name']} {tally_zheng(n)}（{n} {q.get('unit')}）" for c, n in zip(cats, counts))
        if q.get("answerText") != text:
            errors.append(f"answerText 应为 {text}")
        return errors
    if q.get("figure") == "tally-table":
        t = q.get("table", {})
        if len(t.get("cols", [])) != 2 or not 3 <= len(t.get("rows", [])) <= 4 or len(t.get("cells", [])) != len(t.get("rows", [])):
            return errors + ["统计表的行列不对"]
        grid = tally_grid(t)
    if kind == "blank":
        blanks = [tuple(b) for b in q["table"].get("blanks", [])]
        if blanks != [tuple(b) for b in calc.get("blanks", [])] or len(blanks) != 2:
            errors.append("配图的空和题目不一致")
        R, C = len(grid), len(grid[0])
        if len({b[0] for b in blanks}) != 2 or len({b[1] for b in blanks}) != 2 or (R - 1, C - 1) in blanks:
            errors.append("两个空要在不同的行和列，且不能是右下角，才都能算出来")
        if fields != [str(grid[r][c]) for r, c in blanks]:
            errors.append(f"填空应为 {[grid[r][c] for r, c in blanks]}")
        if len(fields) != 2 or q.get("answerText") != f"①{fields[0]}，②{fields[1]}":
            errors.append("answerText 和填空不一致")
    elif kind in ("most", "least", "advice"):
        tot = [r[-1] for r in grid[:-1]]
        want = q["table"]["rows"][tot.index(max(tot) if kind != "least" else min(tot))]
        if tot.count(max(tot) if kind != "least" else min(tot)) != 1:
            errors.append("合计有并列，答案不唯一")
        if q.get("answer") != want:
            errors.append(f"应为 {want}")
        if q["table"].get("blanks"):
            errors.append("读表题的统计表不应有空")
    elif kind == "diff":
        r = calc["row"]
        a, b = grid[r][0], grid[r][1]
        if fields != [str(abs(a - b))] or a == b:
            errors.append(f"应为 {abs(a - b)}")
        if q["table"]["rows"][r] not in q["prompt"]:
            errors.append("题干和统计表的行对不上")
        big, small = (q["table"]["cols"][0], q["table"]["cols"][1]) if a > b else (q["table"]["cols"][1], q["table"]["cols"][0])
        if f"{big}比{small}多" not in q["prompt"]:
            errors.append("题干里多和少说反了")
    elif kind == "col":
        c = calc["col"]
        if fields != [str(grid[-1][c])]:
            errors.append(f"应为 {grid[-1][c]}")
        if q["table"]["cols"][c] not in q["prompt"]:
            errors.append("题干和统计表的列对不上")
    elif kind == "count":
        vals = q.get("data", {}).get("values", [])
        lo, hi = calc["cuts"]
        want = [sum(v < lo for v in vals), sum(lo <= v < hi for v in vals), sum(v >= hi for v in vals)]
        if fields != [str(n) for n in want]:
            errors.append(f"每段人数应为 {want}")
        if sum(want) != len(vals) or not 10 <= len(vals) <= 14:
            errors.append("数据个数不对")
        if not (str(lo) in q["fields"][1]["before"] and str(hi - 1) in q["fields"][1]["before"] and str(hi) in q["fields"][2]["before"]):
            errors.append("分段的名称和分界对不上")
    elif kind == "read":
        n = calc["n"]
        if fields != [str(n)] or q.get("strokes") != n or f"“{tally_zheng(n)}”" not in q["prompt"]:
            errors.append(f"正字记录应为 {n}")
    elif kind == "first":
        if q.get("answer") != TALLY_SURVEY[0]:
            errors.append(f"应为 {TALLY_SURVEY[0]}")
    elif kind == "last":
        if q.get("answer") != TALLY_SURVEY[-1]:
            errors.append(f"应为 {TALLY_SURVEY[-1]}")
    elif kind == "next":
        j = calc["step"]
        if q.get("answer") != TALLY_SURVEY[j + 1] or f"“{TALLY_SURVEY[j]}”的下一步" not in q["prompt"]:
            errors.append(f"应为 {TALLY_SURVEY[j + 1]}")
        if any(TALLY_SURVEY.index(o) == j for o in q["options"] if o in TALLY_SURVEY):
            errors.append("选项里不能有题目里的这一步")
    elif kind == "five":
        if q.get("answer") != "5":
            errors.append("一个正字是 5")
    elif kind == "steps":
        facts = {"数据的分段整理，第一步是什么？": "收集数据", "分段整理数据时，“分段整理”的下一步是什么？": "制作统计表",
                 "数据的分段整理，最后一步是什么？": "分析数据，解决问题"}
        if q["prompt"] in facts and q.get("answer") != facts[q["prompt"]]:
            errors.append(f"应为 {facts[q['prompt']]}")
        if "顺序" in q["prompt"] and q.get("answer") != "收集数据→分段整理→制作统计表→分析数据":
            errors.append("顺序应为 收集数据→分段整理→制作统计表→分析数据")
        import re as _re
        m = _re.search(r"(\d+) (下|厘米)应该?分在哪一段", q["prompt"]) or _re.search(r"身高 (\d+) (厘米)分在哪一段", q["prompt"])
        if m:
            v = int(m.group(1))
            segs = _re.findall(r"“(\d+)—(\d+) ?(?:下|厘米)”", q["prompt"])
            lo, hi = map(int, segs[0])
            if lo <= v <= hi and not q["answer"].startswith(f"{lo}—{hi}"):
                errors.append(f"{v} 应在 {lo}—{hi} 这一段")
    elif kind in ("concept", "object", "order", "best"):
        if q["prompt"] not in TALLY_FACTS:
            errors.append("概念题不在 TALLY_FACTS 里")
        elif q.get("answer") != TALLY_FACTS[q["prompt"]]:
            errors.append(f"应为 {TALLY_FACTS[q['prompt']]}")
    else:
        errors.append(f"未知的题型 {kind}")
    return errors


def div1_layout(n, k):
    """The written long division of n ÷ k (k one digit), as a 竖式 is laid out in class.

    Returns (qstart, quot, steps): quot holds one quotient digit per dividend column from qstart on; each step is a
    non-zero partial division {part, prod, at, next, end}: prod = digit × k is written under the dividend ending at
    column `at`, and `next` (the difference with the following digits brought down, or the final remainder) ends at
    column `end`. A brought-down number still smaller than k gets a quotient 0 and the next digit comes down too."""
    d = [int(c) for c in str(n)]
    pos, part = 0, d[0]
    while part < k and pos < len(d) - 1:
        pos += 1
        part = part * 10 + d[pos]
    qstart, quot, steps = pos, [], []
    while True:
        qd = part // k
        quot.append(qd)
        prod, at = qd * k, pos
        nxt, done = part - prod, False
        while True:
            if pos == len(d) - 1:
                done = True
                break
            pos += 1
            nxt = nxt * 10 + d[pos]
            if nxt >= k:
                break
            quot.append(0)
        steps.append({"part": part, "prod": prod, "at": at, "next": nxt, "end": pos})
        if done:
            return qstart, quot, steps
        part = nxt


def div1_text(n, k):
    q, r = divmod(n, k)
    return f"{n}÷{k}＝{q}" + (f"……{r}" if r else "")


def div1_kind(n, k):
    """two | three (商三位) | short (三位数, 商两位) | mid0 (商中间有 0) | tail0 (商末尾有 0)."""
    qs = str(n // k)
    if n < 100:
        return "two"
    if len(qs) == 3 and qs[1] == "0":
        return "mid0"
    if qs.endswith("0"):
        return "tail0"
    return "three" if len(qs) == 3 else "short"


def check_div1(q):
    """除法小竖式: every answer recomputed from the numbers in q.calc (and the 竖式 layout from dividend/divisor)."""
    import re as _re
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    prompt = q.get("prompt", "")
    fields = [f["answer"] for f in q.get("fields", [])]
    if q.get("mode") == "divsteps":
        n, k = q.get("dividend"), q.get("divisor")
        if not (isinstance(n, int) and isinstance(k, int) and 10 <= n <= 999 and 2 <= k <= 9 and n // k >= 10):
            return [f"{n}÷{k} 不是商至少两位的两、三位数除以一位数"]
        qstart, quot, steps = div1_layout(n, k)
        if q.get("qstart") != qstart or q.get("quot") != quot or q.get("steps") != steps:
            errors.append("竖式布局和重算的不一致")
        if int("".join(map(str, quot))) != n // k or steps[-1]["next"] != n % k:
            errors.append("竖式里的商或余数不对")
        if calc != {"kind": div1_kind(n, k), "n": n, "k": k}:
            errors.append("calc 不对")
        if prompt != f"用竖式计算：{n}÷{k}＝？" or q.get("answerText") != div1_text(n, k):
            errors.append(f"题干或 answerText 应为 {div1_text(n, k)}")
        if any(s["next"] >= k for s in steps[-1:]) or len(steps) > 3:
            errors.append("余数不比除数小，或步骤太多")
        return errors
    if kind == "tail":  # 整十、整百、整千数 (和几百几十) 除以一位数: a÷k，再添 z 个 0
        a, z, k = calc.get("a"), calc.get("z"), calc.get("k")
        if not (a % k == 0 and a % 10 and 1 <= z <= 3 and 2 <= k <= 9):
            return ["口算题的数不对"]
        n = a * 10 ** z
        if f"{n}÷{k}＝" not in prompt or fields != [str(a // k * 10 ** z)]:
            errors.append(f"应为 {a // k * 10 ** z}")
    elif kind == "split":  # 几十几 ÷ k, every digit divisible
        n, k = calc.get("n"), calc.get("k")
        t, o = divmod(n, 10)
        if not (10 <= n <= 99 and t % k == 0 and o % k == 0 and o):
            return ["几十几除以一位数的数不对"]
        if f"{n}÷{k}" not in prompt or fields != [str(t * 10 // k), str(o // k), str(n // k)]:
            errors.append(f"应为 {[t * 10 // k, o // k, n // k]}")
    elif kind == "estimate":
        n, k = calc.get("n"), calc.get("k")
        m = round(n / 10) * 10
        if not (100 <= n <= 999 and k in (3, 4, 6, 7, 8, 9) and m % k == 0 and n % 10 and abs(n - m) <= 4):
            return ["估算题的数不对"]
        if f"{n}÷{k}" not in prompt or fields != [str(m), str(m // k)]:
            errors.append(f"应为 {[m, m // k]}")
    elif kind == "zerofact":
        want = {"divisor": "0 不能做除数", "zerodiv": None}[calc.get("fact")]
        if calc.get("fact") == "divisor" and q.get("answer") != want:
            errors.append(f"应为 {want}")
        if calc.get("fact") == "zerodiv":
            k = calc.get("k")
            if f"0÷{k}" not in prompt or fields != ["0"]:
                errors.append("0 除以非 0 的数得 0")
    elif kind == "digits":
        n, k = calc.get("n"), calc.get("k")
        want = "三位数" if len(str(n // k)) == 3 else "两位数"
        if not (100 <= n <= 999 and 2 <= k <= 9) or q.get("answer") != want or f"{n}÷{k}" not in prompt:
            errors.append(f"应为 {want}")
    elif kind in ("mid0", "tail0"):
        items = calc.get("items", [])
        hits = [f"{n}÷{k}" for n, k in items if div1_kind(n, k) == kind]
        if len(items) != 4 or len(hits) != 1 or q.get("answer") != hits[0]:
            errors.append(f"应该正好有一道{'商中间' if kind == 'mid0' else '商末尾'}有 0：{hits}")
        if sorted(map(str, q.get("options", []))) != sorted(f"{n}÷{k}" for n, k in items):
            errors.append("选项和 calc 不一致")
    elif kind == "box":  # □ab÷k: smallest digit for a 3-digit quotient is k, largest for a 2-digit quotient is k-1
        k, rest, want = calc.get("k"), calc.get("rest"), calc.get("want")
        ans = k if want == "three" else k - 1
        if not (3 <= k <= 9 and 10 <= rest <= 99) or f"□{rest}÷{k}" not in prompt or fields != [str(ans)]:
            errors.append(f"应为 {ans}")
        if ("最小" in prompt) != (want == "three"):
            errors.append("题干的最大最小和要求不一致")
    elif kind in ("verify_q", "verify_n"):
        n, k = calc.get("n"), calc.get("k")
        t, r = divmod(n, k)
        want = [str(t)] if kind == "verify_q" else [str(n)]
        if not (100 <= n <= 999 and 2 <= k <= 9) or fields != want or div1_text(n, k) not in prompt:
            errors.append(f"应为 {want}")
    elif kind == "verify_pick":
        n, k = calc.get("n"), calc.get("k")
        t, r = divmod(n, k)
        want = f"{t}×{k}＋{r}" if r else f"{t}×{k}"
        if q.get("answer") != want or div1_text(n, k) not in prompt:
            errors.append(f"应为 {want}")
        for o in q.get("options", []):
            if o == want:
                continue
            m = _re.fullmatch(r"(\d+)×(\d+)(?:([＋－])(\d+))?", str(o))
            if not m:
                errors.append(f"选项 {o} 格式不对")
                continue
            a, b, s, c = int(m[1]), int(m[2]), m[3], int(m[4] or 0)
            if a * b + (c if s == "＋" else -c) == n and {a, b} == {t, k}:
                errors.append(f"选项 {o} 也是对的验算")
    elif kind == "judge":
        n, k, t, r = calc.get("n"), calc.get("k"), calc.get("t"), calc.get("r")
        ok = (t, r) == divmod(n, k)
        want = "对" if ok else "不对"
        if q.get("answer") != want or f"{n}÷{k}＝{t}" not in prompt:
            errors.append(f"应为 {want}")
    elif kind == "unit":  # a 份 共 total, 求 b 份: total ÷ a × b
        total, a, b = calc.get("total"), calc.get("a"), calc.get("b")
        if total % a or not (2 <= a <= 9) or not all(str(x) in prompt for x in (total, a, b)):
            return ["两步题的数不对"]
        if fields != [str(total // a * b)]:
            errors.append(f"应为 {total // a * b}")
    elif kind == "twice":  # total ÷ a ÷ b
        total, a, b = calc.get("total"), calc.get("a"), calc.get("b")
        if total % (a * b) or not (2 <= a <= 9 and 2 <= b <= 9) or not all(str(x) in prompt for x in (total, a, b)):
            return ["连除题的数不对"]
        if fields != [str(total // a // b)]:
            errors.append(f"应为 {total // a // b}")
    elif kind == "times_then":  # each × a, then ÷ b
        each, a, b = calc.get("each"), calc.get("a"), calc.get("b")
        if (each * a) % b or not all(str(x) in prompt for x in (each, a, b)):
            return ["先乘后除的数不对"]
        if fields != [str(each * a // b)]:
            errors.append(f"应为 {each * a // b}")
    elif kind == "formula":
        total, a, b = calc.get("total"), calc.get("a"), calc.get("b")
        want = f"{total}÷{a}×{b}"
        if q.get("answer") != want:
            errors.append(f"应为 {want}")
        from fractions import Fraction as _F
        ops = {"×": lambda x, y: x * y, "÷": lambda x, y: x / y, "＋": lambda x, y: x + y, "－": lambda x, y: x - y}
        for o in q.get("options", []):
            m = _re.fullmatch(r"(\d+)([×÷＋－])(\d+)([×÷＋－])(\d+)", str(o))
            if not m:
                errors.append(f"选项 {o} 格式不对")
                continue
            x, y, z = _F(int(m[1])), _F(int(m[3])), _F(int(m[5]))
            first = ops[m[2]](x, y) if m[4] in "×÷" or m[2] in "×÷" else ops[m[2]](x, y)
            val = ops[m[4]](first, z) if m[2] in "×÷" or m[4] in "＋－" else ops[m[2]](x, ops[m[4]](y, z))
            if o != want and val == _F(total, a) * b:
                errors.append(f"选项 {o} 也能算出得数")
    elif kind == "first":
        if q.get("answer") != calc.get("want"):
            errors.append(f"应为 {calc.get('want')}")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


PERIM_POLY = {"tri", "quad", "rect", "pent", "hex", "trap"}
PERIM_NOT = {"circle", "open", "curve"}
PERIM_CN = "零一二三四五六七八九十"
PERIM_FACTS = {
    "polygon_name": "多边形",
    "nine_sides": "九边形",
    "polygon_parts": "线段",
    "rect_feature": "对边相等，4 个角都是直角",
    "square_feature": "4 条边都相等，4 个角都是直角",
    "rect_angles": "4 个",
    "square_sides": "4 条",
    "meaning": "周长",
    "near": "短",
    "equal": "不一定相等",
    "pair_less": "少",
    "square16": "正方形（每排 4 个，摆 4 排）",
}
PERIM_JUDGE = {
    "长方形的 4 个角都是直角。": True,
    "长方形的 4 条边都相等。": False,
    "正方形的 4 条边都相等。": True,
    "图形里面的线也要算进周长。": False,
    "正方形的 4 个角都是直角。": True,
}
PERIM_MEASURE = {"一片树叶": "绕绳法", "数学书封面": "直接测量法"}


def perim_boundary(cells):
    """Unit edges of the figure squares that belong to exactly one square."""
    n = Counter()
    for x, y in cells:
        for e in (("h", x, y), ("h", x, y + 1), ("v", x, y), ("v", x + 1, y)):
            n[e] += 1
    return {e for e, k in n.items() if k == 1}


def perim_simple(cells, cols, rows):
    """Figure squares are connected, inside the grid, and leave no hole (the outside is connected)."""
    cells = {tuple(c) for c in cells}
    if not cells or any(not (0 <= x < cols and 0 <= y < rows) for x, y in cells):
        return False

    def spread(start, pool):
        seen, todo = {start}, [start]
        while todo:
            x, y = todo.pop()
            for nb in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if nb in pool and nb not in seen:
                    seen.add(nb)
                    todo.append(nb)
        return seen

    if spread(next(iter(cells)), cells) != cells:
        return False
    outside = {(x, y) for x in range(-1, cols + 1) for y in range(-1, rows + 1)} - cells
    return spread((-1, -1), outside) == outside


def perim_lay(a, b):
    return f"摆 {b} 排，每排 {a} 个"


def check_perim(q):
    """周长小卫士: answers are recomputed from the figure squares or q.calc."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    ans = q.get("answer")
    if q.get("mode") == "edgewalk":
        cells = q.get("cells") or []
        if not perim_simple(cells, q.get("cols", 0), q.get("rows", 0)):
            return ["图形的小方格要连在一起、在方格纸里、中间没有洞"]
        if q.get("cols", 0) > 8 or q.get("rows", 0) > 7:
            errors.append("方格纸太大，手机上点不准")
        p = len(perim_boundary(cells))
        if ans != p:
            errors.append(f"周长应为 {p}")
        if q.get("answerText") != f"描出一周 {p} 条边线，周长 {p} 厘米":
            errors.append("answerText 和周长不一致")
        if f"{p} 厘米" not in q.get("explanation", "") and f"{p}（厘米）" not in q.get("explanation", ""):
            errors.append("解析里没有周长")
        shape = q.get("shape")
        xs, ys = [c[0] for c in cells], [c[1] for c in cells]
        w, h = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
        full = len(cells) == w * h
        if (shape == "square" and w != h) or (shape == "rect" and w == h):
            errors.append("图形和题干说的形状不一致")
        if (shape in ("rect", "square")) != full:
            errors.append("只有长方形、正方形是填满的")
        if shape == "rect" and "长方形" not in q["prompt"] or shape == "square" and "正方形" not in q["prompt"]:
            errors.append("题干和图形不一致")
        return errors
    if kind == "pickpoly":
        shapes = q.get("shapes", [])
        target = [i for i, t in enumerate(shapes) if (t in PERIM_POLY) == calc.get("want")]
        if len(shapes) != 4 or not set(shapes) <= PERIM_POLY | PERIM_NOT or len(target) != 1:
            return ["四个图形里要正好有一个符合题意"]
        if ans != "ABCD"[target[0]]:
            errors.append(f"应为 {'ABCD'[target[0]]}")
        if ("不是" in q["prompt"]) == calc.get("want"):
            errors.append("题干和要找的图形不一致")
    elif kind == "sides":
        n = calc.get("n")
        if len(q.get("poly", [])) != n:
            errors.append("配图的边数和题目不一致")
        if ans != f"{PERIM_CN[n]}边形":
            errors.append(f"应为 {PERIM_CN[n]}边形")
    elif kind == "fact":
        if ans != PERIM_FACTS.get(calc.get("key")):
            errors.append(f"应为 {PERIM_FACTS.get(calc.get('key'))}")
    elif kind == "concept":
        if ans != PERIM_FACTS.get(calc.get("key")):
            errors.append(f"应为 {PERIM_FACTS.get(calc.get('key'))}")
    elif kind == "judge":
        text = calc.get("text")
        if text not in PERIM_JUDGE or f"判断：{text}" != q["prompt"]:
            return ["判断题不在表里"]
        if ans != ("对" if PERIM_JUDGE[text] else "错"):
            errors.append("判断答案不对")
    elif kind == "measure":
        want = PERIM_MEASURE.get(calc.get("thing"))
        if not want or not str(ans).startswith(want) or calc["thing"] not in q["prompt"]:
            errors.append(f"应选 {want}")
    elif kind == "opposite":
        if ans != f"{calc['long']} {calc['unit']}" or f"一条长边是 {calc['long']} {calc['unit']}" not in q["prompt"]:
            errors.append("长方形对边相等")
    elif kind == "square_side":
        if ans != f"都是 {calc['a']} {calc['unit']}" or f"一条边长 {calc['a']} {calc['unit']}" not in q["prompt"]:
            errors.append("正方形每条边都相等")
    elif kind in ("rect", "square"):
        p = (calc["l"] + calc["w"]) * 2 if kind == "rect" else calc["a"] * 4
        if fields != [str(p)]:
            errors.append(f"应为 {p}")
        if q.get("fields", [{}])[0].get("unit") != calc.get("unit"):
            errors.append("单位不一致")
        nums = [calc["l"], calc["w"]] if kind == "rect" else [calc["a"]]
        if "rect" in q:
            if q["rect"] != {"l": nums[0], "w": nums[-1], "unit": calc["unit"]}:
                errors.append("配图和题目不一致")
        elif not all(f"{n} {calc['unit']}" in q["prompt"] for n in nums):
            errors.append("题干里没有这些数")
    elif kind == "square_back":
        if calc["p"] % 4 or fields != [str(calc["p"] // 4)] or f"周长是 {calc['p']} {calc['unit']}" not in q["prompt"]:
            errors.append(f"应为 {calc['p'] // 4}")
    elif kind == "rect_back":
        w = calc["p"] // 2 - calc["l"]
        if calc["p"] % 2 or not 0 < w < calc["l"] or fields != [str(w)]:
            errors.append(f"应为 {w}")
        if f"周长是 {calc['p']} {calc['unit']}，长是 {calc['l']} {calc['unit']}" not in q["prompt"]:
            errors.append("题干和数不一致")
    elif kind == "wall":
        f = calc["l"] + 2 * calc["w"]
        if fields != [str(f)] or f"长 {calc['l']} 米、宽 {calc['w']} 米，一条长边靠墙" not in q["prompt"]:
            errors.append(f"应为 {f}")
    elif kind in ("short", "long"):
        n = calc["n"]
        ps = [(n // b, b) for b in range(1, int(n ** 0.5) + 1) if n % b == 0]
        best = min(ps, key=lambda p: p[0] - p[1]) if kind == "short" else max(ps, key=lambda p: p[0] - p[1])
        if ans != perim_lay(*best):
            errors.append(f"应为 {perim_lay(*best)}")
        if not set(q.get("options", [])) <= {perim_lay(a, b) for a, b in ps}:
            errors.append(f"选项里有 {n} 个摆不出的拼法")
        if f"用 {n} 个" not in q["prompt"] or ("最短" if kind == "short" else "最长") not in q["prompt"]:
            errors.append("题干和问题不一致")
    elif kind == "grid":
        a, b = calc["a"], calc["b"]
        if fields != [str(2 * (a + b))] or q.get("join") != {"kind": "grid", "a": a, "b": b}:
            errors.append(f"应为 {2 * (a + b)}")
        if f"{a * b} 个" not in q["prompt"] or perim_lay(a, b) not in q["prompt"]:
            errors.append("题干和拼法不一致")
    elif kind == "pair":
        l, w = calc["l"], calc["w"]
        want = 2 * (l + 2 * w) if calc["ask"] == "perim" else 2 * l
        if fields != [str(want)] or q.get("join") != {"kind": "pair", "l": l, "w": w}:
            errors.append(f"应为 {want}")
        if f"长 {l} 厘米、宽 {w} 厘米" not in q["prompt"] or l <= w:
            errors.append("题干和配图不一致")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


# ---- symmove / 对称平移旋转 (三年级下册 第一单元 生活中的运动现象) ----
# foldaxis: q.shape.pts (a polygon in a 100 box) and q.lines (segments [x1, y1, x2, y2]); the answer is recomputed by
# reflecting the polygon across every line, and every real 对称轴 of the polygon must be among the lines.
# movesort: q.items texts looked up in SYMMOVE_MOTION. Choice questions are recomputed from their figure or tables.
SYMMOVE_CIRC = "①②③④⑤⑥⑦⑧"
SYMMOVE_MOTION = {
    "电梯上下运动": "p", "拉开抽屉": "p", "升国旗": "p", "缆车沿着钢索运动": "p", "火车在笔直的铁轨上行驶": "p",
    "传送带上的箱子": "p", "小朋友从滑梯上滑下来": "p", "推着购物车往前走": "p",
    "摩天轮的运动": "r", "钟表的指针走动": "r", "直升机螺旋桨的运动": "r", "汽车方向盘的运动": "r", "电风扇扇叶的运动": "r",
    "齿轮的运动": "r", "拧开水龙头": "r", "推开教室的门": "r",
}
SYMMOVE_KIND = {"p": "平移", "r": "旋转"}
SYMMOVE_CHAR = {
    "中": True, "田": True, "山": True, "土": True, "王": True, "工": True, "日": True, "目": True, "大": True, "天": True,
    "木": True, "米": True, "品": True, "十": True,
    "我": False, "的": False, "你": False, "他": False, "好": False, "学": False, "飞": False, "认": False, "长": False, "乐": False,
}
SYMMOVE_LETTER = {"A": True, "H": True, "M": True, "T": True, "U": True, "V": True, "W": True, "X": True, "O": True, "E": True,
                  "F": False, "G": False, "J": False, "L": False, "N": False, "P": False, "Q": False, "R": False, "S": False, "Z": False}
SYMMOVE_DIGIT = {"0": True, "3": True, "8": True, "2": False, "4": False, "5": False, "6": False, "7": False, "9": False}
SYMMOVE_FACTS = {
    "s-def": ("轴对称图形", ["平移图形", "旋转图形", "封闭图形"]),
    "s-axis": ("对称轴", ["中心线", "边线", "平行线"]),
    "s-tf-para": ("不对", ["对"]),
    "s-tf-rectdiag": ("不对", ["对"]),
    "s-rect-n": ("2 条", ["1 条", "4 条", "没有"]),
    "s-sq-n": ("4 条", ["2 条", "1 条", "8 条"]),
    "t-def": ("平移", ["旋转", "对称", "翻转"]),
    "t-what": ("位置", ["形状", "大小", "方向"]),
    "t-tf-shape": ("对", ["不对"]),
    "t-tf-dir": ("不对", ["对"]),
    "t-count": ("找一个对应点，数它移动了几格", ["数两个图形中间空了几格", "数图形占了几格", "数图形有几条边"]),
    "t-line": ("沿直线运动", ["绕着一个点转动", "对折", "原地不动"]),
    "r-def": ("旋转", ["平移", "对称", "滑动"]),
    "r-change": ("方向和位置", ["形状", "大小", "形状和大小"]),
    "r-tf-size": ("对", ["不对"]),
    "r-tf-dir": ("不对", ["对"]),
    "r-same": ("形状和大小都不变", ["方向都不变", "位置都不变", "都是沿直线运动"]),
    "r-diff": ("平移沿直线运动，旋转绕一个点或轴转动", ["平移会改变形状，旋转不会", "旋转沿直线运动，平移绕点转动", "没有不同"]),
}
SYMMOVE_FACT_CAT = {"s": "symmetric", "t": "translate", "r": "rotate"}


def symmove_reflect(p, a, b):
    import math
    (x, y), (x1, y1), (x2, y2) = p, a, b
    dx, dy = x2 - x1, y2 - y1
    t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)
    return (2 * (x1 + t * dx) - x, 2 * (y1 + t * dy) - y)


def symmove_is_axis(pts, a, b, tol=0.8):
    import math
    return all(min(math.hypot(r[0] - q[0], r[1] - q[1]) for q in pts) <= tol for r in (symmove_reflect(p, a, b) for p in pts))


def symmove_same_line(l1, l2):
    import math
    (a, b), (c, d) = l1, l2
    ux, uy, vx, vy = b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]
    lu, lv = math.hypot(ux, uy), math.hypot(vx, vy)
    if abs(ux * vy - uy * vx) > 0.03 * lu * lv:
        return False
    return abs((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / lu < 1.5


def symmove_axes(pts):
    """every 对称轴 of the polygon: an axis passes through the vertex centre and a vertex or an edge midpoint."""
    import math
    n = len(pts)
    g = (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n)
    cands = [tuple(p) for p in pts] + [((pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2) for i in range(n)]
    out = []
    for c in cands:
        if math.hypot(c[0] - g[0], c[1] - g[1]) >= 1 and symmove_is_axis(pts, g, c) and not any(symmove_same_line((g, c), o) for o in out):
            out.append((g, c))
    return out


def symmove_seg(s):
    return ((s[0], s[1]), (s[2], s[3]))


def symmove_symmetric(pts):
    return bool(symmove_axes(pts))


def check_symmove(q):
    errors = []
    cat, mode, calc = q.get("category"), q.get("mode"), q.get("calc", {})
    if mode == "foldaxis":
        pts, lines = q["shape"]["pts"], q["lines"]
        if not 4 <= len(lines) <= 8:
            errors.append("找对称轴要画 4—8 条线")
        segs = [symmove_seg(s) for s in lines]
        want = [i for i, s in enumerate(segs) if symmove_is_axis(pts, *s)]
        if q.get("answer") != want:
            errors.append(f"对称轴应是 {want}，题里是 {q.get('answer')}")
        for ax in symmove_axes(pts):
            if not any(symmove_same_line(ax, s) for s in segs):
                errors.append("图形有一条对称轴没有画出来")
        for i in range(len(segs)):
            for j in range(i):
                if symmove_same_line(segs[i], segs[j]):
                    errors.append("有两条线重合")
        text = f"对称轴是 {'、'.join(SYMMOVE_CIRC[i] for i in want)}，共 {len(want)} 条" if want else "没有对称轴"
        if q.get("answerText") != text:
            errors.append(f"answerText 应为“{text}”")
    elif mode == "movesort":
        items = q.get("items", [])
        if not 4 <= len(items) <= 6:
            errors.append("分一分要 4—6 张卡片")
        want = [SYMMOVE_MOTION.get(it["t"]) for it in items]
        if None in want:
            errors.append("有卡片不在平移/旋转表里")
        elif q.get("answer") != want or len(set(want)) != 2:
            errors.append(f"分类答案应为 {want}（两类都要有）")
        else:
            text = "；".join(f"{SYMMOVE_KIND[k]}：" + "、".join(it["t"] for it, w in zip(items, want) if w == k) for k in "pr")
            if q.get("answerText") != text:
                errors.append(f"answerText 应为“{text}”")
    elif mode == "fill":
        if calc.get("kind") != "grid":
            errors.append("未知的填空题")
        else:
            errors += symmove_grid(q)
            if q["fields"][0]["answer"] != str(calc.get("n")):
                errors.append("平移格数答案不对")
    else:
        kind = calc.get("kind")
        if kind in ("row", "foldrow"):
            items = q["fig"]["items"]
            if kind == "row":
                flags = [symmove_symmetric(it["pts"]) for it in items]
                good = [i for i, f in enumerate(flags) if f == (calc.get("ask") == "is")]
            else:
                good = [i for i, it in enumerate(items) if symmove_is_axis(it["pts"], *symmove_seg(it["seg"]))]
            if len(good) != 1:
                errors.append(f"图里符合要求的应恰好 1 个，现在 {len(good)} 个")
            elif q.get("answer") != "ABCD"[good[0]]:
                errors.append(f"答案应为 {'ABCD'[good[0]]}")
        elif kind in ("char", "letter", "digit"):
            table = {"char": SYMMOVE_CHAR, "letter": SYMMOVE_LETTER, "digit": SYMMOVE_DIGIT}[kind]
            want = calc.get("ask") == "is"
            good = [o for o in q["options"] if table.get(o) == want]
            if any(o not in table for o in q["options"]) or good != [q.get("answer")]:
                errors.append("轴对称字符题的答案不唯一或不对")
        elif kind == "fact":
            fid = calc.get("fact")
            if fid not in SYMMOVE_FACTS:
                errors.append("未知的知识点题")
            else:
                ans, ds = SYMMOVE_FACTS[fid]
                if q.get("answer") != ans or set(q["options"]) - {ans} - set(ds):
                    errors.append("知识点题答案或选项不对")
                if cat != SYMMOVE_FACT_CAT[fid[0]]:
                    errors.append("知识点题分类不对")
        elif kind == "life":
            w = calc.get("want")
            good = [o for o in q["options"] if SYMMOVE_MOTION.get(o) == w]
            if any(o not in SYMMOVE_MOTION for o in q["options"]) or good != [q.get("answer")]:
                errors.append("平移/旋转现象题答案不唯一或不对")
            if q.get("prompt") != f"下面哪个是{SYMMOVE_KIND.get(w)}现象？":
                errors.append("题干和要找的运动不一致")
        elif kind == "grid":
            errors += symmove_grid(q)
            want = f"向{calc['dir']}平移 {calc['n']} 格"
            if q.get("answer") != want:
                errors.append(f"答案应为“{want}”")
        else:
            errors.append(f"未知题型 {kind}")
    return errors


def symmove_grid(q):
    errors = []
    f, calc = q["fig"], q["calc"]
    ux, uy = {"右": (1, 0), "左": (-1, 0), "上": (0, -1), "下": (0, 1)}[calc["dir"]]
    n = calc["n"]
    if len(f["from"]) != len(f["to"]) or any(t != [a + ux * n, b + uy * n] for (a, b), t in zip(f["from"], f["to"])):
        errors.append("图形②不是图形①按题里的方向和格数平移得到的")
    allp = f["from"] + f["to"]
    if min(p[0] for p in allp) < 0 or min(p[1] for p in allp) < 0 or max(p[0] for p in allp) > f["cols"] or max(p[1] for p in allp) > f["rows"]:
        errors.append("图形超出方格纸")
    span = (max(p[0] for p in f["from"]) - min(p[0] for p in f["from"])) if ux else (max(p[1] for p in f["from"]) - min(p[1] for p in f["from"]))
    if n <= span:
        errors.append("两个图形重叠了，平移格数要大于图形的宽")
    return errors


CHICKEN_FACTS = {
    "鸡兔同笼，假设全是鸡，用少了的脚数÷2，算出来的是什么？": "兔的只数",
    "鸡兔同笼，假设全是兔，用多了的脚数÷2，算出来的是什么？": "鸡的只数",
    "把笼子里的一只鸡换成一只兔，头数不变，脚的总数会怎样？": "多 2 只",
    "抬脚法：每只鸡抬起一只脚，每只兔抬起两只脚。地上脚的总数会怎样？": "变成原来的一半",
    "抬脚以后，地上的脚数减去头数，得到的是什么？": "兔的只数",
    "抬脚法把难的问题变成简单的问题，这种思维方法叫什么？": "化归法",
    "解答租船问题的方法是什么？": "先假设、再调整",
    "“鸡兔同笼”属于什么问题？": "假设问题",
}


def chicken_nums(text):
    import re
    return [int(n) for n in re.findall(r"\d+", text)]


def chicken_split(total, amount, a, b):
    """every (x, y) with x + y = total and a·x + b·y = amount (brute force)"""
    return [(x, total - x) for x in range(total + 1) if a * x + b * (total - x) == amount]


def chicken_plans(n, big, small):
    """租船方案 (cost, big, small) with no spare boat, cheapest first"""
    (bs, bp), (ss, sp) = big, small
    out = []
    for b in range(n // bs + 2):
        for s in range(n // ss + 2):
            seats = b * bs + s * ss
            if seats >= n and (b == 0 or seats - bs < n) and (s == 0 or seats - ss < n):
                out.append((b * bp + s * sp, b, s))
    return sorted(out)


def check_chicken(q):
    """鸡兔同笼: every answer recomputed by brute force from q.calc (assume from heads and legs)."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    nums = chicken_nums(q["prompt"])
    if q.get("mode") == "assume":
        h, legs = q.get("heads"), q.get("legs")
        sols = chicken_split(h, legs, 2, 4)
        if len(sols) != 1:
            return errors + [f"头 {h}、脚 {legs} 没有唯一的鸡兔只数：{sols}"]
        c, r = sols[0]
        if not (1 <= c and 1 <= r and h <= 12):
            errors.append("鸡和兔都至少 1 只，头数不超过 12（笼子要放得下）")
        if q.get("start") not in ("chicken", "rabbit"):
            errors.append("start 应为 chicken 或 rabbit")
        if nums[:2] != [h, legs]:
            errors.append("题干里的头数、脚数和题目数据不一致")
        if ("假设全是鸡" in q["prompt"]) != (q.get("start") == "chicken"):
            errors.append("题干说的假设和 start 不一致")
        if q.get("answerText") != f"鸡 {c} 只，兔 {r} 只（{c}×2＋{r}×4＝{legs}）":
            errors.append(f"answerText 应为 鸡 {c} 只，兔 {r} 只")
        return errors
    if kind in ("both", "rabbit", "step", "step_rabbit", "lift"):
        h, legs = calc["heads"], calc["legs"]
        sols = chicken_split(h, legs, 2, 4)
        if len(sols) != 1 or min(sols[0]) < 1:
            return errors + ["鸡兔只数不唯一或有一种是 0"]
        c, r = sols[0]
        want = {"both": [c, r], "rabbit": [r], "step": [2 * h, legs - 2 * h, r],
                "step_rabbit": [4 * h, 4 * h - legs, c], "lift": [legs // 2, r]}[kind]
        if fields != [str(x) for x in want]:
            errors.append(f"应为 {want}")
        if nums[:2] != [h, legs]:
            errors.append("题干里的头数、脚数和题目数据不一致")
    elif kind == "boat_plan":
        n, big, small = calc["n"], calc["big"], calc["small"]
        ps = chicken_plans(n, big, small)
        if len(ps) > 1 and ps[0][0] == ps[1][0]:
            errors.append("最省钱的方案不唯一")
        cost, b, s = ps[0]
        if fields != [str(b), str(s), str(cost)]:
            errors.append(f"应为大船 {b} 条、小船 {s} 条、{cost} 元")
        if nums != [n, big[0], big[1], small[0], small[1]]:
            errors.append("题干里的数和题目数据不一致")
    elif kind == "boat_fixed":
        k, n, bs, ss = calc["boats"], calc["people"], calc["big"], calc["small"]
        sols = chicken_split(k, n, bs, ss)
        if len(sols) != 1 or min(sols[0]) < 1:
            errors.append(f"大小船条数不唯一：{sols}")
        elif fields != [str(sols[0][0]), str(sols[0][1])]:
            errors.append(f"应为大船 {sols[0][0]} 条、小船 {sols[0][1]} 条")
        if nums != [bs, ss, k, n]:
            errors.append("题干里的数和题目数据不一致")
    elif kind == "boat_cheaper":
        (bs, bp), (ss, sp) = calc["big"], calc["small"]
        want = "大船" if bp * ss < sp * bs else "小船" if bp * ss > sp * bs else "一样便宜"
        if q["answer"] != want:
            errors.append(f"应为 {want}")
        if nums != [bs, bp, ss, sp]:
            errors.append("题干里的数和题目数据不一致")
    elif kind == "pair":
        k, tot, (p1, p2) = calc["total"], calc["sum"], calc["per"]
        sols = chicken_split(k, tot, p1, p2)
        if len(sols) != 1 or min(sols[0]) < 1:
            errors.append(f"答案不唯一：{sols}")
        elif fields != [str(sols[0][0]), str(sols[0][1])]:
            errors.append(f"应为 {sols[0][0]} 和 {sols[0][1]}")
        if k not in nums or tot not in nums:
            errors.append("题干里的数和题目数据不一致")
    elif kind == "score":
        n, a, b, score = calc["n"], calc["right"], calc["wrong"], calc["score"]
        sols = [x for x in range(n + 1) if a * x - b * (n - x) == score]
        if len(sols) != 1:
            errors.append(f"答对题数不唯一：{sols}")
        elif fields != [str(sols[0])]:
            errors.append(f"应为答对 {sols[0]} 题")
        if nums != [n, a, b, score]:
            errors.append("题干里的数和题目数据不一致")
    elif kind == "fact":
        if q["answer"] != CHICKEN_FACTS.get(q["prompt"]):
            errors.append(f"应为 {CHICKEN_FACTS.get(q['prompt'])}")
    elif kind in ("short_chicken", "over_rabbit"):
        h, d = calc["heads"], calc["diff"]
        legs = 2 * h + d if kind == "short_chicken" else 4 * h - d
        sols = chicken_split(h, legs, 2, 4)
        if d % 2 or len(sols) != 1 or min(sols[0]) < 1:
            errors.append("数据不成立")
        else:
            c, r = sols[0]
            want = f"{r if kind == 'short_chicken' else c} 只"
            if q["answer"] != want:
                errors.append(f"应为 {want}")
        if nums != [h, d]:
            errors.append("题干里的数和题目数据不一致")
    else:
        errors.append(f"未知的 calc.kind {kind}")
    return errors


from fractions import Fraction as laws_F

LAWS_EQ = {
    "加法交换律": ("{a}+{b}", "{b}+{a}"),
    "加法结合律": ("({a}+{b})+{c}", "{a}+({b}+{c})"),
    "乘法交换律": ("{a}*{b}", "{b}*{a}"),
    "乘法结合律": ("({a}*{b})*{c}", "{a}*({b}*{c})"),
    "乘法分配律": ("({a}+{b})*{c}", "{a}*{c}+{b}*{c}"),
    "连减的性质": ("{a}-{b}-{c}", "{a}-({b}+{c})"),
    "连除的性质": ("{a}/{b}/{c}", "{a}/({b}*{c})"),
    "加法交换律、结合律": ("{a}+{b}+{c}", "{b}+({a}+{c})"),
    "乘法交换律、结合律": ("{a}*{b}*{c}", "{b}*({a}*{c})"),
}
LAWS_PRETTY = str.maketrans({"+": "＋", "-": "－", "*": "×", "/": "÷", "(": "（", ")": "）", "=": "＝"})
LAWS_ASCII = str.maketrans({"＋": "+", "－": "-", "×": "*", "÷": "/", "（": "(", "）": ")", "＝": "="})


def laws_value(expr):
    if not re.fullmatch(r"[\d+\-*/() ]+", expr):
        raise ValueError(expr)
    return eval(re.sub(r"\d+", lambda m: f"F({m.group()})", expr), {"F": laws_F})


def laws_true(eq):
    """'（66＋4）×38＝66×38＋4×38' → both sides equal?"""
    left, right = eq.translate(LAWS_ASCII).split("=")
    return laws_value(left) == laws_value(right)


def laws_eq_text(law, v):
    left, right = LAWS_EQ[law]
    return (left.format(**v) + "=" + right.format(**v)).translate(LAWS_PRETTY)


def laws_pair_ok(op, nums):
    """The one pair of positions that should be worked out first, or None when there is not exactly one."""
    if op in "+*":
        hits = []
        for i in range(len(nums)):
            for j in range(i + 1, len(nums)):
                s = nums[i] + nums[j] if op == "+" else nums[i] * nums[j]
                if s % 10 == 0 if op == "+" else s % 100 == 0:
                    hits.append([i, j])
        if len(hits) != 1:
            return None
        i, j = hits[0]
        s = nums[i] + nums[j] if op == "+" else nums[i] * nums[j]
        if op == "+" and s % 100:
            return None
        return hits[0]
    if len(nums) != 3:
        return None
    if op == "-" and (nums[1] + nums[2]) % 100 == 0 and nums[1] % 10 and nums[2] % 10:
        return [1, 2]
    if op == "/" and nums[1] * nums[2] in (100, 1000):
        return [1, 2]
    return None


def check_laws(q):
    errors = []
    mode = q.get("mode")
    if mode == "pairup":
        op, nums, pair = q.get("op"), q.get("nums"), q.get("pair")
        if op not in ("+", "-", "*", "/") or not all(isinstance(n, int) and n > 0 for n in nums or []):
            return ["凑整题的运算或数不对"]
        want = laws_pair_ok(op, nums)
        if want is None or want != pair:
            return [f"凑整的两个数应只有一对，题里是 {pair}，算出 {want}"]
        if op in "+*" and pair == [0, 1]:
            errors.append("前两个数本来就先算，用不着运算定律")
        i, j = pair
        inner = nums[i] + nums[j] if op == "+" else nums[i] * nums[j] if op in "*/" else nums[1] + nums[2]
        if q.get("inner") != inner:
            errors.append(f"括号里应得 {inner}")
        expr = op.join(map(str, nums))
        total = laws_value(expr)
        if total.denominator != 1 or q.get("answer") != int(total):
            errors.append(f"得数应为 {total}")
        law = {"-": "连减的性质", "/": "连除的性质"}.get(op) or (
            ("加法" if op == "+" else "乘法") + ("结合律" if len(nums) == 3 and pair == [1, 2] else "交换律、结合律"))
        if q.get("law") != law:
            errors.append(f"应为 {law}")
        shown = expr.translate(LAWS_PRETTY)
        if not q.get("prompt", "").endswith(shown):
            errors.append("题干和算式不一致")
        text = q.get("answerText", "")
        if not (text.startswith(shown + "＝") and text.endswith(f"＝{int(total)}（{law}）")):
            errors.append("answerText 和计算过程不一致")
        steps = text.rsplit("（", 1)[0].split("＝")
        if len(steps) != 4 or any(laws_value(s.translate(LAWS_ASCII)) != total for s in steps):
            errors.append("answerText 每一步都应相等")
        return errors
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if kind == "which":
        law, v = calc.get("law"), calc.get("v", {})
        if law not in LAWS_EQ:
            return [f"未知定律 {law}"]
        eq = laws_eq_text(law, v)
        if not laws_true(eq):
            errors.append("等式两边不相等")
        if q.get("prompt") != f"{eq}，用了什么运算定律或性质？":
            errors.append("题干和等式不一致")
        if q.get("answer") != law:
            errors.append(f"应为 {law}")
    elif kind == "fillin":
        law, v, k = calc.get("law"), calc.get("v", {}), calc.get("hide")
        if law not in LAWS_EQ or "、" in law:
            return [f"未知定律 {law}"]
        full = "=".join(LAWS_EQ[law])
        slots = list(re.finditer(r"\{(\w)\}", full))
        letter = slots[k].group(1)
        if sum(s.group(1) == letter for s in slots) < 2:
            errors.append("挖去的数在等式里只出现一次，看不出来")
        out, last = [], 0
        for i, m in enumerate(slots):
            out.append(full[last:m.start()])
            out.append("□" if i == k else str(v[m.group(1)]))
            last = m.end()
        out.append(full[last:])
        shown = "".join(out).translate(LAWS_PRETTY)
        if q.get("prompt") != f"根据{law}，在□里填数：{shown}":
            errors.append("题干和等式不一致")
        if [f["answer"] for f in q.get("fields", [])] != [str(v[letter])]:
            errors.append(f"□里应填 {v[letter]}")
        if not laws_true(laws_eq_text(law, v)):
            errors.append("等式两边不相等")
    elif kind == "simple":
        expr, way = calc.get("expr", ""), calc.get("way", "")
        val = laws_value(expr)
        if val.denominator != 1 or [f["answer"] for f in q.get("fields", [])] != [str(int(val))]:
            errors.append(f"得数应为 {val}")
        if laws_value(way) != val:
            errors.append("简便算法和原式不相等")
        if q.get("prompt") != f"用简便方法计算：{expr.translate(LAWS_PRETTY)}":
            errors.append("题干和算式不一致")
        if not q.get("explanation", "").startswith(f"{expr.translate(LAWS_PRETTY)}＝{way.translate(LAWS_PRETTY)}＝{int(val)}"):
            errors.append("解析和算式不一致")
    elif kind in ("right", "wrong"):
        for o in q.get("options", []):
            # the left side is what the child works out, so it must be a whole number (a false right side may not be)
            if laws_value(o.translate(LAWS_ASCII).split("=")[0]).denominator != 1:
                errors.append(f"算式左边的得数不是整数：{o}")
        truth = [laws_true(o) for o in q.get("options", [])]
        pick = [o for o, t in zip(q["options"], truth) if t == (kind == "right")]
        if len(pick) != 1 or pick[0] != q.get("answer"):
            errors.append(f"应只有一个{'对' if kind == 'right' else '错'}的算式：{pick}")
        want = "下面哪个算式是对的？" if kind == "right" else "下面哪个简便计算是错的？"
        if q.get("prompt") != want:
            errors.append("题干和题型不一致")
    else:
        errors.append(f"未知题型 {kind}")
    return errors


from decimal import Decimal as decsense_D

DECSENSE_CN = "零一二三四五六七八九"
DECSENSE_DEN = {10: "十分之", 100: "百分之", 1000: "千分之"}
DECSENSE_MOVE = {1: "一", 2: "两", 3: "三", 4: "四"}
DECSENSE_PLACE = {1: ("十分位", "0.1"), 2: ("百分位", "0.01"), 3: ("千分位", "0.001")}
DECSENSE_RATES = {("厘米", "米"): 100, ("克", "千克"): 1000, ("米", "千米"): 1000, ("角", "元"): 10, ("分米", "米"): 10,
                  ("千克", "吨"): 1000}
DECSENSE_BASE = {"万": 10000, "亿": 100000000}


def decsense_fmt(d):
    return format(decsense_D(d).normalize(), "f")


def decsense_int_read(n):
    if n == 0:
        return "零"
    out, zero = "", False
    for unit, v in (("千", 1000), ("百", 100), ("十", 10), ("", 1)):
        digit = n // v % 10
        if digit:
            if zero and out:
                out += "零"
            out += ("" if (unit == "十" and digit == 1 and n < 20) else DECSENSE_CN[digit]) + unit
            zero = False
        elif out:
            zero = True
    return out


def decsense_read(s):
    i, _, f = str(s).partition(".")
    return decsense_int_read(int(i)) + ("点" + "".join(DECSENSE_CN[int(c)] for c in f) if f else "")


def decsense_words(num, den):
    return DECSENSE_DEN[den] + decsense_int_read(num)


def decsense_round(x, places, mode="ROUND_HALF_UP"):
    return f"{decsense_D(x).quantize(decsense_D(1).scaleb(-places), rounding=mode):.{places}f}"


def check_decsense(q):
    D = decsense_D
    errors = []
    cat, mode, c = q.get("category"), q.get("mode"), q.get("calc") or {}
    if cat not in ("decgrid", "movedot", "meaning", "property", "convert", "near"):
        return [f"未知分类 {cat}"]
    if mode == "decgrid":
        kind, n = q.get("kind"), q.get("target")
        den = {"ten": 10, "hundred": 100}.get(kind)
        if not den or not isinstance(n, int) or not 0 < n < den:
            return [f"涂色题 kind/target 不对：{kind} {n}"]
        x = decsense_fmt(D(n) / den)
        w = decsense_words(n, den)
        if q.get("answer") != x:
            errors.append(f"答案应是 {x}")
        given = x if q.get("form") == "dec" else w
        if q.get("given") != given or given not in q.get("prompt", ""):
            errors.append(f"题干应写出“{given}”")
        if q.get("form") != "dec" and not q.get("ask"):
            errors.append("用文字给出的涂色题要让学生写出小数")
        if q.get("form") == "dec" and q.get("ask"):
            errors.append("题干已经给出小数，不用再写")
        u = "份" if kind == "ten" else "格"
        want = f"涂 {n} {u}" + (f"，写作 {x}" if q.get("ask") else f"（{x}）")
        if q.get("answerText") != want:
            errors.append(f"answerText 应是“{want}”")
        if f"涂 {n} " not in q.get("explanation", ""):
            errors.append("解析要写出涂几份")
        return errors
    if mode == "movedot":
        start, shift = q.get("start"), q.get("shift")
        if not isinstance(shift, int) or not 1 <= abs(shift) <= 3:
            return [f"移动位数不对：{shift}"]
        if decsense_fmt(start) != start:
            errors.append(f"起始数应写成 {decsense_fmt(start)}")
        target = decsense_fmt(D(start) * (D(10) ** shift))
        if q.get("answer") != target:
            errors.append(f"答案应是 {target}")
        way = "向右" if shift > 0 else "向左"
        want = f"小数点{way}移动{DECSENSE_MOVE[abs(shift)]}位：{start} → {target}"
        if q.get("answerText") != want:
            errors.append(f"answerText 应是“{want}”")
        p = q.get("prompt", "")
        times = str(10 ** abs(shift))
        m_times = re.match(r"(\S+) ([×÷]) (\d+) ＝？", p)
        if m_times:
            if m_times.group(1) != start or m_times.group(3) != times or (m_times.group(2) == "×") != (shift > 0):
                errors.append("题干的算式和移动方向对不上")
        elif "扩大到原来的" in p:
            if shift < 0 or f"{start} 扩大到原来的 {times} 倍" not in p:
                errors.append("扩大题和移动方向对不上")
        elif "缩小到原来的" in p:
            if shift > 0 or f"{start} 缩小到原来的 1/{times}" not in p:
                errors.append("缩小题和移动方向对不上")
        elif "改写成以" in p:
            m = re.match(r"把 (\S+) (\S+?)改写成以“(\S+?)”为单位的数", p)
            if not m or m.group(1) != start:
                errors.append("改写题的题干格式不对")
            else:
                a, b = m.group(2), m.group(3)
                if (a, b) in DECSENSE_RATES:
                    ok = shift < 0 and 10 ** -shift == DECSENSE_RATES[(a, b)]
                elif (b, a) in DECSENSE_RATES:
                    ok = shift > 0 and 10 ** shift == DECSENSE_RATES[(b, a)]
                else:
                    ok = False
                if not ok:
                    errors.append(f"{a}改写成{b}，小数点移动方向或位数不对")
        elif "找回原来的数" in p:
            m = re.match(r"一个数的小数点(向右|向左)移动(\S)位后是 ([\d.]+)。", p)
            if not m or m.group(3) != start or DECSENSE_MOVE[abs(shift)] != m.group(2) or (m.group(1) == "向右") != (shift < 0):
                errors.append("找原数题的方向或位数不对")
        else:
            errors.append("看不懂移小数点题的题干")
        if target not in q.get("explanation", ""):
            errors.append("解析里要写出得数")
        return errors

    kind = c.get("kind")
    ans = q.get("answer")
    fields = q.get("fields") or []
    got = [f.get("answer") for f in fields]
    p = q.get("prompt", "")
    if kind == "w2d":
        x = decsense_fmt(D(c["num"]) / c["den"])
        if got != [x] or decsense_words(c["num"], c["den"]) not in p:
            errors.append(f"{decsense_words(c['num'], c['den'])}应写成 {x}")
    elif kind == "d2w":
        x = c["x"]
        places = len(x.split(".")[1])
        want = decsense_words(int(x.split(".")[1]), 10 ** places)
        if D(x) >= 1 or ans != want or f"{x} 表示" not in p:
            errors.append(f"{x} 表示{want}")
    elif kind == "place":
        x, pos = c["x"], c["pos"]
        name, unit = DECSENSE_PLACE[pos]
        digit = x.split(".")[1][pos - 1]
        if ans != unit or f"{x} 中，{name}上的 {digit} 表示 {digit} 个" not in p:
            errors.append(f"{x} 的{name}上是 {digit}，计数单位 {unit}")
    elif kind == "rate":
        a, b = D(c["a"]), D(c["b"])
        if b != a * 10:
            errors.append("进率题的两个计数单位不相邻")
        want = c["b"] if c["form"] == "many" else "10"
        text = f"10 个 {c['a']} 是多少？" if c["form"] == "many" else f"{c['b']} 里面有几个 {c['a']}？"
        if got != [want] or p != text:
            errors.append(f"进率题答案应是 {want}")
    elif kind == "read":
        if ans != decsense_read(c["x"]) or f"{c['x']} 读作" not in p:
            errors.append(f"{c['x']} 读作 {decsense_read(c['x'])}")
    elif kind == "simp":
        x = c["x"]
        want = decsense_fmt(x)
        if ans != want or f"把 {x} 化简" not in p or not x.endswith("0"):
            errors.append(f"{x} 化简是 {want}")
        if sum(1 for o in q["options"] if D(o) == D(x)) != 1:
            errors.append("化简题只能有一个选项和原数相等")
    elif kind == "three":
        x = c["x"]
        want = f"{D(x):.3f}"
        if ans != want or f"把 {x} 改写成三位小数" not in p:
            errors.append(f"{x} 改写成三位小数是 {want}")
        if sum(1 for o in q["options"] if D(o) == D(x) and len(o.partition(".")[2]) == 3) != 1:
            errors.append("改写题只能有一个三位小数选项和原数相等")
    elif kind == "zero":
        same = []
        for o in q["options"]:
            if o.count("0") != 1 or o.startswith("0"):
                errors.append(f"选项 {o} 要恰好有一个 0，而且不在最前面")
                continue
            left = o.replace("0", "")
            if left.endswith("."):
                left = left[:-1]
            if D(left) == D(o):
                same.append(o)
        if same != [ans]:
            errors.append(f"去掉 0 后大小不变的应只有 {same}")
    elif kind == "cmp":
        a, b = D(c["a"]), D(c["b"])
        want = ">" if a > b else "<" if a < b else "="
        if ans != want or f"{c['a']} ○ {c['b']}" not in p:
            errors.append(f"{c['a']} {want} {c['b']}")
    elif kind in ("max", "min"):
        nums = c["nums"]
        want = (max if kind == "max" else min)(nums, key=D)
        if ans != want or sorted(q["options"]) != sorted(nums) or len({D(n) for n in nums}) != len(nums):
            errors.append(f"{'最大' if kind == 'max' else '最小'}的是 {want}")
        if ("最大" in p) != (kind == "max"):
            errors.append("题干问的和答案对不上")
    elif kind == "unit":
        low, high = c["low"], c["high"]
        r = DECSENSE_RATES.get((low, high))
        if not r:
            return errors + [f"不认识的单位 {low}/{high}"]
        if c["form"] == "low":
            want = [decsense_fmt(D(c["n"]) / r)]
            text = f"{c['n']} {low}＝（　）{high}"
        elif c["form"] == "mix":
            want = [decsense_fmt(D(c["a"]) + D(c["b"]) / r)]
            text = f"{c['a']} {high} {c['b']} {low}＝（　）{high}"
            if not 0 < c["b"] < r:
                errors.append("低级单位的数要比进率小")
        else:
            x = D(c["x"])
            a = int(x)
            want = [str(a), decsense_fmt((x - a) * r)]
            text = f"{c['x']} {high}＝（　）{high}（　）{low}"
        if got != want or p != text:
            errors.append(f"改写答案应是 {want}")
    elif kind == "wan":
        base = DECSENSE_BASE[c["unit"]]
        want = decsense_fmt(D(c["n"]) / base)
        if got != [want] or str(c["n"]) not in p or f"用“{c['unit']}”作单位" not in p:
            errors.append(f"{c['n']}＝{want}{c['unit']}")
        if c["n"] % base == 0:
            errors.append("改写成小数的数不能是整万或整亿")
    elif kind == "round":
        x, places = c["x"], c["places"]
        want = decsense_round(x, places)
        if ans != want or f"{x} {['保留整数', '保留一位小数', '保留两位小数'][places]}" not in p:
            errors.append(f"{x} {places} 位近似数是 {want}")
        if any(o != want and D(o) == D(want) and len(o.partition('.')[2]) == places for o in q["options"]):
            errors.append("有别的选项和正确近似数写法相同")
    elif kind == "wanround":
        base = DECSENSE_BASE[c["unit"]]
        exact = D(c["n"]) / base
        want = decsense_round(exact, 1) + " " + c["unit"]
        if ans != want or str(c["n"]) not in p:
            errors.append(f"约是 {want}")
        if decsense_round(exact, 1) == decsense_fmt(exact):
            errors.append("改写后不用四舍五入，换一个数")
    elif kind == "range":
        y = D(c["y"])
        want = decsense_fmt(y + D("0.04")) if c["which"] == "max" else decsense_fmt(y - D("0.05"))
        if got != [want] or f"保留一位小数是 {c['y']}" not in p or ("最大" in p) != (c["which"] == "max"):
            errors.append(f"答案应是 {want}")
        if decsense_round(want, 1) != c["y"]:
            errors.append("答案保留一位小数后要等于题里的数")
    else:
        errors.append(f"未知 calc.kind {kind}")
    return errors


AVERAGE_FACTS = {
    "level": "整体水平",
    "few": "移多补少",
    "method": "总数÷份数",
    "hefen": "先求总数，再除以份数",
    "merge": "复式条形统计图",
    "legend": "图例",
    "good": "便于比较两组数据的多少",
    "bar": "直条的长短",
    "two": "横向和纵向",
    "between": "在最大数和最小数之间",
    "notone": "不一定",
    "break": "省略了 0 到 60 之间的部分",
    "bigger": "变大",
    "scale": "用同样的单位长度，用不同颜色或花纹分开",
    "pond": "不能放心，有的地方可能比平均水深深得多",
}
AVERAGE_COLOR = ["深蓝色", "橙色"]


def average_fields(q):
    return [f["answer"] for f in q.get("fields", [])]


def average_chart_errors(c):
    errors = []
    base, scale, cells = c.get("base", 0), c["scale"], c["cells"]
    top = (base + (cells - 1) * scale) if base else cells * scale
    if len(c.get("series", [])) != 2:
        errors.append("复式条形统计图要有两组数据")
    for it in c["items"]:
        for v in (it["a"], it["b"]):
            if v % scale or v > top or (base and v <= base) or v <= 0:
                errors.append(f"{it['name']} 的 {v} 画不到格线上或超出纵轴")
    return errors


def check_average(q):
    errors = []
    cat, calc = q.get("category"), q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "levelup":
        vals, n = q["values"], len(q["values"])
        if not 3 <= n <= 5 or len(q.get("names", [])) != n:
            errors.append("要有 3—5 列，每列一个名字")
        if sum(vals) % n:
            return errors + ["总数不能被份数整除"]
        avg = sum(vals) // n
        if q.get("answer") != avg:
            errors.append(f"平均数应为 {avg}")
        if len(set(vals)) == 1 or max(vals) > 9 or min(vals) < 1:
            errors.append("每列 1—9 块，而且不能一开始就一样高")
        text = f"移成每人 {avg} {q['unit']}：（{'＋'.join(map(str, vals))}）÷{n}＝{avg}（{q['unit']}）"
        if q.get("answerText") != text:
            errors.append("answerText 和计算不一致")
        for nm, v in zip(q["names"], vals):
            if f"{nm} {v} {q['unit']}" not in q["prompt"]:
                errors.append(f"题干里没有 {nm} {v} {q['unit']}")
        return errors
    if cat == "mean":
        if kind == "avg":
            nums = calc["nums"]
            want = sum(nums) / len(nums)
            if not all(str(x) in q["prompt"] for x in nums):
                errors.append("题干里的数和计算不一致")
        elif kind == "total":
            want = calc["avg"] * calc["n"]
            if f"{calc['n']} " not in q["prompt"] or f" {calc['avg']} " not in q["prompt"]:
                errors.append("题干里的数和计算不一致")
        elif kind == "missing":
            want = calc["avg"] * (len(calc["nums"]) + 1) - sum(calc["nums"])
            if not 0 <= want <= 100 or f"平均成绩是 {calc['avg']} 分" not in q["prompt"]:
                errors.append("题干和计算不一致，或成绩超出 0—100")
        elif kind == "mix":
            (n1, a1), (n2, a2) = calc["groups"]
            want = (n1 * a1 + n2 * a2) / (n1 + n2)
            if f"{n1} 人平均每人" not in q["prompt"] or f"{n2} 人平均每人" not in q["prompt"]:
                errors.append("题干里的人数和计算不一致")
        else:
            return errors + [f"未知 mean 题型 {kind}"]
        if want != int(want) or average_fields(q) != [str(int(want))]:
            errors.append(f"答案应为 {want}")
        return errors
    if cat == "chart":
        c = q.get("chart") or {}
        errors += average_chart_errors(c)
        if q.get("figure") != "average-chart":
            errors.append("看图题要有 average-chart 配图")
        items = {it["name"]: it for it in c["items"]}
        it = items.get(calc.get("item"))
        if kind == "read":
            want = str(it["a" if calc["series"] == 0 else "b"])
            if c.get("show"):
                errors.append("读数题不能在直条上标数")
            if average_fields(q) != [want]:
                errors.append(f"应为 {want}")
        elif kind == "diff":
            if average_fields(q) != [str(abs(it["a"] - it["b"]))]:
                errors.append("相差数算错了")
        elif kind == "sum":
            if average_fields(q) != [str(it["a"] + it["b"])]:
                errors.append("合计算错了")
        elif kind == "avg":
            key = "a" if calc["series"] == 0 else "b"
            vals = [x[key] for x in c["items"]]
            if sum(vals) % len(vals) or average_fields(q) != [str(sum(vals) // len(vals))]:
                errors.append("平均数算错了")
        elif kind == "more":
            want = c["series"][0] if it["a"] > it["b"] else c["series"][1] if it["b"] > it["a"] else "一样多"
            if q.get("answer") != want:
                errors.append(f"应为 {want}")
        elif kind == "maxdiff":
            diffs = sorted((abs(x["a"] - x["b"]), x["name"]) for x in c["items"])
            if diffs[-1][0] == diffs[-2][0] or q.get("answer") != diffs[-1][1]:
                errors.append("相差最多的项目不唯一或答错了")
        elif kind == "most":
            key = "a" if calc["series"] == 0 else "b"
            vals = sorted((x[key], x["name"]) for x in c["items"])
            if vals[-1][0] == vals[-2][0] or q.get("answer") != vals[-1][1]:
                errors.append("最多的项目不唯一或答错了")
        elif kind == "legend":
            if q.get("answer") != c["series"][calc["series"]] or AVERAGE_COLOR[calc["series"]] not in q["prompt"]:
                errors.append("图例颜色和答案不一致")
        else:
            errors.append(f"未知 chart 题型 {kind}")
        if it is None and kind in ("read", "diff", "sum", "more"):
            errors.append("题目里的项目不在图里")
        elif it is not None and it["name"] not in q["prompt"]:
            errors.append("题干里没有这个项目")
        return errors
    if cat == "meaning":
        if kind == "fact":
            key = calc.get("key")
            if key == "height":
                if not q.get("answer", "").startswith("可能比"):
                    errors.append("平均身高不代表每个人的身高")
            elif q.get("answer") != AVERAGE_FACTS.get(key):
                errors.append(f"应为 {AVERAGE_FACTS.get(key)}")
        elif kind == "addone":
            avg, add = calc["avg"], calc["add"]
            want = "变大" if add > avg else "变小" if add < avg else "不变"
            if q.get("answer") != want or f"平均数是 {avg}" not in q["prompt"] or f"一个数 {add}" not in q["prompt"]:
                errors.append(f"应为 {want}")
        elif kind == "range":
            nums = calc["nums"]
            if sum(nums) % len(nums) or q.get("answer") != sum(nums) // len(nums):
                errors.append("平均数算错了")
            if [o for o in q["options"] if o != q.get("answer") and min(nums) <= o <= max(nums)]:
                errors.append("干扰项不能在最大数和最小数之间")
            if "、".join(map(str, nums)) not in q["prompt"]:
                errors.append("题干里的数和计算不一致")
        elif kind == "plus":
            if q.get("answer") != calc["avg"] + calc["d"] or f"平均数是 {calc['avg']}" not in q["prompt"]:
                errors.append(f"应为 {calc['avg'] + calc['d']}")
        else:
            errors.append(f"未知 meaning 题型 {kind}")
        return errors
    return errors + [f"未知分类 {cat}"]


ORDER4_SHOW = {"+": "＋", "-": "－", "*": "×", "/": "÷"}
ORDER4_READ = {"＋": "+", "－": "-", "×": "*", "÷": "/", "+": "+", "-": "-", "*": "*", "/": "/"}
ORDER4_FACTS = {
    "在没有括号的算式里，只有加、减法时，要从左往右依次计算。": "对",
    "在没有括号的算式里，只有乘、除法时，要从左往右依次计算。": "对",
    "在没有括号的算式里，既有乘、除法又有加、减法，要先算乘、除法，后算加、减法。": "对",
    "在有括号的算式里，要先算括号里面的，后算括号外面的。": "对",
    "加法、减法、乘法、除法统称为四则运算。": "对",
    "减法是加法的逆运算，除法是乘法的逆运算。": "对",
    "在没有括号的算式里，既有乘、除法又有加、减法，要先算加、减法。": "错",
    "在没有括号的算式里，只有乘、除法时，要先算乘法，再算除法。": "错",
    "在有括号的算式里，要先算括号外面的乘、除法，再算括号里面的。": "错",
    "在没有括号的算式里，只有加、减法时，要先算加法，再算减法。": "错",
}
ORDER4_REL = {
    "已知两个数的和与其中的一个加数，求另一个加数，用什么运算？": "减法",
    "已知两个因数的积与其中一个因数，求另一个因数，用什么运算？": "除法",
    "求几个相同加数的和的简便运算，叫做什么？": "乘法",
    "加法各部分间的关系：加数＝（　）": "和－另一个加数",
    "减法各部分间的关系：减数＝（　）": "被减数－差",
    "减法各部分间的关系：被减数＝（　）": "减数＋差",
    "乘法各部分间的关系：因数＝（　）": "积÷另一个因数",
    "除法各部分间的关系：除数＝（　）": "被除数÷商",
    "除法各部分间的关系：被除数＝（　）": "商×除数",
    "有余数的除法：被除数＝（　）": "商×除数＋余数",
}


def order4_tokens(s):
    """'(85－25)×4＋60' -> ['(', 85, '-', 25, ')', '*', 4, '+', 60]"""
    out, num = [], ""
    for ch in str(s):
        if ch.isdigit():
            num += ch
            continue
        if num:
            out.append(int(num))
            num = ""
        if ch in "()（）":
            out.append("(" if ch in "(（" else ")")
        elif ch in ORDER4_READ:
            out.append(ORDER4_READ[ch])
        elif ch.strip():
            raise ValueError(f"算式里有不认识的字符 {ch!r}")
    if num:
        out.append(int(num))
    return out


def order4_text(tokens):
    return "".join(str(t) if isinstance(t, int) else ORDER4_SHOW.get(t, t) for t in tokens)


def order4_segments(tokens):
    """Index lists of the token runs where the next step may be: the innermost ( … ) groups, or the whole expression."""
    groups, stack = [], []
    for k, t in enumerate(tokens):
        if t == "(":
            stack.append(k)
        elif t == ")":
            start = stack.pop()
            inner = list(range(start + 1, k))
            if not any(tokens[j] in ("(", ")") for j in inner):
                groups.append(inner)
    return groups or [list(range(len(tokens)))]


def order4_valid(tokens):
    """Token indices of the operations that may be done next: inside the innermost brackets if there are any; within
    a run, 先乘除后加减 and 同级从左往右 (each ×÷ run may start at its first operation)."""
    ok = []
    for seg in order4_segments(tokens):
        ops = [k for k in seg if tokens[k] in ("+", "-", "*", "/")]
        muldiv = [k for k in ops if tokens[k] in ("*", "/")]
        if muldiv:
            prev = None
            for k in ops:
                if tokens[k] in ("*", "/") and (prev is None or tokens[prev] in ("+", "-")):
                    ok.append(k)
                prev = k
        elif ops:
            ok.append(ops[0])
    return ok


def order4_apply(tokens, k, value):
    t = tokens[: k - 1] + [value] + tokens[k + 2 :]
    j = k - 1
    if 0 < j < len(t) - 1 and t[j - 1] == "(" and t[j + 1] == ")":
        t = t[: j - 1] + [value] + t[j + 2 :]
    return t


def order4_do(a, op, b):
    """Exact result, or None when not a whole number ≥ 0."""
    if op == "+":
        return a + b
    if op == "-":
        return a - b if a >= b else None
    if op == "*":
        return a * b
    return a // b if b and a % b == 0 else None


def order4_steps(tokens):
    """Canonical step-by-step working (leftmost allowed operation each time): list of (a, op, b, result, tokens_after,
    reason), or None if some step is not a whole number ≥ 0."""
    steps, t = [], list(tokens)
    while len(t) > 1:
        ok = order4_valid(t)
        if not ok:
            return None
        k = ok[0]
        a, op, b = t[k - 1], t[k], t[k + 1]
        if not (isinstance(a, int) and isinstance(b, int)):
            return None
        r = order4_do(a, op, b)
        if r is None:
            return None
        seg = next(s for s in order4_segments(t) if k in s)
        in_paren = any(x == "(" for x in t)
        seg_ops = {t[j] for j in seg if t[j] in ORDER4_SHOW}
        if in_paren:
            reason = "先算括号里面的"
        elif op in "*/" and seg_ops & {"+", "-"}:
            reason = "先算乘除"
        elif sum(1 for j in seg if t[j] in ORDER4_SHOW) > 1:
            reason = "同级运算从左往右"
        else:
            reason = "最后算"
        t = order4_apply(t, k, r)
        steps.append((a, op, b, r, list(t), reason))
    return steps


def order4_value(s):
    st = order4_steps(order4_tokens(s))
    return None if st is None else (st[-1][3] if st else order4_tokens(s)[0])


def order4_chain(tokens):
    st = order4_steps(tokens)
    return order4_text(tokens) + "".join("＝" + order4_text(x[4]) for x in st)


def check_order4(q):
    """运算顺序闯关: every answer is recomputed from the expression in q / q.calc."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    if q.get("mode") == "calcorder":
        try:
            tokens = order4_tokens(q["expr"])
        except ValueError as e:
            return [str(e)]
        ops = [t for t in tokens if t in ORDER4_SHOW]
        if not 3 <= len(ops) <= 4:
            errors.append("脱式计算应有 3—4 步")
        if any(isinstance(t, int) and t < 2 for t in tokens):
            errors.append("算式里不要出现 0 和 1")
        st = order4_steps(tokens)
        if st is None:
            return errors + ["有一步不是整数或结果小于 0"]
        if any(x[3] > 1000 or x[3] < 1 for x in st):
            errors.append("每一步的得数应在 1—1000")
        if q.get("answer") != st[-1][3]:
            errors.append(f"得数应为 {st[-1][3]}")
        if q.get("answerText") != order4_chain(tokens):
            errors.append(f"answerText 应为 {order4_chain(tokens)}")
        if order4_text(tokens) not in q.get("prompt", "") or q["expr"] != order4_text(tokens):
            errors.append("题干里没有这道算式")
        if not q.get("explanation", "").endswith(f"＝{st[-1][3]}。"):
            errors.append("讲解里的得数不对")
    elif kind == "first":
        tokens = order4_tokens(calc["expr"])
        ok = order4_valid(tokens)
        if len(ok) != 1:
            errors.append("先算哪一步应只有一个答案")
        k = ok[0]
        want = order4_text(tokens[k - 1 : k + 2])
        if q["answer"] != want:
            errors.append(f"答案应为 {want}")
        if calc["expr"] not in q["prompt"]:
            errors.append("题干里没有这道算式")
        flat = [t for t in tokens if t not in ("(", ")")]
        pairs = {order4_text(flat[j - 1 : j + 2]) for j, t in enumerate(flat) if t in ORDER4_SHOW}
        if not set(map(str, q["options"])) <= pairs:
            errors.append("选项应是算式里相邻的两个数和它们中间的运算")
    elif kind == "fact":
        stmt = next((s for s in ORDER4_FACTS if s in q["prompt"]), None)
        if stmt is None:
            errors.append("题干里的说法不在知识点表里")
        elif q["answer"] != ORDER4_FACTS[stmt]:
            errors.append(f"答案应为 {ORDER4_FACTS[stmt]}")
    elif kind == "paren":
        target, flat = calc["target"], calc["flat"]
        if order4_value(flat) == target:
            errors.append("不加括号就等于目标数，题目没意义")
        if f"{flat}" not in q["prompt"] or f"{target}" not in q["prompt"]:
            errors.append("题干里没有算式或结果")
        hits = []
        for o in q["options"]:
            if [t for t in order4_tokens(o) if t not in ("(", ")")] != order4_tokens(flat):
                errors.append(f"选项 {o} 改了数或运算符")
            if order4_value(o) == target:
                hits.append(o)
        if hits != [q["answer"]]:
            errors.append(f"结果等于 {target} 的选项应只有答案，实际 {hits}")
    elif kind == "combine":
        a, op1, b, r1, op2, c, final = (calc[x] for x in ("a", "op1", "b", "r1", "op2", "c", "final"))
        if order4_do(a, op1, b) != r1:
            errors.append("第一步算错了")
        second = order4_do(r1, op2, c) if calc.get("order") == "rc" else order4_do(c, op2, r1)
        if second != final:
            errors.append("第二步算错了")
        s1 = f"{a}{ORDER4_SHOW[op1]}{b}＝{r1}"
        if s1 not in q["prompt"]:
            errors.append("题干里没有第一步")
        hits = []
        for o in q["options"]:
            st = order4_steps(order4_tokens(o))
            if st and st[-1][3] == final and (st[0][0], st[0][1], st[0][2]) == (a, op1, b):
                hits.append(o)
        if hits != [q["answer"]]:
            errors.append(f"和分步算式一致的综合算式应只有答案，实际 {hits}")
    elif kind == "rel":
        form, x, y = calc["form"], calc["x"], calc["y"]
        rem = calc.get("r", 0)
        # x ? y = z with the □ in place of one of them
        z = {"+": x + y, "-": x - y, "*": x * y, "/": None}[calc["op"]]
        if calc["op"] == "/":
            if not 0 <= rem < y:
                errors.append("余数要比除数小")
            z = x // y
            if x % y != rem:
                errors.append("被除数、除数、余数对不上")
        if z is None or z < 0:
            errors.append("算式不成立")
        want = {"x": x, "y": y, "z": z}[form]
        if q["fields"][0]["answer"] != str(want):
            errors.append(f"□ 应为 {want}")
        shown = [str(v) for k, v in (("x", x), ("y", y), ("z", z)) if k != form]
        if not all(s in q["prompt"] for s in shown) or "□" not in q["prompt"]:
            errors.append("题干里的数不对")
    elif kind == "relfact":
        fact = next((v for k, v in ORDER4_REL.items() if q["prompt"].endswith(k)), None)
        if fact is None:
            errors.append("题干不在关系表里")
        elif q["answer"] != fact:
            errors.append(f"答案应为 {fact}")
    elif kind == "zero":
        e = calc["expr"]
        tokens = order4_tokens(e)
        a, op, b = tokens
        if op == "/" and b == 0:
            errors.append("0 不能做除数，不能出填空")
        else:
            r = order4_do(a, op, b)
            if q["fields"][0]["answer"] != str(r):
                errors.append(f"答案应为 {r}")
        if 0 not in (a, b) and not (op == "-" and a == b):
            errors.append("这道题和 0 无关")
        if e not in q["prompt"]:
            errors.append("题干里没有算式")
    elif kind in ("zeropick", "zerobad"):
        hits = []
        for o in q["options"]:
            a, op, b = order4_tokens(o)
            r = None if (op == "/" and b == 0) else order4_do(a, op, b)
            if (kind == "zeropick" and r == 0) or (kind == "zerobad" and op == "/" and b == 0):
                hits.append(o)
        if hits != [q["answer"]]:
            errors.append(f"符合要求的选项应只有答案，实际 {hits}")
    elif kind == "divzero":
        if q["answer"] != "没有意义（0 不能做除数）":
            errors.append("a÷0 没有意义")
    elif kind == "story":
        tokens = order4_tokens(calc["expr"])
        st = order4_steps(tokens)
        if st is None:
            return errors + ["算式有一步不是整数"]
        final = st[-1][3]
        nums = [t for t in tokens if isinstance(t, int)]
        if not all(f"{n}" in q["prompt"] for n in nums):
            errors.append("题干里缺少算式里的数")
        if len(st) < 2:
            errors.append("应是两步以上的问题")
        if q.get("mode") == "fill":
            if q["fields"][0]["answer"] != str(final):
                errors.append(f"答案应为 {final}")
        else:
            if q["answer"] != order4_text(tokens):
                errors.append("答案应是这道题的综合算式")
            hits = [o for o in q["options"] if order4_value(o) == final]
            if hits != [q["answer"]]:
                errors.append(f"结果对的选项应只有答案，实际 {hits}")
        if not q.get("explanation", "").startswith(order4_text(tokens)):
            errors.append("讲解应从综合算式开始")
    else:
        errors.append(f"未知题目类型 {kind}")
    return errors


DECADD_SIGN = {"+": "＋", "-": "－"}


def decadd_fmt(d):
    """Decimal → shortest string ('16.40' → '16.4', '7.00' → '7')."""
    s = format(Decimal(d), "f")
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s


def decadd_dp(s):
    return len(s.split(".")[1]) if "." in s else 0


def decadd_num_ok(s):
    """a decimal string with at most two places and no trailing 0 in the decimal part."""
    return bool(re.fullmatch(r"\d+(\.\d{0,1}[1-9])?", s)) and not re.fullmatch(r"0\d+.*", s)


def decadd_eval(expr):
    """value of an expression made of decimals, ＋ － and （ ）, worked out with Decimal."""
    toks = re.findall(r"\d+(?:\.\d+)?|[＋－（）]", expr)
    if "".join(toks) != expr:
        raise ValueError(f"看不懂的算式 {expr}")
    pos = [0]

    def atom():
        t = toks[pos[0]]
        pos[0] += 1
        if t == "（":
            v = sum_()
            if toks[pos[0]] != "）":
                raise ValueError(expr)
            pos[0] += 1
            return v
        return Decimal(t)

    def sum_():
        v = atom()
        while pos[0] < len(toks) and toks[pos[0]] in "＋－":
            op = toks[pos[0]]
            pos[0] += 1
            w = atom()
            v = v + w if op == "＋" else v - w
        return v

    v = sum_()
    if pos[0] != len(toks):
        raise ValueError(expr)
    return v


def decadd_padded(s, n):
    if n == 0:
        return s
    i, _, f = s.partition(".")
    return f"{i}.{f.ljust(n, '0')}"


def decadd_is_int(d):
    return Decimal(d) == int(Decimal(d))


def decadd_frac(s):
    return Decimal(s) - int(Decimal(s))


def check_decadd(q):
    """小数加减法: every answer is recomputed with Decimal from the numbers / expression stored in the question."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    S = DECADD_SIGN
    if q.get("mode") == "deccol":
        a, op, b = q["a"], q["op"], q["b"]
        if not (decadd_num_ok(a) and decadd_num_ok(b)):
            errors.append(f"{a}、{b} 应是最多两位、末尾不是 0 的小数或整数")
            return errors
        if decadd_dp(a) == decadd_dp(b):
            errors.append("对齐题的两个数小数位数应不同")
        r = Decimal(a) + Decimal(b) if op == "+" else Decimal(a) - Decimal(b)
        m = max(decadd_dp(a), decadd_dp(b))
        if not Decimal("0.1") <= r < 1000:
            errors.append("得数应在 0.1—999.99")
        want = format(r.quantize(Decimal(1).scaleb(-m)), "f")
        if q["answer"] != want:
            errors.append(f"得数应为 {want}")
        text = f"{a}{S[op]}{b}＝{decadd_fmt(r)}"
        if op == "-" and decadd_dp(a) < decadd_dp(b):
            text += f"（先把 {a} 写成 {decadd_padded(a, m)}）"
        if q.get("answerText") != text:
            errors.append(f"answerText 应为 {text}")
        if f"{a}{S[op]}{b}" not in q["prompt"]:
            errors.append("题干里没有这道算式")
        if f"得 {decadd_fmt(r)}" not in q["explanation"]:
            errors.append("讲解里的得数不对")
        return errors
    expr = calc.get("expr")
    try:
        val = decadd_eval(expr) if expr else None
    except (ValueError, IndexError):
        return [f"算式看不懂：{expr}"]
    if kind in ("simple", "order", "verify") or kind in ("total", "more", "left", "diff", "change", "two"):
        ans = q["fields"][0]["answer"]
        if ans != decadd_fmt(val):
            errors.append(f"答案应为 {decadd_fmt(val)}")
        if not q.get("decimal"):
            errors.append("小数填空要有小数点键（decimal）")
        if val <= 0:
            errors.append("得数应大于 0")
    if kind == "simple":
        if expr not in q["prompt"]:
            errors.append("题干里没有这道算式")
        nums = re.findall(r"\d+(?:\.\d+)?", expr)
        form = calc.get("form")
        ok = {
            "add4": lambda n: decadd_is_int(Decimal(n[0]) + Decimal(n[2])) and decadd_is_int(Decimal(n[1]) + Decimal(n[3])),
            "subsub": lambda n: decadd_is_int(Decimal(n[1]) + Decimal(n[2])),
            "minus_sum": lambda n: decadd_frac(n[2]) == decadd_frac(n[0]),
            "minus_diff": lambda n: decadd_is_int(Decimal(n[0]) + Decimal(n[2])),
            "swap": lambda n: decadd_is_int(Decimal(n[0]) + Decimal(n[2])),
            "plus_back": lambda n: decadd_is_int(Decimal(n[1]) - Decimal(n[2])),
        }.get(form)
        if ok is None or not ok(nums):
            errors.append(f"这道题用不上“{form}”的简便方法")
        if q.get("answerText") != f"{expr}＝{decadd_fmt(val)}":
            errors.append("answerText 和答案不一致")
    elif kind == "order":
        if expr not in q["prompt"]:
            errors.append("题干里没有这道算式")
    elif kind == "equal":
        if expr not in q["prompt"]:
            errors.append("题干里没有这道算式")
        hits = [o for o in q["options"] if decadd_eval(o) == val]
        if hits != [q["answer"]]:
            errors.append(f"和原式相等的选项应只有答案，实际 {hits}")
        if q["answer"] == expr:
            errors.append("答案不能就是原式")
    elif kind == "first":
        m = re.search(r"（(.+?)）", expr)
        want = m[1] if m else re.match(r"\d+(?:\.\d+)?[＋－]\d+(?:\.\d+)?", expr)[0]
        if q["answer"] != want:
            errors.append(f"应先算 {want}")
        if expr not in q["prompt"]:
            errors.append("题干里没有这道算式")
    elif kind == "how":
        a, op, b = calc["a"], calc["op"], calc["b"]
        c = decadd_fmt(Decimal(a) + Decimal(b) if op == "+" else Decimal(a) - Decimal(b))
        if f"{a}{S[op]}{b}＝{c}" not in q["prompt"]:
            errors.append("题干里的算式不对")
        good = ({f"{c}－{a}", f"{c}－{b}", f"{b}＋{a}"} if op == "+" else {f"{c}＋{b}", f"{a}－{c}"})
        ok = [o for o in q["options"] if o in good]
        if ok != [q["answer"]]:
            errors.append(f"能用来验算的选项应只有答案，实际 {ok}")
    elif kind == "verify":
        if expr not in q["prompt"]:
            errors.append("题干里没有验算的算式")
        m = re.search(r"验算 ([\d.]+)([＋－])([\d.]+)＝([\d.]+)", q["prompt"])
        if not m:
            errors.append("题干里没有原算式")
        else:
            a, b, c = Decimal(m[1]), Decimal(m[3]), Decimal(m[4])
            plus = m[2] == "＋"
            if (a + b if plus else a - b) != c:
                errors.append("原算式本身算错了")
            if val != (b if plus else a):
                errors.append("验算结果应是另一个加数 / 被减数")
    elif kind == "judge":
        a, op, b, s = calc["a"], calc["op"], calc["b"], calc["shown"]
        r = Decimal(a) + Decimal(b) if op == "+" else Decimal(a) - Decimal(b)
        want = "算对了" if r == Decimal(s) else "算错了"
        if q["answer"] != want:
            errors.append(f"答案应为 {want}")
        if f"{a}{S[op]}{b}＝{s}" not in q["prompt"]:
            errors.append("题干里的算式不对")
    elif kind in ("total", "more", "left", "diff", "change", "two"):
        ops = re.findall(r"[＋－]", expr)
        want_ops = {"total": ["＋"], "more": ["＋"], "two": ["－", "－"]}.get(kind, ["－"])
        if ops != want_ops:
            errors.append("加减法用错了")
        for n in re.findall(r"\d+(?:\.\d+)?", expr):
            if not re.search(rf"(?<![\d.]){re.escape(n)}(?![\d.])", q["prompt"]):
                errors.append(f"题干里没有 {n}")
        unit = q["fields"][0].get("unit", "")
        if q.get("answerText") != f"{expr}＝{decadd_fmt(val)}（{unit}）":
            errors.append("answerText 和答案不一致")
    elif kind not in ("simple", "order", "verify"):
        errors.append(f"未知的题型 {kind}")
    return errors


# ---- viewmove / 观察与运动 (四年级下册 第二单元 观察物体（二） + 第七单元 图形的运动（二）) ----
# symdots: the answer is the mirror of every off-axis vertex of q.half across q.axis. slidecount: ② must be ① moved by
# q.moves. Views are recomputed from the height grids (same rules as types/viewmove.js); 最少/最多 by trying every
# build with heights 0–2. slidearea: the outline is rebuilt from calc (a W×H rectangle with a bump moved from one side
# to the other) and its area is counted. Fact questions are looked up in the tables.
VIEWMOVE_NAMES = {"front": "前面", "left": "左面", "top": "上面"}
VIEWMOVE_AXES = {"长方形": "2 条", "正方形": "4 条", "等腰梯形": "1 条", "等腰三角形": "1 条", "等边三角形": "3 条",
                 "线段": "1 条", "菱形": "2 条", "圆": "无数条", "半圆": "1 条", "圆环": "无数条", "半圆环": "1 条"}
VIEWMOVE_FACTS = {
    "下面哪个图形不是轴对称图形？": "平行四边形",
    "下面哪个图形不一定是轴对称图形？": "梯形",
    "画对称轴时，要用哪种线？": "虚线",
    "画对称轴时，虚线要画到哪里？": "画到图形外面",
    "正方形的对角线所在的直线是它的对称轴吗？": "是",
    "在轴对称图形中，对应点到对称轴的距离有什么关系？": "相等",
    "长方形的对角线所在的直线是它的对称轴吗？": "不是",
    "图形平移后，什么发生了变化？": "位置",
    "一个三角形向右平移 5 格后，它的大小怎样？": "不变",
    "在方格纸上画平移后的图形，第一步先做什么？": "找出图形的关键点（顶点）",
    "判断图形平移了几格，要数什么？": "一个对应点移动了几格",
    "下面哪个问题可以利用平移来解决？": "求不规则图形的面积",
    "一个图形向下平移 3 格，它的方向会改变吗？": "不会",
}
# options that would also be right, so must never be offered next to the answer
VIEWMOVE_NOT_SYMMETRIC = {"平行四边形", "梯形", "直角梯形", "直角三角形"}
VIEWMOVE_VEC = {"上": (0, -1), "下": (0, 1), "左": (-1, 0), "右": (1, 0)}


def viewmove_view(h, kind):
    D, W = len(h), len(h[0])
    cells = []
    if kind == "front":
        cells = [(x, z) for x in range(W) for z in range(max(row[x] for row in h))]
    elif kind == "left":
        cells = [(D - 1 - d, z) for d in range(D) for z in range(max(h[d]))]
    else:
        cells = [(x, d) for d in range(D) for x in range(W) if h[d][x]]
    if not cells:
        return []
    c0, r0 = min(c[0] for c in cells), min(c[1] for c in cells)
    return [list(c) for c in sorted({(c - c0, r - r0) for c, r in cells})]


def viewmove_shape_ok(h):
    D, W = len(h), len(h[0])
    n = sum(map(sum, h))
    if not 3 <= n <= 6 or any(v not in (0, 1, 2) for row in h for v in row):
        return False
    if any(all(h[d][x] == 0 for d in range(D)) for x in range(W)) or any(sum(row) == 0 for row in h):
        return False
    return not (D == 2 and any(h[1][x] and h[0][x] > h[1][x] for x in range(W)))


def viewmove_builds(top, front):
    import itertools
    D = max(c[1] for c in top) + 1
    W = max(c[0] for c in top) + 1
    out = []
    for flat in itertools.product(range(3), repeat=D * W):
        h = [list(flat[d * W:(d + 1) * W]) for d in range(D)]
        if viewmove_view(h, "top") == top and viewmove_view(h, "front") == front:
            out.append(sum(flat))
    return out


def viewmove_outline(W, H, a, pts, flip):
    right = [[W + x, a + y] for x, y in pts]
    left = [[x, a + y] for x, y in reversed(pts)]
    out = []
    for p in [[0, 0], [W, 0]] + right + [[W, H], [0, H]] + left:
        if not out or out[-1] != p:
            out.append(p)
    if out[-1] == out[0]:
        out.pop()
    return [[y, x] for x, y in out] if flip else out


def viewmove_area(pts):
    s = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    return abs(s) / 2


def check_viewmove(q):
    errors = []
    mode, calc, cat = q.get("mode"), q.get("calc", {}), q.get("category")
    if mode == "symdots":
        ax, half, g = q["axis"], q["half"], q["grid"]
        at, v = ax["at"], ax["dir"] == "v"
        side = lambda p: (p[0] - at) if v else (p[1] - at)
        mir = lambda p: [2 * at - p[0], p[1]] if v else [p[0], 2 * at - p[1]]
        if side(half[0]) != 0 or side(half[-1]) != 0:
            errors.append("这一半的两端要在对称轴上")
        inner = half[1:-1]
        if not inner or any(side(p) >= 0 for p in inner):
            errors.append("已画的一半要全部在对称轴的左边（或上边）")
        allp = half + [mir(p) for p in half]
        if any(not (0 <= p[0] < g["cols"] and 0 <= p[1] < g["rows"]) for p in allp):
            errors.append("图形超出点子图")
        want = sorted(f"{p[0]},{p[1]}" for p in map(mir, inner))
        if q.get("answer") != want:
            errors.append(f"对应点应为 {want}")
        dists = "、".join(str(abs(side(p))) for p in inner)
        text = (f"在对称轴右边点 {len(inner)} 个点：从上往下，离对称轴分别是 {dists} 格" if v
                else f"在对称轴下边点 {len(inner)} 个点：从左往右，离对称轴分别是 {dists} 格")
        if q.get("answerText") != text:
            errors.append(f"answerText 应为“{text}”")
    elif mode == "slidecount":
        f, moves = q["fig"], q["moves"]
        dx = sum(VIEWMOVE_VEC[m["dir"]][0] * m["n"] for m in moves)
        dy = sum(VIEWMOVE_VEC[m["dir"]][1] * m["n"] for m in moves)
        if [[x + dx, y + dy] for x, y in f["from"]] != f["to"]:
            errors.append("图形②不是图形①按题里的方向和格数平移得到的")
        allp = f["from"] + f["to"]
        if min(min(p) for p in allp) < 0 or max(p[0] for p in allp) > f["cols"] or max(p[1] for p in allp) > f["rows"]:
            errors.append("图形超出方格纸")
        xs, ys = [p[0] for p in f["from"]], [p[1] for p in f["from"]]
        if abs(dx) <= max(xs) - min(xs) and abs(dy) <= max(ys) - min(ys):
            errors.append("两个图形重叠了")
        if len(moves) == 2 and (moves[0]["dir"] not in "左右" or moves[1]["dir"] not in "上下"):
            errors.append("两次平移要先左右、再上下")
        text = (f"先向{moves[0]['dir']}平移 {moves[0]['n']} 格，再向{moves[1]['dir']}平移 {moves[1]['n']} 格" if len(moves) == 2
                else f"向{moves[0]['dir']}平移 {moves[0]['n']} 格")
        if q.get("answerText") != text:
            errors.append(f"answerText 应为“{text}”")
    elif mode == "vmpick":
        h, pics = q["shape"], q["pics"]
        if not viewmove_shape_ok(h):
            errors.append("物体要 3—6 个小正方体，而且每个都看得见")
        want = viewmove_view(h, calc.get("view"))
        hits = [i for i, p in enumerate(pics) if p == want]
        if len(pics) != 4 or len(hits) != 1 or len({str(p) for p in pics}) != 4:
            errors.append("四个图形要不同，而且恰好一个是要找的视图")
        elif q.get("answer") != "ABCD"[hits[0]] or q.get("answerText") != f"图{'ABCD'[hits[0]]}":
            errors.append(f"答案应为图{'ABCD'[hits[0]]}")
        if VIEWMOVE_NAMES.get(calc.get("view"), "?") not in q.get("prompt", ""):
            errors.append("题干和要找的方向不一致")
    elif mode == "fill":
        kind = calc.get("kind")
        if kind == "minmax":
            g = q["given"]
            counts = viewmove_builds(g["top"], g["front"])
            if not counts:
                errors.append("没有符合这两个视图的搭法")
            else:
                n = min(counts) if calc["ask"] == "min" else max(counts)
                if q["fields"][0]["answer"] != str(n):
                    errors.append(f"答案应为 {n}")
                if (calc["ask"] == "min") != ("最少" in q["prompt"]):
                    errors.append("题干和问的最少/最多不一致")
        elif kind == "area":
            out = viewmove_outline(calc["W"], calc["H"], calc["a"], calc["bump"], calc["flip"])
            n_ = len(out)
            for i in range(n_):
                (x0, y0), (x1, y1), (x2, y2) = out[i - 1], out[i], out[(i + 1) % n_]
                if (x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1) == 0 and (x1 - x0) * (x2 - x1) + (y1 - y0) * (y2 - y1) <= 0:
                    errors.append("图形的边线折回来重叠了")
                    break
            if calc["a"] < 1 or calc["a"] + calc["bump"][-1][1] > calc["H"] - 1:
                errors.append("凸出的部分要离开长方形的角")
            if [[x + 1, y + 1] for x, y in out] != q["fig"]["pts"]:
                errors.append("图形和平移拼长方形的数据对不上")
            n = calc["W"] * calc["H"]
            if viewmove_area(out) != n or q["fields"][0]["answer"] != str(n):
                errors.append(f"面积应为 {n}")
            if max(p[0] for p in q["fig"]["pts"]) >= q["fig"]["cols"] or max(p[1] for p in q["fig"]["pts"]) >= q["fig"]["rows"]:
                errors.append("图形超出方格纸")
        else:
            errors.append(f"未知填空题 {kind}")
    else:
        kind = calc.get("kind")
        if kind in ("same", "which", "two"):
            for h in q["shapes"]:
                if not viewmove_shape_ok(h):
                    errors.append("物体要 3—6 个小正方体，而且每个都看得见")
        if kind == "same":
            h = q["shapes"][0]
            pairs = {"前面和上面": ("front", "top"), "前面和左面": ("front", "left"), "上面和左面": ("top", "left")}
            eq = [k for k, (a, b) in pairs.items() if viewmove_view(h, a) == viewmove_view(h, b)]
            if len(eq) != 1 or q.get("answer") != eq[0]:
                errors.append(f"看到一样图形的方向应为 {eq}")
        elif kind == "which":
            h, pic = q["shapes"][0], q["pics"][0]
            hits = [k for k in VIEWMOVE_NAMES if viewmove_view(h, k) == pic]
            if len(hits) != 1 or q.get("answer") != f"从{VIEWMOVE_NAMES[hits[0]]}看":
                errors.append(f"“？”应是从 {hits} 看到的，且只能有一个方向")
        elif kind == "two":
            a, b = q["shapes"]
            k = calc.get("view")
            ans = "一样" if viewmove_view(a, k) == viewmove_view(b, k) else "不一样"
            if q.get("answer") != ans or a == b:
                errors.append(f"答案应为“{ans}”（两个物体也要不同）")
            if VIEWMOVE_NAMES[k] not in q["prompt"]:
                errors.append("题干和方向不一致")
        elif kind == "count":
            want = VIEWMOVE_AXES.get(calc.get("shape"))
            if not want or q.get("answer") != want or calc["shape"] not in q["prompt"]:
                errors.append(f"对称轴条数应为 {want}")
        elif kind == "fact":
            want = VIEWMOVE_FACTS.get(q.get("prompt"))
            if not want or q.get("answer") != want:
                errors.append(f"知识点题答案应为 {want}")
            if "不是轴对称" in q.get("prompt", "") or "不一定" in q.get("prompt", ""):
                if len([o for o in q["options"] if o in VIEWMOVE_NOT_SYMMETRIC]) != 1:
                    errors.append("选项里只能有一个不是轴对称的图形")
        elif kind not in ("same", "which", "two"):
            errors.append(f"未知题型 {kind}")
    unit = q.get("source", {}).get("unit")
    if unit != ("第二单元 观察物体（二）" if cat == "views" else "第七单元 图形的运动（二）"):
        errors.append("单元标注不对")
    return errors


# ---- triangle / 三角形探秘 (四年级下册 第五单元 三角形) ----
# trisides: pick3 — q.answer must be a set of 3 sticks that can make a triangle; there must be at least one set that
# can't (one of them a+b=c); answerText lists every working set. third — q.answer = the indexes of the whole numbers
# strictly between |a−b| and a+b. trisort: the class of each triangle is recomputed from its corners (by angle) or its
# side lengths (by side), and the drawing must match the side lengths. Height figures: the answer segment must start at
# the vertex opposite the base and meet the base line at a right angle; no other segment may. Fills and choices are
# recomputed from q.calc.
TRIANGLE_CIRC = "①②③④⑤⑥⑦⑧"
TRIANGLE_ANG = {"a": "锐角三角形", "r": "直角三角形", "o": "钝角三角形"}
TRIANGLE_SIDE = {"e": "等边三角形", "i": "等腰三角形", "s": "不等边三角形"}
TRIANGLE_FACTS = {
    "h-n": ("3 条", ["1 条", "2 条", "无数条"], "height"),
    "h-def": ("顶点到对边垂足之间的线段", ["顶点到对边中点的线段", "最长的一条边", "顶点到对边任意一点的线段"], "height"),
    "h-right": ("底和高", ["对角线", "平行线", "对称轴"], "height"),
    "h-obt": ("在三角形外面", ["也在三角形里面", "和边重合", "没有这两条高"], "height"),
    "f-def": ("三角形", ["四边形", "角", "线段"], "facts"),
    "f-stable": ("稳定性", ["容易变形", "三个角相等", "三条边相等"], "facts"),
    "f-gate": ("平行四边形", ["三角形", "圆", "正方形"], "facts"),
    "f-ladder": ("三角形", ["平行四边形", "长方形", "梯形"], "facts"),
    "f-obtuse": ("1 个", ["2 个", "3 个", "0 个"], "facts"),
    "f-acute": ("2 个", ["1 个", "3 个", "0 个"], "facts"),
    "f-equi": ("对", ["不对"], "facts"),
    "f-right2": ("不对", ["对"], "facts"),
    "f-big": ("不变，还是 180°", ["变大", "变小", "变成 360°"], "facts"),
    "f-isoangle": ("相等", ["加起来是 90°", "一个大一个小", "都是 60°"], "facts"),
}


def triangle_ok(a, b, c):
    a, b, c = sorted((a, b, c))
    return a + b > c


def triangle_angle(pts, i):
    import math
    p, a, b = pts[i], pts[(i + 1) % 3], pts[(i + 2) % 3]
    v1, v2 = (a[0] - p[0], a[1] - p[1]), (b[0] - p[0], b[1] - p[1])
    c = (v1[0] * v2[0] + v1[1] * v2[1]) / math.hypot(*v1) / math.hypot(*v2)
    return math.degrees(math.acos(max(-1, min(1, c))))


def triangle_angle_class(pts):
    """'a' / 'r' / 'o', or None when it would be hard to judge by eye (an acute angle near 90°, an obtuse one too close)."""
    angs = [triangle_angle(pts, i) for i in range(3)]
    big = max(angs)
    if abs(big - 90) < 0.6:
        return "r"
    if big > 100:
        return "o"
    if big < 80:
        return "a"
    return None


def triangle_side_class(L):
    a, b, c = L
    if a == b == c:
        return "e"
    if a == b or b == c or a == c:
        return "i"
    return "s"


def triangle_foot(p, a, b):
    (x, y), (x1, y1), (x2, y2) = p, a, b
    dx, dy = x2 - x1, y2 - y1
    t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)
    return (x1 + t * dx, y1 + t * dy), t


def triangle_is_height(seg, tri, base):
    """does seg run from the vertex opposite the base to the base line, at a right angle?"""
    import math
    A, B = tri[base[0]], tri[base[1]]
    V = [tri[i] for i in range(3) if i not in base][0]
    a, b = seg["a"], seg["b"]
    if math.hypot(a[0] - V[0], a[1] - V[1]) > 0.6:
        return False
    f, _ = triangle_foot(V, A, B)
    return math.hypot(b[0] - f[0], b[1] - f[1]) < 0.6


def check_triangle(q):
    import math
    errors = []
    cat, mode, calc = q.get("category"), q.get("mode"), q.get("calc", {})
    if mode == "trisides":
        st = q.get("sticks", [])
        if q.get("kind") == "pick3":
            from itertools import combinations
            trip = list(combinations(range(len(st)), 3))
            good = [t for t in trip if triangle_ok(*(st[i] for i in t))]
            bad = [t for t in trip if not triangle_ok(*(st[i] for i in t))]
            if not 4 <= len(st) <= 5 or len(set(st)) != len(st):
                errors.append("要有 4—5 根长度不同的小棒")
            if not good or not bad:
                errors.append("要既有能围成的选法，也有围不成的选法")
            if not any(sum(sorted(st[i] for i in t)[:2]) == max(st[i] for i in t) for t in bad):
                errors.append("要有一组“两短边之和正好等于第三边”的陷阱")
            ans = q.get("answer", [])
            if len(ans) != 3 or tuple(sorted(ans)) not in good:
                errors.append("示例答案不能围成三角形")
            sets = ["、".join(str(st[i]) for i in sorted(t, key=lambda i: st[i])) + " 厘米" for t in good]
            if q.get("answerText") != "能围成三角形的选法：" + "；".join(sets):
                errors.append("answerText 要列出所有能围成的选法")
        elif q.get("kind") == "third":
            a, b = q["given"]
            want = [i for i, x in enumerate(st) if abs(a - b) < x < a + b]
            if q.get("answer") != want or not want:
                errors.append(f"第三边的答案应为 {want}")
            if st != list(range(st[0], st[-1] + 1)) or not (st[0] <= abs(a - b) and st[-1] >= a + b):
                errors.append("候选长度要连续，并包含两端围不成的数")
            if not q.get("answerText", "").endswith("、".join(str(st[i]) for i in want) + " 厘米"):
                errors.append("answerText 和答案不一致")
        else:
            errors.append("未知的围三角形题")
    elif mode == "trisort":
        tris, by = q.get("tris", []), q.get("by")
        if not 5 <= len(tris) <= 6:
            errors.append("分一分要 5—6 个三角形")
        want = []
        for t in tris:
            if by == "angle":
                want.append(triangle_angle_class(t["pts"]))
            else:
                L = t.get("sides", [])
                if len(L) != 3 or not triangle_ok(*L):
                    errors.append("边长不能围成三角形")
                    want.append(None)
                    continue
                d = [math.dist(t["pts"][k], t["pts"][(k + 1) % 3]) for k in range(3)]
                if any(abs(d[k] / d[0] - L[k] / L[0]) > 0.02 for k in range(3)):
                    errors.append("三角形的画法和标的边长不成比例")
                want.append(triangle_side_class(L))
        if None in want:
            errors.append("有三角形的角不好看出类别（锐角要小于 80°、钝角要大于 100°）")
        elif q.get("answer") != want:
            errors.append(f"分类答案应为 {want}")
        names = TRIANGLE_ANG if by == "angle" else TRIANGLE_SIDE
        if None not in want and set(want) != set(names):
            errors.append("三类都要有")
        text = "；".join(f"{names[k]}：" + "、".join(TRIANGLE_CIRC[i] for i, w in enumerate(want) if w == k) for k in names if k in want)
        if q.get("answerText") != text:
            errors.append(f"answerText 应为“{text}”")
    elif mode == "fill":
        k = calc.get("kind")
        want = {"third": lambda: 180 - calc["a"] - calc["b"], "base": lambda: (180 - calc["top"]) / 2,
                "top": lambda: 180 - 2 * calc["base"], "right": lambda: 90 - calc["x"], "equi": lambda: 60,
                "cut": lambda: 180}.get(k)
        if not want:
            errors.append("未知的填空题")
        else:
            w = want()
            if w <= 0 or w != int(w) or q["fields"][0]["answer"] != str(int(w)):
                errors.append(f"答案应为 {w}")
            if k == "third" and not (0 < calc["a"] < 180 and 0 < calc["b"] < 180):
                errors.append("角的度数不合理")
    else:
        kind = calc.get("kind")
        if kind == "height":
            f = q["fig"]
            hits = [s["l"] for s in f["segs"] if triangle_is_height(s, f["tri"], f["base"])]
            if hits != [q.get("answer")] or q["options"] != ["A", "B", "C", "D"]:
                errors.append(f"底上的高应恰好是一条，现在是 {hits}")
            A, B = f["tri"][f["base"][0]], f["tri"][f["base"][1]]
            V = [f["tri"][i] for i in range(3) if i not in f["base"]][0]
            _, t = triangle_foot(V, A, B)
            if bool(f.get("ext")) != (not 0 <= t <= 1):
                errors.append("高在三角形外面时要画出底的延长线（反之不画）")
        elif kind == "fact":
            fid = calc.get("fact")
            if fid not in TRIANGLE_FACTS:
                errors.append("未知的知识点题")
            else:
                ans, ds, c = TRIANGLE_FACTS[fid]
                if q.get("answer") != ans or set(q["options"]) - {ans} - set(ds):
                    errors.append("知识点题答案或选项不对")
                if cat != c:
                    errors.append("知识点题分类不对")
        elif kind == "range":
            a, b = calc["a"], calc["b"]
            good = [o for o in q["options"] if abs(a - b) < int(o.split()[0]) < a + b]
            if good != [q.get("answer")]:
                errors.append("第三边选择题的答案不唯一或不对")
        elif kind == "group":
            good = [o for o in q["options"] if triangle_ok(*map(int, o.split("、")))]
            if good != [q.get("answer")]:
                errors.append("能围成三角形的组应恰好一个")
        else:
            errors.append(f"未知题型 {kind}")
    return errors


def factors_is_prime(n):
    return n >= 2 and all(n % d for d in range(2, int(n ** 0.5) + 1))


def factors_divisors(n):
    return [d for d in range(1, n + 1) if n % d == 0]


def factors_split(n):
    """smallest factorisation a×b of a composite n, as text"""
    d = next(d for d in range(2, n) if n % d == 0)
    return f"{d}×{n // d}"


FACTORS_RULE_WORD = {2: "2 的倍数", 3: "3 的倍数", 5: "5 的倍数"}

# fixed facts: prompt -> (answer, explanation, distractors for choice questions)
FACTORS_FACTS = {
    "最小的质数是几？": ("2", "只有 1 和它本身两个因数的数是质数，最小的是 2。", []),
    "最小的合数是几？": ("4", "4 的因数有 1、2、4，是最小的合数（2、3 是质数，1 既不是质数也不是合数）。", []),
    "100 以内的质数一共有几个？": ("25", "100 以内的质数有 25 个：2、3、5、7、11、13、17、19、23、29、31、37、41、43、47、53、59、61、67、71、73、79、83、89、97。", []),
    "既是质数又是偶数的数是几？": ("2", "2 只有 1 和 2 两个因数，是质数；它又是 2 的倍数，是偶数。唯一的偶质数是 2。", []),
    "0 是奇数还是偶数？": ("偶数", "0 是 2 的倍数（0÷2＝0），所以 0 是偶数，最小的偶数是 0。", []),
    "最小的奇数是几？": ("1", "不是 2 的倍数的数是奇数，最小的奇数是 1。", []),
    "一个数的因数的个数是怎样的？": ("有限的", "一个数的因数最小是 1，最大是它本身，个数是有限的。", ["无限的", "只有两个", "没有因数"]),
    "一个数的倍数的个数是怎样的？": ("无限的", "一个数的最小倍数是它本身，没有最大的倍数，个数是无限的。", ["有限的", "只有一个", "和因数一样多"]),
    "一个数的最小因数是几？": ("1", "任何一个数都能被 1 整除，最小因数是 1。", []),
}


def factors_ok(n, ds):
    return all(n % d == 0 for d in ds)


def factors_sieve_set(calc, board):
    lo, hi = board
    k = calc.get("kind")
    cells = range(lo, hi + 1)
    if k == "mult":
        return [n for n in cells if factors_ok(n, calc["ds"])]
    if k == "odd":
        return [n for n in cells if n % 2]
    if k == "prime":
        return [n for n in cells if factors_is_prime(n)]
    if k == "composite":
        return [n for n in cells if n > 1 and not factors_is_prime(n)]
    if k == "factor":
        return [n for n in cells if calc["n"] % n == 0]
    raise ValueError(k)


def factors_sieve_prompt(calc, board):
    k = calc["kind"]
    where = f"在 {board[0]}～{board[1]} 里"
    if k == "mult":
        ds = calc["ds"]
        what = FACTORS_RULE_WORD[ds[0]] if len(ds) == 1 else "同时是 " + "、".join(map(str, ds)) + " 的倍数的数"
        return f"{where}，点出所有{' ' if len(ds) == 1 else ''}{what}。"
    if k == "odd":
        return f"{where}，点出所有的奇数。"
    if k == "prime":
        return f"{where}，点出所有的质数。"
    if k == "composite":
        return f"{where}，点出所有的合数。"
    return f"点出 {calc['n']} 的所有因数。"


def factors_sieve_answer_text(ans):
    return "点出 " + "、".join(map(str, ans))


def factors_compose_all(digits, ds):
    from itertools import permutations
    out = sorted({int("".join(map(str, p))) for p in permutations(digits) if p[0] != 0})
    return [n for n in out if factors_ok(n, ds)]


def factors_solve(calc, prompt):
    """the answer of a non-sieve question: a string (choice) or a number (fill)"""
    k = calc.get("kind")
    if k == "fact":
        return FACTORS_FACTS[prompt][0]
    if k == "blank":
        pat, d = calc["pattern"], calc["d"]
        digs = [x for x in range(10) if not (pat.startswith("□") and x == 0) and int(pat.replace("□", str(x))) % d == 0]
        return "、".join(map(str, digs))
    if k == "pick":
        good = [n for n in calc["nums"] if factors_ok(n, calc["ds"])]
        return str(good[0]) if len(good) == 1 else None
    if k == "extreme":
        lo, hi = 10 ** (calc["digits"] - 1), 10 ** calc["digits"] - 1
        rng = range(lo, hi + 1) if calc["which"] == "min" else range(hi, lo - 1, -1)
        return next(n for n in rng if factors_ok(n, calc["ds"]))
    if k == "compose":
        ns = factors_compose_all(calc["digits"], calc["ds"])
        return (max if calc["which"] == "max" else min)(ns)
    if k == "countprimes":
        return sum(1 for n in range(2, calc["n"] + 1) if factors_is_prime(n))
    if k == "maxprime":
        return next(n for n in range(calc["n"], 1, -1) if factors_is_prime(n))
    if k == "classify":
        n = calc["n"]
        return "既不是质数也不是合数" if n == 1 else "质数" if factors_is_prime(n) else "合数"
    if k == "sum2primes":
        s = calc["s"]
        pairs = [(p, s - p) for p in range(2, s // 2 + 1) if factors_is_prime(p) and factors_is_prime(s - p)]
        return pairs[0][0] * pairs[0][1] if len(pairs) == 1 else None
    if k == "parop":
        odd = lambda w: w == "奇数"
        return "奇数" if odd(calc["a"]) != odd(calc["b"]) else "偶数"
    if k == "parsum":
        return "奇数" if sum(calc["nums"]) % 2 else "偶数"
    if k == "parseries":
        return "奇数" if (calc["n"] * (calc["n"] + 1) // 2) % 2 else "偶数"
    if k == "parconsec":
        sums = {sum(range(m, m + calc["k"])) % 2 for m in range(0, 4)}
        return "不一定" if len(sums) > 1 else ("奇数" if sums.pop() else "偶数")
    if k == "nfactors":
        return len(factors_divisors(calc["n"]))
    if k == "countmult":
        return calc["n"] // calc["d"]
    if k in ("maxfactor", "minmult"):
        return calc["n"]
    if k == "pair":
        a, b = calc["a"], calc["b"]
        return f"{a} 和 {b} 是 {a * b} 的因数"
    raise ValueError(k)


def factors_pair_true(text, a, b):
    """is a statement about a×b=c among the forms the generator writes true?"""
    c = a * b
    return text in (f"{a} 和 {b} 是 {c} 的因数", f"{c} 是 {a} 的倍数", f"{c} 是 {a} 和 {b} 的倍数")


def check_factors(q):
    """因数倍数筛一筛: every answer is recomputed from q.calc (and q.board for 筛一筛)."""
    errors, calc, mode = [], q.get("calc") or {}, q.get("mode")
    kind, p = calc.get("kind"), q.get("prompt", "")
    if mode == "sieve":
        board = q.get("board") or []
        if len(board) != 2 or board[0] % 10 != 1 or board[1] % 10 or not 1 <= board[0] < board[1] <= 100:
            return [f"数表范围不对：{board}"]
        if (board[1] - board[0] + 1) // 10 > 10:
            return ["数表最多 10 行"]
        try:
            exp = factors_sieve_set(calc, board)
        except (KeyError, ValueError):
            return [f"未知的筛一筛题：{calc}"]
        if kind == "factor" and not board[0] <= calc["n"] <= board[1]:
            errors.append("要找因数的数不在数表里")
        if not exp:
            errors.append("这一题没有要点的格子")
        if q.get("answer") != exp:
            errors.append(f"答案应为 {exp}，现为 {q.get('answer')}")
        if p != factors_sieve_prompt(calc, board):
            errors.append("题干和性质、范围对不上")
        if q.get("answerText") != factors_sieve_answer_text(exp):
            errors.append("answerText 不对")
        return errors
    try:
        want = factors_solve(calc, p)
    except (KeyError, ValueError, StopIteration):
        return [f"未知的题：{calc}"]
    if want is None:
        return ["答案不唯一"]
    nums = [f.get("answer") for f in q.get("fields", [])]
    if mode == "fill":
        if nums != [str(want)]:
            errors.append(f"填空答案应为 {want}，现为 {nums}")
    elif mode is None:
        if q.get("answer") != str(want):
            errors.append(f"答案应为 {want}，现为 {q.get('answer')}")
        opts = [str(o) for o in q.get("options", [])]
        if str(want) not in opts:
            errors.append("正确答案不在选项里")
        if len(set(opts)) != len(opts):
            errors.append("选项重复")
        if kind == "pick" and sum(1 for o in q["options"] if factors_ok(int(o), calc["ds"])) != 1:
            errors.append("符合的选项不是正好一个")
        if kind == "pair" and sum(1 for o in opts if factors_pair_true(o, calc["a"], calc["b"])) != 1:
            errors.append("正确的说法不是正好一个")
        if kind == "blank" and calc["d"] != 3:
            errors.append("□ 里填几只出 3 的倍数")
    else:
        errors.append(f"未知的 mode：{mode}")
    # the numbers in the calc must be the ones the prompt talks about
    keys = {"blank": ["pattern"], "countprimes": ["n"], "maxprime": ["n"], "classify": ["n"], "sum2primes": ["s"],
            "nfactors": ["n"], "countmult": ["d", "n"], "maxfactor": ["n"], "minmult": ["n"]}
    for key in keys.get(kind, []):
        if str(calc[key]) not in p:
            errors.append(f"题干里没有 {calc[key]}")
    if kind == "parsum" and "＋".join(map(str, calc["nums"])) not in p:
        errors.append("题干里的加数和 calc 对不上")
    if kind == "parop" and f"{calc['a']}{calc['op']}{calc['b']}" not in p:
        errors.append("题干里的算式和 calc 对不上")
    if kind == "parseries" and f"…＋{calc['n']} " not in p:
        errors.append("题干里的 n 和 calc 对不上")
    if kind == "pair" and f"{calc['a']}×{calc['b']}＝{calc['a'] * calc['b']}" not in p:
        errors.append("题干里的乘法算式不对")
    if kind in ("extreme", "compose"):
        words = "、".join(map(str, calc["ds"]))
        if words not in p or ("最大" if calc["which"] == "max" else "最小") not in p:
            errors.append("题干和 calc 对不上")
        if kind == "compose" and "、".join(map(str, calc["digits"])) not in p:
            errors.append("题干里的数字卡片不对")
    return errors


GCDLCM_RULES = {
    "所有的公因数都是最大公因数的（　）。": "因数",
    "a 是 b 的倍数（a、b 都是不为 0 的自然数），a 和 b 的最大公因数是（　）。": "b",
    "两个数是互质数，它们的最大公因数是（　）。": "1",
    "两个数互质，它们的最小公倍数是（　）。": "它们的乘积",
    "a 是 b 的倍数（a、b 都是不为 0 的自然数），a 和 b 的最小公倍数是（　）。": "a",
    "两个数的公倍数有（　）个。": "无数",
    "通分时，用什么作公分母最简便？": "原来几个分母的最小公倍数",
}
GCDLCM_JUDGE = {
    "相邻的两个自然数（0 除外）一定是互质数。": "对", "两个合数一定不是互质数。": "错",
    "互质的两个数一定都是质数。": "错", "1 和任何大于 1 的自然数都是互质数。": "对",
    "两个不同的质数一定是互质数。": "对", "两个奇数一定是互质数。": "错",
    "2 和任何奇数都是互质数。": "对", "相邻的两个奇数一定是互质数。": "对",
}


def gcdlcm_g(a, b):
    while b:
        a, b = b, a % b
    return a


def gcdlcm_l(a, b):
    return a * b // gcdlcm_g(a, b)


def gcdlcm_factors(n):
    return [d for d in range(1, n + 1) if n % d == 0]


def gcdlcm_nums(text):
    return [int(x) for x in re.findall(r"\d+", text)]


def gcdlcm_pick(q):
    errors = []
    a, b, kind = q.get("a"), q.get("b"), q.get("kind")
    if not (isinstance(a, int) and isinstance(b, int) and 1 < a < b):
        return ["a、b 要是大于 1 的整数，且 a＜b"]
    if kind == "factor":
        rows = (gcdlcm_factors(a), gcdlcm_factors(b))
        ans = gcdlcm_g(a, b)
        common = [d for d in rows[0] if d in rows[1]]
        text = f"公因数：{'、'.join(map(str, common))}；最大公因数是 {ans}"
        if f"{a} 和 {b} 的全部因数" not in q["prompt"]:
            errors.append("题干里的两个数不对")
    elif kind == "multiple":
        L = gcdlcm_l(a, b)
        top = 2 * L
        if q.get("top") != top:
            errors.append(f"top 应为 2×最小公倍数＝{top}")
        rows = (list(range(a, top + 1, a)), list(range(b, top + 1, b)))
        ans = L
        common = [m for m in rows[0] if m in rows[1]]
        text = f"公倍数：{'、'.join(map(str, common))}；最小公倍数是 {ans}"
        if f"{a} 和 {b} 在 {top} 以内的倍数" not in q["prompt"]:
            errors.append("题干里的数不对")
    else:
        return [f"未知的 kind {kind}"]
    if q.get("rowA") != rows[0] or q.get("rowB") != rows[1]:
        errors.append("两行数和 a、b 对不上")
    if max(len(rows[0]), len(rows[1])) > 12:
        errors.append("一行最多 12 个数")
    if q.get("answerText") != text:
        errors.append(f"answerText 应为 {text}")
    return errors


def check_gcdlcm(q):
    """公因数公倍数: every answer is recomputed from q.calc (and from a, b for commonpick)."""
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    if q.get("mode") == "commonpick":
        return gcdlcm_pick(q)
    if kind in ("gcd", "lcm"):
        a, b = calc["a"], calc["b"]
        want = gcdlcm_g(a, b) if kind == "gcd" else gcdlcm_l(a, b)
        if fields != [str(want)]:
            errors.append(f"应为 {want}")
        nums = gcdlcm_nums(q["prompt"])
        if a not in nums or b not in nums or nums.index(a) > nums.index(b):
            errors.append("题干里的数和 calc 不一致")
    elif kind == "tile":
        a, b = calc["a"], calc["b"]
        g = gcdlcm_g(a, b)
        if fields != [str(g), str((a // g) * (b // g))]:
            errors.append(f"应为边长 {g}、{(a // g) * (b // g)} 块")
        if gcdlcm_nums(q["prompt"])[:2] != [a, b]:
            errors.append("题干里的数不对")
    elif kind == "brick":
        a, b = calc["a"], calc["b"]
        L = gcdlcm_l(a, b)
        if fields != [str(L), str((L // a) * (L // b))]:
            errors.append(f"应为边长 {L}、{(L // a) * (L // b)} 张")
        if gcdlcm_nums(q["prompt"])[:2] != [a, b]:
            errors.append("题干里的数不对")
    elif kind == "rule":
        if q.get("answer") != GCDLCM_RULES.get(q["prompt"]):
            errors.append(f"应为 {GCDLCM_RULES.get(q['prompt'])}")
    elif kind == "judge":
        stmt = q["prompt"].removeprefix("判断：")
        if q.get("answer") != GCDLCM_JUDGE.get(stmt):
            errors.append(f"应为 {GCDLCM_JUDGE.get(stmt)}")
    elif kind == "common_in":
        a, b, of = calc["a"], calc["b"], calc["of"]
        ok = (lambda x: a % x == 0 and b % x == 0) if of == "factor" else (lambda x: x % a == 0 and x % b == 0)
        hits = [o for o in q["options"] if ok(int(o))]
        if hits != [q["answer"]]:
            errors.append(f"要恰好有一个选项是公{'因' if of == 'factor' else '倍'}数")
        if gcdlcm_nums(q["prompt"])[:2] != [a, b]:
            errors.append("题干里的数不对")
    elif kind == "pickpair":
        coprime = calc["want"] == "coprime"
        hits = [o for o in q["options"] if (gcdlcm_g(*gcdlcm_nums(o)) == 1) == coprime]
        if hits != [q["answer"]]:
            errors.append("要恰好有一组符合")
    elif kind in ("tf_num", "tf_den", "tf_cmp"):
        n1, d1, n2, d2 = calc["n1"], calc["d1"], calc["n2"], calc["d2"]
        D = gcdlcm_l(d1, d2)
        if f"{n1}/{d1}" not in q["prompt"] or f"{n2}/{d2}" not in q["prompt"]:
            errors.append("题干里的分数和 calc 不一致")
        if gcdlcm_g(n1, d1) != 1 or gcdlcm_g(n2, d2) != 1 or n1 >= d1 or n2 >= d2:
            errors.append("要用最简真分数")
        if kind == "tf_num":
            if fields != [str(n1 * D // d1), str(n2 * D // d2)]:
                errors.append(f"应为 {n1 * D // d1}/{D} 和 {n2 * D // d2}/{D}")
            if [f["unit"] for f in q["fields"]] != [f"/{D}", f"/{D}"] or f"用最小公倍数 {D} 作公分母" not in q["prompt"]:
                errors.append(f"公分母应为 {D}")
            if D in (d1, d2):
                errors.append("填分子的通分题，两个分母要互不整除（否则有一个空不用算）")
        elif kind == "tf_den":
            if fields != [str(D)]:
                errors.append(f"应为 {D}")
        else:
            x, y = n1 * D // d1, n2 * D // d2
            want = "＞" if x > y else "＜" if x < y else "＝"
            if q.get("answer") != want:
                errors.append(f"应为 {want}")
    else:
        errors.append(f"未知的 calc.kind {kind}")
    return errors


ODDCOIN_MARK = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫"
ODDCOIN_FACTS = {
    "找次品时，为什么把物品分成 3 份最好？": "称一次就能知道次品在 3 份中的哪一份",
    "天平平衡，说明次品在哪里？": "在没放上天平的那一份里",
    "次品比正品轻，天平一边上翘，次品在哪里？": "在上翘的那一边",
    "次品比正品重，天平一边下沉，次品在哪里？": "在下沉的那一边",
    "把物品分成 3 份时，怎样分称的次数最少？": "尽量平均分",
    "不能平均分成 3 份时，怎样分比较好？": "让多的一份只比少的多 1 个",
    "天平两边放的物品个数为什么要一样多？": "个数一样才能从轻重比出谁有次品",
    "“保证找出次品”是什么意思？": "不管次品是哪一个，都能在这么多次里找出",
    "9 个物品，1 个对 1 个地称，第一次正好就找到了次品。能说“9 个只要称 1 次就能保证找出”吗？": "不能，这是运气好",
    "27 个物品里有 1 个次品，每次都分成 3 份、尽量平均，最少称几次能保证找出？": "3 次",
    "第一次称完，次品可能在的范围变成原来的大约几分之几？": "三分之一",
    "只有 2 个物品，其中 1 个是次品（轻一些），称一次能找出吗？": "能，轻的那个就是次品",
}


def oddcoin_need(n):
    """least number of weighings that always finds one odd item among n: 3^k ≥ n"""
    k, c = 0, 1
    while c < n:
        c *= 3
        k += 1
    return k


def oddcoin_split(n):
    p = max(1, (n + 1) // 3)
    return p, n - 2 * p


def oddcoin_say(heavy, out):
    if out == "=":
        return "天平平衡"
    if heavy:
        return "左边下沉" if out == "L" else "右边下沉"
    return "右边上翘" if out == "L" else "左边上翘"


def oddcoin_plan(n, bad, heavy):
    """replay the 分成 3 份、尽量平均 strategy for this 次品; returns (text, weighings used)"""
    cand, parts, i = list(range(n)), [], 0
    while len(cand) > 1:
        i += 1
        p, _ = oddcoin_split(len(cand))
        L, R, rest = cand[:p], cand[p:2 * p], cand[2 * p:]
        out = ("L" if heavy else "R") if bad in L else ("R" if heavy else "L") if bad in R else "="
        cand = rest if out == "=" else (L if bad in L else R)
        where = f"次品是 {ODDCOIN_MARK[cand[0]]}" if len(cand) == 1 else "次品在 " + "".join(ODDCOIN_MARK[c] for c in cand) + " 里"
        parts.append(f"第 {i} 次 {''.join(ODDCOIN_MARK[c] for c in L)} 对 {''.join(ODDCOIN_MARK[c] for c in R)}，{oddcoin_say(heavy, out)}，{where}")
    return "；".join(parts) + f"。一共称 {i} 次（{n} 个最多称 {oddcoin_need(n)} 次就能保证找出）。", i


def check_oddcoin(q):
    """找次品: the balance strategy replayed, every split / count / range recomputed from q.calc."""
    import re
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    nums = [int(x) for x in re.findall(r"\d+", q["prompt"])]
    if q.get("mode") == "balance":
        n, k, bad, heavy = q.get("n"), q.get("k"), q.get("bad"), q.get("heavy")
        if not (isinstance(n, int) and 3 <= n <= 12):
            return errors + ["物品数要在 3—12 之间（一排放得下）"]
        if k != oddcoin_need(n):
            errors.append(f"k 应为 {oddcoin_need(n)}")
        if not (isinstance(bad, int) and 0 <= bad < n):
            errors.append("bad 不在范围内")
            return errors
        if not isinstance(heavy, bool):
            errors.append("heavy 应为 true/false")
        if nums[:3] != [n, 1, oddcoin_need(n)]:
            errors.append("题干里的物品数、称的次数和题目数据不一致")
        if ("重一些" in q["prompt"]) != bool(heavy):
            errors.append("题干的轻重和 heavy 不一致")
        text, used = oddcoin_plan(n, bad, heavy)
        if used > oddcoin_need(n):
            errors.append("参考方法超过了最少次数")
        if q.get("answerText") != text:
            errors.append(f"answerText 应为 {text}")
        if not q.get("emoji") or not q.get("item"):
            errors.append("缺少 emoji/item")
    elif kind == "split":
        p, r = oddcoin_split(calc["n"])
        if fields != [str(p), str(r)]:
            errors.append(f"应为两边各 {p}、剩 {r}")
        if nums[:1] != [calc["n"]]:
            errors.append("题干里的数和题目数据不一致")
        if abs(p - r) > 1:
            errors.append("不是尽量平均的分法")
    elif kind == "where":
        n, heavy, out = calc["n"], calc["heavy"], calc["out"]
        p, r = oddcoin_split(n)
        if q.get("scene") != {"left": p, "right": p, "rest": r, "out": out}:
            errors.append("配图和题目数据不一致")
        idx = 2 if out == "=" else 0 if (out == "L") == heavy else 1
        if q["options"][:4] and q["answer"] != q["options"][idx]:
            errors.append(f"应为 {q['options'][idx]}")
        if oddcoin_say(heavy, out) not in q["prompt"] or nums[:1] != [n]:
            errors.append("题干没有写出天平的样子")
        if f"各放 {p}" not in q["prompt"] or ("重" in q["prompt"].split("。")[0]) != heavy:
            errors.append("题干的分法或轻重和数据不一致")
    elif kind == "canfit":
        n, ask = calc["n"], calc["ask"]
        cap = 3 ** (oddcoin_need(n) - 1)
        good = []
        for o in q["options"]:
            a, b, c = (int(x) for x in o.split("、"))
            if a != b or a + b + c != n:
                errors.append(f"选项 {o} 不是 {n} 个分成的 3 份")
            good.append(max(a, c) <= cap)
        want = [o for o, g in zip(q["options"], good) if g == (ask == "can")]
        if want != [q["answer"]]:
            errors.append(f"符合要求的选项应恰好一个且是答案：{want}")
        if nums[:2] != [n, 1] or nums[2] != oddcoin_need(n):
            errors.append("题干里的数和题目数据不一致")
    elif kind == "times":
        if fields != [str(oddcoin_need(calc["n"]))] or nums[0] != calc["n"]:
            errors.append(f"应为 {oddcoin_need(calc['n'])} 次")
    elif kind == "max":
        if fields != [str(3 ** calc["k"])] or nums[0] != calc["k"]:
            errors.append(f"应为 {3 ** calc['k']} 个")
    elif kind == "which_n":
        k = calc["k"]
        right = [o for o in q["options"] if oddcoin_need(int(o)) == k]
        if right != [q["answer"]]:
            errors.append(f"至少称 {k} 次的选项应恰好一个且是答案：{right}")
        if k not in nums:
            errors.append("题干里的次数和题目数据不一致")
    elif kind == "fact":
        if q["answer"] != ODDCOIN_FACTS.get(q["prompt"]):
            errors.append(f"应为 {ODDCOIN_FACTS.get(q['prompt'])}")
    elif kind == "guarantee":
        n, p = calc["n"], calc["p"]
        k = oddcoin_need(n)
        r = n - 2 * p
        want = "能保证" if r >= 0 and max(p, r) <= 3 ** (k - 1) else "不能保证"
        if q["answer"] != want:
            errors.append(f"应为 {want}")
        if nums != [n, 1, p, r, k]:
            errors.append("题干里的数和题目数据不一致")
    else:
        errors.append(f"未知的 calc.kind {kind}")
    return errors


VOLUME_LEN = {"立方厘米": "厘米", "立方分米": "分米", "立方米": "米"}
VOLUME_AREA = {"立方厘米": "平方厘米", "立方分米": "平方分米", "立方米": "平方米"}
VOLUME_RATE = {"立方米": 1000000, "立方分米": 1000, "升": 1000, "立方厘米": 1, "毫升": 1}
VOLUME_EQUIV = {"毫升": "立方厘米", "立方厘米": "毫升", "升": "立方分米", "立方分米": "升"}
VOLUME_SUIT = {"一瓶墨水": ("50", "毫升"), "一桶色拉油": ("5", "升"), "一台冰箱的容积": ("260", "升"),
               "一台冰箱的体积": ("1.5", "立方米"), "一个游泳池的容积": ("1200", "立方米"), "一块橡皮的体积": ("8", "立方厘米"),
               "一个集装箱的体积": ("40", "立方米"), "一杯牛奶": ("250", "毫升"), "一个粉笔盒的体积": ("1", "立方分米"),
               "一瓶矿泉水": ("550", "毫升"), "一个热水瓶的容积": ("2", "升"), "一个文具盒的体积": ("500", "立方厘米")}
VOLUME_FACTS = {"pool": "不对，应该是 1200 立方米", "meaning": "体积", "unit1": "1 立方厘米", "ml": "1 毫升",
                "inside": "从里面", "fridge": "体积大", "same": "不一定相等"}


def volume_num(x):
    return format(Decimal(str(x)).normalize(), "f")


def check_volume(q):
    """体积和容积: every answer is recomputed from the sizes, water levels and units stored in the question."""
    errors = []
    mode = q.get("mode")
    if mode == "cubefill":
        a, b, c, unit = q.get("a"), q.get("b"), q.get("c"), q.get("unit")
        if not all(isinstance(x, int) for x in (a, b, c)) or not (2 <= a <= 5 and 2 <= b <= 4 and 1 <= c <= 4):
            return ["盒子要在长 2—5、宽 2—4、高 1—4 个小正方体之间（按钮最多到 6）"]
        if unit not in ("立方厘米", "立方分米"):
            return ["摆一摆的单位只用立方厘米或立方分米"]
        V = a * b * c
        if V == 2 * (a * b + a * c + b * c) or V == a + b + c:
            errors.append("体积和表面积（或长宽高的和）相同，看不出错在哪里")
        want = f"每行 {a} 个，摆 {b} 行，摆 {c} 层：{a}×{b}×{c}＝{V}（{unit}）"
        if q.get("answerText") != want:
            errors.append(f"answerText 应为 {want}")
        if f"棱长 1 {VOLUME_LEN[unit]}" not in q.get("prompt", "") or f"{V} {unit}" not in q.get("explanation", ""):
            errors.append("题干或解析的单位、体积不对")
        return errors
    if mode == "waterrise":
        l, w, h0, h1, H, unit, kind, obj = (q.get(k) for k in ("l", "w", "h0", "h1", "H", "unit", "kind", "obj"))
        h0d, h1d = Decimal(str(h0)), Decimal(str(h1))
        if kind not in ("up", "down") or unit not in ("立方厘米", "毫升"):
            return ["waterrise 的 kind 或单位不对"]
        if (kind == "up") != (h1d > h0d) or h0d == h1d:
            errors.append("放入后水面应上升、取出后应下降")
        if max(h0d, h1d) >= H:
            errors.append("水会溢出：水深要低于水槽高")
        r = abs(h1d - h0d)
        V = l * w * r
        if V != V.to_integral_value():
            errors.append("物体的体积不是整数")
        word = "下降" if kind == "down" else "上升"
        want = f"水面{word}了 {volume_num(r)} 厘米，{obj}的体积是 {l}×{w}×{volume_num(r)}＝{volume_num(V)} {unit}"
        if q.get("answerText") != want:
            errors.append(f"answerText 应为 {want}")
        p = q.get("prompt", "")
        if f"长 {l} 厘米、宽 {w} 厘米" not in p or f"水深 {volume_num(h0d)} 厘米" not in p or f"{volume_num(h1d)} 厘米" not in p or obj not in p:
            errors.append("题干里的长、宽、水深和数据不一致")
        if (unit == "毫升") != ("毫升" in p):
            errors.append("问毫升的题干要写毫升")
        return errors
    if mode not in (None, "fill"):
        return [f"未知 mode {mode}"]
    calc = q.get("calc", {})
    k = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    funits = [f.get("unit") for f in q.get("fields", [])]
    got = q.get("answer")
    p = q.get("prompt", "")

    def want_fill(value, unit):
        if fields != [volume_num(value)] or funits != [unit]:
            errors.append(f"答案应为 {volume_num(value)} {unit}")

    if k == "cuboid":
        a, b, c, unit = calc["a"], calc["b"], calc["c"], calc["unit"]
        u = VOLUME_LEN[unit]
        want_fill(a * b * c, unit)
        if f"长 {a} {u}、宽 {b} {u}、高 {c} {u}" not in p:
            errors.append("题干和长宽高不一致")
    elif k == "cube":
        a, unit = calc["a"], calc["unit"]
        want_fill(a ** 3, unit)
        if f"棱长是 {a} {VOLUME_LEN[unit]}" not in p:
            errors.append("题干和棱长不一致")
    elif k == "sh":
        s, h, unit = calc["s"], calc["h"], calc["unit"]
        want_fill(s * h, unit)
        if f"底面积是 {s} {VOLUME_AREA[unit]}，高 {h} {VOLUME_LEN[unit]}" not in p:
            errors.append("题干和底面积、高不一致")
    elif k == "height":
        v, a, b, unit = calc["v"], calc["a"], calc["b"], calc["unit"]
        if v % (a * b) or a <= b:
            errors.append("高要是整数，长要大于宽")
        want_fill(v // (a * b), VOLUME_LEN[unit])
        if f"体积是 {v} {unit}，长 {a} {VOLUME_LEN[unit]}、宽 {b}" not in p:
            errors.append("题干和数据不一致")
    elif k == "lying":
        s, ln = calc["s"], calc["l"]
        want_fill(s * ln, "立方厘米")
        if f"横截面的面积是 {s} 平方厘米，长 {ln} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "capacity":
        a, b, c = calc["a"], calc["b"], calc["c"]
        want_fill(Decimal(a * b * c) / 1000, "升")
        if f"从里面量长 {a} 厘米、宽 {b} 厘米、高 {c} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "sqbase":
        s, h = calc["s"], calc["h"]
        want_fill(s * s * h, "立方厘米")
        if f"边长 {s} 厘米的正方形，高 {h} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "conv":
        n, a, b = calc["n"], calc["from"], calc["to"]
        want_fill(Decimal(n) * VOLUME_RATE[a] / VOLUME_RATE[b], b)
        if p != f"{n} {a}＝（　）{b}":
            errors.append("题干和换算不一致")
        hi, lo = max(VOLUME_RATE[a], VOLUME_RATE[b]), min(VOLUME_RATE[a], VOLUME_RATE[b])
        if hi // lo not in (1, 1000):
            errors.append("只换进率是 1000（或 1）的两个单位")
    elif k == "cmp":
        (x, ux), (y, uy) = calc["a"], calc["b"]
        sa, sb = Decimal(x) * VOLUME_RATE[ux], Decimal(y) * VOLUME_RATE[uy]
        want = ">" if sa > sb else "<" if sa < sb else "="
        if got != want or f"{x} {ux} ○ {y} {uy}" not in p:
            errors.append(f"应填 {want}")
    elif k == "suit":
        item, n = calc["item"], calc["n"]
        want = VOLUME_SUIT.get(item)
        if not want or got != want[1] or want[0] != n or f"{item}大约是 {n}（" not in p:
            errors.append(f"{item}应选 {want and want[1]}")
        if VOLUME_EQUIV.get(got) in q.get("options", []):
            errors.append("选项里有和答案相等的单位（毫升/立方厘米、升/立方分米）")
    elif k == "fact":
        if got != VOLUME_FACTS.get(calc.get("key")):
            errors.append(f"答案应为 {VOLUME_FACTS.get(calc.get('key'))}")
    elif k == "scale":
        kk = calc["k"]
        if got != str(kk ** 3) or f"扩大到原来的 {kk} 倍" not in p:
            errors.append(f"体积扩大 {kk ** 3} 倍")
    else:
        errors.append(f"未知 calc.kind {k}")
    if mode == "fill" and q.get("answerText") and not all(a in q["answerText"] for a in fields):
        errors.append("answerText 和填空答案不一致")
    if mode == "fill" and any("." in a for a in fields) and not q.get("decimal"):
        errors.append("答案有小数，要打开小数点键（decimal）")
    return errors


from fractions import Fraction as fracmean_F
from math import gcd as fracmean_gcd


def fracmean_text(x):
    """Fraction -> bank text: whole numbers plain, otherwise a/b."""
    x = fracmean_F(x)
    return str(x.numerator) if x.denominator == 1 else f"{x.numerator}/{x.denominator}"


def fracmean_mixed(x):
    x = fracmean_F(x)
    w, r = divmod(x.numerator, x.denominator)
    if r == 0:
        return str(w)
    return f"{w}又{r}/{x.denominator}" if w else f"{r}/{x.denominator}"


def fracmean_dec(x):
    """Fraction -> its finite decimal text, or None."""
    x = fracmean_F(x)
    for places in range(0, 5):
        v = x * 10 ** places
        if v.denominator == 1:
            s = f"{x.numerator / x.denominator:.{places}f}"
            return s
    return None


def fracmean_only25(b):
    while b % 2 == 0:
        b //= 2
    while b % 5 == 0:
        b //= 5
    return b == 1


def fracmean_field(f, want, frac_kind="frac"):
    """f is a fill/fracfill field; want a Fraction (or int)."""
    want = fracmean_F(want)
    if f.get("frac"):
        text = fracmean_mixed(want) if frac_kind == "mixed" else fracmean_text(want)
        if "/" not in text:
            return f"分数框的答案应是分数，得数却是整数 {text}"
        if f["answer"] != text:
            return f"答案应为 {text}（最简）"
    elif want.denominator != 1 or str(f.get("answer")) != str(want.numerator):
        return f"答案应为 {fracmean_text(want)}"
    return None


def check_fracmean(q):
    """分数的意义: every answer is recomputed from the structured fields."""
    errors = []
    mode, calc, cat = q.get("mode"), q.get("calc", {}), q.get("category")
    if mode == "fracshade":
        a, b, parts, t = q["a"], q["b"], q["parts"], q["target"]
        if not (1 <= a < b) or fracmean_gcd(a, b) != 1:
            errors.append("a/b 应是最简真分数")
        if q["kind"] in ("frac", "unit"):
            if parts != b or t != a:
                errors.append(f"平均分成 {b} 份，应涂 {a} 份")
            want = f"{a}/{b}" if q["kind"] == "frac" else f"{a} 个 1/{b}"
            if want not in q["prompt"] or f"{b} 份" not in q["prompt"]:
                errors.append("题干和图不一致")
            if not q["answerText"].startswith(f"涂 {a} 份"):
                errors.append("answerText 不对")
        elif q["kind"] == "group":
            if parts % b or t != parts * a // b or q["shape"] != "group":
                errors.append(f"{parts} 个的 {a}/{b} 应是 {parts * a // b} 个")
            if f"{parts} 个" not in q["prompt"] or f"{a}/{b}" not in q["prompt"]:
                errors.append("题干和图不一致")
            if not q["answerText"].startswith(f"涂 {parts * a // b} 个"):
                errors.append("answerText 不对")
            if t in (a, b):
                errors.append("涂的个数和分子或分母相同，分不出会不会")
        else:
            errors.append("未知的涂一涂类型")
        if not (1 <= t < parts):
            errors.append("涂的份数不对")
        return errors
    if mode == "reduce":
        n, d = q["n"], q["d"]
        v = fracmean_F(n, d)
        if q["answer"] != fracmean_text(v) or "/" not in q["answer"]:
            errors.append(f"最简分数应为 {fracmean_text(v)}")
        g = fracmean_gcd(n, d)
        if g == 1:
            errors.append("原分数已经是最简分数")
        rest = g
        for p in (2, 3, 5, 7):
            while rest % p == 0:
                rest //= p
        if rest != 1 or not {2, 3, 5, 7} <= set(q["divisors"]):
            errors.append("用给出的除数约不到最简")
        if f"{n}/{d}" not in q["prompt"] or not q["answerText"].startswith(f"{n}/{d} ＝ {q['answer']}") or f"最大公因数 {g}" not in q["answerText"]:
            errors.append("题干或 answerText 不对")
        return errors
    if mode == "fracfill":
        for f in q["fields"]:
            if f.get("frac") and "/" not in f["answer"]:
                errors.append("分数框的答案不是分数")
    kind = calc.get("kind")
    p = q["prompt"]
    if kind == "unit":
        a, b = calc["a"], calc["b"]
        if q["answer"] != f"1/{b}" or f"{a}/{b}" not in p:
            errors.append(f"分数单位应为 1/{b}")
    elif kind == "count":
        a, b = calc["a"], calc["b"]
        if q["fields"][0]["answer"] != str(a) or f"{a}/{b}" not in p or f"1/{b}" not in p:
            errors.append(f"应有 {a} 个")
    elif kind == "prime":
        a, b = calc["a"], calc["b"]
        if q["fields"][0]["answer"] != str(2 * b - a) or f"{a}/{b}" not in p or "最小的质数" not in p:
            errors.append(f"应添上 {2 * b - a} 个")
    elif kind == "div":
        a, b = calc["a"], calc["b"]
        e = fracmean_field(q["fields"][0], fracmean_F(a, b))
        if e or f"{a} ÷ {b}" not in p:
            errors.append(e or "题干里没有算式")
    elif kind == "share":
        m, k = calc["m"], calc["k"]
        for f, want in zip(q["fields"], (fracmean_F(1, k), fracmean_F(m, k))):
            e = fracmean_field(f, want)
            if e:
                errors.append(e)
        if f"{m} " not in p or f"{k} " not in p:
            errors.append("题干里没有这两个数")
    elif kind == "pens":
        n, k = calc["n"], calc["k"]
        for f, want in zip(q["fields"], (fracmean_F(1, k), fracmean_F(n, k))):
            e = fracmean_field(f, want)
            if e:
                errors.append(e)
        if f"{n} " not in p or f"{k} " not in p:
            errors.append("题干里没有这两个数")
    elif kind in ("proper", "improper"):
        def is_kind(o):
            a_, b_ = map(int, o.split("/"))
            return (a_ < b_) == (kind == "proper")
        if not is_kind(q["answer"]) or sum(is_kind(o) for o in q["options"]) != 1:
            errors.append("真分数/假分数的答案不唯一或不对")
    elif kind == "toint":
        a, b = calc["a"], calc["b"]
        if a % b or q["fields"][0]["answer"] != str(a // b) or f"{a}/{b}" not in p:
            errors.append(f"应为 {fracmean_text(fracmean_F(a, b))}")
    elif kind == "tomixed":
        a, b = calc["a"], calc["b"]
        e = fracmean_field(q["fields"][0], fracmean_F(a, b), "mixed")
        if e or f"{a}/{b}" not in p:
            errors.append(e or "题干里没有分数")
    elif kind == "eqnum":
        a, b, k = calc["a"], calc["b"], calc["k"]
        if q["fields"][0]["answer"] != str(a * k) or f"{a}/{b} ＝ □/{b * k}" not in p:
            errors.append(f"□ 应为 {a * k}")
    elif kind == "eqden":
        a, b, k = calc["a"], calc["b"], calc["k"]
        if q["fields"][0]["answer"] != str(b) or f"{a * k}/{b * k} ＝ {a}/□" not in p:
            errors.append(f"□ 应为 {b}")
    elif kind == "addden":
        a, b, add = calc["a"], calc["b"], calc["add"]
        if (b + add) % b:
            errors.append("分母加的数不是分母的倍数")
        want = a * (b + add) // b - a
        if q["fields"][0]["answer"] != str(want) or f"{a}/{b}" not in p or f"加上 {add}" not in p:
            errors.append(f"分子应加上 {want}")
    elif kind == "simplest":
        def simp(o):
            a_, b_ = map(int, o.split("/"))
            return fracmean_gcd(a_, b_) == 1
        if not simp(q["answer"]) or sum(simp(o) for o in q["options"]) != 1:
            errors.append("最简分数的答案不唯一或不对")
    elif kind == "fdec":
        f = calc["f"]
        want = fracmean_dec(fracmean_F(f))
        if want is None or fracmean_F(q["fields"][0]["answer"]) != fracmean_F(f) or q["fields"][0]["answer"] != want.rstrip("0").rstrip(".") or f not in p:
            errors.append(f"{f} 应等于 {want}")
        if not q.get("decimal"):
            errors.append("小数答案需要小数点键")
    elif kind == "dfrac":
        d = calc["d"]
        e = fracmean_field(q["fields"][0], fracmean_F(d))
        if e or d not in p:
            errors.append(e or "题干里没有小数")
    elif kind == "approx":
        f, places = calc["f"], calc["places"]
        v = fracmean_F(f)
        want = f"{round(v.numerator / v.denominator + 1e-12, places):.{places}f}"
        if q["answer"] != want or f not in p:
            errors.append(f"{f} 约是 {want}")
    elif kind == "finite":
        def fin(o):
            a_, b_ = map(int, o.split("/"))
            return fracmean_gcd(a_, b_) == 1 and fracmean_only25(b_)
        if not fin(q["answer"]) or sum(fin(o) for o in q["options"]) != 1:
            errors.append("能化成有限小数的答案不唯一或不对")
        if any(fracmean_gcd(*map(int, o.split("/"))) != 1 for o in q["options"]):
            errors.append("选项里有不是最简分数的")
    elif kind == "cmp":
        fv, dv = fracmean_F(calc["f"]), fracmean_F(calc["d"])
        want = "＞" if dv > fv else "＜" if dv < fv else "＝"
        if q["answer"] != want or f"{calc['d']} ○ {calc['f']}" not in p:
            errors.append(f"应为 {want}")
    else:
        errors.append(f"未知的题目类型 {kind}")
    if not q.get("mode") and q.get("answer") not in q.get("options", []):
        errors.append("答案不在选项里")
    return errors


CUBOID_FACES = ["up", "down", "front", "back", "left", "right"]
CUBOID_NAME = {"up": "上面", "down": "下面", "front": "前面", "back": "后面", "left": "左面", "right": "右面"}
# situation -> the faces it needs and the unit
CUBOID_NEED = {
    "tank": ({"down", "front", "back", "left", "right"}, "分米", "无盖"),
    "pool": ({"down", "front", "back", "left", "right"}, "米", "四周和底面"),
    "drawer": ({"down", "front", "back", "left", "right"}, "分米", "上面是空的"),
    "box5": ({"down", "front", "back", "left", "right"}, "厘米", "无盖"),
    "room": ({"up", "front", "back", "left", "right"}, "米", "四面墙壁和天花板"),
    "pipe": ({"front", "back", "left", "right"}, "分米", "通风管"),
    "chimney": ({"front", "back", "left", "right"}, "分米", "烟囱"),
    "label": ({"front", "back", "left", "right"}, "厘米", "四周"),
    "gift": (set(CUBOID_FACES), "厘米", "包装"),
    "oil": (set(CUBOID_FACES), "分米", "封闭"),
}
CUBOID_FACTS = {
    "faces6": "6 个", "edges12": "12 条", "verts8": "8 个", "oppface": "完全相同", "oppedge": "长度相等", "long4": "4 条",
    "meet": "长、宽、高", "cube": "长、宽、高都相等的长方体", "square2": "2 个", "cubefaces": "完全相同的正方形",
    "cubeedges": "长度都相等", "surface": "表面积", "judge_rect": "错", "judge_cube": "对", "judge_opp": "对",
    "foot": "底面（长×宽）", "equal_sum": "错", "cut_more": "对",
}


def cuboid_dims(box, f):
    return (box["l"], box["w"]) if f in ("up", "down") else (box["l"], box["h"]) if f in ("front", "back") else (box["w"], box["h"])


def check_cuboid(q):
    """长方体表面积: every answer is recomputed from the box sizes or q.calc."""
    errors = []
    if q.get("mode") == "faces":
        sit = CUBOID_NEED.get(q.get("situation"))
        box = q.get("box") or {}
        if not sit:
            return ["未知情境"]
        need, unit, word = sit
        if set(q.get("need", [])) != need or len(q.get("need", [])) != len(need):
            errors.append(f"要算的面应为 {sorted(need)}")
        if box.get("unit") != unit:
            errors.append("单位和情境不一致")
        l, w, h = box.get("l"), box.get("w"), box.get("h")
        if not all(isinstance(v, int) and v > 0 for v in (l, w, h)) or len({l, w, h}) < 3:
            return errors + ["长、宽、高要是不同的正整数"]
        a = sum(cuboid_dims(box, f)[0] * cuboid_dims(box, f)[1] for f in need)
        if q.get("answer") != a:
            errors.append(f"面积应为 {a}")
        if not str(q.get("answerText", "")).endswith(f"＝{a}（平方{unit}）"):
            errors.append("answerText 和面积不一致")
        if word not in q["prompt"] or not all(f"{v} {unit}" in q["prompt"] for v in (l, w, h)):
            errors.append("题干和长方体不一致")
        if not q.get("why"):
            errors.append("缺少 why（判错提示用）")
        return errors
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    ans = q.get("answer")
    u = calc.get("unit")
    if kind in ("fact", "judge"):
        want = CUBOID_FACTS.get(calc.get("key"))
        if want is None or ans != want:
            errors.append(f"应为 {want}")
        if ans not in q.get("options", []):
            errors.append("答案不在选项里")
        return errors
    if kind == "scale":
        k = calc["k"]
        want = {"surface": k * k, "volume": k ** 3, "edges": k}[calc["what"]]
        if ans != f"{want} 倍" or f"扩大到原来的 {k} 倍" not in q["prompt"]:
            errors.append(f"应为 {want} 倍")
        if len(set(q.get("options", []))) != len(q.get("options", [])) or ans not in q.get("options", []):
            errors.append("选项有重复或缺答案")
        return errors
    box = None
    if kind in ("sum", "back_h", "rect", "foot", "one", "cut", "joinc"):
        l, w = calc["l"], calc["w"]
        h = calc.get("h")
        if kind == "back_h":
            h = calc["s"] // 4 - l - w
            if calc["s"] % 4 or h <= 0:
                return ["棱长总和不能整除或高不是正数"]
        box = {"l": l, "w": w, "h": h}
        want = {
            "sum": (l + w + h) * 4, "back_h": h, "rect": (l * w + l * h + w * h) * 2, "foot": l * w,
            "one": l * h if calc.get("face") == "front" else w * h,
            "cut": 2 * {"left": w * h, "up": l * w, "front": l * h}.get(calc.get("face"), 0),
            "joinc": 2 * (max(l * w, l * h, w * h) if calc.get("most") else min(l * w, l * h, w * h)),
        }[kind]
    elif kind in ("cube_sum", "cube"):
        a = calc["a"]
        want = a * 12 if kind == "cube_sum" else a * a * 6
    elif kind == "cube_back":
        want = calc["s"] // 12
        if calc["s"] % 12:
            return ["棱长总和不能被 12 整除"]
    elif kind in ("face_from", "edge_from"):
        face = calc["s"] // 6
        a = round(face ** 0.5)
        if calc["s"] % 6 or a * a != face:
            return ["表面积不是某个正方体的表面积"]
        want = face if kind == "face_from" else a
    elif kind in ("join2_less", "join2_new"):
        a = calc["a"]
        want = 2 * a * a if kind == "join2_less" else 10 * a * a
    else:
        return [f"未知题型 {kind}"]
    if fields != [str(want)]:
        errors.append(f"应为 {want}")
    unit = q.get("fields", [{}])[0].get("unit", "")
    area = kind not in ("sum", "back_h", "cube_sum", "cube_back", "edge_from")
    if unit != (f"平方{u}" if area else u):
        errors.append("单位不一致")
    if q.get("figure") == "cuboid-box":
        b = q.get("box", {})
        if kind == "cube":
            if (b.get("l"), b.get("w"), b.get("h")) != (calc["a"],) * 3 or not b.get("cube"):
                errors.append("配图和正方体不一致")
        elif box is None or (b.get("l"), b.get("w"), b.get("h")) != (box["l"], box["w"], box["h"]) or b.get("unit") != u:
            errors.append("配图和长方体不一致")
    elif kind not in ("join2_less", "join2_new", "face_from", "edge_from", "cube_back", "cube_sum") and box:
        nums = [box["l"], box["w"]] + ([] if kind == "back_h" else [box["h"]])
        if not all(f"{v} {u}" in q["prompt"] for v in nums):
            errors.append("题干里没有长、宽、高")
    if str(want) not in q.get("explanation", ""):
        errors.append("解析里没有答案")
    return errors


from fractions import Fraction as fracadd_F
from math import gcd as fracadd_gcd

FRACADD_TOKEN = re.compile(r"\s*(?:(\d+)又(\d+)/(\d+)|(\d+)/(\d+)|(\d+\.\d+)|(\d+)|([+−()]))")
FRACADD_LAWS = {"comm": "加法交换律", "assoc": "加法结合律", "sub2": "连减的性质"}


def fracadd_eval(expr):
    """Evaluate the bank's expression syntax: fractions a/b and 2又1/3, decimals, integers, + −, parentheses."""
    toks, pos = [], 0
    expr = expr.strip()
    while pos < len(expr):
        m = FRACADD_TOKEN.match(expr, pos)
        if not m or m.end() == pos:
            raise ValueError(f"看不懂的算式：{expr}")
        g = m.groups()
        if g[0]:
            toks.append(fracadd_F(int(g[0])) + fracadd_F(int(g[1]), int(g[2])))
        elif g[3]:
            toks.append(fracadd_F(int(g[3]), int(g[4])))
        elif g[5]:
            toks.append(fracadd_F(g[5]))
        elif g[6]:
            toks.append(fracadd_F(int(g[6])))
        else:
            toks.append(g[7])
        pos = m.end()
    i = 0

    def sum_():
        nonlocal i
        v = atom()
        while i < len(toks) and toks[i] in ("+", "−"):
            op = toks[i]
            i += 1
            w = atom()
            v = v + w if op == "+" else v - w
        return v

    def atom():
        nonlocal i
        t = toks[i]
        i += 1
        if t == "(":
            v = sum_()
            if toks[i] != ")":
                raise ValueError("括号不配对")
            i += 1
            return v
        if isinstance(t, str):
            raise ValueError(f"算式格式不对：{expr}")
        return t

    v = sum_()
    if i != len(toks):
        raise ValueError(f"算式没有算完：{expr}")
    return v


def fracadd_text(x):
    """Fraction → '5' | '3/4' | '1又2/7' (the bank's answer spelling)."""
    x = fracadd_F(x)
    if x.denominator == 1:
        return str(x.numerator)
    w, r = divmod(x.numerator, x.denominator)
    return f"{w}又{r}/{x.denominator}" if w else f"{r}/{x.denominator}"


def fracadd_field_ok(f, value):
    want = fracadd_text(value)
    if f.get("answer") != want:
        return f"答案应为 {want}"
    if bool(f.get("frac")) != ("/" in want):
        return "分数答案要用分数框，整数答案用普通框"
    return ""


def fracadd_terms(expr):
    return re.findall(r"\d+/\d+|\d+\.\d+", expr)


def check_fracadd(q):
    """分数加减法: every answer is recomputed with Fraction from the structured fields."""
    errors = []
    mode, calc = q.get("mode"), q.get("calc", {})
    if mode == "fracsum":
        a, b, op, c, d = q["a"], q["b"], q["op"], q["c"], q["d"]
        if op not in ("+", "−") or b == d or not (0 < a < b <= 24 and 0 < c < d <= 24):
            errors.append("通分题要两个分母不同、分母不超过 24 的真分数")
        if fracadd_gcd(a, b) > 1 or fracadd_gcd(c, d) > 1:
            errors.append("题里的分数要是最简分数")
        L = b * d // fracadd_gcd(b, d)
        n1, n2 = a * L // b, c * L // d
        raw = n1 + n2 if op == "+" else n1 - n2
        v = fracadd_F(raw, L)
        if not (0 < v < 1):
            errors.append("得数应是真分数")
        chips = q["chips"]
        if L not in chips or len(set(chips)) != len(chips) or not (3 <= len(chips) <= 4):
            errors.append(f"公分母选项要有 3～4 个不同的数，并含最小公倍数 {L}")
        if any(x == L for x in chips if x % b == 0 and x % d == 0 and x < L):
            errors.append("选项里有比最小公倍数还小的公倍数")
        expr = f"{a}/{b} {op} {c}/{d}"
        if q["answer"] != fracadd_text(v):
            errors.append(f"得数应为 {fracadd_text(v)}")
        want = f"{expr} ＝ {n1}/{L} {op} {n2}/{L} ＝ {raw}/{L}" + (f" ＝ {fracadd_text(v)}" if v.denominator != L else "")
        if q.get("answerText") != want:
            errors.append(f"answerText 应为 {want}")
        if expr not in q["prompt"]:
            errors.append("题干里没有算式")
        return errors
    if mode in ("fracfill", "fill"):
        for f in q["fields"]:
            if f.get("frac"):
                v = fracadd_eval(f["answer"]) if re.fullmatch(r"(\d+又)?\d+/\d+", str(f["answer"])) else None
                if v is None or v.denominator == 1 or fracadd_text(v) != f["answer"]:
                    errors.append(f"分数答案不是最简分数：{f['answer']}")
            elif not re.fullmatch(r"\d+(\.\d+)?", str(f.get("answer"))):
                errors.append(f"答案不是数：{f.get('answer')}")
    kind = calc.get("kind")
    if kind in ("expr", "story"):
        expr = calc["expr"]
        val = fracadd_eval(expr)
        unit = q["fields"][0].get("unit", "")
        e = fracadd_field_ok(q["fields"][0], val)
        if e:
            errors.append(e)
        if q.get("answerText") != f"{expr} ＝ {fracadd_text(val)}{unit}":
            errors.append("answerText 和得数不一致")
        if val <= 0:
            errors.append("得数应大于 0")
        dens = [fracadd_F(t).denominator for t in fracadd_terms(expr) if "/" in t]
        if any(x > 24 for x in dens):
            errors.append("分母不超过 24")
        if kind == "expr":
            if expr not in q["prompt"]:
                errors.append("题干里没有算式")
            pair = calc.get("pair")
            if pair:
                together = f"{pair[0]} − {pair[1]}" if "− (" in expr else f"{pair[0]} + {pair[1]}"
                if fracadd_F(pair[0]).denominator != fracadd_F(pair[1]).denominator or any(p not in expr for p in pair):
                    errors.append("简便计算要先算的两个分数应同分母")
                elif "− (" not in expr and fracadd_eval(together).denominator != 1:
                    errors.append("简便计算的两个分数要能凑成整数")
            if q["category"] == "same" and len(set(dens)) != 1:
                errors.append("同分母题的分母要相同")
        else:
            nums = calc["nums"]
            if sorted(fracadd_terms(expr)) != sorted(nums) or any(n not in q["prompt"] for n in nums):
                errors.append("应用题的数和题干不一致")
    elif kind == "todec":
        fr = calc["frac"]
        if fr not in q["prompt"] or fracadd_F(q["fields"][0]["answer"]) != fracadd_eval(fr):
            errors.append(f"{fr} 化成小数算错了")
        if q.get("answerText") != f"{fr} ＝ {q['fields'][0]['answer']}":
            errors.append("answerText 和得数不一致")
    elif kind == "tofrac":
        dec = calc["dec"]
        e = fracadd_field_ok(q["fields"][0], fracadd_F(dec))
        if e or dec not in q["prompt"]:
            errors.append(e or "题干里没有小数")
        if q.get("answerText") != f"{dec} ＝ {fracadd_text(fracadd_F(dec))}":
            errors.append("answerText 和得数不一致")
    elif kind == "law":
        eq = calc["eq"]
        left, right = eq.split(" ＝ ")
        if fracadd_eval(left) != fracadd_eval(right):
            errors.append("等式两边不相等")
        if q["answer"] != FRACADD_LAWS.get(calc["pattern"]):
            errors.append(f"用的是{FRACADD_LAWS.get(calc['pattern'])}")
        pat = calc["pattern"]
        lt, rt = fracadd_terms(left), fracadd_terms(right)
        if pat == "comm" and not (sorted(lt) == sorted(rt) and lt != rt and "(" not in eq):
            errors.append("交换律应是只换加数位置")
        if pat == "assoc" and not (lt == rt and "(" in left and "(" in right):
            errors.append("结合律应是加数位置不变、改变括号")
        if pat == "sub2" and not (lt == rt and "(" in right and "+" in right):
            errors.append("连减的性质应是 a − b − c ＝ a − (b + c)")
        if eq not in q["prompt"]:
            errors.append("题干里没有等式")
    elif kind == "easier":
        expr = calc["expr"]
        val = fracadd_eval(expr)
        if any(fracadd_eval(o) != val for o in q["options"]):
            errors.append("每个选项都应和原式相等")
        good = [o for o in q["options"]
                if (m := re.search(r"\(([^()]*)\)", o)) and fracadd_eval(m.group(1)).denominator == 1]
        if good != [q["answer"]]:
            errors.append("应正好有一个选项先把能凑成整数的两个分数加在一起")
        if expr not in q["prompt"]:
            errors.append("题干里没有算式")
    elif kind == "rate":
        L, f = calc["L"], fracadd_F(calc["f"])
        part = L * f
        want = "一样多" if part == f else ("第二根" if part > f else "第一根")
        if q["answer"] != want:
            errors.append(f"答案应为 {want}")
        if f"都长 {L} 米" not in q["prompt"] or q["prompt"].count(calc["f"]) != 2:
            errors.append("题干和数据不一致")
    elif mode is None:
        errors.append("选择题缺少 calc")
    return errors


from fractions import Fraction as ratio_F

RATIO_SIGN = "∶"
RATIO_REL = ["成正比例", "成反比例", "不成比例"]
RATIO_FACTS = {
    "表示两个比相等的式子叫做（　）。": "比例",
    "比有两项，比例有（　）项。": "四",
    "比的基本性质可以用来（　）。": "化简比",
    "比例的基本性质可以用来（　）。": "解比例",
    "比例的基本性质是（　）。": "两个外项的积等于两个内项的积",
    "比表示两个数（　）的关系。": "相除",
}
RATIO_LIFE = {
    "速度一定，路程和时间": 0, "路程一定，速度和时间": 1, "单价一定，总价和数量": 0, "总价一定，单价和数量": 1,
    "工作总量一定，工作效率和工作时间": 1, "工作效率一定，工作总量和工作时间": 0, "圆的周长和它的直径": 0,
    "正方形的面积和它的边长": 2, "长方形的面积一定，它的长和宽": 1, "一个人的年龄和身高": 2,
    "全班人数一定，出勤人数和缺勤人数": 2, "正方形的周长和它的边长": 0, "y＝5x，y 和 x": 0, "x×y＝18，x 和 y": 1,
    "y＝x＋3，y 和 x": 2, "圆的面积和它的半径": 2,
}


def ratio_text(t):
    return f"{t[0]}{RATIO_SIGN}{t[1]}＝{t[2]}{RATIO_SIGN}{t[3]}"


def ratio_num(x):
    x = ratio_F(x)
    if x.denominator == 1:
        return str(x.numerator)
    s = f"{float(x):.6f}".rstrip("0")
    return s if ratio_F(s) == x else None


def ratio_solve(terms):
    """terms: 4 strings, one "x"; returns x as Fraction."""
    xi = terms.index("x")
    f = [ratio_F(t) if t != "x" else None for t in terms]
    js = (1, 2) if xi in (0, 3) else (0, 3)
    return f[js[0]] * f[js[1]] / f[3 - xi]


def ratio_pairs(text):
    m = re.fullmatch(rf"(\d+){RATIO_SIGN}(\d+) 和 (\d+){RATIO_SIGN}(\d+)", str(text))
    return [int(v) for v in m.groups()] if m else None


def ratio_cards(q):
    errors = []
    if q.get("kind") == "cards":
        cards, sol = q.get("cards"), q.get("sol")
        if not (isinstance(cards, list) and 4 <= len(cards) <= 6 and all(isinstance(c, int) and c > 0 for c in cards)):
            return ["cards 要是 4—6 个正整数"]
        if len(set(cards)) != len(cards):
            errors.append("卡片上的数不能重复")
        if not (isinstance(sol, list) and len(sol) == 4 and len(set(sol)) == 4 and all(0 <= i < len(cards) for i in sol)):
            return errors + ["sol 要是 4 个不同的卡片序号"]
        a, b, c, d = (cards[i] for i in sol)
        if a * d != b * c:
            errors.append("sol 组成的不是比例")
        text = f"例如 {ratio_text((a, b, c, d))}（{a}×{d}＝{b}×{c}＝{a * d}）"
        if q.get("answerText") != text:
            errors.append(f"answerText 应为 {text}")
        n = len(cards)
        if (f"这 {n} 张卡片" not in q["prompt"]):
            errors.append("题干里卡片张数不对")
    elif q.get("kind") == "solve":
        terms, xi = q.get("terms"), q.get("x")
        if not (isinstance(terms, list) and len(terms) == 4 and terms.count("x") == 1 and terms.index("x") == xi):
            return ["terms 要有 4 项，其中正好一项是 x（下标 x）"]
        if not all(t == "x" or re.fullmatch(r"\d+", t) for t in terms):
            errors.append("动手解比例只用整数项")
        ans = ratio_solve(terms)
        if ans.denominator != 1 or str(ans) != q.get("answer"):
            errors.append(f"答案应为 {ans}（要是整数）")
        if q.get("answerText") != f"x＝{ans}":
            errors.append("answerText 不对")
        if ratio_text(terms) not in q["prompt"]:
            errors.append("题干和 terms 对不上")
    else:
        errors.append(f"未知的 kind {q.get('kind')}")
    return errors


def check_ratio(q):
    """比例配对: every answer is recomputed from the terms in the question."""
    if q.get("mode") == "propcards":
        return ratio_cards(q)
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    p = q.get("prompt", "")
    if kind == "canform":
        good = [o for o in q["options"] if (lambda v: v and v[0] * v[3] == v[1] * v[2])(ratio_pairs(o))]
        if any(ratio_pairs(o) is None for o in q["options"]):
            errors.append("选项格式不对")
        if good != [q["answer"]]:
            errors.append(f"能组成比例的选项应正好一个，现在是 {good}")
    elif kind == "terms":
        a, b, c, d = calc["t"]
        if a * d != b * c or ratio_text((a, b, c, d)) not in p:
            errors.append("题干里的比例不对")
        want = f"{a} 和 {d}" if calc["which"] == "外项" else f"{b} 和 {c}"
        if q["answer"] != want or calc["which"] not in p:
            errors.append(f"答案应为 {want}")
        if len(set(q["options"])) != len(q["options"]):
            errors.append("选项重复")
    elif kind == "fromprod":
        a, b, c, d = calc["t"]
        if a * d != b * c:
            errors.append("乘法等式不成立")
        if f"{a}×{d}＝{b}×{c}" not in p or fields != [str(d)]:
            errors.append(f"答案应为 {d}")
    elif kind == "fact":
        if RATIO_FACTS.get(p) != q["answer"]:
            errors.append("概念题答案和 RATIO_FACTS 对不上")
    elif kind == "solve":
        terms = calc["terms"]
        ans = ratio_solve(terms)
        s = ratio_num(ans)
        if s is None or fields != [s]:
            errors.append(f"x 应为 {ans}")
        if f"解比例：{ratio_text(terms)}" != p:
            errors.append("题干和 terms 对不上")
        if not q.get("decimal"):
            errors.append("解比例题要开小数点键")
    elif kind == "table":
        xs, ys = calc["xs"], calc["ys"]
        tb = q.get("table", {})
        if tb.get("xs") != xs or tb.get("ys") != ys or q.get("figure") != "ratio-table":
            errors.append("配图表格和 calc 对不上")
        quot = {ratio_F(y, x) for x, y in zip(xs, ys)}
        prod = {x * y for x, y in zip(xs, ys)}
        rel = 0 if len(quot) == 1 else 1 if len(prod) == 1 else 2
        if q["answer"] != RATIO_REL[rel]:
            errors.append(f"答案应为 {RATIO_REL[rel]}")
    elif kind == "life":
        key = p.removesuffix("（　）。")
        if key not in RATIO_LIFE or q["answer"] != RATIO_REL[RATIO_LIFE[key]]:
            errors.append("生活中的量答案和 RATIO_LIFE 对不上")
    elif kind == "direct":
        a1, b1, a2 = calc["a1"], calc["b1"], calc["a2"]
        want = ratio_F(b1, a1) * a2
        if want.denominator != 1 or fields != [str(want)]:
            errors.append(f"答案应为 {want}")
        if not all(str(v) in p for v in (a1, b1, a2)):
            errors.append("题干里的数和 calc 对不上")
    elif kind == "inverse":
        a1, b1, a2 = calc["a1"], calc["b1"], calc["a2"]
        want = ratio_F(a1 * b1, a2)
        if want.denominator != 1 or fields != [str(want)]:
            errors.append(f"答案应为 {want}")
        if not all(str(v) in p for v in (a1, b1, a2)):
            errors.append("题干里的数和 calc 对不上")
    elif kind == "gear":
        fr, bk, t = calc["front"], calc["back"], calc["turns"]
        want = ratio_F(fr * t, bk)
        if want.denominator != 1 or fields != [str(want)]:
            errors.append(f"答案应为 {want}")
        if f"{fr} 个齿" not in p or f"{bk} 个齿" not in p or (t > 1 and f"转 {t} 圈" not in p):
            errors.append("题干里的数和 calc 对不上")
    elif kind == "ride":
        fr, bk, w = calc["front"], calc["back"], calc["wheel"]
        want = ratio_num(ratio_F(w) * ratio_F(fr, bk))
        if fields != [want]:
            errors.append(f"答案应为 {want}")
        if f"周长是 {w} 米" not in p or f"{fr} 个齿" not in p or f"{bk} 个齿" not in p:
            errors.append("题干里的数和 calc 对不上")
    else:
        errors.append(f"未知的 calc.kind {kind}")
    return errors


CYLINDER_PI = Decimal("3.14")
CYLINDER_FACTS = {"faces": "3", "bases": "完全相同的两个圆", "curved": "曲面", "heights": "无数", "equal": "所有的高长度都相等",
                  "height": "两个底面", "along": "长方形（或正方形）", "slant": "平行四边形", "square": "底面周长和高相等",
                  "length": "底面周长", "width": "高"}
CYLINDER_WHICH = {"pipe": "只算侧面积", "chimney": "只算侧面积", "bucket": "侧面积＋1 个底面积", "can": "侧面积＋2 个底面积"}


def cylinder_num(x):
    x = Decimal(str(x))
    if x == x.to_integral_value():
        return str(int(x))
    return format(x.normalize(), "f")


def cylinder_given(g, v):
    return f"底面半径 {v} 厘米" if g == "r" else f"底面直径 {v} 厘米"


def check_cylinder(q):
    """圆柱小工厂: every answer is recomputed with π＝3.14 (Decimal) from the sizes stored in the question."""
    errors = []
    P = CYLINDER_PI
    mode = q.get("mode")
    p = q.get("prompt", "")
    if mode == "unroll":
        ask, g, v, h = q.get("ask"), q.get("given"), q.get("value"), q.get("h")
        if ask not in ("side", "total", "open") or g not in ("r", "d") or not isinstance(v, int) or not isinstance(h, int):
            return ["unroll 的 ask/given/value/h 不对"]
        r = Decimal(v) if g == "r" else Decimal(v) / 2
        C = 2 * P * r
        side, base = C * h, P * r * r
        area = side + (2 * base if ask == "total" else base if ask == "open" else 0)
        if q.get("C") != cylinder_num(C):
            errors.append(f"C 应为 {cylinder_num(C)}")
        if q.get("area") != cylinder_num(area):
            errors.append(f"area 应为 {cylinder_num(area)}")
        if area != area.quantize(Decimal("0.01")):
            errors.append("面积超过两位小数")
        if C == h:
            errors.append("长和宽相同，看不出长宽")
        if f"{cylinder_given(g, v)}，高 {h} 厘米" not in p:
            errors.append("题干和半径/直径、高不一致")
        if (ask == "side") != ("侧面积" in p) or (ask == "total") != ("表面积" in p) or (ask == "open") != ("材料" in p):
            errors.append("题干问的和 ask 不一致")
        text = q.get("answerText", "")
        if not text.startswith(f"长＝底面周长 ") or f"＝{cylinder_num(C)} 厘米，宽＝高 {h} 厘米" not in text or not text.endswith(f"{cylinder_num(area)} 平方厘米"):
            errors.append("answerText 和长、宽、面积不一致")
        # wrong answers the diagnosis relies on must not coincide with the right one
        if ask != "side" and len({side, side + base, side + 2 * base}) < 3:
            errors.append("侧面积、加 1 个底、加 2 个底有相同的")
        return errors
    if mode not in (None, "fill"):
        return [f"未知 mode {mode}"]
    calc = q.get("calc", {})
    k = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    funits = [f.get("unit") for f in q.get("fields", [])]
    got = q.get("answer")

    def want_fill(value, unit):
        value = Decimal(value)
        if value != value.quantize(Decimal("0.01")):
            errors.append("答案超过两位小数")
        if fields != [cylinder_num(value)] or funits != [unit]:
            errors.append(f"答案应为 {cylinder_num(value)} {unit}")

    def rad(g, v):
        return Decimal(v) if g == "r" else Decimal(v) / 2

    if k in ("side", "total", "vol"):
        g, v, h = calc["given"], calc["value"], calc["h"]
        r = rad(g, v)
        if k == "side":
            want_fill(2 * P * r * h, "平方厘米")
        elif k == "total":
            want_fill(2 * P * r * h + 2 * P * r * r, "平方厘米")
        else:
            want_fill(P * r * r * h, "立方厘米")
        if f"{cylinder_given(g, v)}，高 {h} 厘米" not in p:
            errors.append("题干和数据不一致")
        if q.get("shape") != {"given": g, "value": v, "h": h} or q.get("figure") != "cylinder-shape":
            errors.append("配图数据和题目不一致")
    elif k == "sidec":
        C, h = Decimal(calc["C"]), calc["h"]
        want_fill(C * h, "平方厘米")
        if f"底面周长是 {calc['C']} 厘米，高 {h} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "findc":
        side, h = Decimal(calc["side"]), calc["h"]
        want_fill(side / h, "厘米")
        if f"侧面积是 {calc['side']} 平方厘米，高 {h} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "findh":
        side, C = Decimal(calc["side"]), Decimal(calc["C"])
        want_fill(side / C, "厘米")
        if side % C:
            errors.append("高不是整数")
        if f"侧面积是 {calc['side']} 平方厘米，底面周长 {calc['C']} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "square":
        g, v = calc["given"], calc["value"]
        want_fill(2 * P * rad(g, v), "厘米")
        if cylinder_given(g, v) not in p or "正方形" not in p:
            errors.append("题干和数据不一致")
    elif k == "roll":
        L, W = Decimal(calc["L"]), calc["W"]
        want_fill(L / P / 2, "厘米")
        if f"长 {calc['L']} 厘米、宽 {W} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "match":
        L, r = Decimal(calc["L"]), calc["r"]
        if L / P / 2 != r or got != f"半径 {r} 厘米的圆" or f"长 {calc['L']} 厘米" not in p:
            errors.append(f"应选半径 {cylinder_num(L / P / 2)} 厘米的圆")
        if any(o != got and Decimal(o.split(" ")[1]) == L / P / 2 for o in q.get("options", [])):
            errors.append("选项里有两个对的")
    elif k == "open":
        g, v, h, unit = calc["given"], calc["value"], calc["h"], calc["unit"]
        r = rad(g, v)
        want_fill(2 * P * r * h + P * r * r, "平方" + unit)
        if f"{cylinder_given(g, v).replace('厘米', unit)}，高 {h} {unit}" not in p or "无盖" not in p:
            errors.append("题干和数据不一致")
    elif k == "pipe":
        d, ln = calc["d"], calc["len"]
        want_fill(P * d * ln, "平方分米")
        if f"底面直径 {d} 分米，长 {ln} 分米" not in p:
            errors.append("题干和数据不一致")
    elif k == "roller":
        d, w, n = calc["d"], calc["w"], calc["n"]
        want_fill(P * d * w * n, "平方米")
        turn = "滚动一周" if n == 1 else f"滚动 {n} 周"
        if f"直径 {d} 米，宽 {w} 米。前轮{turn}" not in p:
            errors.append("题干和数据不一致")
    elif k == "label":
        d, h = calc["d"], calc["h"]
        want_fill(P * d * h, "平方厘米")
        if f"底面直径 {d} 厘米、高 {h} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "paint":
        r, h, n = calc["r"], calc["h"], calc["n"]
        want_fill(2 * P * r * h * n, "平方分米")
        if f"{n} 根圆柱形柱子，底面半径 {r} 分米，高 {h} 分米" not in p:
            errors.append("题干和数据不一致")
    elif k == "which":
        if got != CYLINDER_WHICH.get(calc.get("key")):
            errors.append(f"答案应为 {CYLINDER_WHICH.get(calc.get('key'))}")
    elif k == "sh":
        s, h = Decimal(calc["s"]), calc["h"]
        want_fill(s * h, "立方厘米")
        if f"底面积是 {calc['s']} 平方厘米，高 {h} 厘米" not in p:
            errors.append("题干和数据不一致")
    elif k == "volc":
        C, h = Decimal(calc["C"]), calc["h"]
        r = C / P / 2
        want_fill(P * r * r * h, "立方厘米")
        if r != r.to_integral_value() or f"底面周长是 {calc['C']} 厘米，高 {h} 厘米" not in p:
            errors.append("题干和数据不一致（半径要是整数）")
    elif k == "litre":
        r, h = calc["r"], calc["h"]
        want_fill(P * r * r * h, "升")
        if f"底面半径 {r} 分米、高 {h} 分米" not in p:
            errors.append("题干和数据不一致")
    elif k == "fact":
        if got != CYLINDER_FACTS.get(calc.get("key")):
            errors.append(f"答案应为 {CYLINDER_FACTS.get(calc.get('key'))}")
    else:
        errors.append(f"未知 calc.kind {k}")
    if mode is None and got not in q.get("options", []):
        errors.append("答案不在选项里")
    if mode == "fill" and q.get("answerText") and not all(a in q["answerText"] for a in fields):
        errors.append("answerText 和填空答案不一致")
    if mode == "fill" and not q.get("decimal"):
        errors.append("计算题都要打开小数点键（decimal），免得键盘泄露答案")
    return errors


JOURNEY_FACTS = {
    "两人从两地同时出发，相向而行，最后碰面。这是什么问题？": "相遇问题",
    "两人同向而行，慢的在前面，快的在后面，过一会儿快的赶上了慢的。这是什么问题？": "追及问题",
    "相遇路程等于什么？": "速度和×相遇时间",
    "追及距离等于什么？": "速度差×追及时间",
    "相遇时间等于什么？": "相遇路程÷速度和",
    "追及时间等于什么？": "追及距离÷速度差",
    "顺水速度等于什么？": "静水速度＋水流速度",
    "逆水速度等于什么？": "静水速度－水流速度",
    "已知顺水速度和逆水速度，怎样求静水速度？": "（顺水速度＋逆水速度）÷2",
    "已知顺水速度和逆水速度，怎样求水流速度？": "（顺水速度－逆水速度）÷2",
}
JOURNEY_UNITS = {"分钟": ("米/分", "米"), "小时": ("千米/时", "千米")}


def journey_nums(text):
    return [int(x) for x in re.findall(r"\d+", text)]


def journey_track_text(q):
    kind, va, vb, t, D, tu, du = q["kind"], q["va"], q["vb"], q["t"], q["D"], q["tu"], q["du"]
    sign, c = ("＋", va + vb) if kind == "meet" else ("－", va - vb)
    word, tname = ("相遇", "相遇时间") if kind == "meet" else ("追上", "追及时间")
    text = (f"过 {t} {tu}{word}。每 1 {tu}{q['who']}的距离缩短 {va}{sign}{vb}＝{c}（{du}），"
            f"{tname}＝{D}÷{c}＝{t}（{tu}）")
    if q["ask"]:
        text += f"；{word}的地方离 A 点 {va}×{t}＝{va * t}（{du}）"
    return text + "。"


def check_journey(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    nums = journey_nums(q["prompt"])
    if q.get("mode") == "meettrack":
        va, vb, t, D = q.get("va"), q.get("vb"), q.get("t"), q.get("D")
        if not all(isinstance(x, int) and x > 0 for x in (va, vb, t, D)):
            return errors + ["va、vb、t、D 要是正整数"]
        if q.get("kind") not in ("meet", "chase"):
            return errors + ["kind 要是 meet 或 chase"]
        if q.get("tu") not in JOURNEY_UNITS or JOURNEY_UNITS[q["tu"]] != (q.get("vu"), q.get("du")):
            errors.append("时间、速度、路程单位不配套")
        c = va + vb if q["kind"] == "meet" else va - vb
        if c <= 0:
            errors.append("追及时快的要在后面（va > vb）")
        elif c * t != D:
            errors.append(f"D 应为 {c * t}")
        if not 2 <= t <= 9:
            errors.append("时间要在 2—9 之间（按钮按得过来）")
        if q["kind"] == "meet":
            if nums != [D, va, vb]:
                errors.append("题干里的数和题目数据不一致")
            if "相向" not in q["prompt"]:
                errors.append("相遇题要写相向而行")
        else:
            if nums != [D, va, vb] or "追上" not in q["prompt"]:
                errors.append("题干里的数和题目数据不一致")
        if not isinstance(q.get("ask"), bool):
            errors.append("ask 应为 true/false")
        elif q.get("answerText") != journey_track_text(q):
            errors.append(f"answerText 应为 {journey_track_text(q)}")
        for key in ("a", "b", "ae", "be", "who", "v"):
            if not q.get(key):
                errors.append(f"缺少 {key}")
        return errors
    if kind == "meet_time":
        want, given = calc["D"] // (calc["va"] + calc["vb"]), [calc["D"], calc["va"], calc["vb"]]
        if calc["D"] % (calc["va"] + calc["vb"]):
            errors.append("除不尽")
    elif kind == "meet_dist":
        want, given = (calc["va"] + calc["vb"]) * calc["t"], [calc["va"], calc["vb"], calc["t"]]
    elif kind == "meet_speed":
        want, given = calc["D"] // calc["t"] - calc["va"], [calc["D"], calc["t"], calc["va"]]
        if calc["D"] % calc["t"] or want <= 0:
            errors.append("速度和不是整数或另一人速度不为正")
    elif kind == "meet_left":
        want, given = calc["D"] - (calc["va"] + calc["vb"]) * calc["t"], [calc["D"], calc["va"], calc["vb"], calc["t"]]
        if want <= 0:
            errors.append("这时已经相遇了")
    elif kind == "chase_time":
        c = calc["va"] - calc["vb"]
        want, given = calc["D"] // c, [calc["D"], calc["va"], calc["vb"]]
        if c <= 0 or calc["D"] % c:
            errors.append("速度差不为正或除不尽")
    elif kind == "chase_gap":
        want, given = (calc["va"] - calc["vb"]) * calc["t"], [calc["va"], calc["vb"], calc["t"]]
    elif kind == "chase_speed":
        want, given = calc["vb"] + calc["D"] // calc["t"], [calc["D"], calc["t"], calc["vb"]]
        if calc["D"] % calc["t"]:
            errors.append("除不尽")
    elif kind == "ring":
        c = calc["va"] - calc["vb"]
        want, given = calc["L"] // c, [calc["L"], calc["va"], calc["vb"]]
        if c <= 0 or calc["L"] % c:
            errors.append("速度差不为正或除不尽")
    elif kind in ("down", "up", "down_time"):
        s, w = calc["still"], calc["cur"]
        if not 0 < w < s:
            errors.append("水流速度要比静水速度小")
        if kind == "down":
            want, given = s + w, [s, w]
        elif kind == "up":
            want, given = s - w, [s, w]
        else:
            want, given = calc["dist"] // (s + w), [s, w, calc["dist"]]
            if calc["dist"] % (s + w):
                errors.append("除不尽")
    elif kind in ("still", "cur"):
        d, u = calc["down"], calc["up"]
        if (d + u) % 2 or not d > u > 0:
            errors.append("顺水、逆水速度不合理")
        want, given = ((d + u) // 2 if kind == "still" else (d - u) // 2), [d, u]
    elif kind == "expr":
        kd, ask, D, va, vb, t = calc["type"], calc["ask"], calc["D"], calc["va"], calc["vb"], calc["t"]
        sign, c = ("＋", va + vb) if kd == "meet" else ("－", va - vb)
        if c * t != D or c <= 0:
            errors.append("题目数据不一致")
        right = f"{D}÷（{va}{sign}{vb}）" if ask == "time" else f"（{va}{sign}{vb}）×{t}"
        if q["answer"] != right:
            errors.append(f"应为 {right}")
        if len(set(q["options"])) != len(q["options"]):
            errors.append("选项重复")
        if ("相向" in q["prompt"]) != (kd == "meet"):
            errors.append("题干的方向和类型不一致")
        if ask == "time" and nums[:3] != [D, va, vb] or ask == "dist" and nums[:3] != [va, vb, t]:
            errors.append("题干里的数和题目数据不一致")
        return errors
    elif kind == "fact":
        if q["answer"] != JOURNEY_FACTS.get(q["prompt"]):
            errors.append(f"应为 {JOURNEY_FACTS.get(q['prompt'])}")
        return errors
    else:
        return errors + [f"未知的 calc.kind {kind}"]
    if fields != [str(want)]:
        errors.append(f"应为 {want}")
    if nums[:len(given)] != given and sorted(nums) != sorted(given):
        errors.append("题干里的数和题目数据不一致")
    if want <= 0:
        errors.append("答案要是正整数")
    s = q.get("scene")
    if s is not None:
        if q.get("figure") != "journey-map":
            errors.append("有 scene 却没有配图")
        if s.get("va") != calc.get("va") or s.get("vb") != calc.get("vb") or s.get("D") != calc.get("D"):
            errors.append("配图的数和题目数据不一致")
    return errors


PIGEON_FACTS = {
    "“总有一个抽屉至少放 2 个”是什么意思？": "放得最多的那个抽屉，不少于 2 个",
    "求“总有一个抽屉至少放几个”，为什么要先平均分？": "平均分时最多的抽屉放得最少，这是最不利的情况",
    "物体个数÷抽屉个数＝商……余数（余数不是 0），至少数是多少？": "商＋1",
    "物体个数正好是抽屉个数的倍数时，至少数是多少？": "商",
    "平均分后余下的物体，为什么要放进不同的抽屉？": "这样最多的抽屉放得最少",
    "“保证摸出 2 个同色的球”，要按哪种情况来想？": "运气最差的情况",
    "红、黄两种颜色的球，为什么摸 3 个就能保证有 2 个同色？": "前 2 个可能一红一黄，第 3 个不管什么颜色都能和其中一个同色",
    "把 10 本书放进 3 个抽屉，这里的“鸽巢”指的是什么？": "抽屉",
    "13 名同学中，为什么至少有 2 名同学在同一个月出生？": "一年只有 12 个月，13÷12＝1……1，1＋1＝2",
    "把 7 个苹果放进 3 个抽屉，哪种放法是最不利的（最多的抽屉放得最少）？": "3、2、2",
    "要保证摸出 3 个同色的球，运气最差时，每种颜色会先摸出几个？": "2 个",
    "把 5 只鸽子放进 5 个鸽巢，能保证有一个鸽巢至少有 2 只鸽子吗？": "不能，可能每个鸽巢正好 1 只",
}
PIGEON_COLORS = {"红": "🔴", "黄": "🟡", "蓝": "🔵", "绿": "🟢", "白": "⚪", "黑": "⚫", "紫": "🟣"}


def pigeon_ceil(m, n):
    return -(-m // n)


def pigeon_least_text(m, n, box, unit="个"):
    q, r = divmod(m, n)
    if r == 0:
        return f"{m}÷{n}＝{q}，正好平均分完，每个{box}放 {q} {unit}，总有一个{box}至少放 {q} {unit}。"
    return (f"{m}÷{n}＝{q}……{r}，先每个{box}放 {q} {unit}，余下的 {r} {unit}再放进不同的{box}，"
            f"总有一个{box}至少放 {q}＋1＝{q + 1} {unit}。")


def pigeon_draw_text(c, k):
    return (f"运气最差时，{c} 种颜色各摸出 {k - 1} 个，一共 {c * (k - 1)} 个，还没有 {k} 个同色；"
            f"再摸 1 个，不管是什么颜色，都有 {k} 个同色。至少摸 {c}×{k - 1}＋1＝{c * (k - 1) + 1} 个。")


def check_pigeon(q):
    errors = []
    calc = q.get("calc", {})
    kind = calc.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    nums = [int(x) for x in re.findall(r"\d+", q["prompt"])]
    if q.get("mode") == "worstcase":
        if q.get("kind") == "box":
            m, n = q.get("m"), q.get("n")
            if not (isinstance(n, int) and 2 <= n <= 5 and isinstance(m, int) and n < m <= 15):
                return errors + ["抽屉要 2—5 个、物体比抽屉多且不超过 15 个（一屏放得下）"]
            want = pigeon_ceil(m, n)
            if q.get("answer") != want or calc.get("kind") != "box":
                errors.append(f"answer 应为 {want}")
            if q.get("answerText") != pigeon_least_text(m, n, q.get("box", ""), q.get("unit", "")):
                errors.append("answerText 和平均分的算式不一致")
            if nums[:2] != [m, n]:
                errors.append("题干里的物体数、抽屉数和题目数据不一致")
            if not all(q.get(k) for k in ("emoji", "item", "unit", "box")) or q["box"] not in q["prompt"]:
                errors.append("缺少 emoji/item/unit/box 或题干没写出容器")
        elif q.get("kind") == "draw":
            cols, dots, k = q.get("colors") or [], q.get("dots") or [], q.get("k")
            c = len(cols)
            if not (2 <= c <= 5 and isinstance(k, int) and 2 <= k <= 5 and c * (k - 1) + 1 <= 13):
                return errors + ["颜色 2—5 种、同色 2—5 个、至少数不超过 13"]
            if dots != [PIGEON_COLORS.get(x) for x in cols] or len(set(cols)) != c:
                errors.append("颜色和彩球图标对不上")
            want = c * (k - 1) + 1
            if q.get("answer") != want or calc.get("kind") != "draw":
                errors.append(f"answer 应为 {want}")
            if q.get("answerText") != pigeon_draw_text(c, k):
                errors.append("answerText 和公式不一致")
            if nums[:2] != [c, k] or "、".join(cols) not in q["prompt"]:
                errors.append("题干里的颜色、同色个数和题目数据不一致")
        else:
            errors.append("worstcase 的 kind 应为 box 或 draw")
    elif kind in ("least", "leastpick", "group"):
        m, n = calc["m"], calc["n"]
        want = str(pigeon_ceil(m, n))
        got = fields if kind != "leastpick" else [q["answer"]]
        if got != [want]:
            errors.append(f"应为 {want}")
        if (nums[:1] != [m]) if kind == "group" else (nums[:2] != [m, n]):
            errors.append("题干里的数和题目数据不一致")
        if kind == "group":
            ok = {12: ("月" in q["prompt"] or "属相" in q["prompt"]), 7: "星期" in q["prompt"]}.get(n, False)
            if not ok:
                errors.append("鸽巢个数和情境（月份 12、属相 12、星期 7）不一致")
        if kind == "leastpick" and len(set(q["options"])) != len(q["options"]):
            errors.append("选项重复")
    elif kind == "objects":
        n, t = calc["n"], calc["t"]
        if fields != [str(n * (t - 1) + 1)] or nums[:2] != [n, t]:
            errors.append(f"应为 {n * (t - 1) + 1}")
    elif kind == "boxes":
        m, t = calc["m"], calc["t"]
        b = (m - 1) // (t - 1)
        if fields != [str(b)] or nums[:2] != [m, t]:
            errors.append(f"应为 {b}")
        if not (pigeon_ceil(m, b) >= t and pigeon_ceil(m, b + 1) < t):
            errors.append("鸽巢数不是刚好能保证的最大数")
    elif kind == "colors":
        c, k = calc["c"], calc["k"]
        if fields != [str(c * (k - 1) + 1)]:
            errors.append(f"应为 {c * (k - 1) + 1}")
        each = int(re.search(r"各 (\d+)", q["prompt"]).group(1))
        if nums[0] != c or each < k or f"保证有 {k} " not in q["prompt"]:
            errors.append("题干里的颜色数、每种个数、同色个数和题目数据不一致")
        if "、".join(list(PIGEON_COLORS)[:c]) not in q["prompt"]:
            errors.append("题干列出的颜色个数不对")
    elif kind == "limited":
        counts, k = calc["counts"], calc["k"]
        want = sum(min(x, k - 1) for x in counts) + 1
        if fields != [str(want)] or max(counts) < k:
            errors.append(f"应为 {want}")
        if nums != counts + [k]:
            errors.append("题干里的数和题目数据不一致")
    elif kind == "poker":
        k, joker = calc["k"], calc["joker"]
        want = 4 * (k - 1) + 1 + (2 if joker else 0)
        if fields != [str(want)]:
            errors.append(f"应为 {want}")
        if ("54 张" in q["prompt"]) != joker or nums[-1] != k:
            errors.append("题干的牌数或同花色张数和题目数据不一致")
    elif kind == "fact":
        if q["answer"] != PIGEON_FACTS.get(q["prompt"]):
            errors.append(f"应为 {PIGEON_FACTS.get(q['prompt'])}")
    elif kind == "say":
        m, n = calc["m"], calc["n"]
        want = f"总有一个鸽巢至少有 {pigeon_ceil(m, n)} 只"
        if q["answer"] != want or nums[:2] != [m, n]:
            errors.append(f"应为 {want}")
        for o in q["options"]:
            if o != want and o.startswith("总有一个鸽巢至少有") and int(re.findall(r"\d+", o)[0]) <= pigeon_ceil(m, n):
                errors.append(f"选项 {o} 也一定对")
    else:
        errors.append(f"未知的 calc.kind {kind}")
    if not q.get("mode") and q.get("answer") not in q.get("options", []):
        errors.append("答案不在选项里")
    return errors


DISCOUNT_CN = "零一二三四五六七八九"


def discount_fmt(x):
    from decimal import Decimal

    return format(Decimal(x).normalize(), "f")


def discount_zhe(p):
    """85 → 八五折 (p: percentage, multiple of 5, 10..95)."""
    return DISCOUNT_CN[p // 10] + ("五" if p % 10 else "") + "折"


def discount_cheng(p):
    """35 → 三成五 (p: percentage, multiple of 5)."""
    return (DISCOUNT_CN[p // 10] if p >= 10 else "零") + "成" + ("五" if p % 10 else "")


DISCOUNT_FACTS = {
    "“打八折”和下面哪种说法意思一样？": "比原价便宜 20%",
    "“今年的产量比去年增产三成”，是把哪个量看作单位“1”？": "去年的产量",
    "下面说法正确的是哪一个？": "降价三成就是打七折",
    "“出口额比去年增长了两成”，下面哪种理解是对的？": "增长的部分是去年的 20%",
    "税率指的是什么？": "应纳税额与各种收入的比率",
    "已知应纳税额和税率，求收入额，正确的是哪一个？": "收入额＝应纳税额÷税率",
    "下面哪一种的利息不用纳税？": "国债",
    "下面哪一种的利息也不用纳税？": "教育储蓄",
    "要缴利息税时，求税后利息，正确的是哪一个？": "本金×利率×存期×（1－利息税率）",
    "已知利息、本金和利率，求存期，正确的是哪一个？": "存期＝利息÷本金÷利率",
    "存款时，利息的多少和下面哪一项无关？": "存款人的年龄",
    "求利润率时，是把哪个量看作单位“1”？": "成本",
    "把 25 克盐放进 100 克水里，盐水的浓度是多少？": "20%",
    "往一杯糖水里再加一些水（糖不变），糖水的浓度会怎样？": "变低",
    "往一杯糖水里再加一些糖并完全溶解，糖水的浓度会怎样？": "变高",
    "溶质、溶剂和溶液的关系，正确的是哪一个？": "溶液＝溶质＋溶剂",
    "一件商品成本 100 元，按 120 元卖出。下面说法正确的是哪一个？": "利润率是 20%",
}


def check_discount(q):
    """折扣成数小账本: every answer is recomputed from q.calc with Decimal."""
    from decimal import Decimal as D
    from fractions import Fraction

    errors = []
    c = q.get("calc") or {}
    kind = c.get("kind")
    fields = [f["answer"] for f in q.get("fields", [])]
    fmt = discount_fmt
    prompt = q.get("prompt", "")

    def want_field(v, *must):
        v = D(v)
        if v != v.quantize(D("0.01")):
            errors.append(f"答案 {v} 超过两位小数")
        if fields != [fmt(v)]:
            errors.append(f"答案应为 {fmt(v)}，现在是 {fields}")
        if q.get("mode") == "fill" and not q.get("decimal"):
            errors.append("计算题要开小数点键（免得键盘泄露答案）")
        for m in must:
            if str(m) not in prompt:
                errors.append(f"题干里没有 {m}")

    def want_choice(a):
        if q.get("answer") != a:
            errors.append(f"答案应为 {a}")
        if a not in q.get("options", []):
            errors.append("选项里没有答案")

    if q.get("mode") == "pricetag":
        if kind == "tag" and q.get("kind") == "tag":
            orig, zhe, ask, g = q["orig"], q["zhe"], c["ask"], c["given"]
            if c.get("orig") != orig or f"原价 {orig} 元" not in prompt:
                errors.append("原价和题干不一致")
            if ask in ("off", "cheng"):
                want = 100 - g
                text = f"便宜 {g}%" if ask == "off" else f"降价{discount_cheng(g)}"
            elif ask == "pct":
                want, text = g, f"原价的 {g}%"
            elif ask == "cheap":
                want = (D(orig) - D(g)) / orig * 100
                text = f"便宜 {g} 元"
            elif ask == "frac":
                want = Fraction(g) * 100
                text = f"原价的 {g}"
            else:
                want, text = None, "?"
                errors.append(f"未知的改价签要求：{ask}")
            if want is not None and (want != zhe or text not in prompt):
                errors.append(f"要求“{text}”应打 {want}% 的折扣")
            if not (isinstance(zhe, int) and 10 <= zhe <= 95 and zhe % 5 == 0):
                errors.append("折扣要是 10—95 之间 5 的倍数")
            now = D(orig) * zhe / 100
            if q.get("answer") != fmt(now) or now != now.quantize(D("0.01")):
                errors.append(f"现价应为 {fmt(now)}")
            if q.get("answerText") != f"{discount_zhe(zhe)}，现价 {fmt(now)} 元":
                errors.append("answerText 和折扣、现价不一致")
        elif kind == "cheng" and q.get("kind") == "cheng":
            n, base = c["delta"], q["base"]
            up = c["verb"] in ("增产", "增加")
            if (n > 0) != up or not (1 <= abs(n) <= 5):
                errors.append("增减方向和题干不一致")
            if f"{c['verb']}{discount_cheng(abs(n) * 10)}" not in prompt or f"是 {base} {q['unit']}" not in prompt:
                errors.append("题干里的成数或去年的数量不对")
            if q.get("count") != 10 + n:
                errors.append(f"今年应是 {10 + n} 格")
            now = D(base) * (10 + n) / 10
            if q.get("answer") != fmt(now) or now != now.quantize(D("0.01")):
                errors.append(f"今年应是 {fmt(now)}")
            if q.get("answerText") != f"今年是 {10 + n} 格（去年的 {(10 + n) * 10}%），{fmt(now)} {q['unit']}":
                errors.append("answerText 和格数不一致")
        else:
            errors.append("pricetag 题的 kind 和 calc 不一致")
    elif kind == "zhe2p":
        want_field(c["p"], discount_zhe(c["p"]))
    elif kind == "zhe2d":
        want_field(D(c["p"]) / 100, discount_zhe(c["p"]))
    elif kind == "cheng2p":
        want_field(c["p"], discount_cheng(c["p"]))
    elif kind == "chg2p":
        want_field(100 + c["p"], discount_cheng(abs(c["p"])))
        if ("减产" in prompt) != (c["p"] < 0):
            errors.append("增减方向和题干不一致")
    elif kind == "d2zhe":
        want_choice(discount_zhe(int(D(c["x"]) * 100)))
        if c["x"] not in prompt:
            errors.append("题干里没有这个小数")
    elif kind == "zhe2pc":
        want_choice(f"{c['p']}%")
    elif kind == "cheng2dc":
        want_choice(fmt(D(c["p"]) / 100))
    elif kind == "tax":
        want_field(D(c["income"]) * D(c["rate"]) / 100, c["income"], f"{c['rate']}%")
    elif kind == "taxinc":
        want_field(D(c["tax"]) / D(c["rate"]) * 100, c["tax"], f"{c['rate']}%")
    elif kind == "taxleft":
        want_field(D(c["income"]) * (100 - D(c["rate"])) / 100, c["income"], f"{c['rate']}%")
    elif kind == "taxover":
        want_field((D(c["income"]) - c["free"]) * D(c["rate"]) / 100, c["income"], f"超过 {c['free']} 元的部分", f"{c['rate']}%")
    elif kind == "taxcmp":
        ta, tb = [D(x) * D(r) / 100 for x, r in (c["a"], c["b"])]
        want_choice("甲店" if ta > tb else "乙店" if tb > ta else "一样多")
        if f"甲店收入 {c['a'][0]} 元，按 {c['a'][1]}%" not in prompt or f"乙店收入 {c['b'][0]} 元，按 {c['b'][1]}%" not in prompt:
            errors.append("题干和 calc 不一致")
    elif kind == "int":
        want_field(D(c["p"]) * D(c["r"]) / 100 * c["y"], c["p"], f"年利率 {c['r']}%", f"{c['y']} 年")
        if "利息税" in prompt and "不纳税" not in prompt:
            errors.append("要缴利息税的题不能用税前利息")
    elif kind == "aftertax":
        want_field(D(c["p"]) * D(c["r"]) / 100 * c["y"] * (100 - D(c["t"])) / 100, c["p"], f"年利率 {c['r']}%", f"{c['t']}% 缴纳利息税")
    elif kind == "takeall":
        i = D(c["p"]) * D(c["r"]) / 100 * c["y"] * (100 - D(c["t"])) / 100
        want_field(D(c["p"]) + i, c["p"], f"年利率 {c['r']}%", f"{c['t']}% 缴纳利息税")
    elif kind == "rate":
        want_field(D(c["i"]) / c["p"] / c["y"] * 100, c["p"], f"利息 {c['i']} 元", f"存期 {c['y']} 年")
    elif kind == "intcmp":
        (pa, ra, ya), (pb, rb, yb) = c["a"], c["b"]
        ia, ib = D(pa) * D(ra) / 100 * ya, D(pb) * D(rb) / 100 * yb
        want_choice(f"存 {ya} 年的" if ia > ib else f"存 {yb} 年的" if ib > ia else "一样多")
        if f"存 {ya} 年，年利率 {ra}%" not in prompt or f"存 {yb} 年，年利率 {rb}%" not in prompt:
            errors.append("题干和 calc 不一致")
    elif kind == "profit":
        want_field(c["sell"] - c["cost"], f"成本是 {c['cost']} 元", f"售价是 {c['sell']} 元")
    elif kind == "prate":
        want_field(D(c["sell"] - c["cost"]) / c["cost"] * 100, f"成本是 {c['cost']} 元", f"售价是 {c['sell']} 元")
    elif kind == "sellp":
        want_field(D(c["cost"]) * (100 + c["r"]) / 100, f"成本是 {c['cost']} 元", f"{c['r']}% 的利润率")
    elif kind == "conc":
        want_field(D(c["solute"]) / (c["solute"] + c["solvent"]) * 100, f"{c['solute']} 克", f"{c['solvent']} 克水")
    elif kind == "solute":
        want_field(D(c["total"]) * c["c"] / 100, f"{c['c']}%", f"{c['total']} 克")
    elif kind == "dilute":
        want_field(D(c["total"]) * c["c"] / 100 / (c["total"] + c["water"]) * 100, f"{c['c']}%", f"{c['total']} 克", f"加入 {c['water']} 克水")
    elif kind == "updown":
        after = D(c["orig"]) * (100 + c["up"]) / 100 * (100 - c["down"]) / 100
        want_choice("比原价低" if after < c["orig"] else "比原价高" if after > c["orig"] else "和原价一样")
        if f"涨价 {c['up']}%，再降价 {c['down']}%" not in prompt:
            errors.append("题干和 calc 不一致")
    elif kind == "fact":
        if q.get("mode") is not None:
            errors.append("概念题应是选择题")
        elif prompt not in DISCOUNT_FACTS:
            errors.append("概念题不在 DISCOUNT_FACTS 表里")
        else:
            want_choice(DISCOUNT_FACTS[prompt])
    else:
        errors.append(f"未知的 calc.kind：{kind}")
    if q.get("mode") is None and len(set(map(str, q.get("options", [])))) != len(q.get("options", [])):
        errors.append("选项有重复")
    if q.get("mode") == "fill" and not fields:
        errors.append("缺少填空")
    return errors


# 地图比例尺: recompute every answer from the question's own numbers (Decimal); concept questions from SCALE_KEYS.
from decimal import Decimal as _ScaleD

SCALE_CONV = {"千米": 100000, "米": 100}
SCALE_KEYS = {
    "def": "图上距离和实际距离", "nounit": "比例尺是一个比，没有单位", "unify": "把单位统一", "longer": "越长",
    "part": "放大比例尺", "linekind": "数值比例尺和线段比例尺",
    "perim": "3 倍", "same": "形状相同，大小不同", "shrinkarea": "四分之一",
}


def scale_d(x):
    return _ScaleD(str(x))


def scale_f(x):
    return format(scale_d(x).normalize(), "f")


def scale_fill_value(q):
    c = q["calc"]
    k = c["kind"]
    if k == "real":
        return scale_d(c["map"]) * c["n"] / SCALE_CONV[c["unit"]]
    if k == "map":
        return scale_d(c["real"]) * SCALE_CONV[c["unit"]] / c["n"]
    if k == "ratio":
        return scale_d(c["real"]) * SCALE_CONV[c["unit"]] / scale_d(c["map"])
    if k == "enlarge":
        return scale_d(c["map"]) * 10 / scale_d(c["real"])
    if k == "partreal":
        return scale_d(c["map"]) * 10 / c["k"]
    if k == "side":
        kn, kd = c["k"]
        return scale_d(c["a"]) * kn / kd
    if k == "areak":
        return scale_d(c["k"]) ** 2
    if k == "line2num":
        return scale_d(c["step"]) * SCALE_CONV[c["unit"]]
    if k == "linereal":
        return scale_d(c["map"]) * scale_d(c["step"])
    return None


def check_scale(q):
    errors = []
    c = q.get("calc", {})
    k = c.get("kind")
    mode = q.get("mode")
    if mode == "mapruler":
        ln, n, unit = scale_d(q["len"]), q["n"], q.get("unit")
        if unit not in SCALE_CONV:
            return ["单位只能是千米或米"]
        if ln * 2 != int(ln * 2) or not (_ScaleD("0.5") <= ln):
            errors.append("图上距离要是 0.5 厘米的倍数")
        if q.get("start", 0) + ln > 10:
            errors.append("线段超出了 10 厘米的尺子")
        real = ln * n / SCALE_CONV[unit]
        if scale_d(q["real"]) != real:
            errors.append(f"实际距离应为 {scale_f(real)} {unit}（{scale_f(ln)} 厘米×{n}）")
        if q.get("kind") == "measure":
            if q.get("start") not in (0, 1, 2):
                errors.append("起点刻度只用 0、1、2")
            if f"图上距离 {scale_f(ln)} 厘米" not in q["answerText"] or f"实际距离 {scale_f(real)} {unit}" not in q["answerText"]:
                errors.append("answerText 应写出图上距离和实际距离")
            if unit not in q["prompt"]:
                errors.append("题干要说明实际距离用什么单位")
        elif q.get("kind") == "draw":
            if q.get("start") != 0:
                errors.append("画一画从 0 刻度画起")
            if f"{scale_f(real)} {unit}" not in q["prompt"] or f"1∶{n}" not in q["prompt"]:
                errors.append("题干要写出实际距离和比例尺")
            if q["answerText"] != f"画 {scale_f(ln)} 厘米":
                errors.append("answerText 应为“画 … 厘米”")
        else:
            errors.append("mapruler 的 kind 只能是 measure 或 draw")
        if scale_f(real) not in q.get("explanation", ""):
            errors.append("解析里没有得数")
        return errors
    if mode == "fill":
        v = scale_fill_value(q)
        if v is None:
            return [f"未知的计算类型 {k}"]
        if v <= 0 or -v.normalize().as_tuple().exponent > 2:
            errors.append(f"得数 {v} 不合适（要大于 0、最多两位小数）")
        f = q["fields"][0]
        if scale_d(f["answer"]) != v:
            errors.append(f"答案应为 {scale_f(v)}，题库里是 {f['answer']}")
        if scale_f(v) not in q["explanation"]:
            errors.append("解析里没有得数")
        is_ratio = k in ("ratio", "line2num", "enlarge")
        if is_ratio and "∶" not in f.get("before", "") + f.get("unit", ""):
            errors.append("求比例尺的空要写成 1∶□ 或 □∶1")
        if not is_ratio and not q.get("decimal"):
            errors.append("长度计算题开小数点键（免得键盘泄露答案）")
        for key in ("map", "real", "n", "step"):
            if key in c and k not in ("line2num", "linereal") and scale_f(c[key]) not in q["prompt"]:
                errors.append(f"题干里没有 {c[key]}")
        if k in ("line2num", "linereal") and (q.get("figure") != "scale-line" or scale_d(q["fig"]["step"]) != scale_d(c["step"])):
            errors.append("线段比例尺题要配 scale-line 图，且每段长度一致")
        return errors
    ans = q.get("answer")
    if k == "meaning":
        x = scale_d(c["n"]) / SCALE_CONV[c["unit"]]
        want = f"图上 1 厘米表示实际 {scale_f(x)} {c['unit']}"
    elif k == "times":
        want = f"{c['n']} 倍"
    elif k == "bigger":
        if not c["big"] < c["small"]:
            errors.append("后项小的比例尺才大")
        want = f"1∶{c['big']}"
    elif k == "which":
        hits = [s for s, kind in c["list"] if kind == c["want"]]
        if len(hits) != 1:
            errors.append("选项里应只有一个符合要求的比例尺")
        for s, kind in c["list"]:
            a, b = (int(x) for x in s.split("∶"))
            if (kind == "up") != (a > b) or s not in q["options"]:
                errors.append(f"{s} 的分类不对")
        want = hits[0] if hits else None
    elif k == "key":
        want = SCALE_KEYS.get(c["key"])
    elif k == "line2num":
        want = f"1∶{scale_f(scale_d(c['step']) * SCALE_CONV[c['unit']])}"
    elif k == "pickzoom":
        kn, kd = c["k"]
        shapes = q["fig"]["shapes"]
        o = shapes[0]
        hits = [s["label"] for s in shapes[1:] if s["kind"] == o["kind"] and s["w"] * kd == o["w"] * kn and s["h"] * kd == o["h"] * kn]
        for s in shapes[1:]:
            if s["w"] * o["h"] == s["h"] * o["w"] and s["label"] not in hits:
                errors.append(f"图形 {s['label']} 和原图形状相同，会有两个答案")
        if len(hits) != 1:
            errors.append("应正好有一个图形是按比放大或缩小的")
        want = f"图形 {hits[0]}" if hits else None
    else:
        return [f"未知的题型 {k}"]
    if want is None or ans != want:
        errors.append(f"答案应为 {want}")
    return errors


# 圆锥倒沙子: every answer recomputed from the stored sizes (π = 3.14, Decimal); fact questions from CONE_FACTS.
from decimal import Decimal as _ConeD

CONE_PI = _ConeD("3.14")
CONE_FACTS = {
    "h1": "1", "hcyl": "无数", "hdef": "从顶点到底面圆心的距离", "base": "一个圆", "side": "曲面", "unfold": "扇形",
    "tri": "圆锥", "rect": "圆柱", "cutv": "三角形", "cuth": "圆",
    "eqh_s": "3 倍", "eqs_h": "3 倍", "cyl3": "3 倍", "less": "圆柱体积的⅔", "judge": "不对，要等底等高才对",
}


def cone_num(x):
    return format(_ConeD(str(x)).normalize(), "f")


def cone_base(s):
    return _ConeD(s["S"]) if "S" in s else CONE_PI * s["r"] ** 2


def cone_fill_value(c):
    D, P = _ConeD, CONE_PI
    k = c["kind"]
    if k == "rh":
        return [P * c["r"] ** 2 * c["h"] / 3]
    if k == "dh":
        return [P * (D(c["d"]) / 2) ** 2 * c["h"] / 3]
    if k == "ch":
        r = D(c["C"]) / P / 2
        return [P * r * r * c["h"] / 3]
    if k == "sh":
        return [D(c["s"]) * c["h"] / 3]
    if k == "height":
        return [3 * D(c["v"]) / c["s"]]
    if k == "pile":
        return [P * c["r"] ** 2 * D(c["h"]) / 3 * D(c["w"])]
    if k == "spin":
        return [c["other"], c["axis"]]
    if k == "cone_of":
        return [D(c["v"]) / 3]
    if k == "cyl_of":
        return [D(c["v"]) * 3]
    if k == "sum":
        return [D(c["t"]) / 4, D(c["t"]) * 3 / 4]
    if k == "diff":
        return [D(c["d"]) / 2, D(c["d"]) * 3 / 2]
    if k == "eqv_h":
        return [D(c["h"]) * 3]
    if k == "eqv_s":
        return [D(c["s"]) * 3]
    if k == "sink_v":
        return [P * c["R"] ** 2 * D(c["x"])]
    if k == "sink_rise":
        return [D(c["sc"]) * c["hc"] / 3 / c["s"]]
    if k == "melt":
        return [3 * D(c["s1"]) * c["h"] / c["s2"]]
    if k == "pourcyl":
        return [D(c["sc"]) * c["hc"] / 3 / c["sy"]]
    if k == "road":
        return [D(c["s"]) * D(c["h"]) / 3 / D(c["w"]) / D(c["t"])]
    raise KeyError(k)


def check_cone(q):
    errors = []
    mode = q.get("mode")
    p = q.get("prompt", "")
    if mode == "pour":
        cone, cyl, n, kind = q.get("cone", {}), q.get("cyl", {}), q.get("n"), q.get("kind")
        try:
            ratio = 3 * cone_base(cyl) * cyl["h"] / (cone_base(cone) * cone["h"])
        except (KeyError, TypeError, ZeroDivisionError):
            return ["pour 题缺圆锥或圆柱的尺寸"]
        if ratio != ratio.to_integral_value() or not 1 <= ratio <= 9:
            return [f"倒满的次数不是 1—9 的整数（{ratio}）"]
        if n != int(ratio):
            errors.append(f"n 应为 {int(ratio)}")
            n = int(ratio)
        if ("r" in cone) != ("r" in cyl):
            errors.append("圆锥和圆柱要用同一种底面标注（都用半径或都用底面积）")
        if q.get("stuff") not in ("沙子", "水", "米"):
            errors.append("stuff 只能是沙子、水或米")
        if max(cone["h"], cyl["h"]) > 16:
            errors.append("高太大，画不下")
        if kind == "fill":
            want = f"倒 {n} 次正好倒满"
        elif kind == "cone":
            V = q.get("vcyl")
            if "S" not in cyl or V != cyl["S"] * cyl["h"] or V % n:
                return errors + ["vcyl 应等于圆柱的底面积×高，且能被倒的次数整除"]
            want = f"倒 {n} 次正好倒满，圆锥形容器的容积是 {V}÷{n}＝{V // n} 立方厘米"
            if f"{V} 立方厘米" not in p:
                errors.append("题干里没有圆柱的容积")
        elif kind == "cyl":
            Vc = q.get("vcone")
            if "S" not in cone or 3 * Vc != cone["S"] * cone["h"]:
                return errors + ["vcone 应等于⅓×圆锥底面积×高"]
            want = f"倒 {n} 次正好倒满，圆柱形容器的容积是 {Vc}×{n}＝{Vc * n} 立方厘米"
            if f"{Vc} 立方厘米" not in p:
                errors.append("题干里没有圆锥的容积")
        else:
            return errors + [f"未知 kind {kind}"]
        if q.get("answerText") != want:
            errors.append(f"answerText 应为 {want}")
        if f"{n} 次" not in q.get("explanation", ""):
            errors.append("解析里没有倒的次数")
        return errors
    if mode == "fill":
        c = q.get("calc", {})
        try:
            want = [cone_num(v) for v in cone_fill_value(c)]
        except (KeyError, TypeError, ZeroDivisionError) as e:
            return [f"calc 不完整：{e}"]
        got = [f.get("answer") for f in q.get("fields", [])]
        if got != want:
            errors.append(f"答案应为 {want}")
        for v in want:
            d = _ConeD(v)
            if d != d.quantize(_ConeD("0.01")) or d <= 0:
                errors.append(f"答案 {v} 超过两位小数或不是正数")
        if any("." in v for v in want) and not q.get("decimal"):
            errors.append("小数答案要开小数点键")
        k = c.get("kind")
        need = {"rh": [c.get("r"), c.get("h")], "dh": [c.get("d"), c.get("h")], "ch": [c.get("C"), c.get("h")],
                "sh": [c.get("s"), c.get("h")], "height": [c.get("v"), c.get("s")], "pile": [c.get("r"), c.get("h"), c.get("w")],
                "spin": [c.get("axis"), c.get("other")], "cone_of": [c.get("v")], "cyl_of": [c.get("v")], "sum": [c.get("t")],
                "diff": [c.get("d")], "eqv_h": [c.get("h")], "eqv_s": [c.get("s")], "sink_v": [c.get("R"), c.get("x")],
                "sink_rise": [c.get("s"), c.get("sc"), c.get("hc")], "melt": [c.get("s1"), c.get("h"), c.get("s2")],
                "pourcyl": [c.get("sc"), c.get("hc"), c.get("sy")], "road": [c.get("s"), c.get("h"), c.get("w"), c.get("t")]}.get(k, [])
        for x in need:
            if f"{cone_num(x)} " not in p:
                errors.append(f"题干里没有数据 {x}")
        if k == "spin":
            if q.get("figure") != "cone-tri" or q.get("legs") != [c["axis"], c["other"]] or q.get("lay") not in ("v", "h"):
                errors.append("旋转题要配 cone-tri 图，legs＝[轴, 另一条直角边]")
            if f"以 {c['axis']} 厘米的直角边" not in p:
                errors.append("题干要说明绕哪条直角边旋转")
        text = "，".join(f"{f.get('before', '')} {f['answer']} {f.get('unit', '')}".strip() for f in q.get("fields", []))
        if q.get("answerText") != text:
            errors.append("answerText 和答案不一致")
        if want and want[-1] not in q.get("explanation", ""):
            errors.append("解析里没有答案")
        return errors
    if mode is not None:
        return [f"未知 mode {mode}"]
    c = q.get("calc", {})
    key = c.get("key")
    if c.get("kind") != "fact" or key not in CONE_FACTS:
        return ["选择题要有 calc.kind＝fact 和已知的 key"]
    if q.get("answer") != CONE_FACTS[key]:
        errors.append(f"答案应为 {CONE_FACTS[key]}")
    if len(set(map(str, q.get("options", [])))) != len(q.get("options", [])):
        errors.append("选项重复")
    return errors


MODE_CHECKS = {
    "outfit": check_outfit,
    "angles": check_angles,
    "odometer": check_odometer,
    "shop": check_shop,
    "decimals": check_decimals,
    "bignum": check_bignum,
    "cone": check_cone,
    "scale": check_scale,
    "discount": check_discount,
    "pigeon": check_pigeon,
    "journey": check_journey,
    "cylinder": check_cylinder,
    "ratio": check_ratio,
    "fracadd": check_fracadd,
    "cuboid": check_cuboid,
    "fracmean": check_fracmean,
    "volume": check_volume,
    "oddcoin": check_oddcoin,
    "gcdlcm": check_gcdlcm,
    "factors": check_factors,
    "triangle": check_triangle,
    "viewmove": check_viewmove,
    "decadd": check_decadd,
    "order4": check_order4,
    "average": check_average,
    "decsense": check_decsense,
    "laws": check_laws,
    "chicken": check_chicken,
    "symmove": check_symmove,
    "perim": check_perim,
    "div1": check_div1,
    "tally": check_tally,
    "decimal3": check_decimal3,
    "calendar": check_calendar,
    "cover": check_cover,
    "add10k": check_add10k,
    "approx": check_approx,
    "multdiv": check_multdiv,
    "abacus": check_abacus,
    "remain": check_remain,
    "clock": check_clock,
    "tangram": check_tangram,
    "rmb": check_rmb,
    "chart100": check_chart100,
    "vertical": check_vertical,
    "breakten": check_breakten,
    "partwhole": check_partwhole,
    "oral100": check_oral100,
    "fracdiv": check_fracdiv,
    "seats": check_seats,
    "negative": check_negative,
    "fracmul": check_fracmul,
    "circle": check_circle,
    "percent": check_percent,
    "solids": check_solids,
    "maketen": check_maketen,
    "teens": check_teens,
    "lineup": check_lineup,
    "bonds": check_bonds,
    "sorting": check_sorting,
    "compass": check_compass,
    "share": check_share,
    "cm": check_cm,
    "times": check_times,
    "nines": check_nines,
    "views": check_views,
    "area": check_area,
    "motion": check_motion,
    "letters": check_letters,
    "chance": check_chance,
    "decimul": check_decimul,
    "trees": check_trees,
    "decidiv": check_decidiv,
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
        if SITES[site].editions:
            # A game is on several editions' and terms' pages, so what the player sees names no unit, book or edition.
            for key in ("label", "detail"):
                if EDITION_SPECIFIC.search(q.get("source", {}).get(key) or ""):
                    problems.append(f"source.{key} 不能写单元号、年级册次或教材版本（游戏在两个版本、几个学期里通用）")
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
