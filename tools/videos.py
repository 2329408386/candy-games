"""教学视频目录和封面: reads the videos on the NAS (read-only) and writes what the site shows of them.

  python tools/videos.py --build   list the videos over `ssh nas`, cut a cover from each one that has none yet, write
                                   sites/<subject>/videos.json and shared-static/video/<id>.<sha8>.webp
  python tools/videos.py --check   exit 1 when a catalog and its covers do not fit together (run by tests)

The site never holds the videos themselves: they are shared on 百度网盘, one folder per subject and term (core/videos.py).
Catalog: {edition: {term: [{"id", "unit", "title", "seconds", "cover"}]}}; 语文 has the single edition "".
To cut a cover again (say at another second, see COVER_AT), delete its .webp and run --build.
"""

import argparse, hashlib, io, json, re, shlex, subprocess, sys, tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COVERS = ROOT / "shared-static" / "video"
NAS_ROOT = "/volume1/教学视频"
GRADES = {f"{'一二三四五六'[y - 1]}年级{'上下'[t - 1]}册": f"g{y}-t{t}" for y in range(1, 7) for t in (1, 2)}
SOURCES = {"chinese": {"": "语文"}, "math": {"rj": "知识点/数学/人教版"}}  # subject -> edition -> folder on the NAS
SECONDS = {"chinese": 4.4, "math": 2}  # when the opening title is complete
COVER_AT = {}  # id -> second, for a cover that came out badly
NAME = re.compile(r"^(\d\d)-(.+)_竖屏\.mp4$")  # others (公开课导入…) are not published


def lessons(names):
    """[(number, rest)] of one unit's files "<n><title>": titles may start with a digit themselves ("410以内的加减法" is
    lesson 4), so the numbers are the ones that make 1, 2, 3 … without gaps."""
    names, found = list(names), {}

    def place(k):
        if not k:
            return True
        for name in names:
            if name not in found and name.startswith(str(k)) and len(name) > len(str(k)):
                found[name] = k
                if place(k - 1):
                    return True
                del found[name]
        return False

    if not place(len(names)):
        raise SystemExit(f"课次编号不连续：{names}")
    return sorted((k, name[len(str(k)) :]) for name, k in found.items())


def catalog_of(subject, edition, files):
    """{term: [item + "path"]} from the file names of one source folder ("三年级上册/01-….mp4")."""
    tag = "c" if subject == "chinese" else "m" + edition
    out = {}
    for folder, term in GRADES.items():
        rows = {}
        for path in sorted(f for f in files if f.startswith(folder + "/")):
            m = NAME.match(path.split("/")[1])
            if m:
                rows.setdefault(m[1], []).append((m[2], path))
        items = []
        for number, group in sorted(rows.items()):
            base = {"unit": "", "id": f"{tag}-{term}-{number}"}
            if subject == "chinese":
                if len(group) > 1:
                    raise SystemExit(f"课次重复：{group}")
                items.append(base | {"title": group[0][0].replace("_", "，"), "path": group[0][1]})
                continue
            units = {}  # 三年级下册 has two units numbered 06: the second one's ids get a "b"
            for name, path in group:
                unit, _, rest = name.partition("_")
                units.setdefault(unit, {})[rest] = path
            for mark, (unit, by_rest) in zip(("", "b", "c"), units.items(), strict=False):
                for n, title in lessons(by_rest):
                    key = f"{base['id']}{mark}-{n:02d}"
                    items.append({"unit": unit, "id": key, "title": title.replace("_", "，"), "path": by_rest[f"{n}{title}"]})
            if len(units) > 3:
                raise SystemExit(f"同一编号的单元太多：{list(units)}")
        if items:
            out[term] = items
    return out


def nas(command, data=None):
    return subprocess.run(["ssh", "nas", command], input=data, stdout=subprocess.PIPE, check=True).stdout


