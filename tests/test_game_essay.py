"""语文小游戏's 作文批改 (core/essay/solo.py): units per grade and term, twenty essays per term (册) the account holds, one
free essay per browser, and only one's own essays and photos can be seen."""

import secrets
import pytest
from conftest import KEYS, SiteClient
from core.app import digest
from core.essay import solo
from test_essay import ESSAY, models, photo_bytes, run_worker, upload  # noqa: F401 (models is a fixture)


@pytest.fixture(autouse=True)
def no_limits(db):
    db.execute("DELETE FROM limits")
    db.execute("DELETE FROM ess_meta WHERE key='trial_daily'")
    db.commit()


@pytest.fixture
def licensed(db):
    """A browser signed in with a new Chinese license holding two groups of 三年级上册 (g3-t1-a and a second one)."""
    lid = db.execute("SELECT max(id)+1 FROM licenses WHERE site='chinese'").fetchone()[0]
    key = "ESSAYTEST" + secrets.token_hex(4).upper()
    db.execute("INSERT INTO game_groups VALUES('chinese','g3-t1-essay','g3-t1','作文测试组',9)")
    db.execute(
        "INSERT INTO licenses(site,id,key_hash,games,created_at,device_limit) VALUES('chinese',?,?,'[]',1,3)", (lid, digest(key))
    )
    db.execute("INSERT INTO license_keys VALUES('chinese',?,?)", (lid, key))
    db.executemany("INSERT INTO license_groups VALUES('chinese',?,?)", [(lid, "g3-t1-a"), (lid, "g3-t1-essay")])
    db.commit()
    c = SiteClient("chinese")
    assert c.activate(key).status_code == 200
    yield c, lid
    db.execute("DELETE FROM license_groups WHERE group_id='g3-t1-essay'")
    db.execute("DELETE FROM game_groups WHERE id='g3-t1-essay'")
    db.commit()


def submit(c, **fields):
    return c.post("/api/essay/submit", json={"year": 3, "term": 1, "unit": "", "text": ESSAY, **fields})


def test_page_shows_the_units_of_the_term_picked():
    c = SiteClient("chinese")
    page = c.get("/essay?year=3&term=1").get_data(as_text=True)
    assert "猜猜他是谁" in page and "自己出题目" in page and "免费试批 1 篇" in page
    assert "猜猜他是谁" not in c.get("/essay?year=3&term=2").get_data(as_text=True)
    first = c.get("/essay?year=1&term=1").get_data(as_text=True)
    assert "第一单元" not in first and "自己出题目" in first
    assert "/essay?year=4&amp;term=2" in c.get("/?year=4&term=2").get_data(as_text=True)


def test_twenty_essays_per_term_of_the_account(licensed, db, monkeypatch):
    c, lid = licensed
    assert "本册共 20 篇" in c.get("/essay?year=3&term=1").get_data(as_text=True), "per term, however many groups"
    monkeypatch.setattr(solo, "ESSAYS_PER_TERM", 2)
    r = submit(c, unit="0")
    assert r.status_code == 200, r.get_json()
    sid = r.get_json()["id"]
    row = db.execute("SELECT * FROM ess_solo WHERE submission_id=?", (sid,)).fetchone()
    assert (row["site"], row["license_id"], row["scope"], row["trial"]) == ("chinese", lid, "g3-t1", 0)
    title = db.execute("SELECT a.title FROM ess_assignments a JOIN ess_submissions s ON s.assignment_id=a.id WHERE s.id=?", (sid,)).fetchone()[0]
    assert title == "猜猜他是谁"
    second = submit(c, title="我的妈妈", genre="写人").get_json()["id"]
    a = db.execute("SELECT a.title,a.genre FROM ess_assignments a JOIN ess_submissions s ON s.assignment_id=a.id WHERE s.id=?", (second,)).fetchone()
    assert tuple(a) == ("我的妈妈", "写人")
    # A photo that could not be read does not use up an essay.
    db.execute("UPDATE ess_submissions SET status='failed',fail='模糊' WHERE id=?", (second,))
    db.commit()
    third = submit(c).get_json()["id"]
    assert db.execute("SELECT trial FROM ess_solo WHERE submission_id=?", (third,)).fetchone()[0] == 0
    # Both used: the browser's free essay, then nothing.
    fourth = submit(c).get_json()["id"]
    assert db.execute("SELECT trial,license_id FROM ess_solo WHERE submission_id=?", (fourth,)).fetchone()[:] == (1, None)
    r = submit(c)
    assert r.status_code == 403 and "用完" in r.get_json()["error"]
    # 三年级下册 is not a term of this account: only the free essay, already used.
    page = c.get("/essay?year=3&term=2").get_data(as_text=True)
    assert "免费试批已经用过了" in page and 'id="essay-form"' not in page
    assert submit(c, term=2).status_code == 403
    # Terms come from the account (account_terms), not from the license's old groups: codes made since have none.
    aid = db.execute("SELECT account_id FROM account_licenses WHERE site='chinese' AND license_id=?", (lid,)).fetchone()[0]
    db.execute("INSERT INTO account_terms(account_id,subject,term,created_at) VALUES(?,'chinese','g3-t2',1)", (aid,))
    db.commit()
    page = c.get("/essay?year=3&term=2").get_data(as_text=True)
    assert "不包含" not in page and 'id="essay-form"' in page and "本册共 2 篇" in page
    assert submit(c, term=2).status_code == 200
    mine = c.get("/essay?year=3&term=1").get_data(as_text=True)
    assert mine.count("/essay/") >= 4 and "猜猜他是谁" in mine


