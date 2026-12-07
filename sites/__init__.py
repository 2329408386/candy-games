from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent


@dataclass(frozen=True)
class Site:
    key: str
    title: str
    cookie_name: str
    secret_env: str
    games: dict  # game id -> display name, in display order
    files: dict  # game id -> HTML file under games/
    admin_hint: str
    admin_scope_header: str
    url: str = "/"
    emoji: str = ""
    legacy_html_routes: bool = False
    game_grades: dict = field(default_factory=dict)
    kind: str = "games"  # "games" (the game sites) or "workbench" (语文老师工作台, core/essay)

    def __post_init__(self):
        if not self.game_grades:
            object.__setattr__(self, "game_grades", {game: "g3-t1" for game in self.games})

    @property
    def game_root(self):
        return ROOT / self.key / "games"

    @property
    def bank_root(self):
        return ROOT / self.key / "banks"

    @property
    def static_root(self):
        return ROOT / self.key / "static"

    @property
    def template_root(self):
        return ROOT / self.key / "templates"


CHINESE = Site(
    key="chinese",
    title="语文小游戏",
    url="/",
    emoji="📖",
    cookie_name="session",
    secret_env="CHINESE_SECRET",
    legacy_html_routes=True,
    games={
        "punctuation": "标点PK",
        "dedide": "的地得PK",
        "reading": "课外阅读PK",
        "sentence": "修改病句PK",
        "polyphone": "多音字PK",
        "similar-char": "形近字PK",
        "passive": "被字句PK",
        "expand": "扩写句子PK",
        "shorten": "缩写句子PK",
        "rhetorical": "反问句改陈述句PK",
        "poetry": "古诗词PK",
    },
    files={
        "punctuation": "标点pk.html",
        "dedide": "的地得pk.html",
        "reading": "课外阅读pk.html",
        "sentence": "修改病句pk.html",
        "polyphone": "多音字练习pk.html",
        "similar-char": "形近字练习pk.html",
        "passive": "改写被字句pk.html",
        "expand": "扩写句子pk.html",
        "shorten": "缩写句子pk.html",
        "rhetorical": "反问句改陈述句pk.html",
        "poetry": "古诗词pk.html",
    },
    admin_hint="按年级分配授权，填写备注后将授权码发送给用户。",
    admin_scope_header="授权年级／学期",
)
MATH = Site(
    key="math",
    title="数学小游戏",
    url="/math/",
    emoji="✏️",
    cookie_name="math_session",
    secret_env="MATH_SECRET",
    games={
        "conversion": "单位换算PK",
        "mental": "口算PK",
        "measure": "量长度PK",
        "units": "长度单位PK",
        "directions": "校园方向PK",
        "outfit": "小小搭配师",
        "angles": "角的小侦探",
        "odometer": "里程表小司机",
        "shop": "小当家大采购",
        "decimals": "小数变变变",
        "bignum": "大数小管家",
        "protractor": "量角小能手",
        "multiply": "竖式乘法工坊",
        "models": "数量关系小达人",
        "lines": "平行垂直小工匠",
        "barchart": "条形统计图",
        "views": "小小观察员",
        "decimul": "小数乘法点点看",
        "decidiv": "小数除法搬家记",
        "motion": "图形变变变",
        "letters": "字母小算式",
        "area": "面积小测量师",
        "chance": "摸球可能性",
        "trees": "植树小队长",
        "sorting": "分类小管家",
        "times": "乘法口诀屋",
        "share": "平均分糖果",
        "compass": "方向小向导",
        "cm": "厘米和米",
        "nines": "七八九口诀",
        "lineup": "排队数一数",
        "bonds": "数的分与合",
        "solids": "认识立体图形",
        "teens": "小棒数一数",
        "maketen": "凑十小能手",
        "seats": "数对找座位",
        "fracmul": "分数乘法涂一涂",
        "fracdiv": "分数除法变乘法",
        "negative": "负数温度计",
        "circle": "圆的测量",
        "percent": "百分数小店",
        "tangram": "七巧板拼拼看",
        "breakten": "破十小能手",
        "chart100": "百数图寻宝",
        "oral100": "口算小火车",
        "vertical": "竖式小工匠",
        "partwhole": "数量关系图",
        "rmb": "欢乐购物街",
        "clock": "钟表小管家",
        "remain": "余数小管家",
        "multdiv": "乘除小侦探",
        "abacus": "算盘数万千",
        "approx": "估一估比一比",
        "add10k": "万以内加减法",
        "symmove": "对称平移旋转",
        "div1": "除法小竖式",
        "perim": "周长小卫士",
        "cover": "面积铺一铺",
        "tally": "统计小调查",
        "calendar": "年月日的秘密",
        "decimal3": "小数初相识",
        "order4": "运算顺序闯关",
        "laws": "运算定律巧算",
        "decsense": "小数的意义",
        "triangle": "三角形探秘",
        "decadd": "小数加减法",
        "viewmove": "观察与运动",
        "average": "平均数和条形图",
        "chicken": "鸡兔同笼",
        "factors": "因数倍数筛一筛",
        "cuboid": "长方体表面积",
        "volume": "体积和容积",
        "fracmean": "分数的意义",
        "gcdlcm": "公因数公倍数",
        "fracadd": "分数加减法",
        "oddcoin": "找次品",
        "cylinder": "圆柱小工厂",
        "cone": "圆锥倒沙子",
        "ratio": "比例配对",
        "scale": "地图比例尺",
        "pigeon": "鸽巢问题",
        "discount": "折扣成数小账本",
        "journey": "相遇与追及",
    },
    files={
        "conversion": "unit-conversion.html",
        "mental": "mental-math.html",
        "measure": "measure-length.html",
        "units": "length-units.html",
        "directions": "campus-directions.html",
        "outfit": "outfit-match.html",
        "angles": "angle-detective.html",
        "odometer": "odometer-driver.html",
        "shop": "shop-keeper.html",
        "decimals": "decimal-magic.html",
        "bignum": "big-numbers.html",
        "protractor": "angle-measure.html",
        "multiply": "column-multiply.html",
        "models": "quantity-models.html",
        "lines": "parallel-lines.html",
        "barchart": "bar-chart.html",
        "views": "cube-views.html",
        "decimul": "decimal-multiply.html",
        "decidiv": "decimal-divide.html",
        "motion": "shape-motion.html",
        "letters": "letter-algebra.html",
        "area": "polygon-area.html",
        "chance": "chance-bag.html",
        "trees": "tree-planting.html",
        "sorting": "sort-tidy.html",
        "times": "multiply-table.html",
        "share": "fair-share.html",
        "compass": "compass-guide.html",
        "cm": "cm-and-m.html",
        "nines": "table-nines.html",
        "lineup": "line-up.html",
        "bonds": "number-bonds.html",
        "solids": "solid-shapes.html",
        "teens": "teen-numbers.html",
        "maketen": "make-ten.html",
        "seats": "seat-pairs.html",
        "fracmul": "fraction-multiply.html",
        "fracdiv": "fraction-divide.html",
        "negative": "negative-numbers.html",
        "circle": "circle-measure.html",
        "percent": "percent-shop.html",
        "tangram": "tangram-shapes.html",
        "breakten": "break-ten.html",
        "chart100": "hundred-chart.html",
        "oral100": "oral-100.html",
        "vertical": "vertical-calc.html",
        "partwhole": "part-whole.html",
        "rmb": "rmb-shop.html",
        "clock": "clock-time.html",
        "remain": "remainder-divide.html",
        "multdiv": "times-divide.html",
        "abacus": "abacus-numbers.html",
        "approx": "estimate-compare.html",
        "add10k": "add-sub-10000.html",
        "symmove": "symmetry-move.html",
        "div1": "divide-one-digit.html",
        "perim": "perimeter-walk.html",
        "cover": "area-cover.html",
        "tally": "tally-survey.html",
        "calendar": "calendar-days.html",
        "decimal3": "decimal-intro.html",
        "order4": "operation-order.html",
        "laws": "calc-laws.html",
        "decsense": "decimal-sense.html",
        "triangle": "triangle-explore.html",
        "decadd": "decimal-add-sub.html",
        "viewmove": "view-move.html",
        "average": "average-bars.html",
        "chicken": "chicken-rabbit.html",
        "factors": "factors-multiples.html",
        "cuboid": "cuboid-surface.html",
        "volume": "volume-capacity.html",
        "fracmean": "fraction-meaning.html",
        "gcdlcm": "gcd-lcm.html",
        "fracadd": "fraction-add-sub.html",
        "oddcoin": "odd-coin.html",
        "cylinder": "cylinder-net.html",
        "cone": "cone-volume.html",
        "ratio": "ratio-pairs.html",
        "scale": "map-scale.html",
        "pigeon": "pigeon-hole.html",
        "discount": "discount-tax.html",
        "journey": "meet-chase.html",
    },
    # Grouped by term (一上, 一下, 二上, 二下, 三上, 三下, 四上, 四下, 五上, 五下, 六上, 六下): the home page shows one term at a time.
    game_grades={
        **{g: "g1-t2" for g in ("tangram", "breakten", "chart100", "oral100", "vertical", "partwhole", "rmb")},
        **{g: "g1-t1" for g in ("lineup", "bonds", "solids", "teens", "maketen")},
        **{g: "g2-t2" for g in ("clock", "remain", "multdiv", "abacus", "approx", "add10k")},
        **{g: "g2-t1" for g in ("sorting", "times", "share", "compass", "cm", "nines")},
        **{g: "g3-t2" for g in ("symmove", "div1", "perim", "cover", "tally", "calendar", "decimal3")},
        **{g: "g3-t1" for g in ("conversion", "mental", "measure", "units", "directions", "outfit", "angles", "odometer", "shop", "decimals")},
        **{g: "g4-t2" for g in ("order4", "laws", "decsense", "triangle", "decadd", "viewmove", "average", "chicken")},
        **{g: "g4-t1" for g in ("bignum", "protractor", "multiply", "models", "lines", "barchart")},
        **{g: "g5-t2" for g in ("factors", "cuboid", "volume", "fracmean", "gcdlcm", "fracadd", "oddcoin")},
        **{g: "g6-t2" for g in ("cylinder", "cone", "ratio", "scale", "pigeon", "discount", "journey")},
        **{g: "g6-t1" for g in ("seats", "fracmul", "fracdiv", "negative", "circle", "percent")},
        **{g: "g5-t1" for g in ("views", "decimul", "decidiv", "motion", "letters", "area", "chance", "trees")},
    },
    admin_hint="按学期和游戏组分配授权，填写备注后将授权码发送给用户。",
    admin_scope_header="授权年级／学期／组",
)
ENGLISH = Site(
    key="english",
    title="英语小游戏",
    url="/english/",
    emoji="🔤",
    cookie_name="english_session",
    secret_env="ENGLISH_SECRET",
    games={
        "listen-word": "听音识词PK",
        "scene": "情景选择PK",
        "letters": "字母奇妙屋",
        "grammar": "句子小侦探",
        "read": "读句子",
    },
    files={
        "listen-word": "listen-word.html",
        "scene": "scene.html",
        "letters": "letters.html",
        "grammar": "grammar.html",
        "read": "read.html",
    },
    admin_hint="按学期和游戏组分配授权，填写备注后将授权码发送给用户。",
    admin_scope_header="授权年级／学期／组",
)
# 语文老师工作台: licenses, devices and the admin come from core/app.py like the game sites; everything else is
# core/essay. It is not in SITES (which lists the game sites with banks and game pages); ALL_SITES has all four.
TEACHER = Site(
    key="teacher",
    title="语文老师工作台",
    url="/workspace/chinese/",
    emoji="📝",
    cookie_name="teacher_session",
    secret_env="TEACHER_SECRET",
    kind="workbench",
    games={"essay": "作文批改"},
    files={},
    game_grades={"essay": "g1-t1"},
    admin_hint="生成老师授权码：勾选功能和年限（从老师激活那天起算），在授权详情里续期、设置学生名额和每月批改篇数。",
    admin_scope_header="授权内容",
)
SITES = {"chinese": CHINESE, "math": MATH, "english": ENGLISH}
ALL_SITES = {**SITES, "teacher": TEACHER}
