"""One code for every subject (core/accounts.py, core/account_store.py), the 学习首页, messages, merging codes,
WeChat sign-in in the mini program and the 自测 papers (core/papers.py)."""

import json, sqlite3, tempfile
from pathlib import Path

import pytest
from conftest import KEYS, SITES, SiteClient, digest

MINIPROGRAM_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) MicroMessenger/8.0.50 miniProgram/wx6c550bdad41f6922"


def account(db, site, lid=1):
    aid = db.execute("SELECT account_id FROM account_licenses WHERE site=? AND license_id=?", (site, lid)).fetchone()[0]
    return db.execute("SELECT * FROM accounts WHERE id=?", (aid,)).fetchone()


def new_account(db, terms, code, device_limit=3):
    cur = db.execute(
        "INSERT INTO accounts(key_hash,code,enabled,device_limit,created_at,grade) VALUES(?,?,1,?,1,'')",
        (digest(code), code, device_limit),
    )
    db.executemany("INSERT INTO account_terms VALUES(?,?,?,0)", [(cur.lastrowid, s, t) for s, t in terms])
    db.commit()
    return cur.lastrowid


@pytest.fixture(autouse=True)
def clean(db):
    yield
    db.execute("DELETE FROM messages WHERE kind<>'thanks'")
    db.execute("DELETE FROM paper_attempts")
    db.execute("UPDATE accounts SET wx_openid=NULL,merged_into=NULL")
    db.execute("DELETE FROM limits")
    db.commit()


def test_migration_turns_every_code_into_an_account_with_a_letter():
    """accounts_from_licenses on a database of the old releases: each site code an account with the same code."""
    from core import schema

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / schema.DB_NAME
        schema.initialize(path)
        d = sqlite3.connect(path)
        d.execute("INSERT INTO game_groups VALUES('chinese','g3-t1-a','g3-t1','A组',0)")
        d.execute("INSERT INTO game_groups VALUES('chinese','g3-t1-b','g3-t1','B组',1)")
        d.execute("INSERT INTO game_groups VALUES('math','g4-t1-a','g4-t1','A组',0)")
        rows = [("chinese", 1, "OLDCHINESE000001", None), ("chinese", 2, "OLDCHINESE000002", 5), ("math", 1, "OLDMATH000000001", None)]
        for site, lid, code, archived in rows:
            d.execute(
                "INSERT INTO licenses(site,id,key_hash,games,enabled,created_at,device_limit,archived_at) VALUES(?,?,?,'[]',?,1,3,?)",
                (site, lid, digest(code), 0 if archived else 1, archived),
            )
            d.execute("INSERT INTO license_keys VALUES(?,?,?)", (site, lid, code))
        d.execute("INSERT INTO license_groups VALUES('chinese',1,'g3-t1-a')")
        d.execute("INSERT INTO license_groups VALUES('chinese',1,'g3-t1-b')")
        d.execute("INSERT INTO license_groups VALUES('math',1,'g4-t1-a')")
        d.execute("INSERT INTO devices(site,license_id,token_hash,label,created_at,last_seen) VALUES('chinese',1,'tok','ua',1,1)")
        d.execute("INSERT INTO profiles(site,license_id,nickname,avatar_ver) VALUES('chinese',1,'小明',0)")
        d.execute("DELETE FROM migrations WHERE name='accounts_from_licenses'")
        schema.migrate(d)
        d.commit()
        got = {r[0]: r[1:] for r in d.execute("SELECT code,grade,nickname,archived_at IS NOT NULL FROM accounts")}
        assert got == {"OLDCHINESE000001": ("g3-t1", "小明", 0), "OLDCHINESE000002": ("", "", 1), "OLDMATH000000001": ("g4-t1", "", 0)}
        terms = lambda code: sorted(
            d.execute("SELECT t.subject,t.term FROM account_terms t JOIN accounts a ON a.id=t.account_id WHERE a.code=?", (code,))
        )
        assert terms("OLDCHINESE000001") == [("chinese", "g3-t1"), ("english", "g3-t1"), ("math", "g3-t1")], "A组+B组: the term, three subjects"
        assert terms("OLDMATH000000001") == [("chinese", "g4-t1"), ("english", "g4-t1"), ("math", "g4-t1")]
        assert terms("OLDCHINESE000002") == []
        letters = d.execute("SELECT a.code FROM messages m JOIN accounts a ON a.id=m.account_id WHERE m.kind='thanks'").fetchall()
        assert sorted(r[0] for r in letters) == ["OLDCHINESE000001", "OLDMATH000000001"], "one letter per live account"
        assert d.execute("SELECT count(*) FROM account_devices").fetchone()[0] == 1
        schema.migrate(d)
        assert d.execute("SELECT count(*) FROM accounts").fetchone()[0] == 3, "runs once"
        d.close()


