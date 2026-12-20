"""One code for every subject: the account a browser is signed in with (see core/account_store.py for the data).

The sign-in is the cookie candy_account on path "/" — {"a": account id, "d": device token} signed with a key the three
game apps derive alike from CHINESE_SECRET (like the admin cookie) — so activating once opens 语文, 数学 and 英语.
Browsers signed in before accounts existed carry only their site's session (license + device): current_account()
finds the account through account_licenses and gives them the cookie (the migration copied their devices).

On every game site, current() (core/app.py) is the account's license row on that site (created when first needed);
a game is open when its term (site.game_grades, or a page of either math edition) is one of the account's terms for
that subject.

In the WeChat mini program the web-view's first address carries ?wxcode= (miniprogram/pages/web/web.js). The code
is exchanged for the user's openid (jscode2session, WX_APPID / WX_SECRET in secret.env): an openid bound to an
account signs this browser in (it takes a device slot); an unbound one is kept in the session and bound to the code
activated next. A signed-in account without a binding is bound right away. One WeChat user, one account.
"""

import hashlib, hmac, json, os, secrets, time, urllib.parse, urllib.request
from flask import abort, g, jsonify, redirect, render_template, request, session, url_for
from itsdangerous import BadSignature, URLSafeSerializer
from . import account_store as store
from .app import GRADES, KEY_ALPHABET, db, digest, in_miniprogram, json_body, json_fail as fail, limited, site

COOKIE = "candy_account"
WX_COOKIE = "candy_wx"  # the WeChat user of this mini program web-view (signed openid), for paying and scan logins
WX_COOKIE_AGE = 86400 * 30
COOKIE_AGE = 86400 * 3650
SUBJECT_SITES = store.SUBJECTS
EDITIONS = ("bsd", "rj")


def signer():
    key = hmac.new(os.environ.get("CHINESE_SECRET", "").encode(), b"candy-account", hashlib.sha256).hexdigest()
    return URLSafeSerializer(key, salt="account-v1")


def _usable(acct):
    return acct is not None and acct["enabled"] and acct["archived_at"] is None and acct["merged_into"] is None


def _signed_in(aid, token):
    """The account behind (id, device token), following merges, or None."""
    acct = store.resolve(db(), aid)
    if not _usable(acct):
        return None
    bound = db().execute(
        "SELECT 1 FROM account_devices WHERE account_id=? AND token_hash=?", (acct["id"], digest(token))
    ).fetchone()
    return acct if bound else None


def _legacy():
    """A browser signed in on this site before accounts existed: its license's account, if the device is known."""
    lid, token = session.get("license"), session.get("device")
    if not (lid and token) or site().kind != "games":
        return None, None
    row = db().execute("SELECT account_id FROM account_licenses WHERE site=? AND license_id=?", (site().key, lid)).fetchone()
    acct = row and _signed_in(row[0], token)
    return (acct, token) if acct else (None, None)


def current_account():
    """The signed-in account (a row of accounts) or None; cached for the request."""
    if "account" not in g:
        acct = token = None
        try:
            data = signer().loads(request.cookies.get(COOKIE, ""))
        except BadSignature:
            data = None
        if isinstance(data, dict) and isinstance(data.get("a"), int) and isinstance(data.get("d"), str):
            token = data["d"]
            acct = _signed_in(data["a"], token)
            if acct and acct["id"] != data["a"]:
                g.account_cookie = (acct["id"], token)  # merged: the cookie moves to the kept account
        if acct is None:
            acct, token = _legacy()
            if acct:
                g.account_cookie = (acct["id"], token)
        g.account, g.account_token = acct, token if acct else None
    return g.account


def sign_in(aid, token):
    g.account_cookie = (aid, token)
    for key in ("account", "current_row", "current_key"):
        g.pop(key, None)


def sign_out():
    g.account_cookie = None
    g.account, g.account_token = None, None
    g.pop("current_row", None)
    session.pop("license", None)


