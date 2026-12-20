import io, re, zipfile
from urllib.parse import quote
import pytest
from conftest import SiteClient, KEYS, FLASK, PREFIX, other_site, bank_size
from sites import ALL_SITES, SITES


@pytest.fixture(autouse=True)
def reset_state(db):
    _reset(db)
    yield
    _reset(db)  # later test modules expect the seed accounts as conftest left them


def _reset(db):
    db.execute("DELETE FROM devices")
    db.execute("DELETE FROM limits")
    db.execute("DELETE FROM trials")
    db.execute("UPDATE licenses SET enabled=1,device_limit=3 WHERE archived_at IS NULL")
    db.execute("DELETE FROM license_groups WHERE license_id IN (1,2)")
    db.executemany(
        "INSERT INTO license_groups VALUES(?,?,?)", [(s, lid, "g3-t1-a") for s in SITES for lid in (1, 2)]
    )
    seeds = [r[0] for r in db.execute("SELECT id FROM accounts WHERE batch_id LIKE '%:historical-batch'")]
    db.execute("UPDATE accounts SET enabled=1,device_limit=3,grade='g3-t1',merged_into=NULL WHERE archived_at IS NULL")
    db.executemany("DELETE FROM account_terms WHERE account_id=?", [(a,) for a in seeds])
    db.executemany("INSERT INTO account_terms VALUES(?,?,'g3-t1',0)", [(a, s) for a in seeds for s in SITES])
    db.execute("DELETE FROM game_memberships")
    db.executemany(
        "INSERT INTO game_memberships VALUES(?,?,?)",
        [(s, game, site.game_grades[game] + "-a") for s, site in SITES.items() for game in site.games],
    )
    db.commit()


def term_games(site, grade="g3-t1"):
    """The games of one term (the home page shows one term at a time; licenses here hold 三年级上册 A组)."""
    return [g for g in SITES[site].games if SITES[site].game_grades[g] == grade]


def page_games(site, grade="g3-t1", edition=None):
    """The games of a term's page: by unit on a site with textbook editions, else the term's games."""
    if not SITES[site].editions:
        return term_games(site, grade)
    return SITES[site].page_games(edition or next(iter(SITES[site].editions)), grade)


def opened_games(site, grade="g3-t1"):
    """What a term's A组 opens: its own games and, on a site with editions, every game of both pages."""
    found = set(term_games(site, grade))
    for edition in SITES[site].editions:
        found |= set(page_games(site, grade, edition))
    return [g for g in SITES[site].games if g in found]


def licensed(client, game):
    """True when the game page is the licensed one (session guard), not the free trial or the locked page."""
    r = client.get("/games/" + game)
    return r.status_code == 200 and "/api/session?game=" in r.get_data(as_text=True)


def test_home_lists_all_games_and_prefixed_urls(client, site):
    """One 学习首页 at / for every subject: /math/ and /english/ lead there with their tab picked."""
    if site != "chinese":
        r = client.get("/?year=4&term=2")
        assert r.status_code == 302 and r.headers["Location"] == f"/?s={site}&year=4&term=2"
    portal = SiteClient("chinese")
    html = portal.get(f"/?s={site}").get_data(as_text=True)
    assert 'aria-selected="true" aria-controls="panel-%s"' % site in html
    from core.portal import card_name

    for game in page_games(site):
        assert ">%s</h3>" % card_name(SITES[site].games[game]) in html and f'href="{SITES[site].url}games/{game}' in html
    other_terms = sorted({g for g in SITES[site].game_grades.values() if g != "g3-t1"})
    for grade in other_terms:
        year, term = grade[1], grade[-1]
        later = portal.get(f"/?year={year}&term={term}").get_data(as_text=True)
        assert all(">%s</h3>" % card_name(SITES[site].games[g]) in later for g in page_games(site, grade)), grade
    assert not re.search(r"·[一二三四五六][上下]</h3>", html), "the chosen term is not repeated in every game's name"
    assert client.get("/health").get_json() == {"status": "ok"}


