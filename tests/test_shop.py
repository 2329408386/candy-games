"""在线购买 (core/shop.py, core/wxpay.py) and 微信扫码登录 (core/wxlogin.py), with WeChat replaced by test keys."""

import base64, json, os, time
import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from conftest import KEYS, SiteClient

ANDROID_MP = "Mozilla/5.0 (Linux; Android 14; Pixel 8) MicroMessenger/8.0.50 miniProgram/wx6c550bdad41f6922"
IOS_MP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) MicroMessenger/8.0.50 miniProgram/wx6c550bdad41f6922"
IOS_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1"
PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
APIV3 = "K" * 32


@pytest.fixture(autouse=True)
def leaves_no_accounts(db):
    """Accounts these tests create (and their licenses, orders, logins) are removed again: other tests count on
    the seed's license ids (test_social's extra users take ids from 10)."""
    before = db.execute("SELECT max(id) FROM accounts").fetchone()[0]
    yield
    new = f"(SELECT id FROM accounts WHERE id>{before})"
    for site, lid in db.execute(f"SELECT site,license_id FROM account_licenses WHERE account_id IN {new}").fetchall():
        for table, column in (("license_keys", "license_id"), ("profiles", "license_id"), ("licenses", "id")):
            db.execute(f"DELETE FROM {table} WHERE site=? AND {column}=?", (site, lid))
    for table in ("account_licenses", "account_terms", "account_devices", "messages"):
        db.execute(f"DELETE FROM {table} WHERE account_id IN {new}")
    db.execute(f"DELETE FROM accounts WHERE id>{before}")
    db.execute("DELETE FROM pay_orders")
    db.execute("DELETE FROM wx_logins")
    db.execute("DELETE FROM messages WHERE kind='order'")
    db.commit()


def ua_client(ua):
    """A client of the Chinese app whose browser is `ua`."""
    from werkzeug.test import Client
    from conftest import _app_with_addr

    def app(environ, start):
        environ["HTTP_USER_AGENT"] = ua
        return _app_with_addr(environ, start)

    c = SiteClient("chinese")
    c.c = Client(app)
    return c


def pem(key, private):
    if private:
        return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    return key.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)


@pytest.fixture
def pay(monkeypatch, tmp_path):
    """WeChat Pay configured with fresh keys; WeChat's own key (wechat) signs notifications. Calls to the API are
    answered by pay.answers (a dict: path prefix -> (status, json)) and recorded in pay.calls."""
    from core import wxpay

    merchant, wechat = (rsa.generate_private_key(public_exponent=65537, key_size=2048) for _ in range(2))
    (tmp_path / "key.pem").write_bytes(pem(merchant, True))
    (tmp_path / "pub.pem").write_bytes(pem(wechat, False))
    for name, value in dict(
        WX_APPID="wx6c550bdad41f6922",
        WXPAY_MCHID="1900000001",
        WXPAY_SERIAL="ABC123",
        WXPAY_KEY_FILE=str(tmp_path / "key.pem"),
        WXPAY_APIV3_KEY=APIV3,
        WXPAY_PUB_KEY_ID="PUB_KEY_ID_TEST",
        WXPAY_PUB_KEY_FILE=str(tmp_path / "pub.pem"),
    ).items():
        monkeypatch.setenv(name, value)
    wxpay._private_key.cache_clear()
    wxpay._public_key.cache_clear()

    class Fake:
        calls, answers = [], {}

        def request(self, method, path, body=None):
            self.calls.append((method, path, body))
            for prefix, answer in self.answers.items():
                if path.startswith(prefix):
                    return answer
            raise AssertionError("unexpected call " + path)

        def headers(self, body, serial="PUB_KEY_ID_TEST", key=None):
            ts, nonce = str(int(time.time())), "n" * 16
            sig = (key or wechat).sign(f"{ts}\n{nonce}\n{body}\n".encode(), padding.PKCS1v15(), hashes.SHA256())
            return {
                "Wechatpay-Timestamp": ts,
                "Wechatpay-Nonce": nonce,
                "Wechatpay-Signature": base64.b64encode(sig).decode(),
                "Wechatpay-Serial": serial,
                "Content-Type": "application/json",
            }

        def notify(self, client, data, **kw):
            nonce = "abcdefghijkl"
            cipher = AESGCM(APIV3.encode()).encrypt(nonce.encode(), json.dumps(data).encode(), b"transaction")
            body = json.dumps(
                {
                    "id": "evt",
                    "event_type": "TRANSACTION.SUCCESS",
                    "resource": {"algorithm": "AEAD_AES_256_GCM", "ciphertext": base64.b64encode(cipher).decode(), "nonce": nonce, "associated_data": "transaction"},
                }
            )
            return client.c.post("/pay/notify", data=body, headers=self.headers(body, **kw))

    fake = Fake()
    fake.calls, fake.answers, fake.merchant, fake.wechat = [], {}, merchant, wechat
    fake.answers["/v3/pay/transactions/jsapi"] = (200, {"prepay_id": "wx_prepay_1"})
    fake.answers["/v3/pay/transactions/native"] = (200, {"code_url": "weixin://wxpay/bizpayurl?pr=test"})
    monkeypatch.setattr(wxpay, "request", fake.request)
    return fake


