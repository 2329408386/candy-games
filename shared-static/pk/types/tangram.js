// 七巧板拼拼看 (一年级下册·认识平面图形). Every flat shape is SVG: {s: tri | sq | rect | para | circle, pts: [[x, y]…]
// (circle: [[cx, cy]] and r), c: colour, name} in the question's viewBox (q.box / q.fig.box, [w, h]).
// Mode "pieces": tap shapes in one picture (a 七巧板, a picture built from shapes, or loose shapes) to mark them, tap
// again to unmark; q.target {kind: shape (q.target.shape) | biggest | smallest}, q.answer the sorted indexes to mark.
// Figures: "tangram-one" (q.fig.shape, big), "tangram-row" (q.fig.items lettered A—D), "tangram-board" (q.fig.shapes,
// not tappable, for counting), "tangram-grid" (a w×h rectangle on squared paper; q.fig.hide = bottom | right labels the
// opposite side and puts "?" on the asked side), "tangram-solid" (a cuboid/cube/cylinder with one face shaded:
// q.fig.k, dims [w, h, d], face front | top | side).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const NAME = { tri: '三角形', sq: '正方形', rect: '长方形', para: '平行四边形', circle: '圆' };
  const LINE = '#33463a';
  const P = pts => pts.map(p => p.map(v => (+v).toFixed(1)).join(' ')).join(' ');

  function centre(sh) {
    if (sh.s === 'circle') return sh.pts[0];
    const n = sh.pts.length;
    return [sh.pts.reduce((t, p) => t + p[0], 0) / n, sh.pts.reduce((t, p) => t + p[1], 0) / n];
  }
  function area(sh) {
    if (sh.s === 'circle') return Math.PI * sh.r * sh.r;
    const p = sh.pts;
    let t = 0;
    for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; t += p[i][0] * p[j][1] - p[j][0] * p[i][1]; }
    return Math.abs(t) / 2;
  }
  // a 正方形 whose sides are not level: worth saying "斜着放也是正方形"
  const tilted = sh => sh.s === 'sq' && Math.abs(sh.pts[0][1] - sh.pts[1][1]) > 1 && Math.abs(sh.pts[0][0] - sh.pts[1][0]) > 1;

  function shapeTag(sh, extra = '', style = `fill="${sh.c}" stroke="${LINE}" stroke-width="1" stroke-linejoin="round"`) {
    return sh.s === 'circle'
      ? `<circle cx="${sh.pts[0][0]}" cy="${sh.pts[0][1]}" r="${sh.r}" ${style} ${extra}/>`
      : `<polygon points="${P(sh.pts)}" ${style} ${extra}/>`;
  }
  const viewBox = (box, pad = 3) => `${-pad} ${-pad} ${box[0] + 2 * pad} ${box[1] + 2 * pad}`;
  function picture(shapes, box, cls, label) {
    return svg(`<svg viewBox="${viewBox(box)}" role="img" aria-label="${label}">${shapes.map(sh => shapeTag(sh)).join('')}</svg>`, cls);
  }

  const what = t => (t.kind === 'shape' ? NAME[t.shape] : t.kind === 'biggest' ? '最大的' : '最小的');
  function why(q, i, wanted) {
    const sh = q.shapes[i], t = q.target, is = `${sh.name}是${NAME[sh.s]}`;
    if (t.kind !== 'shape') return wanted ? `${sh.name}也是${what(t)}，也要点` : `${sh.name}不是${what(t)}`;
    if (wanted) return tilted(sh) ? `${sh.name}斜着放也是正方形，也要点` : `${is}，也要点`;
    if (sh.s === 'sq' && t.shape === 'rect') return `${is}（4 条边一样长），不算长方形`;
    if (sh.s === 'para' && t.shape === 'rect') return `${is}，它是斜斜的，角不是直直的`;
    return `${is}，不是${NAME[t.shape]}`;
  }

  PK.modes.pieces = {
    init: () => ({ marked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-tangram');
      wrap.append(el('p', 'prompt', q.prompt));
      const body = [], rings = [], badges = [];
      q.shapes.forEach((sh, i) => {
        const on = a.marked.includes(i), want = q.answer.includes(i);
        let state = on ? 'on' : '';
        if (ctx.result) state = on ? (want ? 'right' : 'wrong') : want ? 'missed' : '';
        body.push(shapeTag(sh, `class="tangram-piece" data-i="${i}" role="button" aria-pressed="${on}" aria-label="${sh.name}${on ? '，已点' : ''}"`));
        if (state) {
          // the outline goes on top of every piece, so a neighbour cannot paint over it
          rings.push(shapeTag(sh, `class="tangram-ring ${state}"`, 'fill="none" stroke-linejoin="round"'));
          const [x, y] = centre(sh), r = Math.min(5.5, Math.max(3.6, Math.sqrt(area(sh)) * 0.22)) * (q.box[0] / 100);
          const mark = { on: '✓', right: '✓', wrong: '✗', missed: '!' }[state];
          badges.push(`<g class="tangram-badge ${state}"><circle cx="${x}" cy="${y}" r="${r}"/><text x="${x}" y="${y}" font-size="${r * 1.45}" dy="0.36em" text-anchor="middle">${mark}</text></g>`);
        }
      });
      const pic = svg(`<svg viewBox="${viewBox(q.box)}">${body.join('')}${rings.join('')}${badges.join('')}</svg>`, 'tangram-board tangram-tap' + (ctx.locked ? ' locked' : ''));
      if (!ctx.locked) {
        pic.querySelectorAll('.tangram-piece').forEach(node => node.addEventListener('click', () => {
          const i = Number(node.getAttribute('data-i'));
          ctx.change(s => (s.marked = s.marked.includes(i) ? s.marked.filter(j => j !== i) : [...s.marked, i].sort((x, y) => x - y)));
        }));
      }
      const frame = el('div', 'tangram-frame');
      frame.append(pic);
      wrap.append(frame);
      if (!ctx.locked) wrap.append(el('p', 'tangram-hint', a.marked.length ? `点了 ${a.marked.length} 个。再点一下可以不选。` : '点一点图形，选中的会打上 ✓。'));
      return wrap;
    },
    value: (q, a) => (a.marked.length ? { value: [...a.marked] } : { incomplete: '先点图形，把要找的选出来，再提交。' }),
    check: (q, v) => v.length === q.answer.length && v.every((x, i) => x === q.answer[i]),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.shapes.map(sh => sh.name).join('、')}）`,
    diagnose(q, v) {
      const missed = q.answer.filter(i => !v.includes(i)), extra = v.filter(i => !q.answer.includes(i));
      const all = [...extra.map(i => [why(q, i, false), 'extra']), ...missed.map(i => [why(q, i, true), 'missed'])];
      if (!all.length) return '';
      const rest = all.slice(2), more = [];
      const nx = rest.filter(r => r[1] === 'extra').length, nm = rest.length - nx;
      if (nx) more.push(`还有 ${nx} 个点错了`);
      if (nm) more.push(`还有 ${nm} 个该点的没点`);
      return [...all.slice(0, 2).map(r => r[0]), ...more].join('；') + '。';
    },
  };

  // ---- figures ----
  PK.figures['tangram-one'] = q => {
    const box = el('div', 'tangram-one');
    box.append(picture([q.fig.shape], q.fig.box, 'tangram-pic', '一个平面图形'));
    return box;
  };
  PK.figures['tangram-row'] = q => {
    const row = el('div', 'tangram-row');
    q.fig.items.forEach((sh, i) => {
      const cell = el('div', 'tangram-cell');
      cell.append(picture([sh], q.fig.box, 'tangram-pic', '图形 ' + 'ABCD'[i]), el('b', 'tangram-letter', 'ABCD'[i]));
      row.append(cell);
    });
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', '四个图形，下面标着 A、B、C、D');
    return row;
  };
  PK.figures['tangram-board'] = q => {
    const frame = el('div', 'tangram-frame');
    frame.append(picture(q.fig.shapes, q.fig.box, 'tangram-board', '用图形拼成的图'));
    return frame;
  };
  PK.figures['tangram-grid'] = q => {
    const { w, h, c, hide } = q.fig, u = 10, cols = w + 2, rows = h + 2, padL = hide === 'right' ? 16 : 0, padR = hide === 'right' ? 12 : 0;
    const top = hide === 'bottom' ? 10 : 0, bottom = hide === 'bottom' ? 10 : 0;
    let s = '';
    for (let x = 0; x <= cols; x++) s += `<line x1="${x * u}" y1="0" x2="${x * u}" y2="${rows * u}"/>`;
    for (let y = 0; y <= rows; y++) s += `<line x1="0" y1="${y * u}" x2="${cols * u}" y2="${y * u}"/>`;
    s = `<g class="tangram-gridlines">${s}</g><rect x="${u}" y="${u}" width="${w * u}" height="${h * u}" fill="${c}" fill-opacity="0.55" stroke="${LINE}" stroke-width="1.6"/>`;
    const lab = (x, y, t, cls = '') => `<text class="tangram-label ${cls}" x="${x}" y="${y}" text-anchor="middle" dy="0.35em">${t}</text>`;
    if (hide === 'bottom') s += lab(u + (w * u) / 2, -top / 2 + 1, `${w} 格`) + lab(u + (w * u) / 2, rows * u + bottom / 2 - 1, '?', 'ask');
    if (hide === 'right') s += lab(-padL / 2, u + (h * u) / 2, `${h} 格`) + lab(cols * u + padR / 2, u + (h * u) / 2, '?', 'ask');
    const W = cols * u + padL + padR, H = rows * u + top + bottom;
    const pic = svg(`<svg viewBox="${-padL - 1} ${-top - 1} ${W + 2} ${H + 2}" role="img" aria-label="方格纸上的图形，长 ${w} 格，宽 ${h} 格">${s}</svg>`, 'tangram-gridpic');
    pic.style.width = Math.min(18, (W + 2) * 0.19).toFixed(2) + 'rem';
    const box = el('div', 'tangram-one');
    box.append(pic);
    return box;
  };
  PK.figures['tangram-solid'] = q => {
    const { k, dims, face, c } = q.fig, grey = '#eef1ea', st = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;
    let s, W, H;
    if (k === 'cyl') {
      const [dia, h] = dims, rx = dia / 2, ry = dia * 0.18;
      s = `<path d="M0 ${ry}L0 ${ry + h}A${rx} ${ry} 0 0 0 ${dia} ${ry + h}L${dia} ${ry}Z" fill="${grey}" ${st}/>`;
      s += `<path d="M0 ${ry + h}A${rx} ${ry} 0 0 1 ${dia} ${ry + h}" fill="none" stroke="${LINE}" stroke-width="1" stroke-dasharray="3 2"/>`;
      s += `<ellipse cx="${rx}" cy="${ry}" rx="${rx}" ry="${ry}" fill="${face === 'top' ? c : grey}" ${st}/>`;
      W = dia; H = h + 2 * ry;
    } else {
      const [w, h, d] = dims, dx = d * 0.5, dy = d * 0.4;
      const front = [[0, dy], [w, dy], [w, dy + h], [0, dy + h]];
      const top = [[0, dy], [dx, 0], [w + dx, 0], [w, dy]];
      const side = [[w, dy], [w + dx, 0], [w + dx, h], [w, dy + h]];
      const f = n => (n === face ? c : grey);
      s = `<polygon points="${P(front)}" fill="${f('front')}" ${st}/><polygon points="${P(top)}" fill="${f('top')}" ${st}/><polygon points="${P(side)}" fill="${f('side')}" ${st}/>`;
      W = w + dx; H = h + dy;
    }
    const pic = svg(`<svg viewBox="-3 -3 ${W + 6} ${H + 6}" role="img" aria-label="一个立体图形，有一个面涂了颜色">${s}</svg>`, 'tangram-pic');
    pic.style.width = ((W + 6) * 0.1).toFixed(2) + 'rem';
    const box = el('div', 'tangram-one');
    box.append(pic);
    return box;
  };
})();
