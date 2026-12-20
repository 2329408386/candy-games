"""在线购买: a subject of a term (一学期一科) for PRICE fen, paid with 微信支付 (core/wxpay.py).

- In the Android mini program the web page places a JSAPI order and opens the mini program's pages/pay, which calls
  wx.requestPayment. iOS mini programs may not sell virtual goods with ordinary WeChat Pay: there the page explains
  how to buy on an Android phone or on a computer instead (the address to copy).
- On a computer the page places a Native order and shows its QR code; the buyer must be signed in first (微信扫码登录,
  core/wxlogin.py), so the phone's mini program opens the same account.
- In other phone browsers it points to the mini program or a computer.

An order (pay_orders) is paid when WeChat's notification arrives (/pay/notify) or when polling asks WeChat
(/api/pay/status, also 「查单」 in the back office): fulfil() then adds its terms to the account, exactly once.
"""

import json, re, secrets, time
from flask import jsonify, render_template, request, url_for
from . import account_store as store, accounts, wxpay
from .app import GRADES, admin_only, db, in_miniprogram, json_body, json_fail as fail, limited, picked_term

PRICE = 1990  # fen, one subject of one term
ORDER_SECONDS = 30 * 60
SITE_URL = "https://ihuixue.com.cn"
STATUS_NAMES = {"pending": "待支付", "paid": "已支付", "closed": "已关闭", "failed": "下单失败", "review": "金额不符待核对"}


def client_kind():
    """mp (Android or desktop mini program), mp_ios, pc (a computer browser) or phone (another phone browser)."""
    ua = request.headers.get("User-Agent", "")
    ios = re.search(r"iPhone|iPad|iPod", ua)
    if in_miniprogram():
        return "mp_ios" if ios else "mp"
    if ios or re.search(r"Android|Mobile|HarmonyOS", ua):
        return "phone"
    return "pc"


def item_names(items):
    return [store.SUBJECT_NAMES[s] + GRADES[t] for s, t in items]


def description(items):
    names = [store.SUBJECT_NAMES[s] + GRADES[t][0] + GRADES[t][-2] for s, t in items]
    return "敏而惠学-" + (names[0] if len(names) == 1 else f"{names[0]}等{len(names)}项")


def parse_items(raw):
    """[[subject, term], …] from the page: known pairs, without repeats, in order; None when malformed."""
    if not isinstance(raw, list) or not 0 < len(raw) <= len(store.SUBJECTS) * len(store.TERMS):
        return None
    found = []
    for pair in raw:
        if not (isinstance(pair, list) and len(pair) == 2 and pair[0] in store.SUBJECTS and pair[1] in store.TERMS):
            return None
        if tuple(pair) not in found:
            found.append(tuple(pair))
    return sorted(found, key=lambda p: (store.TERMS.index(p[1]), store.SUBJECTS.index(p[0])))


def fulfil(d, order_no, transaction_id, total, payer=""):
    """Marks an order paid and adds its terms to the account, once (the caller commits). True when it was new."""
    row = d.execute("SELECT * FROM pay_orders WHERE id=?", (order_no,)).fetchone()
    if not row or row["status"] in ("paid", "review"):
        return False
    now = int(time.time())
    if total != row["amount"]:
        d.execute("UPDATE pay_orders SET status='review',transaction_id=?,paid_at=? WHERE id=?", (transaction_id, now, order_no))
        store.audit(d, "pay_amount_mismatch", row["account_id"], {"order": order_no, "paid": total, "amount": row["amount"]})
        return False
    d.execute(
        "UPDATE pay_orders SET status='paid',transaction_id=?,paid_at=?,payer=? WHERE id=?", (transaction_id, now, payer, order_no)
    )
    acct = store.resolve(d, row["account_id"])
    items = [tuple(p) for p in json.loads(row["items"])]
    store.grant(d, acct["id"], items)
    if not acct["grade"]:
        d.execute("UPDATE accounts SET grade=? WHERE id=?", (items[0][1], acct["id"]))
    store.send(
        d,
        acct["id"],
        "购买成功",
        f"已为你开通：{'、'.join(item_names(items))}。\n\n订单号 {order_no}，实付 {total / 100:.2f} 元。祝学习愉快！",
        "order",
    )
    store.audit(d, "pay_paid", acct["id"], {"order": order_no, "items": items, "amount": total})
    return True