def after_request(response):
    """Writes or removes the sign-in cookie decided during the request (and the free-trial visitor cookie)."""
    if g.get("wx_cookie"):
        response.set_cookie(
            WX_COOKIE, signer().dumps({"o": g.wx_cookie}), max_age=WX_COOKIE_AGE, path="/", httponly=True, samesite="Lax"
        )
    if g.get("new_visitor"):
        response.set_cookie("candy_visitor", g.new_visitor, max_age=COOKIE_AGE, path="/", httponly=True, samesite="Lax")
    if "account_cookie" in g:
        if g.account_cookie:
            aid, token = g.account_cookie
            response.set_cookie(
                COOKIE, signer().dumps({"a": aid, "d": token}), max_age=COOKIE_AGE, path="/", httponly=True, samesite="Lax"
            )
        else:
            response.delete_cookie(COOKIE, path="/")
    return response


def touch():
    """Keeps 最近使用 of this browser current (at most one write an hour)."""
    acct, d = current_account(), db()
    if not acct or d.in_transaction:
        return
    now = int(time.time())
    d.execute(
        "UPDATE account_devices SET last_seen=? WHERE account_id=? AND token_hash=? AND last_seen<?",
        (now, acct["id"], digest(g.account_token), now - 3600),
    )
    d.commit()


# ---- what an account may use ----
def terms(acct=None, subject=None):
    """The account's terms: {subject: [terms]}, or one subject's list."""
    acct = acct or current_account()
    found = store.terms_of(db(), acct["id"]) if acct else {s: [] for s in SUBJECT_SITES}
    return found[subject] if subject else found


def site_license(acct):
    """The account's licenses row on this site, created the first time."""
    d = db()
    row = d.execute(
        "SELECT l.* FROM account_licenses al JOIN licenses l ON l.site=al.site AND l.id=al.license_id"
        " WHERE al.account_id=? AND al.site=?",
        (acct["id"], site().key),
    ).fetchone()
    if row:
        return row
    own = not d.in_transaction
    if own:
        d.execute("BEGIN IMMEDIATE")
    lid = store.site_license_id(d, acct, site().key)
    if own:
        d.commit()
    return d.execute("SELECT * FROM licenses WHERE site=? AND id=?", (site().key, lid)).fetchone()


def account_of_license(lid):
    acct = current_account()
    if acct and g.get("account_lid") == lid:
        return acct
    row = db().execute("SELECT account_id FROM account_licenses WHERE site=? AND license_id=?", (site().key, lid)).fetchone()
    return store.resolve(db(), row[0]) if row else None


def site_games(site_config, held):
    """The games of a game site that a set of its terms opens: every game of those terms, and on a site with
    editions every game on those terms' pages of each edition."""
    found = {game for game in site_config.games if site_config.game_grades[game] in held}
    for edition in site_config.editions:
        for term in held:
            found.update(site_config.page_games(edition, term))
    return [game for game in site_config.games if game in found]


def grade_of(acct):
    """The term the account picked (grade), else its first term."""
    held = store.held_terms(db(), acct["id"])
    return acct["grade"] if acct["grade"] in held else (held[0] if held else "")


# ---- activation ----
def device_count(aid):
    return db().execute("SELECT count(*) FROM account_devices WHERE account_id=?", (aid,)).fetchone()[0]


def normalize(key):
    return key.strip().upper().replace("-", "").replace(" ", "") if isinstance(key, str) else None


