// 小小观察员 (五年级上册·观察简单组合体). A shape is a height grid h[d][x]: x is the column left→right seen from the
// front, d the row with d=0 the front row, heights 0..3. A view is a list of unit squares [col, row] (row 0 at the
// bottom) shifted to start at 0: 前面 = per column the highest stack; 左面 = per row the highest stack, seen from the
// left so the back row is on the left and the front row on the right (远离主视图的一侧是前面); 上面 = the occupied
// cells, front row at the bottom. tools/banks.py computes views the same way.
// Mode "stack": build a shape whose views match q.need by tapping cells of a top-down grid (each tap adds a layer,
// a fourth tap empties the cell); a 斜二测 drawing of the build follows live. Mode "viewpick": tap the right view
// among labelled pictures. Figures: "views-fig" (q.shape drawn in
// 3D, with labelled candidate views q.pics) and "views-given" (the views in q.given).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const DIRS = { front: '前面', left: '左面', top: '上面' };
  const MAXH = 3;

  function norm(cells) {
    if (!cells.length) return [];
    const c0 = Math.min(...cells.map(c => c[0])), r0 = Math.min(...cells.map(c => c[1]));
    const seen = new Set(), out = [];
    for (const [c, r] of cells) {
      const k = `${c - c0},${r - r0}`;
      if (!seen.has(k)) seen.add(k), out.push([c - c0, r - r0]);
    }
    return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  function viewOf(h, kind) {
    const D = h.length, W = h[0].length, cells = [];
    if (kind === 'front') {
      for (let x = 0; x < W; x++) for (let z = 0; z < Math.max(...h.map(row => row[x])); z++) cells.push([x, z]);
    } else if (kind === 'left') {
      for (let d = 0; d < D; d++) for (let z = 0; z < Math.max(...h[d]); z++) cells.push([D - 1 - d, z]);
    } else {
      for (let d = 0; d < D; d++) for (let x = 0; x < W; x++) if (h[d][x]) cells.push([x, d]);
    }
    return norm(cells);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---- drawings ----
  const fix = n => Math.round(n * 10) / 10;
  // 斜二测: the front face is a true square, depth goes up and to the right at 45° with half length.
  function isoSvg(h, { floor = false, label = '组合体' } = {}) {
    const D = h.length, W = h[0].length, s = 30, k = s * 0.5;
    const pad = 6, width = W * s + D * k + 2 * pad, height = MAXH * s + D * k + 2 * pad;
    const ox = pad, oy = height - pad;
    const P = (x, d, z) => `${fix(ox + x * s + d * k)},${fix(oy - z * s - d * k)}`;
    const quad = (pts, fill) => `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#6b4f24" stroke-width="1.3" stroke-linejoin="round"/>`;
    let out = '';
    if (floor) {
      for (let d = 0; d < D; d++) for (let x = 0; x < W; x++)
        out += `<polygon points="${[P(x, d, 0), P(x + 1, d, 0), P(x + 1, d + 1, 0), P(x, d + 1, 0)].join(' ')}" fill="#eef3ea" stroke="#c4d2bf" stroke-width="1"/>`;
    }
    for (let d = D - 1; d >= 0; d--) for (let z = 0; z < MAXH; z++) for (let x = 0; x < W; x++) {
      if (h[d][x] <= z) continue;
      out += quad([P(x, d, z), P(x + 1, d, z), P(x + 1, d, z + 1), P(x, d, z + 1)], '#f5c46a');
      out += quad([P(x, d, z + 1), P(x + 1, d, z + 1), P(x + 1, d + 1, z + 1), P(x, d + 1, z + 1)], '#fbe4ad');
      out += quad([P(x + 1, d, z), P(x + 1, d + 1, z), P(x + 1, d + 1, z + 1), P(x + 1, d, z + 1)], '#dc9d45');
    }
    return `<svg viewBox="0 0 ${fix(width)} ${fix(height)}" role="img" aria-label="${label}">${out}</svg>`;
  }
  function viewSvg(cells, label) {
    const s = 22, pad = 3;
    const w = Math.max(1, ...cells.map(c => c[0] + 1)), hgt = Math.max(1, ...cells.map(c => c[1] + 1));
    const W = w * s + 2 * pad, H = hgt * s + 2 * pad;
    const sq = cells.map(([c, r]) => `<rect x="${pad + c * s}" y="${H - pad - (r + 1) * s}" width="${s}" height="${s}" fill="#d7e8f7" stroke="#2f5f86" stroke-width="1.6"/>`).join('');
    // Sized in rem from the grid, so every picture uses the same square size and 投屏 scales it.
    return `<svg viewBox="0 0 ${W} ${H}" style="width:${fix(W / 22 * 1.375)}rem" role="img" aria-label="${label}">${sq}</svg>`;
  }
  function viewCard(cells, title, cls = '') {
    const card = el('div', 'views-card' + cls);
    card.append(svg(viewSvg(cells, title), 'views-pic'), el('span', 'views-title', title));
    return card;
  }

  PK.modes.stack = {
    init: q => ({ h: Array.from({ length: q.depth }, () => Array(q.w).fill(0)) }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-views');
      wrap.append(el('p', 'prompt', q.prompt));
      const need = el('div', 'views-need');
      for (const kind of Object.keys(q.need)) {
        let cls = '';
        if (ctx.result) cls = same(viewOf(a.h, kind), q.need[kind]) ? ' right' : ' wrong';
        need.append(viewCard(q.need[kind], '从' + DIRS[kind] + '看', cls));
      }
      wrap.append(need);
      const build = el('div', 'views-build');
      const pad = el('div', 'views-pad');
      const grid = el('div', 'views-grid');
      grid.style.gridTemplateColumns = `repeat(${q.w}, 1fr)`;
      for (let d = q.depth - 1; d >= 0; d--) {
        for (let x = 0; x < q.w; x++) {
          const n = a.h[d][x];
          const b = button(n ? String(n) : '', () => ctx.change(s => (s.h[d][x] = (s.h[d][x] + 1) % (MAXH + 1))), 'views-cell lv' + n);
          b.setAttribute('aria-label', `${d === 0 ? '前排' : d === q.depth - 1 ? '后排' : '中间一排'}第 ${x + 1} 格，${n} 层`);
          b.disabled = ctx.locked;
          grid.append(b);
        }
      }
      pad.append(el('span', 'views-side', '后'), grid, el('span', 'views-side', '前 ↓ 你从这边看'));
      build.append(pad, svg(isoSvg(a.h, { floor: true, label: '你搭的组合体' }), 'views-iso'));
      wrap.append(build);
      if (ctx.result && !PK.modes.stack.check(q, a.h)) {
        const ref = el('div', 'views-ref');
        ref.append(svg(isoSvg(q.solution, { floor: true, label: '一种正确的搭法' }), 'views-iso'), el('span', 'views-title', '一种正确的搭法'));
        wrap.append(ref);
      }
      if (!ctx.locked) wrap.append(el('p', 'views-hint', '点一下格子加一层，加到 3 层再点一下就清空。'));
      return wrap;
    },
    value: (q, a) => (a.h.some(row => row.some(Boolean)) ? { value: a.h.map(row => [...row]) } : { incomplete: '先点格子摆上小正方体，再提交。' }),
    check: (q, h) => Object.keys(q.need).every(kind => same(viewOf(h, kind), q.need[kind])),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, h) {
      const bad = Object.keys(q.need).filter(kind => !same(viewOf(h, kind), q.need[kind]));
      return bad.length ? `从${bad.map(k => DIRS[k]).join('、')}看，和要求的图形不一样。` : '';
    },
  };

  // Mode "viewpick": tap the picture (of q.pics, labelled A–D) that is the asked view of q.shape. The pictures are
  // the options themselves, so their order never gets shuffled away from their letters.
  PK.modes.viewpick = {
    init: () => ({ choice: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-views');
      wrap.append(el('p', 'prompt', q.prompt), svg(isoSvg(q.shape), 'views-iso views-shape'));
      const row = el('div', 'views-pics');
      q.pics.forEach((cells, i) => {
        const letter = 'ABCD'[i];
        let cls = 'views-card views-option' + (a.choice === letter ? ' selected' : '');
        if (ctx.result) cls += letter === q.answer ? ' right' : a.choice === letter ? ' wrong' : '';
        const b = button('', () => ctx.change(s => (s.choice = letter)), cls);
        b.append(svg(viewSvg(cells, '图' + letter), 'views-pic'), el('span', 'views-title', letter));
        b.setAttribute('aria-pressed', String(a.choice === letter));
        b.disabled = ctx.locked;
        row.append(b);
      });
      wrap.append(row);
      return wrap;
    },
    value: (q, a) => (a.choice ? { value: a.choice } : { incomplete: '点一点你选的图形，再提交。' }),
    check: (q, value) => value === q.answer,
    solution: q => '图' + q.answer,
    describe: q => q.prompt,
  };

  PK.figures['views-fig'] = q => {
    const box = el('div', 'views-fig');
    box.append(svg(isoSvg(q.shape), 'views-iso views-shape'));
    if (q.pics) {
      const row = el('div', 'views-pics' + (q.pics.length === 1 ? ' one' : ''));
      q.pics.forEach((cells, i) => row.append(viewCard(cells, q.pics.length === 1 ? '？' : 'ABCD'[i])));
      box.append(row);
    }
    return box;
  };
  PK.figures['views-given'] = q => {
    const row = el('div', 'views-need');
    for (const kind of Object.keys(q.given)) row.append(viewCard(q.given[kind], '从' + DIRS[kind] + '看'));
    return row;
  };
})();
