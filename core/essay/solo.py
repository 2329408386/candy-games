"""单篇批改: one essay graded on its own, outside any class.

Used by the workbench's free trial (试批 1 篇, core/essay/__init__.py register_trial) and by 语文小游戏's 作文批改
(/essay on the Chinese game site, register_game_essay). Each essay gets its own assignment (published straight away)
and a hidden student, in a hidden archived class of license 0 per grade (code SOLO<grade>), so the worker grades it
like any other; ess_solo records whose it is: the site, the license (None for a free trial), the browser and the
scope (语文小游戏: the grade and term, e.g. g3-t1).

语文小游戏. The page shows the 习作 units of the grade and term picked (units.json) or takes a topic of one's own. A
license may have ESSAYS_PER_GROUP essays graded for every group it holds in that grade and term, for good (not per
month); one that failed on a photo problem (FAILS) is not counted. A browser with nothing left for that term may have
one essay graded free (trials, game "essay", as on the workbench). Pages speak as the workbench's student pages do:
the teacher marks the work, never "AI". The red pen's scripts and styles come from the workbench's static folder.
"""

import hashlib, json, time
from flask import Response, abort, jsonify, render_template, request, url_for
from core.app import GRADE_NAMES, GRADES, ROOT, csrf, current, db, device_hash, group_map, license_group_ids, limited, site
from . import (
    FAILS,
    MAX_PHOTOS,
    NO_TOPIC,
    STUDENT_STATUS,
    SUBMISSION_SQL,
    UNITS,
    create_submission,
    error,
    genre_field,
    grading,
    image_path,
    int_field,
    payload,
    record_trial,
    redpen_data,
    review_of,
    state_payload,
    submission_photos,
    text_field,
    trial_check,
    trial_used,
    view_path,
)

ESSAYS_PER_GROUP = 10
UPLOAD_BYTES = 30 * 1024 * 1024  # as the workbench (nginx allows 30m on /api/essay/)
TERMS = {1: "上册", 2: "下册"}
WORKBENCH_STATIC = ROOT / "sites" / "teacher" / "static"
WORKBENCH_STATIC_URL = "/workspace/chinese/static/"


# ---- the core, shared with the workbench's trial ----
def topic_fields(data, year, term=None):
    """The assignment of a single essay: a textbook unit of the grade and term (data["unit"], its index in units.json)
    or the title and 文体 given. Raises ValueError."""
    unit = data.get("unit")
    if term and unit not in (None, ""):
        rows = UNITS.get(str(year), {}).get(term, [])
        if not (isinstance(unit, (str, int)) and str(unit).isdigit() and int(unit) < len(rows)):
            raise ValueError("请选择习作单元")
        r = rows[int(unit)]
        return {
            "title": r["topic"][:40],
            "genre": "、".join(g for g in grading.CHOICES if g in r["genres"]),
            "intro": r["intro"],
            "requirement": r["requirement"],
        }
    title = text_field(data, "title", 40, label="作文题目")
    return {"title": title or NO_TOPIC, "genre": genre_field(data.get("genre")), "intro": "", "requirement": ""}


def hidden_class(d, year, now):
    code = f"SOLO{year}"
    d.execute(
        "INSERT OR IGNORE INTO ess_classes(license_id,name,grade,code,created_at,archived_at) VALUES(0,'单篇批改',?,?,?,?)",
        (year, code, now, now),
    )
    return d.execute("SELECT id FROM ess_classes WHERE code=?", (code,)).fetchone()[0]


