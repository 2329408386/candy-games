// 字母小算式 (五年级上册·用字母表示数). Mode "expr": build the expression for a situation by tapping cards (letters,
// numbers, + − × ÷ and brackets; every card can be used again). Graded by substituting each set of values in q.tests
// into the child's expression and into q.target with exact fractions, so 5 × x and x × 5 are both right.
// q.wrong lists typical slips (they must not be equivalent; the tests check this).
(() => {
  'use strict';
  const { el, button } = PK;
  const OPS = ['+', '−', '×', '÷'];

  // ---- exact arithmetic on [numerator, denominator] ----
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
  const frac = (n, d = 1) => {
    if (!d) return null;
    const g = gcd(n, d) || 1, s = d < 0 ? -1 : 1;
    return [(s * n) / g, (s * d) / g];
  };
  const parseNumber = text => {
    const [whole, part = ''] = text.split('.');
    const d = 10 ** part.length;
    return frac(Number(whole + part), d);
  };
  const apply = (op, x, y) => {
    if (!x || !y) return null;
    if (op === '+') return frac(x[0] * y[1] + y[0] * x[1], x[1] * y[1]);
    if (op === '−') return frac(x[0] * y[1] - y[0] * x[1], x[1] * y[1]);
    if (op === '×') return frac(x[0] * y[0], x[1] * y[1]);
    return y[0] ? frac(x[0] * y[1], x[1] * y[0]) : null;
  };

  // Recursive descent: expr = term (± term)*, term = factor (×÷ factor)*, factor = number | letter | ( expr ).
  // Returns null when the tokens are not a whole expression.
  function evaluate(tokens, values) {
    let i = 0;
    const factor = () => {
      const t = tokens[i];
      if (t === '(') {
        i++;
        const v = expr();
        if (tokens[i] !== ')') throw Error('bracket');
        i++;
        return v;
      }
      if (t === undefined || OPS.includes(t) || t === ')') throw Error('factor');
      i++;
      if (/^\d+(\.\d+)?$/.test(t)) return parseNumber(t);
      if (!(t in values)) throw Error('letter');
      return frac(values[t]);
    };
    const term = () => {
      let v = factor();
      while (tokens[i] === '×' || tokens[i] === '÷') { const op = tokens[i++]; v = apply(op, v, factor()); }
      return v;
    };
    const expr = () => {
      let v = term();
      while (tokens[i] === '+' || tokens[i] === '−') { const op = tokens[i++]; v = apply(op, v, term()); }
      return v;
    };
    try {
      const v = expr();
      return i === tokens.length ? { v } : null;
    } catch (e) {
      return null;
    }
  }
  const same = (x, y) => x && y && x[0] === y[0] && x[1] === y[1];
  const equivalent = (q, tokens) => q.tests.every(values => {
    const a = evaluate(tokens, values), b = evaluate(q.target, values);
    return a && b && same(a.v, b.v);
  });
  const show = tokens => tokens.map((t, k) => (k && t !== ')' && tokens[k - 1] !== '(' ? ' ' : '') + t).join('');
  const fracText = x => (x ? (x[1] === 1 ? String(x[0]) : String(Number((x[0] / x[1]).toFixed(4)))) : '算不出');
  PK.lettersShow = show;

  PK.modes.expr = {
    init: () => ({ tokens: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-letters');
      wrap.append(el('p', 'prompt', q.prompt));
      const line = el('div', 'letters-line' + (ctx.result ? (ctx.result.correct ? ' right' : ' wrong') : ''));
      line.append(el('span', 'letters-label', q.ask || '式子：'));
      const built = el('span', 'letters-built', a.tokens.length ? show(a.tokens) : '点下面的卡片拼式子');
      if (!a.tokens.length) built.classList.add('empty');
      line.append(built);
      wrap.append(line);
      if (ctx.locked) return wrap;
      const cards = el('div', 'letters-cards');
      for (const t of q.tokens) {
        const kind = OPS.includes(t) ? ' op' : t === '(' || t === ')' ? ' bracket' : /^[a-z]$/.test(t) ? ' letter' : ' num';
        const b = button(t, () => ctx.change(s => s.tokens.push(t)), 'letters-card' + kind);
        b.setAttribute('aria-label', '加上 ' + t);
        cards.append(b);
      }
      wrap.append(cards);
      const tools = el('div', 'letters-tools');
      const back = button('⌫ 退一格', () => ctx.change(s => s.tokens.pop()), 'letters-tool');
      const clear = button('清空', () => ctx.change(s => (s.tokens = [])), 'letters-tool');
      back.disabled = clear.disabled = !a.tokens.length;
      tools.append(back, clear);
      wrap.append(tools);
      return wrap;
    },
    value(q, a) {
      if (!a.tokens.length) return { incomplete: '先点卡片拼出式子，再提交。' };
      if (!evaluate(a.tokens, q.tests[0])) return { incomplete: '式子还没拼完整，检查一下运算符号和括号。' };
      return { value: [...a.tokens] };
    },
    check: (q, value) => Array.isArray(value) && equivalent(q, value),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      if (!Array.isArray(value) || equivalent(q, value)) return '';
      const values = q.tests.find(v => { const x = evaluate(value, v), y = evaluate(q.target, v); return !(x && y && same(x.v, y.v)); }) || q.tests[0];
      const mine = evaluate(value, values), want = evaluate(q.target, values);
      const at = Object.entries(values).map(([k, v]) => `${k}＝${v}`).join('，');
      return `你拼的是 ${show(value)}。试一试：${at} 时，它等于 ${fracText(mine && mine.v)}，应该等于 ${fracText(want && want.v)}。`;
    },
  };
})();
