// 估一估比一比 (二年级下册·万以内数的认识：比大小、近似数、整百整千加减、估算).
// Mode "nearline" 找近似数: a number line from q.lo to q.hi (= q.lo + 10 × q.step) with 11 ticks. Step 1: tap the
// tick closest to q.n (bank numbers never sit exactly halfway between two ticks). Step 2: tap the end q.n is closer
// to (四舍五入: the digit just below the rounding place ≥ 5 → the upper end). Value {tick, end}; right when both
// equal q.answer.
// Mode "order" 排一排: tap the cards q.cards one by one from small to large (q.dir "up") or large to small ("down");
// a placed card can be tapped again to take it back. Value: the numbers in tapped order; right when equal q.answer.
(() => {
  'use strict';
  const { el, button } = PK;

  const PLACE = { 1: '个位', 10: '十位', 100: '百位' };
  const ROUND = { 1: '几十', 10: '几百', 100: '几千' };
  // the digit just below the rounding place, e.g. 368 rounded to 百 → 6 (十位)
  const lookDigit = (n, step) => Math.floor((n % (step * 10)) / step);

  PK.modes.nearline = {
    init: () => ({ tick: null, end: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-approx');
      wrap.append(el('p', 'prompt', q.prompt));
      const want = ctx.result ? q.answer : null;
      const line = el('div', 'approx-line');
      const ticks = el('div', 'approx-ticks');
      for (let i = 0; i <= 10; i++) {
        const v = q.lo + i * q.step;
        let cls = 'approx-tick' + (i === 0 || i === 10 ? ' end' : i === 5 ? ' mid' : '');
        if (want) {
          if (a.tick === v) cls += v === want.tick ? ' right' : ' wrong';
          else if (v === want.tick) cls += ' missed';
        } else if (a.tick === v) cls += ' picked';
        const b = button('', () => ctx.change(s => (s.tick = s.tick === v ? null : v)), cls);
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `刻度 ${v}`);
        const showLabel = i === 0 || i === 10 || i === 5 || a.tick === v || (want && v === want.tick);
        b.append(el('span', 'approx-mark'), el('span', 'approx-label' + (showLabel ? '' : ' hidden'), String(v)));
        ticks.append(b);
      }
      line.append(ticks);
      wrap.append(line);
      wrap.append(el('p', 'approx-hint', a.tick === null ? `① 点离 ${q.n} 最近的刻度。` : `① 你点的刻度是 ${a.tick}。`));
      const ends = el('div', 'approx-ends');
      for (const v of [q.lo, q.hi]) {
        let cls = 'approx-end';
        if (want) {
          if (a.end === v) cls += v === want.end ? ' right' : ' wrong';
          else if (v === want.end) cls += ' missed';
        } else if (a.end === v) cls += ' picked';
        const b = button(`${q.n} 约是 ${v}`, () => ctx.change(s => (s.end = v)), cls);
        b.disabled = ctx.locked;
        ends.append(b);
      }
      wrap.append(el('p', 'approx-hint', `② ${q.n} 约是${ROUND[q.step]}？`), ends);
      return wrap;
    },
    value(q, a) {
      if (a.tick === null) return { incomplete: `先在数线上点出离 ${q.n} 最近的刻度。` };
      if (a.end === null) return { incomplete: `再选一选 ${q.n} 约是${ROUND[q.step]}。` };
      return { value: { tick: a.tick, end: a.end } };
    },
    check: (q, v) => !!v && v.tick === q.answer.tick && v.end === q.answer.end,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const { n, step } = q;
      const out = [];
      if (v.tick !== q.answer.tick) {
        const below = Math.floor(n / step) * step;
        out.push(below === n ? `${n} 正好在刻度 ${n} 上。` : `${n} 在 ${below} 和 ${below + step} 之间，离 ${q.answer.tick} 更近。`);
      }
      if (v.end !== q.answer.end) {
        const d = lookDigit(n, step), place = PLACE[step];
        if (d === 5) out.push(`约是${ROUND[step]}看${place}：${place}是 5，等于 5 也要向前一位进 1，约是 ${q.answer.end}。`);
        else if (step > 1 && (lookDigit(n, step / 10) >= 5) === (v.end === q.hi) && (d >= 5) !== (v.end === q.hi)) {
          out.push(`约是${ROUND[step]}要看${place}，不看${PLACE[step / 10]}。${place}是 ${d}，${d > 5 ? '大于 5，前一位加 1' : '小于 5，前一位不变'}，约是 ${q.answer.end}。`);
        } else out.push(`约是${ROUND[step]}看${place}：${place}是 ${d}，${d > 5 ? '大于 5，前一位加 1' : '小于 5，前一位不变'}，约是 ${q.answer.end}。`);
      }
      return out.join('');
    },
  };

  // ---- order ----
  const digitsOf = n => String(n).split('').map(Number);
  // why a comes before b in the wanted order: a short rule sentence
  function whyFirst(a, b, dir) {
    const [big, small] = a > b ? [a, b] : [b, a];
    const bs = String(big), ss = String(small);
    let rule;
    if (bs.length !== ss.length) rule = `${big} 是${bs.length}位数，${small} 是${ss.length}位数，位数多的数大`;
    else {
      const names = ['个', '十', '百', '千'];
      const i = digitsOf(big).findIndex((d, k) => d !== digitsOf(small)[k]);
      const place = names[bs.length - 1 - i] + '位';
      rule = i === 0 ? `位数相同，比最高位：${place}上 ${bs[i]} 比 ${ss[i]} 大`
        : `前面的数位相同，比${place}：${bs[i]} 比 ${ss[i]} 大`;
    }
    return `${rule}，所以 ${big} ＞ ${small}，${dir === 'up' ? '小的' : '大的'} ${dir === 'up' ? small : big} 要排在前面。`;
  }

  PK.modes.order = {
    init: () => ({ seq: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-approx');
      wrap.append(el('p', 'prompt', q.prompt));
      const sign = q.dir === 'up' ? '＜' : '＞';
      const row = el('div', 'approx-seq');
      for (let i = 0; i < q.cards.length; i++) {
        if (i) row.append(el('span', 'approx-sign', sign));
        const n = a.seq[i];
        if (n === undefined) { row.append(el('span', 'approx-slot', '')); continue; }
        let cls = 'approx-card placed';
        if (ctx.result) cls += n === q.answer[i] ? ' right' : ' wrong';
        const b = button(String(n), () => ctx.change(s => (s.seq = s.seq.filter(x => x !== n))), cls);
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `第 ${i + 1} 个：${n}，点一下拿回`);
        row.append(b);
      }
      wrap.append(row);
      const pool = el('div', 'approx-pool');
      for (const n of q.cards) {
        const used = a.seq.includes(n);
        const b = button(String(n), () => ctx.change(s => { if (!s.seq.includes(n)) s.seq = [...s.seq, n]; }), 'approx-card' + (used ? ' used' : ''));
        b.disabled = ctx.locked || used;
        pool.append(b);
      }
      wrap.append(pool);
      let hint = q.dir === 'up' ? '从最小的开始点；点上面排好的数可以拿回。' : '从最大的开始点；点上面排好的数可以拿回。';
      if (ctx.result && !ctx.result.correct) hint = '正确的顺序：' + q.answer.join(` ${sign} `);
      wrap.append(el('p', 'approx-hint', hint));
      return wrap;
    },
    value: (q, a) => (a.seq.length === q.cards.length ? { value: [...a.seq] } : { incomplete: '把每张数卡都排进去，再提交。' }),
    check: (q, v) => Array.isArray(v) && v.length === q.answer.length && v.every((x, i) => x === q.answer[i]),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const i = v.findIndex((x, k) => x !== q.answer[k]);
      if (i < 0) return '';
      if (v.every((x, k) => x === q.answer[q.answer.length - 1 - k])) {
        return `顺序排反了：要${q.dir === 'up' ? '从小到大' : '从大到小'}排。`;
      }
      return `第 ${i + 1} 个排错了。` + whyFirst(q.answer[i], v[i], q.dir);
    },
  };
})();
