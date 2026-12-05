// 小棒数一数 (一年级上册·11—20 的认识). Mode "rods": a 十位 | 个位 mat; ＋/－ put bundles of ten (一捆) in 十位
// and single sticks (一根, at most 9) in 个位 until the mat shows q.n. When q.ask is "write" the child also types
// the number. Figures: "teens-rods" (bundles and sticks to count) and "teens-line" (a 0—20 number line with two
// numbers ringed, for 两个数之间有几个数).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const D = '零一二三四五六七八九';
  const MAX_ONES = 9, MAX_TENS = 2;

  const read = n => (n === 20 ? '二十' : n === 10 ? '十' : n > 10 ? '十' + D[n - 10] : D[n]);
  PK.teensRead = read;

  const STICK = '<rect x="1" y="1" width="9" height="58" rx="4" fill="#f2b049" stroke="#b97818" stroke-width="1.5"/>';
  const stick = () => svg(`<svg viewBox="0 0 11 60" role="img" aria-label="一根小棒">${STICK}</svg>`, 'teens-stick');
  function bundle() {
    let s = '';
    for (let i = 0; i < 10; i++) s += `<g transform="translate(${2 + i * 3.4} 0)">${STICK}</g>`;
    s += '<rect x="0" y="25" width="45" height="10" rx="3" fill="#d6453d"/>';
    return svg(`<svg viewBox="0 0 46 60" role="img" aria-label="一捆小棒（10 根）">${s}</svg>`, 'teens-bundle');
  }

  function pile(tens, ones, cls) {
    const box = el('div', cls || 'teens-pile');
    for (let i = 0; i < tens; i++) box.append(bundle());
    for (let i = 0; i < ones; i++) box.append(stick());
    return box;
  }

  PK.figures['teens-rods'] = q => pile(q.rods.tens, q.rods.ones, 'teens-pile teens-fig');

  PK.figures['teens-line'] = q => {
    const [a, b] = q.line, lo = 10, hi = 20, X = n => 18 + ((n - lo) * 324) / (hi - lo);
    let s = '<path d="M6 22H354" stroke="#55606a" stroke-width="2.5"/>';
    for (let n = lo; n <= hi; n++) {
      const ring = n === a || n === b;
      s += `<path d="M${X(n)} 14V30" stroke="#55606a" stroke-width="2.5"/>`;
      if (ring) s += `<circle cx="${X(n)}" cy="50" r="15" fill="#fff4d6" stroke="#d58b00" stroke-width="3"/>`;
      s += `<text x="${X(n)}" y="57" text-anchor="middle" font-size="${ring ? 19 : 17}" font-weight="${ring ? 700 : 500}" fill="${ring ? '#8a5a00' : '#33404a'}">${n}</text>`;
    }
    return svg(`<svg viewBox="0 6 360 64" role="img" aria-label="数轴，圈出了 ${a} 和 ${b}">${s}</svg>`, 'teens-line');
  };

  function column(name, count, unit, max, change, locked, kind) {
    const col = el('div', 'teens-col ' + kind);
    col.append(el('div', 'teens-head', name));
    const area = el('div', 'teens-area');
    for (let i = 0; i < count; i++) area.append(kind === 'tens' ? bundle() : stick());
    col.append(area);
    col.append(el('div', 'teens-count', `${count} ${unit}`));
    if (!locked) {
      const row = el('div', 'teens-btns');
      const minus = button('－', () => change(-1), 'teens-btn');
      const plus = button('＋', () => change(1), 'teens-btn plus');
      minus.setAttribute('aria-label', `${name}拿走${kind === 'tens' ? '一捆' : '一根'}`);
      plus.setAttribute('aria-label', `${name}放${kind === 'tens' ? '一捆' : '一根'}`);
      minus.disabled = count === 0;
      if (count >= max && kind === 'tens') plus.disabled = true;
      row.append(minus, plus);
      col.append(row);
    }
    return col;
  }

  PK.modes.rods = {
    init: () => ({ tens: 0, ones: 0, note: '', parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-teens');
      wrap.append(el('p', 'prompt', q.prompt));
      const mat = el('div', 'teens-mat' + (ctx.result ? (ctx.result.correct ? ' right' : ' wrong') : ''));
      mat.append(
        column('十位', a.tens, '捆', MAX_TENS, d => ctx.change(s => { s.tens = Math.max(0, Math.min(MAX_TENS, s.tens + d)); s.note = ''; }), ctx.locked, 'tens'),
        column('个位', a.ones, '根', MAX_ONES, d => ctx.change(s => {
          if (d > 0 && s.ones >= MAX_ONES) { s.note = '10 根要捆成一捆，放到十位。'; return; }
          s.ones = Math.max(0, s.ones + d); s.note = '';
        }), ctx.locked, 'ones'),
      );
      wrap.append(mat);
      if (a.note && !ctx.locked) wrap.append(el('p', 'teens-note', a.note));
      if (q.ask === 'write') wrap.append(PK.numberFields([{ before: '这个数是', answer: q.n }], a, ctx, { digits: 2 }));
      else if (!ctx.locked) wrap.append(el('p', 'teens-hint', '按 ＋ 放小棒，按 － 拿走。'));
      return wrap;
    },
    value(q, a) {
      if (!a.tens && !a.ones) return { incomplete: '先按 ＋ 摆小棒。' };
      if (q.ask === 'write' && !a.parts[0]) return { incomplete: '再填一填这个数是几。' };
      const v = { tens: a.tens, ones: a.ones };
      if (q.ask === 'write') v.number = a.parts[0];
      return { value: v };
    },
    check(q, v) {
      const ok = v && v.tens === Math.floor(q.n / 10) && v.ones === q.n % 10;
      return ok && (q.ask !== 'write' || PK.sameNumber(v.number, q.n));
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const t = Math.floor(q.n / 10), o = q.n % 10;
      if (v.tens === t && v.ones === o) {
        if (q.ask !== 'write' || PK.sameNumber(v.number, q.n)) return '';
        if (String(v.number) === String(o) + String(t)) return `写数要对照数位：十位写 ${t}，个位写 ${o}，是 ${q.n}，不是 ${v.number}。`;
        return `小棒摆对了！${t} 个十和 ${o} 个一是 ${q.n}。`;
      }
      if (q.n === 20) return '20 是 2 个十：十位放 2 捆，个位一根也没有。';
      if (q.n === 10) return '10 是 1 个十：十位放 1 捆，个位一根也没有。';
      if (v.tens === o && v.ones === t && t !== o) return `十位和个位放反了：${q.n} 是 ${t} 捆和 ${o} 根。`;
      return `${q.n} 是 ${t} 个十和 ${o} 个一：十位放 ${t} 捆，个位放 ${o} 根。`;
    },
  };
})();