def test_device_limit_counts_every_subject(db):
    code = "DEVICELIMIT00001"
    new_account(db, [("math", "g3-t1"), ("english", "g3-t1")], code, device_limit=2)
    a, b, c = SiteClient("math"), SiteClient("english"), SiteClient("chinese")
    assert a.activate(code).status_code == 200 and b.activate(code).status_code == 200
    r = c.activate(code)
    assert r.status_code == 403 and r.get_json()["device_limit"] == 2
    assert a.get("/api/session").get_json()["games"], "a browser signed in on one site is signed in on all"


def test_grade_messages_and_home(db):
    aid = new_account(db, [("chinese", "g3-t1"), ("chinese", "g3-t2"), ("math", "g3-t2")], "GRADEPICK0000001")
    db.execute("INSERT INTO messages(account_id,kind,title,body,created_at) VALUES(?,'note','你好','第一封信',1)", (aid,))
    db.commit()
    c = SiteClient("chinese")
    body = c.activate("GRADEPICK0000001").get_json()
    assert body["pick_grade"] is True and body["terms"] == {"chinese": ["g3-t1", "g3-t2"], "english": [], "math": ["g3-t2"]}
    html = c.get("/").get_data(as_text=True)
    assert 'class="bell-count"' in html and 'id="grade-dialog"' in html
    assert c.post("/api/account/grade", json={"grade": "g4-t1"}).status_code == 400
    assert c.post("/api/account/grade", json={"grade": "g3-t2"}).status_code == 200
    html = c.get("/").get_data(as_text=True)
    assert "三年级下册" in html and "未开通" in html, "英语 is not held"
    assert "第一封信" in c.get("/messages").get_data(as_text=True)
    assert 'class="bell-count"' not in c.get("/").get_data(as_text=True), "opening the messages reads them"
    assert SiteClient("chinese").get("/messages").status_code == 302


def test_merge_moves_terms_and_scores(db):
    keep = new_account(db, [("chinese", "g3-t1")], "MERGEKEEP0000001")
    other = new_account(db, [("math", "g4-t1")], "MERGEOTHER000001")
    o = SiteClient("math")
    assert o.activate("MERGEOTHER000001").status_code == 200
    lid = db.execute("SELECT license_id FROM account_licenses WHERE account_id=? AND site='math'", (other,)).fetchone()[0]
    db.execute("INSERT INTO plays(site,license_id,game,mode,created_at) VALUES('math',?,'mental','solo',1)", (lid,))
    db.commit()
    c = SiteClient("chinese")
    assert c.activate("MERGEKEEP0000001").status_code == 200
    assert c.post("/api/account/merge", json={"key": "nope"}).status_code in (400, 403)
    r = c.post("/api/account/merge", json={"key": "MERGEOTHER000001"})
    assert r.status_code == 200 and r.get_json()["terms"]["math"] == ["g4-t1"]
    assert db.execute("SELECT merged_into FROM accounts WHERE id=?", (other,)).fetchone()[0] == keep
    mine = db.execute("SELECT license_id FROM account_licenses WHERE account_id=? AND site='math'", (keep,)).fetchone()[0]
    assert db.execute("SELECT count(*) FROM plays WHERE site='math' AND license_id=?", (mine,)).fetchone()[0] == 1
    assert c.post("/api/account/merge", json={"key": "MERGEOTHER000001"}).status_code == 400, "already merged"
    # the merged code still signs in, into the account it went into
    again = SiteClient("chinese")
    assert again.activate("MERGEOTHER000001").get_json()["terms"]["chinese"] == ["g3-t1"]


