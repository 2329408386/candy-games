"""微信支付 API v3, with no SDK: JSAPI (wx.requestPayment in the mini program) and Native (a QR code on computers).

Configured in secret.env (see README 微信支付):
- WX_APPID: the mini program (also used by core/accounts.py); the merchant account is bound to it;
- WXPAY_MCHID, WXPAY_SERIAL (the merchant certificate's serial number), WXPAY_KEY_FILE (its apiclient_key.pem);
- WXPAY_APIV3_KEY: the 32-character key set in 商户平台, which encrypts notifications;
- WXPAY_PUB_KEY_ID, WXPAY_PUB_KEY_FILE: the 微信支付公钥 that signs WeChat's answers and notifications;
- WXPAY_NOTIFY_URL (default https://ihuixue.com.cn/pay/notify).
"""

import base64, json, os, secrets, time, urllib.error, urllib.parse, urllib.request
from functools import lru_cache
from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

HOST = "https://api.mch.weixin.qq.com"
SETTINGS = ("WX_APPID", "WXPAY_MCHID", "WXPAY_SERIAL", "WXPAY_KEY_FILE", "WXPAY_APIV3_KEY", "WXPAY_PUB_KEY_ID", "WXPAY_PUB_KEY_FILE")


class PayError(Exception):
    """A call to WeChat Pay failed; the message can be shown to the user."""


def env(name):
    return os.environ.get(name, "")


def configured():
    return all(env(name) for name in SETTINGS)


def notify_url():
    return env("WXPAY_NOTIFY_URL") or "https://ihuixue.com.cn/pay/notify"


@lru_cache(maxsize=4)
def _private_key(path):
    with open(path, "rb") as f:
        return serialization.load_pem_private_key(f.read(), None)


@lru_cache(maxsize=4)
def _public_key(path):
    with open(path, "rb") as f:
        return serialization.load_pem_public_key(f.read())


def sign(message):
    """Base64 SHA256-RSA signature of a message with the merchant's private key."""
    key = _private_key(env("WXPAY_KEY_FILE"))
    return base64.b64encode(key.sign(message.encode(), padding.PKCS1v15(), hashes.SHA256())).decode()


def verify(headers, body):
    """True when WeChat signed this answer or notification (微信支付公钥), and recently."""
    timestamp, nonce = headers.get("Wechatpay-Timestamp", ""), headers.get("Wechatpay-Nonce", "")
    signature, serial = headers.get("Wechatpay-Signature", ""), headers.get("Wechatpay-Serial", "")
    if not (timestamp.isdigit() and nonce and signature) or serial != env("WXPAY_PUB_KEY_ID"):
        return False
    if abs(time.time() - int(timestamp)) > 300:
        return False
    try:
        _public_key(env("WXPAY_PUB_KEY_FILE")).verify(
            base64.b64decode(signature), f"{timestamp}\n{nonce}\n{body}\n".encode(), padding.PKCS1v15(), hashes.SHA256()
        )
    except (InvalidSignature, ValueError):
        return False
    return True


def decrypt(resource):
    """The JSON inside a notification's encrypted resource (AEAD_AES_256_GCM with the APIv3 key), or None."""
    try:
        plain = AESGCM(env("WXPAY_APIV3_KEY").encode()).decrypt(
            resource["nonce"].encode(), base64.b64decode(resource["ciphertext"]), (resource.get("associated_data") or "").encode()
        )
        return json.loads(plain)
    except (InvalidTag, KeyError, TypeError, ValueError):
        return None


def request(method, path, body=None):
    """(HTTP status, JSON answer) of an API call. A successful answer must carry WeChat's signature."""
    data = "" if body is None else json.dumps(body, ensure_ascii=False, separators=(",", ":"))
    timestamp, nonce = str(int(time.time())), secrets.token_hex(16)
    signature = sign(f"{method}\n{path}\n{timestamp}\n{nonce}\n{data}\n")
    auth = (
        f'WECHATPAY2-SHA256-RSA2048 mchid="{env("WXPAY_MCHID")}",nonce_str="{nonce}",signature="{signature}",'
        f'timestamp="{timestamp}",serial_no="{env("WXPAY_SERIAL")}"'
    )
    req = urllib.request.Request(
        HOST + path,
        data=data.encode() if body is not None else None,
        method=method,
        headers={"Authorization": auth, "Accept": "application/json", "Content-Type": "application/json", "User-Agent": "candy-games-pay/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            status, headers, raw = r.status, r.headers, r.read().decode()
    except urllib.error.HTTPError as e:
        status, headers, raw = e.code, e.headers, e.read().decode(errors="replace")
    except OSError as e:
        raise PayError("连接微信支付失败，请稍后再试") from e
    if 200 <= status < 300 and not verify(headers, raw):
        raise PayError("微信支付的应答没有通过验签")
    try:
        return status, json.loads(raw) if raw else {}
    except ValueError:
        return status, {}


def expire_at(seconds):
    return time.strftime("%Y-%m-%dT%H:%M:%S+08:00", time.gmtime(time.time() + 8 * 3600 + seconds))


def _order(kind, out_trade_no, description, total, seconds, payer=None):
    body = {
        "appid": env("WX_APPID"),
        "mchid": env("WXPAY_MCHID"),
        "description": description,
        "out_trade_no": out_trade_no,
        "time_expire": expire_at(seconds),
        "notify_url": notify_url(),
        "amount": {"total": total, "currency": "CNY"},
    }
    if payer:
        body["payer"] = {"openid": payer}
    status, answer = request("POST", f"/v3/pay/transactions/{kind}", body)
    if status != 200:
        raise PayError(answer.get("message") or f"微信支付下单失败（{status}）")
    return answer


def jsapi(out_trade_no, description, total, openid, seconds):
    """Places a mini program order; returns wx.requestPayment's arguments."""
    prepay = _order("jsapi", out_trade_no, description, total, seconds, openid).get("prepay_id")
    if not prepay:
        raise PayError("微信支付下单失败")
    return payment_args(prepay)


def payment_args(prepay_id):
    timestamp, nonce, package = str(int(time.time())), secrets.token_hex(16), "prepay_id=" + prepay_id
    return {
        "timeStamp": timestamp,
        "nonceStr": nonce,
        "package": package,
        "signType": "RSA",
        "paySign": sign(f"{env('WX_APPID')}\n{timestamp}\n{nonce}\n{package}\n"),
    }


def native(out_trade_no, description, total, seconds):
    """Places a computer order; returns the code_url to show as a QR code."""
    url = _order("native", out_trade_no, description, total, seconds).get("code_url")
    if not url:
        raise PayError("微信支付下单失败")
    return url


def query(out_trade_no):
    """WeChat's record of an order (trade_state, transaction_id, amount, …), or None when it has none."""
    path = f"/v3/pay/transactions/out-trade-no/{urllib.parse.quote(out_trade_no)}?mchid={env('WXPAY_MCHID')}"
    status, answer = request("GET", path)
    if status == 200:
        return answer
    if status == 404 or answer.get("code") == "ORDER_NOT_EXIST":
        return None
    raise PayError(answer.get("message") or f"查询订单失败（{status}）")


def close(out_trade_no):
    path = f"/v3/pay/transactions/out-trade-no/{urllib.parse.quote(out_trade_no)}/close"
    status, answer = request("POST", path, {"mchid": env("WXPAY_MCHID")})
    if status not in (200, 204) and answer.get("code") not in ("ORDER_CLOSED", "ORDER_NOT_EXIST"):
        raise PayError(answer.get("message") or f"关闭订单失败（{status}）")
