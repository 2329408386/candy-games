// 数对找座位 (六年级上册 第一单元 位置确定). Mode "seat": tap cells on a grid whose 列 are numbered left→right and
// 行 bottom→top (style "seat": a classroom, 讲台 at the front/bottom, rows counted front→back; style "plane": a 方格图).
// q.kind: "find" (tap the seat of q.target), "set" (tap every cell of one 列 / 行), "near" (the seat in front of /
// behind the starred one), "move" (q.shape translated by q.shift — tap where the cell marked A lands).
// q.answer: [[c, r], ...] (1-based, c = 列, r = 行). value: sorted ["c,r", ...].
// Figures: "seats-grid" (q.grid with q.items [{c, r, icon, label}], q.shape, q.mark) and "seats-map" (方向与距离:
// q.map = {center, north: true, rays: [{name, icon, deg (clockwise from 北), cm}], scale}).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const key = (c, r) => `${c},${r}`;
  const pair = (c, r) => `(${c},${r})`;
  const has = (list, c, r) => (list || []).some(p => p[0] === c && p[1] === r);

  // The grid: row labels on the left (top row = q.grid.rows), column numbers below, captions explaining the counting.
  function gridBox(q, cellFor) {
    const g = q.grid;
    const box = el('div', 'seats-board seats-' + g.style);
    box.append(el('p', 'seats-cap', g.style === 'seat' ? '列：从左往右数；行：从前往后数（讲台在前面）' : '列：从左往右数；行：从下往上数'));
    const grid = el('div', 'seats-grid');
    grid.style.gridTemplateColumns = `1.75rem repeat(${g.cols}, minmax(0, 1fr))`;
    for (let r = g.rows; r >= 1; r--) {
      grid.append(el('span', 'seats-rowno', String(r)));
      for (let c = 1; c <= g.cols; c++) grid.append(cellFor(c, r));
    }
    grid.append(el('span', 'seats-corner', '行↑'));
    for (let c = 1; c <= g.cols; c++) grid.append(el('span', 'seats-colno', String(c)));
    box.append(grid);
    const foot = el('div', 'seats-foot');
    foot.style.paddingLeft = '1.75rem';
    if (g.style === 'seat') foot.append(el('span', 'seats-desk-front', '讲台（前）'));
    foot.append(el('span', 'seats-colcap', '列 →'));
    box.append(foot);
    return box;
  }

  function itemAt(q, c, r) {
    return (q.items || []).find(it => it.c === c && it.r === r);
  }
  function cellContent(q, c, r, node) {
    const it = itemAt(q, c, r);
    if (it) {
      if (it.icon) node.append(el('span', 'seats-icon', it.icon));
      if (it.label) node.append(el('span', 'seats-label', it.label));
    }
    if (q.mark && q.mark[0] === c && q.mark[1] === r) node.append(el('span', 'seats-mark', q.markLabel || 'A'));
    if (q.star && q.star[0] === c && q.star[1] === r) node.append(el('span', 'seats-star', '★'));
  }
  function baseClass(q, c, r) {
    let cls = 'seats-cell';
    if (has(q.shape, c, r)) cls += ' shape';
    if (q.star && q.star[0] === c && q.star[1] === r) cls += ' starred';
    if (itemAt(q, c, r)) cls += ' item';
    return cls;
  }

  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const want = q => q.answer.map(([c, r]) => key(c, r));

  function why(q, value) {
    const ans = want(q);
    const v = value.map(s => s.split(',').map(Number));
    if (q.kind === 'find' || q.kind === 'near' || q.kind === 'move') {
      if (v.length !== 1) return '这道题只要点一个位置。';
      const [c, r] = v[0], [ac, ar] = q.answer[0];
      if (q.kind === 'find') {
        if (c === ar && r === ac) return `${pair(ac, ar)} 表示第 ${ac} 列、第 ${ar} 行：先列后行，你点的是第 ${ac} 行、第 ${ar} 列。`;
        if (c === ac) return `列对了。${pair(ac, ar)} 的第二个数是行，要数到第 ${ar} 行。`;
        if (r === ar) return `行对了。${pair(ac, ar)} 的第一个数是列，要数到第 ${ac} 列。`;
        return `${pair(ac, ar)}：先从左往右数到第 ${ac} 列，再数到第 ${ar} 行。`;
      }
      if (q.kind === 'near') {
        const [sc, sr] = q.star;
        if (c === sc && r === 2 * sr - ar) return `方向反了：${q.side === '后' ? '后面离讲台更远，行数加 1' : '前面离讲台更近，行数减 1'}。`;
        return `${q.side}面的同学和他在同一列（第一个数不变），行数${q.side === '后' ? '加' : '减'} 1。`;
      }
      const [mc, mr] = q.mark, { dx, dy } = q.shift;
      if (c === mc - dx && r === mr - dy) return `方向反了：${dx ? '向右平移列数加、向左平移列数减' : '向上平移行数加、向下平移行数减'}。`;
      if (dx && c === mc && r === mr + dx) return '左右平移时行数不变，只有列数变。';
      if (dy && r === mr && c === mc + dy) return '上下平移时列数不变，只有行数变。';
      return `A 点在 ${pair(mc, mr)}，平移 ${Math.abs(dx || dy)} 格后在 ${pair(ac, ar)}。`;
    }
    // set
    const picked = value;
    const missing = ans.filter(x => !picked.includes(x)).length, extra = picked.filter(x => !ans.includes(x)).length;
    const cols = new Set(v.map(p => p[0])), rows = new Set(v.map(p => p[1]));
    if (q.line === 'col' && rows.size === 1 && v.length > 1) return `你点的是一行。同一列的数对第一个数相同，第 ${q.n} 列是竖着的一排。`;
    if (q.line === 'row' && cols.size === 1 && v.length > 1) return `你点的是一列。同一行的数对第二个数相同，第 ${q.n} 行是横着的一排。`;
    return `${missing ? `还有 ${missing} 个没点到` : ''}${missing && extra ? '，' : ''}${extra ? `多点了 ${extra} 个` : ''}。${q.line === 'col' ? `同一列：数对的第一个数都是 ${q.n}。` : `同一行：数对的第二个数都是 ${q.n}。`}`;
  }

  PK.modes.seat = {
    init: () => ({ picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-seats');
      wrap.append(el('p', 'prompt', q.prompt));
      const ans = ctx.result ? want(q) : null;
      wrap.append(gridBox(q, (c, r) => {
        const k = key(c, r), on = a.picked.includes(k);
        let cls = baseClass(q, c, r) + (on ? ' picked' : '');
        if (ans) cls += on ? (ans.includes(k) ? ' right' : ' wrong') : ans.includes(k) ? ' ghost' : '';
        const b = button('', () => ctx.change(s => {
          const i = s.picked.indexOf(k);
          if (i >= 0) s.picked.splice(i, 1);
          else if (q.kind === 'set') s.picked.push(k);
          else s.picked = [k];
        }), cls);
        cellContent(q, c, r, b);
        b.setAttribute('aria-label', `第${c}列第${r}行${on ? '，已点' : ''}`);
        b.disabled = ctx.locked;
        return b;
      }));
      if (!ctx.locked) {
        const n = a.picked.length;
        const hint = q.kind === 'set' ? `点格子选上，再点一次取消。已点 ${n} 个。` : n ? `已点：${pair(...a.picked[0].split(','))}。点别的格子可以改。` : '点一个格子。';
        wrap.append(el('p', 'seats-hint', hint));
      }
      return wrap;
    },
    value: (q, a) => (a.picked.length ? { value: [...a.picked].sort() } : { incomplete: '先在图上点出位置，再提交。' }),
    check: (q, value) => sameSet(value, want(q)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose: (q, value) => why(q, value),
  };

  // ---- figures ----
  PK.figures['seats-grid'] = q => {
    const box = el('div', 'seats-figure');
    box.append(gridBox(q, (c, r) => {
      const d = el('div', baseClass(q, c, r) + ' still');
      cellContent(q, c, r, d);
      return d;
    }));
    return box;
  };

  // 方向与距离: the reference point in the middle, 北 up, rays with an angle arc from the 北/南 axis and the 图上距离.
  const dirName = deg => (deg < 90 ? ['北偏东', deg] : deg < 180 ? ['南偏东', 180 - deg] : deg < 270 ? ['南偏西', deg - 180] : ['北偏西', 360 - deg]);
  PK.seatsDirName = dirName;
  PK.figures['seats-map'] = q => {
    const m = q.map, W = 340, H = 320, cx = 170, cy = 160, unit = m.unit || 32;
    const rad = d => (d * Math.PI) / 180, f = n => n.toFixed(1);
    const at = (deg, len) => [cx + len * Math.sin(rad(deg)), cy - len * Math.cos(rad(deg))];
    let s = `<line x1="${cx}" y1="22" x2="${cx}" y2="${H - 10}" stroke="#9aa69e" stroke-dasharray="5 4"/>` +
      `<line x1="10" y1="${cy}" x2="${W - 10}" y2="${cy}" stroke="#9aa69e" stroke-dasharray="5 4"/>` +
      `<path d="M${cx} 6 L${cx + 7} 22 L${cx - 7} 22 Z" fill="#c0392b"/><text x="${cx + 12}" y="20" font-size="15" font-weight="700" fill="#c0392b">北</text>`;
    const used = new Set();
    for (const ray of m.rays) {
      const len = ray.cm * unit, [x, y] = at(ray.deg, len);
      const [, ang] = dirName(ray.deg);
      const north = ray.deg < 90 || ray.deg > 270;
      used.add(Math.floor(ray.deg / 90));
      // arc from the 北 (or 南) axis to the ray, its label between the two lines
      const ar = 30, a0 = north ? 0 : 180, end = north && ray.deg > 270 ? ray.deg - 360 : ray.deg;
      const [p0x, p0y] = at(a0, ar), [p1x, p1y] = at(ray.deg, ar);
      const sweep = end > a0 ? 1 : 0;  // SVG sweep 1 = clockwise on screen
      s += `<path d="M${f(p0x)} ${f(p0y)} A${ar} ${ar} 0 0 ${sweep} ${f(p1x)} ${f(p1y)}" fill="none" stroke="#c77d1a" stroke-width="2"/>`;
      if (ray.showAngle !== false) {
        const [lx, ly] = at((a0 + end) / 2, 50);
        s += `<text x="${f(lx)}" y="${f(ly + 5)}" text-anchor="middle" font-size="13" font-weight="700" fill="#b0650c">${ang}°</text>`;
      }
      s += `<line x1="${cx}" y1="${cy}" x2="${f(x)}" y2="${f(y)}" stroke="#3a6ea5" stroke-width="2.5"/>`;
      if (ray.showCm !== false) {
        // on the side of the ray away from the angle arc
        const side = end > a0 ? 1 : -1, off = 13, t = 0.62;
        const tx = cx + (x - cx) * t + side * Math.cos(rad(ray.deg)) * off, ty = cy + (y - cy) * t + side * Math.sin(rad(ray.deg)) * off;
        s += `<text x="${f(tx)}" y="${f(ty + 4)}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#3a6ea5">${ray.cm}cm</text>`;
      }
      const right = x >= cx, lx = x + (right ? 8 : -8), ly = y + (y < cy ? -7 : 17);
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="5" fill="#3a6ea5"/>` +
        `<text x="${f(lx)}" y="${f(ly)}" text-anchor="${right ? 'start' : 'end'}" font-size="15" font-weight="700" fill="#24364a">${ray.name}</text>`;
    }
    // the observation point's name goes into a quadrant no ray uses
    const free = [0, 1, 2, 3].find(k => !used.has(k));
    const [nx, ny] = at((free === undefined ? 2 : free) * 90 + 45, 24);
    s += `<circle cx="${cx}" cy="${cy}" r="6" fill="#c0392b"/><text x="${f(nx)}" y="${f(ny + 5)}" text-anchor="${nx >= cx ? 'start' : 'end'}" font-size="15" font-weight="700" fill="#7a2a1f">${m.center}</text>`;
    const box = el('div', 'seats-figure');
    box.append(svg(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="以${m.center}为观测点的方向和距离图">${s}</svg>`, 'seats-map'));
    if (m.scale) box.append(el('p', 'seats-scale', m.scale));
    return box;
  };
})();
