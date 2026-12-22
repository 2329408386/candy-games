"""测试卷（单元卷、期中卷、期末卷）：检查与复核清单。

  python tools/papers.py --check    检查 sites/<学科>/papers/ 下的全部试卷
  python tools/papers.py --fix      规范写回 JSON，并生成复核清单 docs/<学科>/试卷/<学期>[/<版本>]/<试卷>.md

试卷文件 sites/<学科>/papers/<学期>[/<版本>]/<id>.json（数学多一层版本 bsd / rj）：

  id        <学科>-<学期去掉横线>[-<版本>]-<单元|mid|final>[套号]：数字单元写 u1、u2…，英语写单元小写（u1、m1-m2）；
            期中、期末第一套不写套号，第二套起写 2、3…，如 chinese-g3t1-u1、math-g3t1-bsd-mid、math-g3t1-bsd-mid2、
            english-g4t1-final5、english-g5t2-m1-m2
  subject   chinese / math / english；term g1-t1 … g6-t2；edition 数学 bsd / rj，其他 null
  kind      unit / mid / final；unit 单元卷的单元号（语文、数学 1、2…，英语 U1… / M1…；英语五下、六下可写 "M1-M2"）
  set       期中卷 1—3、期末卷 1—5（第几套）；单元卷不写。每学期（数学每个版本）每个单元 1 张，期中 3 张，期末 5 张，
            试卷固定不随机；同一学期的期中、期末各套之间不能有相同的小题或阅读材料
  title     卷名（如「三年级上册 第一单元 测试卷」「三年级上册 期中测试卷（二）」）；unitName 单元名；minutes 建议用时；total 100
  sections  大题列表：{title, instruction?, passage?, items: [...]}；passage 是阅读材料（纯文本，段落用 \\n 分开）
  meta      {notes: [...], sources: [...]}

小题（每题都有 id、type、score、explanation）：
  choice   prompt, options(2—4), answer（options 里的一项）
  judge    prompt, answer（true / false）
  fill     text（空格写 [0] [1] …）, answers（每个空一组可接受的写法），按空平分分数
  match    （只在检测卷）连线：prompt, left（左边一列）, right（右边一列，可多于 left）, answer（每个 left 连到的 right）
  calc     prompt, answers（可接受的写法，如 ["36", "36.0"]）, unit?（如 "元"）
  short    prompt, reference（参考答案）, points?（评分要点）—— 手写作答，老师（core/paper_grading.py）批改
  writing  prompt, requirement, reference?（写作提示）—— 拍照上传；语文按作文批改，英语由老师看图批改
任何小题都可以带 audio + audioText（英语听力，录音由 tools/english_audio.py 合成）和 figure（内联 SVG 配图）。

检测卷版式（"layout": "exam"，语文按 NAS「原始物料/试卷/语文」的样卷）：
  大题      title「一、字词积累与运用」（分数自动算，不写）；阅读等分小节的写 group「四、阅读理解」，title「（一）课内阅读」；
            passageTitle 阅读材料的题目
  小题      no 全卷连续的题号（1、2…），同一题的几个小题 no 相同、挨在一起；stem 题干（写在该题第一个小题上）；
            sub「(1)」「(2)」小问号；bank 选词框里的词语；table 表格（第一行是表头）；blank "paren" 打印成括号；
            lines 简答题打印的横线行数；grid 习作方格稿纸的字数
  文字里 {字} 是加点字（字下加点），{汉字|hàn zì} 是注音（拼音印在每个字上方，一字一个音节），[0|shān shuǐ] 是
            上方印拼音的空，emoji 当图（印大一些），\n 换行
  三上起的检测卷：选择题不超过 6 道（小问算一道），习作 30 分并配方格稿纸
  一、二年级：blank "grid" 把空印成田字格（第一个答案几个字就几格）；match 连线题；一个大题只有一道题、没有 stem 时，
            大题 title 就是题目要求，页面不再印这道题的题号行
"""

