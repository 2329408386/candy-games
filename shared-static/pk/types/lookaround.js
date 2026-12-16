// 看一看搭一搭 (三年级上册·观察物体：北师大版 我们生活的空间（一），人教版 观察物体). All pictures are SVG drawn here.
// A cube build is a height grid q.shape[d][x] (d=0 the front row, x left→right, 1—2 layers, 2—5 cubes), drawn 斜二测
// (front, top and right faces visible, every stack visible). A view is a list of unit squares [col, row] (row 0 at
// the bottom) shifted to start at 0: 前面 = per column the highest stack; 左面 = per row the highest stack with the
// back row on the left; 右面 = the same with the front row on the left; 上面 = the occupied cells, front row at the
// bottom. tools/banks.py (check_lookaround) computes views the same way.
// Mode "lookaroundgrid" 画一画: tap squares of a 4×3 grid to draw what is seen from q.dir; value = the tapped cells
// [[col, row]…]; right when they are the view (anywhere on the grid: the drawing is shifted to the corner first).
// Mode "lookaroundseat" 谁拍的: a top-down table with an object (q.scene: kind car | mug | pair, face = the side its
// 车头 / 杯把 / 球 points to: N E S W = up right down left of the picture) and four children (q.kids by side), and a
// photo; tap the child who took it; value = the side; right when it is q.answer (the only side that sees q.photo).
// What a child at side P sees: face == P → near (车头, 杯把 in the middle, 球 in front of the box); the opposite side
// → far (车尾, no 杯把, 球 hidden); face on P's left hand → left; else right.
// Figures: lookaround-build (q.shape, lettered view pictures q.pics), lookaround-object (q.obj box/cube/can/ball,
// lettered q.pics of rects), lookaround-scene (the table scene and lettered photos q.pics), lookaround-boxlook (a box
// seen from four eye positions q.pics: f ft fs fts), lookaround-window (q.room: a room seen from above with a window,
// viewers ① ② outside, sight lines of q.room.lines through the window edges).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const DIRS = { front: '前面', left: '左面', right: '右面', top: '上面' };
  const SIDES = { N: '上边', E: '右边', S: '下边', W: '左边' };
  const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
  const LEFT = { S: 'W', N: 'E', W: 'N', E: 'S' };
  const ANGLE = { N: 0, E: 90, S: 180, W: 270 };
  const KID_FACE = { N: '👦', E: '👧', S: '🧒', W: '👱' };
  const SEEN = {
    car: { near: '看到的是车头', far: '看到的是车尾', left: '看到车的侧面，车头朝左', right: '看到车的侧面，车头朝右' },
    mug: { near: '杯把在杯子正中间', far: '看不到杯把', left: '杯把在左边', right: '杯把在右边' },
    pair: { near: '球在盒子前面', far: '球被盒子挡住了，看不到', left: '球在盒子左边', right: '球在盒子右边' },
  };
  const LINE = '#4a3b28';
  const fix = n => Math.round(n * 10) / 10;

  // ---- views ----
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
    } else if (kind === 'left' || kind === 'right') {
      for (let d = 0; d < D; d++) for (let z = 0; z < Math.max(...h[d]); z++) cells.push([kind === 'left' ? D - 1 - d : d, z]);
    } else {
      for (let d = 0; d < D; d++) for (let x = 0; x < W; x++) if (h[d][x]) cells.push([x, d]);
    }
    return norm(cells);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const mirror = cells => norm(cells.map(([c, r]) => [-c, r]));
  const rel = (face, pos) => (face === pos ? 'near' : face === OPP[pos] ? 'far' : face === LEFT[pos] ? 'left' : 'right');

  // ---- cube builds, 斜二测 ----
  function isoSvg(h, labels = true) {
    const D = h.length, W = h[0].length, s = 30, k = s * 0.5, MAXH = 2;
    const padX = labels ? 16 : 4, padT = 4, padB = labels ? 16 : 4;
    const width = W * s + D * k + 2 * padX, height = MAXH * s + D * k + padT + padB;
    const ox = padX, oy = height - padB;
    const P = (x, d, z) => `${fix(ox + x * s + d * k)},${fix(oy - z * s - d * k)}`;
    const quad = (pts, fill) => `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#6b4f24" stroke-width="1.3" stroke-linejoin="round"/>`;
    let out = '';
    for (let d = 0; d < D; d++) for (let x = 0; x < W; x++)
      out += `<polygon points="${[P(x, d, 0), P(x + 1, d, 0), P(x + 1, d + 1, 0), P(x, d + 1, 0)].join(' ')}" fill="#eef3ea" stroke="#c4d2bf" stroke-width="1"/>`;
    for (let d = D - 1; d >= 0; d--) for (let z = 0; z < MAXH; z++) for (let x = 0; x < W; x++) {
      if (h[d][x] <= z) continue;
      out += quad([P(x, d, z), P(x + 1, d, z), P(x + 1, d, z + 1), P(x, d, z + 1)], '#f5c46a');
      out += quad([P(x, d, z + 1), P(x + 1, d, z + 1), P(x + 1, d + 1, z + 1), P(x, d + 1, z + 1)], '#fbe4ad');
      out += quad([P(x + 1, d, z), P(x + 1, d + 1, z), P(x + 1, d + 1, z + 1), P(x + 1, d, z + 1)], '#dc9d45');
    }
    if (labels) {
      const t = (x, y, txt) => `<text x="${fix(x)}" y="${fix(y)}" font-size="11" fill="#7a6a55" text-anchor="middle" font-weight="700">${txt}</text>`;
      out += t(ox + (W * s) / 2, height - 3, '前') + t(7, oy - s * 0.6, '左') + t(width - 7, oy - s * 0.6 - D * k * 0.5, '右');
    }
    return { svg: `<svg viewBox="0 0 ${fix(width)} ${fix(height)}" role="img" aria-label="小正方体搭成的物体">${out}</svg>`, width };
  }
  function buildPic(h, labels = true) {
    const { svg: s, width } = isoSvg(h, labels);
    const box = svg(s, 'lookaround-iso');
    box.style.width = fix((width / 30) * 2) + 'rem';
    return box;
  }
  function viewSvg(cells, label) {
    const s = 20, pad = 3;
    const w = Math.max(1, ...cells.map(c => c[0] + 1)), hgt = Math.max(1, ...cells.map(c => c[1] + 1));
    const W = w * s + 2 * pad, H = hgt * s + 2 * pad;
    const sq = cells.map(([c, r]) => `<rect x="${pad + c * s}" y="${H - pad - (r + 1) * s}" width="${s}" height="${s}" fill="#d7e8f7" stroke="#2f5f86" stroke-width="1.6"/>`).join('');
    const box = svg(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${sq}</svg>`, 'lookaround-view');
    box.style.width = fix((W / 20) * 1.25) + 'rem';
    return box;
  }
  function letteredRow(items, draw) {
    const row = el('div', 'lookaround-pics');
    items.forEach((it, i) => {
      const card = el('div', 'lookaround-card');
      const pic = el('div', 'lookaround-card-pic');
      pic.append(draw(it, '图' + 'ABCD'[i]));
      card.append(pic, el('b', 'lookaround-letter', 'ABCD'[i]));
      row.append(card);
    });
    return row;
  }

  // ---- single objects ----
  function objectSvg(o) {
    const u = 16;
    if (o.k === 'ball') {
      return `<svg viewBox="0 0 70 70" role="img" aria-label="${o.name}"><circle cx="35" cy="35" r="30" fill="#e8734a" stroke="${LINE}" stroke-width="1.8"/>` +
        `<path d="M8 30Q35 44 62 30M35 5Q24 35 35 65" fill="none" stroke="#fff" stroke-width="3" opacity="0.8"/><ellipse cx="24" cy="21" rx="8" ry="5" fill="#fff" opacity="0.6" transform="rotate(-35 24 21)"/></svg>`;
    }
    if (o.k === 'can') {
      return `<svg viewBox="0 0 64 92" role="img" aria-label="${o.name}"><path d="M4 14V80A28 9 0 0 0 60 80V14Z" fill="#4f9b6e" stroke="${LINE}" stroke-width="1.8"/>` +
        `<path d="M4 38V58A28 9 0 0 0 60 58V38A28 9 0 0 1 4 38Z" fill="#f3e3b5"/><ellipse cx="32" cy="14" rx="28" ry="9" fill="#9fd1b2" stroke="${LINE}" stroke-width="1.8"/></svg>`;
    }
    const [w, d, h] = o.k === 'cube' ? [2.4, 2.4, 2.4] : [o.w, o.d, o.h];
    const W = w * u, H = h * u, dx = d * u * 0.45, dy = d * u * 0.4, p = 3;
    const pts = a => a.map(([x, y]) => `${fix(x + p)},${fix(y + p)}`).join(' ');
    const st = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;
    const c = o.k === 'cube' ? ['#f5c46a', '#fbe4ad', '#dc9d45'] : ['#7fb2e5', '#b9d6f2', '#5a8fc4'];
    return `<svg viewBox="0 0 ${fix(W + dx + 2 * p)} ${fix(H + dy + 2 * p)}" role="img" aria-label="${o.name}">` +
      `<polygon points="${pts([[0, dy], [W, dy], [W, dy + H], [0, dy + H]])}" fill="${c[0]}" ${st}/>` +
      `<polygon points="${pts([[0, dy], [dx, 0], [W + dx, 0], [W, dy]])}" fill="${c[1]}" ${st}/>` +
      `<polygon points="${pts([[W, dy], [W + dx, 0], [W + dx, H], [W, dy + H]])}" fill="${c[2]}" ${st}/></svg>`;
  }
  function objectPic(o) {
    const box = svg(objectSvg(o), 'lookaround-obj');
    const vb = objectSvg(o).match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    box.style.width = fix((Number(vb[1]) / 16) * (o.k === 'box' ? 1.05 : 1.2)) + 'rem';
    return box;
  }
  function shapePic(p, label) {
    const u = 12, pad = 3;
    if (p.k === 'circle') {
      const r = 16;
      const b = svg(`<svg viewBox="0 0 ${2 * r + 2 * pad} ${2 * r + 2 * pad}" role="img" aria-label="${label}"><circle cx="${r + pad}" cy="${r + pad}" r="${r}" fill="#d7e8f7" stroke="#2f5f86" stroke-width="1.8"/></svg>`, 'lookaround-view');
      b.style.width = fix(((2 * r + 2 * pad) / 20) * 1.25) + 'rem';
      return b;
    }
    const W = p.w * u + 2 * pad, H = p.h * u + 2 * pad;
    const b = svg(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><rect x="${pad}" y="${pad}" width="${p.w * u}" height="${p.h * u}" fill="#d7e8f7" stroke="#2f5f86" stroke-width="1.8"/></svg>`, 'lookaround-view');
    b.style.width = fix((W / 20) * 1.25) + 'rem';
    return b;
  }

  // ---- the table scene (from above) and the photos ----
  function topObject(kind) {
    if (kind === 'car') {
      return '<rect x="-15" y="-27" width="30" height="54" rx="9" fill="#e2574c" stroke="#4a3b28" stroke-width="1.6"/>' +
        '<rect x="-19" y="-20" width="5" height="10" rx="2" fill="#333"/><rect x="14" y="-20" width="5" height="10" rx="2" fill="#333"/>' +
        '<rect x="-19" y="10" width="5" height="10" rx="2" fill="#333"/><rect x="14" y="10" width="5" height="10" rx="2" fill="#333"/>' +
        '<path d="M-11 -12L11 -12L9 -4L-9 -4Z" fill="#bfe3f7" stroke="#4a3b28" stroke-width="1"/><rect x="-9" y="-4" width="18" height="16" rx="2" fill="#c94539"/>' +
        '<path d="M-9 12L9 12L10 18L-10 18Z" fill="#bfe3f7" stroke="#4a3b28" stroke-width="1"/>' +
        '<circle cx="-9" cy="-24" r="3.2" fill="#ffd84d" stroke="#4a3b28" stroke-width="0.8"/><circle cx="9" cy="-24" r="3.2" fill="#ffd84d" stroke="#4a3b28" stroke-width="0.8"/>';
    }
    if (kind === 'mug') {
      return '<path d="M-6 -14L-6 -25Q0 -32 6 -25L6 -14" fill="none" stroke="#4a3b28" stroke-width="7" stroke-linecap="round"/>' +
        '<path d="M-6 -14L-6 -25Q0 -32 6 -25L6 -14" fill="none" stroke="#5b9bd5" stroke-width="4.4" stroke-linecap="round"/>' +
        '<circle r="17" fill="#5b9bd5" stroke="#4a3b28" stroke-width="1.6"/><circle r="12.5" fill="#8a5a33"/>';
    }
    return '<rect x="-17" y="-9" width="34" height="34" rx="2" fill="#c9965a" stroke="#4a3b28" stroke-width="1.6"/>' +
      '<path d="M0 -9V25M-17 8H17" stroke="#f3e0b5" stroke-width="3"/>' +
      '<circle cx="0" cy="-23" r="10" fill="#f08a3c" stroke="#4a3b28" stroke-width="1.6"/><circle cx="-3" cy="-26" r="2.6" fill="#fff" opacity="0.7"/>';
  }
  function tableSvg(scene) {
    return `<svg viewBox="-60 -60 120 120" role="img" aria-label="从上往下看桌子">` +
      '<rect x="-52" y="-52" width="104" height="104" rx="12" fill="#e9c98f" stroke="#a7834a" stroke-width="2"/>' +
      '<rect x="-46" y="-46" width="92" height="92" rx="9" fill="none" stroke="#f6e2bb" stroke-width="1.5"/>' +
      `<g transform="rotate(${ANGLE[scene.face]})">${topObject(scene.kind)}</g></svg>`;
  }
  function photoSvg(kind, r) {
    let body = '';
    if (kind === 'car') {
      if (r === 'left' || r === 'right') {
        body = '<path d="M8 40Q8 34 16 33L30 32L42 18L86 18L98 32L108 34Q114 36 114 44L114 56L8 56Z" fill="#e2574c" stroke="#4a3b28" stroke-width="1.6" stroke-linejoin="round"/>' +
          '<path d="M46 21L60 21L60 32L36 32Z" fill="#bfe3f7" stroke="#4a3b28"/><path d="M64 21L84 21L93 32L64 32Z" fill="#bfe3f7" stroke="#4a3b28"/>' +
          '<rect x="8" y="38" width="7" height="6" rx="2" fill="#ffd84d" stroke="#4a3b28"/><rect x="108" y="38" width="6" height="6" rx="1" fill="#9b1c1c"/>' +
          '<circle cx="32" cy="56" r="10" fill="#333"/><circle cx="32" cy="56" r="4" fill="#bbb"/><circle cx="90" cy="56" r="10" fill="#333"/><circle cx="90" cy="56" r="4" fill="#bbb"/>';
        if (r === 'right') body = `<g transform="translate(122 0) scale(-1 1)">${body}</g>`;
      } else {
        const lights = r === 'near'
          ? '<circle cx="31" cy="46" r="6" fill="#ffd84d" stroke="#4a3b28"/><circle cx="91" cy="46" r="6" fill="#ffd84d" stroke="#4a3b28"/><rect x="47" y="42" width="28" height="10" rx="2" fill="#777"/><path d="M50 45H72M50 49H72" stroke="#ccc" stroke-width="1.4"/>'
          : '<rect x="24" y="41" width="14" height="8" rx="2" fill="#9b1c1c"/><rect x="84" y="41" width="14" height="8" rx="2" fill="#9b1c1c"/><rect x="49" y="44" width="24" height="9" rx="1" fill="#fff" stroke="#4a3b28"/>';
        body = '<rect x="20" y="62" width="12" height="10" rx="2" fill="#333"/><rect x="90" y="62" width="12" height="10" rx="2" fill="#333"/>' +
          '<path d="M34 34L42 14L80 14L88 34Z" fill="#c94539" stroke="#4a3b28" stroke-width="1.6" stroke-linejoin="round"/>' +
          '<path d="M39 32L45 18L77 18L83 32Z" fill="#bfe3f7" stroke="#4a3b28"/>' +
          '<rect x="16" y="33" width="90" height="31" rx="7" fill="#e2574c" stroke="#4a3b28" stroke-width="1.6"/>' + lights;
      }
    } else if (kind === 'mug') {
      const handle = { left: '<path d="M44 30Q26 30 26 44Q26 58 44 58" fill="none" stroke="#4a3b28" stroke-width="8"/><path d="M44 30Q26 30 26 44Q26 58 44 58" fill="none" stroke="#5b9bd5" stroke-width="5"/>' };
      handle.right = `<g transform="translate(120 0) scale(-1 1)">${handle.left}</g>`;
      const body = '<path d="M44 18V66A16 5 0 0 0 76 66V18Z" fill="#5b9bd5" stroke="#4a3b28" stroke-width="1.8"/><ellipse cx="60" cy="18" rx="16" ry="5" fill="#8a5a33" stroke="#4a3b28" stroke-width="1.8"/>';
      const front = '<ellipse cx="60" cy="43" rx="6" ry="13" fill="none" stroke="#4a3b28" stroke-width="6"/><ellipse cx="60" cy="43" rx="6" ry="13" fill="none" stroke="#7fb4e3" stroke-width="3.5"/>';
      return `<svg viewBox="0 0 120 80" role="img" aria-label="照片">${handle[r] || ''}${body}${r === 'near' ? front : ''}</svg>`;
    } else {
      const ball = { left: [20, 58], right: [100, 58], near: [60, 62] }[r];
      const b = ball ? `<circle cx="${ball[0]}" cy="${ball[1]}" r="13" fill="#f08a3c" stroke="#4a3b28" stroke-width="1.6"/><circle cx="${ball[0] - 4}" cy="${ball[1] - 5}" r="3" fill="#fff" opacity="0.7"/>` : '';
      body = '<rect x="38" y="12" width="44" height="60" fill="#c9965a" stroke="#4a3b28" stroke-width="1.6"/><path d="M60 12V72" stroke="#f3e0b5" stroke-width="4"/>' + b;
    }
    return `<svg viewBox="0 0 122 80" role="img" aria-label="照片">${body}</svg>`;
  }
  function photoPic(kind, r) {
    return svg(photoSvg(kind, r), 'lookaround-photo-pic');
  }
  function stage(q, ctx, a) {
    const box = el('div', 'lookaround-stage');
    const table = svg(tableSvg(q.scene), 'lookaround-table');
    box.append(table);
    for (const side of ['N', 'E', 'S', 'W']) {
      const name = q.kids[side];
      let kid;
      if (a) {
        let cls = 'lookaround-kid lookaround-kid-' + side + (a.pos === side ? ' selected' : '');
        if (ctx.result) cls += side === q.answer ? ' right' : a.pos === side ? ' wrong' : '';
        kid = button('', () => ctx.change(s => (s.pos = side)), cls);
        kid.disabled = ctx.locked;
        kid.setAttribute('aria-pressed', String(a.pos === side));
        kid.setAttribute('aria-label', `${name}，站在${SIDES[side]}`);
      } else kid = el('span', 'lookaround-kid lookaround-kid-' + side);
      kid.append(el('span', 'lookaround-kid-face', KID_FACE[side]), el('span', 'lookaround-kid-name', name));
      box.append(kid);
    }
    return box;
  }

  PK.modes.lookaroundseat = {
    init: () => ({ pos: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-lookaround');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'lookaround-seat');
      const photo = el('div', 'lookaround-photo');
      photo.append(el('span', 'lookaround-photo-title', '📷 照片'), photoPic(q.scene.kind, q.photo));
      row.append(photo, stage(q, ctx, a));
      wrap.append(row);
      if (!ctx.locked) wrap.append(el('p', 'lookaround-hint', a.pos ? `选了${q.kids[a.pos]}。站到${q.kids[a.pos]}的位置，面对桌子想一想。` : '想一想：站在每个小朋友的位置，面对桌子看到什么？'));
      return wrap;
    },
    value: (q, a) => (a.pos ? { value: a.pos } : { incomplete: '点一点拍照片的小朋友，再提交。' }),
    check: (q, v) => v === q.answer,
    solution: q => q.answerText,
    describe: q => `${q.prompt}（照片：${SEEN[q.scene.kind][q.photo]}）`,
    diagnose(q, v) {
      if (!SIDES[v] || v === q.answer) return '';
      const r = rel(q.scene.face, v), name = q.kids[v];
      const said = `${name}站在${SIDES[v]}，${SEEN[q.scene.kind][r]}，和照片不一样。`;
      if (v === OPP[q.answer]) return said + (['near', 'far'].includes(q.photo) ? '对面的人看到的前后正好相反，再想想。' : '对面的人看到的左右正好相反，再想想。');
      return said + '站到每个人的位置，面对桌子，想想左手边、右手边各是什么。';
    },
  };

  // ---- 画一画 ----
  const rowsText = (cells, top) => {
    if (!cells.length) return '';
    const w = Math.max(...cells.map(c => c[0])) + 1, h = Math.max(...cells.map(c => c[1])) + 1;
    const has = (c, r) => cells.some(x => x[0] === c && x[1] === r);
    const rows = [];
    for (let r = h - 1; r >= 0; r--) rows.push(Array.from({ length: w }, (_, c) => (has(c, r) ? '■' : '□')).join(''));
    if (h === 1) return '一排 ' + rows[0];
    return top ? `后排 ${rows[0]}，前排 ${rows[1]}` : `上层 ${rows[0]}，下层 ${rows[1]}`;
  };
  const cellsOf = list => list.map(k => k.split(',').map(Number));

  PK.modes.lookaroundgrid = {
    init: () => ({ on: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-lookaround');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'lookaround-draw');
      const left = el('div', 'lookaround-model');
      left.append(buildPic(q.shape));
      row.append(left);
      const pad = el('div', 'lookaround-pad');
      const ok = ctx.result ? PK.modes.lookaroundgrid.check(q, cellsOf(a.on)) : null;
      pad.append(el('span', 'lookaround-pad-title', `从${DIRS[q.dir]}看`));
      if (q.dir === 'top') pad.append(el('span', 'lookaround-side', '后'));
      const grid = el('div', 'lookaround-grid' + (q.dir === 'top' ? '' : ' ground'));
      grid.style.gridTemplateColumns = `repeat(${q.cols}, 1fr)`;
      for (let vr = 0; vr < q.rows; vr++) {
        for (let c = 0; c < q.cols; c++) {
          const r = q.rows - 1 - vr, k = `${c},${r}`, on = a.on.includes(k);
          let cls = 'lookaround-cell' + (on ? ' on' : '');
          if (ctx.result && on) cls += ok ? ' right' : ' wrong';
          const b = button('', () => ctx.change(s => (s.on = on ? s.on.filter(x => x !== k) : [...s.on, k])), cls);
          b.disabled = ctx.locked;
          b.setAttribute('aria-pressed', String(on));
          b.setAttribute('aria-label', `第 ${q.rows - r} 行第 ${c + 1} 格${on ? '，已涂' : ''}`);
          grid.append(b);
        }
      }
      pad.append(grid);
      if (q.dir === 'top') pad.append(el('span', 'lookaround-side', '前'));
      row.append(pad);
      wrap.append(row);
      if (ctx.result && !ok) {
        const ref = el('div', 'lookaround-ref');
        ref.append(viewSvg(viewOf(q.shape, q.dir), '正确的样子'), el('span', 'lookaround-ref-title', '正确的样子'));
        wrap.append(ref);
      }
      if (!ctx.locked) wrap.append(el('p', 'lookaround-hint', a.on.length ? `涂了 ${a.on.length} 格，再点一下可以擦掉。` : '点格子涂色，一格表示看到的一个正方形。'));
      return wrap;
    },
    value: (q, a) => (a.on.length ? { value: cellsOf(a.on).sort((x, y) => x[0] - y[0] || x[1] - y[1]) } : { incomplete: '先点格子画出看到的样子，再提交。' }),
    check: (q, v) => Array.isArray(v) && same(norm(v), viewOf(q.shape, q.dir)),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（从${DIRS[q.dir]}看）`,
    diagnose(q, v) {
      if (!Array.isArray(v) || !v.length) return '';
      const got = norm(v), want = viewOf(q.shape, q.dir), name = DIRS[q.dir];
      if (same(got, want)) return '';
      if (same(got, mirror(want))) {
        return {
          front: '左右画反了：从前面看，物体左边的就画在左边。',
          top: '左右画反了：从上面往下看，物体左边的就画在左边。',
          left: '左右画反了：站在左面看，前排在你的右手边，后排在你的左手边。',
          right: '左右画反了：站在右面看，前排在你的左手边，后排在你的右手边。',
        }[q.dir];
      }
      if (q.dir === 'top' && same(got, norm(want.map(([c, r]) => [c, -r])))) return '前后画反了：从上面看，前排要画在下面，后排画在上面。';
      for (const k of ['front', 'top', 'left', 'right']) {
        if (k !== q.dir && same(got, viewOf(q.shape, k)) && !same(viewOf(q.shape, k), want)) return `这是从${DIRS[k]}看到的样子，题目要从${name}看。`;
      }
      if (got.length !== want.length) {
        const tip = q.dir === 'top' ? '叠起来的从上面只看到最上面一个。' : '前后挡住的只画一个，叠起来几层就画几层。';
        return `从${name}看能看到 ${want.length} 个正方形，你画了 ${got.length} 个。${tip}`;
      }
      return `正方形的个数对了，位置不对。从${name}看是：${rowsText(want, q.dir === 'top')}。`;
    },
  };

  // ---- figures ----
  PK.figures['lookaround-build'] = q => {
    const box = el('div', 'lookaround-fig');
    box.append(buildPic(q.shape));
    if (q.pics) box.append(letteredRow(q.pics, (cells, label) => viewSvg(cells, label)));
    return box;
  };
  PK.figures['lookaround-object'] = q => {
    const box = el('div', 'lookaround-fig');
    const obj = el('div', 'lookaround-objbox');
    obj.append(objectPic(q.obj), el('span', 'lookaround-objname', q.obj.name));
    box.append(obj);
    if (q.pics) box.append(letteredRow(q.pics, shapePic));
    return box;
  };
  PK.figures['lookaround-scene'] = q => {
    const box = el('div', 'lookaround-fig');
    box.append(stage(q, {}, null));
    box.append(letteredRow(q.pics, r => photoPic(q.scene.kind, r)));
    return box;
  };
  function boxLookSvg(key) {
    const W = 64, H = 38, p = 4;
    const top = key.includes('t'), side = key.includes('s');
    const dx = side ? 18 : 0, dy = top ? 16 : 0;
    const st = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;
    const P = a => a.map(([x, y]) => `${fix(x + p)},${fix(y + p)}`).join(' ');
    let out = '';
    // the front face is always seen; the top is seen from high up; the right face from the right-front
    if (top) out += `<polygon points="${P(side ? [[0, dy], [dx, 0], [W + dx, 0], [W, dy]] : [[0, dy], [8, 0], [W - 8, 0], [W, dy]])}" fill="#fbe4ad" ${st}/>`;
    if (side) out += `<polygon points="${P(top ? [[W, dy], [W + dx, 0], [W + dx, H], [W, dy + H]] : [[W, 0], [W + dx, 6], [W + dx, H - 6], [W, H]])}" fill="#dc9d45" ${st}/>`;
    out += `<rect x="${p}" y="${p + dy}" width="${W}" height="${H}" fill="#f5c46a" ${st}/>`;
    return `<svg viewBox="0 0 ${W + dx + 2 * p} ${H + dy + 2 * p}" role="img" aria-label="盒子">${out}</svg>`;
  }
  PK.figures['lookaround-boxlook'] = q => {
    const box = el('div', 'lookaround-fig');
    box.append(letteredRow(q.pics, k => {
      const b = svg(boxLookSvg(k), 'lookaround-boxlook-pic');
      return b;
    }));
    return box;
  };

  // ---- window: the room from above, viewers outside ----
  const ROOM_W = 200, WALL = 110;
  function clipX(poly, keep) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i], B = poly[(i + 1) % poly.length];
      const inA = keep(A[0]) >= 0, inB = keep(B[0]) >= 0;
      if (inA) out.push(A);
      if (inA !== inB) {
        const t = keep(A[0]) / (keep(A[0]) - keep(B[0]));
        out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
      }
    }
    return out;
  }
  function exitPoint(v, e) {
    const dx = e[0] - v[0], dy = e[1] - v[1];
    let t = (0 - e[1]) / dy;
    if (dx > 0) t = Math.min(t, (ROOM_W - e[0]) / dx);
    if (dx < 0) t = Math.min(t, (0 - e[0]) / dx);
    return [e[0] + dx * t, e[1] + dy * t];
  }
  function windowSvg(room) {
    const [a, b] = room.win;
    let out = `<rect x="0" y="0" width="${ROOM_W}" height="${WALL}" fill="#fbf6ea"/>`;
    for (const vi of room.lines || []) {
      const v = room.viewers[vi], V = [v.x, v.y];
      const far = e => [V[0] + (e[0] - V[0]) * (V[1] / (V[1] - e[1])), 0];
      let poly = [[a, WALL], far([a, WALL]), far([b, WALL]), [b, WALL]];
      poly = clipX(clipX(poly, x => x), x => ROOM_W - x);
      const tint = vi === 0 ? '#ffe27a' : '#b9dcf5';
      out += `<polygon points="${poly.map(p => p.map(fix).join(',')).join(' ')}" fill="${tint}" opacity="0.55"/>`;
    }
    out += `<path d="M0 ${WALL}V0H${ROOM_W}V${WALL}H${b}M${a} ${WALL}H0" fill="none" stroke="#8b6b3d" stroke-width="5"/>`;
    out += `<path d="M${a} ${WALL}H${b}" stroke="#8fd0f0" stroke-width="2.5"/>`;
    out += `<text x="${(a + b) / 2}" y="${WALL - 5}" font-size="8" text-anchor="middle" fill="#4a7f9c">窗户</text>`;
    for (const vi of room.lines || []) {
      const v = room.viewers[vi], V = [v.x, v.y];
      const col = vi === 0 ? '#c27a10' : '#2f6f9f';
      for (const e of [[a, WALL], [b, WALL]]) {
        const p = exitPoint(V, e);
        out += `<path d="M${V[0]} ${V[1]}L${fix(p[0])} ${fix(p[1])}" stroke="${col}" stroke-width="1.3" stroke-dasharray="4 3"/>`;
      }
    }
    for (const it of room.items) {
      out += `<text x="${it.x}" y="${it.y + 6}" font-size="17" text-anchor="middle">${it.e}</text>`;
      out += `<text x="${it.x}" y="${it.y + 17}" font-size="8" text-anchor="middle" fill="#4a3b28" font-weight="700">${it.name}</text>`;
    }
    room.viewers.forEach(v => {
      out += `<circle cx="${v.x}" cy="${v.y}" r="7.5" fill="#fff" stroke="#4a3b28" stroke-width="1.4"/><text x="${v.x}" y="${v.y + 4}" font-size="10" text-anchor="middle" font-weight="700" fill="#4a3b28">${v.label}</text>`;
    });
    out += `<text x="${ROOM_W - 4}" y="${WALL + 12}" font-size="8" text-anchor="end" fill="#7a6a55">窗外</text><text x="${ROOM_W - 6}" y="12" font-size="8" text-anchor="end" fill="#7a6a55">屋里</text>`;
    const maxY = Math.max(...room.viewers.map(v => v.y)) + 12;
    return `<svg viewBox="-4 -4 ${ROOM_W + 8} ${maxY + 4}" role="img" aria-label="从上往下看屋子和窗户">${out}</svg>`;
  }
  PK.figures['lookaround-window'] = q => {
    const box = el('div', 'lookaround-fig');
    box.append(svg(windowSvg(q.room), 'lookaround-window'));
    return box;
  };
})();
