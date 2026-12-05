// 分数除法变乘法 (六年级上册·分数除法). Mode "flip": q.a ÷ q.b shown as three cards. The child taps "÷" to turn it
// into "×" and taps the divisor to flip it to its reciprocal (an integer 3 becomes 1/3); the dividend can be tapped
// too (it flips — a mistake caught on submit). Then the result goes in fraction boxes (types/frac.js, lowest terms;
// a whole-number result has one plain box). Right only when ÷ became ×, only the divisor was flipped, and the
// result is right. Needs frac.js (PK.fracText, PK.fracFields, PK.fracCheck, PK.parseFrac).
(() => {
  'use strict';
  const { el, button } = PK;

  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const show = ({ n, d }) => (d === 1 ? String(n) : `${n}/${d}`);
  const recip = s => { const { n, d } = PK.parseFrac(s); return show({ n: d, d: n }); };
  const reduce = ({ n, d }) => { const g = gcd(n, d); return { n: n / g, d: d / g }; };
  const fields = q => [PK.parseFrac(q.answer).d === 1 ? { answer: q.answer } : { frac: true, answer: q.answer }];

  function card(content, cls, onTap, ctx, label) {
    const b = button('', onTap, 'fracdiv-card ' + cls);
    b.append(PK.fracText(content));
    b.setAttribute('aria-label', label);
    b.disabled = ctx.locked;
    return b;
  }

  PK.modes.flip = {
    init: q => ({ op: false, fa: false, fb: false, parts: Array(PK.fracCheck.total({ fields: fields(q) })).fill(''), active: 0, shake: '' }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-fracdiv');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'fracdiv-row');
      const A = a.fa ? recip(q.a) : q.a, B = a.fb ? recip(q.b) : q.b;
      const res = ctx.result;
      row.append(
        card(A, 'num' + (a.fa ? ' flipped' : '') + (a.shake === 'a' ? ' shake' : '') + (res && a.fa ? ' bad' : ''),
          () => ctx.change(s => { s.fa = !s.fa; s.shake = 'a'; }), ctx, `被除数 ${A}，点一下翻成倒数`),
        card(a.op ? '×' : '÷', 'op' + (a.op ? ' flipped' : '') + (res ? (a.op ? ' good' : ' bad') : ''),
          () => ctx.change(s => { s.op = !s.op; s.shake = ''; }), ctx, a.op ? '乘号，点一下变回除号' : '除号，点一下变成乘号'),
        card(B, 'num' + (a.fb ? ' flipped' : '') + (res ? (a.fb ? ' good' : ' bad') : ''),
          () => ctx.change(s => { s.fb = !s.fb; s.shake = ''; }), ctx, `除数 ${B}，点一下翻成倒数`),
        el('span', 'fracdiv-eq', '＝'),
      );
      wrap.append(row);
      const labels = el('div', 'fracdiv-labels');
      labels.append(el('span', '', '被除数'), el('span', '', a.op ? '乘号' : '除号'), el('span', '', a.fb ? '除数的倒数' : '除数'), el('span', ''));
      wrap.append(labels);
      if (!ctx.locked) {
        const steps = el('div', 'fracdiv-steps nofrac');
        [['① ÷ 变 ×', a.op], ['② 除数变倒数', a.fb], ['③ 填最简分数', false]].forEach(([t, done]) =>
          steps.append(el('span', 'fracdiv-step' + (done ? ' done' : ''), t + (done ? ' ✓' : ''))));
        wrap.append(steps);
      }
      wrap.append(PK.fracFields(fields(q), a, ctx));
      return wrap;
    },
    value(q, a) {
      if (a.parts.some(v => !v)) return { incomplete: '把得数填完整（分子和分母），再提交。' };
      return { value: { op: a.op, fa: a.fa, fb: a.fb, parts: [...a.parts] } };
    },
    check(q, v) {
      const f = fields(q)[0];
      return !!v && v.op && v.fb && !v.fa && PK.fracCheck.fieldRight(f, PK.fracCheck.typed(f, v.parts, 0));
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      if (v.fa) return '除以一个数等于乘它的倒数，被除数不变，不要把被除数翻过来。';
      if (!v.op) return '除号也要变成乘号：除以一个数，等于乘这个数的倒数。';
      if (!v.fb) return '除数要变成它的倒数，再相乘。';
      const f = fields(q)[0], t = PK.fracCheck.typed(f, v.parts, 0);
      if (!t) return '';
      const x = PK.parseFrac(q.a), y = PK.parseFrac(q.b), noflip = reduce({ n: x.n * y.n, d: x.d * y.d });
      const got = t.plain !== undefined ? PK.parseFrac(t.plain) : t;
      if (!got || !got.d) return '';
      const want = PK.parseFrac(q.answer);
      if (t.plain === undefined && got.n * want.d === want.n * got.d && !t.reduced) return '得数对了，但还要约分，写成最简分数。';
      if (got.n * noflip.d === noflip.n * got.d) return `你算的是 ${q.a} × ${q.b}，要乘的是除数的倒数 ${recip(q.b)}。`;
      return '';
    },
  };
})();