def paid(order, total, openid="payer-openid"):
    return {
        "mchid": "1900000001",
        "appid": "wx6c550bdad41f6922",
        "out_trade_no": order,
        "transaction_id": "4200000000" + order[-8:],
        "trade_state": "SUCCESS",
        "amount": {"total": total, "payer_total": total, "currency": "CNY"},
        "payer": {"openid": openid},
    }


def terms(db, aid):
    from core.account_store import terms_of

    return terms_of(db, aid)


def code_account(db, site="chinese"):
    from core.app import digest

    return db.execute("SELECT * FROM accounts WHERE key_hash=?", (digest(KEYS[site]),)).fetchone()


def test_signatures_and_notification_decryption(pay):
    from core import wxpay

    args = wxpay.payment_args("wx_prepay_9")
    message = f"wx6c550bdad41f6922\n{args['timeStamp']}\n{args['nonceStr']}\nprepay_id=wx_prepay_9\n".encode()
    pay.merchant.public_key().verify(base64.b64decode(args["paySign"]), message, padding.PKCS1v15(), hashes.SHA256())
    assert args["package"] == "prepay_id=wx_prepay_9" and args["signType"] == "RSA"
    body = '{"a":1}'
    assert wxpay.verify(pay.headers(body), body)
    assert not wxpay.verify(pay.headers(body), body + " "), "a changed body fails"
    assert not wxpay.verify(pay.headers(body, serial="PUB_KEY_ID_OTHER"), body), "another key id fails"
    assert not wxpay.verify(pay.headers(body, key=pay.merchant), body), "a key that is not WeChat's fails"
    stale = pay.headers(body)
    stale["Wechatpay-Timestamp"] = str(int(time.time()) - 3600)
    assert not wxpay.verify(stale, body), "an old notification fails"
    cipher = AESGCM(APIV3.encode()).encrypt(b"123456789012", b'{"x":2}', b"")
    assert wxpay.decrypt({"nonce": "123456789012", "ciphertext": base64.b64encode(cipher).decode()}) == {"x": 2}
    assert wxpay.decrypt({"nonce": "123456789012", "ciphertext": "AAAA"}) is None


