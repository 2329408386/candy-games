// 欢乐购物街 (一年级下册·认识人民币). All money is in 分 (integers). Mode "wallet": a price tag, a wallet with one
// big tile per face value in q.wallet (supply is unlimited) and a 收银台. Tapping a tile puts one piece on the 收银台;
// tapping a piece there takes it back. The total is not shown while paying (the child counts), only how many pieces.
// q.kind: exact (pay exactly q.target), fewest (exactly q.target with q.fewest pieces, the fewest possible),
// change (q.target = q.paid − q.price is the change to hand back). The money is drawn as simple shapes with the face
// value only: notes (1 元 and up) are coloured rectangles, coins (角, 分) are circles. Figures: rmb-money (q.money, a
// list of pieces to count) and rmb-tag (a price tag for q.item / q.emoji / q.price).
(() => {
  'use strict';
  const { el, button } = PK;
  const MAX = 20;

  const text = fen => {
    const y = Math.floor(fen / 100), j = Math.floor(fen / 10) % 10, f = fen % 10;
    const parts = [];
    if (y) parts.push(`${y} 元`);
    if (j) parts.push(`${j} 角`);
    if (f) parts.push(`${f} 分`);
    return parts.join(' ') || '0 元';
  };
  const face = d => (d >= 100 ? { n: d / 100, u: '元' } : d >= 10 ? { n: d / 10, u: '角' } : { n: d, u: '分' });
  const sum = ps => ps.reduce((t, d) => t + d, 0);
  PK.rmbText = text;

  // one piece of money as a DOM node (a span, or a button when fn is given)
  function piece(d, fn, extra) {
    const { n, u } = face(d);
    const cls = `rmb-piece ${d >= 100 ? 'rmb-note' : 'rmb-coin'} rmb-v${d}${extra ? ' ' + extra : ''}`;
    const node = fn ? button('', fn, cls) : el('span', cls);
    const inner = el('span', 'rmb-face');
    inner.append(el('b', 'rmb-num', String(n)), el('span', 'rmb-unit', u));
    node.append(inner);
    node.setAttribute('aria-label', `${n} ${u}`);
    return node;
  }
  PK.rmbPiece = piece;

  function tag(q) {
    const box = el('div', 'rmb-tag');
    box.append(el('span', 'rmb-tag-emoji', q.emoji || '🛍️'));
    const info = el('span', 'rmb-tag-info');
    info.append(el('span', 'rmb-tag-name', q.item), el('b', 'rmb-tag-price', text(q.price)));
    box.append(info);
    if (q.paid) {
      const paid = el('span', 'rmb-tag-paid');
      paid.append(el('span', '', '付了'), piece(q.paid));
      box.append(paid);
    }
    return box;
  }

  PK.modes.wallet = {
    init: () => ({ pieces: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-rmb');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(tag(q));

      const purse = el('div', 'rmb-wallet');
      purse.append(el('div', 'rmb-label', q.kind === 'change' ? '收银台的钱盒（点一下拿一张）' : '我的钱包（点一下拿一张）'));
      const tiles = el('div', 'rmb-tiles');
      for (const d of q.wallet) {
        const b = piece(d, () => ctx.change(s => { if (s.pieces.length < MAX) s.pieces.push(d); }));
        b.disabled = ctx.locked || a.pieces.length >= MAX;
        tiles.append(b);
      }
      purse.append(tiles);
      if (!ctx.locked) wrap.append(purse);

      const desk = el('div', 'rmb-desk');
      const head = el('div', 'rmb-label');
      head.append(el('span', '', q.kind === 'change' ? '找给顾客的钱' : '放到收银台的钱'));
      head.append(el('span', 'rmb-count', `${a.pieces.length} 张（个）`));
      desk.append(head);
      const tray = el('div', 'rmb-tray');
      const order = a.pieces.map((d, i) => [d, i]).sort((x, y) => y[0] - x[0]);
      if (!order.length) tray.append(el('span', 'rmb-empty', '还没有放钱'));
      for (const [d, i] of order) {
        const b = piece(d, () => ctx.change(s => s.pieces.splice(i, 1)), 'rmb-placed');
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `${face(d).n} ${face(d).u}，点一下拿回`);
        tray.append(b);
      }
      desk.append(tray);
      if (ctx.result) {
        const got = sum(a.pieces);
        const ok = PK.modes.wallet.check(q, { pieces: a.pieces });
        desk.classList.add(ok ? 'right' : 'wrong');
        desk.append(el('div', 'rmb-total', `一共 ${text(got)}${ok ? '' : `，要 ${text(q.target)}`}`));
      }
      wrap.append(desk);
      return wrap;
    },
    value(q, a) {
      if (!a.pieces.length) return { incomplete: q.kind === 'change' ? '点钱盒里的钱，把要找的钱放上来。' : '点钱包里的钱，放到收银台上。' };
      return { value: { pieces: [...a.pieces] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.pieces)) return false;
      if (sum(v.pieces) !== q.target) return false;
      return q.kind !== 'fewest' || v.pieces.length === q.fewest;
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.pieces)) return '';
      const got = sum(v.pieces), diff = got - q.target;
      const hint = Math.abs(diff) % 90 === 0 && Math.abs(diff) % 100 ? '想一想：1 元＝10 角。' : '';
      if (diff > 0) return `${q.kind === 'change' ? '找多了' : '多付了'} ${text(diff)}。一共 ${text(got)}，要 ${text(q.target)}。${hint}`;
      if (diff < 0) return `${q.kind === 'change' ? '找少了' : '还差'} ${text(-diff)}。一共 ${text(got)}，要 ${text(q.target)}。${hint}`;
      if (q.kind === 'fewest' && v.pieces.length > q.fewest) return `钱数对了，可以用更少的张数：先用面值大的钱，只要 ${q.fewest} 张（个）。`;
      return '';
    },
  };

  // ---- figures ----
  PK.figures['rmb-money'] = q => {
    const box = el('div', 'rmb-money');
    [...q.money].sort((x, y) => y - x).forEach(d => box.append(piece(d)));
    return box;
  };
  PK.figures['rmb-tag'] = q => tag(q);
})();
