"""微信扫码登录 on computers: the phone's WeChat and the computer end up on one account.

/wxlogin (a computer) shows a mini program code (wxacode.getUnlimited, scene "l<token>"). Scanned with WeChat it opens
the mini program, whose pages/web/web turns the scene into /wxlogin/scan?t=<token>; the web-view signs in as usual
(?wxcode=, core/accounts.py). Confirming there picks the account:
  1. the account this WeChat is bound to;
  2. else the computer's account, when it has no WeChat yet (it gets bound);
  3. else the phone's account, when it has no WeChat yet (it gets bound);
  4. else a new account bound to this WeChat (no terms yet: buying adds them, core/shop.py).
The phone is signed in to it too, and the computer, polling, is signed in once it sees the confirmation.
A login lasts LOGIN_SECONDS; only the browser that asked for it (its csrf token) may take it.
"""

import json, os, secrets, time, urllib.request
from flask import abort, jsonify, redirect, render_template, request, url_for
from . import account_store as store, accounts
from .app import csrf, db, digest, in_miniprogram, json_body, json_fail as fail, limited

LOGIN_SECONDS = 300
_token = {"value": "", "until": 0}


def access_token():
    """The mini program's access token (stable_token, cached until shortly before it expires), or ''."""
    if _token["until"] > time.time():
        return _token["value"]
    appid, secret = os.environ.get("WX_APPID", ""), os.environ.get("WX_SECRET", "")
    if not (appid and secret):
        return ""
    body = json.dumps({"grant_type": "client_credential", "appid": appid, "secret": secret}).encode()
    req = urllib.request.Request("https://api.weixin.qq.com/cgi-bin/stable_token", data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=6) as r:
            data = json.loads(r.read().decode())
    except (OSError, ValueError):
        return ""
    if not isinstance(data, dict) or not data.get("access_token"):
        return ""
    _token.update(value=data["access_token"], until=time.time() + int(data.get("expires_in", 7200)) - 300)
    return _token["value"]