import argparse, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SUBJECTS = ("chinese", "math", "english")
TERMS = [f"g{y}-t{t}" for y in range(1, 7) for t in (1, 2)]
TYPES = {"choice", "judge", "fill", "calc", "short", "writing", "match"}
KINDS = ("unit", "mid", "final")
SETS = {"mid": 3, "final": 5}  # papers per term (math: per edition)
CN = "一二三四五"
BLANK = re.compile(r"\[(\d+)(?:\|[^\]\n]+)?\]")  # [0], or [0|pīn yīn] with pinyin printed over the blank
TERM_NAMES = {f"g{y}-t{t}": f"{'一二三四五六'[y - 1]}年级{'上' if t == 1 else '下'}册" for y in range(1, 7) for t in (1, 2)}
EDITIONS = {"bsd": "北师大版", "rj": "人教版"}
SUBJECT_NAMES = {"chinese": "语文", "math": "数学", "english": "英语"}


def paper_files():
    return sorted(p for s in SUBJECTS for p in (ROOT / "sites" / s / "papers").rglob("*.json"))


def expected_id(p):
    s, term = p["subject"], p["term"].replace("-", "")
    unit = p.get("unit")
    n = p.get("set", 1)
    tail = (f"u{unit}" if isinstance(unit, int) else str(unit).lower()) if p["kind"] == "unit" else p["kind"] + (str(n) if n > 1 else "")
    return "-".join([s, term] + ([p["edition"]] if p.get("edition") else []) + [tail])


EXAM_LAYOUT_KEYS = {"no", "stem", "sub", "bank", "table", "blank", "lines", "grid", "left", "right"}


def check_exam_item(it, where):
    errors = []
    if not (isinstance(it.get("no"), int) and it["no"] > 0):
        errors.append(f"{where}：检测卷的小题要写题号 no")
    for key in ("stem", "sub"):
        if key in it and not (isinstance(it[key], str) and it[key].strip()):
            errors.append(f"{where}：{key} 不能为空")
    if "sub" in it and not re.fullmatch(r"\(\d+\)", it["sub"]):
        errors.append(f"{where}：sub 写成 (1)、(2)…")
    if "bank" in it and not (isinstance(it["bank"], list) and len(it["bank"]) >= 2 and all(isinstance(w, str) and w.strip() for w in it["bank"])):
        errors.append(f"{where}：bank 是至少两个词语的列表")
    if "table" in it:
        t = it["table"]
        if not (isinstance(t, list) and len(t) >= 2 and all(isinstance(r, list) and r and len(r) == len(t[0]) and all(isinstance(c, str) for c in r) for r in t)):
            errors.append(f"{where}：table 是行的列表，每行格数相同，第一行是表头")
    if "blank" in it and (it["blank"] not in ("paren", "grid") or it["type"] != "fill"):
        errors.append(f"{where}：blank 只能在填空题上写 paren 或 grid（田字格）")
    if it.get("blank") == "grid" and not all(1 <= len(a[0]) <= 6 for a in it.get("answers") or [[""]]):
        errors.append(f"{where}：田字格的空，第一个答案就是要写的字（1—6 个）")
    if "lines" in it and not (it["type"] == "short" and isinstance(it["lines"], int) and 1 <= it["lines"] <= 8):
        errors.append(f"{where}：lines 只用在简答题上，1—8 行")
    if "grid" in it and not (it["type"] == "writing" and isinstance(it["grid"], int) and 100 <= it["grid"] <= 800):
        errors.append(f"{where}：grid 只用在习作上，100—800 字")
    for key in ("prompt", "text", "stem"):
        if key in it and isinstance(it[key], str):
            if it[key].count("{") != it[key].count("}"):
                errors.append(f"{where}：{key} 的加点字 {{}} 不成对")
            for base, py in re.findall(r"\{([^{}|\n]+)\|([^{}\n]+)\}", it[key]):
                han = len(re.findall(r"[\u3400-\u9fff]", base))
                if not han or han != len(py.split()):
                    errors.append(f"{where}：{{{base}|{py}}} 的拼音要一字一个音节，用空格隔开")
    if it["type"] != "match" and ("left" in it or "right" in it):
        errors.append(f"{where}：left / right 只用在连线题")
    return errors