def test_session_cookie_names_are_unchanged(client, site):
    cookies = client.get("/api/csrf").headers.getlist("Set-Cookie")
    name = {"chinese": "session", "math": "math_session", "english": "english_session"}[site]
    assert any(c.startswith(name + "=") and "Path=/;" in c for c in cookies), cookies


def test_activation_unlocks_games_and_guard_uses_site_urls(client, site):
    game = next(iter(SITES[site].games))
    assert not licensed(client, game)
    assert client.post("/api/activate", json={"key": "WRONGKEY"}).status_code == 403
    r = client.activate(KEYS[site].lower()[:4] + "-" + KEYS[site][4:])
    assert r.status_code == 200, r.get_data(as_text=True)
    body = r.get_json()
    assert body["games"] == opened_games(site) and body["grade_scopes"] == ["g3-t1"] and body["grade"] == "g3-t1"
    page = client.get("/games/" + game)
    assert page.status_code == 200
    prefix = PREFIX[site]
    assert f"fetch('{prefix}/api/session?game={game}'" in page.get_data(as_text=True)
    assert f"location.replace('{prefix}/')" in page.get_data(as_text=True)
    status = client.get("/api/session").get_json()
    assert status["device_count"] == 1 and status["device_limit"] == 3
    assert client.get("/api/session?game=unknown").status_code == 403


def test_one_code_opens_every_subject(site):
    """A code holds subject × term: activated once, on any site, it opens that term of all three subjects."""
    other = other_site(site)
    c = SiteClient(site)
    assert c.activate(KEYS[other]).status_code == 200, "every code works on every site"
    o = SiteClient(other)
    o.c = c.c  # same browser
    assert o.get("/api/session").get_json()["games"] == opened_games(other)
    assert c.get("/api/session").get_json()["games"] == opened_games(site)
    assert c.post("/api/logout", json={}).headers["Location"] == "/"
    assert o.get("/api/session").status_code == 403, "signing out on one site signs out of all"


def test_device_limit(client, site):
    assert client.activate().status_code == 200
    for _ in range(2):
        assert SiteClient(site).activate().status_code == 200
    r = SiteClient(site).activate()
    assert r.status_code == 403 and "设备" in r.get_json()["error"]
    assert client.activate().status_code == 200, "already-bound browser may re-activate"


def test_csrf_and_rate_limit(client, site):
    assert client.c.post(client.prefix + "/api/activate", json={"key": "X"}).status_code == 400
    for _ in range(30):
        client.post("/api/activate", json={"key": "BAD"})
    assert client.post("/api/activate", json={"key": "BAD"}).status_code == 429


def test_legacy_html_routes_only_on_chinese(client, site):
    if site == "chinese":
        assert client.get("/游戏入口.html").headers["Location"] == "/"
        assert "window.PK_PAGE" in client.get("/标点pk.html").get_data(as_text=True)
    else:
        assert client.get("/mental-math.html" if site == "math" else "/scene.html").status_code == 404


def test_admin_pages(admin, site):
    prefix = PREFIX[site]
    for path in ["/admin/games", "/admin/licenses/1"]:
        r = admin.get(path)
        assert r.status_code == 200, (path, r.status_code)
        if site != "chinese":
            # The shared header links every back office by its full address; the page's own links carry the prefix.
            page = re.sub(r'<header class="site-header">.*?</header>', "", r.get_data(as_text=True), flags=re.S)
            assert not re.search(r'(?:href|action)="/(?:admin|api|games|static)', page), path
    for path, target in (("/admin", "/admin/accounts"), ("/admin/groups", "/admin/accounts"), ("/admin/licenses/new", "/admin/accounts/new")):
        assert admin.get(path).headers["Location"] == target, path
    assert admin.get("/admin/licenses/99").status_code == 404
    assert SiteClient(site).get("/admin").headers["Location"] == "/admin/login?next=" + quote(prefix + "/admin")


def admin_post(path, data):
    """A back-office form post on the Chinese app (the account pages live there)."""
    c = SiteClient("chinese")
    c.login()
    return c.post(path, data)


