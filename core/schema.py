import json, sqlite3, time
from pathlib import Path
from . import ranks

DB_NAME = "games.sqlite3"
# Every table is scoped by site ('chinese', 'math' or 'english'); ids keep their original per-site numbering.
# Permissions and grades come from license_groups -> game_groups. licenses.grade_scopes and
# generation_batches.grade_scopes are deprecated mirrors: still written so older releases can be rolled back to,
# never read.
# ess_*: 语文老师工作台 (site 'teacher' only, so no site column), see core/essay/__init__.py. ess_images: photos of
# handwritten essays (files in <data>/essay-images/<id>.jpg). ws_entitlements: which workbench features a teacher
# license has and until when (core/essay/features.py); the clock starts when the teacher activates the code.
# feedback: 改进建议 from licensed users of every site, answered on the workbench's back office (core/feedback.py).
# migrations: one-off data changes already applied (see initialize).
# accounts: one code for every subject (core/accounts.py). account_terms says which subject × term it may use;
# account_licenses links it to its row in each game site's licenses (created when first needed), which keeps scores,
# classes, rooms and profiles working per site; account_devices are its browsers; messages its 消息;
# paper_attempts and paper_draws its 测试 papers. Game-site permissions no longer use license_groups (kept for older releases).
# trials records the one free round each browser (session device token) may play per game.
# profiles/classes/scores/rounds: see core/social.py (one license = one user, in at most one class); pk_rooms/pk_seats: core/rooms.py (rooms/room_players are the unused, license-keyed predecessors).
SCHEMA = """
CREATE TABLE IF NOT EXISTS licenses(site TEXT NOT NULL,id INTEGER NOT NULL,key_hash TEXT NOT NULL,games TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,buyer TEXT NOT NULL DEFAULT '',assigned_at INTEGER,created_at INTEGER NOT NULL,device_limit INTEGER NOT NULL DEFAULT 3 CHECK(device_limit BETWEEN 1 AND 100),batch_id TEXT,grade_scopes TEXT NOT NULL DEFAULT '[]',archived_at INTEGER,PRIMARY KEY(site,id),UNIQUE(site,key_hash));
CREATE INDEX IF NOT EXISTS licenses_batch_id ON licenses(site,batch_id);
CREATE TABLE IF NOT EXISTS license_keys(site TEXT NOT NULL,license_id INTEGER NOT NULL,code TEXT NOT NULL,PRIMARY KEY(site,license_id),UNIQUE(site,code),FOREIGN KEY(site,license_id) REFERENCES licenses(site,id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS devices(site TEXT NOT NULL,license_id INTEGER NOT NULL,token_hash TEXT NOT NULL,label TEXT NOT NULL,created_at INTEGER NOT NULL,last_seen INTEGER NOT NULL,PRIMARY KEY(site,license_id,token_hash),FOREIGN KEY(site,license_id) REFERENCES licenses(site,id));
CREATE TABLE IF NOT EXISTS admin(site TEXT PRIMARY KEY,password TEXT NOT NULL,must_change INTEGER NOT NULL DEFAULT 1,version INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,site TEXT NOT NULL,created_at INTEGER NOT NULL,action TEXT NOT NULL,license_id INTEGER,details TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS audit_license ON audit(site,license_id);
CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS generation_batches(site TEXT NOT NULL,id TEXT NOT NULL,games TEXT NOT NULL,quantity INTEGER NOT NULL,device_limit INTEGER NOT NULL,created_at INTEGER NOT NULL,grade_scopes TEXT NOT NULL DEFAULT '[]',PRIMARY KEY(site,id));
CREATE TABLE IF NOT EXISTS game_groups(site TEXT NOT NULL,id TEXT NOT NULL,grade TEXT NOT NULL,name TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(site,id),UNIQUE(site,grade,name));
CREATE TABLE IF NOT EXISTS game_memberships(site TEXT NOT NULL,game TEXT NOT NULL,group_id TEXT NOT NULL,PRIMARY KEY(site,game),FOREIGN KEY(site,group_id) REFERENCES game_groups(site,id));
CREATE TABLE IF NOT EXISTS license_groups(site TEXT NOT NULL,license_id INTEGER NOT NULL,group_id TEXT NOT NULL,PRIMARY KEY(site,license_id,group_id),FOREIGN KEY(site,license_id) REFERENCES licenses(site,id),FOREIGN KEY(site,group_id) REFERENCES game_groups(site,id));
CREATE INDEX IF NOT EXISTS license_group_lookup ON license_groups(site,group_id,license_id);
CREATE TABLE IF NOT EXISTS trials(site TEXT NOT NULL,device_hash TEXT NOT NULL,game TEXT NOT NULL,started_at INTEGER NOT NULL,PRIMARY KEY(site,device_hash,game));
CREATE TABLE IF NOT EXISTS batch_groups(site TEXT NOT NULL,batch_id TEXT NOT NULL,group_id TEXT NOT NULL,PRIMARY KEY(site,batch_id,group_id),FOREIGN KEY(site,batch_id) REFERENCES generation_batches(site,id),FOREIGN KEY(site,group_id) REFERENCES game_groups(site,id));
CREATE TABLE IF NOT EXISTS classes(site TEXT NOT NULL,id INTEGER NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,owner INTEGER NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(site,id),UNIQUE(site,code));
CREATE TABLE IF NOT EXISTS profiles(site TEXT NOT NULL,license_id INTEGER NOT NULL,nickname TEXT NOT NULL DEFAULT '',avatar BLOB,avatar_ver INTEGER NOT NULL DEFAULT 0,class_id INTEGER,PRIMARY KEY(site,license_id),FOREIGN KEY(site,license_id) REFERENCES licenses(site,id),FOREIGN KEY(site,class_id) REFERENCES classes(site,id));
CREATE INDEX IF NOT EXISTS profiles_class ON profiles(site,class_id);
CREATE TABLE IF NOT EXISTS scores(id INTEGER PRIMARY KEY,site TEXT NOT NULL,license_id INTEGER NOT NULL,game TEXT NOT NULL,mode TEXT NOT NULL,points INTEGER NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS scores_license ON scores(site,license_id,created_at);
CREATE INDEX IF NOT EXISTS scores_time ON scores(site,created_at);
CREATE TABLE IF NOT EXISTS rooms(site TEXT NOT NULL,code TEXT NOT NULL,game TEXT NOT NULL,host INTEGER NOT NULL,class_id INTEGER,status TEXT NOT NULL,seconds INTEGER NOT NULL,question_ids TEXT NOT NULL,version INTEGER NOT NULL,created_at INTEGER NOT NULL,started_at INTEGER NOT NULL,deadline INTEGER NOT NULL,PRIMARY KEY(site,code));
CREATE INDEX IF NOT EXISTS rooms_class ON rooms(site,class_id,status);
CREATE TABLE IF NOT EXISTS room_players(site TEXT NOT NULL,code TEXT NOT NULL,license_id INTEGER NOT NULL,score INTEGER NOT NULL DEFAULT 0,combo INTEGER NOT NULL DEFAULT 0,correct INTEGER NOT NULL DEFAULT 0,answered INTEGER NOT NULL DEFAULT 0,bonus INTEGER NOT NULL DEFAULT 0,last_answer REAL NOT NULL DEFAULT 0,joined_at INTEGER NOT NULL,last_seen INTEGER NOT NULL,PRIMARY KEY(site,code,license_id));
CREATE TABLE IF NOT EXISTS pk_rooms(site TEXT NOT NULL,code TEXT NOT NULL,game TEXT NOT NULL,host INTEGER NOT NULL,host_seat TEXT NOT NULL,host_device TEXT NOT NULL,class_id INTEGER,status TEXT NOT NULL,seconds INTEGER NOT NULL,question_ids TEXT NOT NULL,version INTEGER NOT NULL,created_at INTEGER NOT NULL,started_at INTEGER NOT NULL,deadline INTEGER NOT NULL,PRIMARY KEY(site,code));
CREATE INDEX IF NOT EXISTS pk_rooms_class ON pk_rooms(site,class_id,status);
CREATE INDEX IF NOT EXISTS pk_rooms_host ON pk_rooms(site,host,status);
CREATE TABLE IF NOT EXISTS pk_seats(site TEXT NOT NULL,code TEXT NOT NULL,seat TEXT NOT NULL,license_id INTEGER NOT NULL,device TEXT NOT NULL,score INTEGER NOT NULL DEFAULT 0,combo INTEGER NOT NULL DEFAULT 0,correct INTEGER NOT NULL DEFAULT 0,answered INTEGER NOT NULL DEFAULT 0,bonus INTEGER NOT NULL DEFAULT 0,counted INTEGER NOT NULL DEFAULT 0,last_answer REAL NOT NULL DEFAULT 0,joined_at INTEGER NOT NULL,last_seen INTEGER NOT NULL,PRIMARY KEY(site,code,seat),UNIQUE(site,code,device));
CREATE TABLE IF NOT EXISTS rounds(site TEXT NOT NULL,id TEXT NOT NULL,license_id INTEGER NOT NULL,game TEXT NOT NULL,started_at INTEGER NOT NULL,PRIMARY KEY(site,id));
CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY,done_at INTEGER NOT NULL);
""" + """
CREATE TABLE IF NOT EXISTS ess_quota(license_id INTEGER PRIMARY KEY,students INTEGER NOT NULL,monthly INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ess_classes(id INTEGER PRIMARY KEY,license_id INTEGER NOT NULL,name TEXT NOT NULL,grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 6),code TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL,archived_at INTEGER);
CREATE INDEX IF NOT EXISTS ess_classes_owner ON ess_classes(license_id);
CREATE TABLE IF NOT EXISTS ess_students(id INTEGER PRIMARY KEY,class_id INTEGER NOT NULL REFERENCES ess_classes(id),name TEXT NOT NULL,pin TEXT NOT NULL,pin_ver INTEGER NOT NULL DEFAULT 1,fails INTEGER NOT NULL DEFAULT 0,locked_until INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,removed_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS ess_students_name ON ess_students(class_id,name) WHERE removed_at IS NULL;
CREATE TABLE IF NOT EXISTS ess_assignments(id INTEGER PRIMARY KEY,class_id INTEGER NOT NULL REFERENCES ess_classes(id),title TEXT NOT NULL,requirement TEXT NOT NULL,genre TEXT NOT NULL,min_chars INTEGER NOT NULL DEFAULT 0,due_at INTEGER,auto_publish INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,closed_at INTEGER);
CREATE INDEX IF NOT EXISTS ess_assignments_class ON ess_assignments(class_id);
CREATE TABLE IF NOT EXISTS ess_submissions(id INTEGER PRIMARY KEY,assignment_id INTEGER NOT NULL REFERENCES ess_assignments(id),student_id INTEGER NOT NULL REFERENCES ess_students(id),attempt INTEGER NOT NULL,source TEXT NOT NULL,title TEXT NOT NULL DEFAULT '',text TEXT NOT NULL,status TEXT NOT NULL,hold TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,graded_at INTEGER,published_at INTEGER,writing TEXT NOT NULL DEFAULT '',UNIQUE(assignment_id,student_id,attempt));
CREATE INDEX IF NOT EXISTS ess_submissions_status ON ess_submissions(status);
CREATE TABLE IF NOT EXISTS ess_reviews(submission_id INTEGER PRIMARY KEY REFERENCES ess_submissions(id),ai TEXT NOT NULL,final TEXT,model TEXT NOT NULL,prompt_version TEXT NOT NULL,created_at INTEGER NOT NULL,edited_at INTEGER);
CREATE TABLE IF NOT EXISTS ess_jobs(id INTEGER PRIMARY KEY,submission_id INTEGER NOT NULL REFERENCES ess_submissions(id),kind TEXT NOT NULL,status TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,run_after INTEGER NOT NULL,locked_at INTEGER,error TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ess_jobs_queue ON ess_jobs(status,run_after);
CREATE TABLE IF NOT EXISTS ess_usage(id INTEGER PRIMARY KEY,license_id INTEGER NOT NULL,submission_id INTEGER,step TEXT NOT NULL,model TEXT NOT NULL,tokens_in INTEGER NOT NULL,tokens_cached INTEGER NOT NULL,tokens_out INTEGER NOT NULL,cost REAL NOT NULL,ok INTEGER NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ess_usage_time ON ess_usage(created_at);
CREATE INDEX IF NOT EXISTS ess_usage_license ON ess_usage(license_id,created_at);
CREATE TABLE IF NOT EXISTS ess_providers(id INTEGER PRIMARY KEY,name TEXT NOT NULL,base_url TEXT NOT NULL,key_enc TEXT NOT NULL DEFAULT '',key_tail TEXT NOT NULL DEFAULT '',timeout INTEGER NOT NULL DEFAULT 120,concurrency INTEGER NOT NULL DEFAULT 3,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ess_steps(step TEXT NOT NULL,slot TEXT NOT NULL,provider_id INTEGER REFERENCES ess_providers(id),model TEXT NOT NULL DEFAULT '',temperature REAL,max_tokens INTEGER,extra TEXT NOT NULL DEFAULT '',price_in REAL NOT NULL DEFAULT 0,price_cached REAL NOT NULL DEFAULT 0,price_out REAL NOT NULL DEFAULT 0,peak_factor REAL NOT NULL DEFAULT 1,peak_hours TEXT NOT NULL DEFAULT '',PRIMARY KEY(step,slot));
CREATE TABLE IF NOT EXISTS ess_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ess_images(id INTEGER PRIMARY KEY,submission_id INTEGER NOT NULL REFERENCES ess_submissions(id),page INTEGER NOT NULL,w INTEGER NOT NULL,h INTEGER NOT NULL,lines TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ess_images_submission ON ess_images(submission_id,page);
CREATE TABLE IF NOT EXISTS ws_entitlements(license_id INTEGER NOT NULL,feature TEXT NOT NULL,days INTEGER NOT NULL,starts_at INTEGER,expires_at INTEGER,PRIMARY KEY(license_id,feature));
CREATE TABLE IF NOT EXISTS ess_trials(license_id INTEGER PRIMARY KEY,device_hash TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ess_trials_device ON ess_trials(device_hash);
CREATE TABLE IF NOT EXISTS ess_solo(submission_id INTEGER PRIMARY KEY REFERENCES ess_submissions(id),site TEXT NOT NULL,license_id INTEGER,device_hash TEXT NOT NULL,scope TEXT NOT NULL DEFAULT '',trial INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ess_solo_owner ON ess_solo(site,license_id,scope);
CREATE INDEX IF NOT EXISTS ess_solo_device ON ess_solo(site,device_hash);
CREATE TABLE IF NOT EXISTS ess_papers(id INTEGER PRIMARY KEY,assignment_id INTEGER NOT NULL UNIQUE REFERENCES ess_assignments(id),name TEXT NOT NULL,issue INTEGER NOT NULL,intro TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,published_at INTEGER,title TEXT NOT NULL DEFAULT '',subject TEXT NOT NULL DEFAULT '',tagline TEXT NOT NULL DEFAULT '',art TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS ess_paper_items(paper_id INTEGER NOT NULL REFERENCES ess_papers(id),submission_id INTEGER NOT NULL REFERENCES ess_submissions(id),position INTEGER NOT NULL,title TEXT NOT NULL,text TEXT NOT NULL,comment TEXT NOT NULL DEFAULT '',goods TEXT NOT NULL DEFAULT '[]',PRIMARY KEY(paper_id,submission_id));
CREATE TABLE IF NOT EXISTS feedback(id INTEGER PRIMARY KEY,site TEXT NOT NULL,license_id INTEGER NOT NULL,content TEXT NOT NULL,created_at INTEGER NOT NULL,reply TEXT,replied_at INTEGER,reply_seen_at INTEGER);
CREATE INDEX IF NOT EXISTS feedback_author ON feedback(site,license_id,created_at);
CREATE INDEX IF NOT EXISTS feedback_queue ON feedback(replied_at,created_at);
CREATE TABLE IF NOT EXISTS plays(id INTEGER PRIMARY KEY,site TEXT NOT NULL,game TEXT NOT NULL,mode TEXT NOT NULL,license_id INTEGER NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS plays_time ON plays(created_at);
CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY,key_hash TEXT NOT NULL UNIQUE,code TEXT UNIQUE,buyer TEXT NOT NULL DEFAULT '',enabled INTEGER NOT NULL DEFAULT 1,device_limit INTEGER NOT NULL DEFAULT 3 CHECK(device_limit BETWEEN 1 AND 100),created_at INTEGER NOT NULL,assigned_at INTEGER,archived_at INTEGER,batch_id TEXT,grade TEXT NOT NULL DEFAULT '',math_edition TEXT NOT NULL DEFAULT '',nickname TEXT NOT NULL DEFAULT '',avatar BLOB,avatar_ver INTEGER NOT NULL DEFAULT 0,wx_openid TEXT UNIQUE,merged_into INTEGER);
CREATE TABLE IF NOT EXISTS account_terms(account_id INTEGER NOT NULL REFERENCES accounts(id),subject TEXT NOT NULL,term TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(account_id,subject,term));
CREATE TABLE IF NOT EXISTS account_devices(account_id INTEGER NOT NULL REFERENCES accounts(id),token_hash TEXT NOT NULL,label TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,last_seen INTEGER NOT NULL,PRIMARY KEY(account_id,token_hash));
CREATE TABLE IF NOT EXISTS account_licenses(account_id INTEGER NOT NULL REFERENCES accounts(id),site TEXT NOT NULL,license_id INTEGER NOT NULL,PRIMARY KEY(account_id,site),UNIQUE(site,license_id));
CREATE TABLE IF NOT EXISTS pay_orders(id TEXT PRIMARY KEY,account_id INTEGER NOT NULL REFERENCES accounts(id),items TEXT NOT NULL,amount INTEGER NOT NULL,channel TEXT NOT NULL,status TEXT NOT NULL,transaction_id TEXT NOT NULL DEFAULT '',payer TEXT NOT NULL DEFAULT '',error TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,checked_at INTEGER,paid_at INTEGER);
CREATE INDEX IF NOT EXISTS pay_orders_account ON pay_orders(account_id,created_at);
CREATE TABLE IF NOT EXISTS wx_logins(token TEXT PRIMARY KEY,creator TEXT NOT NULL,computer INTEGER,account INTEGER,status TEXT NOT NULL,error TEXT NOT NULL DEFAULT '',qr BLOB,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,account_id INTEGER NOT NULL REFERENCES accounts(id),kind TEXT NOT NULL DEFAULT '',title TEXT NOT NULL,body TEXT NOT NULL,created_at INTEGER NOT NULL,read_at INTEGER);
CREATE INDEX IF NOT EXISTS messages_account ON messages(account_id,read_at);
CREATE TABLE IF NOT EXISTS paper_attempts(id INTEGER PRIMARY KEY,account_id INTEGER NOT NULL REFERENCES accounts(id),paper_id TEXT NOT NULL,score REAL NOT NULL,total REAL NOT NULL,auto_score REAL NOT NULL DEFAULT 0,answers TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS paper_attempts_account ON paper_attempts(account_id,paper_id);
CREATE TABLE IF NOT EXISTS paper_draws(id INTEGER PRIMARY KEY,account_id INTEGER NOT NULL,paper_id TEXT NOT NULL,body TEXT NOT NULL,created_at INTEGER NOT NULL,attempt_id INTEGER);
CREATE INDEX IF NOT EXISTS paper_draws_account ON paper_draws(account_id,paper_id);
CREATE TABLE IF NOT EXISTS video_links(subject TEXT NOT NULL,edition TEXT NOT NULL,term TEXT NOT NULL,url TEXT NOT NULL,code TEXT NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(subject,edition,term));
"""


