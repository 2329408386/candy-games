// 对称平移旋转 (三年级下册·生活中的运动现象). Shapes are SVG polygons in a 100 × 100 box (q.box).
// Mode "foldaxis": a shape (q.shape {name, pts, c}) with dashed candidate lines (q.lines: [x1, y1, x2, y2], numbered
// ①②…); tap every line that is a 对称轴, or tap "没有对称轴". q.answer = the sorted indexes of the real axes ([] = none).
// Mode "movesort": everyday-motion cards (q.items {e, t}); tap a card, then the 平移 or 旋转 box; tap a placed card to
// take it back. q.answer = "p" | "r" per card.
// Figures: "symmove-row" (four small shapes lettered A—D, each may carry one dashed line q.fig.items[i].seg),
// "symmove-grid" (squared paper with shape ① q.fig.from and its translate ② q.fig.to, in grid units).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#33463a', AXIS = '#d0473f', OK = '#2f9a4f', BAD = '#d9534f';
  const CIRC = '①②③④⑤⑥⑦⑧';
  const P = pts => pts.map(p => p.map(v => (+v).toFixed(1)).join(' ')).join(' ');
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // does the segment run through two opposite corners of a 4-sided shape (a 对角线)?
  function isDiagonal(pts, s) {
    if (pts.length !== 4) return false;
    const near = p => {
      const [x1, y1, x2, y2] = s, dx = x2 - x1, dy = y2 - y1;
      return Math.abs((p[0] - x1) * dy - (p[1] - y1) * dx) / Math.hypot(dx, dy) < 1.5;
    };
    return (near(pts[0]) && near(pts[2])) || (near(pts[1]) && near(pts[3]));
  }

  function labelAt(s) {
    // the number sits just past the end of the line that is higher up (or further left)
    const [x1, y1, x2, y2] = s;
    const first = y1 < y2 - 0.5 || (Math.abs(y1 - y2) <= 0.5 && x1 < x2);
    const [ax, ay, bx, by] = first ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
    const len = Math.hypot(bx - ax, by - ay);
    return [ax - ((bx - ax) / len) * 7, ay - ((by - ay) / len) * 7];
  }

  PK.modes.foldaxis = {
    init: () => ({ sel: [], none: false }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-symmove');
      wrap.append(el('p', 'prompt', q.prompt));
      const sh = q.shape;
      let body = `<polygon points="${P(sh.pts)}" fill="${sh.c}" fill-opacity="0.75" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
      const hits = [];
      q.lines.forEach((s, i) => {
        const on = a.sel.includes(i), want = q.answer.includes(i);
        let state = on ? 'on' : '';
        if (ctx.result) state = on ? (want ? 'right' : 'wrong') : want ? 'missed' : '';
        const [x1, y1, x2, y2] = s, [lx, ly] = labelAt(s);
        body += `<line class="symmove-line ${state}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
        body += `<g class="symmove-num ${state}"><circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="5.2"/><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" dy="0.36em" text-anchor="middle">${i + 1}</text></g>`;
        if (!ctx.locked) {
          hits.push(`<line class="symmove-hit" data-i="${i}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" role="button" aria-label="第 ${i + 1} 条线${on ? '，已选' : ''}"/>`);
          hits.push(`<circle class="symmove-hit" data-i="${i}" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="7"/>`);
        }
      });
      const pic = svg(`<svg viewBox="-14 -14 128 128" role="img" aria-label="一个${sh.name}，上面画了 ${q.lines.length} 条虚线">${body}${hits.join('')}</svg>`, 'symmove-board');
      pic.querySelectorAll('.symmove-hit').forEach(node => node.addEventListener('click', () => {
        const i = Number(node.getAttribute('data-i'));
        ctx.change(st => {
          st.none = false;
          st.sel = st.sel.includes(i) ? st.sel.filter(j => j !== i) : [...st.sel, i].sort((x, y) => x - y);
        });
      }));
      const frame = el('div', 'symmove-frame');
      frame.append(pic);
      wrap.append(frame);
      let noneCls = 'symmove-none' + (a.none ? ' on' : '');
      if (ctx.result && (a.none || !q.answer.length)) noneCls += a.none === !q.answer.length ? ' right' : a.none ? ' wrong' : ' missed';
      const none = button('没有对称轴', () => ctx.change(st => { st.none = !st.none; st.sel = []; }), noneCls);
      none.disabled = ctx.locked;
      none.setAttribute('aria-pressed', String(a.none));
      wrap.append(none);
      if (!ctx.locked) {
        const n = a.sel.length;
        wrap.append(el('p', 'symmove-hint', n ? `选了 ${n} 条：${a.sel.map(i => CIRC[i]).join('、')}。再点一下可以取消。` : a.none ? '你选了“没有对称轴”。' : '点虚线（或它的号码）选中，选好再提交。'));
      }
      return wrap;
    },
    value: (q, a) => (a.none ? { value: [] } : a.sel.length ? { value: [...a.sel] } : { incomplete: '先点出对称轴，或点“没有对称轴”，再提交。' }),
    check: (q, v) => same(v, q.answer),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.shape.name}，${q.lines.length} 条线）`,
    diagnose(q, v) {
      const name = q.shape.name, n = q.answer.length;
      if (!n && v.length) {
        return name === '平行四边形'
          ? '平行四边形不是轴对称图形：沿哪条直线对折，两边都不能完全重合。'
          : `${name}不是轴对称图形，沿哪条线对折，两边都不能完全重合，要点“没有对称轴”。`;
      }
      if (n && !v.length) return `${name}是轴对称图形，有 ${n} 条对称轴，对折后两边能完全重合。`;
      const out = [];
      v.filter(i => !q.answer.includes(i)).forEach(i => {
        out.push(name === '长方形' && isDiagonal(q.shape.pts, q.lines[i])
          ? `${CIRC[i]} 是长方形的对角线，对角线不是对称轴：沿它对折，两边不能完全重合`
          : `沿 ${CIRC[i]} 对折，两边不能完全重合，它不是对称轴`);
      });
      const missed = q.answer.filter(i => !v.includes(i));
      if (missed.length) out.push(`还漏了 ${missed.length} 条对称轴`);
      return out.length ? out.slice(0, 3).join('；') + '。' : '';
    },
  };

  const KIND = { p: '平移', r: '旋转' };
  PK.modes.movesort = {
    init: q => ({ place: q.items.map(() => null), sel: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-symmove');
      wrap.append(el('p', 'prompt', q.prompt));
      const card = (it, i, where) => {
        let cls = 'symmove-card' + (a.sel === i && !ctx.locked ? ' on' : '');
        if (ctx.result && where) cls += where === q.answer[i] ? ' right' : ' wrong';
        const b = button('', () => ctx.change(st => {
          if (where) { st.place[i] = null; st.sel = null; } else st.sel = st.sel === i ? null : i;
        }), cls);
        b.append(el('span', 'symmove-emoji', it.e), el('span', 'symmove-text', it.t));
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', it.t + (where ? `，在${KIND[where]}里，点一下拿回` : a.sel === i ? '，已选中' : ''));
        return b;
      };
      const left = q.items.map((it, i) => [it, i]).filter(([, i]) => !a.place[i]);
      if (left.length) {
        const pool = el('div', 'symmove-pool');
        left.forEach(([it, i]) => pool.append(card(it, i, null)));
        wrap.append(pool);
      }
      const bins = el('div', 'symmove-bins');
      for (const k of ['p', 'r']) {
        const bin = el('div', 'symmove-bin' + (a.sel !== null && !ctx.locked ? ' ready' : ''));
        const head = button(`${KIND[k]}${a.sel !== null && !ctx.locked ? '　← 放这里' : ''}`, () => ctx.change(st => {
          if (st.sel !== null) { st.place[st.sel] = k; st.sel = null; }
        }), 'symmove-binhead ' + k);
        head.disabled = ctx.locked;
        bin.append(head);
        const inside = el('div', 'symmove-binbody');
        q.items.forEach((it, i) => { if (a.place[i] === k) inside.append(card(it, i, k)); });
        if (!inside.childNodes.length) inside.append(el('span', 'symmove-empty', '还没有放'));
        bin.append(inside);
        bins.append(bin);
      }
      wrap.append(bins);
      if (!ctx.locked) wrap.append(el('p', 'symmove-hint', a.sel === null ? '先点一张卡片，再点“平移”或“旋转”。点框里的卡片可以拿回。' : '再点“平移”或“旋转”，把它放进去。'));
      return wrap;
    },
    value: (q, a) => (a.place.some(p => !p) ? { incomplete: '把每张卡片都放进“平移”或“旋转”里，再提交。' } : { value: [...a.place] }),
    check: (q, v) => same(v, q.answer),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.items.map(it => it.t).join('、')}）`,
    diagnose(q, v) {
      const wrong = q.items.map((it, i) => [it, i]).filter(([, i]) => v[i] !== q.answer[i]);
      if (!wrong.length) return '';
      const say = wrong.slice(0, 2).map(([it, i]) => `${it.t}是${q.answer[i] === 'p' ? '沿直线移动，是平移' : '绕着点或轴转动，是旋转'}`);
      if (wrong.length > 2) say.push(`还有 ${wrong.length - 2} 张放错了`);
      return say.join('；') + '。';
    },
  };

  // ---- figures ----
  PK.figures['symmove-row'] = q => {
    const row = el('div', 'symmove-row');
    q.fig.items.forEach((it, i) => {
      const cell = el('div', 'symmove-cell');
      let s = `<polygon points="${P(it.pts)}" fill="${it.c}" fill-opacity="0.75" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round"/>`;
      if (it.seg) { const [x1, y1, x2, y2] = it.seg; s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${AXIS}" stroke-width="1.4" stroke-dasharray="3.5 2.5"/>`; }
      cell.append(svg(`<svg viewBox="-3 -3 56 56" role="img" aria-label="图形 ${'ABCD'[i]}">${s}</svg>`, 'symmove-pic'), el('b', 'symmove-letter', 'ABCD'[i]));
      row.append(cell);
    });
    return row;
  };
  PK.figures['symmove-grid'] = q => {
    const f = q.fig, U = 10;
    let s = '';
    for (let x = 0; x <= f.cols; x++) s += `<line x1="${x * U}" y1="0" x2="${x * U}" y2="${f.rows * U}"/>`;
    for (let y = 0; y <= f.rows; y++) s += `<line x1="0" y1="${y * U}" x2="${f.cols * U}" y2="${y * U}"/>`;
    s = `<g class="symmove-gridlines">${s}</g>`;
    const shape = (pts, fill, dash, label) => {
      const sc = pts.map(([x, y]) => [x * U, y * U]);
      const cx = sc.reduce((t, p) => t + p[0], 0) / sc.length, cy = sc.reduce((t, p) => t + p[1], 0) / sc.length;
      return `<polygon points="${P(sc)}" fill="${fill}" fill-opacity="0.8" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" ${dash ? 'stroke-dasharray="3 2"' : ''}/>` +
        `<text class="symmove-gridlabel" x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" dy="0.36em" text-anchor="middle">${label}</text>`;
    };
    s += shape(f.from, '#79a7d8', false, '①') + shape(f.to, '#f6c77a', true, '②');
    const W = f.cols * U, H = f.rows * U;
    const pic = svg(`<svg viewBox="-1 -1 ${W + 2} ${H + 2}" role="img" aria-label="方格纸上的图形①和平移后的图形②">${s}</svg>`, 'symmove-gridpic');
    pic.style.maxWidth = Math.min(22, f.cols * 1.9).toFixed(1) + 'rem';
    const box = el('div', 'symmove-frame');
    box.append(pic);
    return box;
  };
})();