def create_solo(year, topic, text, photos, license_id, scope, trial):
    """Stores and queues one essay (the caller holds the write lock); returns the submission id or raises ValueError."""
    d = db()
    now = int(time.time())
    cid = hidden_class(d, year, now)
    aid = d.execute(
        "INSERT INTO ess_assignments(class_id,title,intro,requirement,genre,min_chars,auto_publish,created_at) VALUES(?,?,?,?,?,0,1,?)",
        (cid, topic["title"], topic["intro"], topic["requirement"], topic["genre"], now),
    ).lastrowid
    st = d.execute(
        "INSERT INTO ess_students(class_id,name,pin,created_at,removed_at) VALUES(?,?,'',?,?)", (cid, f"单篇{aid}", now, now)
    ).lastrowid
    assignment = d.execute("SELECT * FROM ess_assignments WHERE id=?", (aid,)).fetchone()
    sid = create_submission(assignment, st, "", text, "typed", photos, check_quota=False)
    d.execute(
        "INSERT INTO ess_solo(submission_id,site,license_id,device_hash,scope,trial,created_at) VALUES(?,?,?,?,?,?,?)",
        (sid, site().key, license_id, device_hash(), scope, int(trial), now),
    )
    return sid


def solo_used(lid, scope):
    """Essays this license has had graded on this site for this scope; photo problems (FAILS) are not counted."""
    marks = ",".join("?" * len(FAILS))
    return db().execute(
        "SELECT count(*) FROM ess_solo o JOIN ess_submissions s ON s.id=o.submission_id"
        f" WHERE o.site=? AND o.license_id=? AND o.scope=? AND o.trial=0 AND NOT (s.status='failed' AND s.fail IN ({marks}))",
        (site().key, lid, scope, *FAILS),
    ).fetchone()[0]


def allowance(lid, scope):
    """Essays a license may have graded for a grade and term: ESSAYS_PER_GROUP for each of its groups there."""
    catalog = group_map()
    return ESSAYS_PER_GROUP * sum(1 for gid in license_group_ids(lid) if catalog[gid]["grade"] == scope)


def mine_sql():
    """WHERE part (and its values) for the essays of this browser's license or of this browser."""
    row = current()
    return "o.site=? AND (o.device_hash=?" + (" OR o.license_id=?)" if row else ")"), (
        site().key,
        device_hash(),
        *((row["id"],) if row else ()),
    )


def own_solo(sid):
    where, values = mine_sql()
    sql = SUBMISSION_SQL.replace("SELECT ", "SELECT o.scope solo_scope,", 1)
    sub = db().execute(sql + " JOIN ess_solo o ON o.submission_id=s.id WHERE s.id=? AND " + where, (sid, *values)).fetchone()
    if not sub:
        abort(404)
    return sub


# ---- 语文小游戏 ----
_versions = {}


def workbench_asset(name):
    """The address of a file in the workbench's static folder (nginx serves it), versioned by its content."""
    path = WORKBENCH_STATIC / name
    mtime = path.stat().st_mtime
    cached = _versions.get(path)
    if not cached or cached[0] != mtime:
        cached = _versions[path] = (mtime, hashlib.sha256(path.read_bytes()).hexdigest()[:8])
    return f"{WORKBENCH_STATIC_URL}{name}?v={cached[1]}"


def picked_term():
    year = request.args.get("year", 3, type=int)
    term = request.args.get("term", 1, type=int)
    return (year if year in range(1, 7) else 3), (term if term in TERMS else 1)


def standing(scope):
    """What this browser may do for a grade and term: (license row, allowance, used, free trial still open)."""
    row = current()
    total = allowance(row["id"], scope) if row else 0
    used = solo_used(row["id"], scope) if row else 0
    return row, total, used, not trial_used()


def title_of(sub):
    return sub["title"] or (sub["assignment_title"] if sub["assignment_title"] != NO_TOPIC else "我的作文")