def initialize(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with sqlite3.connect(path, timeout=30) as d:
        d.execute("PRAGMA journal_mode=WAL")
        d.executescript(SCHEMA)
        # Every gunicorn worker runs this at start-up: the write lock makes the checks below and migrate() run once.
        d.execute("BEGIN IMMEDIATE")
        # Columns added after a table first shipped (older releases ignore them, so rollbacks stay safe).
        if "mode" not in {r[1] for r in d.execute("PRAGMA table_info(rounds)")}:
            d.execute("ALTER TABLE rounds ADD COLUMN mode TEXT NOT NULL DEFAULT 'solo'")
        columns = {r[1] for r in d.execute("PRAGMA table_info(profiles)")}
        if "rank_stars" not in columns:
            d.execute("ALTER TABLE profiles ADD COLUMN rank_stars INTEGER NOT NULL DEFAULT 0")
            d.execute("ALTER TABLE profiles ADD COLUMN rank_progress INTEGER NOT NULL DEFAULT 0")
        if "pk_outcome" not in {r[1] for r in d.execute("PRAGMA table_info(pk_seats)")}:
            d.execute("ALTER TABLE pk_seats ADD COLUMN pk_outcome TEXT NOT NULL DEFAULT ''")
        columns = {r[1] for r in d.execute("PRAGMA table_info(ess_steps)")}
        if "auto_mode" not in columns:  # 版本策略, see core/essay/models_sync.py
            for column in (
                "auto_mode TEXT NOT NULL DEFAULT 'latest'",
                "series TEXT NOT NULL DEFAULT ''",
                "prev_model TEXT NOT NULL DEFAULT ''",
                "auto_at INTEGER",
                "auto_note TEXT NOT NULL DEFAULT ''",
                "auto_alert INTEGER NOT NULL DEFAULT 0",
                "auto_price INTEGER NOT NULL DEFAULT 1",
            ):
                d.execute("ALTER TABLE ess_steps ADD COLUMN " + column)
        if "step_timeout" not in {r[1] for r in d.execute("PRAGMA table_info(ess_steps)")}:
            d.execute("ALTER TABLE ess_steps ADD COLUMN step_timeout INTEGER")  # NULL: the provider's timeout
        if "use_hours" not in {r[1] for r in d.execute("PRAGMA table_info(ess_steps)")}:
            # 首选时段 (core/essay/llm.py step_rows): Beijing hours every day when this model goes first.
            d.execute("ALTER TABLE ess_steps ADD COLUMN use_hours TEXT NOT NULL DEFAULT ''")
        columns = {r[1] for r in d.execute("PRAGMA table_info(ess_usage)")}
        if "error" not in columns:  # why a call failed and how long it took, for 模型设置
            d.execute("ALTER TABLE ess_usage ADD COLUMN error TEXT NOT NULL DEFAULT ''")
            d.execute("ALTER TABLE ess_usage ADD COLUMN ms INTEGER")
        if "recheck_of" not in {r[1] for r in d.execute("PRAGMA table_info(ess_submissions)")}:
            # 再次检视: the teacher had the published essay graded again as a new attempt; the id of the one rechecked.
            d.execute("ALTER TABLE ess_submissions ADD COLUMN recheck_of INTEGER")
        if "shapes" not in {r[1] for r in d.execute("PRAGMA table_info(ess_submissions)")}:
            # Characters a photo essay has written wrong so that they are no character at all (grading.unshape):
            # JSON [{"pos", "char", "note"}] confirmed on the photo; '' for none.
            d.execute("ALTER TABLE ess_submissions ADD COLUMN shapes TEXT NOT NULL DEFAULT ''")
        if "fail" not in {r[1] for r in d.execute("PRAGMA table_info(ess_submissions)")}:
            # Why a failed submission failed (core/essay FAILS): a photo problem (印刷/模糊/不是作文/太短, not counted
            # as an attempt) or 系统; '' for not failed or failed before this was kept.
            d.execute("ALTER TABLE ess_submissions ADD COLUMN fail TEXT NOT NULL DEFAULT ''")
        if "status" not in {r[1] for r in d.execute("PRAGMA table_info(paper_attempts)")}:
            # 测试 papers drawn afresh (paper_draws) and marked by the teacher (core/paper_grading.py): the draw answered,
            # where marking is (queued / grading / done / failed), the marks (JSON, papers.finish) and the queue fields.
            for column in (
                "draw_id INTEGER",
                "status TEXT NOT NULL DEFAULT 'done'",
                "result TEXT NOT NULL DEFAULT ''",
                "run_after INTEGER NOT NULL DEFAULT 0",
                "tries INTEGER NOT NULL DEFAULT 0",
                "locked_at INTEGER",
                "error TEXT NOT NULL DEFAULT ''",
                "graded_at INTEGER",
            ):
                d.execute("ALTER TABLE paper_attempts ADD COLUMN " + column)
            d.execute("CREATE INDEX IF NOT EXISTS paper_attempts_queue ON paper_attempts(status,run_after)")
        migrate(d)
    path.chmod(0o600)


def migrate(d):
    """One-off data changes, each recorded in `migrations` so it runs once. The caller holds the write lock."""
    done = {r[0] for r in d.execute("SELECT name FROM migrations")}
    if "points_div10" not in done:
        # Ranking points became a tenth of the game score (rounded half up); mistake re-practice stays +1 per question.
        # Earlier PK rows hold score + placing bonus together, so the whole row is divided.
        d.execute("UPDATE scores SET points=(points+5)/10 WHERE mode IN ('solo','online')")
        d.execute("INSERT INTO migrations VALUES('points_div10',?)", (int(time.time()),))
    if "ranks_from_points" not in done:
        # Everyone starts at the tier their points so far would have bought.
        totals = d.execute(
            "SELECT s.site,s.license_id,sum(s.points) FROM scores s JOIN licenses l ON l.site=s.site AND l.id=s.license_id"
            " GROUP BY s.site,s.license_id"
        ).fetchall()
        for site, lid, total in totals:
            stars, progress = ranks.replay(total)
            d.execute("INSERT OR IGNORE INTO profiles(site,license_id) VALUES(?,?)", (site, lid))
            d.execute(
                "UPDATE profiles SET rank_stars=?,rank_progress=? WHERE site=? AND license_id=?", (stars, progress, site, lid)
            )
        d.execute("INSERT INTO migrations VALUES('ranks_from_points',?)", (int(time.time()),))
    if "ranks_x3" not in done:
        # Stars became three times as expensive and online PK stopped adding or taking stars: recount from points.
        totals = d.execute(
            "SELECT p.site,p.license_id,coalesce(sum(s.points),0) FROM profiles p"
            " LEFT JOIN scores s ON s.site=p.site AND s.license_id=p.license_id GROUP BY p.site,p.license_id"
        ).fetchall()
        for site, lid, total in totals:
            d.execute(
                "UPDATE profiles SET rank_stars=?,rank_progress=? WHERE site=? AND license_id=?", (*ranks.replay(total), site, lid)
            )
        d.execute("INSERT INTO migrations VALUES('ranks_x3',?)", (int(time.time()),))
    if "english_read_replaces_listen_judge" not in done:
        # 听力判断PK became 读句子 (game id "read"): it takes over the old game's place in its group, so everyone
        # licensed for that group gets the new game. Old scores keep the old id and simply stop being shown.
        d.execute("UPDATE OR IGNORE game_memberships SET game='read' WHERE site='english' AND game='listen-judge'")
        d.execute("DELETE FROM game_memberships WHERE site='english' AND game='listen-judge'")
        d.execute("INSERT INTO migrations VALUES('english_read_replaces_listen_judge',?)", (int(time.time()),))
    if "english_grammar_replaces_sentence" not in done:
        # 句子拼图PK became 句子小侦探 (game id "grammar"): it takes over the old game's place in its group. Stored game
        # lists are rewritten because the admin pages look every id up by name; open rooms of the old game are closed.
        # Old scores keep the old id and simply stop being shown.
        d.execute("UPDATE OR IGNORE game_memberships SET game='grammar' WHERE site='english' AND game='sentence'")
        d.execute("DELETE FROM game_memberships WHERE site='english' AND game='sentence'")
        for table in ("licenses", "generation_batches"):
            for rowid, games in d.execute(f"SELECT rowid,games FROM {table} WHERE site='english'").fetchall():
                listed = json.loads(games)
                if "sentence" in listed:
                    renamed = ["grammar" if g == "sentence" else g for g in listed]
                    d.execute(f"UPDATE {table} SET games=? WHERE rowid=?", (json.dumps(renamed), rowid))
        for rooms, players in (("pk_rooms", "pk_seats"), ("rooms", "room_players")):
            d.execute(
                f"DELETE FROM {players} WHERE site='english' AND code IN (SELECT code FROM {rooms} WHERE site='english' AND game='sentence')"
            )
            d.execute(f"DELETE FROM {rooms} WHERE site='english' AND game='sentence'")
        d.execute("INSERT INTO migrations VALUES('english_grammar_replaces_sentence',?)", (int(time.time()),))
    if "workbench_entitlements" not in done:
        # Workbench licenses became per feature with an expiry: every existing teacher code gets 作文批改 for a year,
        # counted from today if it is already in use, otherwise from its activation.
        now = int(time.time())
        expires = end_of_day(now + 365 * 86400)
        for (lid,) in d.execute("SELECT id FROM licenses WHERE site='teacher' AND archived_at IS NULL").fetchall():
            used = d.execute("SELECT 1 FROM devices WHERE site='teacher' AND license_id=?", (lid,)).fetchone()
            d.execute(
                "INSERT OR IGNORE INTO ws_entitlements(license_id,feature,days,starts_at,expires_at) VALUES(?,'essay',365,?,?)",
                (lid, now if used else None, expires if used else None),
            )
        d.execute("INSERT INTO migrations VALUES('workbench_entitlements',?)", (now,))
    if "essay_25" not in done:
        # Essays are scored out of 25 instead of 100: stored reviews are rescaled dimension by dimension.
        rescale_reviews(d)
        d.execute("INSERT INTO migrations VALUES('essay_25',?)", (int(time.time()),))
    if "drop_lessons" not in done:
        # 教案生成 was removed from the workbench: its plans, grants, model settings, trials and usage go with it.
        d.execute("DROP TABLE IF EXISTS ws_lessons")
        d.execute("DELETE FROM ws_entitlements WHERE feature='lesson'")
        d.execute("DELETE FROM ess_steps WHERE step='lesson'")
        d.execute("DELETE FROM ess_meta WHERE key='lesson_monthly'")
        d.execute("DELETE FROM trials WHERE site='teacher' AND game='lesson'")
        d.execute("DELETE FROM ess_usage WHERE step='lesson'")
        d.execute("INSERT INTO migrations VALUES('drop_lessons',?)", (int(time.time()),))
    if "assignment_intro_delete" not in done:
        # 布置作文 got an 引言 shown to students and teachers may delete an assignment (hidden, kept for the monthly
        # count); 文体 may be several joined with 、 or none, so the old catch-all 其他 becomes none.
        cols = {r[1] for r in d.execute("PRAGMA table_info(ess_assignments)")}
        if "intro" not in cols:
            d.execute("ALTER TABLE ess_assignments ADD COLUMN intro TEXT NOT NULL DEFAULT ''")
        if "deleted_at" not in cols:
            d.execute("ALTER TABLE ess_assignments ADD COLUMN deleted_at INTEGER")
        d.execute("UPDATE ess_assignments SET genre='' WHERE genre='其他'")
        d.execute("INSERT INTO migrations VALUES('assignment_intro_delete',?)", (int(time.time()),))
    if "paper_a3" not in done:
        # 班级作文报 became one A3 sheet with a 标题, 本期主题, 点题句 and a background picked for its topic.
        cols = {r[1] for r in d.execute("PRAGMA table_info(ess_papers)")}
        for column in ("title", "subject", "tagline", "art"):
            if column not in cols:
                d.execute(f"ALTER TABLE ess_papers ADD COLUMN {column} TEXT NOT NULL DEFAULT ''")
        d.execute("INSERT INTO migrations VALUES('paper_a3',?)", (int(time.time()),))
    if "submission_writing" not in done:
        # How neat the handwriting of a photographed essay is (工整/一般/凌乱, read by the ocr step); graded in 规范.
        if "writing" not in {r[1] for r in d.execute("PRAGMA table_info(ess_submissions)")}:
            d.execute("ALTER TABLE ess_submissions ADD COLUMN writing TEXT NOT NULL DEFAULT ''")
        d.execute("INSERT INTO migrations VALUES('submission_writing',?)", (int(time.time()),))
    if "essay_students_70" not in done:
        # The default became 70 students: every license already handed out gets 70 too. Later changes in the admin stay.
        d.execute("UPDATE ess_quota SET students=70")
        d.execute("INSERT INTO migrations VALUES('essay_students_70',?)", (int(time.time()),))
    if "essay_fail_148" not in done:
        # Submission 148 failed on a photo of a printed book page before failures kept their reason.
        d.execute("UPDATE ess_submissions SET fail='印刷' WHERE id=148 AND status='failed' AND text=''")
        d.execute("INSERT INTO migrations VALUES('essay_fail_148',?)", (int(time.time()),))
    if "essay_restore_rejected" not in done:
        # 批改复核 was switched off by default: every mark it had rejected goes back into the review (and into the
        # teacher's saved version). Marks the photo re-check turned into 书写提醒 stay where they are.
        restore_rejected(d)
        d.execute("INSERT INTO migrations VALUES('essay_restore_rejected',?)", (int(time.time()),))
    if "drop_referral" not in done:
        # 推荐码 and its one-time notices were removed from the workbench: their tables and audit entries go with them.
        for table in ("ws_referral_codes", "ws_referrals", "ws_notices"):
            d.execute(f"DROP TABLE IF EXISTS {table}")
        d.execute("DELETE FROM audit WHERE action IN ('referral_used','referral_reward')")
        d.execute("INSERT INTO migrations VALUES('drop_referral',?)", (int(time.time()),))
    if "plays_backfill" not in done:
        # 统计 counts every round from here on (plays); before, only rounds that went into the rankings were kept.
        d.execute(
            "INSERT INTO plays(site,game,mode,license_id,created_at) SELECT site,game,mode,license_id,created_at"
            " FROM scores WHERE mode IN ('solo','mistakes','online') ORDER BY created_at"
        )
        d.execute("INSERT INTO migrations VALUES('plays_backfill',?)", (int(time.time()),))
    if "admin_unified" not in done:
        # The four back offices share one admin (row 'all', see core/app.py): it keeps the password the sites
        # already had in common (语文's, preferring one that is not waiting to be changed).
        row = d.execute(
            "SELECT password,must_change FROM admin WHERE site!='all' ORDER BY must_change,site!='chinese' LIMIT 1"
        ).fetchone()
        if row:
            d.execute("INSERT OR IGNORE INTO admin VALUES('all',?,?,1)", row)
        d.execute("DELETE FROM admin WHERE site!='all'")
        d.execute("INSERT INTO migrations VALUES('admin_unified',?)", (int(time.time()),))
    if "disable_full_trials" not in done:
        # The workbench's free trial became one essay (试批 1 篇): the temporary teacher accounts of the earlier full
        # trial (ess_trials) are switched off and archived. Their browsers still count as having tried (trials).
        now = int(time.time())
        d.execute(
            "UPDATE licenses SET enabled=0,archived_at=coalesce(archived_at,?) WHERE site='teacher'"
            " AND id IN (SELECT license_id FROM ess_trials)",
            (now,),
        )
        d.execute("INSERT INTO migrations VALUES('disable_full_trials',?)", (now,))
    if "accounts_from_licenses" not in done:
        # One code for every subject: each game-site code becomes an account with the same code, holding all three
        # subjects for the terms the code held, its browsers, nickname and avatar, and a thank-you letter.
        from .account_store import import_licenses

        import_licenses(d, letter=True)
        d.execute("INSERT INTO migrations VALUES('accounts_from_licenses',?)", (int(time.time()),))
    if "thanks_letter_v2" not in done:
        # the thank-you letter reworded; letters already sent get the new wording, read or not
        from .account_store import THANKS_BODY, THANKS_TITLE

        d.execute("UPDATE messages SET title=?,body=? WHERE kind='thanks'", (THANKS_TITLE, THANKS_BODY))
        d.execute("INSERT INTO migrations VALUES('thanks_letter_v2',?)", (int(time.time()),))
    if "thanks_letter_v3" not in done:
        # signed 敏而惠学团队 and 自测 split into 测试 and 作文; letters already sent get the new wording too
        from .account_store import THANKS_BODY, THANKS_TITLE

        d.execute("UPDATE messages SET title=?,body=? WHERE kind='thanks'", (THANKS_TITLE, THANKS_BODY))
        d.execute("INSERT INTO migrations VALUES('thanks_letter_v3',?)", (int(time.time()),))
    if "solo_scope_terms" not in done:
        # The workbench's free essay first recorded only the grade ("3"); it now has a grade and term like 语文小游戏.
        d.execute("UPDATE ess_solo SET scope='g'||scope||'-t1' WHERE scope NOT LIKE 'g%'")
        d.execute("INSERT INTO migrations VALUES('solo_scope_terms',?)", (int(time.time()),))


BEIJING = 8 * 3600


def end_of_day(ts):
    """23:59:59 Beijing time on the day of ts."""
    local = int(ts) + BEIJING
    return local - local % 86400 + 86399 - BEIJING


def restore_rejected(d):
    import json

    from .essay.grading import VERIFY_REASON

    def restore(review):
        if not review or not isinstance(review.get("rejected"), list) or not isinstance(review.get("marks"), list):
            return review
        back = [m for m in review["rejected"] if isinstance(m, dict) and m.get("reason") != VERIFY_REASON]
        if not back:
            return review
        seen = {(m.get("start"), m.get("end"), m.get("type")) for m in review["marks"]}
        for m in back:
            m = {k: v for k, v in m.items() if k != "reason"}
            key = (m.get("start"), m.get("end"), m.get("type"))
            if key not in seen and isinstance(m.get("start"), int):
                seen.add(key)
                review["marks"].append(m)
        review["marks"].sort(key=lambda m: m.get("start", 0))
        review["rejected"] = [m for m in review["rejected"] if not (isinstance(m, dict) and m.get("reason") != VERIFY_REASON)]
        return review

    for sid, ai, final in d.execute("SELECT submission_id,ai,final FROM ess_reviews").fetchall():
        new_ai = json.dumps(restore(json.loads(ai)), ensure_ascii=False)
        new_final = json.dumps(restore(json.loads(final)), ensure_ascii=False) if final else None
        if new_ai != ai or new_final != final:
            d.execute("UPDATE ess_reviews SET ai=?,final=? WHERE submission_id=?", (new_ai, new_final, sid))


def rescale_reviews(d):
    import json

    bands = json.loads((Path(__file__).resolve().parent.parent / "sites" / "teacher" / "prompts" / "bands.json").read_text(encoding="utf-8"))

    def level(total):
        return "优" if total >= 23 else "良" if total >= 19 else "及格" if total >= 15 else "待提高"

    def convert(review, top):
        if not review or not isinstance(review.get("dims"), dict):
            return review
        for key, dim in review["dims"].items():
            if key in top and dim.get("max") and dim["max"] != top[key]:
                dim["score"] = max(0, min(top[key], round(dim["score"] * top[key] / dim["max"])))
                dim["max"] = top[key]
        review["total"] = sum(dim["score"] for dim in review["dims"].values())
        review["level"] = level(review["total"])
        if review.get("check_level") == "中":
            review["check_level"] = "及格"
        return review

    rows = d.execute(
        "SELECT r.submission_id,r.ai,r.final,c.grade FROM ess_reviews r JOIN ess_submissions s ON s.id=r.submission_id"
        " JOIN ess_assignments a ON a.id=s.assignment_id JOIN ess_classes c ON c.id=a.class_id"
    ).fetchall()
    for sid, ai, final, grade in rows:
        top = next(b["max"] for b in bands.values() if grade in b["grades"])
        d.execute(
            "UPDATE ess_reviews SET ai=?,final=? WHERE submission_id=?",
            (
                json.dumps(convert(json.loads(ai), top), ensure_ascii=False),
                json.dumps(convert(json.loads(final), top), ensure_ascii=False) if final else None,
                sid,
            ),
        )
