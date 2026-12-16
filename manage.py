import argparse, atexit, datetime, json, os, secrets, shutil, sqlite3, sys, time, zipfile
from pathlib import Path
from werkzeug.security import generate_password_hash
from core import schema
from core.app import ADMIN_SITE, admin_row, create_app, data_dir, db, licenses_xlsx, group_map, group_labels, GRADES
from sites import ALL_SITES as SITES

os.umask(0o077)
SITE_URLS = {
    "chinese": "http://39.106.16.99",
    "math": "http://39.106.16.99/math",
    "english": "http://39.106.16.99/english",
    "teacher": "http://39.106.16.99/teacher",
}


def site_dir(site):
    folder = data_dir() / site.key
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    return folder


def password_reset():
    """A new random password for the one admin of every back office, written to a private file."""
    password = secrets.token_urlsafe(20)
    db().execute(
        "INSERT INTO admin VALUES(?,?,1,1) ON CONFLICT(site) DO UPDATE SET password=excluded.password,must_change=1,version=version+1",
        (ADMIN_SITE, generate_password_hash(password)),
    )
    db().commit()
    path = data_dir() / "管理员初始凭据.txt"
    path.write_text(
        "后台：" + os.environ.get("SITE_URL", SITE_URLS["chinese"]).rstrip("/") + "/admin/login\n用户名：admin\n初始密码："
        + password
        + "\n所有站点的后台共用这个账号；首次登录必须修改密码。\n"
    )
    print("管理员凭据已写入私有文件：" + str(path))


def seed(site):
    # A fresh site gets one "A组" per semester holding every game; no license codes are generated.
    d = db()
    s = site.key
    if not d.execute("SELECT 1 FROM game_groups WHERE site=?", (s,)).fetchone():
        d.executemany(
            "INSERT INTO game_groups(site,id,grade,name,position) VALUES(?,?,?,?,0)",
            [(s, grade + "-a", grade, "A组") for grade in GRADES],
        )
        d.executemany(
            "INSERT INTO game_memberships(site,game,group_id) VALUES(?,?,?)",
            [(s, game, site.game_grades[game] + "-a") for game in site.games],
        )
        d.commit()
    if not admin_row():
        password_reset()
    print("初始化完成；未生成任何正式授权码")