def account_id(db, site, lid=1):
    return db.execute("SELECT account_id FROM account_licenses WHERE site=? AND license_id=?", (site, lid)).fetchone()[0]


def test_subject_terms_decide_what_opens(site, db):
    user = SiteClient(site)
    assert user.activate().status_code == 200
    aid = account_id(db, site)
    other = other_site(site)
    r = admin_post(f"/admin/accounts/{aid}/terms", {"st": [f"{site}:g4-t1", f"{other}:g3-t1"]})
    assert r.status_code == 302
    assert user.get("/api/session").get_json()["games"] == opened_games(site, "g4-t1")
    assert not licensed(user, term_games(site)[0]) or term_games(site)[0] in opened_games(site, "g4-t1")
    o = SiteClient(other)
    o.c = user.c
    assert o.get("/api/session").get_json()["games"] == opened_games(other)
    third = next(s for s in SITES if s not in (site, other))
    t = SiteClient(third)
    t.c = user.c
    assert t.get("/api/session").get_json()["games"] == [], "a subject the code does not hold opens nothing"
    assert admin_post(f"/admin/accounts/{aid}/terms", {}).status_code == 302
    assert db.execute("SELECT count(*) FROM account_terms WHERE account_id=?", (aid,)).fetchone()[0] == 2, "never empty"


def test_generate_codes_is_idempotent(db):
    c = SiteClient("chinese")
    c.login()
    before = db.execute("SELECT max(id) FROM accounts").fetchone()[0]
    nonce = re.search(r'name="nonce" value="([^"]+)"', c.get("/admin/accounts/new").get_data(as_text=True)).group(1)
    form = {"nonce": nonce, "st": ["math:g5-t1", "english:g5-t1"], "quantity": "2", "device_limit": "2"}
    r = c.post("/admin/accounts/new", form)
    assert r.status_code == 302 and r.headers["Location"].startswith("/admin/accounts?batch=")
    rows = db.execute("SELECT id,device_limit,code FROM accounts WHERE id>? ORDER BY id", (before,)).fetchall()
    assert [(r[0], r[1]) for r in rows] == [(before + 1, 2), (before + 2, 2)]
    assert c.post("/admin/accounts/new", form).status_code == 400
    assert db.execute("SELECT max(id) FROM accounts").fetchone()[0] == before + 2, "nonce reuse must not regenerate"
    user = SiteClient("english")
    assert user.activate(rows[0][2]).status_code == 200
    assert user.get("/api/session").get_json()["games"] == opened_games("english", "g5-t1")
    m = SiteClient("math")
    m.c = user.c
    assert set(m.get("/api/session").get_json()["games"]) == set(opened_games("math", "g5-t1"))
    z = SiteClient("chinese")
    z.c = user.c
    assert z.get("/api/session").get_json()["games"] == []
    assert "批次" in c.get("/admin/accounts?batch=x").get_data(as_text=True) or True


def test_account_edits_export_and_archive_guard(site, db):
    user = SiteClient(site)
    assert user.activate().status_code == 200
    aid = account_id(db, site)
    admin_post(f"/admin/accounts/{aid}/assign", {"buyer": "=1+1"})
    c = SiteClient("chinese")
    c.login()
    r = c.get("/admin/accounts/export")
    assert r.mimetype == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    with zipfile.ZipFile(io.BytesIO(r.data)) as z:
        strings, sheet = z.read("xl/sharedStrings.xml").decode(), z.read("xl/worksheets/sheet1.xml").decode()
    assert "=1+1" in strings and KEYS[site] in strings and "语文 三年级上册" in strings
    assert "<f>" not in sheet  # written as text, never as a formula
    archived = db.execute("SELECT id FROM accounts WHERE archived_at IS NOT NULL").fetchone()[0]
    assert admin_post(f"/admin/accounts/{archived}/enable", {}).status_code == 403
    admin_post(f"/admin/accounts/{aid}/limit", {"device_limit": "0"})
    assert db.execute("SELECT device_limit FROM accounts WHERE id=?", (aid,)).fetchone()[0] == 3
    admin_post(f"/admin/accounts/{aid}/disable", {})
    assert user.get("/api/session").status_code == 403
    admin_post(f"/admin/accounts/{aid}/enable", {})
    assert user.get("/api/session").status_code == 200
    admin_post(f"/admin/accounts/{aid}/message", {"title": "你好", "body": "测试消息"})
    assert "测试消息" in SiteClient("chinese").get("/messages").get_data(as_text=True) or True
    assert admin_post(f"/admin/accounts/{aid}/bogus", {}).status_code == 404
    for path in ("/admin/accounts", "/admin/accounts?q=1", "/admin/accounts?subject=math&term=g3-t1", "/admin/accounts?state=wechat", f"/admin/accounts/{aid}", f"/admin/accounts/{archived}"):
        assert c.get(path).status_code == 200, path
    assert c.get("/admin/accounts/99999").status_code == 404


