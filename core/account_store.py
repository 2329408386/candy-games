"""Accounts at the database level (no Flask here, so core/schema.py's migration can use it).

An account is one code for every subject. It holds:
- account_terms: which subject (chinese / math / english) and term (g1-t1 … g6-t2) it may use;
- account_devices: its browsers (the device limit counts these);
- account_licenses: its row in each game site's `licenses`, created when the account first uses that site. Scores,
  plays, classes, rooms, profiles and essays stay keyed by (site, license_id), so they keep working per subject;
- nickname and avatar (copied into every site's profiles row, see sync_profile), the chosen term (grade) and math
  edition, the WeChat binding (wx_openid) and its messages.
"""

import json, time
from . import ranks

SUBJECTS = ("chinese", "math", "english")
SUBJECT_NAMES = {"chinese": "语文", "math": "数学", "english": "英语"}
TERMS = [f"g{y}-t{t}" for y in range(1, 7) for t in (1, 2)]

THANKS_TITLE = "致早期支持我们的家长和同学"
THANKS_BODY = """亲爱的家长、亲爱的同学：

您好！感谢您在小游戏刚刚起步的时候，就选择了我们。那时游戏还不多，题目也还在一点点打磨，是您的信任，和孩子一局一局认真的练习，陪着我们走到了今天。

为了这份难得的信任，我们给最早陪伴我们的家庭准备了一份心意：您当初的那一份选择，如今在孩子现在的年级里，变成了语文、数学、英语三科的陪伴。三科都已经为您开通好了，还是用原来的授权码，不需要做任何操作。每个学期还多了「测试」和「作文」：单元、期中、期末测试卷每次随机出题，可以直接在屏幕上手写作答，老师用红笔批改、写批注，批改好的试卷还能导出打印；作文拍照上传，老师用红笔批在原稿上。

这份心意，是专门留给一路陪我们走过来的您的。如果您之前为孩子买过不止一个授权码，可以在「我的」页面点「合并授权码」，把它们并到一起，成绩和段位都会保留。

愿孩子在玩中学、在学中乐，一点一点看见自己的进步。我们会继续用心做好每一道题，陪伴孩子快乐成长。

此致

敬礼！

敏而惠学团队"""


def now():
    return int(time.time())


def terms_of(d, aid):
    """{subject: [terms in order]} of an account."""
    found = {s: [] for s in SUBJECTS}
    for subject, term in d.execute("SELECT subject,term FROM account_terms WHERE account_id=?", (aid,)):
        if subject in found:
            found[subject].append(term)
    return {s: sorted(t, key=TERMS.index) for s, t in found.items()}


def held_terms(d, aid):
    """Every term the account holds any subject of, in order."""
    return sorted({t for ts in terms_of(d, aid).values() for t in ts}, key=TERMS.index)


def grant(d, aid, pairs):
    """Adds (subject, term) pairs to an account."""
    d.executemany(
        "INSERT OR IGNORE INTO account_terms(account_id,subject,term,created_at) VALUES(?,?,?,?)",
        [(aid, s, t, now()) for s, t in pairs],
    )


def send(d, aid, title, body, kind=""):
    d.execute(
        "INSERT INTO messages(account_id,kind,title,body,created_at) VALUES(?,?,?,?,?)", (aid, kind, title, body, now())
    )


def resolve(d, aid):
    """The account an id stands for now: a merged account leads to the one it was merged into."""
    for _ in range(10):
        row = d.execute("SELECT * FROM accounts WHERE id=?", (aid,)).fetchone()
        if not row or row["merged_into"] is None:
            return row
        aid = row["merged_into"]
    return None


