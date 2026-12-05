// 排队数一数 (一年级上册·5 以内、6—10 的认识). Mode "queue": a row of animals between 左 and 右 marks; the child taps
// animals to circle them. "从左边数，第 4 只" wants exactly that one animal, "左边的 4 只" wants the first four; right
// only when the circled set is exactly q.answer (indices into q.animals, 0 = leftmost).
// Figures: "lineup-pics" (rows of emoji, grouped by five; q.fig.match lines two rows up one to one, row.gone crosses
// out the last few, row.tag labels a row), "lineup-big" (q.fig.text in large type), "lineup-row" (a row of animals with 左/右 marks, nothing to tap).
(() => {
  'use strict';
  const { el, button } = PK;
  const SIDE = { left: '左', right: '右' };

  function ends() {
    const row = el('div', 'lineup-ends');
    row.append(el('span', 'lineup-end', '← 左'), el('span', 'lineup-end', '右 →'));
    return row;
  }

  // Indices of the animals counted from q.side: the first n ("几只"), or the n-th one ("第几只").
  function wanted(q, side = q.side) {
    const order = q.animals.map((_, i) => (side === 'left' ? i : q.animals.length - 1 - i));
    return (q.kind === 'nth' ? [order[q.n - 1]] : order.slice(0, q.n)).sort((x, y) => x - y);
  }
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  PK.modes.queue = {
    init: () => ({ picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-lineup');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'lineup-queue');
      row.dataset.n = q.animals ? q.animals.length : '';
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', '排好队的小动物');
      const want = ctx.result ? q.answer : null;
      q.animals.forEach((icon, i) => {
        const on = a.picked.includes(i);
        let cls = 'lineup-animal' + (on ? ' picked' : '');
        if (want) {
          if (want.includes(i)) cls += on ? ' right' : ' missed';
          else if (on) cls += ' wrong';
        }
        const b = button(icon, () => ctx.change(s => {
          s.picked = s.picked.includes(i) ? s.picked.filter(x => x !== i) : [...s.picked, i].sort((x, y) => x - y);
        }), cls);
        b.setAttribute('aria-label', `左边起第 ${i + 1} 只${on ? '，已圈' : ''}`);
        b.disabled = ctx.locked;
        row.append(b);
      });
      const strip = el('div', 'lineup-strip');
      strip.append(row, ends());
      wrap.append(strip);
      wrap.append(el('p', 'lineup-hint', ctx.result && !ctx.result.correct ? '虚线圈是该圈的。' : '点一点小动物就圈上，再点一次去掉。'));
      return wrap;
    },
    value: (q, a) => (a.picked.length ? { value: [...a.picked] } : { incomplete: '先点小动物把它圈出来。' }),
    check: (q, v) => Array.isArray(v) && same([...v].sort((x, y) => x - y), q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt + '（' + q.animals.join('') + '）',
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const s = SIDE[q.side], o = SIDE[q.side === 'left' ? 'right' : 'left'];
      const got = [...v].sort((x, y) => x - y);
      if (same(got, q.answer)) return '';
      if (same(got, wanted(q, q.side === 'left' ? 'right' : 'left'))) return `数的方向反了：要从${s}边数，不是从${o}边数。`;
      if (q.kind === 'nth' && got.length > 1) return `“第 ${q.n} 只”只圈 1 只：从${s}边数到 ${q.n}，圈那一只。`;
      if (q.kind === 'first' && got.length === 1) return `“${q.n} 只”要圈出 ${q.n} 只，你只圈了 1 只。`;
      if (q.kind === 'first' && got.length !== q.n) return `圈了 ${got.length} 只，要圈 ${q.n} 只。`;
      return q.kind === 'nth' ? `从${s}边数：1、2……数到 ${q.n}，是 ${q.animals[q.answer[0]]}。` : `要从${s}边起，挨着圈 ${q.n} 只。`;
    },
  };
  PK.lineupWanted = wanted;

  PK.figures['lineup-pics'] = q => {
    const box = el('div', 'lineup-pics' + (q.fig.match ? ' match' : ''));
    q.fig.rows.forEach(r => {
      const line = el('div', 'lineup-line');
      if (r.tag) line.append(el('span', 'lineup-tag', r.tag));
      if (r.empty) line.append(el('span', 'lineup-pic empty', r.icon));
      else {
        // groups of five (easier to count) that wrap as a whole; one-to-one rows stay a single unbroken line
        let group = null;
        for (let i = 0; i < r.n; i++) {
          if (!group || (!q.fig.match && i % 5 === 0)) line.append((group = el('span', 'lineup-five')));
          const gone = r.gone && i >= r.n - r.gone;
          group.append(el('span', 'lineup-pic' + (gone ? ' gone' : ''), r.icon));
        }
      }
      box.append(line);
    });
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', q.fig.rows.map(r => (r.empty ? '空盘子' : `${r.n} 个 ${r.icon}` + (r.gone ? `，划掉 ${r.gone} 个` : ''))).join('；'));
    return box;
  };

  PK.figures['lineup-big'] = q => el('div', 'lineup-big', q.fig.text);

  PK.figures['lineup-row'] = q => {
    const box = el('div', 'lineup-rowfig lineup-strip');
    const row = el('div', 'lineup-queue still');
    row.dataset.n = q.fig.animals.length;
    q.fig.animals.forEach(icon => row.append(el('span', 'lineup-animal', icon)));
    box.append(row, ends());
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', '从左到右：' + q.fig.animals.join(''));
    return box;
  };
})();