def check_exam(rel, p):
    """The exam layout's numbering and shape: questions 1, 2 … across the paper, each question's items together."""
    errors, last, seen = [], 0, set()
    choices, writing = set(), []
    for sec in p["sections"]:
        if "group" in sec and not (isinstance(sec["group"], str) and re.match(r"^[一二三四五六七八九十]+、", sec["group"])):
            errors.append(f"{rel}：group 要写成「四、阅读理解」的样子")
        if not re.match(r"^([一二三四五六七八九十]+、|（[一二三四五六]）)", sec.get("title", "")):
            errors.append(f"{rel}：大题 title 以「一、」或「（一）」开头：{sec.get('title')}")
        if re.search(r"[（(]\d+分[）)]", sec.get("title", "")):
            errors.append(f"{rel}：大题 title 不写分数（自动算）：{sec['title']}")
        for it in sec["items"]:
            no = it.get("no")
            if not isinstance(no, int):
                continue
            if no != last:
                if no != last + 1 or no in seen:
                    errors.append(f"{rel} {it.get('id')}：题号应接着 {last} 写 {last + 1}，同一题的小题要挨在一起")
                seen.add(no)
                last = no
            if it.get("type") == "choice":
                choices.add(no)
            if it.get("type") == "writing":
                writing.append(it)
    year = int(p["term"][1])
    if p["subject"] != "chinese" or year >= 3:
        for sec in p["sections"]:
            for it in sec["items"]:
                if it.get("type") == "match" or it.get("blank") == "grid":
                    errors.append(f"{rel} {it.get('id')}：连线题和田字格只用在一、二年级语文卷")
    if p["subject"] == "chinese" and year >= 3:
        if len(choices) > 6:
            errors.append(f"{rel}：选择题 {len(choices)} 道，检测卷不超过 6 道")
        if p["kind"] != "unit" and not any(it.get("grid") for it in writing):
            errors.append(f"{rel}：期中、期末卷要有配方格稿纸（grid）的习作")
    return errors


def check_item(it, where):
    errors = []
    t = it.get("type")
    if t not in TYPES:
        return [f"{where}：未知题型 {t}"]
    if not isinstance(it.get("score"), (int, float)) or it["score"] <= 0:
        errors.append(f"{where}：score 必须是正数")
    if t not in ("short", "writing") and not (isinstance(it.get("explanation"), str) and it["explanation"].strip()):
        errors.append(f"{where}：缺少解析")
    if "audio" in it and not (isinstance(it.get("audioText"), str) and it["audioText"].strip()):
        errors.append(f"{where}：有 audio 必须有 audioText")
    if "figure" in it:
        fig = it["figure"]
        if not (isinstance(fig, str) and fig.lstrip().startswith("<svg") and fig.rstrip().endswith("</svg>")) or re.search(
            r"<script|on\w+\s*=|javascript:|<foreignObject|href\s*=\s*['\"]http", fig, re.I
        ):
            errors.append(f"{where}：figure 必须是不含脚本和外链的内联 SVG")
    if t == "choice":
        opts = it.get("options")
        if not (isinstance(opts, list) and 2 <= len(opts) <= 4 and len(set(map(str, opts))) == len(opts)):
            errors.append(f"{where}：options 需要 2—4 个不同的选项")
        elif it.get("answer") not in opts:
            errors.append(f"{where}：answer 不在 options 里")
    elif t == "judge":
        if not isinstance(it.get("answer"), bool):
            errors.append(f"{where}：judge 的 answer 必须是 true / false")
    elif t == "fill":
        text = it.get("text", "")
        slots = [int(m) for m in BLANK.findall(text)]
        ans = it.get("answers")
        if not slots or slots != list(range(len(slots))):
            errors.append(f"{where}：text 的空格必须从 [0] 起连续编号")
        if not (isinstance(ans, list) and len(ans) == len(slots) and all(isinstance(a, list) and a and all(isinstance(x, str) and x.strip() for x in a) for a in ans)):
            errors.append(f"{where}：answers 必须是每个空一组非空写法")
    elif t == "match":
        left, right, ans = it.get("left"), it.get("right"), it.get("answer")
        strs = lambda xs: isinstance(xs, list) and all(isinstance(x, str) and x.strip() for x in xs)
        if not (strs(left) and strs(right) and 2 <= len(left) <= 6 and len(left) <= len(right) <= 8 and len(set(right)) == len(right)):
            errors.append(f"{where}：match 要 left（2—6 个）和 right（不少于 left、不重复）")
        elif not (strs(ans) and len(ans) == len(left) and all(a in right for a in ans)):
            errors.append(f"{where}：match 的 answer 是每个 left 连到的 right")
    elif t == "calc":
        ans = it.get("answers")
        if not (isinstance(ans, list) and ans and all(isinstance(x, str) and x.strip() for x in ans)):
            errors.append(f"{where}：calc 需要 answers（字符串列表）")
    elif t == "short":
        if not (isinstance(it.get("reference"), str) and it["reference"].strip()):
            errors.append(f"{where}：short 需要参考答案 reference")
    elif t == "writing":
        if not (isinstance(it.get("requirement"), str) and it["requirement"].strip()):
            errors.append(f"{where}：writing 需要 requirement")
    for key in ("prompt", "text"):
        if key in it and not (isinstance(it[key], str) and it[key].strip()):
            errors.append(f"{where}：{key} 不能为空")
    if t in ("choice", "judge", "calc", "short", "writing", "match") and not it.get("prompt"):
        errors.append(f"{where}：缺少 prompt")
    return errors