def test_without_license_one_free_essay(db):
    c = SiteClient("chinese")
    r = submit(c, year=5, term=2)
    assert r.status_code == 200, r.get_json()
    sid = r.get_json()["id"]
    assert db.execute("SELECT trial,scope FROM ess_solo WHERE submission_id=?", (sid,)).fetchone()[:] == (1, "g5-t2")
    assert db.execute("SELECT count(*) FROM trials WHERE site='chinese' AND game='essay' AND device_hash=?",
                      (db.execute("SELECT device_hash FROM ess_solo WHERE submission_id=?", (sid,)).fetchone()[0],)).fetchone()[0] == 1
    r = submit(c, year=3, term=1)
    assert r.status_code == 403 and "已经免费试批" in r.get_json()["error"]
    assert c.get(f"/essay/{sid}").status_code == 200
    # The free essay of the Chinese site is not the workbench's, and the other way round.
    assert "开始批改" in SiteClient("teacher").get("/teacher/trial/essay").get_data(as_text=True)


def test_photos_graded_and_only_seen_by_their_owner(models, db):
    c = SiteClient("chinese")
    token = c.token()
    import io

    data = {"year": "3", "term": "1", "unit": "1", "csrf": token,
            "photos": [(io.BytesIO(photo_bytes()), "p0.jpg")]}
    r = c.c.post("/api/essay/submit", data=data, headers={"X-CSRF-Token": token}, content_type="multipart/form-data")
    assert r.status_code == 200, r.get_json()
    sid = r.get_json()["id"]
    assert c.get(f"/api/essay/{sid}/state").get_json()["status"] == "queued"
    assert "data-poll" in c.get(f"/essay/{sid}").get_data(as_text=True)
    run_worker()
    assert c.get(f"/api/essay/{sid}/state").get_json()["status"] == "published"
    page = c.get(f"/essay/{sid}").get_data(as_text=True)
    assert "window.REDPEN" in page and "/workspace/chinese/static/redpen.js?v=" in page and "AI" not in page
    iid = db.execute("SELECT id FROM ess_images WHERE submission_id=?", (sid,)).fetchone()[0]
    assert f"/essay/images/{iid}.jpg" in page
    img = c.get(f"/essay/images/{iid}.jpg")
    assert img.status_code == 200 and img.mimetype == "image/jpeg" and "immutable" in img.headers["Cache-Control"]
    other = SiteClient("chinese")
    assert other.get(f"/essay/{sid}").status_code == 404
    assert other.get(f"/api/essay/{sid}/state").status_code == 404
    assert other.get(f"/essay/images/{iid}.jpg").status_code == 404
    # The workbench's photo address does not serve it either.
    assert SiteClient("teacher").get(f"/images/{iid}.jpg").status_code == 404
