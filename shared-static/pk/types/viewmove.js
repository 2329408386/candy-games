// 观察与运动 (四年级下册·观察物体（二） + 图形的运动（二）). Grid coordinates are whole numbers, y going down.
// Mode "symdots" 补全轴对称图形: a dot grid (q.grid {cols, rows} points), a dashed 对称轴 q.axis {dir: "v" | "h", at},
// and half a figure q.half (vertices from one end on the axis round to the other end on the axis). Tap grid points on
// the other side to place the matching vertices (tap a placed point again to take it back); the placed points are
// joined in tap order from the first axis end. q.answer = the sorted "x,y" keys of the mirrored vertices.
// Mode "slidecount" 平移数格子: squared paper with figure ① q.fig.from and its translate ② q.fig.to; for each move
// (q.moves: [{dir: 上|下|左|右, n}], one or two) pick a direction and type the number of squares. Two moves may be
// given in either order.
// Mode "vmpick": a cube building q.shape (height grid h[d][x], d = 0 the front row) and four view pictures q.pics
// (A–D, never shuffled); tap the asked view. Views follow the same rules as 五上 views.js and tools/banks.py.
// Figures: "viewmove-cubes" (q.shapes: one or two buildings, labelled when two; q.pics optional below, or one picture
// marked "？"), "viewmove-views" (the views in q.given), "viewmove-area" (q.fig: a polygon q.fig.pts on q.fig.cols ×
// q.fig.rows squared paper).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#33463a';
  const fix = n => Math.round(n * 10) / 10;
  const key = p => `${p[0]},${p[1]}`;
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // ---------- symdots ----------
  const mirror = (p, ax) => (ax.dir === 'v' ? [2 * ax.at - p[0], p[1]] : [p[0], 2 * ax.at - p[1]]);
  const side = (p, ax) => Math.sign(ax.dir === 'v' ? p[0] - ax.at : p[1] - ax.at);
  const givenSide = q => side(q.half.find(p => side(p, q.axis) !== 0), q.axis);
  const dist = (p, ax) => Math.abs(ax.dir === 'v' ? p[0] - ax.at : p[1] - ax.at);
  const along = (p, ax) => (ax.dir === 'v' ? p[1] : p[0]);

  function dotBoard(q, a, ctx) {
    const U = 10, ax = q.axis, { cols, rows } = q.grid;
    const X = x => x * U, Y = y => y * U;
    const pts = a.pts;
    let s = '';
    // the given half, lightly filled up to the axis
    const half = q.half.map(p => `${X(p[0])},${Y(p[1])}`).join(' ');
    s += `<polygon points="${half}" fill="#9cc4ea" fill-opacity="0.55" stroke="none"/>`;
    s += `<polyline points="${half}" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`;
    // what the child placed, joined in tap order from the first axis end
    const ok = ctx.result && same([...pts.map(key)].sort(), q.answer);
    if (pts.length) {
      const first = q.half[0], last = q.half[q.half.length - 1];
      const chain = [first, ...pts, ...(pts.length === q.answer.length ? [last] : [])];
      if (ok) s += `<polygon points="${[...q.half, ...[...pts].reverse()].map(p => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="#9cc4ea" fill-opacity="0.55" stroke="none"/>`;
      s += `<polyline points="${chain.map(p => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" stroke="${ok ? INK : '#e0913a'}" stroke-width="1.4" stroke-linejoin="round"/>`;
    }
    if (ctx.result && !ok) {
      // the right other half, dashed green
      const right = q.half.map(p => mirror(p, ax));
      s += `<polyline points="${right.map(p => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" stroke="#2f9a4f" stroke-width="1.2" stroke-dasharray="2.5 2" stroke-linejoin="round"/>`;
    }
    // axis, drawn past the grid
    if (ax.dir === 'v') s += `<line class="viewmove-axis" x1="${X(ax.at)}" y1="${-6}" x2="${X(ax.at)}" y2="${Y(rows - 1) + 6}"/>`;
    else s += `<line class="viewmove-axis" x1="${-6}" y1="${Y(ax.at)}" x2="${X(cols - 1) + 6}" y2="${Y(ax.at)}"/>`;
    // dots and taps
    const placed = new Set(pts.map(key)), want = new Set(q.answer);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const k = key([x, y]);
      let cls = 'viewmove-dot';
      if (placed.has(k)) cls += ctx.result ? (want.has(k) ? ' right' : ' wrong') : ' on';
      else if (ctx.result && want.has(k)) cls += ' missed';
      s += `<circle class="${cls}" cx="${X(x)}" cy="${Y(y)}" r="${placed.has(k) || (ctx.result && want.has(k)) ? 2.6 : 1.3}"/>`;
      if (!ctx.locked) s += `<circle class="viewmove-hit" data-k="${k}" cx="${X(x)}" cy="${Y(y)}" r="4.8" role="button" aria-label="第 ${y + 1} 行第 ${x + 1} 个点${placed.has(k) ? '，已点' : ''}"/>`;
    }
    const W = X(cols - 1), H = Y(rows - 1);
    const pic = svg(`<svg viewBox="-8 -8 ${W + 16} ${H + 16}" role="img" aria-label="点子图：一条对称轴和图形的一半">${s}</svg>`, 'viewmove-board');
    pic.querySelectorAll('.viewmove-hit').forEach(node => node.addEventListener('click', () => {
      const [x, y] = node.getAttribute('data-k').split(',').map(Number);
      ctx.change(st => {
        const i = st.pts.findIndex(p => p[0] === x && p[1] === y);
        if (i >= 0) st.pts.splice(i, 1); else st.pts.push([x, y]);
      });
    }));
    return pic;
  }

  PK.modes.symdots = {
    init: () => ({ pts: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-viewmove');
      wrap.append(el('p', 'prompt', q.prompt));
      const frame = el('div', 'viewmove-frame');
      frame.append(dotBoard(q, a, ctx));
      wrap.append(frame);
      if (!ctx.locked) {
        const clear = button('全部擦掉', () => ctx.change(st => (st.pts = [])), 'viewmove-small');
        clear.disabled = !a.pts.length;
        wrap.append(clear);
        wrap.append(el('p', 'viewmove-hint', a.pts.length
          ? `点了 ${a.pts.length} 个点。点好的点会按顺序连起来；再点一下可以擦掉。`
          : `在对称轴的另一边点出对应的顶点，一个一个点。`));
      }
      return wrap;
    },
    value: (q, a) => (a.pts.length ? { value: a.pts.map(key).sort() } : { incomplete: '先在对称轴另一边点出对应的点，再提交。' }),
    check: (q, v) => same(v, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      const ax = q.axis, gs = givenSide(q), want = new Set(q.answer);
      const got = v.map(k => k.split(',').map(Number));
      const out = [];
      if (got.some(p => side(p, ax) === gs)) out.push('有的点点到了对称轴的同一边，要点在另一边');
      if (got.some(p => side(p, ax) === 0)) out.push('对称轴上的点本来就在，不用再点');
      const extra = got.filter(p => side(p, ax) === -gs && !want.has(key(p)));
      const missing = q.answer.filter(k => !v.includes(k)).map(k => k.split(',').map(Number));
      const near = extra.find(p => missing.some(m => along(m, ax) === along(p, ax)));
      if (near) {
        const m = missing.find(m2 => along(m2, ax) === along(near, ax));
        out.push(`对应点到对称轴的距离要相等：原来的点离对称轴 ${dist(m, ax)} 格，对应点也要离 ${dist(m, ax)} 格`);
      } else if (extra.length) out.push(`多点了 ${extra.length} 个点`);
      if (missing.length && !near) out.push(`还少了 ${missing.length} 个点`);
      return out.length ? out.slice(0, 2).join('；') + '。' : '';
    },
  };

  // ---------- slidecount ----------
  const DIRS = ['上', '下', '左', '右'];
  const OPP = { 上: '下', 下: '上', 左: '右', 右: '左' };
  const horiz = d => d === '左' || d === '右';
  const span = (pts, h) => {
    const vs = pts.map(p => (h ? p[0] : p[1]));
    return Math.max(...vs) - Math.min(...vs);
  };

  function gridSvg(f, { result = false, moves = [] } = {}) {
    const U = 10;
    let s = '';
    for (let x = 0; x <= f.cols; x++) s += `<line x1="${x * U}" y1="0" x2="${x * U}" y2="${f.rows * U}"/>`;
    for (let y = 0; y <= f.rows; y++) s += `<line x1="0" y1="${y * U}" x2="${f.cols * U}" y2="${y * U}"/>`;
    s = `<g class="viewmove-gridlines">${s}</g>`;
    const poly = (pts, fill, dash, label) => {
      const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length * U, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length * U;
      return `<polygon points="${pts.map(p => `${p[0] * U},${p[1] * U}`).join(' ')}" fill="${fill}" fill-opacity="0.85" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"${dash ? ' stroke-dasharray="3 2"' : ''}/>` +
        (label ? `<text class="viewmove-gridlabel" x="${fix(cx)}" y="${fix(cy)}" dy="0.36em" text-anchor="middle">${label}</text>` : '');
    };
    if (f.from) s += poly(f.from, '#79a7d8', false, '①');
    if (f.to) s += poly(f.to, '#f6c77a', true, '②');
    if (f.pts) s += poly(f.pts, '#9cd3a6', false, '');
    if (result && f.from && f.to) {
      // one pair of matching corners, with the path the corner took
      const a = f.from[0], b = f.to[0];
      let path = `M${a[0] * U},${a[1] * U}`;
      for (const m of moves) {
        const [dx, dy] = { 上: [0, -1], 下: [0, 1], 左: [-1, 0], 右: [1, 0] }[m.dir];
        path += ` l${dx * m.n * U},${dy * m.n * U}`;
      }
      s += `<path d="${path}" fill="none" stroke="#d0473f" stroke-width="1.4" stroke-dasharray="3 1.5"/>`;
      s += `<circle cx="${a[0] * U}" cy="${a[1] * U}" r="2.4" fill="#d0473f"/><circle cx="${b[0] * U}" cy="${b[1] * U}" r="2.4" fill="#d0473f"/>`;
    }
    const W = f.cols * U, H = f.rows * U;
    const pic = svg(`<svg viewBox="-2 -2 ${W + 4} ${H + 4}" role="img" aria-label="方格纸上的图形">${s}</svg>`, 'viewmove-gridpic');
    pic.style.maxWidth = Math.min(22, f.cols * 1.9).toFixed(1) + 'rem';
    return pic;
  }

  function sameMoves(v, want) {
    if (v.length !== want.length) return false;
    const k = m => `${m.dir}${m.n}`;
    return same(v.map(k).sort(), want.map(k).sort());
  }

  PK.modes.slidecount = {
    init: q => ({ dirs: q.moves.map(() => null), parts: q.moves.map(() => ''), active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-viewmove');
      wrap.append(el('p', 'prompt', q.prompt));
      const frame = el('div', 'viewmove-frame');
      frame.append(gridSvg(q.fig, { result: !!ctx.result, moves: q.moves }));
      wrap.append(frame);
      const two = q.moves.length === 2;
      const v = PK.modes.slidecount.value(q, a);
      q.moves.forEach((_, i) => {
        const row = el('div', 'viewmove-dirrow');
        row.append(el('span', 'viewmove-dirlabel', two ? (i ? '再向' : '先向') : '向'));
        for (const d of DIRS) {
          let cls = 'viewmove-dir' + (a.dirs[i] === d ? ' on' : '');
          if (ctx.result && a.dirs[i] === d) cls += v.value && sameMoves(v.value, q.moves) ? ' right' : q.moves.some(m => m.dir === d) ? ' right' : ' wrong';
          const b = button(d, () => ctx.change(st => { st.dirs[i] = d; st.active = i; }), cls);
          b.disabled = ctx.locked;
          b.setAttribute('aria-pressed', String(a.dirs[i] === d));
          row.append(b);
        }
        wrap.append(row);
      });
      const fields = q.moves.map((m, i) => ({ before: two ? (i ? '再平移' : '先平移') : '平移', unit: '格', answer: String(m.n) }));
      if (ctx.result) {
        // colour the boxes by the whole move, since two moves may come in either order
        fields.forEach((f, i) => {
          const hit = q.moves.find(m => m.dir === a.dirs[i]);
          f.answer = hit ? String(hit.n) : '-1';
        });
      }
      wrap.append(PK.numberFields(fields, a, ctx, { digits: 2 }));
      return wrap;
    },
    value(q, a) {
      if (a.dirs.some(d => !d)) return { incomplete: '先选好平移的方向，再提交。' };
      if (a.parts.some(p => !p)) return { incomplete: '把平移了几格填上，再提交。' };
      return { value: a.dirs.map((d, i) => ({ dir: d, n: Number(a.parts[i]) })) };
    },
    check: (q, v) => sameMoves(v, q.moves),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      const out = [];
      for (const m of v) {
        const w = q.moves.find(x => horiz(x.dir) === horiz(m.dir));
        if (!w) { out.push(`图形没有向${m.dir}移动`); continue; }
        if (m.dir === OPP[w.dir]) out.push(`方向反了：图形②在图形①的${w.dir}边，是向${w.dir}平移`);
        else if (m.n !== w.n) {
          const gap = w.n - span(q.fig.from, horiz(w.dir));
          out.push(gap > 0 && m.n === gap
            ? '不是数两个图形中间空了几格：要找一个对应点（比如一个顶点），数它移动了几格'
            : `向${w.dir}移动的格数不对：找一个对应点，数它移动了几格（数点数要数十字）`);
        }
      }
      if (v.length === 2 && v[0].dir === v[1].dir) out.push('两次平移的方向是一样的');
      return out.length ? out.slice(0, 2).join('；') + '。' : '';
    },
  };

  // ---------- views ----------
  function norm(cells) {
    if (!cells.length) return [];
    const c0 = Math.min(...cells.map(c => c[0])), r0 = Math.min(...cells.map(c => c[1]));
    const seen = new Set(), out = [];
    for (const [c, r] of cells) {
      const k = `${c - c0},${r - r0}`;
      if (!seen.has(k)) seen.add(k), out.push([c - c0, r - r0]);
    }
    return out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  }
  PK.viewmoveView = (h, kind) => {
    const D = h.length, W = h[0].length, cells = [];
    if (kind === 'front') {
      for (let x = 0; x < W; x++) for (let z = 0; z < Math.max(...h.map(row => row[x])); z++) cells.push([x, z]);
    } else if (kind === 'left') {
      for (let d = 0; d < D; d++) for (let z = 0; z < Math.max(...h[d]); z++) cells.push([D - 1 - d, z]);
    } else {
      for (let d = 0; d < D; d++) for (let x = 0; x < W; x++) if (h[d][x]) cells.push([x, d]);
    }
    return norm(cells);
  };

  function isoSvg(h, label) {
    const D = h.length, W = h[0].length, top = Math.max(1, ...h.flat()), s = 30, k = s * 0.5;
    const pad = 6, width = W * s + D * k + 2 * pad, height = top * s + D * k + 2 * pad;
    const ox = pad, oy = height - pad;
    const P = (x, d, z) => `${fix(ox + x * s + d * k)},${fix(oy - z * s - d * k)}`;
    const quad = (pts, fill) => `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#6b4f24" stroke-width="1.3" stroke-linejoin="round"/>`;
    let out = '';
    for (let d = D - 1; d >= 0; d--) for (let z = 0; z < top; z++) for (let x = 0; x < W; x++) {
      if (h[d][x] <= z) continue;
      out += quad([P(x, d, z), P(x + 1, d, z), P(x + 1, d, z + 1), P(x, d, z + 1)], '#f5c46a');
      out += quad([P(x, d, z + 1), P(x + 1, d, z + 1), P(x + 1, d + 1, z + 1), P(x, d + 1, z + 1)], '#fbe4ad');
      out += quad([P(x + 1, d, z), P(x + 1, d + 1, z), P(x + 1, d + 1, z + 1), P(x + 1, d, z + 1)], '#dc9d45');
    }
    return `<svg viewBox="0 0 ${fix(width)} ${fix(height)}" style="width:${fix(width / 30 * 2.6)}rem" role="img" aria-label="${label}">${out}</svg>`;
  }
  function viewSvg(cells, label) {
    const s = 22, pad = 3;
    const w = Math.max(1, ...cells.map(c => c[0] + 1)), hgt = Math.max(1, ...cells.map(c => c[1] + 1));
    const W = w * s + 2 * pad, H = hgt * s + 2 * pad;
    const sq = cells.map(([c, r]) => `<rect x="${pad + c * s}" y="${H - pad - (r + 1) * s}" width="${s}" height="${s}" fill="#d7e8f7" stroke="#2f5f86" stroke-width="1.6"/>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" style="width:${fix(W / 22 * 1.375)}rem" role="img" aria-label="${label}">${sq}</svg>`;
  }
  function viewCard(cells, title) {
    const card = el('div', 'viewmove-card');
    card.append(svg(viewSvg(cells, title), 'viewmove-pic'), el('span', 'viewmove-title', title));
    return card;
  }

  PK.modes.vmpick = {
    init: () => ({ choice: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-viewmove');
      wrap.append(el('p', 'prompt', q.prompt));
      const box = el('div', 'viewmove-frame viewmove-col');
      box.append(svg(isoSvg(q.shape, '小正方体搭成的物体'), 'viewmove-iso'), el('span', 'viewmove-front', '↑ 前面'));
      wrap.append(box);
      const row = el('div', 'viewmove-pics');
      q.pics.forEach((cells, i) => {
        const letter = 'ABCD'[i];
        let cls = 'viewmove-card viewmove-option' + (a.choice === letter ? ' selected' : '');
        if (ctx.result) cls += letter === q.answer ? ' right' : a.choice === letter ? ' wrong' : '';
        const b = button('', () => ctx.change(st => (st.choice = letter)), cls);
        b.append(svg(viewSvg(cells, '图' + letter), 'viewmove-pic'), el('span', 'viewmove-title', letter));
        b.setAttribute('aria-pressed', String(a.choice === letter));
        b.disabled = ctx.locked;
        row.append(b);
      });
      wrap.append(row);
      return wrap;
    },
    value: (q, a) => (a.choice ? { value: a.choice } : { incomplete: '点一点你选的图形，再提交。' }),
    check: (q, v) => v === q.answer,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      const i = 'ABCD'.indexOf(v), cells = q.pics[i];
      if (!cells) return '';
      const names = { front: '前面', left: '左面', top: '上面' };
      const hit = Object.keys(names).find(k => JSON.stringify(PK.viewmoveView(q.shape, k)) === JSON.stringify(cells));
      if (hit) return `图${v}是从${names[hit]}看到的，题目问的是从${names[q.calc.view]}看。`;
      const want = PK.viewmoveView(q.shape, q.calc.view);
      if (cells.length !== want.length) return `从${names[q.calc.view]}看能看到 ${want.length} 个正方形，图${v}有 ${cells.length} 个。`;
      return `图${v}的正方形个数对了，但排列不对：看清每一层有几个、靠哪一边。`;
    },
  };

  PK.figures['viewmove-cubes'] = q => {
    const box = el('div', 'viewmove-frame viewmove-col');
    const shapes = el('div', 'viewmove-shapes');
    const two = q.shapes.length > 1;
    q.shapes.forEach((h, i) => {
      const c = el('div', 'viewmove-shape');
      c.append(svg(isoSvg(h, two ? `物体${'甲乙'[i]}` : '小正方体搭成的物体'), 'viewmove-iso'));
      if (two) c.append(el('b', 'viewmove-title', '甲乙'[i]));
      shapes.append(c);
    });
    box.append(shapes, el('span', 'viewmove-front', '↑ 前面'));
    if (q.pics) {
      const row = el('div', 'viewmove-pics' + (q.pics.length === 1 ? ' one' : ''));
      q.pics.forEach((cells, i) => row.append(viewCard(cells, q.pics.length === 1 ? '？' : 'ABCD'[i])));
      box.append(row);
    }
    return box;
  };
  PK.figures['viewmove-views'] = q => {
    const row = el('div', 'viewmove-pics');
    const names = { front: '从前面看', left: '从左面看', top: '从上面看' };
    for (const k of Object.keys(q.given)) row.append(viewCard(q.given[k], names[k]));
    return row;
  };
  PK.figures['viewmove-area'] = q => {
    const box = el('div', 'viewmove-frame');
    box.append(gridSvg(q.fig));
    return box;
  };
})();
