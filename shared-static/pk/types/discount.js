// 折扣成数小账本 (六年级下册·第二单元 百分数（二）+ 总复习 利润与浓度). Load after modes.js.
// Mode "pricetag" has two kinds:
// - q.kind "tag" 改价签: a price tag shows q.name and 原价 q.orig; the child sets the discount with －/＋ (half-折 steps,
//   八五折 = 85%, starts at 不打折) and types the 现价. Right only when the discount is q.zhe (a percentage) AND the
//   typed price is q.answer. Value {zhe, typed}.
// - q.kind "cheng" 成数条: 10 solid cells are last year's amount (q.base q.unit); the child taps cells (up to 15) so
//   the bar shows this year (增产二成 → 12 cells, 减产三成 → 7), then types this year's amount. Right only when the
//   cell count is q.count AND the typed number is q.answer. Value {count, typed}.
(() => {
  'use strict';
  const { el, button } = PK;
  const CN = '零一二三四五六七八九';
  const zheName = p => (p >= 100 ? '不打折' : CN[Math.floor(p / 10)] + (p % 10 ? '五' : '') + '折');
  const chengName = p => CN[Math.floor(p / 10)] + '成' + (p % 10 ? '五' : '');
  const money = x => String(Math.round(x * 100) / 100);
  const SLOTS = 15;

  function svgBox(markup, cls) {
    const box = el('div', cls);
    box.innerHTML = markup;
    return box;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  function tagSvg(q, zhe, typed, done) {
    const cut = zhe < 100;
    const label = `${q.name}的价签：原价 ${q.orig} 元，${zheName(zhe)}，现价 ${typed || '还没填'}`;
    let s = `<svg viewBox="0 0 300 176" role="img" aria-label="${esc(label)}">`;
    s += '<path d="M10 85 C 0 60, 30 40, 60 30" class="discount-string"/>';
    s += `<path d="M48 18 H284 a8 8 0 0 1 8 8 V150 a8 8 0 0 1 -8 8 H48 L16 88 Z" class="discount-tagbody${done ? ' done' : ''}"/>`;
    s += '<circle cx="42" cy="85" r="7" class="discount-hole"/>';
    s += `<text x="170" y="46" text-anchor="middle" class="discount-name">${esc(q.name)}</text>`;
    s += `<text x="170" y="74" text-anchor="middle" class="discount-orig">原价 ¥${q.orig}</text>`;
    if (cut) s += '<line x1="118" y1="68" x2="222" y2="68" class="discount-cut"/>';
    s += `<text x="170" y="114" text-anchor="middle" class="discount-zhe${cut ? '' : ' none'}">${zheName(zhe)}</text>`;
    s += `<text x="170" y="146" text-anchor="middle" class="discount-now">现价 ¥${esc(typed || '？')}</text>`;
    return s + '</svg>';
  }

  function stepper(q, a, ctx) {
    const row = el('div', 'discount-step');
    let cls = 'discount-num';
    if (ctx.result) cls += a.zhe === q.zhe ? ' right' : ' wrong';
    const minus = button('－', () => ctx.change(s => (s.zhe = Math.max(10, s.zhe - 5))), 'card discount-btn');
    const plus = button('＋', () => ctx.change(s => (s.zhe = Math.min(100, s.zhe + 5))), 'card discount-btn');
    minus.disabled = ctx.locked || a.zhe <= 10;
    plus.disabled = ctx.locked || a.zhe >= 100;
    minus.setAttribute('aria-label', '折扣减少半折（更便宜）');
    plus.setAttribute('aria-label', '折扣增加半折（更贵）');
    row.append(el('span', 'discount-label', '折扣'), minus, el('span', cls, zheName(a.zhe)), plus);
    return row;
  }

  function bar(q, a, ctx) {
    const box = el('div', 'discount-bar');
    const row = el('div', 'discount-cells');
    for (let i = 0; i < SLOTS; i++) {
      let cls = 'discount-cell' + (i < a.count ? ' on' : '') + (i < 10 ? ' base' : ' extra');
      if (ctx.result && i < Math.max(a.count, q.count) && (i < a.count) !== (i < q.count)) cls += ' miss';
      const b = button('', () => ctx.change(s => (s.count = s.count === i + 1 ? Math.max(1, i) : i + 1)), cls);
      b.setAttribute('aria-label', `第 ${i + 1} 格${i < a.count ? '，已涂' : ''}`);
      b.disabled = ctx.locked;
      row.append(b);
    }
    box.append(row);
    const scale = el('div', 'discount-scale');
    scale.append(el('span', 'discount-lastyear', `去年：10 格＝${q.base} ${q.unit}`));
    box.append(scale);
    let cls = 'discount-count';
    if (ctx.result) cls += a.count === q.count ? ' right' : ' wrong';
    box.append(el('p', cls, `今年：${a.count} 格（每格是去年的 10%）`));
    return box;
  }

  const isTag = q => q.kind === 'tag';
  const deltaOf = q => q.count - 10;

  PK.modes.pricetag = {
    init: q => (isTag(q) ? { zhe: 100, parts: [''], active: 0 } : { count: 10, parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-discount');
      wrap.append(el('p', 'prompt', q.prompt));
      if (isTag(q)) {
        const done = ctx.result && a.zhe === q.zhe && PK.sameNumber(a.parts[0], q.answer);
        wrap.append(svgBox(tagSvg(q, a.zhe, a.parts[0], done), 'discount-fig'));
        wrap.append(stepper(q, a, ctx));
        if (!ctx.result) wrap.append(el('p', 'discount-note', '按 － 打折（每次少半折），按 ＋ 改回去。'));
        wrap.append(PK.numberFields([{ before: '现价', answer: q.answer, unit: '元' }], a, ctx, { decimal: true }));
      } else {
        wrap.append(bar(q, a, ctx));
        if (!ctx.result) wrap.append(el('p', 'discount-note', '点格子：点到第几格，今年就是几格。'));
        wrap.append(PK.numberFields([{ before: '今年', answer: q.answer, unit: q.unit }], a, ctx, { decimal: true }));
      }
      return wrap;
    },
    value(q, a) {
      if (isTag(q) && a.zhe >= 100) return { incomplete: '先按 － 把价签改成打几折。' };
      if (!a.parts[0]) return { incomplete: isTag(q) ? '再填出现价。' : '再填出今年的数量。' };
      return { value: isTag(q) ? { zhe: a.zhe, typed: a.parts[0] } : { count: a.count, typed: a.parts[0] } };
    },
    check: (q, v) => !!v && (isTag(q) ? v.zhe === q.zhe : v.count === q.count) && PK.sameNumber(v.typed, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v !== 'object') return '';
      const t = Number(v.typed);
      if (isTag(q)) {
        const want = zheName(q.zhe), ans = q.answer;
        if (v.zhe !== q.zhe) {
          if (v.zhe === 100 - q.zhe) return `便宜的是 ${100 - q.zhe}%，现价是原价的 ${q.zhe}%，应该打${want}，不是${zheName(v.zhe)}。`;
          return `现价应是原价的 ${q.zhe}%，也就是${want}；你打的是${zheName(v.zhe)}（${v.zhe}%）。`;
        }
        if (PK.sameNumber(v.typed, money(q.orig * q.zhe / 1000))) return `${want}是 ${q.zhe}%，不是 ${q.zhe / 10}%：${q.orig}×${q.zhe}%＝${ans}（元）。`;
        if (PK.sameNumber(v.typed, money(q.orig * (100 - q.zhe) / 100))) return `${money(t)} 元是便宜的钱数，现价＝${q.orig}－${money(t)}＝${ans}（元）。`;
        return `现价＝原价×折扣＝${q.orig}×${q.zhe}%＝${ans}（元）。`;
      }
      const d = deltaOf(q), n = Math.abs(d), up = d > 0, verb = (q.calc && q.calc.verb) || (up ? '增加' : '减少');
      if (v.count !== q.count) {
        if (v.count === 10 - d) return `${verb}是${up ? '变多' : '变少'}，今年要比去年${up ? '多' : '少'} ${n} 格，是 ${q.count} 格。`;
        if (v.count === n) return `${n} 格只是${up ? '多出' : '减少'}的部分，今年是 10${up ? '＋' : '－'}${n}＝${q.count} 格。`;
        return `去年是 10 格，${verb}${chengName(n * 10)}就是${up ? '多' : '少'} ${n} 格，今年是 ${q.count} 格。`;
      }
      const part = money(q.base * n / 10);
      if (PK.sameNumber(v.typed, part)) return `${part} 只是${up ? '多出' : '减少'}的部分，今年＝${q.base}${up ? '＋' : '－'}${part}＝${q.answer}（${q.unit}）。`;
      if (PK.sameNumber(v.typed, q.base + d)) return `${chengName(n * 10)}不是${up ? "多" : "少"} ${n} ${q.unit}，是去年的 ${n * 10}%：${q.base}×${q.count * 10}%＝${q.answer}（${q.unit}）。`;
      return `今年是去年的 ${q.count * 10}%：${q.base}×${q.count * 10}%＝${q.answer}（${q.unit}）。`;
    },
  };
})();
