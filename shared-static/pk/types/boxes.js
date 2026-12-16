// 拆盒子叠盒子 (三年级下册·动手做). A net is drawn from q.net.rects ([x, y, w, h] in grid squares; a cube net has 1×1
// squares, a cuboid net rectangles of its 长、宽、高), with q.net.labels written in the faces; q.net.grid draws 方格纸
// behind it, q.net.mark is the marked face (★ or 上), q.net.paint a coloured face and q.net.cand dashed spare squares
// A–D ([x, y]) for “补一个面”. The answers come from folding the net in tools/banks.py (check_boxes).
// Mode "boxesopp" 找对面: every face of q.net is a button; the child taps the face that is opposite the marked one when
// the net is folded. Value {face}; right when it is q.answer. Mode "boxesfold" 能不能折: q.nets are four cube nets
// ({cells: [[row, col]…]}) on cards A–D; the child taps every card that folds into a cube (tap again to undo). Value
// {picked: [sorted indexes]}; right when it is exactly q.answer. Figures: "boxes-net" (q.net) and "boxes-nets" (q.nets
// A–D, for the choice questions).
(() => {
  'use strict';
  const { el, button } = PK;
  const LETTERS = 'ABCD';
  const WHY = {
    square: '有“田”字形的 4 个面，折起来会重叠',
    long: '一行连着 5 个面，折起来两头会重叠',
    overlap: '折起来有两个面会重叠，还缺一个面',
  };

  // bounding box of the faces (and spare squares), one square of margin when there is grid paper
  function frame(net) {
    const boxes = [...net.rects, ...(net.cand || []).map(([x, y]) => [x, y, 1, 1])];
    const W = Math.max(...boxes.map(r => r[0] + r[2])), H = Math.max(...boxes.map(r => r[1] + r[3]));
    const m = net.grid ? 1 : 0;
    return { W: W + 2 * m, H: H + 2 * m, m };
  }

  // The net as positioned boxes; face(i, box) may turn a face into a button. unit: rem per square, at most.
  function drawNet(net, { face, unit = 3, maxW = 21, maxH = 15, cls = '' } = {}) {
    const { W, H, m } = frame(net);
    const u = Math.min(unit, maxW / W, maxH / H);
    const box = el('div', 'boxes-net ' + cls + (net.grid ? ' boxes-grid' : ''));
    box.style.width = `${W * u}rem`;
    box.style.aspectRatio = `${W} / ${H}`;
    box.style.setProperty('--u', `${u}rem`);
    box.style.setProperty('--gx', `${100 / W}%`);
    box.style.setProperty('--gy', `${100 / H}%`);
    const place = (n, [x, y, w, h]) => {
      n.style.left = `${((x + m) / W) * 100}%`;
      n.style.top = `${((y + m) / H) * 100}%`;
      n.style.width = `${(w / W) * 100}%`;
      n.style.height = `${(h / H) * 100}%`;
      return n;
    };
    net.rects.forEach((r, i) => {
      const label = (net.labels || [])[i] || '';
      let cls = 'boxes-face';
      if (i === net.mark) cls += ' mark';
      if (i === net.paint) cls += ' paint';
      const n = face ? face(i, label, cls) : el('span', cls, label);
      box.append(place(n, r));
    });
    (net.cand || []).forEach(([x, y], k) => box.append(place(el('span', 'boxes-cand', LETTERS[k]), [x, y, 1, 1])));
    box.setAttribute('role', face ? 'group' : 'img');
    box.setAttribute('aria-label', '展开图');
    return box;
  }
  PK.boxesNet = drawNet;

  const cubeNet = cells => ({ rects: cells.map(([r, c]) => [c, r, 1, 1]) });
  const touching = (a, b) => {
    // two faces share part of an edge
    const sideBySide = (a[0] + a[2] === b[0] || b[0] + b[2] === a[0]) && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
    const stacked = (a[1] + a[3] === b[1] || b[1] + b[3] === a[1]) && a[0] < b[0] + b[2] && b[0] < a[0] + a[2];
    return sideBySide || stacked;
  };
  const sameSize = (a, b) => (a[2] === b[2] && a[3] === b[3]) || (a[2] === b[3] && a[3] === b[2]);

  PK.modes.boxesopp = {
    init: () => ({ face: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-boxesopp');
      wrap.append(el('p', 'prompt', q.prompt));
      const markText = q.net.labels[q.net.mark];
      const pic = drawNet(q.net, {
        cls: 'boxes-pick', unit: q.net.dims ? 3 : 3.5,
        face(i, label, cls) {
          if (i === a.face) cls += ' chosen';
          if (ctx.result) {
            if (i === q.answer) cls += ' right';
            else if (i === a.face) cls += ' wrong';
          }
          const b = button(i === q.net.mark ? label : ctx.result && i === q.answer ? '✓' : '', () => ctx.change(s => (s.face = i)), cls);
          b.disabled = ctx.locked || i === q.net.mark;
          b.setAttribute('aria-label', i === q.net.mark ? `标着${label}的面` : `第 ${i + 1} 个面`);
          b.setAttribute('aria-pressed', String(i === a.face));
          return b;
        },
      });
      wrap.append(pic);
      wrap.append(el('p', 'boxes-hint', ctx.locked ? '' : a.face == null ? `点一点：哪个面和“${markText}”面相对？` : '选好了就提交；想换就点另一个面。'));
      return wrap;
    },
    value: (q, a) => (a.face == null ? { incomplete: '先在展开图上点出相对的那个面。' } : { value: { face: a.face } }),
    check: (q, v) => !!v && v.face === q.answer,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || v.face == null) return '';
      const r = q.net.rects, m = q.net.mark, f = v.face, mark = `“${q.net.labels[m]}”面`;
      if (f === m) return `这就是${mark}本身，要找的是折起来在它对面的面。`;
      if (q.net.dims && !sameSize(r[f], r[m])) return `长方体相对的面形状、大小完全相同。你点的面和${mark}大小不一样，不会是它的对面。`;
      if (touching(r[f], r[m])) return `你点的面和${mark}挨着（有一条边连在一起），折起来是挨着的面。相对的面在展开图里不挨着。`;
      return `你点的面和${mark}在展开图里没挨着，可折起来会挨在一起。把展开图在脑子里折一折，看它折起来在${mark}的哪一边。小窍门：同一行（列）里隔着一个面的两个面是相对的。`;
    },
  };

  PK.modes.boxesfold = {
    init: () => ({ picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-boxesfold');
      wrap.append(el('p', 'prompt', q.prompt));
      const grid = el('div', 'boxes-cards');
      q.nets.forEach((n, i) => {
        const on = a.picked.includes(i);
        let cls = 'boxes-card' + (on ? ' chosen' : '');
        if (ctx.result) {
          const good = q.answer.includes(i);
          if (good) cls += on ? ' right' : ' missed';
          else if (on) cls += ' wrong';
        }
        const b = button('', () => ctx.change(s => {
          s.picked = s.picked.includes(i) ? s.picked.filter(k => k !== i) : [...s.picked, i].sort((x, y) => x - y);
        }), cls);
        b.disabled = ctx.locked;
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', `展开图 ${LETTERS[i]}${on ? '，已选' : ''}`);
        const head = el('span', 'boxes-card-head', LETTERS[i] + (on ? ' ✓' : ''));
        b.append(head, drawNet(cubeNet(n.cells), { unit: 1.5, maxW: 7.5, maxH: 5, cls: 'small' }));
        if (ctx.result) b.append(el('span', 'boxes-card-note', q.answer.includes(i) ? '能折成' : '不能'));
        grid.append(b);
      });
      wrap.append(grid);
      if (!ctx.locked) wrap.append(el('p', 'boxes-hint', a.picked.length ? `已选 ${a.picked.map(i => LETTERS[i]).join('、')}，能折的都要选上。` : '能折成正方体的都点出来（可能不止一个）。'));
      return wrap;
    },
    value: (q, a) => (a.picked.length ? { value: { picked: [...a.picked] } } : { incomplete: '先点出能折成正方体的展开图。' }),
    check: (q, v) => !!v && Array.isArray(v.picked) && v.picked.length === q.answer.length && q.answer.every(i => v.picked.includes(i)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.picked)) return '';
      const extra = v.picked.find(i => !q.answer.includes(i));
      if (extra !== undefined) return `${LETTERS[extra]} 不能折成正方体：${WHY[q.why[extra]]}。`;
      const miss = q.answer.find(i => !v.picked.includes(i));
      if (miss !== undefined) return `${LETTERS[miss]} 也能折成正方体，漏选了。在脑子里折一折：6 个面不重叠，正好围成一个正方体。`;
      return '';
    },
  };

  PK.figures['boxes-net'] = q => {
    const box = el('div', 'boxes-figure');
    box.append(drawNet(q.net, { unit: q.net.dims ? 1.75 : 2.5 }));
    return box;
  };
  PK.figures['boxes-nets'] = q => {
    const grid = el('div', 'boxes-cards still');
    q.nets.forEach((n, i) => {
      const card = el('div', 'boxes-card');
      card.append(el('span', 'boxes-card-head', LETTERS[i]), drawNet(cubeNet(n.cells), { unit: 1.5, maxW: 7.5, maxH: 5, cls: 'small' }));
      grid.append(card);
    });
    return grid;
  };
})();
