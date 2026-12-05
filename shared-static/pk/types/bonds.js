// 数的分与合 (一年级上册·10 以内数的组成、加减法、连加连减). Mode "split": q.n things (q.icon) sit in rows; tapping
// the k-th one splits them into the first k (left plate) and the rest (right plate), and the 分合图 below fills itself
// (n on top, k and n−k under it). q.given {side: "left"|"right", value} asks for one split ("把 8 分成 3 和几");
// without it any split into two parts of at least 1 is right. Figures: bonds-tree (分合图 with a "?"),
// bonds-scene (连加连减 in pictures), bonds-brace (two groups under a 大括号).
(() => {
  'use strict';
  const { el, button, svg } = PK;

  // 分合图: top number, two branches, two numbers below; null shows an empty box, '?' a question mark.
  function tree(top, left, right, cls = '') {
    const cell = (x, y, v, extra) => {
      const empty = v === null || v === undefined || v === '';
      return `<rect x="${x - 26}" y="${y - 22}" width="52" height="44" rx="10" class="bonds-box${empty ? ' empty' : ''}${extra}"/>` +
        (empty ? '' : `<text x="${x}" y="${y + 1}" class="bonds-num${v === '?' ? ' ask' : ''}">${v}</text>`);
    };
    const html = `<svg viewBox="0 0 200 130" role="img" aria-label="${top} 可以分成 ${left ?? '几'} 和 ${right ?? '几'}">` +
      '<line x1="100" y1="44" x2="52" y2="86" class="bonds-branch"/><line x1="100" y1="44" x2="148" y2="86" class="bonds-branch"/>' +
      cell(100, 26, top, ' top') + cell(52, 104, left, ' left') + cell(148, 104, right, ' right') + '</svg>';
    return svg(html, 'bonds-tree ' + cls);
  }
  PK.bondsTree = tree;

  const partOk = (q, k) => k >= 1 && k <= q.n - 1;
  const fits = (q, k) => {
    if (!partOk(q, k)) return false;
    if (!q.given) return true;
    return (q.given.side === 'left' ? k : q.n - k) === q.given.value;
  };

  PK.modes.split = {
    init: () => ({ k: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-bonds');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'bonds-row');
      row.style.setProperty('--cols', Math.min(q.n, 5));
      for (let i = 1; i <= q.n; i++) {
        const side = !a.k ? '' : i <= a.k ? ' left' : ' right';
        const b = button(q.icon, () => ctx.change(s => (s.k = s.k === i ? 0 : i)), 'bonds-bead' + side);
        b.setAttribute('aria-label', `第 ${i} 个${a.k === i ? '，分在这里' : ''}`);
        b.disabled = ctx.locked;
        row.append(b);
      }
      wrap.append(row);
      const k = a.k;
      wrap.append(tree(q.n, k ? k : null, k ? q.n - k : null,
        ctx.result ? (ctx.result.correct ? 'right' : 'wrong') : ''));
      if (!ctx.locked) wrap.append(el('p', 'bonds-hint', k ? `左边 ${k} 个，右边 ${q.n - k} 个。再点它可以重分。` : '点一个：从第一个到它是一份，后面的是另一份。'));
      return wrap;
    },
    value: (q, a) => (a.k ? { value: a.k } : { incomplete: '先点一点，把它们分成两份。' }),
    check: (q, k) => fits(q, k),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, k) {
      if (typeof k !== 'number' || fits(q, k)) return '';
      if (!partOk(q, k)) return `要分成两份，每份至少 1 个。你分成了 ${k} 和 ${q.n - k}。`;
      const want = q.given.value, other = q.n - want;
      const mine = q.given.side === 'left' ? k : q.n - k;
      return `${q.given.side === 'left' ? '左' : '右'}边要有 ${want} 个，你分了 ${mine} 个。${q.n} 可以分成 ` +
        (q.given.side === 'left' ? `${want} 和 ${other}` : `${other} 和 ${want}`) + '，两份合起来是 ' + q.n + '。';
    },
  };

  PK.figures['bonds-tree'] = q => tree(q.fig.top, q.fig.left, q.fig.right);

  // 连加连减 in pictures: q.fig.steps [{text, icon, n, gone}] — gone steps are faded (游走了、吃掉了).
  PK.figures['bonds-scene'] = q => {
    const box = el('div', 'bonds-scene');
    for (const s of q.fig.steps) {
      const line = el('div', 'bonds-step' + (s.gone ? ' gone' : ''));
      line.append(el('span', 'bonds-step-text', s.text));
      line.append(el('span', 'bonds-step-icons', s.icon.repeat(s.n)));
      box.append(line);
    }
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', q.fig.steps.map(s => s.text + ' ' + s.n + ' 个').join('，'));
    return box;
  };

  // Two groups under a 大括号: q.fig {icon, a, b, total, ask: "total"|"a"|"b"}. When a part is asked, that group
  // is drawn as dashed boxes with a "?" (藏起来了).
  PK.figures['bonds-brace'] = q => {
    const f = q.fig;
    const box = el('div', 'bonds-brace');
    const groups = el('div', 'bonds-groups');
    for (const key of ['a', 'b']) {
      const g = el('div', 'bonds-group' + (f.ask === key ? ' hidden' : ''));
      g.append(el('span', 'bonds-group-icons', f.ask === key ? '？' : f.icon.repeat(f[key])));
      groups.append(g);
    }
    box.append(groups);
    box.append(svg('<svg viewBox="0 0 300 24" preserveAspectRatio="none"><path d="M4 2 Q4 12 20 12 L138 12 Q150 12 150 22 Q150 12 162 12 L280 12 Q296 12 296 2" class="bonds-curl"/></svg>', 'bonds-curly'));
    box.append(el('div', 'bonds-total', f.ask === 'total' ? '一共 ？ 个' : `一共 ${f.total} 个`));
    box.setAttribute('role', 'img');
    return box;
  };
})();