def settle(order_no, recheck=False):
    """Asks WeChat about a pending order (recheck: also a closed or failed one, from the back office) and records the
    answer: paid, closed, or still pending."""
    d = db()
    row = d.execute("SELECT * FROM pay_orders WHERE id=?", (order_no,)).fetchone()
    if not row or row["status"] not in (("pending", "closed", "failed") if recheck else ("pending",)):
        return
    d.execute("UPDATE pay_orders SET checked_at=? WHERE id=?", (int(time.time()), order_no))
    d.commit()
    answer = wxpay.query(order_no)
    state = (answer or {}).get("trade_state")
    d.execute("BEGIN IMMEDIATE")
    if state == "SUCCESS":
        fulfil(d, order_no, answer.get("transaction_id", ""), (answer.get("amount") or {}).get("total"), (answer.get("payer") or {}).get("openid", ""))
    elif row["status"] != "pending":
        pass
    elif state in ("CLOSED", "REVOKED", "PAYERROR") or (
        row["created_at"] < time.time() - ORDER_SECONDS - 300 and state in (None, "NOTPAY")
    ):
        if state in (None, "NOTPAY"):
            d.commit()
            wxpay.close(order_no)  # after the order's time it can no longer be paid; close it at WeChat too
            d.execute("BEGIN IMMEDIATE")
        d.execute("UPDATE pay_orders SET status='closed' WHERE id=? AND status='pending'", (order_no,))
    d.commit()


