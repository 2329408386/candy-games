// 百分数小店 (六年级上册·第五单元 百分数). Load after modes.js and frac.js.
// Mode "hundred" (涂百格): a 10×10 grid is the unit “1”. q.kind "shade": tap cells to shade exactly q.target of them
// (the button at the start of each row fills or clears that row of 10); with q.ask the child also types the
// percentage. q.kind "read": q.target cells are already shaded and the child types the percentage. Right only when the
// shaded count is q.target and, when asked, the typed number equals q.answer.
// Figures: percent-table (a group's scores with the 达标线 marked), percent-tag (a price tag: 原价 and 几折).
(() => {
  'use strict';
  const { el, button } = PK;
  const N = 100;

  const count = cells => cells.filter(Boolean).length;

  function grid(q, a, ctx) {
    const box = el('div', 'percent-grid');
    const read = q.kind === 'read';
    for (let r = 0; r < 10; r++) {
      const row = el('div', 'percent-row');
      if (!read) {
        const full = a.cells.slice(r * 10, r * 10 + 10).every(Boolean);
        const rb = button(full ? '−' : '＋10', () => ctx.change(s => {
          const on = !s.cells.slice(r * 10, r * 10 + 10).every(Boolean);
          for (let c = 0; c < 10; c++) s.cells[r * 10 + c] = on;
        }), 'percent-rowbtn');
        rb.setAttribute('aria-label', `${full ? '擦掉' : '涂满'}第 ${r + 1} 行`);
        rb.disabled = ctx.locked;
        row.append(rb);
      }
      for (let c = 0; c < 10; c++) {
        const i = r * 10 + c;
        const on = read ? i < q.target : a.cells[i];
        let cls = 'percent-cell' + (on ? ' on' : '');
        if (ctx.result && !read) {
          const n = count(a.cells);
          if (n !== q.target) cls += ' off';
        }
        if (read) row.append(el('span', cls));
        else {
          const b = button('', () => ctx.change(s => (s.cells[i] = !s.cells[i])), cls);
          b.setAttribute('aria-label', `第 ${r + 1} 行第 ${c + 1} 格${on ? '，已涂' : ''}`);
          b.disabled = ctx.locked;
          row.append(b);
        }
      }
      box.append(row);
    }
    return box;
  }

  PK.modes.hundred = {
    init: () => ({ cells: Array(N).fill(false), parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-percent');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(grid(q, a, ctx));
      if (q.kind !== 'read') {
        const n = count(a.cells);
        wrap.append(el('p', 'percent-count', `已涂 ${n} 格，共 100 格`));
      }
      if (q.ask) {
        wrap.append(PK.numberFields([{ before: q.kind === 'read' ? '涂色部分占' : '涂色部分是', answer: q.answer, unit: '%' }], a, ctx, { digits: 3 }));
      }
      return wrap;
    },
    value(q, a) {
      const n = count(a.cells);
      if (q.kind !== 'read' && !n) return { incomplete: '先在百格图里涂色，再提交。' };
      if (q.ask && !a.parts[0]) return { incomplete: '再把百分数填在下面。' };
      return { value: { count: q.kind === 'read' ? q.target : n, typed: q.ask ? a.parts[0] : '' } };
    },
    check: (q, v) => !!v && v.count === q.target && (!q.ask || PK.sameNumber(v.typed, q.answer)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v !== 'object') return '';
      if (v.count !== q.target) {
        const d = v.count - q.target;
        const tip = Math.abs(d) % 10 === 0 ? `差了 ${Math.abs(d) / 10} 行` : `${d > 0 ? '多' : '少'}涂了 ${Math.abs(d)} 格`;
        return `${q.answer}% 就是 100 份里的 ${q.answer} 份，要涂 ${q.target} 格；你涂了 ${v.count} 格，${tip}。`;
      }
      if (q.ask && PK.sameNumber(v.typed, N - q.target)) return `${100 - q.target}% 是没涂色的部分，问的是涂色部分。`;
      if (q.ask && !PK.sameNumber(v.typed, q.answer)) return `涂了 ${q.target} 格，占 100 格的 ${q.target}/100，就是 ${q.answer}%。`;
      return '';
    },
  };

  // ---- figures ----
  PK.figures['percent-table'] = q => {
    const { scores, line } = q.table;
    const box = el('div', 'percent-table');
    box.append(el('div', 'percent-table-head', `测试成绩（达标线 ${line} 分）`));
    const list = el('div', 'percent-scores');
    for (const s of scores) list.append(el('span', 'percent-score', String(s)));
    box.append(list);
    return box;
  };

  PK.figures['percent-tag'] = q => {
    const { name, orig, zhe } = q.tag;
    const box = el('div', 'percent-tag');
    box.append(el('div', 'percent-tag-name', name));
    box.append(el('div', 'percent-tag-orig', `原价 ${orig} 元`));
    box.append(el('div', 'percent-tag-zhe', `${zhe}折`));
    return box;
  };
})();
