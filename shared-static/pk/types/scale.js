// 地图比例尺 (六年级下册·第四单元 比例：比例尺、图形的放大与缩小).
// Mode "mapruler": a little map with two places (q.from, q.to: [emoji, name]) and a centimetre ruler 0—10 cm (mm ticks)
//   lying under the road.
//   kind "measure": the places sit on ruler marks q.start and q.start + q.len (start is not always 0); the child reads
//     the 图上距离 and types it, then types the 实际距离 in q.unit (千米 or 米) by the scale 1∶q.n (or, with q.line, a
//     线段比例尺 drawn on the map). Value {cm, real}; right when cm is q.len and real is q.real.
//   kind "draw": the first place sits on 0; ＋/－ (0.5 cm steps, or a tap on the ruler) moves the second place.
//     Value {cm}; right when cm is q.len (实际距离 q.real q.unit × 1/q.n).
// Figures: "scale-line" (a 线段比例尺: q.fig {step, unit}, every centimetre stands for step unit) and "scale-grid"
//   (shapes on squared paper: q.fig.shapes [{label, kind: rect|tri, w, h}] in squares, 原图 first).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#33463a', LAND = '#eef5e6', ROAD = '#b9a27a', LEAD = '#2f6fb0', GOOD = '#3f9a52', BAD = '#d9735f', WOOD = '#f6e3a8';
  const fix = n => Math.round(n * 10) / 10;
  const num = n => String(Math.round(Number(n) * 100) / 100);
  const MAX = 10, STEP = 0.5;
  const RX0 = 20, PX = 30, RY = 140;            // ruler: x of 0, pixels per cm, top edge
  const RX = c => fix(RX0 + c * PX);
  const conv = u => (u === '千米' ? 100000 : 100);

  function lineScale(step, unit, x, y, segs = 3, px = PX) {
    let s = '';
    for (let i = 0; i < segs; i++) s += `<rect x="${x + i * px}" y="${y}" width="${px}" height="6" fill="${i % 2 ? '#fff' : INK}" stroke="${INK}" stroke-width="1"/>`;
    for (let i = 0; i <= segs; i++) s += `<text x="${x + i * px}" y="${y - 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${INK}">${num(step * i)}</text>`;
    s += `<text x="${x + segs * px + 6}" y="${y + 7}" font-size="11" font-weight="700" fill="${INK}">${unit}</text>`;
    return s;
  }

  function mapSvg(q, a, ctx) {
    const measure = q.kind === 'measure';
    const x1 = q.start, x2 = measure ? q.start + q.len : a.cm;
    const ok = ctx.result ? ctx.result.ok : null;
    let s = `<rect x="0" y="0" width="340" height="${RY}" rx="10" fill="${LAND}"/>`;
    s += `<path d="M0 14C60 4 90 24 150 13S260 3 340 16" fill="none" stroke="#a9d4f2" stroke-width="7" opacity=".8"/>`;
    s += `<text x="300" y="${RY - 10}" font-size="16" opacity=".55">🌲</text><text x="14" y="${RY - 12}" font-size="14" opacity=".5">🌲</text>`;
    s += `<g transform="translate(318 46)"><path d="M0 -12L5 4H-5Z" fill="${INK}"/><text y="-15" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">北</text></g>`;
    if (q.line) s += lineScale(q.n / conv(q.unit), q.unit, 18, 46);
    else s += `<text x="12" y="46" font-size="13" font-weight="700" fill="${INK}">比例尺 1∶${q.n}</text>`;
    const y = 114;
    const color = ok === null ? LEAD : ok ? GOOD : BAD;
    if (x2 > x1) s += `<path d="M${RX(x1)} ${y}H${RX(x2)}" stroke="${ROAD}" stroke-width="6" stroke-linecap="round"/>`;
    if (ok === false && !measure) s += `<path d="M${RX(x1)} ${y + 8}H${RX(x1 + q.len)}" stroke="${GOOD}" stroke-width="2.4" stroke-dasharray="6 4"/>`;
    const place = (c, p, col, up = 0) => {
      let t = `<path d="M${RX(c)} ${y}V${RY}" stroke="${col}" stroke-width="1.4" stroke-dasharray="3 3"/>`;
      t += `<circle cx="${RX(c)}" cy="${y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5"/>`;
      t += `<text x="${RX(c)}" y="${y - 12}" text-anchor="middle" font-size="18">${p[0]}</text>`;
      t += `<text x="${RX(c)}" y="${y - 32 - up}" text-anchor="middle" font-size="12" font-weight="700" fill="${INK}" stroke="${LAND}" stroke-width="3" paint-order="stroke">${p[1]}</text>`;
      return t;
    };
    s += place(x1, q.from, INK);
    if (x2 > x1) s += place(x2, q.to, measure ? INK : color, x2 - x1 < 2 ? 14 : 0);
    if (ok === false && !measure) s += `<circle cx="${RX(x1 + q.len)}" cy="${y}" r="9" fill="none" stroke="${GOOD}" stroke-width="2.4" stroke-dasharray="4 3"/>`;
    // the ruler
    s += `<rect x="${RX0 - 12}" y="${RY}" width="${MAX * PX + 24}" height="40" rx="5" fill="${WOOD}" stroke="#b8913a" stroke-width="1.5"/>`;
    for (let i = 0; i <= MAX * 10; i++) {
      const x = fix(RX0 + (i * PX) / 10), big = i % 10 === 0, mid = i % 5 === 0;
      s += `<path d="M${x} ${RY}V${RY + (big ? 13 : mid ? 9 : 5)}" stroke="${INK}" stroke-width="${big ? 1.4 : 0.8}"/>`;
      if (big) s += `<text x="${x}" y="${RY + 27}" text-anchor="middle" font-size="12" font-weight="600" fill="${INK}">${i / 10}</text>`;
    }
    s += `<text x="${RX0 + MAX * PX - 2}" y="${RY + 37}" text-anchor="end" font-size="9" fill="${INK}" opacity=".7">厘米</text>`;
    if (!measure && !ctx.locked) {
      for (let i = 1; i <= MAX * 2; i++) s += `<rect data-cm="${i / 2}" x="${fix(RX(i / 2) - PX / 4)}" y="${y - 14}" width="${PX / 2}" height="${RY + 40 - y + 14}" fill="transparent" style="cursor:pointer"/>`;
    }
    const label = measure ? `地图：${q.from[1]}和${q.to[1]}，下面有一把厘米尺` : `地图：${q.from[1]}在尺子的 0 刻度，${a.cm ? q.to[1] + '画在 ' + num(a.cm) + ' 厘米处' : '还没画' + q.to[1]}`;
    return `<svg viewBox="0 0 340 ${RY + 44}" role="img" aria-label="${label}">${s}</svg>`;
  }

  const realOf = (q, cm) => Math.round((Number(cm) * q.n * 100) / conv(q.unit)) / 100;
  const isRight = (q, v) => (q.kind === 'measure'
    ? PK.sameNumber(v.cm, q.len) && PK.sameNumber(v.real, q.real)
    : Number(v.cm) === q.len);

  PK.modes.mapruler = {
    init: q => (q.kind === 'measure' ? { parts: ['', ''], active: 0 } : { cm: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-scale');
      wrap.append(el('p', 'prompt', q.prompt));
      if (ctx.result) {
        const v = PK.modes.mapruler.value(q, a).value;
        ctx = { ...ctx, result: { ok: !!v && isRight(q, v) } };
      }
      const map = svg(mapSvg(q, a, ctx), 'scale-map');
      if (q.kind === 'draw' && !ctx.locked) {
        map.querySelectorAll('[data-cm]').forEach(r => r.addEventListener('click', () => ctx.change(s => (s.cm = Number(r.dataset.cm)))));
      }
      wrap.append(map);
      if (q.kind === 'measure') {
        wrap.append(PK.numberFields([
          { before: '图上距离', answer: String(q.len), unit: '厘米' },
          { before: '实际距离', answer: String(q.real), unit: q.unit },
        ], a, ctx, { decimal: true }));
      } else {
        const row = el('div', 'scale-row');
        const step = d => ctx.change(s => {
          const next = Math.round((s.cm + d) * 2) / 2;
          if (next >= 0 && next <= MAX) s.cm = next;
        });
        const minus = button('－ 缩短', () => step(-STEP), 'scale-btn');
        const plus = button('＋ 加长', () => step(STEP), 'scale-btn');
        minus.disabled = ctx.locked || a.cm <= 0;
        plus.disabled = ctx.locked || a.cm >= MAX;
        let cls = 'scale-len';
        if (ctx.result) cls += ctx.result.ok ? ' right' : ' wrong';
        row.append(minus, el('span', cls, a.cm ? `画了 ${num(a.cm)} 厘米` : '还没画'), plus);
        wrap.append(row);
        if (ctx.result && !ctx.result.ok) wrap.append(el('p', 'scale-hint', `应该画 ${num(q.len)} 厘米（绿色虚线）。`));
        else if (!ctx.locked) wrap.append(el('p', 'scale-hint', '每按一次走 0.5 厘米，也可以直接点尺子上的刻度。'));
      }
      return wrap;
    },
    value(q, a) {
      if (q.kind === 'measure') {
        if (!a.parts[0]) return { incomplete: '先量一量，填出图上距离。' };
        if (!a.parts[1]) return { incomplete: '再按比例尺算出实际距离。' };
        return { value: { cm: a.parts[0], real: a.parts[1] } };
      }
      if (!a.cm) return { incomplete: '按 ＋ 把线段画出来。' };
      return { value: { cm: a.cm } };
    },
    check: (q, v) => !!v && isRight(q, v),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const C = conv(q.unit), raw = Math.round(q.len * q.n * 100) / 100;
      if (q.kind === 'draw') {
        const cm = Number(v.cm), realCm = q.real * C;
        const tail = `${num(q.real)} ${q.unit}＝${num(realCm)} 厘米，${num(realCm)}÷${q.n}＝${num(q.len)}（厘米）。`;
        if (Math.abs(cm * 10 - q.len) < 1e-9 || Math.abs(cm - q.len * 10) < 1e-9) return `单位没换对：1 ${q.unit}＝${C} 厘米。${tail}`;
        return `图上距离＝实际距离×比例尺，你画了 ${num(cm)} 厘米。${tail}`;
      }
      const tips = [];
      const cm = Number(v.cm), real = Number(v.real);
      if (!PK.sameNumber(v.cm, q.len)) {
        if (q.start && PK.sameNumber(v.cm, q.start + q.len)) tips.push(`${q.from[1]}不在 0 刻度，在刻度 ${q.start}：图上距离＝${num(q.start + q.len)}－${q.start}＝${num(q.len)}（厘米）。`);
        else tips.push(`${q.from[1]}在刻度 ${q.start}，${q.to[1]}在刻度 ${num(q.start + q.len)}，图上距离是 ${num(q.len)} 厘米。`);
      }
      if (!PK.sameNumber(v.real, q.real)) {
        const fromTyped = /^\d+(\.\d+)?$/.test(String(v.cm)) ? realOf(q, cm) : null;
        if (!PK.sameNumber(v.cm, q.len) && fromTyped !== null && Math.abs(real - fromTyped) < 1e-9) tips.push('实际距离按你量的数算得对，可惜图上距离量错了。');
        else if (q.line) tips.push(`线段比例尺上每 1 厘米表示 ${num(q.n / C)} ${q.unit}：${num(q.len)}×${num(q.n / C)}＝${num(q.real)}（${q.unit}）。`);
        else if (Math.abs(real - raw) < 1e-9) tips.push(`${num(raw)} 是厘米数，还要换成${q.unit}：${num(raw)}÷${C}＝${num(q.real)}。`);
        else if ([10, 100, 1000].some(k => Math.abs(real * k - q.real) < 1e-9 || Math.abs(real - q.real * k) < 1e-9)) tips.push(`单位换算错了：1 ${q.unit}＝${C} 厘米，${num(raw)} 厘米＝${num(q.real)} ${q.unit}。`);
        else tips.push(`实际距离＝图上距离÷比例尺，也就是 ${num(q.len)}×${q.n}＝${num(raw)}（厘米）＝${num(q.real)} ${q.unit}。`);
      }
      return tips.join('');
    },
  };

  // ---- figure: 线段比例尺 ----
  PK.figures['scale-line'] = q => {
    const step = Number(q.fig.step);
    const s = lineScale(step, q.fig.unit, 20, 34, 4, 44) + `<text x="20" y="62" font-size="11" fill="${INK}" opacity=".75">每一小段长 1 厘米</text>`;
    return svg(`<svg viewBox="0 0 240 72" role="img" aria-label="线段比例尺：每 1 厘米表示 ${num(step)} ${q.fig.unit}">${s}</svg>`, 'scale-fig scale-fig-line');
  };

  // ---- figure: shapes on squared paper ----
  PK.figures['scale-grid'] = q => {
    const G = 12, GAP = 2, MAXW = 26;
    const rows = [[]];
    let used = 0;
    for (const sh of q.fig.shapes) {
      if (used && used + sh.w > MAXW) rows.push([]), (used = 0);
      rows[rows.length - 1].push(sh);
      used += sh.w + GAP;
    }
    let s = '', y = 1;
    for (const row of rows) {
      const h = Math.max(...row.map(r => r.h));
      let x = 1;
      for (const sh of row) {
        const top = (y + h - sh.h) * G, left = x * G, w = sh.w * G, hh = sh.h * G, base = (y + h) * G;
        const fill = sh.label === '原图' ? '#f6c66f' : '#a9d4f2';
        if (sh.kind === 'rect') s += `<rect x="${left}" y="${top}" width="${w}" height="${hh}" fill="${fill}" stroke="${INK}" stroke-width="1.8"/>`;
        else s += `<path d="M${left} ${base}H${left + w}L${left} ${top}Z" fill="${fill}" stroke="${INK}" stroke-width="1.8"/>`;
        s += `<text x="${left + w / 2}" y="${base + 15}" text-anchor="middle" font-size="12" font-weight="700" fill="${INK}">${sh.label}</text>`;
        x += sh.w + GAP;
      }
      y += h + 2;
    }
    const W = (MAXW + 2) * G, H = y * G;
    let grid = '';
    for (let x = 0; x <= W; x += G) grid += `<path d="M${x} 0V${H}" stroke="#dfe6dc" stroke-width="1"/>`;
    for (let yy = 0; yy <= H; yy += G) grid += `<path d="M0 ${yy}H${W}" stroke="#dfe6dc" stroke-width="1"/>`;
    return svg(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="方格纸上的原图和图形 A—D">${grid}${s}</svg>`, 'scale-fig scale-fig-grid');
  };
})();