def activate(key):
    """Signs this browser in with a code: (account, None) or (None, (json error response))."""
    key = normalize(key)
    if key is None:
        return None, (jsonify(error="授权码格式不正确"), 400)
    token = g.get("account_token") if current_account() else None
    token = token or secrets.token_urlsafe(32)
    now = int(time.time())
    d = db()
    d.execute("BEGIN IMMEDIATE")
    acct = d.execute("SELECT * FROM accounts WHERE key_hash=?", (digest(key),)).fetchone()
    if not acct and d.execute(
        "SELECT 1 FROM licenses WHERE key_hash=? AND site IN ('chinese','math','english')", (digest(key),)
    ).fetchone():
        store.import_licenses(d)  # a site code made outside the account pages (manage.py, an older release)
        acct = d.execute("SELECT * FROM accounts WHERE key_hash=?", (digest(key),)).fetchone()
    acct = acct and store.resolve(d, acct["id"])  # a merged code still opens the account it went into
    if not _usable(acct) or not store.held_terms(d, acct["id"]):
        d.rollback()
        return None, (jsonify(error="授权码无效或已停用"), 403)
    bound = d.execute(
        "SELECT 1 FROM account_devices WHERE account_id=? AND token_hash=?", (acct["id"], digest(token))
    ).fetchone()
    count = device_count(acct["id"])
    if not bound and count >= acct["device_limit"]:
        d.rollback()
        return None, (
            jsonify(
                error=f"此授权码已绑定{acct['device_limit']}台设备，请联系管理员解绑",
                device_count=count,
                device_limit=acct["device_limit"],
            ),
            403,
        )
    if bound:
        d.execute(
            "UPDATE account_devices SET last_seen=? WHERE account_id=? AND token_hash=?", (now, acct["id"], digest(token))
        )
    else:
        d.execute(
            "INSERT INTO account_devices(account_id,token_hash,label,created_at,last_seen) VALUES(?,?,?,?,?)",
            (acct["id"], digest(token), request.user_agent.string[:200], now, now),
        )
    held = store.held_terms(d, acct["id"])
    if acct["grade"] not in held and len(held) == 1:
        d.execute("UPDATE accounts SET grade=? WHERE id=?", (held[0], acct["id"]))
    bind_pending_wechat(d, acct)
    d.commit()
    sign_in(acct["id"], token)
    g.account, g.account_token = store.resolve(d, acct["id"]), token
    return g.account, None


def activation_payload(acct):
    held = store.held_terms(db(), acct["id"])
    return dict(
        ok=True,
        terms=terms(acct),
        grade=grade_of(acct),
        pick_grade=len(held) > 1 and acct["grade"] not in held,
        device_count=device_count(acct["id"]),
        device_limit=acct["device_limit"],
    )


# ---- WeChat ----
def wechat_openid(code):
    """openid for a wx.login code, or None. Tests replace this function."""
    appid, secret = os.environ.get("WX_APPID", ""), os.environ.get("WX_SECRET", "")
    if not (appid and secret and code):
        return None
    query = urllib.parse.urlencode(
        {"appid": appid, "secret": secret, "js_code": code, "grant_type": "authorization_code"}
    )
    try:
        with urllib.request.urlopen("https://api.weixin.qq.com/sns/jscode2session?" + query, timeout=6) as r:
            data = json.loads(r.read().decode())
    except (OSError, ValueError):
        return None
    openid = data.get("openid") if isinstance(data, dict) else None
    return openid if isinstance(openid, str) and 5 < len(openid) < 100 else None


def wechat_here():
    """The openid of the WeChat user of this mini program browser (seen at the last ?wxcode=), or None."""
    if not in_miniprogram():
        return None
    try:
        data = signer().loads(request.cookies.get(WX_COOKIE, ""))
    except BadSignature:
        return None
    openid = data.get("o") if isinstance(data, dict) else None
    return openid if isinstance(openid, str) else None


def add_device(d, acct, label):
    """Binds a new browser to an account (inside a transaction): its token, or None when the account is full."""
    if device_count(acct["id"]) >= acct["device_limit"]:
        return None
    token, now = secrets.token_urlsafe(32), int(time.time())
    d.execute(
        "INSERT INTO account_devices(account_id,token_hash,label,created_at,last_seen) VALUES(?,?,?,?,?)",
        (acct["id"], digest(token), label[:200], now, now),
    )
    return token