def register(app):
    @app.get("/buy")
    def buy_page():
        acct = accounts.current_account()
        held = accounts.terms(acct) if acct else {s: [] for s in store.SUBJECTS}
        grade = request.args.get("grade")
        if grade not in store.TERMS:
            year, half = picked_term()
            grade = (acct and accounts.grade_of(acct)) or f"g{year}-t{half}"
        subject = request.args.get("subject") if request.args.get("subject") in store.SUBJECTS else ""
        return render_template(
            "buy.html",
            acct=acct,
            held=held,
            grade=grade,
            subject=subject,
            price=PRICE,
            kind=client_kind(),
            ready=wxpay.configured(),
            buy_url=SITE_URL + "/buy",
            subjects=[(s, store.SUBJECT_NAMES[s]) for s in store.SUBJECTS],
            terms=store.TERMS,
        )

    @app.post("/api/pay/order")
    def pay_order():
        kind = client_kind()
        if kind == "mp_ios":
            return fail("iOS 版小程序暂不支持购买，请用安卓手机或电脑购买")
        if kind == "phone":
            return fail("请在微信小程序或电脑浏览器里购买")
        if not wxpay.configured():
            return fail("在线支付暂未开通，请联系管理员", 503)
        if limited("pay_order", 20, 600):
            return fail("下单太频繁，请稍后再试", 429)
        items = parse_items(json_body().get("items"))
        if not items:
            return fail("请先选择要购买的学科和学期")
        d = db()
        acct = accounts.current_account()
        openid = None
        if kind == "mp":
            openid = accounts.wechat_here() or (acct and acct["wx_openid"])
            if not openid:
                return fail("请关闭小程序后重新打开，再来购买")
            if not acct:
                # A visitor in the mini program buys straight away: a new account bound to this WeChat.
                d.execute("BEGIN IMMEDIATE")
                if d.execute("SELECT 1 FROM accounts WHERE wx_openid=?", (openid,)).fetchone():
                    d.rollback()
                    return fail("这个微信已有账号，但本机未登录（设备数已满）。请在「我的」里解绑旧设备，或联系管理员")
                acct = accounts.new_wechat_account(d, openid)
                token = accounts.add_device(d, acct, "微信 · " + request.user_agent.string[:180])
                d.commit()
                accounts.sign_in(acct["id"], token)
        elif not acct:
            return fail("请先用微信扫码登录", 403, code="login")
        held = accounts.terms(acct)
        items = [(s, t) for s, t in items if t not in held[s]]
        if not items:
            return fail("所选的学科都已经开通了")
        amount = PRICE * len(items)
        order_no = time.strftime("%Y%m%d%H%M%S") + secrets.token_hex(5).upper()
        d.execute(
            "INSERT INTO pay_orders(id,account_id,items,amount,channel,status,created_at) VALUES(?,?,?,?,?,'pending',?)",
            (order_no, acct["id"], json.dumps(items), amount, "jsapi" if kind == "mp" else "native", int(time.time())),
        )
        d.commit()
        try:
            if kind == "mp":
                answer = {"pay": wxpay.jsapi(order_no, description(items), amount, openid, ORDER_SECONDS)}
            else:
                import segno

                code_url = wxpay.native(order_no, description(items), amount, ORDER_SECONDS)
                answer = {"qr": segno.make(code_url, error="m").svg_data_uri(scale=6, border=2)}
        except wxpay.PayError as e:
            d.execute("UPDATE pay_orders SET status='failed',error=? WHERE id=?", (str(e)[:300], order_no))
            d.commit()
            return fail(str(e), 502)
        return jsonify(ok=True, order=order_no, amount=amount, items=item_names(items), **answer)

    @app.get("/api/pay/status")
    def pay_status():
        acct = accounts.current_account()
        order_no = request.args.get("order", "")
        row = acct and db().execute("SELECT * FROM pay_orders WHERE id=? AND account_id=?", (order_no, acct["id"])).fetchone()
        if not row:
            return fail("找不到这个订单", 404)
        now = time.time()
        # WeChat's notification normally settles it; if it is late, ask WeChat (at most every 3 s per order).
        if row["status"] == "pending" and now - row["created_at"] > 3 and now - (row["checked_at"] or 0) >= 3:
            try:
                settle(order_no)
            except wxpay.PayError:
                pass
            row = db().execute("SELECT * FROM pay_orders WHERE id=?", (order_no,)).fetchone()
        return jsonify(status=row["status"], name=STATUS_NAMES.get(row["status"], row["status"]))

    @app.post("/pay/notify")
    def pay_notify():
        """WeChat's payment notification (no CSRF token: it is signed, see core/app.py protect)."""
        body = request.get_data(as_text=True)
        if not wxpay.configured() or not wxpay.verify(request.headers, body):
            return jsonify(code="FAIL", message="签名错误"), 401
        try:
            event = json.loads(body)
        except ValueError:
            return jsonify(code="FAIL", message="格式错误"), 400
        data = wxpay.decrypt(event.get("resource") or {}) if isinstance(event, dict) else None
        if data is None:
            return jsonify(code="FAIL", message="解密失败"), 400
        if data.get("trade_state") == "SUCCESS" and data.get("mchid") == wxpay.env("WXPAY_MCHID") and data.get("appid") == wxpay.env("WX_APPID"):
            d = db()
            d.execute("BEGIN IMMEDIATE")
            fulfil(
                d,
                str(data.get("out_trade_no", "")),
                data.get("transaction_id", ""),
                (data.get("amount") or {}).get("total"),
                (data.get("payer") or {}).get("openid", ""),
            )
            d.commit()
        return "", 204

    @app.get("/admin/orders")
    @admin_only
    def orders_admin():
        status = request.args.get("status", "")
        q = request.args.get("q", "").strip()
        where, args = [], []
        if status in STATUS_NAMES:
            where.append("o.status=?")
            args.append(status)
        if q:
            where.append("(o.id LIKE ? OR o.transaction_id=? OR a.code=? OR CAST(o.account_id AS TEXT)=?)")
            args += [f"%{q}%", q, q.upper(), q]
        rows = db().execute(
            "SELECT o.*,a.code FROM pay_orders o LEFT JOIN accounts a ON a.id=o.account_id"
            + (" WHERE " + " AND ".join(where) if where else "")
            + " ORDER BY o.created_at DESC LIMIT 300",
            args,
        ).fetchall()
        paid = db().execute(
            "SELECT count(*),coalesce(sum(amount),0) FROM pay_orders WHERE status='paid'"
        ).fetchone()
        return render_template(
            "orders_admin.html",
            rows=rows,
            status=status,
            q=q,
            names=STATUS_NAMES,
            paid=paid,
            item_names=lambda raw: "、".join(item_names(json.loads(raw))),
            ready=wxpay.configured(),
        )

    @app.post("/admin/orders/<order_no>/check")
    @admin_only
    def orders_check(order_no):
        from flask import flash, redirect

        try:
            settle(order_no, recheck=True)
            row = db().execute("SELECT status FROM pay_orders WHERE id=?", (order_no,)).fetchone()
            flash(f"订单 {order_no}：{STATUS_NAMES.get(row['status'], row['status']) if row else '不存在'}", "success")
        except wxpay.PayError as e:
            flash(f"查单失败：{e}", "error")
        return redirect(url_for("orders_admin", q=order_no))