def check_paper(path, p):
    errors = []
    rel = path.relative_to(ROOT)
    if p.get("subject") not in SUBJECTS or p.get("term") not in TERMS or p.get("kind") not in KINDS:
        return [f"{rel}：subject / term / kind 不对"]
    want_dir = ROOT / "sites" / p["subject"] / "papers" / p["term"] / (p.get("edition") or "")
    if p["subject"] == "math":
        if p.get("edition") not in EDITIONS:
            errors.append(f"{rel}：数学试卷要写 edition（bsd / rj）")
    elif p.get("edition"):
        errors.append(f"{rel}：只有数学试卷有 edition")
    if path.parent != want_dir.resolve() and path.parent != want_dir:
        errors.append(f"{rel}：应放在 {want_dir.relative_to(ROOT)}")
    if p["kind"] == "unit" and not p.get("unit"):
        errors.append(f"{rel}：单元卷要写 unit")
    if p["kind"] != "unit" and p.get("unit"):
        errors.append(f"{rel}：期中、期末卷不写 unit")
    if p["kind"] == "unit" and "set" in p:
        errors.append(f"{rel}：单元卷不写 set")
    if p["kind"] in SETS:
        n = p.get("set")
        if not (isinstance(n, int) and 1 <= n <= SETS[p["kind"]]):
            errors.append(f"{rel}：set 应为 1—{SETS[p['kind']]}")
        elif not p.get("title", "").endswith(f"（{CN[n - 1]}）"):
            errors.append(f"{rel}：卷名应以「（{CN[n - 1]}）」结尾")
    if p.get("id") != expected_id(p) or path.stem != p.get("id"):
        errors.append(f"{rel}：id 应为 {expected_id(p)}，文件名同 id")
    for key in ("title", "minutes", "sections"):
        if not p.get(key):
            errors.append(f"{rel}：缺少 {key}")
    if p.get("total") != 100:
        errors.append(f"{rel}：total 必须是 100")
    exam = p.get("layout") == "exam"
    if "layout" in p and not exam:
        errors.append(f"{rel}：layout 只能是 exam")
    total, ids = 0, set()
    for si, sec in enumerate(p.get("sections") or []):
        if not sec.get("title") or not sec.get("items"):
            errors.append(f"{rel} 第{si + 1}大题：缺少 title 或 items")
            continue
        for it in sec["items"]:
            iid = it.get("id")
            if not iid or iid in ids:
                errors.append(f"{rel}：小题 id 缺少或重复：{iid}")
            ids.add(iid)
            errors += check_item(it, f"{rel} {iid}")
            if exam:
                errors += check_exam_item(it, f"{rel} {iid}")
            elif EXAM_LAYOUT_KEYS & set(it):
                errors.append(f"{rel} {iid}：{'、'.join(sorted(EXAM_LAYOUT_KEYS & set(it)))} 只用在检测卷版式（layout exam）")
            total += it.get("score") or 0
    if abs(total - 100) > 1e-9:
        errors.append(f"{rel}：小题分数合计 {total}，应为 100")
    if exam and not errors:
        errors += check_exam(rel, p)
    return errors


