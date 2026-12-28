"""视频 (core/videos.py): covers for everyone, the 百度网盘 address only for who holds the subject of the term."""

import pytest
from conftest import SiteClient
from core import videos
from tools import videos as tool

SHARE = "链接: https://pan.baidu.com/s/1AbC_dEf-123?pwd=x7k2 提取码: x7k2 复制这段内容后打开百度网盘手机App"


@pytest.fixture(autouse=True)
def no_links(db):
    yield
    db.execute("DELETE FROM video_links")
    db.commit()


def save(text, subject="chinese", edition="", term="g3-t1"):
    c = SiteClient("chinese")
    c.login()
    return c.post("/admin/videos", {"subject": subject, "edition": edition, "term": term, "share": text})


def stored(db):
    return [tuple(r) for r in db.execute("SELECT subject,edition,term,url,code FROM video_links ORDER BY subject")]


def test_catalogs_and_covers_fit():
    assert tool.check() == []


def test_lesson_numbers_before_titles_that_start_with_digits():
    names = ["410以内的加减法", "211–20各数的组成", "1数到20", "3第几"]
    assert tool.lessons(names) == [(1, "数到20"), (2, "11–20各数的组成"), (3, "第几"), (4, "10以内的加减法")]
    many = [f"{n}课" for n in range(1, 13)]
    assert [n for n, _ in tool.lessons(many)] == list(range(1, 13))


def test_only_holders_get_the_address(db):
    save(SHARE)
    assert stored(db) == [("chinese", "", "g3-t1", "https://pan.baidu.com/s/1AbC_dEf-123", "x7k2")]
    # signed out: covers and titles, no address
    html = SiteClient("chinese").get("/?year=3&term=1&p=video").get_data(as_text=True)
    assert "大青树下的小学" in html and "/static/shared/video/c-g3-t1-01." in html
    assert "pan.baidu.com" not in html and "x7k2" not in html
    # the seed's Chinese code holds 语文 of 三年级上册 only
    holder = SiteClient("chinese")
    holder.activate()
    html = holder.get("/?p=video").get_data(as_text=True)
    assert "https://pan.baidu.com/s/1AbC_dEf-123?pwd=x7k2" in html and "提取码" in html
    # 复制链接 copies this address in the page itself, without leaving for the mini program's payment page
    assert 'class="video-url" readonly value="https://pan.baidu.com/s/1AbC_dEf-123?pwd=x7k2"' in html
    assert "/pages/pay/pay" not in html


def test_other_subjects_terms_and_editions_do_not_leak(db):
    save(SHARE.replace("1AbC", "1Math"), "math", "rj")
    save(SHARE.replace("1AbC", "1Four"), term="g4-t1")
    chinese = SiteClient("chinese")
    chinese.activate()  # holds only 语文 三上
    html = chinese.get("/?p=video").get_data(as_text=True)
    assert "pan.baidu.com" not in html and "整理中" in html
    assert "pan.baidu.com" not in chinese.get("/?grade=g4-t1&year=4&p=video").get_data(as_text=True)
    math = SiteClient("math")
    math.activate()
    portal = SiteClient("chinese")
    portal.c = math.c
    assert "1Math" in portal.get("/?s=math&edition=rj&p=video").get_data(as_text=True)
    assert "pan.baidu.com" not in portal.get("/?s=math&edition=bsd&p=video").get_data(as_text=True)


def test_back_office(db):
    assert SiteClient("chinese").get("/admin/videos").status_code == 302
    outsider = SiteClient("chinese")
    outsider.post("/admin/videos", {"subject": "chinese", "edition": "", "term": "g3-t1", "share": SHARE})
    for bad in ("https://evil.example/s/1AbC_dEf-123", "javascript:alert(1)", "随便写的"):
        save(bad)
    save(SHARE, "math", "bsd")
    save(SHARE, term="g9-t1")
    assert stored(db) == []
    save(SHARE)
    admin = SiteClient("chinese")
    admin.login()
    html = admin.get("/admin/videos").get_data(as_text=True)
    assert 'value="链接: https://pan.baidu.com/s/1AbC_dEf-123?pwd=x7k2 提取码: x7k2"' in html and "built-in" not in html
    admin.post("/admin/videos", {"subject": "chinese", "edition": "", "term": "g3-t1", "share": ""})
    assert stored(db) == []


def test_parse_share():
    assert videos.parse_share("https://pan.baidu.com/s/1abcdef 提取码：Ab12") == ("https://pan.baidu.com/s/1abcdef", "Ab12")
    assert videos.parse_share("https://pan.baidu.com/s/1abcdef") == ("https://pan.baidu.com/s/1abcdef", "")
    assert videos.parse_share("") is None