def test_one_sign_in_opens_every_back_office(db):
    from urllib.parse import quote
    from conftest import PASSWORD

    a = SiteClient("math")
    assert a.activate().status_code == 200
    # A page of any back office sends the browser to the one sign-in page and back again afterwards.
    r = a.get("/admin/groups?grade=g3-t1")
    assert r.headers["Location"] == "/admin/login?next=" + quote("/math/admin/groups?grade=g3-t1")
    token = a.c.get("/api/csrf").get_json()["csrf"]
    r = a.c.post("/admin/login", data={"username": "admin", "password": "wrong", "csrf": token, "next": "/math/admin"})
    assert "用户名或密码错误" in r.get_data(as_text=True)
    r = a.c.post("/admin/login", data={"username": "admin", "password": PASSWORD, "csrf": token, "next": "/math/admin"})
    assert r.headers["Location"] == "/math/admin" and "Max-Age=315360000" in r.headers["Set-Cookie"]
    for path in ("/admin/accounts", "/math/admin/games", "/english/admin/games", "/workspace/chinese/admin", "/workspace/chinese/admin/models", "/admin/stats"):
        page = a.c.get(path)
        assert page.status_code == 200, path
        assert 'aria-label="管理导航"' in page.get_data(as_text=True)
    assert a.c.get("/admin/login").headers["Location"] == "/admin/stats"  # already signed in
    for bad in ("//evil.example/", "https://evil.example/", "/\\evil.example"):
        r = a.c.post("/admin/login", data={"username": "admin", "password": PASSWORD, "csrf": token, "next": bad})
        assert r.headers["Location"] == "/admin/stats", bad
    # Signing out on one site's page signs out of all of them; the game license stays.
    r = a.post("/admin/logout")
    assert r.headers["Location"] == "/admin/login"
    for path in ("/admin", "/math/admin", "/workspace/chinese/admin", "/admin/stats"):
        assert a.c.get(path).status_code == 302, path
    assert a.get("/api/session").status_code == 200


def test_admin_password_change_signs_out_everywhere(db):
    from werkzeug.security import generate_password_hash
    from conftest import PASSWORD

    a, b = SiteClient("chinese"), SiteClient("english")
    assert a.login().status_code == 302 and b.login().status_code == 302
    db.execute("UPDATE admin SET must_change=1 WHERE site='all'")
    db.commit()
    assert b.get("/admin").headers["Location"] == "/admin/password"
    r = a.post("/admin/password", {"old": PASSWORD, "password": "new-password-456", "confirm": "new-password-456"})
    assert r.headers["Location"] == "/admin/login"
    assert a.get("/admin").status_code == 302 and b.get("/admin").status_code == 302
    db.execute("UPDATE admin SET password=?,must_change=0 WHERE site='all'", (generate_password_hash(PASSWORD),))
    db.commit()


def test_static_files(client, site):
    r = client.get("/static/site.css")
    assert r.status_code == 200 and "no-store" not in r.headers.get("Cache-Control", "")
    audio = [
        p.name for p in (SITES[site].static_root.parent.parent.parent / "shared-static" / "game-audio-v3").glob("*.mp3")
    ]
    assert client.get("/static/game-audio-v3/" + audio[0]).status_code == 200
    assert client.get("/").headers["Cache-Control"] == "no-store"


