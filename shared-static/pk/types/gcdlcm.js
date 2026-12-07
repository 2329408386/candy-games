// 公因数公倍数 (五年级下册·因数与倍数). Mode "commonpick": two rows of number chips — q.rowA (all factors of q.a, or
// its multiples up to q.top) and q.rowB (the same for q.b). The child taps every number that is in both rows (a tap
// toggles that number in both rows), then types the 最大公因数 (q.kind "factor") or 最小公倍数 (q.kind "multiple").
// Right only when the tapped set is exactly the common numbers and the typed number is the GCD / LCM.
// Value {picked: [sorted numbers], typed}.
(() => {
  'use strict';
  const { el, button } = PK;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const common = q => q.rowA.filter(x => q.rowB.includes(x));
  const target = q => (q.kind === 'factor' ? gcd(q.a, q.b) : (q.a * q.b) / gcd(q.a, q.b));
  const word = q => (q.kind === 'factor' ? '因数' : '倍数');
  const best = q => (q.kind === 'factor' ? '最大公因数' : '最小公倍数');
  const sorted = xs => [...xs].sort((x, y) => x - y);
  const sameSet = (xs, ys) => xs.length === ys.length && sorted(xs).every((x, i) => x === sorted(ys)[i]);

  function row(q, a, ctx, n, nums) {
    const box = el('div', 'gcdlcm-row');
    const head = el('div', 'gcdlcm-head');
    head.append(el('b', '', `${n} 的${word(q)}`));
    if (q.kind === 'multiple') head.append(el('span', 'gcdlcm-note', `（${q.top} 以内）`));
    box.append(head);
    const chips = el('div', 'gcdlcm-chips');
    const want = common(q);
    for (const x of nums) {
      const on = a.picked.includes(x);
      let cls = 'gcdlcm-chip' + (on ? ' on' : '');
      if (ctx.result) {
        if (on) cls += want.includes(x) ? ' right' : ' wrong';
        else if (want.includes(x)) cls += ' missed';
      }
      const b = button(String(x), () => ctx.change(s => {
        s.picked = s.picked.includes(x) ? s.picked.filter(y => y !== x) : sorted([...s.picked, x]);
      }), cls);
      b.disabled = ctx.locked;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      chips.append(b);
    }
    if (q.kind === 'multiple') chips.append(el('span', 'gcdlcm-more', '……'));
    box.append(chips);
    return box;
  }

  PK.modes.commonpick = {
    init: () => ({ picked: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-gcdlcm');
      wrap.append(el('p', 'prompt', q.prompt));
      const board = el('div', 'gcdlcm-board');
      board.append(row(q, a, ctx, q.a, q.rowA), row(q, a, ctx, q.b, q.rowB));
      wrap.append(board);
      const picked = a.picked.length ? a.picked.join('、') : '还没有点';
      wrap.append(el('p', 'gcdlcm-picked', `公${word(q)}：${picked}`));
      if (!ctx.locked) wrap.append(el('p', 'gcdlcm-tip', `点两行里都有的数（再点一下取消），再填${best(q)}。`));
      wrap.append(PK.numberFields([{ before: `${best(q)}是`, answer: String(target(q)) }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.picked.length) return { incomplete: `先点出两行里都有的数（公${word(q)}）。` };
      if (!a.parts[0]) return { incomplete: `再把${best(q)}填上。` };
      return { value: { picked: sorted(a.picked), typed: a.parts[0] } };
    },
    check: (q, v) => !!v && Array.isArray(v.picked) && sameSet(v.picked, common(q)) && PK.sameNumber(v.typed, target(q)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.picked)) return '';
      const want = common(q), t = target(q), typed = Number(v.typed);
      const extra = v.picked.filter(x => !want.includes(x));
      const missing = want.filter(x => !v.picked.includes(x));
      if (extra.length) {
        const x = extra[0];
        const other = q.rowA.includes(x) ? q.b : q.a;
        return `${x} 不是 ${other} 的${word(q)}（不在两行里都有），不是公${word(q)}。`;
      }
      if (missing.length) {
        if (q.kind === 'factor' && missing.includes(1)) return '1 是任何两个数的公因数，别漏了 1。';
        return `还漏了 ${missing.length} 个公${word(q)}，两行都再看一看。`;
      }
      if (typed === t) return '';
      if (q.kind === 'factor') {
        if (want.includes(typed)) return `${typed} 是公因数，但最大公因数是公因数里最大的那个。`;
        return `最大公因数要从你点出的公因数里找最大的。`;
      }
      if (typed === q.a * q.b && t !== typed) return `最小公倍数不一定是两数的乘积（${q.a} 和 ${q.b} 不互质），看公倍数里最小的那个。`;
      if (want.includes(typed)) return `${typed} 是公倍数，但最小公倍数是公倍数里最小的那个。`;
      return '最小公倍数要从你点出的公倍数里找最小的。';
    },
  };
})();
