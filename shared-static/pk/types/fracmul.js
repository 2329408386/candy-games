// 分数乘法涂一涂 (六年级上册·第二单元 分数乘法). Needs frac.js. Mode "shade":
//  kind "of": "a/b 的 c/d" on one rectangle split into q.b columns and q.d rows. Step ① taps columns to shade a/b
//    (any a columns), step ② taps rows to take c/d of the shaded part; the overlap is the product. Then the product
//    goes in a fraction box (lowest terms). Right only with exactly a columns, exactly c rows and the right fraction.
//  kind "times": "a/b × n" as n bars of q.b cells; tap cells to shade a/b of every bar, then type the total
//    (q.answer may be a whole number — then a plain box). Right only when every bar has exactly a cells shaded.
// Figure "fracmul-bar": q.bar = {parts, shaded, label} — a strip with some parts shaded (for meaning questions).
(() => {
  'use strict';
  const { el, button } = PK;
  const field = q => (String(q.answer).includes('/') ? { frac: true, answer: q.answer } : { answer: String(q.answer) });
  const before = q => (q.kind === 'of' ? `${q.a}/${q.b} 的 ${q.c}/${q.d} ＝` : `${q.a}/${q.b} × ${q.n} ＝`);
  const toggle = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const answerRight = (q, parts) => {
    const f = field(q);
    return PK.fracCheck.fieldRight(f, PK.fracCheck.typed(f, parts, 0));
  };

  function ofGrid(q, a, ctx) {
    const box = el('div', 'fracmul-model');
    const steps = el('div', 'fracmul-steps');
    [[1, `① 竖条涂 ${q.a}/${q.b}`], [2, `② 横行涂它的 ${q.c}/${q.d}`]].forEach(([s, label]) => {
      const b = button(label, () => ctx.change(st => (st.step = s)), 'fracmul-step' + (a.step === s ? ' on' : ''));
      b.disabled = ctx.locked;
      steps.append(b);
    });
    box.append(steps);
    const grid = el('div', 'fracmul-grid');
    grid.style.gridTemplateColumns = `repeat(${q.b}, 1fr)`;
    grid.style.aspectRatio = `${Math.max(q.b, 3)} / ${Math.max(q.d, 2) * 0.75}`;
    for (let r = 0; r < q.d; r++) {
      for (let c = 0; c < q.b; c++) {
        const col = a.cols.includes(c), row = a.rows.includes(r);
        let cls = 'fracmul-cell' + (col ? ' col' : '') + (row ? ' row' : '') + (col && row ? ' both' : '');
        const cell = button('', () => ctx.change(st => {
          if (st.step === 1) st.cols = toggle(st.cols, c);
          else st.rows = toggle(st.rows, r);
        }), cls);
        cell.setAttribute('aria-label', `第${r + 1}行第${c + 1}列`);
        cell.disabled = ctx.locked;
        grid.append(cell);
      }
    }
    box.append(grid);
    box.append(el('p', 'fracmul-count', `竖条已涂 ${a.cols.length} 条（共 ${q.b} 条）；横行已选 ${a.rows.length} 行（共 ${q.d} 行）`));
    if (ctx.result && !ctx.result.correct) {
      box.append(el('p', 'fracmul-why', `涂 ${q.a} 条竖条，再选 ${q.c} 行：重叠的有 ${q.a}×${q.c}＝${q.a * q.c} 格，一共 ${q.b}×${q.d}＝${q.b * q.d} 格。`));
    }
    return box;
  }

  function timesBars(q, a, ctx) {
    const box = el('div', 'fracmul-model');
    const list = el('div', 'fracmul-bars');
    for (let i = 0; i < q.n; i++) {
      const bar = el('div', 'fracmul-bar');
      bar.style.gridTemplateColumns = `repeat(${q.b}, 1fr)`;
      for (let k = 0; k < q.b; k++) {
        const on = a.bars[i].includes(k);
        const cell = button('', () => ctx.change(st => (st.bars[i] = toggle(st.bars[i], k))), 'fracmul-cell' + (on ? ' col' : ''));
        cell.setAttribute('aria-label', `第${i + 1}条的第${k + 1}格`);
        cell.disabled = ctx.locked;
        bar.append(cell);
      }
      const line = el('div', 'fracmul-barline');
      line.append(bar, el('span', 'fracmul-barnote', `${a.bars[i].length}/${q.b}`));
      list.append(line);
    }
    box.append(list);
    box.append(el('p', 'fracmul-count', `每条涂出 ${q.a}/${q.b}，一共 ${q.n} 个 ${q.a}/${q.b}。`));
    return box;
  }

  PK.modes.shade = {
    init: q => ({
      step: 1, cols: [], rows: [], bars: Array.from({ length: q.n || 0 }, () => []),
      parts: Array(PK.fracCheck.boxes(field(q))).fill(''), active: 0,
    }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-fracmul');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(q.kind === 'of' ? ofGrid(q, a, ctx) : timesBars(q, a, ctx));
      wrap.append(PK.fracFields([{ before: before(q), ...field(q) }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (q.kind === 'of') {
        if (!a.cols.length) return { incomplete: `先在 ① 涂出 ${q.a}/${q.b}：点竖条。` };
        if (!a.rows.length) return { incomplete: `再点 ②，选横行涂出它的 ${q.c}/${q.d}。` };
      } else if (a.bars.every(b => !b.length)) return { incomplete: `先在每一条里涂出 ${q.a}/${q.b}。` };
      if (a.parts.some(v => !v)) return { incomplete: '涂好了，再把积填在下面（分子和分母都要填）。' };
      return { value: q.kind === 'of' ? { cols: [...a.cols], rows: [...a.rows], parts: [...a.parts] }
        : { bars: a.bars.map(b => [...b]), parts: [...a.parts] } };
    },
    check(q, v) {
      if (!v || !v.parts) return false;
      const drawn = q.kind === 'of' ? v.cols.length === q.a && v.rows.length === q.c
        : v.bars.length === q.n && v.bars.every(b => b.length === q.a);
      return drawn && answerRight(q, v.parts);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !v.parts) return '';
      if (q.kind === 'of') {
        if (v.cols.length !== q.a) return `先涂出 ${q.a}/${q.b}：${q.b} 条竖条里涂 ${q.a} 条（你涂了 ${v.cols.length} 条）。`;
        if (v.rows.length !== q.c) return `再在涂色部分里涂出它的 ${q.c}/${q.d}：${q.d} 行里选 ${q.c} 行（你选了 ${v.rows.length} 行）。`;
      } else {
        const bad = v.bars.findIndex(b => b.length !== q.a);
        if (bad >= 0) return `每一条都要涂出 ${q.a}/${q.b}：第 ${bad + 1} 条涂了 ${v.bars[bad].length} 格。`;
      }
      const t = PK.fracCheck.typed(field(q), v.parts, 0);
      if (t && field(q).frac) {
        const want = PK.parseFrac(q.answer);
        if (t.d > 0 && t.n * want.d === want.n * t.d && !t.reduced) return '积对了，但还要约分，写成最简分数。';
        if (q.kind === 'of' && t.n === q.a + q.c && t.d === q.b + q.d) return '分数乘分数不是分子加分子：分子乘分子、分母乘分母。';
      }
      if (q.kind === 'times' && t && t.n === q.a * q.n && t.d === q.b * q.n) return '分数乘整数，分母不变：只用分子乘整数。';
      if (answerRight(q, v.parts)) return '';
      return q.kind === 'of' ? `涂得对，再数一数：重叠的格数做分子，总格数做分母，再约分。`
        : `涂得对，再算一算：${q.a}/${q.b} × ${q.n}，分子 ${q.a}×${q.n}，分母 ${q.b} 不变，能约分的要约分。`;
    },
  };

  // a strip split into parts, some shaded: for "表示什么" questions
  PK.figures['fracmul-bar'] = q => {
    const box = el('div', 'fracmul-figure');
    for (const row of q.bars) {
      const line = el('div', 'fracmul-barline');
      const bar = el('div', 'fracmul-bar still');
      bar.style.gridTemplateColumns = `repeat(${row.parts}, 1fr)`;
      for (let k = 0; k < row.parts; k++) bar.append(el('span', 'fracmul-cell' + (k < row.shaded ? ' col' : '')));
      line.append(bar);
      if (row.label) line.append(el('span', 'fracmul-barnote', row.label));
      box.append(line);
    }
    return box;
  };
})();
