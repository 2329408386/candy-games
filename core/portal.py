"""学习首页 at "/": the student card, the games of the student's term for 语文 / 数学 / 英语, 测试 (the papers) and,
for 语文, 作文 (作文批改). Rendered by the Chinese app; /math/ and /english/ send visitors here (?s=math / ?s=english).

Signed in, the page shows only the account's chosen term (accounts.grade, switchable among the terms it holds);
signed out, any term can be picked and every game offers its free trial round.
"""

import json, re, time
from flask import render_template, request, session
from sites import CHINESE, ENGLISH, MATH
from . import account_store as store, accounts, papers, ranks, videos
from .app import GRADES, db, device_hash, in_miniprogram, picked_term
from .social import period_start

SUBJECTS = [("chinese", CHINESE, "语文", "📖"), ("math", MATH, "数学", "✏️"), ("english", ENGLISH, "英语", "🔤")]
_home = {}


def home_data(site_config):
    """Icons and descriptions of a site's games (sites/<site>/home.json)."""
    path = site_config.static_root.parent / "home.json"
    mtime = path.stat().st_mtime
    if _home.get(site_config.key, (None,))[0] != mtime:
        _home[site_config.key] = (mtime, json.loads(path.read_text(encoding="utf-8")))
    return _home[site_config.key][1]


def card_name(name):
    """A game's name on the home page, which shows one term at a time: '拼音乐园·一上' -> '拼音乐园'."""
    return re.sub(r"·[一二三四五六][上下]$", "", name)


def game_entry(site_config, game, link_args, opened, tried=()):
    home = home_data(site_config)
    query = "&".join(f"{k}={v}" for k, v in link_args.items())
    return {
        "id": game,
        "name": card_name(site_config.games[game]),
        "icon": home["icons"].get(game, ""),
        "icon_class": home.get("icon_class", ""),
        "description": home["descriptions"].get(game, ""),
        "url": f"{site_config.url}games/{game}" + ("?" + query if query else ""),
        "secure": game in home.get("secure", []),
        "open": game in opened,
        "tried": game in tried,
    }


def subject_panel(key, site_config, name, emoji, grade, acct, edition):
    held = accounts.terms(acct, key) if acct else []
    opened = set(accounts.site_games(site_config, set(held)))
    tried = {r[0] for r in db().execute("SELECT game FROM trials WHERE site=? AND device_hash=?", (key, device_hash()))}
    panel = {"key": key, "name": name, "emoji": emoji, "held": grade in held, "edition": None}
    if site_config.editions:
        # 数学: no unit headings, the games just follow the order of the textbook's units
        panel["edition"] = edition
        panel["editions"] = site_config.editions
        games = list(dict.fromkeys(game for unit in site_config.units[edition][grade] for game in unit["games"]))
        link = {"edition": edition, "grade": grade}
    else:
        games = [game for game in site_config.games if site_config.game_grades[game] == grade]
        link = {}
    panel["games"] = [game_entry(site_config, game, link, opened, tried) for game in games]
    panel["count"] = len(panel["games"])
    return panel


def student(acct):
    """What the student card shows: name, avatar, rank and class per subject, this week's rounds."""
    d = db()
    links = dict(d.execute("SELECT site,license_id FROM account_licenses WHERE account_id=?", (acct["id"],)).fetchall())
    subjects, week = [], 0
    since = period_start("week")
    for key, site_config, name, emoji in SUBJECTS:
        lid = links.get(key)
        p = lid and d.execute(
            "SELECT p.rank_stars,c.name klass FROM profiles p LEFT JOIN classes c ON c.site=p.site AND c.id=p.class_id"
            " WHERE p.site=? AND p.license_id=?",
            (key, lid),
        ).fetchone()
        rounds = (
            d.execute("SELECT count(*) FROM plays WHERE site=? AND license_id=? AND created_at>=?", (key, lid, since)).fetchone()[0]
            if lid
            else 0
        )
        week += rounds
        subjects.append(
            {
                "key": key,
                "name": name,
                "emoji": emoji,
                "url": site_config.url,
                "tier": ranks.badge(p["rank_stars"] if p else 0),
                "klass": p["klass"] if p else None,
                "rounds": rounds,
            }
        )
    name = acct["nickname"] or f"同学{acct['id']}"
    return {
        "name": name,
        "initial": name[0],
        "color": acct["id"] % 6,
        "avatar": f"/account/avatar.webp?v={acct['avatar_ver']}" if acct["avatar_ver"] else None,
        "subjects": subjects,
        "week": week,
        "wechat": bool(acct["wx_openid"]),
    }


def essay_entry(acct, grade):
    """作文批改 in 作文: this term's allowance and how much of it is used (语文 licenses)."""
    from .essay import solo

    if not acct or grade not in accounts.terms(acct, "chinese"):
        return {"total": 0, "used": 0}
    lid = accounts.site_license(acct)["id"]  # this is the Chinese app
    return {"total": solo.ESSAYS_PER_TERM, "used": solo.solo_used(lid, grade)}


def render():
    acct = accounts.current_account()
    if acct:
        accounts.site_license(acct)
        held = store.held_terms(db(), acct["id"])
        wanted = request.args.get("grade")
        grade = wanted if wanted in held else accounts.grade_of(acct)
        if wanted in held and wanted != acct["grade"]:
            db().execute("UPDATE accounts SET grade=? WHERE id=?", (wanted, acct["id"]))
            db().commit()
        if not grade:  # an account without terms cannot sign in; just in case
            grade = "g3-t1"
    else:
        held = []
        year, term = picked_term()
        grade = f"g{year}-t{term}"
    edition = request.args.get("edition")
    if edition in MATH.editions:
        if acct and edition != acct["math_edition"]:
            db().execute("UPDATE accounts SET math_edition=? WHERE id=?", (edition, acct["id"]))
            db().commit()
        session["edition"] = edition
    elif acct and acct["math_edition"] in MATH.editions:
        edition = acct["math_edition"]
    else:
        edition = session.get("edition") if session.get("edition") in MATH.editions else next(iter(MATH.editions))
    panels = [subject_panel(key, sc, name, emoji, grade, acct, edition) for key, sc, name, emoji in SUBJECTS]
    tab = request.args.get("s")
    if tab not in {p["key"] for p in panels}:
        tab = next((p["key"] for p in panels if p["held"]), "chinese")
    wx_notice = session.pop("wx_notice", None)
    return render_template(
        "portal.html",
        acct=acct,
        stu=student(acct) if acct else None,
        part=request.args.get("p") if request.args.get("p") in ("test", "essay", "video") else "games",
        held_terms=held,
        grade=grade,
        year=int(grade[1]),
        term=int(grade[-1]),
        panels=panels,
        tab=tab,
        edition=edition,
        essay=essay_entry(acct, grade),
        papers=papers.for_term(grade, acct, edition),
        videos={p["key"]: videos.for_term(p["key"], grade, edition, p["held"]) for p in panels},
        device_count=accounts.device_count(acct["id"]) if acct else 0,
        unread=accounts.unread(acct),
        wx_notice=wx_notice,
        in_mp=in_miniprogram(),
        grades=GRADES,
        pick_grade=bool(acct and len(held) > 1 and acct["grade"] not in held),
    )