def wxacode(scene):
    """A mini program code image (JPEG bytes) opening pages/web/web with this scene, or None. Tests replace this."""
    token = access_token()
    if not token:
        return None
    body = {
        "scene": scene,
        "page": "pages/web/web",
        "check_path": False,
        "env_version": os.environ.get("WX_ENV_VERSION", "release"),
        "width": 430,
    }
    req = urllib.request.Request(
        "https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=" + token,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            data, kind = r.read(), r.headers.get("Content-Type", "")
    except OSError:
        return None
    if kind.startswith("image/"):
        return data
    if b"40001" in data or b"42001" in data:
        _token["until"] = 0  # the token went stale: fetch a new one next time
    return None


def login_row(token):
    row = db().execute("SELECT * FROM wx_logins WHERE token=?", (token,)).fetchone() if isinstance(token, str) else None
    if row and row["created_at"] < time.time() - LOGIN_SECONDS and row["status"] in ("pending", "confirmed"):
        return None
    return row


def usable(d, aid):
    acct = aid and store.resolve(d, aid)
    return acct if acct and acct["enabled"] and acct["archived_at"] is None else None


def choose(d, openid, computer, phone):
    """The account a confirmed scan signs in to (the order is in the module's notes); binds WeChat to it."""
    owner = d.execute("SELECT id FROM accounts WHERE wx_openid=?", (openid,)).fetchone()
    owner = owner and usable(d, owner[0])
    if owner:
        return owner
    for acct in (computer, phone):
        if acct and not acct["wx_openid"]:
            d.execute("UPDATE accounts SET wx_openid=? WHERE id=?", (openid, acct["id"]))
            store.audit(d, "wx_bind", acct["id"], "scan")
            return store.resolve(d, acct["id"])
    return accounts.new_wechat_account(d, openid)


def register(app):
    @app.get("/wxlogin")
    def wxlogin_page():
        """The computer's page: the mini program code to scan, then back to ?next= (a path of this site)."""
        target = request.args.get("next", "/")
        if not target.startswith("/") or target.startswith("//") or "\\" in target:
            target = "/"
        acct = accounts.current_account()
        if acct and acct["wx_openid"]:
            return redirect(target)
        return render_template("wxlogin.html", target=target, acct=acct, in_mp=in_miniprogram())

    @app.post("/api/wxlogin/new")
    def wxlogin_new():
        if in_miniprogram():
            return fail("请在电脑上打开这个页面")
        if limited("wxlogin", 30, 600):
            return fail("刷新太频繁，请稍后再试", 429)
        token = secrets.token_urlsafe(18)
        image = wxacode("l" + token)
        if not image:
            return fail("暂时拿不到登录二维码，请稍后刷新再试", 503)
        acct = accounts.current_account()
        d = db()
        d.execute("DELETE FROM wx_logins WHERE created_at<?", (int(time.time()) - 86400,))
        d.execute(
            "INSERT INTO wx_logins(token,creator,computer,status,qr,created_at) VALUES(?,?,?,'pending',?,?)",
            (token, digest(csrf()), acct["id"] if acct else None, image, int(time.time())),
        )
        d.commit()
        return jsonify(ok=True, token=token, qr=url_for("wxlogin_qr", token=token), seconds=LOGIN_SECONDS)

    @app.get("/wxlogin/<token>.jpg")
    def wxlogin_qr(token):
        row = login_row(token)
        if not row or row["creator"] != digest(csrf()) or not row["qr"]:
            abort(404)
        from .app import image_response

        return image_response(row["qr"], "image/jpeg")

    @app.get("/api/wxlogin/poll")
    def wxlogin_poll():
        row = login_row(request.args.get("t"))
        if not row or row["creator"] != digest(csrf()):
            return jsonify(status="expired")
        if row["status"] in ("pending", "cancelled", "done", "full"):
            return jsonify(status=row["status"], error=row["error"])
        d = db()
        d.execute("BEGIN IMMEDIATE")
        acct = usable(d, row["account"])
        mine = accounts.current_account()
        if not acct:
            d.execute("UPDATE wx_logins SET status='cancelled' WHERE token=?", (row["token"],))
            d.commit()
            return jsonify(status="cancelled")
        if not (mine and mine["id"] == acct["id"]):
            token = accounts.add_device(d, acct, "电脑 · " + request.user_agent.string[:180])
            if not token:
                error = f"这个微信的账号已绑定{acct['device_limit']}台设备，请先在手机上「我的」里解绑旧设备，或联系管理员。"
                d.execute("UPDATE wx_logins SET status='full',error=? WHERE token=?", (error, row["token"]))
                d.commit()
                return jsonify(status="full", error=error)
            accounts.sign_in(acct["id"], token)
        d.execute("UPDATE wx_logins SET status='done' WHERE token=?", (row["token"],))
        store.audit(d, "wx_scan_login", acct["id"])
        d.commit()
        return jsonify(status="done")

    @app.get("/wxlogin/scan")
    def wxlogin_scan():
        """The mini program's page after scanning: confirm signing in on the computer."""
        row = login_row(request.args.get("t"))
        state = "expired" if not row or row["status"] != "pending" else ("ok" if accounts.wechat_here() else "nowx")
        if not in_miniprogram():
            state = "notmp"
        return render_template("wxlogin_scan.html", state=state, token=request.args.get("t", ""))

    @app.post("/api/wxlogin/confirm")
    def wxlogin_confirm():
        body = json_body()
        openid = accounts.wechat_here()
        if not in_miniprogram() or not openid:
            return fail("请用微信扫码，在小程序里确认")
        row = login_row(body.get("t"))
        if not row or row["status"] != "pending":
            return fail("二维码已过期，请在电脑上刷新后重新扫码")
        d = db()
        if not body.get("ok"):
            d.execute("UPDATE wx_logins SET status='cancelled' WHERE token=?", (row["token"],))
            d.commit()
            return jsonify(ok=True)
        d.execute("BEGIN IMMEDIATE")
        phone = accounts.current_account()
        acct = choose(d, openid, usable(d, row["computer"]), phone)
        if not (phone and phone["id"] == acct["id"]):
            token = accounts.add_device(d, acct, "微信 · " + request.user_agent.string[:180])
            if token:
                accounts.sign_in(acct["id"], token)
        d.execute("UPDATE wx_logins SET status='confirmed',account=? WHERE token=?", (acct["id"], row["token"]))
        d.commit()
        return jsonify(ok=True)