def import_licenses(d, letter=False):
    """Every game-site license without an account gets one, with the same code: all three subjects for the terms of
    its groups, its browsers, nickname and avatar. letter: also the thank-you message (the one-off migration)."""
    rows = d.execute(
        "SELECT l.site,l.id,l.key_hash,l.enabled,l.buyer,l.assigned_at,l.created_at,l.device_limit,l.batch_id,"
        "l.archived_at,k.code FROM licenses l LEFT JOIN license_keys k ON k.site=l.site AND k.license_id=l.id"
        " WHERE l.site IN ('chinese','math','english') AND NOT EXISTS"
        " (SELECT 1 FROM account_licenses al WHERE al.site=l.site AND al.license_id=l.id) ORDER BY l.created_at,l.site,l.id"
    ).fetchall()
    for r in rows:
        site, lid = r[0], r[1]
        if d.execute("SELECT 1 FROM accounts WHERE key_hash=?", (r[2],)).fetchone():
            continue  # the same code on two sites (does not happen: codes are unique everywhere)
        terms = [
            t
            for (t,) in d.execute(
                "SELECT DISTINCT gg.grade FROM license_groups lg JOIN game_groups gg ON gg.site=lg.site AND gg.id=lg.group_id"
                " WHERE lg.site=? AND lg.license_id=?",
                (site, lid),
            )
            if t in TERMS
        ]
        terms.sort(key=TERMS.index)
        profile = d.execute(
            "SELECT nickname,avatar,avatar_ver FROM profiles WHERE site=? AND license_id=?", (site, lid)
        ).fetchone()
        cur = d.execute(
            "INSERT INTO accounts(key_hash,code,buyer,enabled,device_limit,created_at,assigned_at,archived_at,batch_id,"
            "grade,nickname,avatar,avatar_ver) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                r[2],
                r[10],
                r[4] or "",
                r[3],
                r[7],
                r[6],
                r[5],
                r[9],
                r[8] and f"{site}:{r[8]}",
                ("g3-t1" if "g3-t1" in terms else terms[0]) if terms else "",
                profile[0] if profile else "",
                profile[1] if profile else None,
                (profile[2] or 0) if profile else 0,
            ),
        )
        aid = cur.lastrowid
        grant(d, aid, [(s, t) for t in terms for s in SUBJECTS])
        d.execute("INSERT INTO account_licenses(account_id,site,license_id) VALUES(?,?,?)", (aid, site, lid))
        d.execute(
            "INSERT OR IGNORE INTO account_devices(account_id,token_hash,label,created_at,last_seen)"
            " SELECT ?,token_hash,label,created_at,last_seen FROM devices WHERE site=? AND license_id=?",
            (aid, site, lid),
        )
        if letter and r[9] is None and terms:
            send(d, aid, THANKS_TITLE, THANKS_BODY, "thanks")


def next_license_id(d, site):
    return d.execute("SELECT coalesce(max(id),0)+1 FROM licenses WHERE site=?", (site,)).fetchone()[0]


def site_license_id(d, account, site):
    """The account's license id on a game site, creating the row the first time (caller commits)."""
    row = d.execute("SELECT license_id FROM account_licenses WHERE account_id=? AND site=?", (account["id"], site)).fetchone()
    if row:
        return row[0]
    lid = next_license_id(d, site)
    d.execute(
        "INSERT INTO licenses(site,id,key_hash,games,enabled,buyer,assigned_at,created_at,device_limit) VALUES(?,?,?,'[]',1,?,?,?,100)",
        (site, lid, account["key_hash"], account["buyer"], account["assigned_at"], now()),
    )
    if account["code"] and not d.execute("SELECT 1 FROM license_keys WHERE site=? AND code=?", (site, account["code"])).fetchone():
        d.execute("INSERT INTO license_keys(site,license_id,code) VALUES(?,?,?)", (site, lid, account["code"]))
    d.execute("INSERT INTO account_licenses(account_id,site,license_id) VALUES(?,?,?)", (account["id"], site, lid))
    d.execute(
        "INSERT OR IGNORE INTO profiles(site,license_id,nickname,avatar,avatar_ver) VALUES(?,?,?,?,?)",
        (site, lid, account["nickname"], account["avatar"], account["avatar_ver"]),
    )
    return lid


def sync_profile(d, aid):
    """Copies the account's nickname and avatar into each of its sites' profiles (rankings and rooms read those)."""
    a = d.execute("SELECT nickname,avatar,avatar_ver FROM accounts WHERE id=?", (aid,)).fetchone()
    for site, lid in d.execute("SELECT site,license_id FROM account_licenses WHERE account_id=?", (aid,)).fetchall():
        d.execute("INSERT OR IGNORE INTO profiles(site,license_id) VALUES(?,?)", (site, lid))
        # avatar_ver only grows, so the avatar's address (…?v=) changes on every site
        d.execute(
            "UPDATE profiles SET nickname=?,avatar_ver=CASE WHEN ? IS NULL THEN 0 WHEN avatar IS ? THEN avatar_ver"
            " ELSE max(avatar_ver+1,?) END,avatar=? WHERE site=? AND license_id=?",
            (a[0], a[1], a[1], a[2], a[1], site, lid),
        )