def register_game_essay(app):
    from . import BEIJING

    app.jinja_env.globals["workbench_asset"] = workbench_asset
    app.jinja_env.filters["essay_moment"] = lambda value: time.strftime("%m-%d %H:%M", time.gmtime(value + BEIJING)) if value else ""

    @app.get("/essay")
    def game_essay():
        csrf()
        year, term = picked_term()
        scope = f"g{year}-t{term}"
        row, total, used, trial_open = standing(scope)
        where, values = mine_sql()
        mine = db().execute(
            "SELECT s.id,s.status,s.fail,s.title,s.created_at,a.title assignment_title,o.scope,o.trial,"
            "(SELECT coalesce(r.final,r.ai) FROM ess_reviews r WHERE r.submission_id=s.id) review"
            " FROM ess_solo o JOIN ess_submissions s ON s.id=o.submission_id JOIN ess_assignments a ON a.id=s.assignment_id"
            " WHERE " + where + " ORDER BY s.id DESC LIMIT 50",
            values,
        ).fetchall()
        return render_template(
            "essay.html",
            year=year,
            term=term,
            scope=scope,
            units=UNITS.get(str(year), {}).get(TERMS[term], []),
            license=row,
            total=total,
            used=used,
            trial_open=trial_open,
            per_group=ESSAYS_PER_GROUP,
            max_photos=MAX_PHOTOS,
            mine=[dict(r, name=title_of(r), review=json.loads(r["review"]) if r["review"] else None) for r in mine],
            grades=GRADES,
            grade_names=GRADE_NAMES,
            genres=grading.CHOICES,
            student_status=STUDENT_STATUS,
            fails=FAILS,
        )

    @app.post("/api/essay/submit")
    def game_essay_submit():
        request.max_content_length = UPLOAD_BYTES
        if limited("essay_submit", 30, 600):
            return error("提交太频繁了，请稍后再试", 429)
        try:
            data = payload()
            year = int_field(data, "year", 1, 6, "年级")
            term = int_field(data, "term", 1, 2, "学期")
            topic = topic_fields(data, year, TERMS[term])
            photos = submission_photos()
        except ValueError as e:
            return error(str(e))
        scope = f"g{year}-t{term}"
        row, total, used, _ = standing(scope)
        if not (row and used < total):
            problem = trial_check()
            if problem:
                if row and total:
                    return error(f"{GRADES[scope]}的 {total} 次作文批改已经用完了", 403)
                return problem
        d = db()
        d.execute("BEGIN IMMEDIATE")
        try:
            if row and solo_used(row["id"], scope) < allowance(row["id"], scope):
                sid = create_solo(year, topic, data.get("text"), photos, license_id=row["id"], scope=scope, trial=False)
            elif record_trial():
                sid = create_solo(year, topic, data.get("text"), photos, license_id=None, scope=scope, trial=True)
            else:
                raise ValueError("免费试批已经用过了。获取授权码后，每买一组可以批改 10 篇")
        except ValueError as e:
            d.rollback()
            return error(str(e))
        d.commit()
        return jsonify(ok=True, id=sid, url=url_for("game_essay_result", sid=sid))

    @app.get("/essay/<int:sid>")
    def game_essay_result(sid):
        sub = own_solo(sid)
        final = None
        if sub["status"] == "published":
            review = review_of(sid)
            final = review["final"] or review["ai"]
        fail = FAILS.get(sub["fail"]) if sub["status"] == "failed" else None
        return render_template(
            "essay_result.html",
            sub=sub,
            name=title_of(sub),
            final=final,
            redpen=dict(redpen_data(sub, final, image_url=lambda iid: url_for("game_essay_image", iid=iid)), student="")
            if final
            else None,
            label=fail[2] if fail else STUDENT_STATUS.get(sub["status"], ""),
            back=url_for("game_essay", year=sub["grade"], term=int(sub["solo_scope"][-1])),
        )

    @app.get("/api/essay/<int:sid>/state")
    def game_essay_state(sid):
        return jsonify(state_payload(own_solo(sid), for_student=True))

    @app.get("/essay/images/<int:iid>.jpg")
    def game_essay_image(iid):
        found = db().execute("SELECT submission_id FROM ess_images WHERE id=?", (iid,)).fetchone()
        if not found:
            abort(404)
        own_solo(found[0])
        if not image_path(iid).exists():
            abort(404)
        path = image_path(iid) if request.args.get("full") == "1" else view_path(iid)
        r = Response(path.read_bytes(), mimetype="image/jpeg")
        r.headers["Cache-Control"] = "private, max-age=31536000, immutable"
        r.headers["Content-Security-Policy"] = "default-src 'none'"
        return r