def test_wechat_sign_in_in_the_mini_program(db, monkeypatch):
    from core import accounts

    monkeypatch.setattr(accounts, "wechat_openid", lambda code: "openid-" + code if code != "bad" else None)
    ua = {"User-Agent": MINIPROGRAM_UA}
    c = SiteClient("math")
    r = c.get("/mistakes?wxcode=abc&x=1", headers=ua)
    assert r.status_code == 302 and r.headers["Location"] == "/math/mistakes?x=1", "the code is not left in the address"
    assert c.get("/api/session").status_code == 403, "an unbound WeChat user still enters a code"
    assert c.activate(KEYS["math"]).status_code == 200
    acct = account(db, "math")
    assert acct["wx_openid"] == "openid-abc", "activating binds the WeChat user seen first"
    # a new phone, same WeChat: signed in without a code
    phone = SiteClient("english")
    phone.get("/mistakes?wxcode=abc", headers=ua)
    assert phone.get("/api/session").status_code == 200
    # outside the mini program the code is ignored
    browser = SiteClient("english")
    browser.get("/mistakes?wxcode=abc")
    assert browser.get("/api/session").status_code == 403
    p = SiteClient("chinese")
    p.c = phone.c
    assert p.post("/api/account/wx/unbind", json={}).status_code == 200
    assert account(db, "math")["wx_openid"] is None
    db.execute("DELETE FROM account_devices WHERE account_id=?", (acct["id"],))
    db.commit()


@pytest.fixture
def live(monkeypatch):
    from core import papers

    monkeypatch.setattr(papers, "LIVE", True)
    return papers


def first_paper(papers, subject, term="g3-t1"):
    return next(p for p in sorted(papers.all_papers().values(), key=lambda p: p["id"]) if p["subject"] == subject and p["term"] == term)


def test_papers_wait_for_launch(db, monkeypatch):
    from core import papers

    monkeypatch.setattr(papers, "LIVE", False)
    pid = first_paper(papers, "chinese")["id"]
    c = SiteClient("chinese")
    c.activate()
    assert c.get("/papers/" + pid).status_code == 404 and "/papers/" not in c.get("/").get_data(as_text=True)
    admin = SiteClient("chinese")
    admin.login()
    assert admin.get("/papers/" + pid).status_code == 200 and admin.get(f"/papers/{pid}?print=answers").status_code == 200


def test_paper_grading_and_permission(db, live):
    paper = first_paper(live, "math")
    pid = paper["id"]
    assert SiteClient("chinese").get("/papers/" + pid).status_code == 403
    c = SiteClient("chinese")
    c.activate(KEYS["math"])
    page = c.get("/papers/" + pid).get_data(as_text=True)
    data = json.loads(page.split("window.PAPER = ")[1].split(";")[0])
    sent = json.dumps(data, ensure_ascii=False)
    for it in live.items(paper):
        assert '"explanation"' not in sent and (it["type"] not in ("choice", "judge") or f'"answer"' not in sent)
    right = {}
    for it in live.items(paper):
        if it["type"] in ("choice", "judge"):
            right[it["id"]] = it["answer"]
        elif it["type"] == "fill":
            right[it["id"]] = [a[0] for a in it["answers"]]
        elif it["type"] == "calc":
            right[it["id"]] = it["answers"][0] + (it.get("unit") or "")
    r = c.post(f"/api/papers/{pid}/submit", json={"answers": right})
    body = r.get_json()
    auto = sum(it["score"] for it in live.items(paper) if it["type"] in live.AUTO)
    assert r.status_code == 200 and abs(body["auto"] - auto) < 0.01 and body["total"] == 100
    wrong = c.post(f"/api/papers/{pid}/submit", json={"answers": {}}).get_json()
    assert wrong["score"] == 0 and all(x["right"] in (False, None) for x in wrong["items"])
    assert "最好" in c.get(f"/?s=math&grade=g3-t1&edition={paper['edition']}").get_data(as_text=True)
    other = SiteClient("chinese")
    other.activate()
    assert other.post(f"/api/papers/attempts/{body['attempt']}/self", json={"scores": {}}).status_code == 404


def test_self_scored_items(db, live):
    paper = next(p for p in live.all_papers().values() if p["term"] == "g3-t1" and any(i["type"] == "short" for i in live.items(p)))
    short = next(i for i in live.items(paper) if i["type"] == "short")
    c = SiteClient("chinese")
    c.activate()
    attempt = c.post(f"/api/papers/{paper['id']}/submit", json={"answers": {}}).get_json()["attempt"]
    r = c.post(f"/api/papers/attempts/{attempt}/self", json={"scores": {short["id"]: 999}})
    assert r.get_json()["score"] == short["score"], "a self score is capped at the item's points"


