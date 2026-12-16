"""授权码 in the back office (Chinese app, /admin/accounts): one code for every subject, sold by subject × term.

Generate codes for chosen subject × term pairs, find and export them, and on a code's page change what it opens
(a parent buying another subject or the next term gets it on the same code), its device limit and browsers, its
WeChat binding, and send it a message. The game sites' own license pages hand over to these.
"""

import json, secrets, time
from flask import abort, flash, g, redirect, render_template, request, url_for
from itsdangerous import BadSignature, URLSafeSerializer
from flask import current_app
from . import account_store as store
from .app import GRADES, KEY_ALPHABET, admin_only, db, digest, integer_field, xlsx_download, xlsx_table

SUBJECTS = store.SUBJECT_NAMES
PER_PAGE = 50


def term_pairs(form):
    """The subject × term boxes ticked in a form (name "st", value "<subject>:<term>")."""
    pairs = []
    for value in form.getlist("st"):
        subject, _, term = value.partition(":")
        if subject in SUBJECTS and term in GRADES:
            pairs.append((subject, term))
    return list(dict.fromkeys(pairs))


def terms_label(found):
    """「语文 三上、数学 三上」 for {subject: [terms]}."""
    return "、".join(f"{SUBJECTS[s]} {GRADES[t]}" for s in SUBJECTS for t in found.get(s, []))


def filtered():
    where, params = ["merged_into IS NULL"], []
    state = request.args.get("state", "")
    where.append("archived_at IS NOT NULL" if state == "archived" else "archived_at IS NULL")
    q = request.args.get("q", "").strip()
    if q:
        where.append("(buyer LIKE ? OR key_hash=? OR CAST(id AS TEXT)=? OR code LIKE ?)")
        params += ["%" + q + "%", digest(q.upper().replace("-", "").replace(" ", "")), q, q.upper() + "%"]
    subject, term = request.args.get("subject", ""), request.args.get("term", "")
    if subject in SUBJECTS or term in GRADES:
        cond, extra = [], []
        if subject in SUBJECTS:
            cond.append("subject=?")
            extra.append(subject)
        if term in GRADES:
            cond.append("term=?")
            extra.append(term)
        where.append("EXISTS(SELECT 1 FROM account_terms t WHERE t.account_id=accounts.id AND " + " AND ".join(cond) + ")")
        params += extra
    if request.args.get("batch"):
        where.append("batch_id=?")
        params.append(request.args["batch"])
    if state == "assigned":
        where.append("assigned_at IS NOT NULL")
    elif state == "unassigned":
        where.append("assigned_at IS NULL AND enabled=1")
    elif state == "disabled":
        where.append("enabled=0")
    elif state == "used":
        where.append("EXISTS(SELECT 1 FROM account_devices x WHERE x.account_id=accounts.id)")
    elif state == "wechat":
        where.append("wx_openid IS NOT NULL")
    return " WHERE " + " AND ".join(where), params


def account_row(aid):
    row = db().execute("SELECT * FROM accounts WHERE id=?", (aid,)).fetchone()
    if not row:
        abort(404)
    return row


def mirror_enabled(d, aid, enabled):
    """Rankings read licenses.enabled: the account's site rows follow it."""
    d.execute(
        "UPDATE licenses SET enabled=? WHERE EXISTS(SELECT 1 FROM account_licenses al WHERE al.account_id=? AND"
        " al.site=licenses.site AND al.license_id=licenses.id)",
        (enabled, aid),
    )


