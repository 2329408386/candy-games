// 图形大变身 (二年级下册·图形大变身（二）：校园一角、小蜗牛慢慢爬、蜗牛的家). Every picture is SVG drawn here.
// A solid q.solid is {k: cuboid (w, d, h) | cube (a) | cyl (r, h) | ball (r), name, c colour, deco}; sizes are in
// grid units. Boxes are drawn 斜二测 (the front face true, the top and right faces slanted). Its flat faces: a cube 6
// squares; a cuboid front/back w×h, top/bottom w×d, left/right d×h (a face with equal sides is a square, and in this
// game a square is not counted as a 长方形); a cylinder 2 circles (its curved side is not a flat face); a ball none.
// Mode "foldshapestamp" 印一印: q.prints are shapes {s: sq | rect | circle | tri, w, h | r} printed on paper; tap all
// the ones the solid's faces can stamp; value = the sorted tapped indexes; right when they are q.answer.
// Mode "foldshapeopen" 拆一拆: the box (q.opened: nolid = no top, tube = no top and bottom) or can comes apart into
// flat pieces; count them with ＋／－ per shape; value {sq, rect, circle, tri}; right when it equals q.pieces (a can:
// 2 circles and its side unrolled into 1 rectangle). tools/banks.py (check_foldshape) recomputes both.
// Figures: foldshape-solid (q.solid, q.face shaded: front | top | side), foldshape-row (q.items lettered A—D),
// foldshape-mix (q.items: solids and flat shapes mixed on a mat), foldshape-paper (q.paper {parts: widths between
// the dashed fold lines, len, act: roll | fold}), foldshape-papers (q.papers lettered).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const SOLID = { cuboid: '长方体', cube: '正方体', cyl: '圆柱', ball: '球' };
  const FLAT = { sq: '正方形', rect: '长方形', circle: '圆', tri: '三角形' };
  const LINE = '#3d3427';
  const INK = '#ef5a8c';
  const fix = n => Math.round(n * 10) / 10;

  function mix(hex, to, t) {
    const n = parseInt(hex.slice(1), 16), m = parseInt(to.slice(1), 16);
    const ch = s => Math.round(((n >> s) & 255) * (1 - t) + ((m >> s) & 255) * t);
    return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
  }
  const light = (c, t = 0.4) => mix(c, '#ffffff', t);
  const dark = (c, t = 0.22) => mix(c, '#000000', t);
  const P = pts => pts.map(p => p.map(fix).join(',')).join(' ');

  // ---- faces ----
  const flat = (a, b) => ({ s: a === b ? 'sq' : 'rect', w: Math.max(a, b), h: Math.min(a, b) });
  function faces(s) {
    if (s.k === 'cube') return Array(6).fill({ s: 'sq', w: s.a, h: s.a });
    if (s.k === 'cuboid') {
      const f = [flat(s.w, s.h), flat(s.w, s.d), flat(s.d, s.h)];
      return [f[0], f[0], f[1], f[1], f[2], f[2]];
    }
    if (s.k === 'cyl') return [{ s: 'circle', r: s.r }, { s: 'circle', r: s.r }];
    return [];
  }
  function pieces(s, opened) {
    if (s.k === 'cyl') return [{ s: 'circle', r: s.r }, { s: 'rect', w: fix(2 * Math.PI * s.r), h: s.h }, { s: 'circle', r: s.r }];
    const all = [...faces(s)];
    const top = s.k === 'cube' ? { s: 'sq', w: s.a, h: s.a } : flat(s.w, s.d);
    const drop = { nolid: 1, tube: 2 }[opened] || 0;
    for (let i = 0; i < drop; i++) all.splice(all.findIndex(f => f.s === top.s && f.w === top.w && f.h === top.h), 1);
    return all;
  }
  const countOf = list => ({ sq: 0, rect: 0, circle: 0, tri: 0, ...list.reduce((m, f) => ((m[f.s] = (m[f.s] || 0) + 1), m), {}) });
  const printOk = (p, fs) => fs.some(f => f.s === p.s && (p.s === 'circle' ? f.r === p.r : f.w === Math.max(p.w, p.h) && f.h === Math.min(p.w, p.h)));

  // ---- drawing solids: {w, h, body} with (0,0) at the top-left ----
  function boxShape(s, face, opened, u) {
    const [W0, D0, H0] = s.k === 'cube' ? [s.a, s.a, s.a] : [s.w, s.d, s.h];
    const w = W0 * u, h = H0 * u, dx = D0 * u * 0.5, dy = D0 * u * 0.4, c = s.c || '#7fb2e5';
    const st = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;
    const front = [[0, dy], [w, dy], [w, dy + h], [0, dy + h]];
    const top = [[0, dy], [dx, 0], [w + dx, 0], [w, dy]];
    const side = [[w, dy], [w + dx, 0], [w + dx, h], [w, dy + h]];
    const fill = (name, base) => (face === name ? INK : base);
    let body = '';
    if (opened) {
      // an open top: the dark inside shows through
      body += `<polygon points="${P(top)}" fill="${dark(c, 0.5)}" ${st}/>`;
    } else body += `<polygon points="${P(top)}" fill="${fill('top', light(c))}" ${st}/>`;
    body += `<polygon points="${P(front)}" fill="${fill('front', c)}" ${st}/>`;
    body += `<polygon points="${P(side)}" fill="${fill('side', dark(c))}" ${st}/>`;
    if (opened === 'tube') body += `<text x="${fix(w / 2)}" y="${fix(dy + h + 14)}" font-size="10" text-anchor="middle" fill="#6a5a40">下面也是空的</text>`;
    const deco = s.deco;
    if (deco === 'grid') {
      for (let k = 1; k < 3; k++) {
        const t = k / 3;
        body += `<path d="M${fix(w * t)} ${fix(dy)}V${fix(dy + h)}M0 ${fix(dy + h * t)}H${fix(w)}" stroke="${LINE}" stroke-width="1.1"/>`;
        body += `<path d="M${fix(t * dx)} ${fix(dy - t * dy)}H${fix(w + t * dx)}M${fix(w * t)} ${fix(dy)}L${fix(w * t + dx)} 0" stroke="${LINE}" stroke-width="1.1"/>`;
        body += `<path d="M${fix(w + t * dx)} ${fix(dy - t * dy)}V${fix(dy - t * dy + h)}M${fix(w)} ${fix(dy + h * t)}L${fix(w + dx)} ${fix(h * t)}" stroke="${LINE}" stroke-width="1.1"/>`;
      }
    } else if (deco === 'dice') {
      const dot = (x, y) => `<circle cx="${fix(x)}" cy="${fix(y)}" r="${fix(u * 0.16)}" fill="#e2574c"/>`;
      body += dot(w * 0.27, dy + h * 0.27) + dot(w * 0.5, dy + h * 0.5) + dot(w * 0.73, dy + h * 0.73);
      body += `<circle cx="${fix(w / 2 + dx / 2)}" cy="${fix(dy / 2)}" r="${fix(u * 0.13)}" fill="#333"/>`;
    } else if (deco === 'ribbon') {
      body += `<rect x="${fix(w / 2 - 3)}" y="${fix(dy)}" width="6" height="${fix(h)}" fill="#f2c230"/>`;
      body += `<polygon points="${P([[w / 2 - 3, dy], [w / 2 - 3 + dx, 0], [w / 2 + 3 + dx, 0], [w / 2 + 3, dy]])}" fill="#f2c230"/>`;
    }
    return { w: w + dx, h: h + dy + (opened === 'tube' ? 16 : 0), body };
  }
  function cylShape(s, face, u) {
    const w = 2 * s.r * u, h = s.h * u, ry = w * 0.18, c = s.c || '#8fcf8a';
    const st = `stroke="${LINE}" stroke-width="1.6"`;
    const y0 = ry, y1 = ry + h;
    let body = `<path d="M0 ${fix(y0)}V${fix(y1)}A${fix(w / 2)} ${fix(ry)} 0 0 0 ${fix(w)} ${fix(y1)}V${fix(y0)}Z" fill="${c}" ${st}/>`;
    body += `<path d="M${fix(w * 0.72)} ${fix(y0 + ry * 0.9)}V${fix(y1 + ry * 0.85)}A${fix(w / 2)} ${fix(ry)} 0 0 0 ${fix(w)} ${fix(y1)}V${fix(y0)}Z" fill="${dark(c, 0.14)}" opacity="0.7"/>`;
    if (s.deco === 'label' || s.deco === 'band') {
      const a = y0 + h * 0.3, b = y0 + h * 0.65;
      body += `<path d="M0 ${fix(a)}V${fix(b)}A${fix(w / 2)} ${fix(ry)} 0 0 0 ${fix(w)} ${fix(b)}V${fix(a)}A${fix(w / 2)} ${fix(ry)} 0 0 1 0 ${fix(a)}Z" fill="${s.deco === 'band' ? '#ffffff' : '#f3e3b5'}" opacity="0.85"/>`;
    }
    body += `<ellipse cx="${fix(w / 2)}" cy="${fix(y0)}" rx="${fix(w / 2)}" ry="${fix(ry)}" fill="${face === 'top' ? INK : light(c)}" ${st}/>`;
    if (s.deco === 'cap') body += `<path d="M0 ${fix(y0 + h * 0.25)}A${fix(w / 2)} ${fix(ry)} 0 0 0 ${fix(w)} ${fix(y0 + h * 0.25)}" fill="none" stroke="#f2c230" stroke-width="3"/>`;
    return { w, h: y1 + ry, body };
  }
  function ballShape(s, u) {
    const r = s.r * u, c = s.c || '#f08a3c';
    let body = `<circle cx="${fix(r)}" cy="${fix(r)}" r="${fix(r - 0.8)}" fill="${c}" stroke="${LINE}" stroke-width="1.6"/>`;
    if (s.deco === 'lines') body += `<path d="M${fix(r)} 1V${fix(2 * r - 1)}M1 ${fix(r)}H${fix(2 * r - 1)}M${fix(r * 0.32)} ${fix(r * 0.3)}Q${fix(r * 0.85)} ${fix(r)} ${fix(r * 0.32)} ${fix(r * 1.7)}M${fix(r * 1.68)} ${fix(r * 0.3)}Q${fix(r * 1.15)} ${fix(r)} ${fix(r * 1.68)} ${fix(r * 1.7)}" fill="none" stroke="${LINE}" stroke-width="1.3"/>`;
    if (s.deco === 'stripe') body += `<path d="M${fix(r * 0.08)} ${fix(r * 0.8)}Q${fix(r)} ${fix(r * 1.15)} ${fix(r * 1.92)} ${fix(r * 0.8)}L${fix(r * 1.95)} ${fix(r * 1.2)}Q${fix(r)} ${fix(r * 1.55)} ${fix(r * 0.05)} ${fix(r * 1.2)}Z" fill="#ffffff" opacity="0.8"/>`;
    body += `<ellipse cx="${fix(r * 0.68)}" cy="${fix(r * 0.62)}" rx="${fix(r * 0.28)}" ry="${fix(r * 0.18)}" transform="rotate(-35 ${fix(r * 0.68)} ${fix(r * 0.62)})" fill="#ffffff" opacity="0.6"/>`;
    return { w: 2 * r, h: 2 * r, body };
  }
  function flatShape(p, u) {
    const c = p.c || '#9cc7ea', st = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;
    if (p.s === 'circle' || p.k === 'circle') {
      const r = p.r * u;
      return { w: 2 * r, h: 2 * r, body: `<circle cx="${fix(r)}" cy="${fix(r)}" r="${fix(r - 0.8)}" fill="${c}" ${st}/>` };
    }
    const w = p.w * u, h = p.h * u;
    if (p.s === 'tri' || p.k === 'tri') {
      const pts = p.turn ? [[0, 0], [w, h / 2], [0, h]] : [[w / 2, 0], [w, h], [0, h]];
      return { w, h, body: `<polygon points="${P(pts)}" fill="${c}" ${st}/>` };
    }
    return { w, h, body: `<rect x="0" y="0" width="${fix(w)}" height="${fix(h)}" fill="${c}" ${st}/>` };
  }
  function shapeOf(it, u, face, opened) {
    const k = it.k || it.s;
    if (k === 'cuboid' || k === 'cube') return boxShape(it, face, opened, u);
    if (k === 'cyl') return cylShape(it, face, u);
    if (k === 'ball') return ballShape(it, u);
    return flatShape(it, u);
  }
  // A picture at a fixed scale (rem per drawing unit), so sizes compare across pictures.
  function picture(it, { u = 16, scale = 0.0625, face, opened, cls = 'foldshape-pic' } = {}) {
    const d = shapeOf(it, u, face, opened), pad = 3;
    const box = svg(`<svg viewBox="${-pad} ${-pad} ${fix(d.w + 2 * pad)} ${fix(d.h + 2 * pad)}" aria-hidden="true">${d.body}</svg>`, cls);
    box.style.width = fix((d.w + 2 * pad) * scale) + 'rem';
    return box;
  }
  function solidCard(s, opts = {}) {
    const card = el('div', 'foldshape-solidcard');
    card.append(picture(s, { scale: 0.085, ...opts }));
    if (s.name) card.append(el('span', 'foldshape-name', s.name));
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', s.name || SOLID[s.k]);
    return card;
  }

  // ---- 印一印 ----
  const stampWhy = (q, p, wanted) => {
    const s = q.solid, n = s.name;
    if (wanted) return { sq: `${n}有四条边一样长的面，也能印出正方形`, rect: `${n}有长方形的面，也要点`, circle: `${n}上下两个面是圆，也要点` }[p.s];
    if (p.s === 'tri') return `${n}没有三角形的面`;
    if (s.k === 'cyl') return `${n}平平的面只有圆，印不出${FLAT[p.s]}`;
    if (p.s === 'circle') return `${n}的面都有直直的边，印不出圆`;
    if (p.s === 'rect') return `${n}是正方体，每个面都是正方形，印不出长方形`;
    return `${n}的面四条边不一样长，印不出正方形`;
  };
  PK.modes.foldshapestamp = {
    init: () => ({ marked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-foldshape');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'foldshape-stamp');
      row.append(solidCard(q.solid));
      const grid = el('div', 'foldshape-prints');
      q.prints.forEach((p, i) => {
        const on = a.marked.includes(i), want = q.answer.includes(i);
        let cls = 'foldshape-print' + (on ? ' marked' : '');
        if (ctx.result) cls += on ? (want ? ' right' : ' wrong') : want ? ' missed' : '';
        const b = button('', () => ctx.change(s => (s.marked = on ? s.marked.filter(j => j !== i) : [...s.marked, i].sort((x, y) => x - y))), cls);
        b.append(picture({ ...p, c: INK }, { u: 12, scale: 0.1 }));
        if (ctx.result) b.append(el('span', 'foldshape-print-name', FLAT[p.s]));
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', `印出的图形 ${i + 1}${on ? '，已选' : ''}`);
        b.disabled = ctx.locked;
        grid.append(b);
      });
      row.append(grid);
      wrap.append(row);
      if (!ctx.locked) wrap.append(el('p', 'foldshape-hint', a.marked.length ? `选了 ${a.marked.length} 个，再点一下可以不选。` : '想一想它的每个面，点出能印出来的图形。'));
      return wrap;
    },
    value: (q, a) => (a.marked.length ? { value: [...a.marked] } : { incomplete: '先点出能印出来的图形，再提交。' }),
    check: (q, v) => Array.isArray(v) && v.length === q.answer.length && v.every((x, i) => x === q.answer[i]),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.prints.map(p => FLAT[p.s]).join('、')}）`,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const extra = v.filter(i => !q.answer.includes(i)).map(i => stampWhy(q, q.prints[i], false));
      const missed = q.answer.filter(i => !v.includes(i)).map(i => stampWhy(q, q.prints[i], true));
      const all = [...new Set([...extra, ...missed])];
      return all.length ? all.slice(0, 2).join('；') + '。' : '';
    },
  };

  // ---- 拆一拆 ----
  const KEYS = ['sq', 'rect', 'circle', 'tri'];
  const ICON = { sq: { s: 'sq', w: 1.6, h: 1.6 }, rect: { s: 'rect', w: 2.4, h: 1.4 }, circle: { s: 'circle', r: 0.85 }, tri: { s: 'tri', w: 1.9, h: 1.6 } };
  PK.modes.foldshapeopen = {
    init: () => ({ n: { sq: 0, rect: 0, circle: 0, tri: 0 } }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-foldshape');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'foldshape-open');
      row.append(solidCard(q.solid, { opened: q.opened }));
      const list = el('div', 'foldshape-counters');
      for (const k of KEYS) {
        let cls = 'foldshape-counter';
        if (ctx.result) cls += a.n[k] === q.pieces[k] ? ' right' : ' wrong';
        const line = el('div', cls);
        const icon = el('span', 'foldshape-icon');
        icon.append(picture({ ...ICON[k], c: '#9cc7ea' }, { u: 12, scale: 0.075 }));
        line.append(icon, el('span', 'foldshape-cname', FLAT[k]));
        const minus = button('－', () => ctx.change(s => (s.n[k] = Math.max(0, s.n[k] - 1))), 'foldshape-step');
        minus.disabled = ctx.locked || !a.n[k];
        minus.setAttribute('aria-label', `${FLAT[k]}减 1`);
        const plus = button('＋', () => ctx.change(s => (s.n[k] = Math.min(9, s.n[k] + 1))), 'foldshape-step');
        plus.disabled = ctx.locked;
        plus.setAttribute('aria-label', `${FLAT[k]}加 1`);
        line.append(minus, el('b', 'foldshape-num', String(a.n[k])), plus);
        if (ctx.result && a.n[k] !== q.pieces[k]) line.append(el('span', 'foldshape-real', `应是 ${q.pieces[k]}`));
        list.append(line);
      }
      row.append(list);
      wrap.append(row);
      if (ctx.result) {
        const out = el('div', 'foldshape-pieces');
        out.append(el('span', 'foldshape-pieces-title', '拆开后：'));
        const tray = el('div', 'foldshape-tray');
        for (const p of pieces(q.solid, q.opened)) tray.append(picture({ ...p, c: q.solid.c || '#9cc7ea' }, { u: 10, scale: 0.075 }));
        out.append(tray);
        wrap.append(out);
      } else wrap.append(el('p', 'foldshape-hint', `一共数了 ${KEYS.reduce((t, k) => t + a.n[k], 0)} 块。`));
      return wrap;
    },
    value: (q, a) => (KEYS.some(k => a.n[k]) ? { value: { ...a.n } } : { incomplete: '先按＋数一数拆开后的图形，再提交。' }),
    check: (q, v) => !!v && KEYS.every(k => v[k] === q.pieces[k]),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const want = q.pieces, n = q.solid.name;
      const total = KEYS.reduce((t, k) => t + want[k], 0), got = KEYS.reduce((t, k) => t + (v[k] || 0), 0);
      if (v.tri) return `${n}的面里没有三角形。`;
      if (q.solid.k === 'cyl') return `${n}是圆柱形的：上下两个盖是圆，侧面剪开展平是 1 个长方形。`;
      if (got !== total) {
        const why = q.opened === 'nolid' ? '没有盖，6 个面少了 1 个' : q.opened === 'tube' ? '上下两头是空的，只有 4 个面' : '前后、上下、左右一共 6 个面';
        return `${n}${why}，拆开是 ${total} 块，你数了 ${got} 块。`;
      }
      if (v.circle) return `${n}的面都有直直的边，没有圆。`;
      return `块数对了，再看看哪些面四条边一样长：正方形 ${want.sq} 个，长方形 ${want.rect} 个。`;
    },
  };

  // ---- figures ----
  PK.figures['foldshape-solid'] = q => {
    const box = el('div', 'foldshape-fig');
    box.append(solidCard(q.solid, { face: q.face, opened: q.opened, u: 18, scale: 0.09 }));
    return box;
  };
  PK.figures['foldshape-row'] = q => {
    const row = el('div', 'foldshape-row');
    q.items.forEach((it, i) => {
      const cell = el('div', 'foldshape-cell');
      const pic = el('div', 'foldshape-cell-pic');
      pic.append(picture(it, { u: 14, scale: 0.075 }));
      cell.append(pic, el('b', 'foldshape-letter', 'ABCD'[i]));
      row.append(cell);
    });
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', '四个图形，下面标着 A、B、C、D');
    return row;
  };
  PK.figures['foldshape-mix'] = q => {
    const mat = el('div', 'foldshape-mat');
    q.items.forEach(it => mat.append(picture(it, { u: 13, scale: 0.08 })));
    mat.setAttribute('role', 'img');
    mat.setAttribute('aria-label', `${q.items.length} 个图形`);
    return mat;
  };
  function paperSvg(paper, u = 11) {
    const W = paper.parts.reduce((a, b) => a + b, 0) * u, H = paper.len * u, top = paper.act ? 22 : 3;
    let out = `<rect x="0" y="${top}" width="${W}" height="${H}" fill="#fff8e8" stroke="${LINE}" stroke-width="1.6"/>`;
    for (let x = u; x < W - 0.1; x += u) out += `<path d="M${fix(x)} ${top}V${top + H}" stroke="#eadbb8" stroke-width="0.8"/>`;
    for (let y = u; y < H - 0.1; y += u) out += `<path d="M0 ${fix(top + y)}H${W}" stroke="#eadbb8" stroke-width="0.8"/>`;
    let x = 0;
    paper.parts.slice(0, -1).forEach(p => {
      x += p * u;
      out += `<path d="M${fix(x)} ${top}V${top + H}" stroke="#d2462f" stroke-width="1.8" stroke-dasharray="5 3"/>`;
    });
    if (paper.act === 'roll') {
      out += `<path d="M${fix(W * 0.62)} 17Q${fix(W * 0.76)} 2 ${fix(W * 0.9)} 17" fill="none" stroke="#2f6f9f" stroke-width="2"/><path d="M${fix(W * 0.9 - 7)} 14L${fix(W * 0.9)} 17L${fix(W * 0.9 - 1)} 9" fill="none" stroke="#2f6f9f" stroke-width="2"/>`;
      out += `<text x="${fix(W * 0.38)}" y="15" font-size="11" text-anchor="middle" fill="#2f6f9f" font-weight="700">卷一卷</text>`;
    } else if (paper.act === 'fold') {
      out += `<text x="${fix(W / 2)}" y="15" font-size="11" text-anchor="middle" fill="#d2462f" font-weight="700">沿虚线折一折</text>`;
    }
    return { svg: `<svg viewBox="-2 0 ${W + 4} ${top + H + 3}" role="img" aria-label="一张长方形纸">${out}</svg>`, W };
  }
  PK.figures['foldshape-paper'] = q => {
    const box = el('div', 'foldshape-fig');
    const { svg: s, W } = paperSvg(q.paper);
    const pic = svg(s, 'foldshape-paper');
    pic.style.width = fix(((W + 4) / 11) * 1.25) + 'rem';
    box.append(pic);
    return box;
  };
  PK.figures['foldshape-papers'] = q => {
    const row = el('div', 'foldshape-papers');
    q.papers.forEach((p, i) => {
      const cell = el('div', 'foldshape-cell');
      const { svg: s, W } = paperSvg({ ...p, act: null }, 8);
      const pic = svg(s, 'foldshape-paper');
      pic.style.width = fix(((W + 4) / 8) * 1.05) + 'rem';
      cell.append(el('b', 'foldshape-letter', 'ABCD'[i]), pic);
      row.append(cell);
    });
    return row;
  };
})();