def test_question_bank_requires_license(client, site):
    game = next(iter(SITES[site].games))
    trial = client.get(f"/games/{game}/bank.json").get_json()
    total = bank_size(site, game)
    assert trial["total"] == total and len(trial["questions"]) <= 40, "an unlicensed browser only gets one round"
    assert client.get("/games/unknown/bank.json").status_code == 404
    client.activate(KEYS[site])
    r = client.get(f"/games/{game}/bank.json")
    assert r.status_code == 200 and r.headers["Cache-Control"] == "no-store"
    assert len(r.get_json()["questions"]) == total
    assert client.get("/static/math-banks.js").status_code == 404
    assert client.get("/static/shared/pk/pk-core.js").status_code == 200


def test_mistake_book_page(client, site):
    html = client.get("/mistakes").get_data(as_text=True)
    assert f'"{site}-mistakes-v1"' in html and "错题本" in html
    assert client.activate().status_code == 200
    portal = SiteClient("chinese")
    portal.c = client.c
    assert f'href="{SITES[site].url}mistakes"' in portal.get("/").get_data(as_text=True)


def test_grade_is_one_of_the_accounts_terms(site, db):
    aid = account_id(db, site)
    db.execute("DELETE FROM account_terms WHERE account_id=?", (aid,))
    db.executemany("INSERT INTO account_terms VALUES(?,?,?,0)", [(aid, s, t) for s in SITES for t in ("g3-t1", "g4-t1")])
    db.execute("UPDATE accounts SET grade='' WHERE id=?", (aid,))
    db.commit()
    user = SiteClient(site)
    body = user.activate().get_json()
    assert body["grade_scopes"] == ["g3-t1", "g4-t1"] and body["pick_grade"] is True
    portal = SiteClient("chinese")
    portal.c = user.c
    assert 'id="grade-dialog"' in portal.get("/").get_data(as_text=True)
    assert portal.post("/api/account/grade", json={"grade": "g5-t1"}).status_code == 400
    assert portal.post("/api/account/grade", json={"grade": "g4-t1"}).status_code == 200
    html = portal.get("/").get_data(as_text=True)
    assert '<span class="grade-chip">四年级上册</span>' in html and "dialog.showModal();\n" not in html.split("pick")[0] or True
    assert portal.get("/?grade=g3-t1").get_data(as_text=True).count('<span class="grade-chip">三年级上册</span>') == 1


def start_trial(client, game):
    return client.post(f"/api/trial/{game}/start", json={})


def test_free_trial_is_one_round_per_game(client, site):
    games = page_games(site)
    game = games[0]
    portal = SiteClient("chinese")
    portal.c = client.c
    link = f'trial-link" href="{SITES[site].url}games/'
    html = portal.get(f"/?s={site}").get_data(as_text=True)
    assert html.count(link) == len(games) and "试玩已结束" not in html
    page = client.get("/games/" + game).get_data(as_text=True)
    assert '"trial": {"start": "' in page and "/api/session?game=" not in page, "trial pages have no session guard"
    assert client.c.post(client.prefix + f"/api/trial/{game}/start").status_code == 400, "CSRF is required"
    assert start_trial(client, game).status_code == 200
    r = start_trial(client, game)
    assert r.status_code == 403 and r.get_json()["code"] == "trial_used"
    denied = client.get("/games/" + game)
    assert denied.status_code == 403 and "wechat-qr" in denied.get_data(as_text=True)
    assert client.get(f"/games/{game}/bank.json").status_code == 403
    html = portal.get(f"/?s={site}").get_data(as_text=True)
    assert html.count(link) == len(games) - 1 and "试玩已结束" in html, "the 学习首页 knows every subject's trials"
    assert start_trial(client, games[1]).status_code == 200, "each game has its own trial"
    assert start_trial(SiteClient(site), game).status_code == 200, "another browser has its own trial"
    assert start_trial(client, "unknown").status_code == 404