def register(app):
    if app.site.key != "chinese":
        return

    @app.get("/admin/accounts")
    @admin_only
    def accounts_admin():
        where, params = filtered()
        d = db()
        total = d.execute("SELECT count(*) FROM accounts" + where, params).fetchone()[0]
        pages = max(1, (total + PER_PAGE - 1) // PER_PAGE)
        page = max(1, min(request.args.get("page", 1, type=int), pages))
        rows = d.execute(
            "SELECT *,(SELECT count(*) FROM account_devices x WHERE x.account_id=accounts.id) devices FROM accounts"
            + where
            + " ORDER BY id DESC LIMIT ? OFFSET ?",
            params + [PER_PAGE, (page - 1) * PER_PAGE],
        ).fetchall()
        stats = d.execute(
            "SELECT count(*) total,coalesce(sum(assigned_at IS NULL AND enabled=1),0) available,"
            "coalesce(sum(EXISTS(SELECT 1 FROM account_devices x WHERE x.account_id=accounts.id)),0) used,"
            "coalesce(sum(wx_openid IS NOT NULL),0) wechat,coalesce(sum(enabled=0),0) disabled"
            " FROM accounts WHERE archived_at IS NULL AND merged_into IS NULL"
        ).fetchone()
        query = request.args.to_dict()
        query.pop("page", None)
        return render_template(
            "accounts_admin.html",
            rows=rows,
            held={r["id"]: store.terms_of(d, r["id"]) for r in rows},
            terms_label=terms_label,
            stats=stats,
            total=total,
            page=page,
            pages=pages,
            subjects=SUBJECTS,
            previous=url_for("accounts_admin", **dict(query, page=page - 1)),
            next=url_for("accounts_admin", **dict(query, page=page + 1)),
            export_url=url_for("accounts_export", **query),
        )

    @app.route("/admin/accounts/new", methods=["GET", "POST"])
    @admin_only
    def accounts_new():
        signer = URLSafeSerializer(current_app.secret_key, salt="account-generation-v1")
        nonce = request.form.get("nonce", "") if request.method == "POST" else signer.dumps(secrets.token_hex(16))
        pairs = term_pairs(request.form) if request.method == "POST" else []
        error = ""
        if request.method == "POST":
            d = db()
            try:
                batch = signer.loads(nonce)
                if not pairs:
                    raise ValueError("请至少勾选一个学科和学期")
                try:
                    quantity = integer_field("quantity", 1, 1000)
                except ValueError:
                    raise ValueError("生成数量必须为1至1000的整数")
                try:
                    limit = integer_field("device_limit", 1, 100)
                except ValueError:
                    raise ValueError("设备上限必须为1至100的整数")
                buyer = request.form.get("buyer", "").strip()[:500]
                d.execute("BEGIN IMMEDIATE")
                if d.execute("SELECT 1 FROM accounts WHERE batch_id=?", (batch,)).fetchone():
                    raise ValueError("该表单已生成过授权码，请重新打开新增页面")
                now = int(time.time())
                for _ in range(quantity):
                    while True:
                        code = "".join(secrets.choice(KEY_ALPHABET) for _ in range(16))
                        taken = d.execute("SELECT 1 FROM accounts WHERE key_hash=?", (digest(code),)).fetchone() or d.execute(
                            "SELECT 1 FROM licenses WHERE key_hash=?", (digest(code),)
                        ).fetchone()
                        if not taken:
                            break
                    cur = d.execute(
                        "INSERT INTO accounts(key_hash,code,buyer,device_limit,created_at,assigned_at,batch_id,grade)"
                        " VALUES(?,?,?,?,?,?,?,?)",
                        (digest(code), code, buyer, limit, now, now if buyer else None, batch, pairs[0][1]),
                    )
                    store.grant(d, cur.lastrowid, pairs)
                store.audit(d, "generate", details={"batch": batch, "quantity": quantity, "terms": pairs, "device_limit": limit})
                d.commit()
                flash(f"已生成 {quantity} 个授权码（{terms_label({s: [t for x, t in pairs if x == s] for s in SUBJECTS})}），每码最多 {limit} 个浏览器。", "success")
                return redirect(url_for("accounts_admin", batch=batch))
            except BadSignature:
                error = "表单已失效，请重新打开新增页面"
            except ValueError as exc:
                error = str(exc)
            if d.in_transaction:
                d.rollback()
        return render_template(
            "account_new.html", nonce=nonce, pairs=pairs, error=error, subjects=SUBJECTS
        ), (400 if error else 200)

    @app.get("/admin/accounts/<int:aid>")
    @admin_only
    def account_detail(aid):
        row = account_row(aid)
        d = db()
        from sites import ALL_SITES

        return render_template(
            "account_detail.html",
            row=row,
            held=store.terms_of(d, aid),
            subjects=SUBJECTS,
            devices=d.execute("SELECT * FROM account_devices WHERE account_id=? ORDER BY created_at", (aid,)).fetchall(),
            links=[
                (ALL_SITES[s], lid)
                for s, lid in d.execute("SELECT site,license_id FROM account_licenses WHERE account_id=? ORDER BY site", (aid,))
            ],
            merged=d.execute("SELECT id,code FROM accounts WHERE merged_into=?", (aid,)).fetchall(),
            messages=d.execute("SELECT * FROM messages WHERE account_id=? ORDER BY id DESC LIMIT 20", (aid,)).fetchall(),
            papers=d.execute(
                "SELECT paper_id,score,total,created_at FROM paper_attempts WHERE account_id=? ORDER BY id DESC LIMIT 20", (aid,)
            ).fetchall(),
            events=d.execute(
                "SELECT * FROM audit WHERE site='account' AND license_id=? ORDER BY id DESC LIMIT 30", (aid,)
            ).fetchall(),
        )

    @app.post("/admin/accounts/<int:aid>/<action>")
    @admin_only
    def account_edit(aid, action):
        d = db()
        d.execute("BEGIN IMMEDIATE")
        row = account_row(aid)
        if row["archived_at"] is not None or row["merged_into"] is not None:
            d.rollback()
            abort(403, "归档或已合并的授权码只可查看")
        details = ""
        if action == "assign":
            buyer = request.form.get("buyer", "").strip()[:500]
            if not buyer:
                d.rollback()
                flash("请填写买家或订单备注", "error")
                return redirect(url_for("account_detail", aid=aid))
            d.execute("UPDATE accounts SET buyer=?,assigned_at=coalesce(assigned_at,?) WHERE id=?", (buyer, int(time.time()), aid))
            details = buyer
        elif action in ("enable", "disable"):
            d.execute("UPDATE accounts SET enabled=? WHERE id=?", (int(action == "enable"), aid))
            mirror_enabled(d, aid, int(action == "enable"))
        elif action == "terms":
            pairs = term_pairs(request.form)
            if not pairs:
                d.rollback()
                flash("请至少保留一个学科和学期", "error")
                return redirect(url_for("account_detail", aid=aid))
            before = terms_label(store.terms_of(d, aid))
            d.execute("DELETE FROM account_terms WHERE account_id=?", (aid,))
            store.grant(d, aid, pairs)
            details = {"before": before, "after": terms_label(store.terms_of(d, aid))}
        elif action == "limit":
            try:
                limit = integer_field("device_limit", 1, 100)
            except ValueError:
                d.rollback()
                flash("设备上限必须为1至100的整数", "error")
                return redirect(url_for("account_detail", aid=aid))
            count = d.execute("SELECT count(*) FROM account_devices WHERE account_id=?", (aid,)).fetchone()[0]
            if limit < count:
                d.rollback()
                flash(f"当前已绑定{count}个浏览器，请先解绑后再降低设备上限", "error")
                return redirect(url_for("account_detail", aid=aid))
            d.execute("UPDATE accounts SET device_limit=? WHERE id=?", (limit, aid))
            details = f"{row['device_limit']} → {limit}"
        elif action == "unbind":
            details = request.form.get("device", "")
            d.execute("DELETE FROM account_devices WHERE account_id=? AND token_hash=?", (aid, details))
        elif action == "wx_unbind":
            d.execute("UPDATE accounts SET wx_openid=NULL WHERE id=?", (aid,))
        elif action == "message":
            title = request.form.get("title", "").strip()[:60]
            body = request.form.get("body", "").strip()[:4000]
            if not title or not body:
                d.rollback()
                flash("请填写消息标题和内容", "error")
                return redirect(url_for("account_detail", aid=aid))
            store.send(d, aid, title, body, "admin")
            details = title
        else:
            d.rollback()
            abort(404)
        store.audit(d, action, aid, details)
        d.commit()
        flash("已保存更改", "success")
        return redirect(url_for("account_detail", aid=aid))

    @app.get("/admin/accounts/export")
    @admin_only
    def accounts_export():
        where, params = filtered()
        d = db()
        rows = d.execute("SELECT * FROM accounts" + where + " ORDER BY id", params).fetchall()
        store.audit(d, "export", details=str(len(rows)))
        d.commit()
        data = xlsx_table(
            ["编号", "授权码", "开通学科和学期", "最多设备", "状态", "买家备注", "微信"],
            [
                [
                    r["id"],
                    r["code"] or "",
                    terms_label(store.terms_of(d, r["id"])),
                    r["device_limit"],
                    "已归档" if r["archived_at"] is not None else ("启用" if r["enabled"] else "停用"),
                    r["buyer"],
                    "已绑定" if r["wx_openid"] else "",
                ]
                for r in rows
            ],
            [8, 22, 40, 10, 10, 28, 8],
            "授权码",
        )
        return xlsx_download(data, "授权码.xlsx")