def new_code(d):
    """A fresh 16-character code that no account or license uses."""
    while True:
        code = "".join(secrets.choice(KEY_ALPHABET) for _ in range(16))
        if not d.execute("SELECT 1 FROM accounts WHERE key_hash=?", (digest(code),)).fetchone() and not d.execute(
            "SELECT 1 FROM licenses WHERE key_hash=?", (digest(code),)
        ).fetchone():
            return code


def new_wechat_account(d, openid):
    """A new account bound to a WeChat user, with no terms yet (inside a transaction). It has a code like any other,
    shown on 「我的」, so it also opens in a browser without WeChat."""
    code, now = new_code(d), int(time.time())
    cur = d.execute(
        "INSERT INTO accounts(key_hash,code,buyer,created_at,assigned_at,wx_openid) VALUES(?,?,?,?,?,?)",
        (digest(code), code, "微信", now, now, openid),
    )
    store.audit(d, "wx_create", cur.lastrowid)
    return store.resolve(d, cur.lastrowid)


def bind_pending_wechat(d, acct):
    """Binds the WeChat user seen in this browser to the account, when neither is bound yet (inside a transaction)."""
    openid = session.get("wx_openid")
    if not openid or acct["wx_openid"]:
        return
    if not d.execute("SELECT 1 FROM accounts WHERE wx_openid=?", (openid,)).fetchone():
        d.execute("UPDATE accounts SET wx_openid=? WHERE id=?", (openid, acct["id"]))
        store.audit(d, "wx_bind", acct["id"])
    session.pop("wx_openid", None)


def wechat_login(code):
    """Handles ?wxcode=: signs in with the bound account, or remembers the openid until a code is activated."""
    if limited("wxcode", 60, 600):
        return
    openid = wechat_openid(code)
    if not openid:
        return
    g.wx_cookie = openid
    d = db()
    acct = current_account()
    d.execute("BEGIN IMMEDIATE")
    owner = d.execute("SELECT * FROM accounts WHERE wx_openid=?", (openid,)).fetchone()
    if acct:
        if not owner:
            session["wx_openid"] = openid
            bind_pending_wechat(d, acct)
        d.commit()
        return
    if not owner:
        session["wx_openid"] = openid
        d.commit()
        return
    owner = store.resolve(d, owner["id"])
    if not _usable(owner):
        d.rollback()
        return
    token = secrets.token_urlsafe(32)
    if device_count(owner["id"]) >= owner["device_limit"]:
        d.rollback()
        session["wx_notice"] = f"这个微信绑定的授权码已用满{owner['device_limit']}台设备，请联系管理员解绑旧设备。"
        return
    now = int(time.time())
    d.execute(
        "INSERT INTO account_devices(account_id,token_hash,label,created_at,last_seen) VALUES(?,?,?,?,?)",
        (owner["id"], digest(token), "微信 · " + request.user_agent.string[:180], now, now),
    )
    store.audit(d, "wx_login", owner["id"])
    d.commit()
    sign_in(owner["id"], token)


def before_request():
    """?wxcode= on any game page of the mini program: handled, then the same address without it."""
    code = request.args.get("wxcode")
    if code is None or request.method != "GET":
        return None
    if in_miniprogram() and isinstance(code, str) and 0 < len(code) < 200:
        wechat_login(code)
    args = request.args.to_dict(flat=False)
    args.pop("wxcode", None)
    query = urllib.parse.urlencode(args, doseq=True)
    return redirect(request.script_root + request.path + ("?" + query if query else ""))


# ---- messages ----
def unread(acct=None):
    acct = acct or current_account()
    if not acct:
        return 0
    return db().execute("SELECT count(*) FROM messages WHERE account_id=? AND read_at IS NULL", (acct["id"],)).fetchone()[0]