def test_computer_buys_with_a_qr_code_and_the_notification_opens_the_terms(pay, db):
    c = ua_client(PC)
    r = c.post("/api/pay/order", json={"items": [["math", "g4-t1"]]})
    assert r.status_code == 403 and r.get_json()["code"] == "login", "a computer signs in first"
    assert "微信扫码登录" in c.get("/buy").get_data(as_text=True)
    assert c.activate(KEYS["chinese"]).status_code == 200
    assert c.post("/api/pay/order", json={"items": [["chinese", "g3-t1"]]}).get_json()["error"] == "所选的学科都已经开通了"
    assert c.post("/api/pay/order", json={"items": [["music", "g3-t1"]]}).status_code == 400
    r = c.post("/api/pay/order", json={"items": [["english", "g4-t1"], ["math", "g4-t1"], ["chinese", "g3-t1"], ["math", "g4-t1"]]})
    data = r.get_json()
    assert r.status_code == 200 and data["amount"] == 3980, "held and repeated items are not charged"
    assert data["qr"].startswith("data:image/svg+xml")
    method, path, body = pay.calls[-1]
    assert path == "/v3/pay/transactions/native" and body["amount"] == {"total": 3980, "currency": "CNY"}
    assert body["description"] == "敏而惠学-数学四上等2项" and body["notify_url"].endswith("/pay/notify")
    order = data["order"]
    acct = code_account(db)
    assert "g4-t1" not in terms(db, acct["id"])["math"]
    assert c.get("/api/pay/status?order=" + order).get_json()["status"] == "pending"
    assert SiteClient("chinese").get("/api/pay/status?order=" + order).status_code == 404, "only the buyer sees it"

    stranger = SiteClient("chinese")
    assert pay.notify(stranger, paid(order, 3980), key=pay.merchant).status_code == 401, "a forged notification is refused"
    assert pay.notify(stranger, paid(order, 3980)).status_code == 204
    assert pay.notify(stranger, paid(order, 3980)).status_code == 204, "a repeated notification is fine"
    held = terms(db, acct["id"])
    assert "g4-t1" in held["math"] and "g4-t1" in held["english"] and "g4-t1" not in held["chinese"]
    assert db.execute("SELECT count(*) FROM audit WHERE action='pay_paid' AND details LIKE ?", (f'%{order}%',)).fetchone()[0] == 1
    assert db.execute("SELECT count(*) FROM messages WHERE account_id=? AND kind='order'", (acct["id"],)).fetchone()[0] == 1
    row = db.execute("SELECT * FROM pay_orders WHERE id=?", (order,)).fetchone()
    assert row["status"] == "paid" and row["transaction_id"] and row["payer"] == "payer-openid"
    assert c.get("/api/pay/status?order=" + order).get_json()["status"] == "paid"
    # the back office lists it
    admin = SiteClient("chinese")
    admin.login()
    page = admin.get("/admin/orders").get_data(as_text=True)
    assert order in page and "数学四年级上册" in page and "¥39.80" in page
    db.execute("DELETE FROM account_terms WHERE account_id=? AND term='g4-t1'", (acct["id"],))
    db.commit()


def test_a_wrong_amount_is_held_for_review(pay, db):
    c = ua_client(PC)
    c.activate(KEYS["chinese"])
    order = c.post("/api/pay/order", json={"items": [["math", "g5-t1"]]}).get_json()["order"]
    assert pay.notify(c, paid(order, 1)).status_code == 204
    acct = code_account(db)
    assert "g5-t1" not in terms(db, acct["id"])["math"]
    assert db.execute("SELECT status FROM pay_orders WHERE id=?", (order,)).fetchone()[0] == "review"


def test_ios_mini_program_and_phone_browsers_do_not_pay_here(pay):
    ios = ua_client(IOS_MP)
    page = ios.get("/buy").get_data(as_text=True)
    assert "iOS 版微信小程序暂时不支持购买" in page and "https://ihuixue.com.cn/buy" in page and "复制网址" in page
    assert ios.post("/api/pay/order", json={"items": [["math", "g4-t1"]]}).status_code == 400
    phone = ua_client(IOS_SAFARI)
    assert "小程序购买" in phone.get("/buy").get_data(as_text=True)
    assert phone.post("/api/pay/order", json={"items": [["math", "g4-t1"]]}).status_code == 400
    assert not pay.calls


def test_a_visitor_in_the_android_mini_program_buys_and_gets_an_account(pay, db, monkeypatch):
    from core import accounts

    monkeypatch.setattr(accounts, "wechat_openid", lambda code: "openid-buyer-" + code)
    c = ua_client(ANDROID_MP)
    c.get("/?wxcode=v1")
    assert "微信支付" in c.get("/buy?grade=g2-t2&subject=math").get_data(as_text=True)
    data = c.post("/api/pay/order", json={"items": [["math", "g2-t2"]]}).get_json()
    assert data["amount"] == 1990 and data["pay"]["package"] == "prepay_id=wx_prepay_1"
    assert pay.calls[-1][2]["payer"] == {"openid": "openid-buyer-v1"}
    acct = db.execute("SELECT * FROM accounts WHERE wx_openid='openid-buyer-v1'").fetchone()
    assert acct and acct["code"] and not terms(db, acct["id"])["math"], "a new account, bound to this WeChat"
    # the notification is late: polling asks WeChat
    db.execute("UPDATE pay_orders SET created_at=created_at-10 WHERE id=?", (data["order"],))
    db.commit()
    pay.answers["/v3/pay/transactions/out-trade-no/"] = (200, paid(data["order"], 1990, "openid-buyer-v1"))
    assert c.get("/api/pay/status?order=" + data["order"]).get_json()["status"] == "paid"
    assert terms(db, acct["id"])["math"] == ["g2-t2"]
    assert db.execute("SELECT grade FROM accounts WHERE id=?", (acct["id"],)).fetchone()[0] == "g2-t2"
    assert "openid-buyer-v1" not in c.get("/me").get_data(as_text=True)
    assert acct["code"] in c.get("/me").get_data(as_text=True), "我的 shows its code"
    # the same WeChat on another phone is signed in to it
    other = ua_client(ANDROID_MP)
    other.get("/?wxcode=v1")
    assert acct["code"] in other.get("/me").get_data(as_text=True)