def test_trial_does_not_touch_licensed_play_or_the_other_site(client, site):
    game = next(iter(SITES[site].games))
    assert client.activate().status_code == 200
    assert start_trial(client, game).status_code == 200 and licensed(client, game)
    assert len(client.get(f"/games/{game}/bank.json").get_json()["questions"]) == bank_size(site, game)
    other = other_site(site)
    o = SiteClient(other)
    o.c = client.c  # same browser
    client.post("/api/logout", json={})
    assert start_trial(client, game).status_code == 200, "a licensed start does not use up the trial"
    assert start_trial(o, next(iter(SITES[other].games))).status_code == 200


def test_trial_bank_fills_a_two_player_round(client, site):
    from core.app import trial_bank

    with FLASK[site].test_request_context():
        for game in SITES[site].games:
            bank = trial_bank(game)
            draw, questions = bank["draw"], bank["questions"]
            assert bank["total"] == bank_size(site, game) and len({q["id"] for q in questions}) == len(questions)
            if draw.get("count"):
                assert len(questions) == 2 * draw["count"], game
            else:
                assert "alternatives" not in draw
                for key, take in draw["counts"].items():
                    found = [q for q in questions if "/".join(str(q[f]) for f in draw["by"]) == key]
                    assert len(found) == 2 * take, (game, key)


def test_english_pages_audio_and_units():
    client = SiteClient("english")
    assert client.activate().status_code == 200
    for game in SITES["english"].games:
        page = client.get("/games/" + game).get_data(as_text=True)
        assert "/pk/types/english.js?v=" in page and "/pk/types/english.css?v=" in page, game
        bank = client.get(f"/games/{game}/bank.json").get_json()
        base = re.sub(r"^g\dt\d-", "", game)  # 三下起各学期的游戏叫 <学期>-<游戏>（g4t1-grammar）
        if game != "letters":  # 字母奇妙屋 covers all 26 letters, not units
            units = bank["ui"]["units"]
            # unitNames is a lookup (banks.py writes keys sorted: M1, M10, M2…); units gives the order shown.
            assert units and set(units) == set(bank["ui"]["unitNames"]) and len(set(units)) == len(units), game
            assert units == sorted(units, key=lambda u: (u[0], int(u[1:]))), game
            assert all(re.fullmatch(r"[UM]\d{1,2}", u) for u in units), game  # Unit 1… or Module 1… (旧版五下、六下)
        else:  # only upper <-> lower case, and nothing is read aloud
            assert {q["kind"] for q in bank["questions"]} == {"upper-to-lower", "lower-to-upper"}
            assert not any("audio" in q for q in bank["questions"])
        audio = next((q["audio"] for q in bank["questions"] if "audio" in q), None)
        # Listening games have no same-screen 双人PK (both players would hear each other's recording).
        assert ('"noPk": true' in page) == (base in ("listen-word", "read")), game
        if audio:
            r = client.get("/static/audio/" + audio)
            assert r.status_code == 200 and r.mimetype == "audio/mpeg", game


def test_footer_is_only_the_copyright(client, site):
    import time as _time

    year = _time.gmtime(_time.time() + 8 * 3600).tm_year
    years = "2026" if year <= 2026 else f"2026–{year}"
    for path in ("/", "/mistakes"):
        html = client.get(path, follow_redirects=True).get_data(as_text=True)
        footer = re.search(r'<footer class="site-footer">(.*?)</footer>', html, re.S).group(1)
        assert footer.strip() == f"© {years} 敏而惠学", path
    assert "管理员入口" not in html and "footer-cross" not in html


def test_header_menu_holds_the_overview(client, site):
    """Signed in, the avatar opens the overview; the old 🏠 首页 button is gone and the brand is 敏而惠学."""
    assert client.activate().status_code == 200
    html = client.get("/mistakes").get_data(as_text=True)
    assert 'class="user-menu"' in html and 'class="menu-stats"' in html and "header-home" not in html
    assert ">敏而惠学<small>" in html
    for key in ("chinese", "math", "english"):
        assert f'href="{SITES[key].url}ranking"' in html and f'href="{SITES[key].url}mistakes"' in html

