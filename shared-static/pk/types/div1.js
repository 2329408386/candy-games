// 除法小竖式 (三年级下册·第二单元 除数是一位数的除法). Hands-on mode "divsteps" (笔算除法):
// q.dividend ÷ q.divisor drawn as a real 竖式 (divisor, 厂 bracket, dividend). The child fills every box:
//   - a 商 box above every dividend column; the columns before q.qstart must stay empty (首位不够除就看前两位);
//   - for each step in q.steps (one per non-zero quotient digit): the product q.prod under the dividend ending at
//     column `at`, then under the line the difference with the next digits brought down (or the final remainder),
//     ending at column `end`. A brought-down number smaller than the divisor gets 商 0 and the next digit comes down too.
// The cursor follows the written order (商 → 积 → 差/落下 → 商 0 …). Right only when every box is right.
// Value {q: [商 per column], p: [积 per step], n: [下一行 per step]}.
(() => {
  'use strict';
  const { el, button } = PK;
  const PLACE3 = ['百位', '十位', '个位'];

  // the layout again from the two numbers (the bank stores the same, checked by tools/banks.py)
  function layout(n, k) {
    const d = String(n).split('').map(Number);
    let pos = 0, part = d[0];
    while (part < k && pos < d.length - 1) { pos += 1; part = part * 10 + d[pos]; }
    const qstart = pos, quot = [], steps = [];
    for (;;) {
      const qd = Math.floor(part / k);
      quot.push(qd);
      const prod = qd * k, at = pos;
      let nxt = part - prod, done = false;
      for (;;) {
        if (pos === d.length - 1) { done = true; break; }
        pos += 1;
        nxt = nxt * 10 + d[pos];
        if (nxt >= k) break;
        quot.push(0);
      }
      steps.push({ part, prod, at, next: nxt, end: pos });
      if (done) return { qstart, quot, steps };
      part = nxt;
    }
  }
  const L = q => layout(q.dividend, q.divisor);
  const place = (q, c) => PLACE3[3 - String(q.dividend).length + c];

  // box ids in writing order: q<col>, p<i>, n<i>; the columns before qstart are not in the order (they stay empty)
  function order(q) {
    const { qstart, quot, steps } = L(q), out = [];
    steps.forEach((s, i) => {
      out.push('q' + s.at, 'p' + i, 'n' + i);
      for (let c = s.at + 1; c <= s.end; c++) if (quot[c - qstart] === 0) out.push('q' + c);
    });
    return out;
  }
  function want(q) {
    const { qstart, quot, steps } = L(q), w = {};
    String(q.dividend).split('').forEach((_, c) => (w['q' + c] = c < qstart ? '' : String(quot[c - qstart])));
    steps.forEach((s, i) => { w['p' + i] = String(s.prod); w['n' + i] = String(s.next); });
    return w;
  }
  const typedOf = (a, id) => a.cells[id] || '';
  const toValue = (q, cells) => {
    const { steps } = L(q);
    return {
      q: String(q.dividend).split('').map((_, c) => cells['q' + c] || ''),
      p: steps.map((_, i) => cells['p' + i] || ''),
      n: steps.map((_, i) => cells['n' + i] || ''),
    };
  };
  const cellsOf = v => {
    const c = {};
    v.q.forEach((x, i) => (c['q' + i] = x));
    v.p.forEach((x, i) => (c['p' + i] = x));
    v.n.forEach((x, i) => (c['n' + i] = x));
    return c;
  };
  const okShape = (q, v) => v && typeof v === 'object' && Array.isArray(v.q) && Array.isArray(v.p) && Array.isArray(v.n)
    && v.q.length === String(q.dividend).length && v.p.length === L(q).steps.length && v.n.length === v.p.length;
  const same = (typed, w) => (w === '' ? typed === '' : typed !== '' && PK.sameNumber(typed, w));

  function why(q, v) {
    const { qstart, quot, steps } = L(q), k = q.divisor, d = String(q.dividend);
    for (let c = 0; c < qstart; c++) {
      if (v.q[c] !== '') {
        return v.q[c] === '0' ? '商的最高位不能写 0：这一位不商，空着不写。'
          : `首位 ${d[0]} 比除数 ${k} 小，不够商 1，要看前两位 ${d.slice(0, 2)}：商写在${place(q, qstart)}上面，${place(q, 0)}上面空着。`;
      }
    }
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i], qd = s.prod / k, t = v.q[s.at];
      if (!same(t, String(qd))) {
        if (t === '') return `${place(q, s.at)}上面还要写商：${s.part}÷${k} 商 ${qd}。`;
        const tn = Number(t);
        if (tn < qd) return `商小了：${k}×${tn}＝${k * tn}，${s.part}－${k * tn}＝${s.part - k * tn}，余下的不比除数 ${k} 小，商还能大一些。每求出一位商，余下的数必须比除数小。`;
        return `商大了：${k}×${tn}＝${k * tn}，比 ${s.part} 还大，不够减。${s.part}÷${k} 商 ${qd}。`;
      }
      if (!same(v.p[i], String(s.prod))) return `二乘：商 ${qd} 乘除数 ${k}，${qd}×${k}＝${s.prod}，写在 ${s.part} 下面，数位对齐。`;
      const diff = s.part - s.prod;
      if (!same(v.n[i], String(s.next))) {
        if (s.end === s.at) return `三减：${s.part}－${s.prod}＝${diff}，这就是余数，余数要比除数 ${k} 小。`;
        if (PK.sameNumber(v.n[i], diff)) return `减完还要把下一位落下来：${s.part}－${s.prod}＝${diff}，落下 ${d.slice(s.at + 1, s.end + 1)}，合起来是 ${s.next}，接着除。`;
        return `${s.part}－${s.prod}＝${diff}，再落下 ${d.slice(s.at + 1, s.end + 1)}，合起来是 ${s.next}。`;
      }
      for (let c = s.at + 1; c <= s.end; c++) {
        if (quot[c - qstart] !== 0) continue;
        if (v.q[c] !== '0') {
          const last = c === d.length - 1;
          return `${place(q, c)}上不够商 1，要商 0 占位：落下的数比除数 ${k} 小，${place(q, c)}上面写 0${last ? '' : '，再落下下一位接着除'}。商${last ? '末尾' : '中间'}的 0 不能漏写。`;
        }
      }
    }
    return '';
  }

  // the number pad: digits go into the active box; when the box has as many digits as its column span, move on
  function keypad(q, a, ctx, seq, span) {
    const pad = el('div', 'keypad fill-pad div1-pad');
    for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
      pad.append(button(key, () => ctx.change(s => {
        const now = s.cells[s.active] || '';
        if (key === '清空') s.cells[s.active] = '';
        else if (key === '⌫') s.cells[s.active] = now.slice(0, -1);
        else if (now.length < Math.max(2, span[s.active])) {
          s.cells[s.active] = now + key;
          const i = seq.indexOf(s.active);
          if (s.cells[s.active].length >= span[s.active] && i >= 0 && i < seq.length - 1) s.active = seq[i + 1];
        }
      }), 'key'));
    }
    return pad;
  }

  PK.modes.divsteps = {
    init: q => ({ cells: {}, active: 'q' + L(q).qstart }),
    render(q, a, ctx) {
      const { qstart, steps } = L(q), k = q.divisor, d = String(q.dividend), cols = d.length;
      const w = want(q), seq = order(q), span = {};
      const wrap = el('div', 'q-div1');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'div1-sheet');
      sheet.style.gridTemplateColumns = `var(--div1-col) repeat(${cols}, var(--div1-col))`;
      let row = 1;
      const put = (node, r, c1, c2) => { node.style.gridRow = String(r); node.style.gridColumn = `${c1 + 2} / ${c2 + 3}`; sheet.append(node); };
      const box = (id, label, len) => {
        span[id] = len;
        let c = 'fill-box div1-box' + (a.active === id && !ctx.locked ? ' active' : '');
        if (ctx.result) c += same(typedOf(a, id), w[id]) ? ' right' : ' wrong';
        const typed = typedOf(a, id);
        const b = button('', () => ctx.change(s => (s.active = id)), c);
        const slots = Math.max(len, typed.length);
        for (let i = 0; i < slots; i++) b.append(el('span', 'div1-slot', typed[i] || ''));
        b.style.setProperty('--div1-span', String(len));
        b.setAttribute('aria-label', label + (typed ? '，已填 ' + typed : ''));
        b.disabled = ctx.locked;
        return b;
      };
      // row 1: a 商 box over every column
      for (let c = 0; c < cols; c++) put(box('q' + c, `${place(q, c)}上的商`, 1), row, c, c);
      row += 1;
      // row 2: divisor + bracket + dividend
      const dv = el('span', 'div1-divisor', String(k));
      dv.style.gridRow = String(row); dv.style.gridColumn = '1 / 2';
      sheet.append(dv);
      const dd = el('span', 'div1-dividend');
      d.split('').forEach(ch => dd.append(el('span', 'div1-digit', ch)));
      put(dd, row, 0, cols - 1);
      row += 1;
      steps.forEach((s, i) => {
        const pl = String(s.prod).length, partLen = String(s.part).length, nl = String(s.next).length;
        put(box('p' + i, `第 ${i + 1} 步：商和除数的积`, pl), row, s.at - pl + 1, s.at);
        row += 1;
        put(el('span', 'div1-line'), row, s.at - Math.max(pl, partLen) + 1, s.at);
        row += 1;
        put(box('n' + i, s.end === s.at ? '余数' : `第 ${i + 1} 步：减完落下后的数`, nl), row, s.end - nl + 1, s.end);
        row += 1;
      });
      wrap.append(sheet);
      if (!ctx.locked) {
        const id = a.active, kind = id[0], i = Number(id.slice(1));
        let tip;
        if (kind === 'q') tip = Number(id.slice(1)) < qstart ? '这一位上面要不要写商？想一想够不够除。' : '一商：想除数乘几最接近又不超过，写在这一位上面';
        else if (kind === 'p') tip = '二乘：商和除数相乘，积写在下面，数位对齐';
        else tip = steps[i] && steps[i].end === steps[i].at ? '三减：减出的数就是余数，要比除数小' : '三减：减完把下一位落下来，合起来写';
        wrap.append(el('p', 'div1-step', tip));
        wrap.append(keypad(q, a, ctx, seq, span));
      }
      return wrap;
    },
    value(q, a) {
      const v = toValue(q, a.cells);
      if (v.q.every(x => !x) || v.p.some(x => !x) || v.n.some(x => !x)) return { incomplete: '把竖式里的商、积和每一步减完的数都填上，再提交。' };
      return { value: v };
    },
    check(q, v) {
      if (!okShape(q, v)) return false;
      const w = want(q), c = cellsOf(v);
      return Object.keys(w).every(id => same(c[id] || '', w[id]));
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose: (q, v) => (okShape(q, v) ? why(q, v) : ''),
  };
})();
