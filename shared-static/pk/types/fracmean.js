// 分数的意义 (五年级下册·分数的意义和性质). Needs frac.js (fractions in text are drawn stacked).
// Mode "fracshade" 涂一涂: q.shape "bar" (a strip of q.parts parts), "circle" (q.parts sectors) or "group" (q.parts
//   copies of q.emoji, the whole group is 单位“1”). Tap parts to shade; right when exactly q.target parts are shaded
//   (any of them). Value {on: [part indices]}.
// Mode "reduce" 约分: q.n/q.d with buttons ÷k for k in q.divisors. A tap divides numerator and denominator by k only
//   when both are divisible; the chain of fractions is shown. Right when every step divides both by the same k > 1
//   and the last fraction is in lowest terms (= q.answer), by any route. Value {chain: [[n, d], ...]}.
(() => {
  'use strict';
  const { el, button } = PK;
  const SVG = 'http://www.w3.org/2000/svg';
  const toggle = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const fracSpan = (n, d) => PK.fracText(`${n}/${d}`);

  // ---------- fracshade ----------
  function bar(q, a, ctx) {
    const row = el('div', 'fracmean-bar');
    row.style.gridTemplateColumns = `repeat(${q.parts}, 1fr)`;
    for (let i = 0; i < q.parts; i++) {
      const b = button('', () => ctx.change(s => (s.on = toggle(s.on, i))), 'fracmean-cell' + (a.on.includes(i) ? ' on' : ''));
      b.setAttribute('aria-label', `第${i + 1}份${a.on.includes(i) ? '，已涂' : ''}`);
      b.disabled = ctx.locked;
      row.append(b);
    }
    return row;
  }

  function circle(q, a, ctx) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '-110 -110 220 220');
    svg.setAttribute('class', 'fracmean-circle');
    const n = q.parts, r = 100;
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * 2 * Math.PI - Math.PI / 2, t1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
      const p = document.createElementNS(SVG, 'path');
      const large = t1 - t0 > Math.PI ? 1 : 0;
      p.setAttribute('d', `M0 0 L${(r * Math.cos(t0)).toFixed(2)} ${(r * Math.sin(t0)).toFixed(2)} `
        + `A${r} ${r} 0 ${large} 1 ${(r * Math.cos(t1)).toFixed(2)} ${(r * Math.sin(t1)).toFixed(2)} Z`);
      p.setAttribute('class', 'fracmean-sector' + (a.on.includes(i) ? ' on' : ''));
      p.setAttribute('role', 'button');
      p.setAttribute('aria-label', `第${i + 1}份${a.on.includes(i) ? '，已涂' : ''}`);
      if (!ctx.locked) {
        p.setAttribute('tabindex', '0');
        const hit = () => ctx.change(s => (s.on = toggle(s.on, i)));
        p.addEventListener('click', hit);
        p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hit(); } });
      }
      svg.append(p);
    }
    const wrap = el('div', 'fracmean-circlebox');
    wrap.append(svg);
    return wrap;
  }

  function group(q, a, ctx) {
    const box = el('div', 'fracmean-group');
    // one share per row (or per column), so the equal parts can be seen
    const per = q.parts / q.b, cols = per >= 3 && per <= 6 ? per : q.b <= 6 ? q.b : 5;
    box.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    for (let i = 0; i < q.parts; i++) {
      const b = button(q.emoji, () => ctx.change(s => (s.on = toggle(s.on, i))), 'fracmean-item' + (a.on.includes(i) ? ' on' : ''));
      b.setAttribute('aria-label', `第${i + 1}个${q.item}${a.on.includes(i) ? '，已涂' : ''}`);
      b.disabled = ctx.locked;
      box.append(b);
    }
    return box;
  }

  const unitWord = q => (q.shape === 'group' ? '个' : '份');
  PK.modes.fracshade = {
    init: () => ({ on: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-fracmean');
      wrap.append(el('p', 'prompt', q.prompt));
      const model = el('div', 'fracmean-model');
      model.append(q.shape === 'circle' ? circle(q, a, ctx) : q.shape === 'group' ? group(q, a, ctx) : bar(q, a, ctx));
      model.append(el('p', 'fracmean-count', `已涂 ${a.on.length} ${unitWord(q)}，共 ${q.parts} ${unitWord(q)}${ctx.locked ? '' : '（点一下涂色，再点取消）'}`));
      wrap.append(model);
      return wrap;
    },
    value(q, a) {
      if (!a.on.length) return { incomplete: '先点一点，把要涂的部分涂上颜色。' };
      return { value: { on: [...a.on].sort((x, y) => x - y) } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.on)) return false;
      const ok = v.on.every(i => Number.isInteger(i) && i >= 0 && i < q.parts) && new Set(v.on).size === v.on.length;
      return ok && v.on.length === q.target;
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.on)) return '';
      const k = v.on.length, u = unitWord(q);
      if (k === q.target) return '';
      if (q.shape === 'group') {
        if (k === q.a) return `${q.a}/${q.b} 不是 ${q.a} 个：把 ${q.parts} 个看作单位“1”，平均分成 ${q.b} 份，每份 ${q.parts / q.b} 个，取 ${q.a} 份是 ${q.target} 个。`;
        if (k === q.b) return `分母 ${q.b} 表示平均分成 ${q.b} 份，不是涂 ${q.b} 个：每份 ${q.parts / q.b} 个，取 ${q.a} 份。`;
        return `每份有 ${q.parts} ÷ ${q.b} ＝ ${q.parts / q.b} 个，要涂 ${q.a} 份，一共 ${q.target} 个（你涂了 ${k} 个）。`;
      }
      if (k === q.b && q.b !== q.target) return `分母 ${q.b} 是平均分的份数，分子 ${q.a} 才是要涂的份数。`;
      if (q.kind === 'unit') return `${q.a} 个 1/${q.b} 就是涂 ${q.a} 份（你涂了 ${k} 份）。`;
      return k < q.target ? `还少涂了 ${q.target - k} ${u}：${q.a}/${q.b} 是取其中的 ${q.a} 份。`
        : `多涂了 ${k - q.target} ${u}：${q.a}/${q.b} 是取其中的 ${q.a} 份。`;
    },
  };

  // ---------- reduce ----------
  const stepsOk = (q, chain) => {
    if (!Array.isArray(chain) || !chain.length || chain[0][0] !== q.n || chain[0][1] !== q.d) return false;
    for (let i = 1; i < chain.length; i++) {
      const [n0, d0] = chain[i - 1], [n1, d1] = chain[i];
      if (!(n1 > 0 && d1 > 0 && n0 % n1 === 0 && d0 % d1 === 0 && n0 / n1 === d0 / d1 && n0 / n1 > 1)) return false;
    }
    return true;
  };
  PK.modes.reduce = {
    init: q => ({ chain: [[q.n, q.d]], msg: '' }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-fracmean');
      wrap.append(el('p', 'prompt', q.prompt));
      const model = el('div', 'fracmean-model');
      const chain = el('div', 'fracmean-chain');
      a.chain.forEach(([n, d], i) => {
        if (i) chain.append(el('span', 'fracmean-arrow', '＝'));
        const f = el('span', 'fracmean-link' + (i === a.chain.length - 1 ? ' now' : ''));
        f.append(fracSpan(n, d));
        chain.append(f);
      });
      model.append(chain);
      if (!ctx.locked) {
        const keys = el('div', 'fracmean-keys');
        for (const k of q.divisors) {
          keys.append(button(`÷ ${k}`, () => ctx.change(s => {
            const [n, d] = s.chain[s.chain.length - 1];
            if (n % k === 0 && d % k === 0) { s.chain.push([n / k, d / k]); s.msg = ''; }
            else s.msg = `${n} 和 ${d} 都能被 ${k} 整除吗？换一个除数试试。`;
          }), 'fracmean-key'));
        }
        model.append(keys);
        const tools = el('div', 'fracmean-tools');
        const undo = button('↶ 撤销一步', () => ctx.change(s => { if (s.chain.length > 1) s.chain.pop(); s.msg = ''; }), 'fracmean-tool');
        const reset = button('重新约', () => ctx.change(s => { s.chain = [[q.n, q.d]]; s.msg = ''; }), 'fracmean-tool');
        undo.disabled = reset.disabled = a.chain.length < 2;
        tools.append(undo, reset);
        model.append(tools);
      }
      const [n, d] = a.chain[a.chain.length - 1];
      let tip = a.msg || (a.chain.length < 2 ? '分子和分母同时除以它们的公因数。' : gcd(n, d) === 1 ? '分子和分母只有公因数 1 了，可以提交。' : '还能再约吗？');
      if (!ctx.locked) model.append(el('p', 'fracmean-count' + (a.msg ? ' warn' : ''), tip));
      wrap.append(model);
      return wrap;
    },
    value(q, a) {
      if (a.chain.length < 2) return { incomplete: '先点一个除数，把分子和分母同时除以它。' };
      return { value: { chain: a.chain.map(p => [...p]) } };
    },
    check(q, v) {
      if (!v || !stepsOk(q, v.chain)) return false;
      const [n, d] = v.chain[v.chain.length - 1];
      return gcd(n, d) === 1 && `${n}/${d}` === q.answer;
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.chain)) return '';
      if (!stepsOk(q, v.chain)) return '每一步都要把分子和分母同时除以同一个数。';
      const [n, d] = v.chain[v.chain.length - 1];
      const g = gcd(n, d);
      if (g > 1) return `还能再约：${n} 和 ${d} 还有公因数 ${g}，要约到分子和分母只有公因数 1。`;
      return '';
    },
  };
})();
