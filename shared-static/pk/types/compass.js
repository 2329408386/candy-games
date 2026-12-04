// 方向小向导 (二年级上册·校园小导游：认识东、南、西、北). Mode "place": put each building of q.items on the map
// so that every clue "a 紧挨着在 b 的 dir 面" holds; q.answer holds the cells [[r, c], ...] in q.items order.
// q.map = {rows, cols, north: up|right|down|left (where the 北 arrow points on screen), spots: [{name, icon, r, c}]}.
// Figures: "compass-map" (q.map, a picture) and "compass-sign" (q.sign: {up, right, down, left} labels, "?" or "").
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const DIRS = ['北', '东', '南', '西'];
  const SCREEN = ['up', 'right', 'down', 'left'];
  const STEP = { up: [-1, 0], right: [0, 1], down: [1, 0], left: [0, -1] };
  const SIDE = { up: '上', right: '右', down: '下', left: '左' };
  const screenOf = (d, north) => SCREEN[(SCREEN.index(north) + DIRS.indexOf(d)) % 4];
  const dirOfScreen = (s, north) => DIRS[(SCREEN.indexOf(s) - SCREEN.indexOf(north) + 4) % 4];

  // The 方向标: an arrow labelled 北 pointing `north`; full adds the other three letters.
  function roseSvg(north, full) {
    const c = 40, ang = { up: 0, right: 90, down: 180, left: 270 }[north];
    const pos = s => ({ up: [c, 13], right: [c + 29, c + 5], down: [c, c + 34], left: [c - 29, c + 5] }[s]);
    const n = pos(north);
    let labels = `<text x="${n[0]}" y="${n[1]}" text-anchor="middle" font-size="15" font-weight="700" fill="#c0392b">北</text>`;
    if (full) for (const d of ['东', '南', '西']) {
      const p = pos(screenOf(d, north));
      labels += `<text x="${p[0]}" y="${p[1]}" text-anchor="middle" font-size="13" fill="#3d4d45">${d}</text>`;
    }
    return `<svg viewBox="0 0 80 80" role="img" aria-label="方向标：北指向${SIDE[north]}边">` +
      `<circle cx="${c}" cy="${c}" r="20" fill="#fffdf6" stroke="#b9c5b0" stroke-width="1.5"/>` +
      `<g transform="rotate(${ang} ${c} ${c})"><path d="M${c} ${c - 18} L${c + 6} ${c} L${c - 6} ${c} Z" fill="#c0392b"/>` +
      `<path d="M${c} ${c + 18} L${c + 6} ${c} L${c - 6} ${c} Z" fill="#9aa69e"/></g>${labels}</svg>`;
  }

  function cellBody(spot, extra = '') {
    const b = el('span', 'compass-cell-body' + extra);
    b.append(el('span', 'compass-icon', spot.icon), el('span', 'compass-name', spot.name));
    return b;
  }

  // The grid of cells. cellFor(r, c) returns the element for one cell.
  function mapBox(q, cellFor) {
    const m = q.map;
    const box = el('div', 'compass-map');
    const head = el('div', 'compass-map-head');
    head.append(el('span', 'compass-map-title', '校园平面图'), svg(roseSvg(m.north, false), 'compass-rose'));
    const grid = el('div', 'compass-grid');
    grid.style.gridTemplateColumns = `repeat(${m.cols}, 1fr)`;
    for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) grid.append(cellFor(r, c));
    box.append(head, grid);
    return box;
  }
  const spotAt = (q, r, c) => q.map.spots.find(s => s.r === r && s.c === c);
  const cellIndex = (q, r, c) => r * q.map.cols + c;

  function why(q, value) {
    const hint = q.map.north === 'up' ? '地图是上北下南、左西右东。' : `方向标上“北”指向${SIDE[q.map.north]}边，按顺时针是北、东、南、西。`;
    const pos = {};
    q.map.spots.forEach(s => (pos[s.name] = [s.r, s.c]));
    q.items.forEach((it, i) => (pos[it.name] = q.answer[i]));
    for (const cl of q.clues) {
      const i = q.items.findIndex(it => it.name === cl.a);
      const want = cellIndex(q, ...q.answer[i]);
      if (value[i] === want) continue;
      const r = Math.floor(value[i] / q.map.cols), c = value[i] % q.map.cols, ref = pos[cl.b];
      const other = q.items.findIndex((it, j) => j !== i && cellIndex(q, ...q.answer[j]) === value[i]);
      const dr = r - ref[0], dc = c - ref[1];
      const s = SCREEN.find(k => STEP[k][0] === dr && STEP[k][1] === dc);
      if (s) return `${cl.a}要放在${cl.b}的${cl.dir}面，你放到了${dirOfScreen(s, q.map.north)}面。${hint}`;
      if (other >= 0) return `${cl.a}和${q.items[other].name}的位置放反了。${hint}`;
      return `${cl.a}要紧挨着放在${cl.b}的${cl.dir}面。${hint}`;
    }
    return '';
  }

  PK.modes.place = {
    init: q => ({ at: q.items.map(() => -1), sel: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-compass-place');
      wrap.append(el('p', 'prompt', q.prompt));
      const list = el('ol', 'compass-clues');
      for (const cl of q.clues) list.append(el('li', '', `${cl.a}在${cl.b}的${cl.dir}面。`));
      wrap.append(list);
      const want = ctx.result ? q.answer.map(([r, c]) => cellIndex(q, r, c)) : null;
      wrap.append(mapBox(q, (r, c) => {
        const fixed = spotAt(q, r, c), idx = cellIndex(q, r, c);
        if (fixed) {
          const d = el('div', 'compass-cell fixed');
          d.append(cellBody(fixed));
          return d;
        }
        const placed = a.at.indexOf(idx);
        let cls = 'compass-cell';
        if (placed >= 0) cls += ' placed' + (want ? (want[placed] === idx ? ' right' : ' wrong') : '');
        const b = button('', () => ctx.change(s => {
          const here = s.at.indexOf(idx);
          if (here >= 0) {
            s.at[here] = -1;
            s.sel = here;
            return;
          }
          if (s.sel < 0) return;
          s.at[s.sel] = idx;
          const next = s.at.indexOf(-1);
          s.sel = next;
        }), cls);
        if (placed >= 0) b.append(cellBody(q.items[placed]));
        else if (want && want.includes(idx)) {
          b.classList.add('ghost');
          b.append(cellBody(q.items[want.indexOf(idx)], ' faint'));
        }
        b.setAttribute('aria-label', `第${r + 1}行第${c + 1}列` + (placed >= 0 ? `，放着${q.items[placed].name}` : '，空地'));
        b.disabled = ctx.locked;
        return b;
      }));
      const chips = el('div', 'compass-chips');
      q.items.forEach((it, i) => {
        const done = a.at[i] >= 0;
        const chip = button('', () => ctx.change(s => (s.sel = i)), 'compass-chip' + (a.sel === i && !ctx.locked ? ' active' : '') + (done ? ' done' : ''));
        chip.append(el('span', 'compass-icon', it.icon), el('span', 'compass-name', it.name + (done ? ' ✓' : '')));
        chip.disabled = ctx.locked;
        chips.append(chip);
      });
      wrap.append(chips);
      if (!ctx.locked) {
        const sel = a.sel >= 0 ? q.items[a.sel] : null;
        wrap.append(el('p', 'compass-hint', sel ? `现在放：${sel.icon} ${sel.name}。点地图上的空格子；点放好的建筑可以拿起来。` : '都放好了。点放好的建筑可以拿起来重放。'));
      }
      return wrap;
    },
    value: (q, a) => (a.at.every(v => v >= 0) ? { value: [...a.at] } : { incomplete: '先把每个建筑都放到地图上，再提交。' }),
    check: (q, value) => q.answer.every(([r, c], i) => value[i] === cellIndex(q, r, c)),
    solution: q => q.answerText,
    describe: q => q.prompt + q.clues.map(cl => `${cl.a}在${cl.b}的${cl.dir}面。`).join(''),
    diagnose: (q, value) => why(q, value),
  };

  // ---- figures ----
  PK.figures['compass-map'] = q => mapBox(q, (r, c) => {
    const s = spotAt(q, r, c), d = el('div', 'compass-cell' + (s ? ' fixed' : ' empty'));
    if (s) d.append(cellBody(s));
    return d;
  });

  PK.figures['compass-sign'] = q => {
    const c = 110, L = 74;
    const end = { up: [c, c - L], right: [c + L, c], down: [c, c + L], left: [c - L, c] };
    let arms = '';
    for (const s of SCREEN) {
      const [x, y] = end[s], label = q.sign[s];
      const horiz = s === 'left' || s === 'right';
      const bx = x - (horiz ? 30 : 22), by = y - 18;
      arms += `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="#8a6d45" stroke-width="7" stroke-linecap="round"/>`;
      arms += `<rect x="${bx}" y="${by}" width="${horiz ? 60 : 44}" height="36" rx="8" fill="${label === '?' ? '#fff3cf' : '#fffdf6'}" stroke="#8a6d45" stroke-width="2"/>`;
      if (label) arms += `<text x="${bx + (horiz ? 30 : 22)}" y="${by + 26}" text-anchor="middle" font-size="22" font-weight="700" fill="${label === '?' ? '#c0392b' : '#2f3a35'}">${label}</text>`;
    }
    const box = el('div', 'compass-figure');
    box.append(svg(`<svg viewBox="0 0 220 220" role="img" aria-label="方向牌">${arms}<circle cx="${c}" cy="${c}" r="10" fill="#8a6d45"/></svg>`, 'compass-sign'));
    return box;
  };
})();
