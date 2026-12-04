// 面积小测量师 (五年级上册·多边形的面积). Mode "pickbase": a parallelogram, triangle or trapezoid with its sides and
// dashed heights labelled; tap the base and its matching height (for a trapezoid 上底、下底 and 高), then type the
// area. Either valid set counts (q.valid, worked out from q.pts by tools/banks.py). Figures for the fill questions:
// "area-combo" (组合图形), "area-grid" (方格纸估算) and "area-logs" (圆木堆).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#3c4f47', HEIGHT = '#c9792f', PICK = '#2f6fb0', RIGHT = '#3f9a52', WRONG = '#c6533f';
  const fix = n => Math.round(n * 10) / 10;
  const NAME = { para: '平行四边形', tri: '三角形', trap: '梯形' };
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const isValid = (q, picked) => q.valid.some(v => same(v, picked));

  // Fit points (y up, in the bank's units) into a viewBox; returns a mapper.
  function fitter(points, w, h, pad) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const k = Math.min((w - 2 * pad) / (maxX - minX || 1), (h - 2 * pad) / (maxY - minY || 1));
    const ox = (w - (maxX - minX) * k) / 2, oy = (h - (maxY - minY) * k) / 2;
    return ([x, y]) => [fix(ox + (x - minX) * k), fix(h - oy - (y - minY) * k)];
  }
  // A label beside segment p1-p2, pushed away from point c.
  function sideLabel(p1, p2, c, text, color = INK, dist = 15, avoid = []) {
    let mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
    const ux = p2[0] - p1[0], uy = p2[1] - p1[1], ul = Math.hypot(ux, uy) || 1;
    // Slide along the side, away from a height's foot letter sitting near the middle.
    for (const f of avoid) {
      const along = ((f[0] - mx) * ux + (f[1] - my) * uy) / ul;
      if (Math.abs(along) < 38 && Math.abs((f[0] - mx) * uy - (f[1] - my) * ux) / ul < 4) {
        const shift = Math.min(ul / 2 - 18, 44 - Math.abs(along)) * (along > 0 ? -1 : 1);
        mx += (ux / ul) * shift; my += (uy / ul) * shift;
      }
    }
    let nx = -uy / ul, ny = ux / ul;
    if ((mx - c[0]) * nx + (my - c[1]) * ny < 0) { nx = -nx; ny = -ny; }
    const anchor = nx > 0.8 ? 'start' : nx < -0.8 ? 'end' : 'middle', d = anchor === 'middle' ? dist : 6;
    return `<text x="${fix(mx + nx * d)}" y="${fix(my + ny * dist + 5)}" text-anchor="${anchor}" font-size="14" font-weight="700" fill="${color}">${text}</text>`;
  }
  function rightMark(foot, top, along, size = 9) {
    const ux = top[0] - foot[0], uy = top[1] - foot[1], ul = Math.hypot(ux, uy) || 1;
    let vx = along[0] - foot[0], vy = along[1] - foot[1];
    const vl = Math.hypot(vx, vy) || 1;
    vx /= vl; vy /= vl;
    const a = [foot[0] + (ux / ul) * size, foot[1] + (uy / ul) * size], b = [a[0] + vx * size, a[1] + vy * size], c = [foot[0] + vx * size, foot[1] + vy * size];
    return `<path d="M${fix(a[0])} ${fix(a[1])}L${fix(b[0])} ${fix(b[1])}L${fix(c[0])} ${fix(c[1])}" fill="none" stroke="${HEIGHT}" stroke-width="1.6"/>`;
  }

  function shapeSvg(q, a, ctx) {
    const corners = q.shape === 'tri' ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
    const map = fitter(Object.values(q.pts), 320, 230, 44);
    const P = Object.fromEntries(Object.entries(q.pts).map(([k, v]) => [k, map(v)]));
    const feet = Object.keys(P).filter(k => !corners.includes(k)).map(k => [P[k][0] + 9, P[k][1]]);
    const centre = corners.reduce((c, k) => [c[0] + P[k][0] / corners.length, c[1] + P[k][1] / corners.length], [0, 0]);
    const show = ctx.result && !isValid(q, a.picked) ? q.valid[0] : null;
    let out = `<polygon points="${corners.map(k => P[k].join(',')).join(' ')}" fill="#eef4e6" stroke="none"/>`;
    // Dotted extension when a height's foot lies beyond the side it belongs to.
    for (const s of q.segs.filter(s => s.kind === 'height')) {
      const footKey = corners.includes(s.a) ? s.b : s.a, top = corners.includes(s.a) ? s.a : s.b;
      const base = q.segs.find(t => t.kind === 'side' && ![t.a, t.b].includes(top) && isPerp(q, s, t));
      if (base) out += `<path d="M${P[base.a].join(' ')}L${P[footKey].join(' ')}" stroke="#9aa59f" stroke-width="1.4" stroke-dasharray="3 4"/>`;
    }
    const sides = corners.map((k, i) => [k, corners[(i + 1) % corners.length]]);
    // Height labels go where they are farthest from every line and from the labels placed so far.
    const dots = [], placed = [];
    for (const [p1, p2] of [...sides, ...q.segs.map(t => [t.a, t.b])]) {
      for (let i = 0; i <= 20; i++) dots.push([P[p1][0] + ((P[p2][0] - P[p1][0]) * i) / 20, P[p1][1] + ((P[p2][1] - P[p1][1]) * i) / 20]);
    }
    for (const t of q.segs.filter(t => t.kind === 'side')) {
      const mx = (P[t.a][0] + P[t.b][0]) / 2, my = (P[t.a][1] + P[t.b][1]) / 2;
      let nx = -(P[t.b][1] - P[t.a][1]), ny = P[t.b][0] - P[t.a][0];
      const l = Math.hypot(nx, ny) || 1;
      if ((mx - centre[0]) * nx + (my - centre[1]) * ny < 0) { nx = -nx; ny = -ny; }
      placed.push([mx + (nx / l) * 15, my + (ny / l) * 15]);
    }
    const heightLabel = (s, text, color) => {
      const A = P[s.a], B = P[s.b], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const nx = -(B[1] - A[1]) / l, ny = (B[0] - A[0]) / l;
      let best = null;
      for (const t of [0.5, 0.35, 0.65, 0.25, 0.75]) for (const side of [1, -1]) {
        const x = A[0] + (B[0] - A[0]) * t + nx * side * 30, y = A[1] + (B[1] - A[1]) * t + ny * side * 30;
        if (x < 30 || x > 290 || y < 14 || y > 222) continue;
        const score = Math.min(...dots.map(d => Math.hypot((d[0] - x) / 1.9, d[1] - y)), ...placed.map(d => Math.hypot((d[0] - x) / 1.9, d[1] - y) * 0.6));
        if (!best || score > best[2] + 0.5) best = [x, y, score];
      }
      placed.push(best);
      return `<text x="${fix(best[0])}" y="${fix(best[1] + 5)}" text-anchor="middle" font-size="14" font-weight="700" fill="${color}">${text}</text>`;
    };
    for (const [p1, p2] of sides) {
      if (!q.segs.some(s => same([s.a, s.b], [p1, p2]))) out += `<path d="M${P[p1].join(' ')}L${P[p2].join(' ')}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    }
    for (const s of q.segs) {
      const on = a.picked.includes(s.id);
      let color = s.kind === 'height' ? HEIGHT : INK;
      if (on) color = PICK;
      if (ctx.result && on) color = isValid(q, a.picked) ? RIGHT : WRONG;
      if (show && show.includes(s.id)) color = RIGHT;
      const dash = s.kind === 'height' ? ' stroke-dasharray="7 5"' : '';
      const width = on || (show && show.includes(s.id)) ? 5 : s.kind === 'height' ? 2.5 : 3;
      let mark = '';
      if (s.kind === 'height') {
        const footKey = corners.includes(s.a) ? s.b : s.a, top = corners.includes(s.a) ? s.a : s.b;
        const base = q.segs.find(t => t.kind === 'side' && isPerp(q, s, t));
        const along = base ? (base.a === footKey ? P[base.b] : P[base.a]) : centre;
        mark = rightMark(P[footKey], P[top], along);
      }
      const label = s.kind === 'height' ? heightLabel(s, `${s.len}${q.unit}`, color) : sideLabel(P[s.a], P[s.b], centre, `${s.len}${q.unit}`, color === INK ? INK : color, 15, feet);
      out += `<g data-s="${s.id}" style="cursor:pointer"><path d="M${P[s.a].join(' ')}L${P[s.b].join(' ')}" stroke="transparent" stroke-width="22"/>` +
        `<path d="M${P[s.a].join(' ')}L${P[s.b].join(' ')}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${dash}/>${mark}${label}</g>`;
    }
    for (const [k, p] of Object.entries(P)) {
      const dx = p[0] - centre[0], dy = p[1] - centre[1], d = Math.hypot(dx, dy) || 1;
      const below = !corners.includes(k);
      const lx = below ? p[0] + 9 : p[0] + (dx / d) * 15, ly = below ? p[1] + 16 : p[1] + (dy / d) * 15 + 5;
      out += `<text x="${fix(lx)}" y="${fix(ly)}" text-anchor="middle" font-size="13" fill="#56645d">${k}</text>`;
    }
    return `<svg viewBox="0 0 320 230" role="img" aria-label="${NAME[q.shape]}，可以点选边和高">${out}</svg>`;
  }
  function isPerp(q, s, t) {
    const v = x => [q.pts[x.b][0] - q.pts[x.a][0], q.pts[x.b][1] - q.pts[x.a][1]];
    const [ux, uy] = v(s), [wx, wy] = v(t);
    return Math.abs(ux * wx + uy * wy) < 1e-6;
  }

  PK.modes.pickbase = {
    init: () => ({ picked: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-pickbase');
      wrap.append(el('p', 'prompt', q.prompt));
      const toggle = id => ctx.change(s => {
        s.picked = s.picked.includes(id) ? s.picked.filter(v => v !== id) : [...s.picked, id];
      });
      const pic = svg(shapeSvg(q, a, ctx), 'area-shape');
      if (!ctx.locked) pic.querySelectorAll('[data-s]').forEach(g => g.addEventListener('click', () => toggle(g.dataset.s)));
      wrap.append(pic);
      wrap.append(el('p', 'area-step', q.shape === 'trap' ? '① 点出上底、下底和高（点图上的线段或下面的按钮）' : '① 点出一组底和对应的高（点图上的线段或下面的按钮）'));
      const row = el('div', 'area-chips');
      for (const s of q.segs) {
        const on = a.picked.includes(s.id);
        let cls = 'card area-chip' + (on ? ' selected' : '');
        if (ctx.result && on) cls += isValid(q, a.picked) ? ' right' : ' wrong';
        const b = button(`${s.id}＝${s.len}${q.unit}`, () => toggle(s.id), cls);
        b.setAttribute('aria-pressed', String(on));
        b.disabled = ctx.locked;
        row.append(b);
      }
      wrap.append(row);
      wrap.append(el('p', 'area-step', '② 算出面积'));
      wrap.append(PK.numberFields([{ before: '面积＝', answer: q.area, unit: '平方' + q.unit }], a, ctx, { decimal: true }));
      return wrap;
    },
    value(q, a) {
      if (!a.picked.length) return { incomplete: q.shape === 'trap' ? '先点出上底、下底和高。' : '先点出要用的底和对应的高。' };
      if (!a.parts[0]) return { incomplete: '再算出面积，填在下面。' };
      return { value: { picked: [...a.picked], area: a.parts[0] } };
    },
    check: (q, value) => isValid(q, value.picked) && PK.sameNumber(value.area, q.area),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.segs.map(s => `${s.id}＝${s.len}${q.unit}`).join('，')}）`,
    diagnose(q, value) {
      if (isValid(q, value.picked)) {
        if (q.shape !== 'para' && PK.sameNumber(value.area, String(Number(q.area) * 2))) return `底和高选对了，${NAME[q.shape]}的面积别忘了除以 2。`;
        return PK.sameNumber(value.area, q.area) ? '' : `底和高选对了，面积算错了（你填的是 ${value.area}）。`;
      }
      const segs = value.picked.map(id => q.segs.find(s => s.id === id));
      const tall = segs.filter(s => s.kind === 'height' || q.valid.some(v => v.includes(s.id) && !['AD', 'BC'].includes(s.id) && q.shape === 'trap'));
      if (!tall.length) return '高要选和底垂直的那条线段（虚线，有直角记号），斜着的边不是高。';
      if (q.shape === 'trap') return '梯形要选上底、下底，再加上它们之间的一条高。';
      return '底和高要对应：选的高必须和选的底互相垂直。';
    },
  };

  // ---- figures ----
  function comboSvg(c) {
    const lines = [], labels = [];
    let poly = [], shade = null, extra = '';
    const L = (p1, p2, t, out) => labels.push([p1, p2, t, out]);
    if (c.kind === 'L') {
      const { W, H, w, h } = c;
      poly = [[0, 0], [W, 0], [W, H - h], [W - w, H - h], [W - w, H], [0, H]];
      L([0, 0], [W, 0], W); L([0, 0], [0, H], H); L([W - w, H - h], [W, H - h], w); L([W - w, H - h], [W - w, H], h);
    } else if (c.kind === 'house') {
      const { w, h, t } = c;
      poly = [[0, 0], [w, 0], [w, h], [w / 2, h + t], [0, h]];
      lines.push([[0, h], [w, h]], [[w / 2, h], [w / 2, h + t]]);
      L([0, 0], [w, 0], w); L([0, 0], [0, h], h); L([w / 2, h], [w / 2, h + t], t, true);
    } else if (c.kind === 'shade') {
      const { W, H, a, b } = c;
      poly = [[0, 0], [W, 0], [W, H], [0, H]];
      shade = [[0, 0], [W, 0], [W, H], [a, H], [0, H - b]];
      L([0, 0], [W, 0], W); L([W, 0], [W, H], H); L([0, H], [a, H], a); L([0, H - b], [0, H], b);
    } else {
      const { a, d, h } = c;
      poly = [[0, 0], [a + d, 0], [a, h], [0, h]];
      lines.push([[a, 0], [a, h]]);
      L([0, 0], [a + d, 0], a + d); L([0, 0], [0, h], h); L([0, h], [a, h], a);
    }
    const map = fitter(poly, 320, 220, 36);
    const P = poly.map(map), centre = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length], [0, 0]);
    const fill = shade ? '#ffffff' : '#e3efd6';
    let out = `<polygon points="${P.map(p => p.join(',')).join(' ')}" fill="${fill}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
    if (shade) out += `<polygon points="${shade.map(map).map(p => p.join(',')).join(' ')}" fill="#bcd9a6" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
    for (const [p1, p2] of lines) out += `<path d="M${map(p1).join(' ')}L${map(p2).join(' ')}" stroke="${HEIGHT}" stroke-width="2" stroke-dasharray="6 4"/>`;
    for (const [p1, p2, t, inside] of labels) {
      const m1 = map(p1), m2 = map(p2);
      out += sideLabel(m1, m2, inside ? [centre[0] + 400, centre[1]] : centre, String(t)).replace('font-size="14"', 'font-size="15"');
    }
    return `<svg viewBox="0 0 320 220" role="img" aria-label="组合图形">${out}${extra}</svg>`;
  }
  PK.figures['area-combo'] = q => svg(comboSvg(q.combo), 'area-fig');

  PK.figures['area-grid'] = q => {
    const S = 24;
    let out = '';
    for (const [x, y] of q.full) out += `<rect x="${x * S}" y="${y * S}" width="${S}" height="${S}" fill="#8cc084"/>`;
    for (const [x, y] of q.part) out += `<rect x="${x * S}" y="${y * S}" width="${S}" height="${S}" fill="#dcefcf"/>`;
    for (let i = 0; i <= 12; i++) out += `<path d="M${i * S} 0V${9 * S}" stroke="#b9c7b2" stroke-width="1"/>`;
    for (let j = 0; j <= 9; j++) out += `<path d="M0 ${j * S}H${12 * S}" stroke="#b9c7b2" stroke-width="1"/>`;
    out += `<path d="M${q.curve.map(([x, y]) => `${fix(x * S)} ${fix(y * S)}`).join('L')}Z" fill="none" stroke="#2d5a3a" stroke-width="2.5" stroke-linejoin="round"/>`;
    return svg(`<svg viewBox="-2 -2 ${12 * S + 4} ${9 * S + 4}" role="img" aria-label="方格纸上的不规则图形">${out}</svg>`, 'area-fig area-grid');
  };

  PK.figures['area-logs'] = q => {
    const { top, bottom } = q.logs, n = bottom - top + 1;
    const r = Math.min(14, 300 / (2 * bottom)), w = 320, h = n * r * 1.75 + 2 * r + 10;
    let out = '';
    for (let k = 0; k < n; k++) {
      const count = bottom - k, y = h - 6 - r - k * r * 1.73;
      const x0 = w / 2 - (count - 1) * r;
      for (let i = 0; i < count; i++) out += `<circle cx="${fix(x0 + i * 2 * r)}" cy="${fix(y)}" r="${fix(r - 0.8)}" fill="#e7c48f" stroke="#8a6234" stroke-width="1.5"/><circle cx="${fix(x0 + i * 2 * r)}" cy="${fix(y)}" r="${fix(r * 0.35)}" fill="none" stroke="#b58a52" stroke-width="1"/>`;
    }
    return svg(`<svg viewBox="0 0 ${w} ${fix(h)}" role="img" aria-label="堆成梯形的圆木，最上层 ${top} 根，最下层 ${bottom} 根">${out}</svg>`, 'area-fig');
  };
})();
