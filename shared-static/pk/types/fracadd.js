// 分数加减法 (五年级下册·分数的加法和减法). Needs frac.js. Mode "fracsum" (通分再算):
//  q = {a, b, op: "+"|"−", c, d, chips, answer}. Step ① tap the common denominator from q.chips (the least common
//  multiple of b and d is the only right one: a bigger common multiple such as b×d says "用最小公倍数作公分母更简便");
//  step ② fill the two numerators after 通分; step ③ the result's numerator and denominator in lowest terms.
//  a = {den, parts: [n1, n2, rn, rd], active}. Right only when den is the LCM, both numerators are scaled right and the
//  result equals q.answer in lowest terms (an equal but unreduced result says "还要约分").
(() => {
  'use strict';
  const { el, button } = PK;
  const gcd = (x, y) => (y ? gcd(y, x % y) : x);
  const info = q => {
    const L = q.b * q.d / gcd(q.b, q.d);
    const n1 = q.a * L / q.b, n2 = q.c * L / q.d;
    const raw = q.op === '+' ? n1 + n2 : n1 - n2;
    return { L, n1, n2, raw };
  };
  const expr = q => `${q.a}/${q.b} ${q.op} ${q.c}/${q.d}`;
  const LABELS = ['第一个分数通分后的分子', '第二个分数通分后的分子', '得数的分子', '得数的分母'];

  function box(a, ctx, idx, mark) {
    const cls = 'fill-box frac-box' + (a.active === idx && !ctx.locked ? ' active' : '') + (mark ? ' ' + mark : '');
    const b = button(a.parts[idx] || '　', () => ctx.change(s => (s.active = idx)), cls);
    b.setAttribute('aria-label', LABELS[idx] + (a.parts[idx] ? '，已填 ' + a.parts[idx] : ''));
    b.disabled = ctx.locked;
    return b;
  }
  const stack = (top, bottom) => {
    const st = el('span', 'frac-stack');
    st.append(top, el('span', 'frac-bar'), bottom);
    return st;
  };

  function resultOf(q, parts) {
    const n = Number(parts[2]), d = Number(parts[3]);
    if (!parts[2] || !parts[3]) return null;
    return { n, d, reduced: d > 0 && gcd(n, d) === 1 };
  }
  const equalsAnswer = (q, t) => {
    const want = PK.parseFrac(q.answer);
    return !!t && t.d > 0 && t.n * want.d === want.n * t.d;
  };

  PK.modes.fracsum = {
    init: () => ({ den: null, parts: ['', '', '', ''], active: 0 }),
    render(q, a, ctx) {
      const { L, n1, n2 } = info(q);
      const wrap = el('div', 'q-fracadd');
      wrap.append(el('p', 'prompt', q.prompt));

      const s1 = el('div', 'fracadd-step');
      s1.append(el('p', 'fracadd-label', `① 选公分母（${q.b} 和 ${q.d} 的公倍数里最小的）`));
      const chips = el('div', 'fracadd-chips');
      for (const c of q.chips) {
        let cls = 'fracadd-chip' + (a.den === c ? ' on' : '');
        if (ctx.result && a.den === c) cls += c === L ? ' right' : ' wrong';
        const b = button(String(c), () => ctx.change(s => { s.den = c; }), cls);
        b.setAttribute('aria-label', `公分母选 ${c}`);
        b.disabled = ctx.locked;
        chips.append(b);
      }
      s1.append(chips);
      wrap.append(s1);

      const s2 = el('div', 'fracadd-step');
      s2.append(el('p', 'fracadd-label', '② 填通分后的分子　③ 写出得数（要最简）'));
      const line = el('div', 'fracadd-line');
      const denText = () => el('span', 'fracadd-den' + (a.den ? '' : ' empty'), a.den ? String(a.den) : '?');
      const r = ctx.result;
      const ok = (cond) => (r ? (cond ? 'right' : 'wrong') : '');
      const t = resultOf(q, a.parts);
      line.append(PK.fracText(expr(q)), el('span', 'fracadd-eq', '＝'));
      line.append(stack(box(a, ctx, 0, ok(a.den === L && Number(a.parts[0]) === n1)), denText()));
      line.append(el('span', 'fracadd-op', q.op));
      line.append(stack(box(a, ctx, 1, ok(a.den === L && Number(a.parts[1]) === n2)), denText()));
      line.append(el('span', 'fracadd-eq', '＝'));
      const resOk = ok(t && t.reduced && equalsAnswer(q, t));
      line.append(stack(box(a, ctx, 2, resOk), box(a, ctx, 3, resOk)));
      s2.append(line);
      wrap.append(s2);

      if (!ctx.locked) {
        const pad = el('div', 'keypad fill-pad');
        for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
          pad.append(button(key, () => ctx.change(s => {
            const now = s.parts[s.active] || '';
            if (key === '清空') s.parts[s.active] = '';
            else if (key === '⌫') s.parts[s.active] = now.slice(0, -1);
            else if (now.length < 3) s.parts[s.active] = now + key;
          }), 'key'));
        }
        pad.append(button('下一个空 →', () => ctx.change(s => (s.active = (s.active + 1) % 4)), 'key frac-next'));
        wrap.append(pad);
      }
      return wrap;
    },
    value(q, a) {
      if (!a.den) return { incomplete: `先在 ① 选公分母：${q.b} 和 ${q.d} 的最小公倍数。` };
      if (!a.parts[0] || !a.parts[1]) return { incomplete: '再在 ② 填通分后的两个分子。' };
      if (!a.parts[2] || !a.parts[3]) return { incomplete: '最后写出得数：分子和分母都要填。' };
      return { value: { den: a.den, parts: [...a.parts] } };
    },
    check(q, v) {
      if (!v || !v.parts || v.parts.length !== 4) return false;
      const { L, n1, n2 } = info(q);
      const t = resultOf(q, v.parts);
      return v.den === L && Number(v.parts[0]) === n1 && Number(v.parts[1]) === n2
        && !!t && t.reduced && equalsAnswer(q, t);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !v.parts) return '';
      const { L, n1, n2, raw } = info(q);
      const { a, b, c, d, op } = q;
      const den = v.den;
      if (den % b || den % d) {
        if (den === b + d) return `公分母不是把分母相加：要找 ${b} 和 ${d} 的公倍数，最小的是 ${L}。`;
        return `${den} 不是 ${b} 和 ${d} 的公倍数。${b} 和 ${d} 的最小公倍数是 ${L}。`;
      }
      if (den !== L) {
        return den === b * d ? `${den} 也是公分母，但用最小公倍数作公分母更简便：选 ${L}。`
          : `${den} 是公倍数，但不是最小的；用最小公倍数 ${L} 作公分母更简便。`;
      }
      const p1 = Number(v.parts[0]), p2 = Number(v.parts[1]);
      if (p1 !== n1 || p2 !== n2) {
        if (p1 === a && p2 === c) return `通分时分子也要乘：${a}/${b} ＝ ${n1}/${L}，${c}/${d} ＝ ${n2}/${L}。`;
        if (p2 === n2) return `只通分了一个分数：${a}/${b} 的分子、分母都乘 ${L / b}，得 ${n1}/${L}。`;
        if (p1 === n1) return `只通分了一个分数：${c}/${d} 的分子、分母都乘 ${L / d}，得 ${n2}/${L}。`;
        return `通分：${a}/${b} ＝ ${n1}/${L}，${c}/${d} ＝ ${n2}/${L}（分子、分母乘同一个数）。`;
      }
      const t = resultOf(q, v.parts);
      if (!t) return '';
      if (t.d === 0) return '分母不能是 0。';
      if (equalsAnswer(q, t) && !t.reduced) return `得数对了，但还要约分：${raw}/${L} ＝ ${q.answer}。`;
      if (equalsAnswer(q, t)) return '';
      const denSum = op === '+' ? b + d : Math.abs(b - d);
      if (t.d === denSum || (t.d === 2 * L && op === '+')) return '分母不能直接相加减：通分以后分母不变，只把分子相加减。';
      if (op === '−' && a < c && t.n === c - a && t.n !== raw) {
        return `减法要用通分后的分子算：被减数的分子减减数的分子，${n1} − ${n2} ＝ ${raw}。`;
      }
      if (t.d === L) return `分母不变，分子${op === '+' ? '相加' : '相减'}：${n1} ${op} ${n2} ＝ ${raw}，得 ${raw}/${L}${gcd(raw, L) > 1 ? '，再约分' : ''}。`;
      return `通分后分母都是 ${L}：${n1} ${op} ${n2} ＝ ${raw}，得 ${raw}/${L}，能约分的要约分。`;
    },
  };
})();
