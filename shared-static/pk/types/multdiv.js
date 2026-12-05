// 乘除小侦探 (二年级下册·数量间的乘除关系). Mode "groups": two rows of pictures that make 倍 visible. q.kind:
//   "times" 求一个数的几倍是多少: row 1 (q.names[0]) holds one group of q.a; the child taps ＋/－ to lay q.n copies of
//           that group in row 2 (q.names[1]). model = copies laid.
//   "ratio" 求一个数是另一个数的几倍: row 1 holds q.a, row 2 holds q.t; the child sets the circle size with ＋/－ and
//           row 2 is circled in groups of that size. model = circle size, right when it is q.a.
//   "base"  已知一个数的几倍是多少，求这个数: row 1 (q.names[0]) holds q.t; the child sets the size of each part so that
//           q.t splits into exactly q.n equal parts; row 2 (q.names[1]) shows one part. model = part size (q.a).
// Then the child picks × or ÷ and types the answer. Right only when model, operator and answer are all right.
// Value {model, op, typed}.
(() => {
  'use strict';
  const { el, button } = PK;
  const MAX = 9;
  const want = q => (q.kind === 'times' ? q.n : q.a);
  const op = q => (q.kind === 'times' ? '×' : '÷');
  const answer = q => (q.kind === 'times' ? q.t : q.kind === 'ratio' ? q.n : q.a);

  const pic = (q, cls = '') => el('span', 'multdiv-item' + cls, q.item);
  function group(q, n, cls = '') {
    const g = el('span', 'multdiv-group' + cls);
    for (let i = 0; i < n; i++) g.append(pic(q));
    return g;
  }
  function row(name, body, note) {
    const r = el('div', 'multdiv-row');
    const head = el('div', 'multdiv-name');
    head.append(el('b', '', name));
    if (note) head.append(el('span', 'multdiv-note', note));
    r.append(head, body);
    return r;
  }
  // t pictures circled in groups of size (0 = none circled); leftover pictures stay loose
  function circled(q, t, size) {
    const body = el('div', 'multdiv-items');
    const full = size ? Math.floor(t / size) : 0;
    for (let i = 0; i < full; i++) body.append(group(q, size, ' ring'));
    const loose = t - full * size;
    if (loose) body.append(group(q, loose, ' loose'));
    return body;
  }

  function stepper(a, ctx, text, min = 0) {
    const box = el('div', 'multdiv-step');
    const minus = button('－', () => ctx.change(s => (s.model = Math.max(min, s.model - 1))), 'multdiv-btn');
    const plus = button('＋', () => ctx.change(s => (s.model = Math.min(MAX, s.model + 1))), 'multdiv-btn');
    minus.disabled = ctx.locked || a.model <= min;
    plus.disabled = ctx.locked || a.model >= MAX;
    minus.setAttribute('aria-label', '少一个');
    plus.setAttribute('aria-label', '多一个');
    box.append(minus, el('span', 'multdiv-step-text', text), plus);
    return box;
  }

  function board(q, a, ctx) {
    const box = el('div', 'multdiv-board');
    const [A, B] = q.names;
    const u = q.unit;
    if (ctx.result) box.classList.add(a.model === want(q) ? 'right' : 'wrong');
    if (q.kind === 'times') {
      const r1 = el('div', 'multdiv-items');
      r1.append(group(q, q.a, ' ring'));
      box.append(row(A, r1, `${q.a} ${u}`));
      const r2 = el('div', 'multdiv-items');
      for (let i = 0; i < a.model; i++) r2.append(group(q, q.a, ' ring'));
      if (!a.model) r2.append(el('span', 'multdiv-empty', '还没有摆'));
      box.append(row(B, r2, '？'));
      if (!ctx.locked) {
        const tools = el('div', 'multdiv-tools');
        const minus = button('－ 拿走一份', () => ctx.change(s => (s.model = Math.max(0, s.model - 1))), 'multdiv-btn wide');
        const plus = button('＋ 再摆一份', () => ctx.change(s => (s.model = Math.min(MAX, s.model + 1))), 'multdiv-btn wide');
        minus.disabled = a.model <= 0;
        plus.disabled = a.model >= MAX;
        tools.append(minus, plus);
        box.append(tools);
      }
      box.append(el('p', 'multdiv-count', `${B}摆了 ${a.model} 份，每份 ${q.a} ${u}`));
    } else if (q.kind === 'ratio') {
      const r1 = el('div', 'multdiv-items');
      r1.append(group(q, q.a, ' given'));
      box.append(row(A, r1, `${q.a} ${u}`));
      box.append(row(B, circled(q, q.t, a.model), `${q.t} ${u}`));
      if (!ctx.locked) box.append(stepper(a, ctx, a.model ? `每 ${a.model} ${u}圈一份` : '每几个圈一份？'));
      const full = a.model ? Math.floor(q.t / a.model) : 0, left = q.t - full * a.model;
      box.append(el('p', 'multdiv-count', a.model ? `圈了 ${full} 份${left ? `，还剩 ${left} ${u}` : '，正好圈完'}` : '点 ＋ 选每份几个'));
    } else {
      box.append(row(A, circled(q, q.t, a.model), `${q.t} ${u}`));
      const r2 = el('div', 'multdiv-items');
      if (a.model) r2.append(group(q, a.model, ' given'));
      else r2.append(el('span', 'multdiv-empty', '？'));
      box.append(row(B, r2, '一份'));
      if (!ctx.locked) box.append(stepper(a, ctx, a.model ? `每份 ${a.model} ${u}` : '每份几个？'));
      const parts = a.model ? Math.floor(q.t / a.model) : 0, left = q.t - parts * a.model;
      box.append(el('p', 'multdiv-count', a.model
        ? `分成了 ${parts} 份${left ? `，还剩 ${left} ${u}` : ''}（要分成 ${q.n} 份）` : `把${A}的平均分成 ${q.n} 份`));
    }
    return box;
  }

  function ops(q, a, ctx) {
    const r = el('div', 'multdiv-ops');
    r.append(el('span', 'multdiv-hint', '用'));
    for (const [o, t] of [['×', '× 乘法'], ['÷', '÷ 除法']]) {
      let cls = 'multdiv-op' + (a.op === o ? ' on' : '');
      if (ctx.result && a.op === o) cls += o === op(q) ? ' right' : ' wrong';
      const b = button(t, () => ctx.change(s => (s.op = o)), cls);
      b.disabled = ctx.locked;
      r.append(b);
    }
    return r;
  }

  PK.modes.groups = {
    init: () => ({ model: 0, op: '', parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-multdiv');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(el('p', 'multdiv-task', q.task));
      wrap.append(board(q, a, ctx));
      wrap.append(ops(q, a, ctx));
      wrap.append(PK.numberFields([{ before: '得数', answer: String(answer(q)), unit: q.kind === 'ratio' ? '' : q.unit }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.model) return { incomplete: q.kind === 'times' ? '先点「＋ 再摆一份」摆一摆。' : '先点 ＋ 圈一圈、分一分。' };
      if (!a.op) return { incomplete: '选一选：用乘法还是除法？' };
      if (!a.parts[0]) return { incomplete: '最后把得数填上。' };
      return { value: { model: a.model, op: a.op, typed: a.parts[0] } };
    },
    check: (q, v) => !!v && v.model === want(q) && v.op === op(q) && PK.sameNumber(v.typed, answer(q)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const [A, B] = q.names;
      if (v.model !== want(q)) {
        if (q.kind === 'times') return `${B}的是${A}的 ${q.n} 倍，就是 ${q.n} 个 ${q.a}，要摆 ${q.n} 份。`;
        if (q.kind === 'ratio') return `按${A}的 ${q.a} 个一份来圈，看${B}的能圈几份。`;
        return v.model * q.n > q.t ? `每份太多了，不够分成 ${q.n} 份。每份要一样多。`
          : `每份要一样多，${q.n} 份正好分完 ${q.t} ${q.unit}。每份再多放一些。`;
      }
      if (v.op !== op(q)) {
        if (q.kind === 'times') return '求一个数的几倍是多少，用乘法。';
        if (q.kind === 'ratio') return '求一个数是另一个数的几倍，用除法。';
        return '已知一个数的几倍是多少，求这个数，用除法。';
      }
      if (!PK.sameNumber(v.typed, answer(q))) return `图和算法都对了，再算一算：${q.sentence}。`;
      return '';
    },
  };

  // n groups of `each` pictures (看图写算式, 平均分): q.pic = {item, groups, each, ring}
  PK.figures['multdiv-pic'] = q => {
    const p = q.pic;
    const box = el('div', 'multdiv-pic');
    const items = el('div', 'multdiv-items center');
    for (let i = 0; i < p.groups; i++) {
      const g = el('span', 'multdiv-group' + (p.ring === false ? ' loose' : ' ring'));
      for (let j = 0; j < p.each; j++) g.append(el('span', 'multdiv-item', p.item));
      items.append(g);
    }
    box.append(items);
    return box;
  };
})();