def test_scan_login_puts_the_computer_on_the_phones_account(db, monkeypatch):
    from core import accounts, wxlogin

    monkeypatch.setattr(accounts, "wechat_openid", lambda code: "openid-scan-" + code)
    monkeypatch.setattr(wxlogin, "wxacode", lambda scene: b"\xff\xd8jpeg" + scene.encode())
    pc = ua_client(PC)
    assert pc.get("/wxlogin?next=/buy").status_code == 200
    login = pc.post("/api/wxlogin/new", json={}).get_json()
    token = login["token"]
    assert pc.get(login["qr"]).data.startswith(b"\xff\xd8jpeg"), "the computer sees its code"
    assert SiteClient("chinese").get(login["qr"]).status_code == 404, "another browser does not"
    assert pc.get("/api/wxlogin/poll?t=" + token).get_json()["status"] == "pending"

    phone = ua_client(ANDROID_MP)
    phone.get("/?wxcode=p1")
    assert "确认登录" in phone.get("/wxlogin/scan?t=" + token).get_data(as_text=True)
    assert phone.post("/api/wxlogin/confirm", json={"t": token, "ok": True}).status_code == 200
    acct = db.execute("SELECT * FROM accounts WHERE wx_openid='openid-scan-p1'").fetchone()
    assert acct, "a WeChat without an account gets a new one"
    assert pc.get("/api/wxlogin/poll?t=" + token).get_json()["status"] == "done"
    assert acct["code"] in pc.get("/me").get_data(as_text=True), "the computer is signed in to it"
    assert acct["code"] in phone.get("/me").get_data(as_text=True), "and so is the phone"
    assert phone.post("/api/wxlogin/confirm", json={"t": token, "ok": True}).status_code == 400, "used once"
    assert "微信支付" in pc.get("/buy").get_data(as_text=True) or "在线支付正在开通中" in pc.get("/buy").get_data(as_text=True)

    # a computer signed in with a code: the scan binds this (new) WeChat to that code's account
    pc2 = ua_client(PC)
    pc2.activate(KEYS["chinese"])
    token = pc2.post("/api/wxlogin/new", json={}).get_json()["token"]
    phone2 = ua_client(ANDROID_MP)
    phone2.get("/?wxcode=p2")
    assert phone2.post("/api/wxlogin/confirm", json={"t": token, "ok": True}).status_code == 200
    assert pc2.get("/api/wxlogin/poll?t=" + token).get_json()["status"] == "done"
    assert code_account(db)["wx_openid"] == "openid-scan-p2"
    assert "我的授权" in phone2.get("/me").get_data(as_text=True)
    # cancelled on the phone
    token = pc2.post("/api/wxlogin/new", json={}).get_json()["token"]
    assert phone2.post("/api/wxlogin/confirm", json={"t": token, "ok": False}).status_code == 200
    assert pc2.get("/api/wxlogin/poll?t=" + token).get_json()["status"] == "cancelled"
    # outside the mini program nobody can confirm
    token = pc2.post("/api/wxlogin/new", json={}).get_json()["token"]
    assert pc.post("/api/wxlogin/confirm", json={"t": token, "ok": True}).status_code == 400
    db.execute("UPDATE accounts SET wx_openid=NULL WHERE id=?", (code_account(db)["id"],))
    db.commit()
