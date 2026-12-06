// 运算定律巧算 (四年级下册·第三单元 运算定律). Mode "pairup" 凑整先算: q.nums joined by q.op ("+", "*", or 连减 "-" /
// 连除 "/"). The child taps the two numbers to work out first (tap again to drop one); the expression is rewritten with
// those two in brackets (加法、乘法 put the other numbers in front: 165＋93＋35＝93＋（165＋35）; 连减、连除 group the two
// subtrahends / divisors: a－b－c＝a－（b＋c）, a÷b÷c＝a÷（b×c）). Then two number boxes: the bracket, then the result.
// Right only when the pair is q.pair and both numbers (q.inner, q.answer) are right. Value: {pick: [i, j], typed: [..]}.
(() => {
  'use strict';
  const { el, button } = PK;
  const SYM = { '+': '＋', '-': '－', '*': '×', '/': '÷' };
  const INNER = { '+': '＋', '-': '＋', '*': '×', '/': '×' };

  const sorted = p => [...p].sort((x, y) => x - y);
  const same = (p, q) => p.length === 2 && p[0] === q[0] && p[1] === q[1];

  // the rewritten expression for a picked pair, and the bracket text
  function regroup(q, pick) {
    const [i, j] = sorted(pick), n = q.nums, s = SYM[q.op];
    if (q.op === '+' || q.op === '*') {
      const group = `（${n[i]}${s}${n[j]}）`;
      const rest = n.filter((_, k) => k !== i && k !== j).map(String);
      return { line: i === 0 && j === 1 ? [group, ...rest].join(s) : [...rest, group].join(s), bracket: `${n[i]}${s}${n[j]}` };
    }
    if (i === 1 && j === 2) {
      const b = `${n[1]}${INNER[q.op]}${n[2]}`;
      return { line: `${n[0]}${s}（${b}）`, bracket: b };
    }
    // a pick with the first number: just work left to right (or swap the two after it)
    const other = n.find((_, k) => k !== i && k !== j);
    return { line: `（${n[i]}${s}${n[j]}）${s}${other}`, bracket: `${n[i]}${s}${n[j]}` };
  }

  PK.modes.pairup = {
    init: () => ({ pick: [], parts: ['', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-laws');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'laws-expr');
      const pick = a.pick;
      q.nums.forEach((n, k) => {
        if (k) row.append(el('span', 'laws-op', SYM[q.op]));
        let cls = 'laws-num' + (pick.includes(k) ? ' on' : '');
        if (ctx.result) {
          if (q.pair.includes(k)) cls += ' want';
          else if (pick.includes(k)) cls += ' miss';
        }
        const b = button(String(n), () => ctx.change(s => {
          if (s.pick.includes(k)) s.pick = s.pick.filter(x => x !== k);
          else if (s.pick.length < 2) s.pick = [...s.pick, k];
          else s.pick = [s.pick[1], k];
        }), cls);
        b.setAttribute('aria-label', pick.includes(k) ? `取消选 ${n}` : `选 ${n}`);
        b.disabled = ctx.locked;
        row.append(b);
      });
      wrap.append(row);
      const line = el('div', 'laws-line');
      let bracket = '（　）';
      if (pick.length === 2) {
        const r = regroup(q, pick);
        bracket = `（${r.bracket}）`;
        line.append(el('span', 'laws-eq', `＝${r.line}`));
      } else {
        line.append(el('span', 'laws-hint', pick.length ? '再点一个数。' : '点两个数，先算它们（再点一下取消）。'));
      }
      wrap.append(line);
      if (ctx.result) wrap.append(el('div', 'laws-law', `用到：${q.law}`));
      wrap.append(PK.numberFields([
        { before: `先算 ${bracket}＝`, answer: String(q.inner) },
        { before: '得数＝', answer: String(q.answer) },
      ], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (a.pick.length < 2) return { incomplete: '先点出要先算的两个数。' };
      if (a.parts.some(v => !v)) return { incomplete: '把括号里的得数和最后的得数都填上，再提交。' };
      return { value: { pick: sorted(a.pick), typed: [...a.parts] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.pick) || !Array.isArray(v.typed)) return false;
      return same(sorted(v.pick), q.pair) && PK.sameNumber(v.typed[0], q.inner) && PK.sameNumber(v.typed[1], q.answer);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.pick)) return '';
      const p = sorted(v.pick), n = q.nums;
      if (!same(p, q.pair)) {
        const [x, y] = [n[p[0]], n[p[1]]];
        if (q.op === '-') return `连减：先把两个减数加起来，${n[0]}－${n[1]}－${n[2]}＝${n[0]}－（${n[1]}＋${n[2]}）。`;
        if (q.op === '/') return `连除：先把两个除数乘起来，${n[0]}÷${n[1]}÷${n[2]}＝${n[0]}÷（${n[1]}×${n[2]}）。`;
        if (q.op === '+') return `${x}＋${y}＝${x + y}，凑不成整百。找加起来是整百的两个数。`;
        return `${x}×${y}＝${x * y}，不是整百、整千。乘法里 25 和 4、125 和 8 是好朋友。`;
      }
      if (!PK.sameNumber(v.typed[0], q.inner)) return `先算括号里：${regroup(q, q.pair).bracket}＝${q.inner}。`;
      if (!PK.sameNumber(v.typed[1], q.answer)) return `括号里算对了，后面算错了：${q.answerText.replace(/（[^（）]*律[^（）]*）$|（[^（）]*性质）$/, '')}。`;
      return '';
    },
  };
})();
