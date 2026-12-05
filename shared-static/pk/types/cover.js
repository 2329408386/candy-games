// 面积铺一铺 (三年级下册·图形的面积). Mode "cover": a q.w × q.h rectangle drawn on a grid board that has one spare
// column on the right and one spare row below; every cell is 1 q.unit (平方厘米 or 平方分米). Tap a cell to lay a
// small square tile, tap it again to take it away. q.kind "full": cover the whole rectangle, then type the area.
// q.kind "rowcol": lay only one complete row and one complete column, then type 每行几个 × 几行 ＝ 面积 (the two
// factors may come in either order). Right only when the tiles are exactly what the kind asks for (nothing outside the
// rectangle) and the numbers are right. Value {tiles: [r*10+c …], typed: [...]}.
// Figures: "cover-rect" (a rectangle with its 长 and 宽 written on it, q.rect = {w, h, unit}) and "cover-grid"
// (shapes made of grid squares labelled A, B, …, q.grid = {rows, cols, shapes: [{label, cells: [[r, c] …]}]}).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const key = (r, c) => r * 10 + c;
  const inside = (q, k) => Math.floor(k / 10) < q.h && k % 10 < q.w;
  const area = q => q.w * q.h;

  // Which (row, column) pair the tiles make, or null when they are not exactly one full row plus one full column.
  function rowCol(q, tiles) {
    const set = new Set(tiles);
    for (let r = 0; r < q.h; r++) for (let c = 0; c < q.w; c++) {
      const want = new Set();
      for (let x = 0; x < q.w; x++) want.add(key(r, x));
      for (let y = 0; y < q.h; y++) want.add(key(y, c));
      if (want.size === set.size && [...want].every(k => set.has(k))) return { r, c };
    }
    return null;
  }
  const tilesRight = (q, tiles) => (q.kind === 'full'
    ? tiles.length === area(q) && tiles.every(k => inside(q, k)) && new Set(tiles).size === tiles.length
    : !!rowCol(q, tiles));
  // the typed numbers in the order the child put them: [w, h, A] or [h, w, A] both count
  function typedRight(q, typed) {
    if (q.kind === 'full') return typed.length === 1 && PK.sameNumber(typed[0], area(q));
    if (typed.length !== 3 || !PK.sameNumber(typed[2], area(q))) return false;
    return (PK.sameNumber(typed[0], q.w) && PK.sameNumber(typed[1], q.h)) || (PK.sameNumber(typed[0], q.h) && PK.sameNumber(typed[1], q.w));
  }
  function fields(q, a) {
    if (q.kind === 'full') return [{ before: '面积是', answer: String(area(q)), unit: q.unit }];
    const swapped = a && PK.sameNumber(a.parts[0], q.h) && PK.sameNumber(a.parts[1], q.w) && q.w !== q.h;
    const [x, y] = swapped ? [q.h, q.w] : [q.w, q.h];
    return [{ before: '每行', answer: String(x), unit: '个 ×' }, { answer: String(y), unit: '行 ＝' }, { answer: String(area(q)), unit: q.unit }];
  }

  function board(q, a, ctx) {
    const cols = q.w + 1, rows = q.h + 1;
    const wrap = el('div', 'cover-board');
    wrap.style.setProperty('--cols', cols);
    wrap.style.setProperty('--rows', rows);
    const grid = el('div', 'cover-grid');
    const has = new Set(a.tiles);
    const missing = ctx.result && !tilesRight(q, a.tiles);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const k = key(r, c), inS = r < q.h && c < q.w, on = has.has(k);
      let cls = 'cover-cell ' + (inS ? 'in' : 'out') + (on ? ' on' : '');
      if (ctx.result && on && !inS) cls += ' bad';
      if (missing && q.kind === 'full' && inS && !on) cls += ' miss';
      const b = button('', () => ctx.change(s => {
        const i = s.tiles.indexOf(k);
        if (i >= 0) s.tiles.splice(i, 1); else s.tiles.push(k);
      }), cls);
      b.setAttribute('aria-label', `第 ${r + 1} 行第 ${c + 1} 格${on ? '，已铺' : ''}`);
      b.disabled = ctx.locked;
      grid.append(b);
    }
    wrap.append(grid);
    const frame = el('div', 'cover-frame');
    frame.style.width = `calc(${q.w} / ${cols} * 100%)`;
    frame.style.height = `calc(${q.h} / ${rows} * 100%)`;
    wrap.append(frame);
    return wrap;
  }

  PK.modes.cover = {
    init: q => ({ tiles: [], parts: q.kind === 'full' ? [''] : ['', '', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-cover');
      wrap.append(el('p', 'prompt', q.prompt));
      const legend = el('div', 'cover-legend');
      legend.append(el('span', 'cover-sample'), el('span', '', `每个小正方形是 1 ${q.unit}`));
      wrap.append(legend);
      wrap.append(board(q, a, ctx));
      const tools = el('div', 'cover-tools');
      tools.append(el('span', 'cover-hint', q.kind === 'full' ? '点格子铺小正方形，再点一下拿走。' : '只铺满一行和一列。'));
      if (!ctx.locked) {
        const clear = button('全部拿掉', () => ctx.change(s => (s.tiles = [])), 'card cover-clear');
        clear.disabled = !a.tiles.length;
        tools.append(clear);
      }
      wrap.append(tools);
      wrap.append(PK.numberFields(fields(q, a), a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.tiles.length) return { incomplete: q.kind === 'full' ? '先点格子，把长方形铺满。' : '先点格子，铺好一行和一列。' };
      if (a.parts.some(v => !v)) return { incomplete: '铺好了，再把下面的空都填上。' };
      return { value: { tiles: [...a.tiles].sort((x, y) => x - y), typed: [...a.parts] } };
    },
    check(q, v) {
      return !!v && Array.isArray(v.tiles) && Array.isArray(v.typed) && tilesRight(q, v.tiles) && typedRight(q, v.typed);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.tiles)) return '';
      const out = v.tiles.filter(k => !inside(q, k)).length;
      if (out) return `有 ${out} 块铺到长方形外面了：只能铺在粗线框里面。`;
      const n = new Set(v.tiles).size;
      if (q.kind === 'full' && n < area(q)) return `还有 ${area(q) - n} 格空着：要把整个长方形铺满，不重叠、不留空。`;
      if (q.kind === 'rowcol' && !rowCol(q, v.tiles)) {
        if (n === area(q)) return `这题只要铺一行和一列：一行 ${q.w} 个，一列 ${q.h} 个，就能用乘法算出一共几个。`;
        return `一行要铺满 ${q.w} 个，一列要铺满 ${q.h} 个，别的格子不用铺。`;
      }
      const t = v.typed || [], A = area(q), last = t[t.length - 1];
      if (PK.sameNumber(last, 2 * (q.w + q.h))) return `${last} 是一周边线的长度（周长）。面积是铺满的小正方形个数：${q.w}×${q.h}＝${A}。`;
      if (PK.sameNumber(last, q.w + q.h)) return `不是相加：每行 ${q.w} 个，有 ${q.h} 行，用乘法 ${q.w}×${q.h}＝${A}。`;
      if (q.kind === 'rowcol' && !typedRight(q, [t[0], t[1], A])) return `数一数：每行铺了 ${q.w} 个，一列铺了 ${q.h} 个（${q.h} 行）。`;
      return `每行 ${q.w} 个，${q.h} 行，${q.w}×${q.h}＝${A}，面积是 ${A} ${q.unit}。`;
    },
  };

  // ---- figures ----
  PK.figures['cover-rect'] = q => {
    const { w, h, unit, square } = q.rect;
    const W = 300, H = 190, k = Math.min(200 / w, 120 / h), rw = w * k, rh = h * k;
    const x = (W - rw) / 2, y = (H - rh) / 2 - 6;
    let out = `<rect x="${x}" y="${y}" width="${rw}" height="${rh}" fill="#eaf3e3" stroke="#3c4f47" stroke-width="3"/>`;
    out += `<text x="${W / 2}" y="${y + rh + 24}" text-anchor="middle" font-size="17" font-weight="700" fill="#2f5d8a">${square ? '边长 ' : ''}${w} ${unit}</text>`;
    if (!square) out += `<text x="${x + rw + 10}" y="${y + rh / 2 + 6}" font-size="17" font-weight="700" fill="#2f5d8a">${h} ${unit}</text>`;
    return svg(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${square ? `边长 ${w} ${unit}的正方形` : `长 ${w} ${unit}、宽 ${h} ${unit}的长方形`}">${out}</svg>`, 'cover-fig');
  };

  const COLORS = ['#f4b860', '#7fb8e6', '#9bd08c', '#e79ab8'];
  PK.figures['cover-grid'] = q => {
    const { rows, cols, shapes } = q.grid;
    const s = Math.min(26, Math.floor(300 / cols)), W = cols * s, H = rows * s;
    let out = '';
    shapes.forEach((sh, i) => {
      for (const [r, c] of sh.cells) out += `<rect x="${c * s}" y="${r * s}" width="${s}" height="${s}" fill="${COLORS[i % COLORS.length]}"/>`;
    });
    for (let c = 0; c <= cols; c++) out += `<line x1="${c * s}" y1="0" x2="${c * s}" y2="${H}" stroke="#b9c4b4" stroke-width="1"/>`;
    for (let r = 0; r <= rows; r++) out += `<line x1="0" y1="${r * s}" x2="${W}" y2="${r * s}" stroke="#b9c4b4" stroke-width="1"/>`;
    shapes.forEach(sh => {
      const rs = sh.cells.map(p => p[0]), cs = sh.cells.map(p => p[1]);
      const full = (Math.max(...rs) - Math.min(...rs) + 1) * (Math.max(...cs) - Math.min(...cs) + 1) === sh.cells.length;
      // a rectangle gets its letter in the middle, any other shape in its first square
      const cy = full ? (Math.min(...rs) + Math.max(...rs) + 1) / 2 * s : (sh.cells[0][0] + 0.5) * s;
      const cx = full ? (Math.min(...cs) + Math.max(...cs) + 1) / 2 * s : (sh.cells[0][1] + 0.5) * s;
      out += `<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="17" font-weight="800" fill="#33463a">${sh.label}</text>`;
    });
    return svg(`<svg viewBox="-2 -2 ${W + 4} ${H + 4}" role="img" aria-label="方格纸上的图形">${out}</svg>`, 'cover-fig cover-gridfig');
  };
})();
