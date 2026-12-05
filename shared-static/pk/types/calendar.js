// 年月日的秘密 (三年级下册·年、月、日的秘密).
// Mode "calpick" 翻日历: a real month page (q.cal {year, month, first: weekday of the 1st with Sunday = 0, len}); the
// child taps days to pick them (tap again to un-pick). q.kind: "weekday" (all the 星期 q.wd), "after" (q.day plus q.n
// days, q.n < 0 for 几天前), "last" (the last day, then type q.count), "span" (the two end days, then type q.count = how
// many days counting both ends). Right when the picked days are exactly q.answer and the typed number (if any) is
// q.count. Value {days: [sorted], typed}.
// Mode "monthsort" 大月小月: q.months chips; the child picks a basket (大月 / 小月 / 二月) and taps months to put them in
// it (tap a month in the same basket again to take it out). Right when every month is in its basket. Value {put: {m: k}}.
// Figures: "calendar-month" (q.cal, read-only, q.cal.mark days ringed) and "calendar-day" (a 0—24 时 strip with a red
// flag at q.strip {h, m}).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const WD = '日一二三四五六';
  const BIG = [1, 3, 5, 7, 8, 10, 12], SMALL = [4, 6, 9, 11];
  const kindOf = m => (BIG.includes(m) ? 'big' : SMALL.includes(m) ? 'small' : 'feb');
  const KIND = { big: '大月', small: '小月', feb: '二月' };
  const KIND_NOTE = { big: '31 天', small: '30 天', feb: '28 或 29 天' };
  const wdOf = (c, d) => (c.first + d - 1) % 7;
  const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // the month page; cellFor(d) returns the cell's content and class
  function page(c, cellFor) {
    const box = el('div', 'calendar-page');
    box.append(el('div', 'calendar-title', `${c.year} 年 ${c.month} 月`));
    const grid = el('div', 'calendar-grid');
    for (let i = 0; i < 7; i++) grid.append(el('span', 'calendar-wd' + (i === 0 || i === 6 ? ' weekend' : ''), WD[i]));
    for (let i = 0; i < c.first; i++) grid.append(el('span', 'calendar-blank'));
    for (let d = 1; d <= c.len; d++) grid.append(cellFor(d));
    box.append(grid);
    return box;
  }

  PK.modes.calpick = {
    init: q => ({ days: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-calendar');
      wrap.append(el('p', 'prompt', q.prompt));
      const want = new Set(q.answer);
      const start = q.kind === 'after' ? q.day : null;
      wrap.append(page(q.cal, d => {
        const on = a.days.includes(d);
        let cls = 'calendar-day' + (on ? ' on' : '') + (wdOf(q.cal, d) % 6 === 0 ? ' weekend' : '');
        if (d === start) cls += ' start';
        if (ctx.result) cls += want.has(d) ? (on ? ' right' : ' missed') : on ? ' wrong' : '';
        const b = button(String(d), () => ctx.change(s => {
          s.days = s.days.includes(d) ? s.days.filter(x => x !== d) : [...s.days, d].sort((x, y) => x - y);
        }), cls);
        b.setAttribute('aria-label', `${q.cal.month} 月 ${d} 日，星期${WD[wdOf(q.cal, d)]}${on ? '，已点' : ''}`);
        b.disabled = ctx.locked;
        return b;
      }));
      const tip = {
        weekday: '点一下选中，再点一下取消。',
        after: `蓝框是 ${q.cal.month} 月 ${q.day} 日。只点一天。`,
        last: '点出最后一天，再在下面填天数。',
        span: '点出开始和结束的两天，再在下面填一共几天。',
      }[q.kind];
      if (!ctx.result) wrap.append(el('div', 'calendar-hint', tip));
      else if (q.count != null) {
        const kind = q.cal.month === 2 ? `${q.cal.year} 年是${isLeap(q.cal.year) ? '闰年' : '平年'}` : `${q.cal.month} 月是${KIND[kindOf(q.cal.month)]}`;
        if (q.kind === 'last') wrap.append(el('div', 'calendar-readout', `${kind}，有 ${q.cal.len} 天`));
      }
      if (q.count != null) wrap.append(PK.numberFields([{ before: q.countBefore, answer: String(q.count), unit: '天' }], a, ctx, { digits: 2 }));
      return wrap;
    },
    value(q, a) {
      if (!a.days.length) return { incomplete: '先在日历上点一点。' };
      if (q.count != null && !a.parts[0]) return { incomplete: '再把下面的天数填上。' };
      return { value: { days: [...a.days], typed: q.count != null ? a.parts[0] : null } };
    },
    check: (q, v) => !!v && Array.isArray(v.days) && same(v.days, q.answer) && (q.count == null || PK.sameNumber(v.typed, q.count)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.days)) return '';
      const c = q.cal, days = v.days, ok = same(days, q.answer);
      if (q.kind === 'weekday') {
        if (ok) return '';
        const cols = new Set(days.map(d => wdOf(c, d)));
        if (cols.size === 1 && !cols.has(q.wd)) {
          return `你点的是星期${WD[[...cols][0]]}。日历第一列是星期日，星期${WD[q.wd]}在第 ${q.wd + 1} 列。`;
        }
        const miss = q.answer.filter(d => !days.includes(d)), extra = days.filter(d => !q.answer.includes(d));
        if (!extra.length) return `还有 ${miss.length} 个星期${WD[q.wd]}没点：同一列从上往下都要点。`;
        return `${extra.join('、')} 日不是星期${WD[q.wd]}。先找到“${WD[q.wd]}”那一列，只点这一列。`;
      }
      if (q.kind === 'after') {
        if (ok) return '';
        if (days.length !== 1) return '只点一天就可以了。';
        const t = q.answer[0], d = days[0], back = q.n < 0;
        if (d === t + (back ? 1 : -1)) return back ? `少数了 1 天：从 ${q.day} 日往前数 ${-q.n} 天，${q.day}－${-q.n}＝${t}。` : `再过 ${q.n} 天不算 ${q.day} 日本身，从下一天数起：${q.day}＋${q.n}＝${t}。`;
        if (d === t + (back ? -1 : 1)) return back ? `多数了 1 天：不算 ${q.day} 日本身，${q.day}－${-q.n}＝${t}。` : `多数了 1 天：${q.day}＋${q.n}＝${t}。`;
        if (d === q.day - q.n) return back ? `“几天前”要往前数，不是往后数。` : `“再过几天”要往后数，不是往前数。`;
        return back ? `${q.day}－${-q.n}＝${t}，是 ${t} 日。` : `${q.day}＋${q.n}＝${t}，是 ${t} 日。`;
      }
      const typedOk = PK.sameNumber(v.typed, q.count);
      if (q.kind === 'last') {
        if (!ok) return `这个月最后一天是日历上最后的那个数：${c.len} 日。`;
        if (typedOk) return '';
        const t = Number(v.typed);
        if (c.month === 2 && (t === 28 || t === 29)) return `${c.year} 年是${isLeap(c.year) ? '闰年' : '平年'}，2 月有 ${c.len} 天。`;
        if (kindOf(c.month) === 'small' && t === 31) return `${c.month} 月是小月，只有 30 天。`;
        if (kindOf(c.month) === 'big' && t === 30) return `${c.month} 月是大月，有 31 天。`;
        return `最后一天是 ${c.len} 日，这个月就有 ${c.len} 天。`;
      }
      // span
      if (!ok) {
        if (days.length !== 2) return `只点开始（${q.answer[0]} 日）和结束（${q.answer[1]} 日）这两天。`;
        return `开始是 ${q.answer[0]} 日，结束是 ${q.answer[1]} 日，再看看点对了没有。`;
      }
      if (typedOk) return '';
      const [s, e] = q.answer;
      if (Number(v.typed) === e - s) return `两头都算要加 1：${e}－${s}＋1＝${q.count}（天）。`;
      if (Number(v.typed) === e - s + 2) return `多算了 1 天：${e}－${s}＋1＝${q.count}（天）。`;
      return `${e}－${s}＋1＝${q.count}（天）。`;
    },
  };

  PK.modes.monthsort = {
    init: () => ({ brush: 'big', put: {} }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-calendar');
      wrap.append(el('p', 'prompt', q.prompt));
      const bins = el('div', 'calendar-bins');
      for (const k of ['big', 'small', 'feb']) {
        const ms = q.months.filter(m => a.put[m] === k);
        const b = button('', () => ctx.change(s => (s.brush = k)), `calendar-bin ${k}${a.brush === k && !ctx.locked ? ' active' : ''}`);
        b.append(el('b', 'calendar-bin-name', KIND[k]), el('span', 'calendar-bin-note', KIND_NOTE[k]),
          el('span', 'calendar-bin-list', ms.length ? ms.map(m => `${m}月`).join(' ') : '　'));
        b.setAttribute('aria-label', `${KIND[k]}筐${ms.length ? '，里面有' + ms.join('、') + '月' : '，空的'}${a.brush === k ? '，正在放' : ''}`);
        b.disabled = ctx.locked;
        bins.append(b);
      }
      wrap.append(bins);
      const chips = el('div', 'calendar-chips');
      for (const m of q.months) {
        const k = a.put[m];
        let cls = 'calendar-chip' + (k ? ' ' + k : '');
        if (ctx.result) cls += k === kindOf(m) ? ' right' : ' wrong';
        const b = button(`${m} 月`, () => ctx.change(s => {
          if (s.put[m] === s.brush) delete s.put[m];
          else s.put[m] = s.brush;
        }), cls);
        b.setAttribute('aria-label', `${m} 月${k ? '，放在' + KIND[k] : ''}`);
        b.disabled = ctx.locked;
        chips.append(b);
      }
      wrap.append(chips);
      if (!ctx.result) wrap.append(el('div', 'calendar-hint', `正在往「${KIND[a.brush]}」里放。点月份放进去，再点一下拿出来。`));
      return wrap;
    },
    value(q, a) {
      const left = q.months.filter(m => !a.put[m]);
      if (left.length) return { incomplete: `还有 ${left.map(m => m + ' 月').join('、')}没放进筐里。` };
      return { value: { put: { ...a.put } } };
    },
    check: (q, v) => !!v && !!v.put && q.months.every(m => v.put[m] === kindOf(m)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !v.put) return '';
      const bad = q.months.filter(m => v.put[m] !== kindOf(m));
      if (!bad.length) return '';
      if (bad.includes(2)) return '2 月只有 28 天或 29 天，既不是大月也不是小月，要放进「二月」。';
      if (bad.includes(7) || bad.includes(8)) return '7 月和 8 月都是大月（各 31 天），这两个大月是挨着的。';
      const m = bad[0];
      return `${bad.map(x => x + ' 月').join('、')}放错了：${m} 月是${KIND[kindOf(m)]}，有 ${kindOf(m) === 'big' ? 31 : 30} 天。大月是 1、3、5、7、8、10、12 月。`;
    },
  };

  PK.figures['calendar-month'] = q => {
    const c = q.cal, mark = new Set(c.mark || []);
    return page(c, d => el('span', 'calendar-day static' + (wdOf(c, d) % 6 === 0 ? ' weekend' : '') + (mark.has(d) ? ' start' : ''), String(d)));
  };

  // 0—24 时 strip: night / morning / afternoon / evening bands, ticks every 2 时, a flag at q.strip
  PK.figures['calendar-day'] = q => {
    const { h, m } = q.strip;
    const X = t => 14 + (t / 24) * 292;
    let out = `<rect x="${X(0)}" y="34" width="${X(6) - X(0)}" height="18" class="calendar-night"/>`
      + `<rect x="${X(6)}" y="34" width="${X(18) - X(6)}" height="18" class="calendar-sun"/>`
      + `<rect x="${X(18)}" y="34" width="${X(24) - X(18)}" height="18" class="calendar-night"/>`;
    for (let t = 0; t <= 24; t += 2) {
      out += `<line x1="${X(t)}" y1="30" x2="${X(t)}" y2="56" class="calendar-tick${t % 6 ? '' : ' big'}"/>`;
      out += `<text x="${X(t)}" y="72" class="calendar-tnum" text-anchor="middle">${t}</text>`;
    }
    // labels above the strip, left out where the flag stands so the two don't overlap
    for (const [lt, word] of [[3, '夜里'], [12, '中午'], [21, '晚上']]) {
      if (Math.abs(lt - (h + m / 60)) > 2.5) out += `<text x="${X(lt)}" y="24" class="calendar-tlabel" text-anchor="middle">${word}</text>`;
    }
    const fx = X(h + m / 60);
    out += `<line x1="${fx}" y1="4" x2="${fx}" y2="56" class="calendar-pole"/><path d="M${fx} 4 l16 6 l-16 6 z" class="calendar-flag"/>`;
    const box = el('div', 'calendar-strip');
    box.append(svg(`<svg viewBox="0 0 320 80" role="img" aria-label="一天 0 时到 24 时的时间尺，红旗插在一个时刻">${out}</svg>`, 'calendar-strip-svg'));
    box.append(el('div', 'calendar-strip-note', '时间尺：从夜里 0 时到夜里 24 时，每格 2 时'));
    return box;
  };
})();