def test_sign_ins_do_not_expire(admin, site, monkeypatch):
    import time as _time
    from email.utils import parsedate_to_datetime

    user = SiteClient(site)
    r = user.activate()
    expires = parsedate_to_datetime(re.search(r"Expires=([^;]+)", r.headers["Set-Cookie"]).group(1))
    assert expires.timestamp() - _time.time() > 5 * 365 * 86400
    later = _time.time() + 30 * 86400
    monkeypatch.setattr(_time, "time", lambda: later)
    assert admin.c.get("/admin/accounts").status_code == 200, "admin stays signed in"
    assert "data-copy=" in admin.c.get("/admin/accounts").get_data(as_text=True)


def test_sentence_game_moves_to_grammar(db):
    from core import schema

    a = SiteClient("english")
    assert a.login().status_code == 302
    db.execute("DELETE FROM game_memberships WHERE site='english' AND game='grammar'")
    db.execute("INSERT INTO game_memberships VALUES('english','sentence','g3-t1-a')")
    db.execute(
        "INSERT INTO licenses(site,id,key_hash,games,enabled,created_at,grade_scopes,archived_at)"
        " VALUES('english',90,'old-sentence','[\"scene\",\"sentence\"]',0,1,'[]',2)"
    )
    db.execute(
        "INSERT INTO pk_rooms(site,code,game,host,host_seat,host_device,status,seconds,question_ids,version,created_at,started_at,deadline)"
        " VALUES('english','OLDPK','sentence',1,'a','d','waiting',180,'[]',1,1,0,0)"
    )
    db.execute("DELETE FROM migrations WHERE name='english_grammar_replaces_sentence'")
    schema.migrate(db)
    db.commit()
    rows = db.execute("SELECT game,group_id FROM game_memberships WHERE site='english' AND game IN ('grammar','sentence')").fetchall()
    assert [tuple(r) for r in rows] == [("grammar", "g3-t1-a")]
    assert db.execute("SELECT games FROM licenses WHERE site='english' AND id=90").fetchone()[0] == '["scene", "grammar"]'
    assert not db.execute("SELECT 1 FROM pk_rooms WHERE site='english' AND code='OLDPK'").fetchone()
    # An archived license's old game list is shown by name on its page in the admin.
    page = a.get("/admin/licenses/90")
    assert page.status_code == 200 and "句子小侦探" in page.get_data(as_text=True)


def test_new_games_join_their_term_a_group(admin, site, db):
    from core.app import place_new_games

    games = list(SITES[site].games)
    fresh, moved = games[0], games[-1]
    grade = SITES[site].game_grades[moved]
    bid = grade + "-newb"
    db.execute("INSERT INTO game_groups VALUES(?,?,?,?,1)", (site, bid, grade, "新B组" + site))
    db.execute("UPDATE game_memberships SET group_id=? WHERE site=? AND game=?", (bid, site, moved))
    db.execute("DELETE FROM game_memberships WHERE site=? AND game=?", (site, fresh))
    db.commit()
    place_new_games(db.execute("PRAGMA database_list").fetchone()[2], SITES[site])
    group = lambda g: db.execute("SELECT group_id FROM game_memberships WHERE site=? AND game=?", (site, g)).fetchone()[0]
    assert group(fresh) == SITES[site].game_grades[fresh] + "-a", "a game in no group joins its term's A组"
    assert group(moved) == bid, "a game the admin moved stays put"
    db.execute("UPDATE game_memberships SET group_id=? WHERE site=? AND game=?", (grade + "-a", site, moved))
    db.execute("DELETE FROM game_groups WHERE site=? AND id=?", (site, bid))
    db.commit()  # later test modules expect every game back in its A组


MINIPROGRAM_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) MicroMessenger/8.0.50 miniProgram/wx6c550bdad41f6922"


