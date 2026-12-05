// 圆的测量 (六年级上册·第四单元 圆). Mode "scribe" (用圆规画圆): an SVG 圆规 stands on a centimetre ruler 0—6 cm;
// the child sets the opening (两脚之间的距离＝半径) with −/＋ (0.5 cm steps) or by tapping the ruler, taps a point on
// the grid paper for the 圆心 when q.points is given (q.centre names the right one), then taps 画圆. Right when the
// opening is q.r (and the centre is q.centre). q.given ("r" | "d" | "C" | "S") with q.value says what the prompt gave.
// Figures: "circle-parts" (a circle with centre O and labelled segments: q.fig.segs [{name, kind, a, b}] where kind is
//   radius | diameter | chord | inner, a/b angles in degrees), "circle-shape" (q.fig {kind: circle|semi|ring|sector,
//   r, R, d, angle, text}), "circle-track" (a running track: q.fig {L, d, lanes}).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#33463a', PAPER = '#fbfaf3', GRID = '#dfe6dc', LEAD = '#2f6fb0', GOOD = '#3f9a52', BAD = '#d9735f', METAL = '#8a96a0';
  const fix = n => Math.round(n * 10) / 10;
  const num = n => String(Math.round(n * 100) / 100);
  const MAX = 6, STEP = 0.5;

  // ---- the compass on the ruler ----
  const RX0 = 24, PX = 48, RY = 168;              // ruler: x of 0, pixels per cm, top edge
  const RX = c => fix(RX0 + c * PX);
  function compass(open, color) {
    let s = `<rect x="${RX0 - 14}" y="${RY}" width="${MAX * PX + 28}" height="46" rx="6" fill="#f6e3a8" stroke="#b8913a" stroke-width="1.5"/>`;
    for (let i = 0; i <= MAX * 2; i++) {
      const c = i / 2, x = RX(c), whole = i % 2 === 0;
      s += `<path d="M${x} ${RY}V${RY + (whole ? 15 : 8)}" stroke="${INK}" stroke-width="${whole ? 1.6 : 1}"/>`;
      if (whole) s += `<text x="${x}" y="${RY + 33}" text-anchor="middle" font-size="15" font-weight="600" fill="${INK}">${c}</text>`;
    }
    s += `<text x="${RX0 - 8}" y="${RY + 43}" font-size="10" fill="${INK}" opacity=".7">厘米</text>`;
    const a = RX(0), b = RX(open), mid = (a + b) / 2, half = (b - a) / 2, leg = 158;
    const hy = fix(RY - Math.sqrt(leg * leg - half * half));
    s += `<path d="M${a} ${RY}L${fix(mid)} ${hy}" stroke="${METAL}" stroke-width="7" stroke-linecap="round"/>`;
    s += `<path d="M${fix(mid)} ${hy}L${b} ${RY - 10}" stroke="${METAL}" stroke-width="7" stroke-linecap="round"/>`;
    s += `<path d="M${b} ${RY - 12}L${b} ${RY}" stroke="${LEAD}" stroke-width="4" stroke-linecap="round"/>`;
    s += `<path d="M${a} ${RY - 4}L${a} ${RY + 2}" stroke="${INK}" stroke-width="2"/>`;
    s += `<circle cx="${fix(mid)}" cy="${hy}" r="7" fill="#5e6b73"/><rect x="${fix(mid) - 3}" y="${hy - 20}" width="6" height="14" rx="2" fill="#5e6b73"/>`;
    s += `<path d="M${a} ${RY + 3}H${b}" stroke="${color}" stroke-width="3"/>`;
    s += `<text x="${fix(mid)}" y="${RY - 6}" text-anchor="middle" font-size="13" font-weight="700" fill="${color}">${num(open)} 厘米</text>`;
    for (let i = 1; i <= MAX * 2; i++) {
      const c = i / 2;
      s += `<rect data-open="${c}" x="${fix(RX(c) - PX / 4)}" y="${RY - 20}" width="${PX / 2}" height="66" fill="transparent" style="cursor:pointer"/>`;
    }
    return `<svg viewBox="0 -26 340 244" role="img" aria-label="圆规，两脚张开 ${num(open)} 厘米">${s}</svg>`;
  }

  // ---- grid paper: 1 cm squares, 24 × 13 cm ----
  const G = 14, W = 24, H = 13;
  const PO = { name: 'O', x: 12, y: 7 };
  function paper(q, a, ctx) {
    let s = `<rect x="0" y="0" width="${W * G}" height="${H * G}" fill="${PAPER}"/>`;
    for (let x = 0; x <= W; x++) s += `<path d="M${x * G} 0V${H * G}" stroke="${GRID}" stroke-width="1"/>`;
    for (let y = 0; y <= H; y++) s += `<path d="M0 ${y * G}H${W * G}" stroke="${GRID}" stroke-width="1"/>`;
    const pts = q.points || [PO];
    const at = n => pts.find(p => p.name === n) || PO;
    if (ctx.result && !ctx.result.ok) {
      const c = at(q.points ? q.centre : 'O');
      s += `<circle cx="${c.x * G}" cy="${c.y * G}" r="${q.r * G}" fill="none" stroke="${GOOD}" stroke-width="2.4" stroke-dasharray="7 5"/>`;
    }
    if (a.drawn) {
      const c = at(q.points ? a.centre : 'O'), color = ctx.result ? (ctx.result.ok ? GOOD : BAD) : LEAD;
      s += `<circle cx="${c.x * G}" cy="${c.y * G}" r="${a.drawn * G}" fill="none" stroke="${color}" stroke-width="2.6"/>`;
      s += `<path d="M${c.x * G} ${c.y * G}h${a.drawn * G}" stroke="${color}" stroke-width="1.6" stroke-dasharray="4 3"/>`;
      s += `<text x="${fix((c.x + a.drawn / 2) * G)}" y="${c.y * G - 5}" text-anchor="middle" font-size="11" font-weight="700" fill="${color}">r＝${num(a.drawn)}</text>`;
    }
    for (const p of pts) {
      const on = q.points && a.centre === p.name;
      s += `<circle cx="${p.x * G}" cy="${p.y * G}" r="${on ? 6 : 4}" fill="${on ? LEAD : INK}"/>`;
      s += `<text x="${p.x * G - 15}" y="${p.y * G + 16}" font-size="14" font-weight="700" fill="${on ? LEAD : INK}">${p.name}</text>`;
      if (q.points && !ctx.locked) s += `<circle data-pt="${p.name}" cx="${p.x * G}" cy="${p.y * G}" r="20" fill="transparent" style="cursor:pointer"/>`;
    }
    return `<svg viewBox="-2 -2 ${W * G + 4} ${H * G + 4}" role="img" aria-label="方格纸，每格边长 1 厘米">${s}</svg>`;
  }

  const isRight = (q, a) => Number(a.drawn) === q.r && (!q.points || a.centre === q.centre);
  PK.modes.scribe = {
    init: () => ({ open: 1, centre: null, drawn: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-scribe');
      wrap.append(el('p', 'prompt', q.prompt));
      if (ctx.result) ctx = { ...ctx, result: { ok: isRight(q, a) } };
      const color = ctx.result ? (ctx.result.ok ? GOOD : BAD) : LEAD;
      const tool = svg(compass(a.open, color), 'circle-tool');
      if (!ctx.locked) {
        tool.querySelectorAll('[data-open]').forEach(r => r.addEventListener('click', () =>
          ctx.change(s => { s.open = Number(r.dataset.open); s.drawn = 0; })));
      }
      wrap.append(tool);
      if (!ctx.locked) {
        const row = el('div', 'circle-row');
        const step = d => ctx.change(s => {
          const next = Math.round((s.open + d) * 2) / 2;
          if (next >= STEP && next <= MAX) { s.open = next; s.drawn = 0; }
        });
        const draw = button('画圆', () => ctx.change(s => (s.drawn = s.open)), 'circle-btn circle-draw');
        draw.disabled = !!q.points && !a.centre;
        row.append(button('－ 合拢', () => step(-STEP), 'circle-btn'), el('span', 'circle-open', `两脚间 ${num(a.open)} 厘米`),
          button('＋ 张开', () => step(STEP), 'circle-btn'), draw);
        wrap.append(row);
      }
      const sheet = svg(paper(q, a, ctx), 'circle-paper');
      if (!ctx.locked) {
        sheet.querySelectorAll('[data-pt]').forEach(p => p.addEventListener('click', () =>
          ctx.change(s => { s.centre = p.dataset.pt; s.drawn = 0; })));
      }
      wrap.append(sheet);
      let hint;
      if (ctx.locked) hint = a.drawn ? `你画的圆半径是 ${num(a.drawn)} 厘米${q.points ? `，圆心在 ${a.centre}` : ''}。` : '';
      else if (q.points && !a.centre) hint = '先在方格纸上点一个点作圆心，再调圆规、画圆。';
      else if (!a.drawn) hint = '调好两脚间的距离，点“画圆”。改了圆规或圆心要重新画。';
      else hint = '画好了，可以提交；不对就再调一调。';
      if (hint) wrap.append(el('p', 'circle-hint', hint));
      return wrap;
    },
    value(q, a) {
      if (q.points && !a.centre) return { incomplete: '先在方格纸上点一个点作圆心。' };
      if (!a.drawn) return { incomplete: '调好圆规后，点“画圆”把圆画出来。' };
      return { value: q.points ? { r: a.drawn, centre: a.centre } : { r: a.drawn } };
    },
    check: (q, v) => Number(v.r) === q.r && (!q.points || v.centre === q.centre),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      const r = Number(v.r), tips = [];
      if (q.points && v.centre !== q.centre) tips.push(`圆心要定在点 ${q.centre}，你定在了点 ${v.centre}。`);
      if (r !== q.r) {
        if (q.given === 'd' && r === 2 * q.r) tips.push(`两脚间的距离是半径。直径 ${num(q.value)} 厘米，半径是 ${num(q.value)}÷2＝${num(q.r)}（厘米）。`);
        else if (q.given === 'C' && r === 2 * q.r) tips.push(`${num(q.value)}÷3.14＝${num(2 * q.r)} 是直径，两脚间要张开半径：${num(2 * q.r)}÷2＝${num(q.r)}（厘米）。`);
        else if (q.given === 'S' && r === q.r * q.r) tips.push(`${num(q.value)}÷3.14＝${num(q.r * q.r)} 是 r²，r＝${num(q.r)} 厘米。`);
        else if (q.given === 'S') tips.push(`S＝πr²，r²＝${num(q.value)}÷3.14＝${num(q.r * q.r)}，所以 r＝${num(q.r)} 厘米。`);
        else if (q.given === 'C') tips.push(`C＝2πr，r＝${num(q.value)}÷3.14÷2＝${num(q.r)}（厘米）。`);
        else tips.push(`两脚间的距离就是半径，要张开 ${num(q.r)} 厘米，你张开了 ${num(r)} 厘米。`);
      }
      return tips.join('');
    },
  };

  // ---- figure: a circle with labelled segments ----
  const CX = 120, CY = 110, R = 82;
  const on = deg => [fix(CX + R * Math.cos((deg * Math.PI) / 180)), fix(CY - R * Math.sin((deg * Math.PI) / 180))];
  const inside = (deg, k) => [fix(CX + R * k * Math.cos((deg * Math.PI) / 180)), fix(CY - R * k * Math.sin((deg * Math.PI) / 180))];
  PK.figures['circle-parts'] = q => {
    let s = `<circle cx="${CX}" cy="${CY}" r="${R}" fill="#f2f7f0" stroke="${INK}" stroke-width="2.4"/>`;
    const labels = [];
    for (const g of q.fig.segs) {
      let p, t;
      if (g.kind === 'radius') (p = [CX, CY]), (t = on(g.a));
      else if (g.kind === 'diameter') (p = on(g.a)), (t = on(g.a + 180));
      else if (g.kind === 'chord') (p = on(g.a)), (t = on(g.b));
      else (p = [CX, CY]), (t = inside(g.a, 0.62));
      s += `<path d="M${p[0]} ${p[1]}L${t[0]} ${t[1]}" stroke="${LEAD}" stroke-width="2.6"/>`;
      for (const [pt, name] of [[p, g.name[0]], [t, g.name[1]]]) {
        if (pt[0] === CX && pt[1] === CY) continue;
        s += `<circle cx="${pt[0]}" cy="${pt[1]}" r="3.6" fill="${INK}"/>`;
        const dx = pt[0] - CX, dy = pt[1] - CY, k = Math.hypot(dx, dy) || 1;
        labels.push(`<text x="${fix(pt[0] + (dx / k) * 14)}" y="${fix(pt[1] + (dy / k) * 14 + 5)}" text-anchor="middle" font-size="15" font-weight="700" fill="${INK}" stroke="#fff" stroke-width="4" paint-order="stroke">${name}</text>`);
      }
    }
    s += `<circle cx="${CX}" cy="${CY}" r="3.8" fill="#c0392b"/><text x="${CX - 14}" y="${CY + 20}" font-size="15" font-weight="700" fill="#c0392b" stroke="#f2f7f0" stroke-width="4" paint-order="stroke">O</text>`;
    return svg(`<svg viewBox="0 0 240 220" role="img" aria-label="以 O 为圆心的圆和几条线段">${s}${labels.join('')}</svg>`, 'circle-fig circle-fig-parts');
  };

  // ---- figure: circle / semicircle / ring / sector with its measure ----
  PK.figures['circle-shape'] = q => {
    const f = q.fig, c = 100, cy = 92, r = 70;
    let s = '';
    if (f.kind === 'circle') {
      s += `<circle cx="${c}" cy="${cy}" r="${r}" fill="#f2f7f0" stroke="${INK}" stroke-width="2.4"/>`;
      if (f.d) s += `<path d="M${c - r} ${cy}H${c + r}" stroke="${LEAD}" stroke-width="2.2"/><text x="${c}" y="${cy - 8}" text-anchor="middle" font-size="15" font-weight="700" fill="${LEAD}">d＝${f.d}</text>`;
      else if (f.r) s += `<path d="M${c} ${cy}H${c + r}" stroke="${LEAD}" stroke-width="2.2"/><text x="${c + r / 2}" y="${cy - 8}" text-anchor="middle" font-size="15" font-weight="700" fill="${LEAD}">r＝${f.r}</text>`;
      s += `<circle cx="${c}" cy="${cy}" r="3.4" fill="${INK}"/>`;
    } else if (f.kind === 'semi') {
      s += `<path d="M${c - r} ${cy + 30}A${r} ${r} 0 0 1 ${c + r} ${cy + 30}Z" fill="#f2f7f0" stroke="${INK}" stroke-width="2.4"/>`;
      const t = f.d ? `d＝${f.d}` : `r＝${f.r}`;
      s += `<text x="${c}" y="${cy + 50}" text-anchor="middle" font-size="15" font-weight="700" fill="${LEAD}">${t}</text>`;
    } else if (f.kind === 'ring') {
      const r2 = 38;
      s += `<circle cx="${c}" cy="${cy}" r="${r}" fill="#dbeed6" stroke="${INK}" stroke-width="2.4"/><circle cx="${c}" cy="${cy}" r="${r2}" fill="#fff" stroke="${INK}" stroke-width="2.2"/>`;
      s += `<path d="M${c} ${cy}L${fix(c + r * 0.707)} ${fix(cy - r * 0.707)}" stroke="${LEAD}" stroke-width="2"/><text x="${c + 58}" y="${cy - 54}" font-size="14" font-weight="700" fill="${LEAD}">R＝${f.R}</text>`;
      s += `<path d="M${c} ${cy}L${c - r2} ${cy}" stroke="#b35a1f" stroke-width="2"/><text x="${c - 20}" y="${cy + 18}" text-anchor="middle" font-size="14" font-weight="700" fill="#b35a1f">r＝${f.r}</text>`;
    } else if (f.kind === 'sector') {
      const ang = f.angle, end = [fix(c + r * Math.cos((ang * Math.PI) / 180)), fix(cy - r * Math.sin((ang * Math.PI) / 180))];
      s += `<circle cx="${c}" cy="${cy}" r="${r}" fill="none" stroke="${INK}" stroke-width="1.4" stroke-dasharray="5 4" opacity=".55"/>`;
      s += `<path d="M${c} ${cy}L${c + r} ${cy}A${r} ${r} 0 ${ang > 180 ? 1 : 0} 0 ${end[0]} ${end[1]}Z" fill="#dbeed6" stroke="${INK}" stroke-width="2.4"/>`;
      s += `<text x="${c + 18}" y="${cy - 6}" font-size="14" font-weight="700" fill="#b35a1f">${ang}°</text>`;
      if (f.r) s += `<text x="${c + r / 2}" y="${cy + 18}" text-anchor="middle" font-size="14" font-weight="700" fill="${LEAD}">r＝${f.r}</text>`;
    }
    if (f.text) s += `<text x="${c}" y="182" text-anchor="middle" font-size="13" fill="${INK}" opacity=".8">${f.text}</text>`;
    return svg(`<svg viewBox="0 0 200 190" role="img" aria-label="图形">${s}</svg>`, 'circle-fig');
  };

  // ---- figure: running track ----
  PK.figures['circle-track'] = q => {
    const f = q.fig, x0 = 62, x1 = 222, top = 30, h = 100, r = h / 2;
    let s = `<path d="M${x0} ${top}H${x1}A${r} ${r} 0 0 1 ${x1} ${top + h}H${x0}A${r} ${r} 0 0 1 ${x0} ${top}Z" fill="#e9a07a" stroke="${INK}" stroke-width="2"/>`;
    const k = 14;
    s += `<path d="M${x0} ${top + k}H${x1}A${r - k} ${r - k} 0 0 1 ${x1} ${top + h - k}H${x0}A${r - k} ${r - k} 0 0 1 ${x0} ${top + k}Z" fill="#cfe8c4" stroke="#fff" stroke-width="2"/>`;
    s += `<path d="M${x0} ${top + h + 14}H${x1}" stroke="${LEAD}" stroke-width="1.6"/><text x="${(x0 + x1) / 2}" y="${top + h + 30}" text-anchor="middle" font-size="14" font-weight="700" fill="${LEAD}">直道 ${f.L} 米</text>`;
    s += `<path d="M${x1 + r + 14} ${top}V${top + h}" stroke="#b35a1f" stroke-width="1.6"/><text x="${x1 + r + 20}" y="${top + h / 2 + 5}" font-size="14" font-weight="700" fill="#b35a1f">${f.d} 米</text>`;
    s += `<path d="M${x0} ${top}V${top + h}M${x1} ${top}V${top + h}" stroke="${INK}" stroke-width="1" stroke-dasharray="4 3" opacity=".6"/>`;
    return svg(`<svg viewBox="0 0 340 170" role="img" aria-label="跑道：两条直道和两个半圆">${s}</svg>`, 'circle-fig circle-fig-track');
  };
})();
