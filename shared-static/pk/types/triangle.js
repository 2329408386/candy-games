// 三角形探秘 (四年级下册·第五单元 三角形). Triangles are drawn to scale as SVG.
// Mode "trisides": q.kind "pick3" — q.sticks are stick lengths (厘米); tap exactly 3 that can make a triangle (any valid
// set is right; q.answer is one example). q.kind "third" — q.given = two sides, q.sticks = a row of whole numbers; tap
// every possible third side (q.answer = their indexes). Value: the sorted indexes tapped.
// Mode "trisort": q.tris [{pts (60 × 60 box), sides?, c}], q.by "angle" (bins a/r/o) or "side" (bins e/i/s); tap a
// triangle, then a bin; tap a placed one to take it back. q.answer = the bin key per triangle.
// Figure "triangle-height": q.fig.tri (3 points, base = tri[0]–tri[1]), q.fig.segs [{l, a, b}] dashed segments A–D,
// q.fig.ext: draw the base's extension (obtuse triangle, height outside).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#33463a';
  const CIRC = '①②③④⑤⑥⑦⑧';
  const P = pts => pts.map(p => p.map(v => (+v).toFixed(2)).join(' ')).join(' ');
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const can = (a, b, c) => { const s = [a, b, c].sort((x, y) => x - y); return s[0] + s[1] > s[2]; };
  const fmt3 = t => t.map(Number).sort((x, y) => x - y);

  // ---- trisides ----
  function stickRow(len, max, cls, label) {
    const row = el('span', 'triangle-stick ' + cls);
    const bar = el('span', 'triangle-bar');
    bar.style.width = (len / max * 100).toFixed(1) + '%';
    row.append(bar, el('b', 'triangle-len', label));
    return row;
  }

  // a small triangle drawn from three side lengths
  function triFromSides(L) {
    const [a, b, c] = L; // base a, then sides b and c
    const x = (a * a + c * c - b * b) / (2 * a), y = -Math.sqrt(Math.max(c * c - x * x, 0));
    const pts = [[0, 0], [a, 0], [x, y]];
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const k = 70 / Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const sc = pts.map(([px, py]) => [5 + (px - Math.min(...xs)) * k, 5 + (py - Math.min(...ys)) * k]);
    return svg(`<svg viewBox="0 0 80 ${(5 + (Math.max(...ys) - Math.min(...ys)) * k + 5).toFixed(1)}" role="img" aria-label="围成的三角形"><polygon points="${P(sc)}" fill="#bfe3c6" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/></svg>`, 'triangle-made');
  }

  PK.modes.trisides = {
    init: () => ({ sel: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-triangle');
      wrap.append(el('p', 'prompt', q.prompt));
      const box = el('div', 'triangle-frame triangle-sticks');
      if (q.kind === 'pick3') {
        const max = Math.max(...q.sticks);
        const okSel = a.sel.length === 3 && can(...a.sel.map(i => q.sticks[i]));
        q.sticks.forEach((len, i) => {
          const on = a.sel.includes(i);
          let cls = on ? 'on' : '';
          if (ctx.result && on) cls = okSel ? 'right' : 'wrong';
          const b = button('', () => ctx.change(st => {
            st.sel = st.sel.includes(i) ? st.sel.filter(j => j !== i) : [...st.sel, i].sort((x, y) => x - y);
          }), 'triangle-pick ' + cls);
          b.append(stickRow(len, max, '', `${len} 厘米`));
          b.disabled = ctx.locked;
          b.setAttribute('aria-pressed', String(on));
          b.setAttribute('aria-label', `${len} 厘米的小棒${on ? '，已选' : ''}`);
          box.append(b);
        });
        wrap.append(box);
        if (ctx.result && okSel) {
          const s = a.sel.map(i => q.sticks[i]).sort((x, y) => y - x);
          const made = el('div', 'triangle-madebox');
          made.append(triFromSides(s), el('span', 'triangle-madetext', `${s[2]}＋${s[1]}＞${s[0]}，能围成！`));
          wrap.append(made);
        }
        if (!ctx.locked) {
          const n = a.sel.length;
          wrap.append(el('p', 'triangle-hint', n ? `选了 ${n} 根：${a.sel.map(i => q.sticks[i] + ' 厘米').join('、')}${n === 3 ? '。' : n > 3 ? '。只能选 3 根，点一下可以取消。' : '，还要选 ' + (3 - n) + ' 根。'}` : '点小棒选中，再点一下取消。选 3 根。'));
        }
      } else {
        const [g1, g2] = q.given, max = Math.max(...q.sticks, g2);
        const given = el('div', 'triangle-given');
        given.append(stickRow(g1, max, 'fixed', `${g1} 厘米`), stickRow(g2, max, 'fixed', `${g2} 厘米`));
        box.append(given);
        box.append(el('p', 'triangle-ask', '第三条边可能是：'));
        const nums = el('div', 'triangle-nums');
        q.sticks.forEach((len, i) => {
          const on = a.sel.includes(i), want = q.answer.includes(i);
          let cls = on ? 'on' : '';
          if (ctx.result) cls = on ? (want ? 'right' : 'wrong') : want ? 'missed' : '';
          const b = button(`${len}`, () => ctx.change(st => {
            st.sel = st.sel.includes(i) ? st.sel.filter(j => j !== i) : [...st.sel, i].sort((x, y) => x - y);
          }), 'triangle-num ' + cls);
          b.disabled = ctx.locked;
          b.setAttribute('aria-pressed', String(on));
          b.setAttribute('aria-label', `${len} 厘米${on ? '，已选' : ''}`);
          nums.append(b);
        });
        box.append(nums, el('p', 'triangle-unit', '单位：厘米'));
        wrap.append(box);
        if (!ctx.locked) wrap.append(el('p', 'triangle-hint', a.sel.length ? `选了：${a.sel.map(i => q.sticks[i]).join('、')} 厘米。再点一下可以取消。` : '点出所有可能的长度，选好再提交。'));
      }
      return wrap;
    },
    value(q, a) {
      if (q.kind === 'pick3' && a.sel.length !== 3) return { incomplete: a.sel.length > 3 ? '只能选 3 根小棒，先取消多选的。' : '要选 3 根小棒，再提交。' };
      if (!a.sel.length) return { incomplete: '先点出可能的长度，再提交。' };
      return { value: [...a.sel] };
    },
    check(q, v) {
      if (q.kind === 'pick3') return v.length === 3 && new Set(v).size === 3 && v.every(i => i >= 0 && i < q.sticks.length) && can(...v.map(i => q.sticks[i]));
      return same(v, q.answer);
    },
    solution: q => q.answerText,
    describe: q => (q.kind === 'pick3' ? `${q.prompt}（小棒：${q.sticks.join('、')} 厘米）` : q.prompt),
    diagnose(q, v) {
      if (q.kind === 'pick3') {
        if (v.length !== 3) return '要正好选 3 根小棒。';
        const [s1, s2, s3] = fmt3(v.map(i => q.sticks[i]));
        if (s1 + s2 === s3) return `${s1}＋${s2}＝${s3}，两条短边合起来正好等于第三边，会贴在长边上，围不成三角形。`;
        if (s1 + s2 < s3) return `${s1}＋${s2}＜${s3}，两条短边合起来比第三边短，够不着，围不成三角形。`;
        return '';
      }
      const [a, b] = q.given, lo = Math.abs(b - a), hi = a + b;
      const out = [];
      const extra = v.filter(i => !q.answer.includes(i)).map(i => q.sticks[i]);
      const tooBig = extra.filter(x => x >= hi), tooSmall = extra.filter(x => x <= lo);
      if (tooBig.length) out.push(`${tooBig.join('、')} 厘米不行：第三边要比 ${a}＋${b}＝${hi}（厘米）短`);
      if (tooSmall.length) out.push(`${tooSmall.join('、')} 厘米不行：第三边要比 ${b}－${a}＝${lo}（厘米）长，否则两条短边合起来不比长边长`);
      const missed = q.answer.filter(i => !v.includes(i)).map(i => q.sticks[i]);
      if (missed.length) out.push(`还漏了 ${missed.join('、')} 厘米，它们也在 ${lo} 和 ${hi} 之间`);
      return out.length ? out.join('；') + '。' : '';
    },
  };

  // ---- trisort ----
  const BINS = {
    angle: [['a', '锐角'], ['r', '直角'], ['o', '钝角']],
    side: [['e', '等边'], ['i', '等腰'], ['s', '不等边']],
  };
  const FULL = { a: '锐角三角形', r: '直角三角形', o: '钝角三角形', e: '等边三角形', i: '等腰三角形', s: '不等边三角形' };
  const WHY = {
    a: '三个角都是锐角，是锐角三角形', r: '有一个角是直角，是直角三角形', o: '有一个角是钝角，是钝角三角形',
    e: '三条边都相等，是等边三角形', i: '只有两条边相等，是等腰三角形', s: '三条边都不相等，是不等边三角形',
  };

  function angleAt(pts, i) {
    const [p, a, b] = [pts[i], pts[(i + 1) % 3], pts[(i + 2) % 3]];
    const v1 = [a[0] - p[0], a[1] - p[1]], v2 = [b[0] - p[0], b[1] - p[1]];
    return Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / Math.hypot(...v1) / Math.hypot(...v2)) * 180 / Math.PI;
  }

  function triPic(t, i, by) {
    let s = `<polygon points="${P(t.pts)}" fill="${t.c}" fill-opacity="0.7" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>`;
    if (by === 'angle') {
      for (let k = 0; k < 3; k++) {
        if (Math.abs(angleAt(t.pts, k) - 90) < 0.5) {
          const p = t.pts[k], a = t.pts[(k + 1) % 3], b = t.pts[(k + 2) % 3];
          const u = [(a[0] - p[0]) / Math.hypot(a[0] - p[0], a[1] - p[1]), (a[1] - p[1]) / Math.hypot(a[0] - p[0], a[1] - p[1])];
          const w = [(b[0] - p[0]) / Math.hypot(b[0] - p[0], b[1] - p[1]), (b[1] - p[1]) / Math.hypot(b[0] - p[0], b[1] - p[1])];
          const d = 5;
          s += `<polyline points="${P([[p[0] + u[0] * d, p[1] + u[1] * d], [p[0] + (u[0] + w[0]) * d, p[1] + (u[1] + w[1]) * d], [p[0] + w[0] * d, p[1] + w[1] * d]])}" fill="none" stroke="${INK}" stroke-width="1"/>`;
        }
      }
    } else {
      // side lengths: sides[0] = pts0-pts1, sides[1] = pts1-pts2, sides[2] = pts2-pts0, written just outside each side
      const cx = (t.pts[0][0] + t.pts[1][0] + t.pts[2][0]) / 3, cy = (t.pts[0][1] + t.pts[1][1] + t.pts[2][1]) / 3;
      for (let k = 0; k < 3; k++) {
        const a = t.pts[k], b = t.pts[(k + 1) % 3];
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(mx - cx, my - cy) || 1;
        const lx = mx + (mx - cx) / d * 6.5, ly = my + (my - cy) / d * 6.5;
        s += `<text class="triangle-side" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" dy="0.36em" text-anchor="middle">${t.sides[k]}</text>`;
      }
    }
    s += `<text class="triangle-tag" x="-3" y="4">${CIRC[i]}</text>`;
    return svg(`<svg viewBox="-6 -6 72 72" role="img" aria-label="三角形 ${CIRC[i]}${by === 'side' ? '，三条边是 ' + t.sides.join('、') + ' 厘米' : ''}">${s}</svg>`, 'triangle-pic');
  }

  PK.modes.trisort = {
    init: q => ({ place: q.tris.map(() => null), sel: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-triangle');
      wrap.append(el('p', 'prompt', q.prompt));
      const card = (t, i, where) => {
        let cls = 'triangle-card' + (a.sel === i && !ctx.locked ? ' on' : '');
        if (ctx.result && where) cls += where === q.answer[i] ? ' right' : ' wrong';
        const b = button('', () => ctx.change(st => {
          if (where) { st.place[i] = null; st.sel = null; } else st.sel = st.sel === i ? null : i;
        }), cls);
        b.append(triPic(t, i, q.by));
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `三角形 ${CIRC[i]}` + (where ? `，在${FULL[where]}里，点一下拿回` : a.sel === i ? '，已选中' : ''));
        return b;
      };
      const left = q.tris.map((t, i) => [t, i]).filter(([, i]) => !a.place[i]);
      if (left.length) {
        const pool = el('div', 'triangle-pool');
        left.forEach(([t, i]) => pool.append(card(t, i, null)));
        wrap.append(pool);
      }
      const bins = el('div', 'triangle-bins');
      for (const [k, name] of BINS[q.by]) {
        const bin = el('div', 'triangle-bin' + (a.sel !== null && !ctx.locked ? ' ready' : ''));
        const head = button(name, () => ctx.change(st => {
          if (st.sel !== null) { st.place[st.sel] = k; st.sel = null; }
        }), 'triangle-binhead');
        head.disabled = ctx.locked;
        head.setAttribute('aria-label', `放进${FULL[k]}`);
        bin.append(head);
        const inside = el('div', 'triangle-binbody');
        q.tris.forEach((t, i) => { if (a.place[i] === k) inside.append(card(t, i, k)); });
        if (!inside.childNodes.length) inside.append(el('span', 'triangle-empty', '还没有放'));
        bin.append(inside);
        bins.append(bin);
      }
      wrap.append(bins);
      if (!ctx.locked) wrap.append(el('p', 'triangle-hint', a.sel === null ? '先点一个三角形，再点下面的一类。点框里的三角形可以拿回。' : `再点一类，把 ${CIRC[a.sel]} 放进去。`));
      return wrap;
    },
    value: (q, a) => (a.place.some(p => !p) ? { incomplete: '把每个三角形都放进一类里，再提交。' } : { value: [...a.place] }),
    check: (q, v) => same(v, q.answer),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.tris.length} 个三角形）`,
    diagnose(q, v) {
      const wrong = q.answer.map((k, i) => i).filter(i => v[i] !== q.answer[i]);
      if (!wrong.length) return '';
      const say = wrong.slice(0, 2).map(i => {
        let s = `${CIRC[i]} ${WHY[q.answer[i]]}`;
        if (q.answer[i] === 'e' && v[i] === 'i') s += '（这里要放进“等边”）';
        return s;
      });
      if (wrong.length > 2) say.push(`还有 ${wrong.length - 2} 个放错了`);
      return say.join('；') + '。';
    },
  };

  // ---- figure: which dashed segment is the height on the bold base ----
  PK.figures['triangle-height'] = q => {
    const f = q.fig, [A, B, C] = f.tri;
    let s = `<polygon points="${P([A, B, C])}" fill="#dcebf7" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
    if (f.ext) {
      // extend the base line past both ends, dashed, so the outside foot sits on it
      const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      const ts = f.segs.flatMap(g => [g.a, g.b]).map(p => (p[0] - A[0]) * ux + (p[1] - A[1]) * uy);
      const t0 = Math.min(0, ...ts) - 6, t1 = Math.max(L, ...ts) + 6;
      s += `<line x1="${(A[0] + ux * t0).toFixed(1)}" y1="${(A[1] + uy * t0).toFixed(1)}" x2="${(A[0] + ux * t1).toFixed(1)}" y2="${(A[1] + uy * t1).toFixed(1)}" stroke="#7d8b84" stroke-width="0.8" stroke-dasharray="2 2"/>`;
    }
    s += `<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="#d0473f" stroke-width="3" stroke-linecap="round"/>`;
    // "底" under the middle of the base, below the row of letters at the feet
    s += `<text class="triangle-base" x="${((A[0] + B[0]) / 2).toFixed(1)}" y="${((A[1] + B[1]) / 2 + 15).toFixed(1)}" dy="0.36em" text-anchor="middle">底</text>`;
    const cols = ['#2f5f9e', '#8a4a12', '#6a3d9a', '#1f7a6d'];
    const gx = (A[0] + B[0] + C[0]) / 3, gy = (A[1] + B[1] + C[1]) / 3;
    let labels = '';
    f.segs.forEach((g, i) => {
      s += `<line x1="${g.a[0]}" y1="${g.a[1]}" x2="${g.b[0]}" y2="${g.b[1]}" stroke="${cols[i]}" stroke-width="1.4" stroke-dasharray="3 2"/>`;
      // the letter sits just past the segment's foot, pushed away from the middle of the triangle
      const dx = g.b[0] - gx, dy = g.b[1] - gy, d = Math.hypot(dx, dy) || 1;
      const tx = g.b[0] + dx / d * 6, ty = g.b[1] + dy / d * 6;
      labels += `<g class="triangle-seglabel"><circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="4" fill="#fff" stroke="${cols[i]}" stroke-width="1"/><text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" dy="0.36em" text-anchor="middle" fill="${cols[i]}">${g.l}</text></g>`;
    });
    s += labels;
    const xs = [A, B, C].concat(...f.segs.map(g => [g.a, g.b])).map(p => p[0]);
    const ys = [A, B, C].concat(...f.segs.map(g => [g.a, g.b])).map(p => p[1]);
    const x0 = Math.min(...xs) - 12, y0 = Math.min(...ys) - 12, W = Math.max(...xs) - x0 + 12, H = Math.max(Math.max(...ys), (A[1] + B[1]) / 2 + 15) - y0 + 8;
    const pic = svg(`<svg viewBox="${x0.toFixed(1)} ${y0.toFixed(1)} ${W.toFixed(1)} ${H.toFixed(1)}" role="img" aria-label="一个三角形，底加粗，画了 A、B、C、D 四条虚线">${s}</svg>`, 'triangle-hpic');
    const box = el('div', 'triangle-frame');
    box.append(pic);
    return box;
  };
})();
