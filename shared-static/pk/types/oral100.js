// 口算小火车 (一年级下册·100 以内的口算加、减法). Mode "regroup": a 十位 | 个位 mat that starts at q.a (bundles of
// ten and single sticks). For q.a ＋/－ q.b the child puts on or takes away sticks (一根) and bundles (一捆); 个位
// may hold up to 19 loose sticks, so a carry needs "捆成一捆" (10 根 → 1 捆) and a borrow needs "拆开一捆" (1 捆 → 10
// 根). Then the child types the result. Right only when the mat shows q.answer with no 10 loose sticks left over and
// the typed number is q.answer. q.kind: "ones" (b is one digit) or "tens" (b is whole tens).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const MAX_ONES = 19, MAX_TENS = 10;

  const STICK = '<rect x="1" y="1" width="9" height="58" rx="4" fill="#f2b049" stroke="#b97818" stroke-width="1.5"/>';
  const stick = () => svg(`<svg viewBox="0 0 11 60" role="img" aria-label="一根小棒">${STICK}</svg>`, 'oral100-stick');
  function bundle() {
    let s = '';
    for (let i = 0; i < 10; i++) s += `<g transform="translate(${2 + i * 3.4} 0)">${STICK}</g>`;
    s += '<rect x="0" y="25" width="45" height="10" rx="3" fill="#d6453d"/>';
    return svg(`<svg viewBox="0 0 46 60" role="img" aria-label="一捆小棒（10 根）">${s}</svg>`, 'oral100-bundle');
  }
  const sign = q => (q.op === '+' ? '＋' : '－');
  const carries = q => (q.op === '+' ? q.a % 10 + q.b % 10 >= 10 : q.a % 10 < q.b % 10);

  function column(name, kind, count, unit, buttons) {
    const col = el('div', 'oral100-col ' + kind);
    col.append(el('div', 'oral100-head', name));
    const area = el('div', 'oral100-area');
    for (let i = 0; i < count; i++) area.append(kind === 'tens' ? bundle() : stick());
    col.append(area, el('div', 'oral100-count', `${count} ${unit}`));
    if (buttons) col.append(buttons);
    return col;
  }

  PK.modes.regroup = {
    init: q => ({ tens: Math.floor(q.a / 10), ones: q.a % 10, moved: 0, parts: [''], active: 0, note: '' }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-oral100');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(el('div', 'oral100-sum', `${q.a} ${sign(q)} ${q.b} ＝ ？`));
      const result = ctx.result ? (ctx.result.correct ? ' right' : ' wrong') : '';
      const mat = el('div', 'oral100-mat' + result);
      const set = f => ctx.change(s => { s.note = ''; f(s); });
      const pair = (minusLabel, plusLabel, onMinus, onPlus, minusOff, plusOff) => {
        if (ctx.locked) return null;
        const row = el('div', 'oral100-btns');
        const m = button(minusLabel, onMinus, 'oral100-btn');
        const p = button(plusLabel, onPlus, 'oral100-btn plus');
        m.disabled = minusOff;
        p.disabled = plusOff;
        row.append(m, p);
        return row;
      };
      mat.append(
        column('十位', 'tens', a.tens, '捆', pair('－一捆', '＋一捆',
          () => set(s => { s.tens -= 1; }), () => set(s => { s.tens += 1; }), a.tens <= 0, a.tens >= MAX_TENS)),
        column('个位', 'ones', a.ones, '根', pair('－一根', '＋一根',
          () => set(s => { s.ones -= 1; s.moved -= 1; }),
          () => set(s => {
            if (s.ones >= MAX_ONES) { s.note = '个位的小棒太多了，先把 10 根捆成一捆。'; return; }
            s.ones += 1; s.moved += 1;
          }), a.ones <= 0, false)),
      );
      wrap.append(mat);
      if (!ctx.locked) {
        const tools = el('div', 'oral100-tools');
        const bind = button('捆成一捆 →', () => set(s => { s.ones -= 10; s.tens += 1; }), 'oral100-tool');
        bind.disabled = a.ones < 10 || a.tens >= MAX_TENS;
        const open = button('← 拆开一捆', () => set(s => { s.tens -= 1; s.ones += 10; }), 'oral100-tool');
        open.disabled = a.tens < 1 || a.ones >= 10;
        const reset = button('重新摆', () => set(s => { s.tens = Math.floor(q.a / 10); s.ones = q.a % 10; s.moved = 0; }), 'oral100-reset');
        tools.append(open, bind, reset);
        wrap.append(tools);
        const moved = a.moved > 0 ? `已放上 ${a.moved} 根` : a.moved < 0 ? `已拿走 ${-a.moved} 根` : '';
        let tip = a.ones >= 10 ? '个位满十了，捆成一捆放到十位。' : '按 ＋ 放上，按 － 拿走；个位不够拿就拆开一捆。';
        if (a.note) tip = a.note;
        wrap.append(el('p', 'oral100-hint' + (a.ones >= 10 || a.note ? ' warn' : ''), (moved ? moved + '。' : '') + tip));
      }
      wrap.append(PK.numberFields([{ before: `${q.a} ${sign(q)} ${q.b} ＝`, answer: q.answer }], a, ctx, { digits: 3 }));
      return wrap;
    },
    value(q, a) {
      if (!a.parts[0]) return { incomplete: '摆好小棒，再填得数。' };
      return { value: { tens: a.tens, ones: a.ones, typed: a.parts[0] } };
    },
    check(q, v) {
      return !!v && v.ones <= 9 && v.tens * 10 + v.ones === q.answer && PK.sameNumber(v.typed, q.answer);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const t = Math.floor(q.answer / 10), o = q.answer % 10, made = v.tens * 10 + v.ones;
      if (v.ones >= 10) return q.op === '+' ? '个位满十要捆成一捆，向十位进 1。' : `个位还有 ${v.ones} 根，满十要捆成一捆放回十位。`;
      const typed = Number(v.typed);
      // what the typed number says about the method
      let why = '';
      if (q.kind === 'tens') {
        const wrongPlace = q.op === '+' ? q.a + q.b / 10 : q.a - q.b / 10;
        if (typed === wrongPlace) why = `${q.b} 是 ${q.b / 10} 个十，要${q.op === '+' ? '加' : '减'}在十位上：十位${q.op === '+' ? '加' : '减'}十位。`;
      } else if (carries(q)) {
        if (q.op === '+' && typed === q.answer - 10) why = '个位满十，向十位进 1，十位要多 1。';
        if (q.op === '-') {
          const flipped = (Math.floor(q.a / 10)) * 10 + (q.b - q.a % 10);
          if (typed === flipped) why = `个位 ${q.a % 10} 不够减 ${q.b}，不能倒过来用 ${q.b}－${q.a % 10}，要从十位退 1。`;
          else if (typed === q.answer + 10) why = '从十位退了 1，十位要少 1。';
        }
      }
      if (made === q.answer) return why || `小棒摆对了，是 ${q.answer}，再看看填的得数。`;
      if (made === q.a) return why || `还没有${q.op === '+' ? '放上' : '拿走'} ${q.b}${q.kind === 'tens' ? `（${q.b / 10} 捆）` : ' 根'}。`;
      if (why) return why;
      if (q.kind === 'ones' && carries(q) && q.op === '-' && v.moved === 0) return '个位不够减，要拆开一捆，再拿走。';
      return `得数是 ${q.answer}：十位 ${t} 捆，个位 ${o} 根。`;
    },
  };
})();