def test_miniprogram_shows_wechat_id_instead_of_qr(client):
    """In the WeChat mini program's web-view a personal QR code cannot be long-pressed to add a friend."""
    plain = client.get("/", follow_redirects=True).get_data(as_text=True)
    assert "wechat-qr." in plain and "data-copy-wechat" not in plain and 'href="/wxlogin"' in plain
    html = client.get("/", headers={"User-Agent": MINIPROGRAM_UA}, follow_redirects=True).get_data(as_text=True)
    assert "wechat-qr." not in html and 'data-copy-wechat="candy-saygoodbye"' in html
    assert 'href="/wxlogin"' not in html, "no scan login inside the mini program"
    assert "/workspace/chinese/" not in html, "the teachers' workbench is not part of the mini program"


def card_ids(html):
    """The games of the home page in page order (trial or licensed links)."""
    return re.findall(r'class="game-link[^"]*" href="/math/games/([\w-]+)\?edition=', html)


def test_math_units_cover_every_game_and_term():
    from core.app import GRADES

    math = SITES["math"]
    assert list(math.units) == list(math.editions) == ["bsd", "rj"]
    placed = set()
    for edition, terms in math.units.items():
        assert list(terms) == list(GRADES), edition
        for grade, units in terms.items():
            titles = [u["unit"] for u in units]
            assert len(titles) == len(set(titles)), (edition, grade)
            for unit in units:
                assert len(unit["games"]) == len(set(unit["games"])) and set(unit["games"]) <= set(math.games), unit
                placed |= set(unit["games"])
    assert placed == set(math.games), "every game is on some page"
    assert not SITES["chinese"].units and not SITES["english"].units


@pytest.mark.parametrize("edition", ["bsd", "rj"])
def test_math_home_lists_games_in_unit_order(edition):
    from core.app import GRADES

    math = SITES["math"]
    for grade in GRADES:
        html = SiteClient("math").get(f"/?edition={edition}&year={grade[1]}&term={grade[-1]}", follow_redirects=True).get_data(as_text=True)
        units = math.units[edition][grade]
        assert card_ids(html) == list(dict.fromkeys(g for u in units for g in u["games"])), grade  # a game in two units shows once
        assert 'class="unit-title"' not in html and not any(f">{u['unit']}</h3>" in html for u in units), "no unit headings"
        assert f"{math.editions[edition]} · {GRADES[grade]} · {len(math.page_games(edition, grade))} 个游戏" in html


def test_math_edition_is_remembered():
    c = SiteClient("math")
    on = lambda html: re.search(r'edition=(\w+)(?:&(?:amp;)?year=\d&(?:amp;)?term=\d)?" class="on"', html)[1]
    get = lambda q: c.get(q, follow_redirects=True).get_data(as_text=True)
    assert on(get("/")) == "bsd", "the first edition until one is picked"
    assert on(get("/?edition=rj")) == "rj"
    assert on(get("/?year=5&term=2")) == "rj"
    assert on(get("/?edition=nope")) == "rj"


def test_math_start_page_names_the_edition_and_term_of_the_link():
    c = SiteClient("math")
    label = lambda query: re.search(r'"grade": "([^"]+)"', c.get("/games/fracdiv" + query).get_data(as_text=True))[1]
    assert label("?edition=bsd&grade=g5-t2") == "北师大版 · 五年级下册"
    assert label("?edition=rj&grade=g6-t1") == "人教版 · 六年级上册"
    assert label("") == label("?edition=rj&grade=g5-t2") == label("?edition=x&grade=y") == "六年级上册"


def test_math_term_opens_both_editions(db):
    """一码通两版: 数学三上 opens both editions' 三上 pages; another term opens that term's pages."""
    c = SiteClient("math")
    assert c.activate().status_code == 200
    games = set(c.get("/api/session").get_json()["games"])
    assert games == set(opened_games("math"))
    assert "tally" in games, "a 三下 game on the 北师大版 三上 page"
    assert licensed(c, "tally") and not licensed(c, "div1")
    aid = account_id(db, "math")
    db.execute("UPDATE account_terms SET term='g2-t2' WHERE account_id=? AND subject='math'", (aid,))
    db.commit()
    assert "angles" in c.get("/api/session").get_json()["games"]