def export(site):
    folder = site_dir(site) / "exports"
    folder.mkdir(exist_ok=True, mode=0o700)
    s = site.key
    groups = {
        "全部授权码": db()
        .execute("SELECT * FROM licenses WHERE site=? AND archived_at IS NULL ORDER BY id", (s,))
        .fetchall()
    }
    for gid in group_map():
        rows = (
            db()
            .execute(
                "SELECT * FROM licenses WHERE site=? AND archived_at IS NULL AND id IN (SELECT license_id FROM license_groups WHERE site=? AND group_id=?) ORDER BY id",
                (s, s, gid),
            )
            .fetchall()
        )
        if rows:
            groups[group_labels([gid])[0].replace("/", "-") + "-" + gid] = rows
    for old in [*folder.glob("*.csv"), *folder.glob("*.xlsx")]:
        old.unlink()
    for name, rows in groups.items():
        (folder / (name + ".xlsx")).write_bytes(licenses_xlsx(rows))
    with zipfile.ZipFile(site_dir(site) / "新服务器授权码-卖家专用.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(folder.glob("*.xlsx")):
            z.write(f, f.name)
    archived = (
        db().execute("SELECT * FROM licenses WHERE site=? AND archived_at IS NOT NULL ORDER BY id", (s,)).fetchall()
    )
    (site_dir(site) / "历史归档授权码-不可使用.xlsx").write_bytes(licenses_xlsx(archived))
    print("导出完成：" + str(folder))


def backup():
    root = data_dir() / "backups"
    root.mkdir(exist_ok=True, mode=0o700)
    folder = root / datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    folder.mkdir(mode=0o700)
    with sqlite3.connect(data_dir() / schema.DB_NAME) as source, sqlite3.connect(folder / schema.DB_NAME) as dest:
        source.backup(dest)
    if (data_dir() / "secret.env").exists():
        shutil.copy2(data_dir() / "secret.env", folder / "secret.env")
    # Old backups go after 3 days. One that cannot be removed (say it belongs to root) is only reported: the new
    # backup is made, and the timer must not fail for it.
    for f in root.iterdir():
        if f.is_dir() and f.stat().st_mtime < time.time() - 3 * 86400:
            try:
                shutil.rmtree(f)
            except OSError as e:
                print(f"旧备份删不掉，已跳过：{f}（{e.strerror}）", file=sys.stderr)
    print("备份完成：" + str(folder))


def give_back_to_owner():
    """Run as root (maintenance over ssh), the files this makes in the data folder — backups, exports, SQLite's -wal
    and -shm — would belong to root, and the service, which runs as the folder's owner, could not use or remove them
    (a root-owned backup once made every later backup fail its cleanup). At exit they are handed to that owner."""
    root = data_dir()
    if os.geteuid() != 0 or not root.exists():
        return
    owner = root.stat()
    if owner.st_uid == 0:
        return
    for path in [root, *root.rglob("*")]:
        try:
            if path.lstat().st_uid != owner.st_uid:
                os.lchown(path, owner.st_uid, owner.st_gid)
        except OSError:
            pass


def essay_reread(sid):
    """Grades a photographed essay again from its photos (read again, turned upright when taken sideways). What the
    student saw is replaced by the new grading (published by itself or after the teacher's review, as the assignment
    is set)."""
    from core.essay import enqueue

    d = db()
    row = d.execute("SELECT id,source,status FROM ess_submissions WHERE id=?", (sid,)).fetchone()
    if not row or row["source"] != "photo":
        raise SystemExit(f"没有编号为 {sid} 的拍照作文")
    d.execute("UPDATE ess_submissions SET text='',writing='',status='queued',hold='' WHERE id=?", (sid,))
    d.execute("UPDATE ess_images SET lines='' WHERE submission_id=?", (sid,))
    enqueue(sid)
    d.commit()
    print(f"作文 {sid} 已重新排队（原来是 {row['status']}），会从识别照片开始重新批改")


def essay_retext(sid, path):
    """Grades an essay again on corrected text from a file, without reading its photos again; also for one already
    published (the teacher's correction only takes essays waiting for review). What the student saw is replaced."""
    from core.essay import grade_corrected, grading

    d = db()
    row = d.execute("SELECT * FROM ess_submissions WHERE id=?", (sid,)).fetchone()
    if not row:
        raise SystemExit(f"没有编号为 {sid} 的作文")
    text = grading.clean_text(open(path, encoding="utf-8").read())
    if grading.char_count(text) < 20 or len(text) > grading.MAX_TEXT:
        raise SystemExit("作文太短或太长")
    grade_corrected(row, text)
    d.commit()
    print(f"作文 {sid} 已改好文字并重新排队（原来是 {row['status']}）")


def essay_recalibrate(max_id, dry_run=False):
    """Moves the line boxes of the photos already graded onto the handwriting, as the worker now does for new ones
    (core/essay/photo.py). Only where the red pen is drawn changes: no model is called, and the text and the marks
    stay. The boxes as they were go to essay-boxes-<time>.json in the data directory first (essay-unboxes restores them).
    max_id: the last photo read before the worker began calibrating; later ones are done already."""
    from core.essay import image_path, photo

    d = db()
    rows = d.execute(
        "SELECT i.id,i.lines,s.text FROM ess_images i JOIN ess_submissions s ON s.id=i.submission_id WHERE i.lines!='' AND i.id<=? ORDER BY i.id", (max_id,)
    ).fetchall()
    if not dry_run:
        backup = data_dir() / f"essay-boxes-{time.strftime('%Y%m%d-%H%M%S')}.json"
        backup.write_text(json.dumps({row["id"]: row["lines"] for row in rows}))
        print(f"原来的行框已存到 {backup}")
    changed = kept = failed = 0
    for row in rows:
        spots = json.loads(row["lines"])
        lines = [{"text": row["text"][s["s"] : s["e"]], "box": s["b"]} for s in spots]
        try:
            new, stats = photo.calibrate(image_path(row["id"]).read_bytes(), lines)
        except (OSError, ValueError) as e:
            failed += 1
            print(f"图片 {row['id']} 跳过：{e}")
            continue
        boxes = [line["box"] for line in new]
        if boxes == [s["b"] for s in spots]:
            kept += 1
            continue
        changed += 1
        print(f"图片 {row['id']}：{stats['moved']}/{stats['lines']} 行，最大移动 {stats['shift']} 行")
        if not dry_run:
            # Not if the teacher corrected the text in the meantime: that stored other positions.
            d.execute("UPDATE ess_images SET lines=? WHERE id=? AND lines=?", (json.dumps([{**s, "b": b} for s, b in zip(spots, boxes)]), row["id"], row["lines"]))
            d.commit()
    print(f"{'试算：' if dry_run else ''}共 {len(rows)} 张，校准 {changed} 张，保留原框 {kept} 张，跳过 {failed} 张")


def essay_fill_boxes(sid, dry_run=False):
    """Reads the one photo of an essay that has no line boxes again, for its boxes only, so the red pen can be drawn on
    the photos. The text, the marks and the score stay; the ocr step's model is called, not charged to the teacher."""
    from core.essay import grading, worker

    d = db()
    row = d.execute("SELECT text FROM ess_submissions WHERE id=?", (sid,)).fetchone()
    if not row:
        raise SystemExit(f"没有编号为 {sid} 的作文")
    images = d.execute("SELECT * FROM ess_images WHERE submission_id=? ORDER BY page", (sid,)).fetchall()
    spots = [json.loads(i["lines"] or "[]") for i in images]
    empty = [k for k, lines in enumerate(spots) if not lines]
    if len(empty) != 1:
        raise SystemExit(f"作文 {sid} 有 {len(empty)} 张照片缺行框，只处理正好缺一张的")
    k, text = empty[0], row["text"]
    img = images[k]
    start = spots[k - 1][-1]["e"] if k else 0
    end = spots[k + 1][0]["s"] if k + 1 < len(images) else len(text)
    meta = dict(license_id=0, submission_id=sid)
    read = lambda img, both_sides=False, slot=None: worker.read_page(d, img, len(images), meta, both_sides, slot)
    page = worker.read_for_boxes(read, img, read(img))
    if page["rotate"] or grading.missing_boxes(page) == len(page["lines"]):
        raise SystemExit(f"作文 {sid} 图片 {img['id']}：没有拿到能用的行框，没有改动")
    page = worker.calibrated(img, page)
    placed = grading.place_lines(text, start, end, page["lines"])
    if not placed:
        raise SystemExit(f"作文 {sid} 图片 {img['id']}：重读的文字和存着的对不上，没有改动")
    for s in placed:
        print(s["b"], text[s["s"] : s["e"]])
    if not dry_run:
        # Not if the teacher corrected the text in the meantime: that stored other positions.
        done = d.execute(
            "UPDATE ess_images SET lines=? WHERE id=? AND coalesce(lines,'') IN ('','[]')"
            " AND EXISTS(SELECT 1 FROM ess_submissions WHERE id=? AND text=?)",
            (json.dumps(placed), img["id"], sid, text),
        ).rowcount
        d.commit()
        if not done:
            raise SystemExit(f"作文 {sid} 在这期间改动过，没有写入")
    print(f"{'试算：' if dry_run else ''}作文 {sid} 图片 {img['id']}：{len(placed)} 行")


def essay_unboxes(path):
    """Puts back the line boxes saved by essay-recalibrate."""
    d = db()
    saved = json.loads(Path(path).read_text())
    for iid, lines in saved.items():
        d.execute("UPDATE ess_images SET lines=? WHERE id=?", (lines, int(iid)))
    d.commit()
    print(f"已恢复 {len(saved)} 张照片的行框")


def essay_drop_para():
    """Removes 分段 marks that sit where the child already began a paragraph, from the AI review and the published
    one (grading now drops them as they come in). Nothing else changes. Safe to run again."""
    from core.essay import grading

    d = db()
    rows = d.execute("SELECT r.submission_id,r.ai,r.final,s.text FROM ess_reviews r JOIN ess_submissions s ON s.id=r.submission_id").fetchall()
    for row in rows:
        changed, dropped = {}, 0
        for col in ("ai", "final"):
            if not row[col]:
                continue
            review = json.loads(row[col])
            keep = [m for m in review["marks"] if not (m["type"] == "分段" and grading.para_start(row["text"], m["start"]))]
            if len(keep) < len(review["marks"]):
                dropped = max(dropped, len(review["marks"]) - len(keep))
                changed[col] = json.dumps({**review, "marks": keep}, ensure_ascii=False)
        for col, value in changed.items():
            d.execute(f"UPDATE ess_reviews SET {col}=? WHERE submission_id=?", (value, row["submission_id"]))
        if changed:
            print(f"作文 {row['submission_id']}：去掉 {dropped} 条段首的分段批注")
    d.commit()
    print("完成")


def prune_codes(args):
    """Deletes the codes that are unassigned, disabled or archived (core/prune.py); a dry run without --apply."""
    from core.prune import prune

    assign = [int(x) for x in args.assign.split(",") if x.strip()]
    if args.apply:
        backup()
    d = sqlite3.connect(data_dir() / schema.DB_NAME, timeout=30)
    d.execute("PRAGMA foreign_keys=OFF")
    d.execute("BEGIN IMMEDIATE")
    try:
        counts = prune(d, assign, args.extra_devices)
        print(json.dumps(counts, ensure_ascii=False, indent=1))
        if args.apply:
            d.commit()
            print("已删除并提交")
        else:
            d.rollback()
            print("只是统计，没有改动；确认后加 --apply")
    except BaseException:
        d.rollback()
        raise
    finally:
        d.close()


def summary(site):
    d = db()
    s = site.key
    print(
        json.dumps(
            {
                "site": s,
                "licenses": d.execute(
                    "SELECT count(*) FROM licenses WHERE site=? AND archived_at IS NULL", (s,)
                ).fetchone()[0],
                "archived": d.execute(
                    "SELECT count(*) FROM licenses WHERE site=? AND archived_at IS NOT NULL", (s,)
                ).fetchone()[0],
                "devices": d.execute("SELECT count(*) FROM devices WHERE site=?", (s,)).fetchone()[0],
                "grade_scopes": [
                    dict(r)
                    for r in d.execute(
                        "SELECT grades AS grade_scopes,count(*) AS codes FROM (SELECT l.id,"
                        " (SELECT json_group_array(grade) FROM (SELECT DISTINCT gg.grade FROM license_groups lg"
                        " JOIN game_groups gg ON gg.site=lg.site AND gg.id=lg.group_id"
                        " WHERE lg.site=l.site AND lg.license_id=l.id ORDER BY gg.grade)) AS grades"
                        " FROM licenses l WHERE l.site=? AND l.archived_at IS NULL) GROUP BY grades",
                        (s,),
                    )
                ],
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("command", choices=["seed", "export", "backup", "reset-password", "summary", "essay-reread", "essay-retext", "essay-fill-boxes", "essay-drop-para", "essay-recalibrate", "essay-unboxes", "prune-codes"])
    p.add_argument("--site", choices=sorted(SITES))
    p.add_argument("--id", type=int, help="essay-reread: 作文提交编号")
    p.add_argument("--dry-run", action="store_true", help="essay-recalibrate、essay-fill-boxes: 只算不写")
    p.add_argument("--max-id", type=int, help="essay-recalibrate: 只处理这个编号及之前的照片")
    p.add_argument("--file", help="essay-unboxes: essay-recalibrate 存下的文件；essay-retext: 改好的作文文字")
    p.add_argument("--apply", action="store_true", help="prune-codes: 真的删除（不加只统计）")
    p.add_argument("--assign", default="", help="prune-codes: 先标为已分配的账号编号，逗号分隔（在用但没标已分配的码）")
    p.add_argument("--extra-devices", type=int, default=2, help="prune-codes: 保留的授权码设备上限增加几台")
    args = p.parse_args()
    atexit.register(give_back_to_owner)
    schema.initialize(data_dir() / schema.DB_NAME)
    if args.command == "backup":
        backup()
        raise SystemExit
    if args.command == "prune-codes":
        prune_codes(args)
        raise SystemExit
    if args.command == "essay-drop-para":
        with create_app(SITES["teacher"]).app_context():
            essay_drop_para()
        raise SystemExit
    if args.command == "essay-recalibrate":
        if not args.max_id:
            p.error("essay-recalibrate 需要 --max-id")
        with create_app(SITES["teacher"]).app_context():
            essay_recalibrate(args.max_id, args.dry_run)
        raise SystemExit
    if args.command == "essay-unboxes":
        if not args.file:
            p.error("essay-unboxes 需要 --file")
        with create_app(SITES["teacher"]).app_context():
            essay_unboxes(args.file)
        raise SystemExit
    if args.command == "essay-retext":
        if not args.id or not args.file:
            p.error("essay-retext 需要 --id 和 --file")
        with create_app(SITES["teacher"]).app_context():
            essay_retext(args.id, args.file)
        raise SystemExit
    if args.command == "essay-fill-boxes":
        if not args.id:
            p.error("essay-fill-boxes 需要 --id")
        with create_app(SITES["teacher"]).app_context():
            essay_fill_boxes(args.id, args.dry_run)
        raise SystemExit
    if args.command == "essay-reread":
        if not args.id:
            p.error("essay-reread 需要 --id")
        with create_app(SITES["teacher"]).app_context():
            essay_reread(args.id)
        raise SystemExit
    if args.command == "reset-password":
        with create_app(SITES["chinese"]).app_context():
            password_reset()
        raise SystemExit
    targets = [SITES[args.site]] if args.site else list(SITES.values())
    for site in targets:
        with create_app(site).app_context():
            {"seed": seed, "export": export, "summary": summary}[args.command](site)