def test_answer_forms():
    from core.papers import grade_item, same

    assert same("１．５", ["3/2"]) and same("1 1/2", ["3/2"]) and same("1又1/2", ["3/2"]) and not same("11/2", ["3/2"])
    assert same(" 正方形。", ["正方形"]) and not same("", ["0"])
    assert grade_item({"type": "calc", "score": 4, "answers": ["36"], "unit": "元"}, "36元") == (4, True)
    assert grade_item({"type": "fill", "score": 4, "answers": [["a"], ["b"]]}, ["a", "x"]) == (2, False)
    assert grade_item({"type": "judge", "score": 2, "answer": False}, False) == (2, True)
    assert grade_item({"type": "judge", "score": 2, "answer": False}, 0) == (0, False)


def test_prune_keeps_assigned_codes_and_raises_their_devices():
    """manage.py prune-codes (core/prune.py) on a database of its own."""
    from core import schema
    from core.prune import prune

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / schema.DB_NAME
        schema.initialize(path)
        d = sqlite3.connect(path)
        rows = {  # code: (enabled, assigned, archived)
            "KEEPASSIGNED0001": (1, 1, None),
            "INUSENOTMARKED01": (1, None, None),
            "UNASSIGNED000001": (1, None, None),
            "DISABLED00000001": (0, 1, None),
            "ARCHIVED00000001": (0, None, 5),
        }
        ids = {}
        for code, (enabled, assigned, archived) in rows.items():
            ids[code] = d.execute(
                "INSERT INTO accounts(key_hash,code,enabled,device_limit,created_at,assigned_at,archived_at) VALUES(?,?,?,3,1,?,?)",
                (digest(code), code, enabled, assigned, archived),
            ).lastrowid
            d.execute("INSERT INTO account_terms VALUES(?,'chinese','g3-t1',0)", (ids[code],))
            lid = len(ids)
            d.execute("INSERT INTO licenses(site,id,key_hash,games,enabled,created_at) VALUES('chinese',?,?,'[]',1,1)", (lid, digest(code)))
            d.execute("INSERT INTO account_licenses VALUES(?,'chinese',?)", (ids[code], lid))
            d.execute("INSERT INTO plays(site,game,mode,license_id,created_at) VALUES('chinese','g','solo',?,1)", (lid,))
            d.execute("INSERT INTO messages(account_id,title,body,created_at) VALUES(?,'t','b',1)", (ids[code],))
        for lid, assigned in ((1, 1), (2, None)):
            d.execute("INSERT INTO licenses(site,id,key_hash,games,enabled,created_at,device_limit,assigned_at) VALUES('teacher',?,?,'[]',1,1,10,?)", (lid, f"t{lid}", assigned))
            d.execute("INSERT INTO ess_classes(license_id,name,grade,code,created_at) VALUES(?,'班',3,?,1)", (lid, f"C{lid}"))
        d.execute("INSERT INTO trials(site,game,device_hash,started_at) VALUES('chinese','g','dev',1)")
        counts = prune(d, [ids["INUSENOTMARKED01"]])
        d.commit()
        left = {r[0]: r[1] for r in d.execute("SELECT code,device_limit FROM accounts")}
        assert left == {"KEEPASSIGNED0001": 5, "INUSENOTMARKED01": 5}
        assert counts["marked_assigned"] == 1 and counts["accounts_deleted"] == 3
        assert d.execute("SELECT count(*) FROM plays").fetchone()[0] == 2
        assert d.execute("SELECT count(*) FROM messages").fetchone()[0] == 2
        assert d.execute("SELECT count(*) FROM account_terms").fetchone()[0] == 2
        assert [tuple(r) for r in d.execute("SELECT id,device_limit FROM licenses WHERE site='teacher'")] == [(1, 12)]
        assert [r[0] for r in d.execute("SELECT license_id FROM ess_classes")] == [1]
        assert d.execute("SELECT count(*) FROM trials").fetchone()[0] == 1, "a browser's used trial stays used"
        d.close()