# stdin: id \t second \t path; writes <id>.webp (the top 3:4 of the frame, without the subtitles) and info.tsv, as a tar
SCRIPT = r"""
cd ROOTDIR; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; export T
one() { IFS=$'\t' read -r id at path <<< "$1"
  printf '%s\t%s\n' "$id" "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$path")" > "$T/$id.tsv"
  [ "$at" = - ] || ffmpeg -nostdin -v error -ss "$at" -i "$path" -frames:v 1 -vf crop=iw:iw*4/3:0:0,scale=300:400 -c:v libwebp -quality 68 "$T/$id.webp"; }
export -f one
tr '\n' '\0' | xargs -0 -P 6 -I{} bash -c 'one "$1"' _ {}
cd "$T"; cat *.tsv > info; rm *.tsv; tar cf - .
"""


def cover_files():
    return {p.name.rsplit(".", 2)[0]: p for p in COVERS.glob("*.webp")}


def build():
    COVERS.mkdir(parents=True, exist_ok=True)
    for subject, editions in SOURCES.items():
        catalog, asked = {}, []
        have = cover_files()
        for edition, folder in editions.items():
            root = f"{NAS_ROOT}/{folder}"
            listed = nas(f"cd {shlex.quote(root)} && find . -mindepth 2 -maxdepth 2 -name '*.mp4' -not -path '*/@eaDir/*' -printf '%P\\n'")
            catalog[edition] = catalog_of(subject, edition, listed.decode().splitlines())
            for item in (i for items in catalog[edition].values() for i in items):
                at = "-" if item["id"] in have else COVER_AT.get(item["id"], SECONDS[subject])
                asked.append(f"{item['id']}\t{at}\t{folder}/{item.pop('path')}")
        script = SCRIPT.replace("ROOTDIR", shlex.quote(NAS_ROOT))
        seconds = {}
        with tarfile.open(fileobj=io.BytesIO(nas("bash -c " + shlex.quote(script), "\n".join(asked).encode()))) as tar:
            for member in tar:
                if not member.isfile():
                    continue
                data, name = tar.extractfile(member).read(), Path(member.name).name
                if name == "info":
                    seconds = {k: round(float(v)) for k, v in (line.split("\t") for line in data.decode().splitlines())}
                elif re.fullmatch(r"[\w-]+\.webp", name) and data:
                    (COVERS / f"{name[:-5]}.{hashlib.sha256(data).hexdigest()[:8]}.webp").write_bytes(data)
        have = cover_files()
        for item in (i for terms in catalog.values() for items in terms.values() for i in items):
            item["seconds"], item["cover"] = seconds[item["id"]], have[item["id"]].name
        text = json.dumps(catalog, ensure_ascii=False, indent=1)
        (ROOT / "sites" / subject / "videos.json").write_text(text + "\n", encoding="utf-8")
        print(subject, {e: {t: len(v) for t, v in terms.items()} for e, terms in catalog.items()})


def check():
    errors, used = [], []
    for subject, editions in SOURCES.items():
        catalog = json.loads((ROOT / "sites" / subject / "videos.json").read_text(encoding="utf-8"))
        if set(catalog) != set(editions):
            errors.append(f"{subject}：版本不对")
        for terms in catalog.values():
            for term, items in terms.items():
                for item in items:
                    used.append(item["cover"])
                    if not (item["title"] and item["seconds"] > 0 and f"-{term}-" in item["id"]):
                        errors.append(f"{item['id']}：标题、时长或编号不对")
                    if item["cover"].rsplit(".", 2)[0] != item["id"]:
                        errors.append(f"{item['id']}：封面对不上")
    files = {p.name for p in COVERS.glob("*")}
    errors += [f"封面缺失：{n}" for n in sorted(set(used) - files)] + [f"多余的封面：{n}" for n in sorted(files - set(used))]
    if len(used) != len(set(used)):
        errors.append("有重复的编号")
    return errors


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--build", action="store_true")
    g.add_argument("--check", action="store_true")
    if p.parse_args().build:
        build()
    problems = check()
    print("\n".join(problems) if problems else "视频目录检查通过")
    sys.exit(bool(problems))
