// 因数倍数筛一筛 (五年级下册·因数与倍数). Mode "sieve": a number board q.board = [lo, hi] (rows of 10, lo ends in 1,
// hi in 0). The child taps cells to pick the numbers with the property in q.calc:
//   {kind: "mult", ds: [3] | [2, 5] | …}  multiples of every d;  {kind: "odd"};  {kind: "prime"};  {kind: "composite"};
//   {kind: "factor", n}  the factors of n.
// Right only when the picked set equals q.answer. Value: the sorted picked numbers.
(() => {
  'use strict';
  const { el, button } = PK;

  const sorted = xs => [...xs].sort((a, b) => a - b);
  const same = (a, b) => a.length === b.length && sorted(a).every((x, i) => x === sorted(b)[i]);
  const split = n => { for (let d = 2; d < n; d++) if (n % d === 0) return `${d}×${n / d}`; return ''; };
  const dsum = n => String(n).split('').reduce((s, c) => s + Number(c), 0);

  // why n belongs (yes) or not (no) — one short sentence for the hint
  function reason(calc, n, yes) {
    const k = calc.kind;
    if (k === 'mult') {
      const why = d => {
        if (d === 2) return `${n} 的个位是 ${n % 10}，${n % 2 ? '不' : ''}是 2 的倍数`;
        if (d === 5) return `${n} 的个位是 ${n % 10}，${n % 5 ? '不' : ''}是 5 的倍数`;
        return `${n} 的各位数字和是 ${dsum(n)}，${n % 3 ? '不' : ''}是 3 的倍数`;
      };
      if (yes && calc.ds.length === 1) return why(calc.ds[0]) + '，要点。';
      if (yes) {
        const bits = [];
        if (calc.ds.includes(2) && calc.ds.includes(5)) bits.push(`个位是 0`);
        else {
          if (calc.ds.includes(2)) bits.push(`个位是 ${n % 10}`);
          if (calc.ds.includes(5)) bits.push(`个位是 ${n % 10}`);
        }
        if (calc.ds.includes(3)) bits.push(`各位数字和是 ${dsum(n)}`);
        return `${n} 的${bits.join('，')}，同时是 ${calc.ds.join('、')} 的倍数，要点。`;
      }
      const bad = calc.ds.find(d => n % d);
      return why(bad) + '，不用点。';
    }
    if (k === 'odd') return yes ? `${n} 不是 2 的倍数，是奇数，要点。` : `${n} 是 2 的倍数，是偶数，不用点。`;
    if (k === 'prime') {
      if (yes) return `${n} 只有 1 和 ${n} 两个因数，是质数，要点。`;
      return n === 1 ? '1 既不是质数也不是合数，不用点。' : `${n}＝${split(n)}，是合数，不用点。`;
    }
    if (k === 'composite') {
      if (yes) return `${n}＝${split(n)}，除了 1 和 ${n} 还有别的因数，是合数，要点。`;
      return n === 1 ? '1 既不是质数也不是合数，不用点。' : `${n} 只有 1 和它本身两个因数，是质数，不用点。`;
    }
    const m = calc.n;
    return yes ? `${m}÷${n}＝${m / n}，${n} 是 ${m} 的因数，要点。` : `${m}÷${n} 有余数，${n} 不是 ${m} 的因数。`;
  }

  PK.modes.sieve = {
    init: () => ({ picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-factors');
      wrap.append(el('p', 'prompt', q.prompt));
      const want = ctx.result ? q.answer : null;
      const [lo, hi] = q.board;
      const box = el('div', 'factors-board');
      for (let n = lo; n <= hi; n++) {
        const on = a.picked.includes(n);
        let cls = 'factors-cell' + (n >= 100 ? ' wide' : '');
        if (want) {
          if (on) cls += want.includes(n) ? ' right' : ' wrong';
          else if (want.includes(n)) cls += ' missed';
        } else if (on) cls += ' picked';
        const b = button(String(n), () => ctx.change(s => {
          s.picked = s.picked.includes(n) ? s.picked.filter(x => x !== n) : [...s.picked, n];
        }), cls);
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `${n}${on ? '，已点' : ''}`);
        box.append(b);
      }
      wrap.append(box);
      const tip = want && !ctx.result.correct ? '虚线框是漏点的数，红色是不该点的数。'
        : `点一下选中，再点一下取消。已点 ${a.picked.length} 个。`;
      wrap.append(el('p', 'factors-hint', tip));
      return wrap;
    },
    value: (q, a) => (a.picked.length ? { value: sorted(a.picked) } : { incomplete: '先点出符合要求的数。' }),
    check: (q, v) => Array.isArray(v) && same(v, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const missing = q.answer.filter(x => !v.includes(x)), extra = v.filter(x => !q.answer.includes(x));
      const parts = [];
      // the most telling extra first: 1 for primes/composites, otherwise the smallest
      const ex = extra.includes(1) ? 1 : extra[0];
      if (ex !== undefined) parts.push(reason(q.calc, ex, false));
      if (missing.length) parts.push(reason(q.calc, missing[0], true));
      const count = [];
      if (missing.length) count.push(`漏了 ${missing.length} 个`);
      if (extra.length) count.push(`多点了 ${extra.length} 个`);
      let tip = count.join('，') + '。' + parts.join('');
      if (q.calc.kind === 'factor' && missing.length) tip += `因数要成对地找：1×${q.calc.n}＝${q.calc.n}，找到一个，另一个也就找到了。`;
      return tip;
    },
  };

})();
