// 小数加减法 (四年级下册·第六单元 小数的加减法). Load after modes.js.
// Mode "deccol" (对齐再算): q = {a, b, op: '+'|'-', answer}. a and b are decimal strings with different numbers of
//   decimal places (one may be a whole number); q.answer is the result written with as many decimals as the longer one
//   ("6.55", "40.47"). The second number starts "末尾对齐" like a whole-number column (its last digit under the last digit
//   of a); the child taps ← / → to slide it until the decimal points line up (shift d = 0). "补 0" writes the missing
//   0s (and the point of a whole number) on the number with fewer decimals — required when the minuend has fewer
//   decimals (9.3－2.75 → 9.30), optional otherwise. Then the result cells are filled from the lowest place leftwards;
//   the point of the result row is printed under the points. Leading cells above the answer stay empty.
//   Value {d, pad, r: [lowest place first]}. Right only when d = 0, padded when required and every cell right.
(() => {
  'use strict';
  const { el, button } = PK;
  const SIGN = { '+': '＋', '-': '－' };
  const PLACE = { 4: '万位', 3: '千位', 2: '百位', 1: '十位', 0: '个位', '-1': '十分位', '-2': '百分位', '-3': '千分位', '-4': '' };
  const dp = s => (s.includes('.') ? s.split('.')[1].length : 0);
  const ilen = s => s.split('.')[0].length;

  // everything the layout and the grading need, derived from q
  function info(q) {
    const da = dp(q.a), db = dp(q.b), m = Math.max(da, db);
    const hiR = Math.max(ilen(q.a), ilen(q.b), ilen(q.answer)) - 1;
    const d0 = da - db;
    const lb = ilen(q.b);
    // from the starting place to one step past the right place
    let dLo = d0 < 0 ? d0 : -1, dHi = d0 > 0 ? d0 : 1;
    dLo = Math.max(dLo, lb - 4, -3);
    dHi = Math.min(dHi, 3 - db, 3);
    const top = Math.max(ilen(q.a) - 1, hiR, lb - 1 - dLo);
    const low = Math.min(-m, -db - dHi);
    const needPad = q.op === '-' && da < db;
    const padWho = da < db ? 'a' : 'b';
    // expected digit per result cell, index 0 = place −m
    const [ip, fp = ''] = q.answer.split('.');
    const want = [];
    for (let p = -m; p <= hiR; p++) {
      if (p < 0) want.push(fp[-p - 1]);
      else want.push(p < ip.length ? ip[ip.length - 1 - p] : '');
    }
    const scale = s => Math.round(Number(s) * 10 ** m);
    return { da, db, m, hiR, d0, dLo, dHi, top, low, needPad, padWho, want, A: scale(q.a), B: scale(q.b), R: scale(q.answer) };
  }

  // the characters of a number by place: {place: char}, plus the place of its units digit
  function places(s, padTo) {
    const [ip, fp0 = ''] = s.split('.');
    const fp = padTo ? fp0.padEnd(padTo, '0') : fp0;
    const out = {};
    [...ip].forEach((ch, i) => (out[ip.length - 1 - i] = { ch }));
    [...fp].forEach((ch, i) => (out[-1 - i] = { ch, added: i >= fp0.length }));
    return { cells: out, point: fp.length > 0 };
  }

  function grid(I) {
    const n = I.top - I.low + 1;
    return { n, cols: `2rem repeat(${n}, var(--decadd-cell))` };
  }

  function numberRow(I, g, s, padTo, shift, sign, cls) {
    const row = el('div', 'decadd-row' + (cls ? ' ' + cls : ''));
    row.style.gridTemplateColumns = g.cols;
    row.append(el('span', 'decadd-cell op', sign ? SIGN[sign] : ''));
    const { cells, point } = places(s, padTo);
    for (let col = I.top; col >= I.low; col--) {
      const p = col + shift;  // the place of the number that sits in this column
      const c = cells[p];
      const span = el('span', 'decadd-cell' + (c && c.added ? ' added' : '') + (c && p === 0 && point ? ' pt' : ''), c ? c.ch : '');
      row.append(span);
    }
    return row;
  }

  PK.modes.deccol = {
    init: q => {
      const I = info(q);
      return { d: I.d0, pad: false, r: Array(I.want.length).fill(''), active: 0 };
    },
    render(q, a, ctx) {
      const I = info(q);
      const g = grid(I);
      const wrap = el('div', 'q-decadd');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'decadd-sheet');
      sheet.style.setProperty('--decadd-n', g.n);
      sheet.setAttribute('aria-label', `竖式 ${q.a} ${SIGN[q.op]} ${q.b}`);
      const head = el('div', 'decadd-row head');
      head.style.gridTemplateColumns = g.cols;
      head.append(el('span', 'decadd-cell op', ''));
      // only 百位—百分位 are labelled; the outer columns are just room for moving the number
      for (let col = I.top; col >= I.low; col--) head.append(el('span', 'decadd-cell tag', Math.abs(col) <= 2 ? PLACE[col] : ''));
      sheet.append(head);
      const padA = a.pad && I.padWho === 'a' ? I.m : 0, padB = a.pad && I.padWho === 'b' ? I.m : 0;
      sheet.append(numberRow(I, g, q.a, padA, 0, '', 'top'));
      sheet.append(numberRow(I, g, q.b, padB, a.d, q.op, 'second' + (ctx.result ? (a.d === 0 ? ' right' : ' wrong') : '')));
      sheet.append(el('div', 'decadd-line'));
      const ans = el('div', 'decadd-row answer');
      ans.style.gridTemplateColumns = g.cols;
      ans.append(el('span', 'decadd-cell op', ''));
      for (let col = I.top; col >= I.low; col--) {
        const i = col + I.m;
        if (col > I.hiR || col < -I.m) { ans.append(el('span', 'decadd-cell')); continue; }
        let cls = 'decadd-ans' + (a.active === i && !ctx.locked ? ' active' : '') + (col === 0 && I.m ? ' pt' : '');
        if (ctx.result) cls += (a.r[i] || '') === I.want[i] ? ' right' : ' wrong';
        const b = button(a.r[i] || '', () => ctx.change(s => (s.active = i)), cls);
        b.setAttribute('aria-label', `得数的${PLACE[col]}${a.r[i] ? '，已填 ' + a.r[i] : ''}`);
        b.disabled = ctx.locked;
        ans.append(b);
      }
      sheet.append(ans);
      wrap.append(sheet);
      if (ctx.locked) return wrap;

      const tools = el('div', 'decadd-tools');
      const left = button('← 左移', () => ctx.change(s => (s.d = Math.max(I.dLo, s.d - 1))), 'decadd-move');
      left.disabled = a.d <= I.dLo;
      left.setAttribute('aria-label', `把 ${q.b} 向左移一格`);
      const right = button('右移 →', () => ctx.change(s => (s.d = Math.min(I.dHi, s.d + 1))), 'decadd-move');
      right.disabled = a.d >= I.dHi;
      right.setAttribute('aria-label', `把 ${q.b} 向右移一格`);
      const who = I.padWho === 'a' ? q.a : q.b;
      const pad = button(a.pad ? '去掉补的 0' : `给 ${who} 补 0`, () => ctx.change(s => (s.pad = !s.pad)), 'decadd-pad' + (a.pad ? ' on' : ''));
      tools.append(left, right, pad);
      wrap.append(tools);
      const tip = el('p', 'decadd-tip');
      tip.append(el('span', '', '① 移动下面的数，让小数点对齐'), el('span', '', '② 从最低位算起，填出得数'));
      wrap.append(tip);
      const keys = el('div', 'keypad decadd-keys');
      for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
        keys.append(button(key, () => ctx.change(s => {
          if (key === '清空') { s.r = s.r.map(() => ''); s.active = 0; }
          else if (key === '⌫') {
            if (s.r[s.active]) s.r[s.active] = '';
            else if (s.active > 0) { s.active -= 1; s.r[s.active] = ''; }
          } else {
            s.r[s.active] = key;
            if (s.active < s.r.length - 1) s.active += 1;  // 从最低位算起，一位一位往左
          }
        }), 'key'));
      }
      wrap.append(keys);
      return wrap;
    },
    value(q, a) {
      const I = info(q);
      if (a.r.slice(0, I.m + 1).some(x => !x)) return { incomplete: '从最低位算起，把得数的小数部分和个位都填上，再提交。' };
      return { value: { d: a.d, pad: !!a.pad, r: [...a.r] } };
    },
    check(q, v) {
      const I = info(q);
      if (!v || !Array.isArray(v.r) || v.r.length !== I.want.length) return false;
      return v.d === 0 && (!I.needPad || !!v.pad) && I.want.every((x, i) => (v.r[i] || '') === x);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.r)) return '';
      const I = info(q);
      if (v.d !== 0) {
        if (v.d === I.d0) return '小数加减要把小数点对齐（相同数位对齐），不能像整数那样末尾对齐。';
        return '小数点还没有对齐：个位对个位、十分位对十分位，小数点对着小数点。';
      }
      const lead = I.want.findIndex((x, i) => x === '' && v.r[i] === '0');
      if (lead >= 0) return '得数最高位前面的 0 不用写。';
      const n = Number([...v.r].reverse().join('') || 'NaN');
      if (n === I.R) {
        if (I.needPad && !v.pad) {
          return I.da === 0 ? `${q.a} 是整数，要先在它右边点上小数点，再添上 0，写成 ${q.a}.${'0'.repeat(I.m)}，再减。`
            : `${q.a} 的小数位数比 ${q.b} 少，要先在末尾添 0，写成 ${q.a}${'0'.repeat(I.m - I.da)}，再减。`;
        }
        return '';
      }
      const name = i => PLACE[i - I.m];
      const dig = (x, i) => Math.floor(x / 10 ** i) % 10;
      if (I.needPad && n === I.R + 2 * dig(I.B, 0)) {
        return `${q.a} 的${PLACE[-I.m]}上没有数，不能把 ${dig(I.B, 0)} 直接落下来；先添 0，再从前一位退 1 当 10 去减。`;
      }
      // columns a carry goes into / columns that lend
      const cols = [];
      let c = 0;
      const width = String(Math.max(I.A, I.B)).length;
      for (let i = 0; i < width; i++) {
        c = q.op === '+' ? (dig(I.A, i) + dig(I.B, i) + c >= 10 ? 1 : 0) : (dig(I.A, i) - c < dig(I.B, i) ? 1 : 0);
        if (c) cols.push(i + 1);
      }
      const sign = q.op === '+' ? -1 : 1;
      for (let mask = 1; mask < 1 << cols.length; mask++) {
        const used = cols.filter((_, j) => mask & (1 << j));
        if (n !== I.R + sign * used.reduce((t, i) => t + 10 ** i, 0)) continue;
        const i = used[0];
        return q.op === '+' ? `${name(i - 1)}相加满十，要向${name(i)}进 1，算${name(i)}时别忘了加上进位的 1。`
          : `${name(i)}退了 1 给${name(i - 1)}，算${name(i)}时要记得减去退位的 1。`;
      }
      if (q.op === '-') {
        let back = 0;
        for (let i = 0; i < width; i++) back += Math.abs(dig(I.A, i) - dig(I.B, i)) * 10 ** i;
        if (n === back) return '不够减时不能倒过来用大数减小数，要从前一位退 1 当 10 再减。';
      }
      return q.op === '+' ? '小数点对齐后，从最低位加起，哪一位满十就向前一位进 1。' : '小数点对齐后，从最低位减起，哪一位不够减就从前一位退 1。';
    },
  };
})();