def fingerprint(text):
    """A question's text without spaces, punctuation and blank marks, for spotting the same question twice."""
    return re.sub(r"[\W_]+", "", BLANK.sub("", str(text or ""))).lower()


def check_term(papers):
    """Per term (math: per edition): the 期中 and 期末 sets are all there and share no question or passage."""
    errors, groups = [], {}
    for _, p in papers:
        groups.setdefault((p["subject"], p["term"], p.get("edition")), []).append(p)
    for (subject, term, edition), ps in sorted(groups.items(), key=lambda kv: tuple(map(str, kv[0]))):
        name = f"{SUBJECT_NAMES[subject]} {TERM_NAMES[term]}" + (f" {EDITIONS[edition]}" if edition else "")
        for kind, n in SETS.items():
            have = sorted(p.get("set", 0) for p in ps if p["kind"] == kind)
            if have != list(range(1, n + 1)):
                errors.append(f"{name}：{'期中' if kind == 'mid' else '期末'}卷应有第 1—{n} 套，现在是 {have}")
        seen = {}
        for p in ps:
            if p["kind"] == "unit":
                continue
            for sec in p["sections"]:
                keys = [("材料", sec["passage"])] if sec.get("passage") else []
                stem, no = "", None
                for it in sec["items"]:
                    if it.get("no") != no:
                        no, stem = it.get("no"), it.get("stem") or ""
                    if it["type"] == "fill" and len(BLANK.findall(it["text"])) == len(fingerprint(it["text"])):
                        continue
                    # an exam item's own words may be short ("(1) 写出加点字的意思"): with its stem and passage it is the question
                    lead = (sec.get("passageTitle") or "") + stem if p.get("layout") == "exam" else ""
                    body = lead + (it.get("prompt") or it.get("text") or "") + " " + (it.get("audioText") or "") + (it.get("figure") or "")
                    if it.get("table"):
                        body += json.dumps(it["table"], ensure_ascii=False)
                    if it["type"] == "choice":
                        body += " " + " ".join(map(str, it["options"]))
                    if it["type"] == "match":
                        body += " " + " ".join(it["left"] + it["right"])
                    if it["type"] == "fill" and p.get("layout") == "exam":  # 看拼音写词语、看图写字: the same instruction, other words
                        body += " " + " ".join(a[0] for a in it["answers"])
                    keys.append((it["id"], body))
                for where, text in keys:
                    fp = fingerprint(text)
                    if len(fp) < 4:
                        continue
                    other = seen.setdefault(fp, (p["id"], where))
                    if other[0] != p["id"]:
                        errors.append(f"{name}：{p['id']} {where} 与 {other[0]} {other[1]} 重复")
    return errors


def answer_text(it):
    t = it["type"]
    if t == "choice":
        return str(it["answer"])
    if t == "judge":
        return "对" if it["answer"] else "错"
    if t == "fill":
        return "；".join(" / ".join(a) for a in it["answers"])
    if t == "calc":
        return " / ".join(it["answers"]) + (it.get("unit") or "")
    if t == "match":
        return "；".join(f"{l}—{a}" for l, a in zip(it["left"], it["answer"]))
    return it.get("reference") or "（自评）"


