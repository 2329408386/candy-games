// 小数除法搬家记 (五年级上册·小数除法). Mode "shift": 除数是小数的除法. The child moves the decimal points of the
// 被除数 and the 除数 together, one place per tap, until the 除数 is a whole number (0s the 被除数 runs out of are
// appended and marked 添的 0), then types the 商. Both steps are graded: q.moves is the number of decimal places of
// the 除数, q.quotient the exact 商. The other questions are choice and "fill" (types/modes.js).
(() => {
  'use strict';
  const { el, button } = PK;
  const MAX_MOVES = 4;

  // "7.56" moved k places right → { digits: [{d, added}], point: index of the point (null when whole) }.
  function moved(text, k) {
    const [int, frac = ''] = String(text).split('.');
    let digits = (int + frac).split('').map(d => ({ d, added: false }));
    let point = int.length + k;
    while (digits.length < point) digits.push({ d: '0', added: true });
    // leading 0s before the point disappear (0.36 → 36), but one digit always stays in front of the point
    while (point > 1 && digits[0].d === '0' && !digits[0].added) {
      digits = digits.slice(1);
      point -= 1;
    }
    return { digits, point: point < digits.length ? point : null };
  }
  const plain = n => n.digits.map(x => x.d).join('');
  const textOf = n => (n.point === null ? plain(n) : plain(n).slice(0, n.point) + '.' + plain(n).slice(n.point));

  function number(n, label) {
    const box = el('span', 'decidiv-number');
    box.setAttribute('aria-label', label + ' ' + textOf(n));
    n.digits.forEach((x, i) => {
      if (n.point === i) box.append(el('span', 'decidiv-point', '.'));
      box.append(el('span', 'decidiv-digit' + (x.added ? ' added' : ''), x.d));
    });
    return box;
  }

  PK.modes.shift = {
    init: () => ({ moves: 0, parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-decidiv');
      wrap.append(el('p', 'prompt', q.prompt));
      const board = el('div', 'decidiv-board');
      const top = moved(q.dividend, a.moves), bottom = moved(q.divisor, a.moves);
      const row = el('div', 'decidiv-row');
      row.append(number(top, '被除数'), el('span', 'decidiv-sign', '÷'), number(bottom, '除数'));
      board.append(row);
      const whole = bottom.point === null;
      const note = a.moves === 0 ? '原来的算式' : `小数点同时向右移了 ${a.moves} 位` + (top.digits.some(x => x.added) ? '（被除数位数不够，添 0 补足）' : '');
      board.append(el('p', 'decidiv-note' + (whole && a.moves ? ' ok' : ''), note + (whole && a.moves ? '，除数已经是整数了' : '')));
      if (ctx.result && a.moves !== q.moves) {
        const right = el('div', 'decidiv-row decidiv-right');
        right.append(el('span', 'decidiv-tag', '应该是'), number(moved(q.dividend, q.moves), '被除数'), el('span', 'decidiv-sign', '÷'), number(moved(q.divisor, q.moves), '除数'));
        board.append(right);
      }
      wrap.append(board);
      if (!ctx.locked) {
        const bar = el('div', 'decidiv-bar');
        const back = button('← 撤回一步', () => ctx.change(s => (s.moves = Math.max(0, s.moves - 1))), 'card decidiv-key');
        back.disabled = a.moves === 0;
        const go = button('小数点向右移一位 →', () => ctx.change(s => (s.moves = Math.min(MAX_MOVES, s.moves + 1))), 'card decidiv-key decidiv-go');
        go.disabled = a.moves >= MAX_MOVES;
        bar.append(back, go);
        wrap.append(bar);
      }
      wrap.append(PK.numberFields([{ before: `${q.dividend}÷${q.divisor}＝`, answer: q.quotient }], a, ctx, { decimal: true }));
      return wrap;
    },
    value(q, a) {
      if (a.moves === 0) return { incomplete: '先移动小数点，让除数变成整数。' };
      if (!a.parts[0]) return { incomplete: '再算出商，填在下面。' };
      return { value: { moves: a.moves, quotient: a.parts[0] } };
    },
    check: (q, value) => value.moves === q.moves && PK.sameNumber(value.quotient, q.quotient),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      if (value.moves < q.moves) return `小数点只移了 ${value.moves} 位，除数 ${textOf(moved(q.divisor, value.moves))} 还不是整数。`;
      if (value.moves > q.moves) return `小数点移了 ${value.moves} 位，多移了：除数变成整数就该停下（移 ${q.moves} 位）。`;
      return `小数点移对了，商算错了（你填的是 ${value.quotient}）。`;
    },
  };
})();
