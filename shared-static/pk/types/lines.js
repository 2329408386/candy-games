// 平行垂直小工匠 (四年级上册·平行四边形和梯形). Everything is on 方格纸: bank coordinates are lattice points, y down.
// Mode "grid": tap a lattice point Q so the line PQ is parallel (or perpendicular) to AB; any such point is right.
// Mode "quads": tap every 平行四边形 (or 梯形) among numbered shapes. Figures for the choice questions:
// "lines-height" (which dashed segment is the height) and "lines-distance" (shortest segment from A to a line).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#3c4f47', ACCENT = '#c9792f', GOOD = '#3f8f4f', BAD = '#c4553f', SOFT = '#eef4e6', GRIDLINE = '#dfe7d6';
  const CIRCLED = '①②③④⑤⑥';
  const fix = n => Math.round(n * 10) / 10;
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
  const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
  const dotp = (u, v) => u[0] * v[0] + u[1] * v[1];

  // Is the line through P and `pt` what the question asks for?
  function gridOk(q, pt) {
    const v = sub(pt, q.p), ab = sub(q.b, q.a);
    if (!v[0] && !v[1]) return false;
    return q.kind === 'parallel' ? cross(v, ab) === 0 : dotp(v, ab) === 0;
  }
  // The part of the line through p (direction d) inside the box [0, w] × [0, h].
  function clip(p, d, w, h) {
    let lo = -Infinity, hi = Infinity;
    [[p[0], d[0], w], [p[1], d[1], h]].forEach(([o, s, max]) => {
      if (!s) return;
      const a = (0 - o) / s, b = (max - o) / s;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    });
    return [[p[0] + lo * d[0], p[1] + lo * d[1]], [p[0] + hi * d[0], p[1] + hi * d[1]]];
  }
  const gridLines = (x0, y0, x1, y1, px) => {
    let out = '';
    for (let x = x0; x <= x1; x++) out += `<path d="M${fix(px([x, y0])[0])} ${fix(px([x, y0])[1])}V${fix(px([x, y1])[1])}" stroke="${GRIDLINE}" stroke-width="1"/>`;
    for (let y = y0; y <= y1; y++) out += `<path d="M${fix(px([x0, y])[0])} ${fix(px([x0, y])[1])}H${fix(px([x1, y])[0])}" stroke="${GRIDLINE}" stroke-width="1"/>`;
    return out;
  };
  const seg = (a, b, color, width = 3, dash = '') =>
    `<path d="M${fix(a[0])} ${fix(a[1])}L${fix(b[0])} ${fix(b[1])}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const label = (p, text, color = INK, size = 17) =>
    `<text x="${fix(p[0])}" y="${fix(p[1] + size * 0.35)}" text-anchor="middle" font-size="${size}" font-weight="700" fill="${color}">${text}</text>`;
  const badge = (p, text) => `<circle cx="${fix(p[0])}" cy="${fix(p[1])}" r="11" fill="white" stroke="${INK}" stroke-width="1.2"/>` + label([p[0], p[1] + 0.5], text, INK, 15);

  // ---- mode "grid" ----
  const S = 36, M = 26;
  const px = p => [M + p[0] * S, M + p[1] * S];
  // A letter beside a point, pushed away from the line through it.
  function letterAt(p, away, text, color) {
    const len = Math.hypot(away[0], away[1]) || 1, c = px(p);
    return label([c[0] + (away[0] / len) * 16, c[1] + (away[1] / len) * 16], text, color);
  }
  const gcd = (x, y) => (y ? gcd(y, x % y) : Math.abs(x));
  function stepsText(v) {
    const g = gcd(v[0], v[1]) || 1, out = [];
    v = [v[0] / g, v[1] / g];
    if (v[0]) out.push(`向${v[0] > 0 ? '右' : '左'} ${Math.abs(v[0])} 格`);
    if (v[1]) out.push(`向${v[1] > 0 ? '下' : '上'} ${Math.abs(v[1])} 格`);
    return out.join('、');
  }

  PK.modes.grid = {
    init: () => ({ pick: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-grid');
      wrap.append(el('p', 'prompt', q.prompt));
      const w = q.cols - 1, h = q.rows - 1, ab = sub(q.b, q.a), normal = [-ab[1], ab[0]];
      const line = (p, d, color, width, dash) => { const [s, e] = clip(p, d, w, h); return seg(px(s), px(e), color, width, dash); };
      let out = gridLines(0, 0, w, h, px);
      out += line(q.a, ab, INK, 2.5) + seg(px(q.a), px(q.b), INK, 4.5);
      if (ctx.result) {
        const step = q.kind === 'parallel' ? ab : normal;
        out += line(q.p, step, GOOD, 3, '9 6');
        if (q.kind === 'perp') {
          // right-angle mark where the answer line meets AB
          const t = cross(sub(q.a, q.p), ab) / cross(normal, ab);
          const foot = [q.p[0] + t * normal[0], q.p[1] + t * normal[1]];
          const u = ab.map(v => (v / Math.hypot(...ab)) * 0.36), n = normal.map(v => (v / Math.hypot(...normal)) * 0.36);
          const sgn = t > 0 ? -1 : 1, c1 = [foot[0] + u[0], foot[1] + u[1]], c3 = [foot[0] + sgn * n[0], foot[1] + sgn * n[1]];
          const c2 = [c1[0] + sgn * n[0], c1[1] + sgn * n[1]];
          out += `<path d="M${fix(px(c1)[0])} ${fix(px(c1)[1])}L${fix(px(c2)[0])} ${fix(px(c2)[1])}L${fix(px(c3)[0])} ${fix(px(c3)[1])}" fill="none" stroke="${GOOD}" stroke-width="2"/>`;
        }
      }
      if (a.pick) {
        const ok = ctx.result ? gridOk(q, a.pick) : null;
        const color = ok === null ? ACCENT : ok ? GOOD : BAD;
        if (a.pick[0] !== q.p[0] || a.pick[1] !== q.p[1]) out += line(q.p, sub(a.pick, q.p), color, 3.5);
        const c = px(a.pick);
        out += `<circle cx="${c[0]}" cy="${c[1]}" r="7" fill="${color}"/>` + letterAt(a.pick, [1, -1], 'Q', color);
      }
      for (const [p, name] of [[q.a, 'A'], [q.b, 'B']]) {
        const c = px(p);
        out += `<circle cx="${c[0]}" cy="${c[1]}" r="5.5" fill="${INK}"/>` + letterAt(p, normal, name, INK);
      }
      const cp = px(q.p);
      out += `<circle cx="${cp[0]}" cy="${cp[1]}" r="6.5" fill="#c35b4e"/>` + letterAt(q.p, normal.map(v => -v), 'P', '#c35b4e');
      // generous invisible tap targets on every lattice point
      let taps = '';
      for (let x = 0; x <= w; x++) for (let y = 0; y <= h; y++) {
        const c = px([x, y]);
        taps += `<circle data-x="${x}" data-y="${y}" cx="${c[0]}" cy="${c[1]}" r="${S / 2}" fill="transparent" style="cursor:pointer"/><circle cx="${c[0]}" cy="${c[1]}" r="2.2" fill="#a9b8a0" pointer-events="none"/>`;
      }
      const pic = svg(`<svg viewBox="0 0 ${2 * M + w * S} ${2 * M + h * S}" role="img" aria-label="方格纸上的直线 AB 和点 P">${taps}${out}</svg>`, 'lines-grid');
      if (!ctx.locked) pic.querySelectorAll('[data-x]').forEach(t => t.addEventListener('click', () => ctx.change(s => (s.pick = [Number(t.dataset.x), Number(t.dataset.y)]))));
      wrap.append(pic);
      if (!ctx.result) wrap.append(el('p', 'lines-hint', a.pick ? '想换一个格点，再点一下别的点。' : '点一个格点，它会和 P 连成一条直线。'));
      return wrap;
    },
    value: (q, a) => (a.pick ? { value: [...a.pick] } : { incomplete: '先在方格纸上点一个格点，再提交。' }),
    check: (q, value) => Array.isArray(value) && gridOk(q, value),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      const v = sub(value, q.p), ab = sub(q.b, q.a);
      if (!v[0] && !v[1]) return '你点的就是点 P，要另点一个格点才能连成直线。';
      if (q.kind === 'parallel' && dotp(v, ab) === 0) return '你画的是 AB 的垂线，这题要画平行线。';
      if (q.kind === 'perp' && cross(v, ab) === 0) return '你画的和 AB 平行，这题要画垂线。';
      return `AB 是${stepsText(ab)}这样走的，你画的直线和 AB ${q.kind === 'parallel' ? '不平行，延长会相交' : '相交但不成直角'}。`;
    },
  };

  // ---- mode "quads" ----
  // Each shape fills its card; the 方格 behind it keep the lattice visible, so parallel sides are easy to check.
  function quadSvg(points, fill, stroke) {
    const size = 116, P = 12, cx = Math.max(...points.map(p => p[0])), cy = Math.max(...points.map(p => p[1]));
    const n = Math.max(cx, cy, 3), U = (size - 2 * P) / n;
    const ox = P + ((n - cx) * U) / 2, oy = P + ((n - cy) * U) / 2, to = p => [ox + p[0] * U, oy + p[1] * U];
    const pts = points.map(p => to(p).map(fix).join(',')).join(' ');
    let lines = '';
    for (let k = -1; k <= n + 1; k++) {
      const x = fix(ox + k * U), y = fix(oy + k * U);
      lines += `<path d="M${x} 0V${size}M0 ${y}H${size}" stroke="${GRIDLINE}" stroke-width="1"/>`;
    }
    return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true">${lines}<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
  }
  const NAME = { parallelogram: '平行四边形', trapezoid: '梯形' };
  PK.modes.quads = {
    init: () => ({ picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-quads');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'lines-quads');
      q.shapes.forEach((points, i) => {
        const on = a.picked.includes(i), right = q.answer.includes(i);
        let cls = 'card lines-quad' + (on ? ' selected' : '');
        if (ctx.result) cls = 'card lines-quad' + (right ? ' right' : on ? ' wrong' : '');
        const b = button('', () => ctx.change(s => {
          s.picked = s.picked.includes(i) ? s.picked.filter(v => v !== i) : [...s.picked, i].sort((x, y) => x - y);
        }), cls);
        b.append(svg(quadSvg(points, on ? '#ffe7b0' : SOFT, on ? ACCENT : INK), 'lines-quad-pic'), el('span', 'lines-quad-name', CIRCLED[i]));
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', `图形${CIRCLED[i]}`);
        b.disabled = ctx.locked;
        row.append(b);
      });
      wrap.append(row);
      return wrap;
    },
    value: (q, a) => (a.picked.length ? { value: [...a.picked] } : { incomplete: `点一点图形，选出全部${NAME[q.target]}。` }),
    check: (q, value) => value.length === q.answer.length && q.answer.every(i => value.includes(i)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      const extra = value.filter(i => !q.answer.includes(i)), miss = q.answer.filter(i => !value.includes(i));
      return [extra.length ? `多选了${extra.map(i => CIRCLED[i]).join('、')}` : '', miss.length ? `漏了${miss.map(i => CIRCLED[i]).join('、')}` : ''].filter(Boolean).join('，');
    },
  };

  // ---- figures for the choice questions ----
  function fitter(all, unit = 34, pad = 30) {
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys)), x1 = Math.ceil(Math.max(...xs)), y1 = Math.ceil(Math.max(...ys));
    return { to: p => [pad + (p[0] - x0) * unit, pad + (p[1] - y0) * unit], w: 2 * pad + (x1 - x0) * unit, h: 2 * pad + (y1 - y0) * unit, x0, y0, x1, y1 };
  }
  // A badge beside the middle of a segment, on its right-hand side.
  function segBadge(a, b, text, t = 0.5) {
    const d = sub(b, a), len = Math.hypot(...d) || 1, n = [-d[1] / len, d[0] / len];
    return badge([a[0] + d[0] * t + n[0] * 14, a[1] + d[1] * t + n[1] * 14], text);
  }

  PK.figures['lines-height'] = q => {
    const f = q.fig, F = fitter(f.points), to = F.to;
    const centre = f.points.reduce((c, p) => [c[0] + p[0] / 4, c[1] + p[1] / 4], [0, 0]);
    let out = gridLines(F.x0, F.y0, F.x1, F.y1, to);
    out += `<polygon points="${f.points.map(p => to(p).map(fix).join(',')).join(' ')}" fill="${SOFT}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
    out += seg(to(f.base[0]), to(f.base[1]), '#2f6fa8', 5);
    const mid = [(f.base[0][0] + f.base[1][0]) / 2, (f.base[0][1] + f.base[1][1]) / 2], away = sub(mid, centre), len = Math.hypot(...away) || 1;
    const m = to(mid);
    out += label([m[0] + (away[0] / len) * 18, m[1] + (away[1] / len) * 18], '底', '#2f6fa8');
    f.segs.forEach(([p1, p2]) => (out += seg(to(p1), to(p2), ACCENT, 2.6, '6 5')));
    f.segs.forEach(([p1, p2], i) => (out += segBadge(to(p1), to(p2), CIRCLED[i], 0.5)));
    return svg(`<svg viewBox="0 0 ${F.w} ${F.h}" role="img" aria-label="图形和几条虚线">${out}</svg>`, 'lines-fig');
  };

  PK.figures['lines-distance'] = q => {
    const f = q.fig, d = sub(f.line[1], f.line[0]);
    const F = fitter([f.a, ...f.ends, f.line[0], f.line[1]].map(p => p), 30, 26), to = F.to;
    const [s, e] = clip(sub(f.line[0], [F.x0, F.y0]), d, F.x1 - F.x0, F.y1 - F.y0).map(p => [p[0] + F.x0, p[1] + F.y0]);
    let out = gridLines(F.x0, F.y0, F.x1, F.y1, to) + seg(to(s), to(e), INK, 3);
    f.ends.forEach(p => (out += seg(to(f.a), to(p), ACCENT, 2.6, '6 5') + `<circle cx="${fix(to(p)[0])}" cy="${fix(to(p)[1])}" r="3.5" fill="${INK}"/>`));
    f.ends.forEach((p, i) => (out += segBadge(to(f.a), to(p), CIRCLED[i], 0.8)));
    const A = to(f.a);
    out += `<circle cx="${A[0]}" cy="${A[1]}" r="6" fill="#c35b4e"/>` + label([A[0] - 14, A[1] - 10], 'A', '#c35b4e');
    return svg(`<svg viewBox="0 0 ${F.w} ${F.h}" role="img" aria-label="点 A 和一条直线，中间有几条线段">${out}</svg>`, 'lines-fig');
  };
})();