def render_doc(p):
    head = f"# {p['title']}\n\n{SUBJECT_NAMES[p['subject']]} · {TERM_NAMES[p['term']]}"
    head += f" · {EDITIONS[p['edition']]}" if p.get("edition") else ""
    head += f" · 建议用时 {p['minutes']} 分钟 · 满分 {p['total']} 分\n"
    lines = [head]
    group = None
    for sec in p["sections"]:
        if sec.get("group") and sec["group"] != group:
            lines.append(f"\n## {sec['group']}\n")
        group = sec.get("group")
        lines.append(f"\n{'###' if group else '##'} {sec['title']}（{sum(i['score'] for i in sec['items']):g} 分）\n")
        if sec.get("passageTitle"):
            lines.append(f"**{sec['passageTitle']}**\n")
        if sec.get("instruction"):
            lines.append(sec["instruction"] + "\n")
        if sec.get("passage"):
            lines.append("> " + sec["passage"].replace("\n", "\n> ") + "\n")
        for it in sec["items"]:
            if it.get("stem"):
                lines.append(f"- **{it.get('no')}. {it['stem']}**")
            body = (f"{it['no']}. " if it.get("no") and not it.get("stem") and not it.get("sub") else "") + (it.get("sub") or "")
            body += it.get("prompt") or BLANK.sub("（ ）", it.get("text", ""))
            if it.get("bank"):
                body += " 词语框：" + " / ".join(it["bank"])
            if it.get("table"):
                body += " 表格：" + " ‖ ".join("｜".join(r) for r in it["table"])
            if it.get("audioText"):
                body += f"（录音：{it['audioText']}）"
            if it["type"] == "choice":
                body += " 选项：" + " / ".join(map(str, it["options"]))
            if it["type"] == "match":
                body += "\n  左：" + " / ".join(it["left"]) + "\n  右：" + " / ".join(it["right"])
            if it["type"] == "writing":
                body += " 要求：" + it["requirement"]
            lines.append(f"- {it['id']}（{it['type']}，{it['score']:g} 分）{body}\n  - 答案：**{answer_text(it)}**")
            if it.get("explanation"):
                lines.append(f"  - 解析：{it['explanation']}")
    return "\n".join(lines) + "\n"


def doc_path(p):
    parts = ["docs", p["subject"], "试卷", p["term"]] + ([p["edition"]] if p.get("edition") else [])
    return ROOT.joinpath(*parts, p["id"] + ".md")


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--check", action="store_true")
    g.add_argument("--fix", action="store_true")
    ap.add_argument("paths", nargs="*", help="只处理这些试卷文件（默认全部）")
    a = ap.parse_args()
    files = [Path(x).resolve() for x in a.paths] or paper_files()
    errors, papers = [], []
    for f in files:
        try:
            p = json.loads(f.read_text(encoding="utf-8"))
        except ValueError as e:
            errors.append(f"{f}：JSON 格式错误 {e}")
            continue
        errors += check_paper(f, p)
        papers.append((f, p))
    if not a.paths and not errors:
        errors += check_term(papers)
    if a.fix and not errors:
        for f, p in papers:
            text = json.dumps(p, ensure_ascii=False, indent=1) + "\n"
            if f.read_text(encoding="utf-8") != text:
                f.write_text(text, encoding="utf-8")
            d = doc_path(p)
            d.parent.mkdir(parents=True, exist_ok=True)
            doc = render_doc(p)
            if not d.is_file() or d.read_text(encoding="utf-8") != doc:
                d.write_text(doc, encoding="utf-8")
                print("rewrite", d.relative_to(ROOT))
        if not a.paths:  # docs of papers that no longer exist
            want = {doc_path(p) for _, p in papers}
            for s in SUBJECTS:
                for d in (ROOT / "docs" / s / "试卷").rglob("*.md"):
                    if d not in want:
                        d.unlink()
                        print("remove ", d.relative_to(ROOT))
    for e in errors:
        print("✗", e)
    if errors:
        sys.exit(1)
    print(f"试卷检查通过（{len(papers)} 张）")


if __name__ == "__main__":
    main()
