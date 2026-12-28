"""视频 on the 学习首页: the 教学视频 of a subject's term, shown as covers (sites/<subject>/videos.json and
shared-static/video, made by tools/videos.py). The videos themselves are on 百度网盘: one share per subject, edition
and term, whose address and 提取码 the back office keeps (/admin/videos, table video_links, only in the database).

Who holds the subject of the term (account_terms, as for 测试) gets the address in the page; everyone else sees only the
covers, and the address appears nowhere in what is sent to them. A term without a share yet says 整理中.
"""

import json, re, time
from functools import lru_cache
from flask import flash, redirect, render_template, request, url_for
from .app import GRADES, ROOT, admin_only, admin_signed_in, db

NAMES = {("chinese", ""): "语文课文", ("math", "rj"): "数学人教版"}
SHARE = re.compile(r"https://pan\.baidu\.com/(?:s/[\w-]{5,60}|share/init\?surl=[\w-]{5,60})")
CODE = re.compile(r"(?:pwd=|提取码\s*[:：]?\s*)([0-9A-Za-z]{4})(?![0-9A-Za-z])")


@lru_cache
def catalog(subject):
    path = ROOT / "sites" / subject / "videos.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def length(seconds):
    return f"{seconds // 60}:{seconds % 60:02d}"


def parse_share(text):
    """(address, 提取码) from what 百度网盘 copies ("链接: https://pan.baidu.com/s/… 提取码: abcd"); None if there is none."""
    link = SHARE.search(text or "")
    if not link:
        return None
    code = CODE.search(text)
    return link[0], code[1] if code else ""


def link_of(subject, edition, term):
    row = db().execute(
        "SELECT url,code FROM video_links WHERE subject=? AND edition=? AND term=?", (subject, edition, term)
    ).fetchone()
    if not row:
        return None
    url, code = row
    full = url + (("&" if "?" in url else "?") + "pwd=" + code if code else "")
    return {"url": full, "code": code, "text": f"链接: {full}" + (f" 提取码: {code}" if code else "")}


def for_term(subject, term, edition, held):
    """What the page shows of a subject's term; None for a subject without videos."""
    editions = catalog(subject)
    if not editions:
        return None
    edition = edition if subject == "math" else ""
    units = {}
    for item in editions.get(edition, {}).get(term, []):
        units.setdefault(item["unit"], []).append(
            {"title": item["title"], "length": length(item["seconds"]), "cover": "/static/shared/video/" + item["cover"]}
        )
    may = bool(held) or admin_signed_in()
    return {
        "units": list(units.items()),
        "count": sum(len(v) for v in units.values()),
        "may": may,
        "link": link_of(subject, edition, term) if may and units else None,
    }


def register(app):
    if app.site.key != "chinese":
        return

    @app.route("/admin/videos", methods=["GET", "POST"])
    @admin_only
    def videos_admin():
        known = [(s, e, t) for s, e in NAMES for t in GRADES if catalog(s).get(e, {}).get(t)]
        if request.method == "POST":
            key = tuple(request.form.get(k, "") for k in ("subject", "edition", "term"))
            text = request.form.get("share", "").strip()
            if key not in known:
                flash("没有这一册", "error")
            elif not text:
                db().execute("DELETE FROM video_links WHERE subject=? AND edition=? AND term=?", key)
                db().commit()
                flash(f"{NAMES[key[:2]]}{GRADES[key[2]]}的链接已清除，页面显示“整理中”", "success")
            elif not (share := parse_share(text)):
                flash("没有找到百度网盘的分享链接（https://pan.baidu.com/s/…），没有保存", "error")
            else:
                db().execute("INSERT OR REPLACE INTO video_links VALUES(?,?,?,?,?,?)", (*key, *share, int(time.time())))
                db().commit()
                flash(f"{NAMES[key[:2]]}{GRADES[key[2]]}已保存" + ("" if share[1] else "（没有提取码，请核对）"), "success")
            return redirect(url_for("videos_admin"))
        rows = [
            {
                "subject": s, "edition": e, "term": t, "name": NAMES[s, e] + " · " + GRADES[t],
                "count": len(catalog(s)[e][t]), "link": link_of(s, e, t),
            }
            for s, e, t in known
        ]  # fmt: skip
        return render_template("videos_admin.html", rows=rows)
