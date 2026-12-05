// 数量关系图 (一年级下册·数量间的加减关系). Mode "partbar": a bar picture with labelled slots. q.kind "whole"/"part":
// one bar cut into two parts (slots p1, p2) with a brace over it (slot whole); "compare": a long bar (slot big), a
// shorter bar (slot small) and the dashed gap (slot diff). The child taps a slot, then a number chip (the story numbers
// and "?"); then picks ＋ or －; then types the answer. Right only when every slot holds q.place[key], the op is q.op
// and the answer is q.answer.
(() => {
  'use strict';
  const { el, button } = PK;
  const show = v => (v === '?' ? '？' : v);
  const keys = q => q.slots.map(s => s.key);
  const label = (q, k) => (q.slots.find(s => s.key === k) || {}).label || '';
  const ask = q => keys(q).find(k => q.place[k] === '?');
  const num = (q, k) => (q.place[k] === '?' ? q.answer : Number(q.place[k]));

  function slot(q, k, a, ctx) {
    const v = a.slots[k];
    let cls = 'partwhole-slot' + (v ? ' filled' : '') + (v === '?' ? ' ask' : '');
    if (a.sel === k && !ctx.locked) cls += ' sel';
    if (ctx.result) cls += v === q.place[k] ? ' right' : ' wrong';
    const b = button('', () => ctx.change(s => (s.sel = k)), cls);
    b.append(el('span', 'partwhole-slot-label', label(q, k)), el('b', 'partwhole-slot-val', v ? show(v) : '　'));
    b.setAttribute('aria-label', `${label(q, k)}${v ? '，放了 ' + show(v) : '，空格'}`);
    b.disabled = ctx.locked;
    return b;
  }

  const pct = (x, total) => Math.max(22, Math.min(78, Math.round((x / total) * 100)));

  function wholeBar(q, a, ctx) {
    const box = el('div', 'partwhole-bars whole');
    const top = el('div', 'partwhole-top');
    top.append(slot(q, 'whole', a, ctx));
    box.append(top, el('div', 'partwhole-brace'));
    const w1 = pct(num(q, 'p1'), num(q, 'p1') + num(q, 'p2'));
    const bar = el('div', 'partwhole-bar');
    const seg1 = el('span', 'partwhole-seg one'), seg2 = el('span', 'partwhole-seg two');
    seg1.style.width = w1 + '%';
    seg2.style.width = 100 - w1 + '%';
    bar.append(seg1, seg2);
    box.append(bar);
    const under = el('div', 'partwhole-under');
    const c1 = el('div', 'partwhole-cell'), c2 = el('div', 'partwhole-cell');
    c1.style.width = w1 + '%';
    c2.style.width = 100 - w1 + '%';
    c1.append(slot(q, 'p1', a, ctx));
    c2.append(slot(q, 'p2', a, ctx));
    under.append(c1, c2);
    box.append(under);
    return box;
  }

  function compareBar(q, a, ctx) {
    const box = el('div', 'partwhole-bars compare');
    const ws = pct(num(q, 'small'), num(q, 'big'));
    const row1 = el('div', 'partwhole-row');
    row1.append(slot(q, 'big', a, ctx));
    const bar1 = el('div', 'partwhole-bar');
    const seg = el('span', 'partwhole-seg one');
    seg.style.width = '100%';
    bar1.append(seg);
    row1.append(bar1);
    const row2 = el('div', 'partwhole-row');
    row2.append(slot(q, 'small', a, ctx));
    const bar2 = el('div', 'partwhole-bar');
    const s2 = el('span', 'partwhole-seg two'), gap = el('span', 'partwhole-seg gap');
    s2.style.width = ws + '%';
    gap.style.width = 100 - ws + '%';
    bar2.append(s2, gap);
    row2.append(bar2);
    const row3 = el('div', 'partwhole-row diff');
    row3.append(el('span', 'partwhole-spacer'));
    const under = el('div', 'partwhole-under');
    const pad = el('div', 'partwhole-cell'), cd = el('div', 'partwhole-cell gapcell');
    pad.style.width = ws + '%';
    cd.style.width = 100 - ws + '%';
    cd.append(el('div', 'partwhole-brace down'), slot(q, 'diff', a, ctx));
    under.append(pad, cd);
    row3.append(under);
    box.append(row1, row2, row3);
    return box;
  }

  function chips(q, a, ctx) {
    const row = el('div', 'partwhole-chips');
    row.append(el('span', 'partwhole-hint', a.sel ? `放进「${label(q, a.sel)}」：` : '先点上面一个格子'));
    for (const c of q.chips) {
      const b = button(show(c), () => ctx.change(s => {
        if (!s.sel) return;
        s.slots[s.sel] = c;
        const next = keys(q).find(k => !s.slots[k]);
        s.sel = next || null;
      }), 'partwhole-chip' + (c === '?' ? ' ask' : ''));
      b.setAttribute('aria-label', c === '?' ? '问号' : c);
      b.disabled = ctx.locked || !a.sel;
      row.append(b);
    }
    return row;
  }

  function ops(q, a, ctx) {
    const row = el('div', 'partwhole-ops');
    row.append(el('span', 'partwhole-hint', '用'));
    for (const [o, t] of [['+', '＋ 加法'], ['-', '－ 减法']]) {
      let cls = 'partwhole-op' + (a.op === o ? ' on' : '');
      if (ctx.result && a.op === o) cls += o === q.op ? ' right' : ' wrong';
      const b = button(t, () => ctx.change(s => (s.op = o)), cls);
      b.disabled = ctx.locked;
      row.append(b);
    }
    return row;
  }

  PK.modes.partbar = {
    init: q => ({ slots: {}, sel: q.slots[0].key, op: '', parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-partwhole');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(q.kind === 'compare' ? compareBar(q, a, ctx) : wholeBar(q, a, ctx));
      if (!ctx.locked) wrap.append(chips(q, a, ctx));
      wrap.append(ops(q, a, ctx));
      wrap.append(PK.numberFields([{ before: '得数', answer: String(q.answer), unit: q.units }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (keys(q).some(k => !a.slots[k])) return { incomplete: '先点一个格子，再点下面的数，把每个格子都放好。' };
      if (!keys(q).some(k => a.slots[k] === '?')) return { incomplete: '问题问的是哪个数？把 ？ 放进那个格子。' };
      if (!a.op) return { incomplete: '选一选：用加法还是减法？' };
      if (!a.parts[0]) return { incomplete: '最后把得数填上。' };
      const slots = {};
      keys(q).forEach(k => (slots[k] = a.slots[k]));
      return { value: { slots, op: a.op, typed: a.parts[0] } };
    },
    check: (q, v) => !!v && !!v.slots && keys(q).every(k => v.slots[k] === q.place[k]) && v.op === q.op
      && PK.sameNumber(v.typed, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !v.slots) return '';
      const want = ask(q);
      const at = keys(q).find(k => v.slots[k] === '?');
      if (at !== want) return `问题问的是「${label(q, want)}」，？ 要放在「${label(q, want)}」的格子里。`;
      const bad = keys(q).filter(k => v.slots[k] !== q.place[k]);
      if (bad.length) {
        return bad.length === 2 && v.slots[bad[0]] === q.place[bad[1]]
          ? `「${label(q, bad[0])}」和「${label(q, bad[1])}」的数放反了，再读一读题。`
          : `再读一读题：「${label(q, bad[0])}」是 ${show(q.place[bad[0]])}。`;
      }
      if (v.op !== q.op) {
        if (q.kind === 'whole') return '求总数用加法。';
        if (q.kind === 'part') return '知道总数和一部分，求另一部分用减法。';
        if (want === 'diff') return '求比另一个数多几、少几，用大数减小数。';
        if (want === 'big') return '较小数＋相差数＝较大数，用加法。';
        return '较大数－相差数＝较小数，用减法。';
      }
      if (!PK.sameNumber(v.typed, q.answer)) return `图和算法都对了，再算一算：${q.sentence}。`;
      return '';
    },
  };
})();
