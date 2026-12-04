// 乘法口诀屋 (二年级上册·1—6 的表内乘法). Mode "array" (摆一摆): a 6×6 tray of empty dots; tapping a dot fills the
// rectangle from the top-left corner to it (几行，每行几个), then the child types the product. q.rows (几个) and
// q.cols (每行几个) are the wanted arrangement; q.swap also accepts q.cols rows of q.rows (a bare 3×5 may be 3 个 5 or
// 5 个 3). Figure "times-groups": plates of q.fig.icon, one plate per entry of q.fig.groups (乘加、乘减 pictures).
(() => {
  'use strict';
  const { el, button } = PK;
  const SIZE = 6;

  const shapeOk = (q, r, c) => (r === q.rows && c === q.cols) || (!!q.swap && r === q.cols && c === q.rows);

  PK.modes.array = {
    init: () => ({ r: 0, c: 0, parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-times-array');
      wrap.append(el('p', 'prompt', q.prompt));
      const tray = el('div', 'times-tray');
      for (let i = 0; i < SIZE; i++) {
        for (let j = 0; j < SIZE; j++) {
          const on = i < a.r && j < a.c;
          const dot = button('', () => ctx.change(s => {
            // tapping the corner again empties the tray
            if (s.r === i + 1 && s.c === j + 1) { s.r = 0; s.c = 0; } else { s.r = i + 1; s.c = j + 1; }
          }), 'times-dot' + (on ? ' on' : ''));
          dot.setAttribute('aria-label', `摆成 ${i + 1} 行，每行 ${j + 1} 个`);
          dot.disabled = ctx.locked;
          tray.append(dot);
        }
      }
      wrap.append(tray);
      wrap.append(el('p', 'times-now', a.r ? `摆了 ${a.r} 行，每行 ${a.c} 个` : '点一个圆点，就摆到那一行、那一列。'));
      if (ctx.result && !shapeOk(q, a.r, a.c)) wrap.append(el('p', 'times-want', `应该摆 ${q.rows} 行，每行 ${q.cols} 个${q.swap ? `（或 ${q.cols} 行，每行 ${q.rows} 个）` : ''}。`));
      wrap.append(PK.numberFields([{ before: '一共', answer: q.product, unit: '个' }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.r) return { incomplete: '先在上面点圆点摆一摆，再提交。' };
      if (!a.parts[0]) return { incomplete: '再填一填一共有几个。' };
      return { value: { r: a.r, c: a.c, total: a.parts[0] } };
    },
    check: (q, v) => shapeOk(q, v.r, v.c) && PK.sameNumber(v.total, q.product),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!shapeOk(q, v.r, v.c)) {
        if (v.r === q.cols && v.c === q.rows) return `${q.rows} 个 ${q.cols} 是 ${q.rows} 行，每行 ${q.cols} 个；你摆反了。`;
        return `要摆 ${q.rows} 行，每行 ${q.cols} 个，你摆了 ${v.r} 行，每行 ${v.c} 个。`;
      }
      return `摆对了！${q.rows} 个 ${q.cols} 是 ${q.product}，你填的是 ${v.total}。`;
    },
  };

  PK.figures['times-groups'] = q => {
    const row = el('div', 'times-plates');
    q.fig.groups.forEach(n => {
      const plate = el('div', 'times-plate');
      plate.append(el('span', 'times-items', q.fig.icon.repeat(n)));
      row.append(plate);
    });
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', q.fig.groups.map(n => `${n} 个`).join('、'));
    return row;
  };
})();
