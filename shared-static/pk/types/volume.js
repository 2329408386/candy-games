// 体积和容积 (五年级下册·长方体和正方体). Two hands-on modes:
// - "cubefill" 摆小正方体: an empty box (q.a × q.b × q.c small cubes, 斜二测 like types/views.js) and three ＋/－
//   steppers 每行摆几个 / 摆几行 / 摆几层; the cubes appear as the child steps (cubes that stick out of the box are red).
//   Then type the volume. Right only when the steppers fill the box exactly AND the typed volume is q.a×q.b×q.c.
//   Value {size: [l, w, h], typed}.
// - "waterrise" 排水法: two tanks side by side (before / after an object goes in, or comes out when q.kind is "down");
//   the inside 长 q.l and 宽 q.w and the water levels q.h0 → q.h1 are written on the picture. Fill 水面上升（下降）了几厘米
//   and the object's volume (立方厘米, or 毫升 when q.unit is "毫升"). Value [rise, volume].
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const MAX = 6;
  const fix = n => Math.round(n * 10) / 10;

  // ---------- cubefill ----------
  const vol = q => q.a * q.b * q.c;
  const surface = q => 2 * (q.a * q.b + q.a * q.c + q.b * q.c);
  const sizeRight = (q, s) => Array.isArray(s) && s[0] === q.a && s[1] === q.b && s[2] === q.c;

  // 斜二测 box: front face true size, depth goes up-right at 45° with half length. Cubes fill from the front-left-bottom.
  function boxSvg(q, size, { done = false } = {}) {
    const [l, w, h] = size;
    const L = Math.max(q.a, l), D = Math.max(q.b, w), H = Math.max(q.c, h);
    const s = Math.min(42, Math.floor(270 / (L + D * 0.5)), Math.floor(200 / (H + D * 0.5)));
    const k = s * 0.5, pad = 12;
    const width = L * s + D * k + 2 * pad, height = H * s + D * k + 2 * pad;
    const P = (x, d, z) => `${fix(pad + x * s + d * k)},${fix(height - pad - z * s - d * k)}`;
    const line = (p1, p2, cls) => `<line x1="${p1.split(',')[0]}" y1="${p1.split(',')[1]}" x2="${p2.split(',')[0]}" y2="${p2.split(',')[1]}" class="${cls}"/>`;
    const quad = (pts, fill, stroke) => `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/>`;
    const { a, b, c } = q;
    let out = '';
    // the box: floor tinted, hidden edges dashed behind the cubes
    out += quad([P(0, 0, 0), P(a, 0, 0), P(a, b, 0), P(0, b, 0)], '#eef3ea', 'none');
    for (const [p1, p2] of [[[0, b, 0], [a, b, 0]], [[0, b, 0], [0, 0, 0]], [[0, b, 0], [0, b, c]]]) out += line(P(...p1), P(...p2), 'volume-hidden');
    for (let d = w - 1; d >= 0; d--) for (let z = 0; z < h; z++) for (let x = 0; x < l; x++) {
      const outside = x >= a || d >= b || z >= c;
      const [f, t, r, st] = outside ? ['#ec8a7f', '#f6b9b1', '#cf5f54', '#9c3a31'] : ['#f5c46a', '#fbe4ad', '#dc9d45', '#6b4f24'];
      out += quad([P(x, d, z), P(x + 1, d, z), P(x + 1, d, z + 1), P(x, d, z + 1)], f, st);
      out += quad([P(x, d, z + 1), P(x + 1, d, z + 1), P(x + 1, d + 1, z + 1), P(x, d + 1, z + 1)], t, st);
      out += quad([P(x + 1, d, z), P(x + 1, d + 1, z), P(x + 1, d + 1, z + 1), P(x + 1, d, z + 1)], r, st);
    }
    const E = [[[0, 0, 0], [a, 0, 0]], [[a, 0, 0], [a, 0, c]], [[a, 0, c], [0, 0, c]], [[0, 0, c], [0, 0, 0]],
      [[a, 0, 0], [a, b, 0]], [[a, 0, c], [a, b, c]], [[0, 0, c], [0, b, c]], [[a, b, 0], [a, b, c]], [[0, b, c], [a, b, c]]];
    for (const [p1, p2] of E) out += line(P(...p1), P(...p2), 'volume-edge' + (done ? ' done' : ''));
    // unit ticks on the three visible edges (front bottom, right bottom going back, front left), so the box can be measured
    const xy = p => p.split(',').map(Number);
    const tick = (p, dx, dy) => { const [x, y] = xy(p); return `<line x1="${fix(x)}" y1="${fix(y)}" x2="${fix(x + dx)}" y2="${fix(y + dy)}" class="volume-tick"/>`; };
    for (let x = 1; x < a; x++) out += tick(P(x, 0, 0), 0, 6);
    for (let d = 1; d < b; d++) out += tick(P(a, d, 0), 6, 0);
    for (let z = 1; z < c; z++) out += tick(P(0, 0, z), -6, 0);
    const label = `长 ${a} 个、宽 ${b} 个、高 ${c} 个小正方体的盒子，现在摆了每行 ${l} 个、${w} 行、${h} 层`;
    return `<svg viewBox="0 0 ${fix(width)} ${fix(height)}" role="img" aria-label="${label}">${out}</svg>`;
  }

  const STEPS = [['每行摆', '个'], ['摆', '行'], ['摆', '层']];
  function steppers(q, a, ctx) {
    const box = el('div', 'volume-steps');
    STEPS.forEach(([before, after], i) => {
      const row = el('div', 'volume-step');
      let cls = 'volume-num';
      if (ctx.result) cls += a.size[i] === [q.a, q.b, q.c][i] ? ' right' : ' wrong';
      const minus = button('－', () => ctx.change(s => (s.size[i] = Math.max(0, s.size[i] - 1))), 'card volume-btn');
      const plus = button('＋', () => ctx.change(s => (s.size[i] = Math.min(MAX, s.size[i] + 1))), 'card volume-btn');
      minus.disabled = ctx.locked || a.size[i] <= 0;
      plus.disabled = ctx.locked || a.size[i] >= MAX;
      minus.setAttribute('aria-label', `${before}${after}减 1`);
      plus.setAttribute('aria-label', `${before}${after}加 1`);
      row.append(el('span', 'volume-label', before), minus, el('span', cls, String(a.size[i])), plus, el('span', 'volume-label', after));
      box.append(row);
    });
    return box;
  }

  PK.modes.cubefill = {
    init: () => ({ size: [0, 0, 0], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-volume');
      wrap.append(el('p', 'prompt', q.prompt));
      const legend = el('div', 'volume-legend');
      legend.append(el('span', 'volume-sample'), el('span', '', `每个小正方体的体积是 1 ${q.unit}`));
      wrap.append(legend);
      wrap.append(svg(boxSvg(q, a.size, { done: ctx.result && sizeRight(q, a.size) }), 'volume-fig volume-box'));
      wrap.append(steppers(q, a, ctx));
      if (ctx.result) wrap.append(el('p', 'volume-note', `盒子正好摆 ${q.a}×${q.b}×${q.c}＝${vol(q)} 个小正方体`));
      else wrap.append(el('p', 'volume-note', '按 ＋ 摆小正方体，把盒子正好摆满。'));
      wrap.append(PK.numberFields([{ before: '体积是', answer: String(vol(q)), unit: q.unit }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (a.size.some(n => !n)) return { incomplete: '先按 ＋ 摆小正方体，把盒子摆满。' };
      if (!a.parts[0]) return { incomplete: '摆好了，再填出体积。' };
      return { value: { size: [...a.size], typed: a.parts[0] } };
    },
    check: (q, v) => !!v && sizeRight(q, v.size) && PK.sameNumber(v.typed, vol(q)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.size)) return '';
      const names = ['每行的个数（长）', '行数（宽）', '层数（高）'], want = [q.a, q.b, q.c];
      for (let i = 0; i < 3; i++) {
        if (v.size[i] > want[i]) return `摆到盒子外面了：${names[i]}最多是 ${want[i]}。`;
      }
      for (let i = 0; i < 3; i++) {
        if (v.size[i] < want[i]) return `还没摆满：${names[i]}应该是 ${want[i]}。`;
      }
      const V = vol(q), t = v.typed;
      if (PK.sameNumber(t, surface(q))) return `${t} 是 6 个面的面积和（表面积）。体积是摆了几个小正方体：${q.a}×${q.b}×${q.c}＝${V}。`;
      if (PK.sameNumber(t, q.a + q.b + q.c)) return `不是相加：长方体的体积＝长×宽×高＝${q.a}×${q.b}×${q.c}＝${V}。`;
      if (PK.sameNumber(t, q.a * q.b) && q.c > 1) return `${t} 只是一层的个数，有 ${q.c} 层：${q.a * q.b}×${q.c}＝${V}。`;
      return `每行 ${q.a} 个，${q.b} 行，${q.c} 层：${q.a}×${q.b}×${q.c}＝${V}，体积是 ${V} ${q.unit}。`;
    },
  };

  // ---------- waterrise ----------
  const rise = q => Math.round(Math.abs(q.h1 - q.h0) * 100) / 100;
  const objVol = q => Math.round(q.l * q.w * rise(q) * 100) / 100;
  function tankSvg(q, level, withObj, title) {
    const W = 150, Hh = 170, s = Math.min(86 / q.l, 105 / q.H), k = 0.35;
    const fw = q.l * s, fh = q.H * s, dk = Math.min(30, q.w * s * k);
    const x0 = 34, y0 = Hh - 22;
    const P = (x, y, d) => `${fix(x0 + x + d)},${fix(y0 - y - d)}`;
    let out = '';
    const wl = level * s;
    // water: front face + top surface
    out += `<polygon points="${[P(0, 0, 0), P(fw, 0, 0), P(fw, wl, 0), P(0, wl, 0)].join(' ')}" fill="#a9d4f2"/>`;
    out += `<polygon points="${[P(0, wl, 0), P(fw, wl, 0), P(fw, wl, dk), P(0, wl, dk)].join(' ')}" fill="#cfe7f8" stroke="#5d9fd0" stroke-width="1"/>`;
    out += `<polygon points="${[P(fw, 0, 0), P(fw, 0, dk), P(fw, wl, dk), P(fw, wl, 0)].join(' ')}" fill="#8cc2e8"/>`;
    if (withObj) out += `<text x="${fix(x0 + fw / 2)}" y="${fix(y0 - 6)}" text-anchor="middle" font-size="26">${q.emoji}</text>`;
    // glass edges
    const E = [[P(0, 0, 0), P(fw, 0, 0)], [P(fw, 0, 0), P(fw, fh, 0)], [P(fw, fh, 0), P(0, fh, 0)], [P(0, fh, 0), P(0, 0, 0)],
      [P(fw, 0, 0), P(fw, 0, dk)], [P(fw, fh, 0), P(fw, fh, dk)], [P(0, fh, 0), P(0, fh, dk)], [P(fw, 0, dk), P(fw, fh, dk)], [P(0, fh, dk), P(fw, fh, dk)]];
    for (const [a, b] of E) out += `<line x1="${a.split(',')[0]}" y1="${a.split(',')[1]}" x2="${b.split(',')[0]}" y2="${b.split(',')[1]}" stroke="#3c4f47" stroke-width="2"/>`;
    // level mark on the left
    const yl = fix(y0 - wl);
    out += `<line x1="${x0 - 8}" y1="${yl}" x2="${x0}" y2="${yl}" stroke="#2f5d8a" stroke-width="2"/>`;
    out += `<text x="${x0 - 10}" y="${fix(y0 - wl + 5)}" text-anchor="end" font-size="13" font-weight="700" fill="#2f5d8a">${level}</text>`;
    out += `<text x="${fix(x0 + fw / 2)}" y="${Hh - 4}" text-anchor="middle" font-size="13" font-weight="700" fill="#53635b">${title}</text>`;
    const vy = Math.max(0, Math.floor(y0 - fh - dk - 8));
    return `<svg viewBox="0 ${vy} ${W + 10} ${Hh - vy}" role="img" aria-label="${title}水深 ${level} 厘米">${out}</svg>`;
  }
  PK.figures['volume-tank'] = q => {
    const box = el('div', 'volume-fig volume-tanks');
    const pair = el('div', 'volume-pair');
    const down = q.kind === 'down';
    pair.append(svg(tankSvg(q, q.h0, down, down ? '取出前' : '放入前'), 'volume-tank'),
      svg(tankSvg(q, q.h1, !down, down ? '取出后' : '放入后'), 'volume-tank'));
    box.append(pair, el('p', 'volume-caption', `从里面量：长 ${q.l} 厘米，宽 ${q.w} 厘米（左边数字是水深，单位：厘米）`));
    return box;
  };
  const tankFields = q => [
    { before: q.kind === 'down' ? '水面下降了' : '水面上升了', answer: String(rise(q)), unit: '厘米' },
    { before: `${q.obj}的体积是`, answer: String(objVol(q)), unit: q.unit },
  ];
  PK.modes.waterrise = {
    init: () => ({ parts: ['', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-volume');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(PK.figures['volume-tank'](q, ctx));
      wrap.append(PK.numberFields(tankFields(q), a, ctx, { decimal: true }));
      return wrap;
    },
    value: (q, a) => (a.parts.some(v => !v) ? { incomplete: '两个空都填上，再提交。' } : { value: [...a.parts] }),
    check: (q, v) => Array.isArray(v) && v.length === 2 && PK.sameNumber(v[0], rise(q)) && PK.sameNumber(v[1], objVol(q)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const [r, V] = v, R = rise(q), base = q.l * q.w, word = q.kind === 'down' ? '下降' : '上升';
      const lo = Math.min(q.h0, q.h1), hi = Math.max(q.h0, q.h1);
      if (!PK.sameNumber(r, R) && (PK.sameNumber(r, hi) || PK.sameNumber(r, lo))) return `${word}的高度是两次水深的差：${hi}－${lo}＝${R}（厘米），不是水深。`;
      if (PK.sameNumber(V, base * hi) || PK.sameNumber(V, base * lo)) return `那是水（或水和${q.obj}）的体积。${q.obj}的体积＝长×宽×${word}的高度＝${q.l}×${q.w}×${R}。`;
      if (!PK.sameNumber(r, R)) return `${word}了 ${hi}－${lo}＝${R}（厘米）。`;
      if (PK.sameNumber(V, (q.l + q.w) * R) || PK.sameNumber(V, q.l * R)) return `底面积是长×宽：${q.obj}的体积＝${q.l}×${q.w}×${R}＝${objVol(q)}。`;
      return `${q.obj}的体积＝长×宽×${word}的高度＝${q.l}×${q.w}×${R}＝${objVol(q)}（${q.unit}）${q.unit === '毫升' ? '，1 立方厘米＝1 毫升' : ''}。`;
    },
  };
})();