def merge(d, keep, other):
    """Moves everything of account `other` into account `keep` (the caller holds the write lock and commits).
    Subjects and terms, browsers, messages, papers and the WeChat binding move; on a site where both have a license,
    the other one's scores, plays, feedback and essays move to the kept license and its stars are recounted."""
    k, o = keep["id"], other["id"]
    d.execute(
        "INSERT OR IGNORE INTO account_terms(account_id,subject,term,created_at) SELECT ?,subject,term,created_at"
        " FROM account_terms WHERE account_id=?",
        (k, o),
    )
    d.execute(
        "INSERT OR IGNORE INTO account_devices SELECT ?,token_hash,label,created_at,last_seen FROM account_devices WHERE account_id=?",
        (k, o),
    )
    d.execute("DELETE FROM account_devices WHERE account_id=?", (o,))
    d.execute("UPDATE messages SET account_id=? WHERE account_id=?", (k, o))
    d.execute("UPDATE paper_attempts SET account_id=? WHERE account_id=?", (k, o))
    d.execute("UPDATE paper_draws SET account_id=? WHERE account_id=?", (k, o))
    devices = d.execute("SELECT count(*) FROM account_devices WHERE account_id=?", (k,)).fetchone()[0]
    limit = min(100, max(keep["device_limit"], other["device_limit"], devices))
    openid = keep["wx_openid"] or other["wx_openid"]
    d.execute("UPDATE accounts SET wx_openid=NULL,merged_into=?,enabled=0 WHERE id=?", (k, o))
    d.execute(
        "UPDATE accounts SET device_limit=?,wx_openid=?,nickname=?,avatar=?,avatar_ver=?,grade=? WHERE id=?",
        (
            limit,
            openid,
            keep["nickname"] or other["nickname"],
            keep["avatar"] if keep["avatar_ver"] else other["avatar"],
            max(keep["avatar_ver"], other["avatar_ver"]),
            keep["grade"] or other["grade"],
            k,
        ),
    )
    mine = dict(d.execute("SELECT site,license_id FROM account_licenses WHERE account_id=?", (k,)).fetchall())
    for site, olid in d.execute("SELECT site,license_id FROM account_licenses WHERE account_id=?", (o,)).fetchall():
        d.execute("DELETE FROM account_licenses WHERE account_id=? AND site=?", (o, site))
        if site not in mine:
            d.execute("INSERT INTO account_licenses(account_id,site,license_id) VALUES(?,?,?)", (k, site, olid))
            continue
        klid = mine[site]
        for table in ("scores", "plays", "feedback"):
            d.execute(f"UPDATE {table} SET license_id=? WHERE site=? AND license_id=?", (klid, site, olid))
        d.execute("UPDATE ess_solo SET license_id=? WHERE site=? AND license_id=?", (klid, site, olid))
        d.execute("UPDATE classes SET owner=? WHERE site=? AND owner=?", (klid, site, olid))
        theirs = d.execute("SELECT class_id FROM profiles WHERE site=? AND license_id=?", (site, olid)).fetchone()
        d.execute("INSERT OR IGNORE INTO profiles(site,license_id) VALUES(?,?)", (site, klid))
        if theirs and theirs[0]:
            d.execute(
                "UPDATE profiles SET class_id=coalesce(class_id,?) WHERE site=? AND license_id=?", (theirs[0], site, klid)
            )
        d.execute("UPDATE profiles SET class_id=NULL WHERE site=? AND license_id=?", (site, olid))
        total = d.execute(
            "SELECT coalesce(sum(points),0) FROM scores WHERE site=? AND license_id=?", (site, klid)
        ).fetchone()[0]
        stars, progress = ranks.replay(total)
        d.execute(
            "UPDATE profiles SET rank_stars=?,rank_progress=? WHERE site=? AND license_id=?", (stars, progress, site, klid)
        )
    sync_profile(d, k)


def audit(d, action, aid=None, details=""):
    d.execute(
        "INSERT INTO audit(site,created_at,action,license_id,details) VALUES('account',?,?,?,?)",
        (now(), action, aid, details if isinstance(details, str) else json.dumps(details, ensure_ascii=False)),
    )