def overview(acct):
    """The header menu's summary of the signed-in account (once per request)."""
    if "account_overview" not in g:
        from .portal import student

        held = store.held_terms(db(), acct["id"])
        g.account_overview = dict(
            student(acct),
            grade_name=GRADES.get(grade_of(acct), ""),
            terms=len(held),
            devices=device_count(acct["id"]),
            device_limit=acct["device_limit"],
        )
    return g.account_overview


def grade_label(term, short=False):
    """'g3-t1' -> 三年级上册, or 三上 (short, for the phone header)."""
    name = GRADES.get(term, "")
    return name[0] + name[-2] if short and name else name


def register(app):
    """Account pages and APIs: on every game site the shared hooks; the pages live in the Chinese app (path /)."""
    app.after_request(after_request)
    app.before_request(before_request)
    app.jinja_env.globals.update(
        current_account=current_account,
        messages_unread=unread,
        account_terms=terms,
        account_held=lambda acct: store.held_terms(db(), acct["id"]),
        account_grade=grade_of,
        account_overview=overview,
        grade_label=grade_label,
    )
    if app.site.key != "chinese":
        return

    def account_or_403():
        acct = current_account()
        if not acct:
            abort(403)
        return acct

    @app.get("/messages")
    def messages_page():
        acct = current_account()
        if not acct:
            return redirect(url_for("home"))
        d = db()
        rows = d.execute("SELECT * FROM messages WHERE account_id=? ORDER BY id DESC LIMIT 100", (acct["id"],)).fetchall()
        if any(r["read_at"] is None for r in rows):
            d.execute("UPDATE messages SET read_at=? WHERE account_id=? AND read_at IS NULL", (int(time.time()), acct["id"]))
            d.commit()
        return render_template("messages.html", rows=rows)

    @app.get("/account/avatar.webp")
    def account_avatar():
        acct = account_or_403()
        if not acct["avatar"]:
            abort(404)
        from .app import image_response

        return image_response(acct["avatar"], "image/webp")  # the address carries ?v=<avatar_ver>

    @app.post("/api/account/grade")
    def pick_grade():
        acct = account_or_403()
        grade = json_body().get("grade")
        if grade not in store.held_terms(db(), acct["id"]):
            return fail("只能选择已开通的年级")
        db().execute("UPDATE accounts SET grade=? WHERE id=?", (grade, acct["id"]))
        db().commit()
        return jsonify(ok=True, grade=grade)

    @app.post("/api/account/edition")
    def pick_edition():
        acct = account_or_403()
        edition = json_body().get("edition")
        if edition not in EDITIONS:
            return fail("教材版本不正确")
        db().execute("UPDATE accounts SET math_edition=? WHERE id=?", (edition, acct["id"]))
        db().commit()
        return jsonify(ok=True)

    @app.post("/api/account/merge")
    def merge_code():
        acct = account_or_403()
        if limited("merge", 10, 600):
            return fail("尝试太频繁，请10分钟后再试", 429)
        key = normalize(json_body().get("key"))
        if not key:
            return fail("请输入要合并的授权码")
        d = db()
        d.execute("BEGIN IMMEDIATE")
        other = d.execute("SELECT * FROM accounts WHERE key_hash=?", (digest(key),)).fetchone()
        keep = store.resolve(d, acct["id"])
        if not other or other["archived_at"] is not None or not other["enabled"] and other["merged_into"] is None:
            return fail("授权码无效或已停用", 403)
        if other["merged_into"] is not None or other["id"] == keep["id"]:
            return fail("这个授权码已经在当前账号里了")
        store.merge(d, keep, other)
        store.audit(d, "merge", keep["id"], {"merged": other["id"]})
        d.commit()
        return jsonify(ok=True, terms=terms(store.resolve(d, keep["id"])))

    @app.post("/api/account/wx/unbind")
    def wx_unbind():
        acct = account_or_403()
        db().execute("UPDATE accounts SET wx_openid=NULL WHERE id=?", (acct["id"],))
        store.audit(db(), "wx_unbind", acct["id"])
        db().commit()
        return jsonify(ok=True)
