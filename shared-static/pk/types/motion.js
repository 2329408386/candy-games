// 图形变变变 (五年级上册·图形的运动、有趣的密铺). Everything sits on square grids; a cell [x, y] is the square from
// (x, y) to (x+1, y+1), y going down.
// Mode "mirror": half of an axisymmetric picture is coloured on one side of the dashed 对称轴; tap cells on the other
// side to complete it. Right when the coloured cells are exactly the mirror image (q.target).
// Mode "slide": move a shape with the arrow keys onto its dashed outline; graded on the final offset, any path.
// Figures: "motion-slide" (shape and outline, for 平移几格), "motion-rotate" (a shape turning about O and four
// candidate images A–D, computed here from q.fig.cands), "motion-shape" (a named plane shape), "motion-dist" (a point
// and the 对称轴).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const S = 30; // px per cell in viewBox units
  const INK = '#3c4f47', FILL = '#79a7d8', PICK = '#f2b45a', AXIS = '#d0473f', GHOST = '#9aa69f';
  const key = c => c[0] + ',' + c[1];
  const sameSet = (a, b) => a.length === b.length && new Set(a.map(key)).size === a.length && b.every(c => a.some(d => key(d) === key(c)));

  function gridLines(cols, rows, x0 = 0, y0 = 0) {
    let out = '';
    for (let i = 0; i <= cols; i++) out += `<path d="M${x0 + i * S} ${y0}V${y0 + rows * S}" stroke="#d9e2d4" stroke-width="1"/>`;
    for (let j = 0; j <= rows; j++) out += `<path d="M${x0} ${y0 + j * S}H${x0 + cols * S}" stroke="#d9e2d4" stroke-width="1"/>`;
    return out;
  }
  const cell = ([x, y], fill, extra = '') =>
    `<rect x="${x * S + 1}" y="${y * S + 1}" width="${S - 2}" height="${S - 2}" rx="3" fill="${fill}" ${extra}/>`;
  const outline = ([x, y], color, dash = '5 4') =>
    `<rect x="${x * S + 2.5}" y="${y * S + 2.5}" width="${S - 5}" height="${S - 5}" rx="3" fill="none" stroke="${color}" stroke-width="2.5" stroke-dasharray="${dash}"/>`;
  function axisLine(q) {
    const a = q.axis;
    const d = a.dir === 'v' ? `M${a.at * S} -6V${q.rows * S + 6}` : `M-6 ${a.at * S}H${q.cols * S + 6}`;
    return `<path d="${d}" stroke="${AXIS}" stroke-width="3" stroke-dasharray="9 6"/>`;
  }
  const otherSide = (q, [x, y]) => {
    const v = q.axis.dir === 'v' ? x : y, givenLow = (q.axis.dir === 'v' ? q.given[0][0] : q.given[0][1]) < q.axis.at;
    return givenLow ? v >= q.axis.at : v < q.axis.at;
  };

  // ---------------- mode "mirror" ----------------
  PK.modes.mirror = {
    init: () => ({ picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-mirror');
      wrap.append(el('p', 'prompt', q.prompt));
      let body = gridLines(q.cols, q.rows);
      const taps = [];
      for (let y = 0; y < q.rows; y++) {
        for (let x = 0; x < q.cols; x++) {
          const c = [x, y];
          const given = q.given.some(g => key(g) === key(c)), picked = a.picked.some(p => key(p) === key(c));
          const want = q.target.some(t => key(t) === key(c));
          if (given) body += cell(c, FILL);
          else if (ctx.result) {
            if (picked) body += cell(c, want ? '#8fca7f' : '#ef8f7c');
            else if (want) body += outline(c, '#c9792f');
          } else if (picked) body += cell(c, PICK);
          if (!given && otherSide(q, c) && !ctx.locked) taps.push(c);
        }
      }
      body += axisLine(q);
      // invisible tap targets on top, one per cell of the empty side
      body += taps.map(([x, y]) => `<rect data-c="${x},${y}" x="${x * S}" y="${y * S}" width="${S}" height="${S}" fill="transparent" style="cursor:pointer"/>`).join('');
      const pic = svg(`<svg viewBox="-8 -8 ${q.cols * S + 16} ${q.rows * S + 16}" role="img" aria-label="方格纸上的半个图形和对称轴">${body}</svg>`, 'motion-board');
      pic.querySelectorAll('[data-c]').forEach(r => r.addEventListener('click', () => {
        const c = r.dataset.c.split(',').map(Number);
        ctx.change(s => {
          s.picked = s.picked.some(p => key(p) === key(c)) ? s.picked.filter(p => key(p) !== key(c)) : [...s.picked, c];
        });
      }));
      wrap.append(pic);
      if (!ctx.locked) {
        const bar = el('div', 'motion-bar');
        const clear = button('清空重画', () => ctx.change(s => (s.picked = [])), 'card motion-key');
        clear.disabled = !a.picked.length;
        bar.append(el('span', 'motion-note', `点对称轴另一边的格子涂色，再点一次取消。已涂 ${a.picked.length} 格。`), clear);
        wrap.append(bar);
      }
      return wrap;
    },
    value: (q, a) => (a.picked.length ? { value: a.picked.map(c => [...c]) } : { incomplete: '先在对称轴另一边涂出图形的另一半。' }),
    check: (q, value) => sameSet(value, q.target),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      const extra = value.filter(c => !q.target.some(t => key(t) === key(c))).length;
      const miss = q.target.filter(t => !value.some(c => key(c) === key(t))).length;
      return [extra ? `多涂了 ${extra} 格` : '', miss ? `少涂了 ${miss} 格` : ''].filter(Boolean).join('，') +
        '。对应点到对称轴的距离要相等，一个格子一个格子地数。';
    },
  };

  // ---------------- mode "slide" ----------------
  const at = (shape, [ox, oy]) => shape.map(([x, y]) => [x + ox, y + oy]);
  function offsetText([dx, dy]) {
    const parts = [];
    if (dx) parts.push(`向${dx > 0 ? '右' : '左'}平移 ${Math.abs(dx)} 格`);
    if (dy) parts.push(`向${dy > 0 ? '下' : '上'}平移 ${Math.abs(dy)} 格`);
    return parts.join('、再') || '没有移动';
  }
  PK.motionOffsetText = offsetText;
  function slideSvg(q, pos, { result, moved } = {}) {
    let body = gridLines(q.cols, q.rows);
    body += at(q.shape, q.target).map(c => outline(c, result ? '#4f9a4a' : GHOST)).join('');
    body += at(q.shape, pos).map(c => cell(c, result === false ? '#ef8f7c' : PICK)).join('');
    if (moved) body += at(q.shape, q.start).map(c => outline(c, '#c7cfc9', '2 3')).join('');
    return `<svg viewBox="-4 -4 ${q.cols * S + 8} ${q.rows * S + 8}" role="img" aria-label="${q.name}和它要去的虚线位置">${body}</svg>`;
  }
  PK.modes.slide = {
    init: q => ({ pos: [...q.start] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-slide');
      wrap.append(el('p', 'prompt', q.prompt));
      const moved = a.pos[0] !== q.start[0] || a.pos[1] !== q.start[1];
      wrap.append(svg(slideSvg(q, a.pos, { result: ctx.result ? !!ctx.result.correct : undefined, moved }), 'motion-board'));
      if (ctx.locked) return wrap;
      const fits = ([ox, oy]) => at(q.shape, [ox, oy]).every(([x, y]) => x >= 0 && y >= 0 && x < q.cols && y < q.rows);
      const pad = el('div', 'motion-pad');
      for (const [label, dx, dy, name] of [['←', -1, 0, '向左'], ['↑', 0, -1, '向上'], ['↓', 0, 1, '向下'], ['→', 1, 0, '向右']]) {
        const next = [a.pos[0] + dx, a.pos[1] + dy];
        const b = button(label, () => ctx.change(s => (s.pos = next)), 'card motion-arrow');
        b.disabled = !fits(next);
        b.setAttribute('aria-label', name + '移动一格');
        pad.append(b);
      }
      wrap.append(pad);
      wrap.append(el('p', 'motion-note', moved ? `已经${offsetText([a.pos[0] - q.start[0], a.pos[1] - q.start[1]])}。` : '按方向键，每按一次移动一格。'));
      return wrap;
    },
    value: (q, a) => (a.pos[0] === q.start[0] && a.pos[1] === q.start[1] ? { incomplete: '先按方向键移动图形，再提交。' } : { value: [a.pos[0] - q.start[0], a.pos[1] - q.start[1]] }),
    check: (q, v) => v[0] === q.target[0] - q.start[0] && v[1] === q.target[1] - q.start[1],
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose: (q, v) => (PK.modes.slide.check(q, v) ? '' : `你把${q.name}${offsetText(v)}，还没和虚线完全重合。`),
  };

  // ---------------- figures ----------------
  PK.figures['motion-slide'] = q => svg(slideSvg(q.fig, q.fig.start), 'motion-board');

  // rotation of a cell about the grid point O = (0, 0), through its centre; y goes down, so 顺时针 maps right to down
  const TURN = {
    cw90: ([x, y]) => [-y, x],
    ccw90: ([x, y]) => [y, -x],
    r180: ([x, y]) => [-x, -y],
    flip: ([x, y]) => [-x, y],
  };
  const image = (shape, kind) => shape.map(([x, y]) => {
    const [cx, cy] = TURN[kind]([x + 0.5, y + 0.5]);
    return [cx - 0.5, cy - 0.5];
  });
  PK.motionImage = image;
  function turnSvg(cells, R, label, ghost) {
    let body = gridLines(2 * R, 2 * R);
    const sh = c => [c[0] + R, c[1] + R];
    if (ghost) body += ghost.map(c => outline(sh(c), '#c7cfc9', '3 3')).join('');
    body += cells.map(c => cell(sh(c), FILL)).join('');
    // put the O label in a corner next to O that no cell (or ghost) covers
    const used = new Set(cells.concat(ghost || []).map(c => c.join(',')));
    const spots = [[-1, 0, -17, 18], [0, 0, 5, 18], [-1, -1, -17, -6], [0, -1, 5, -6]];
    const [, , lx, ly] = spots.find(([x, y]) => !used.has(x + ',' + y)) ||
      spots.find(([x, y]) => !cells.some(c => c[0] === x && c[1] === y)) || spots[0];
    body += `<circle cx="${R * S}" cy="${R * S}" r="5" fill="${AXIS}"/><text x="${R * S + lx}" y="${R * S + ly}" font-size="17" font-weight="700" fill="${AXIS}">O</text>`;
    return `<svg viewBox="-4 -4 ${2 * R * S + 8} ${2 * R * S + 8}" role="img" aria-label="${label}">${body}</svg>`;
  }
  PK.figures['motion-rotate'] = q => {
    const f = q.fig, R = f.r || 3;
    const box = el('div', 'motion-rotate');
    const main = el('div', 'motion-turn-main');
    main.append(svg(turnSvg(f.shape, R, '原来的图形和旋转中心 O'), 'motion-board small'), el('p', 'motion-caption', '原来的图形'));
    box.append(main);
    const row = el('div', 'motion-cands');
    f.cands.forEach((kind, i) => {
      const card = el('div', 'motion-cand');
      card.append(svg(turnSvg(image(f.shape, kind), R, '图形' + 'ABCD'[i], f.shape), 'motion-board small'), el('p', 'motion-caption', 'ABCD'[i]));
      row.append(card);
    });
    box.append(row);
    return box;
  };

  const SHAPES = {
    正方形: '<rect x="40" y="20" width="120" height="120" />',
    长方形: '<rect x="15" y="40" width="170" height="90" />',
    等边三角形: '<polygon points="100,18 172,142 28,142" />',
    等腰三角形: '<polygon points="100,12 150,148 50,148" />',
    圆: '<circle cx="100" cy="80" r="64" />',
    半圆: '<path d="M30 120A70 70 0 0 1 170 120Z" />',
    平行四边形: '<polygon points="55,30 185,30 145,130 15,130" />',
    等腰梯形: '<polygon points="60,30 140,30 185,130 15,130" />',
    直角梯形: '<polygon points="30,30 120,30 175,130 30,130" />',
    正五边形: '<polygon points="100,14 166,62 141,140 59,140 34,62" />',
    正六边形: '<polygon points="60,12 140,12 180,80 140,148 60,148 20,80" />',
    五角星: '<polygon points="100,10 117,60 170,60 127,91 143,142 100,111 57,142 73,91 30,60 83,60" />',
    任意三角形: '<polygon points="40,140 175,140 70,25" />',
    任意梯形: '<polygon points="45,30 125,30 185,130 20,130" />',
  };
  PK.figures['motion-shape'] = q => svg(`<svg viewBox="0 0 200 160" role="img" aria-label="${q.fig.name}"><g fill="#e6f0f8" stroke="${INK}" stroke-width="3" stroke-linejoin="round">${SHAPES[q.fig.name]}</g></svg>`, 'motion-board shape');

  PK.figures['motion-dist'] = q => {
    const f = q.fig, cols = 2 * f.half, rows = 4;
    let body = gridLines(cols, rows);
    const ax = f.half * S;
    body += `<path d="M${ax} -6V${rows * S + 6}" stroke="${AXIS}" stroke-width="3" stroke-dasharray="9 6"/>`;
    const px = f.side === 'left' ? ax - f.d * S : ax + f.d * S, py = 2 * S;
    body += `<circle cx="${px}" cy="${py}" r="7" fill="${FILL}" stroke="${INK}" stroke-width="2"/><text x="${px - 6}" y="${py - 12}" font-size="18" font-weight="700" fill="${INK}">A</text>`;
    return svg(`<svg viewBox="-8 -8 ${cols * S + 16} ${rows * S + 16}" role="img" aria-label="点 A 和对称轴">${body}</svg>`, 'motion-board');
  };
})();
