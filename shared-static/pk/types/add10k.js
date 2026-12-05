// 万以内加减法 (二年级下册·万以内的加法和减法). Load after modes.js.
// Mode "colcalc" (列竖式): q = {a, b, op: '+'|'-', answer, marks}. Three-digit numbers in 百位/十位/个位 columns
//   (addition also has a 千位 column for four-digit sums). The child fills the answer cells from 个位 leftwards (the
//   cursor moves left after each digit) and taps the small dashed cells to write the carry "1" (addition: under the
//   十位 / 百位 of the second number, for a carry coming into that column) or the borrow dot (subtraction: over the
//   十位 / 百位 of the top number, for the column that lends 1). q.marks lists the columns (1 = 十位, 2 = 百位) that
//   need a mark; a carry out of the 百位 is written straight into the 千位 of the answer and has no mark.
//   Value {d: [个, 十, 百(, 千)] digit strings, m: [十位 mark, 百位 mark]}. Right only when every digit is right (the
//   千位 stays empty when the sum is below 1000) AND the marks are exactly q.marks.
// Figure "add10k-sheet": a finished column form, q.sheet = {op, rows: [top, second, result]}, each row 4 characters
//   (千 百 十 个, ' ' empty). Used by the 找错 questions.
(() => {
  'use strict';
  const { el, button } = PK;
  const SIGN = { '+': '＋', '-': '－' };
  const PLACE = ['个位', '十位', '百位', '千位'];
  const dig = (n, i) => Math.floor(n / 10 ** i) % 10;
  const width = q => (q.op === '+' ? 4 : 3);
  // the digit expected in each answer cell, '' for an empty leading cell
  const want = q => {
    const s = String(q.answer);
    return Array.from({ length: width(q) }, (_, i) => (i < s.length ? s[s.length - 1 - i] : ''));
  };
  const wantMarks = q => [q.marks.includes(1), q.marks.includes(2)];

  const cell = (text, cls) => el('span', 'add10k-cell' + (cls ? ' ' + cls : ''), text);
  function row(n, cells) {
    const r = el('div', 'add10k-row');
    r.style.gridTemplateColumns = `2.25rem repeat(${n}, 3.25rem)`;
    r.append(...cells);
    return r;
  }
  const head = n => row(n, [cell('', 'op'), ...PLACE.slice(0, n).reverse().map(t => cell(t, 'tag'))]);
  const digitsRow = (n, op, text) => row(n, [cell(op ? SIGN[op] : '', 'op'), ...[...text].map(ch => cell(ch === ' ' ? '' : ch))]);

  PK.figures['add10k-sheet'] = q => {
    const s = q.sheet;
    const cut = Math.min(...s.rows.map(r => r.length - r.trimStart().length));
    const rows = s.rows.map(r => r.slice(cut));
    const n = rows[0].length;
    const box = el('div', 'add10k-sheet add10k-static');
    box.setAttribute('aria-label', `竖式：${rows[0].trim()} ${SIGN[s.op]} ${rows[1].trim()} ＝ ${rows[2].trim()}`);
    box.append(head(n), digitsRow(n, '', rows[0]), digitsRow(n, s.op, rows[1]), el('div', 'add10k-line'), digitsRow(n, '', rows[2]));
    return box;
  };

  function markCell(q, a, ctx, k) {
    const on = a.m[k];
    let cls = 'add10k-mark ' + (q.op === '+' ? 'carry' : 'borrow') + (on ? ' on' : '');
    if (ctx.result) cls += on === wantMarks(q)[k] ? ' right' : ' wrong';
    const b = button(on ? (q.op === '+' ? '1' : '•') : '', () => ctx.change(s => { s.m[k] = !s.m[k]; }), cls);
    b.setAttribute('aria-label', `${PLACE[k + 1]}的${q.op === '+' ? '进位 1' : '退位点'}${on ? '，已写上' : '，没写'}`);
    b.disabled = ctx.locked;
    return b;
  }

  function answerCell(q, a, ctx, i) {
    let cls = 'add10k-ans' + (a.active === i && !ctx.locked ? ' active' : '') + (i === 3 ? ' thousand' : '');
    if (ctx.result) cls += a.d[i] === want(q)[i] ? ' right' : ' wrong';
    const b = button(a.d[i] || '', () => ctx.change(s => (s.active = i)), cls);
    b.setAttribute('aria-label', `得数的${PLACE[i]}${a.d[i] ? '，已填 ' + a.d[i] : ''}`);
    b.disabled = ctx.locked;
    return b;
  }

  // marks row: one cell per column, buttons over/under 十位 and 百位
  function marksRow(q, a, ctx) {
    const n = width(q);
    const cells = [cell('', 'op')];
    for (let i = n - 1; i >= 0; i--) cells.push(i === 1 || i === 2 ? markCell(q, a, ctx, i - 1) : cell('', 'small'));
    return row(n, cells);
  }

  const typedNumber = d => Number([...d].reverse().join('') || 'NaN');

  PK.modes.colcalc = {
    init: q => ({ d: Array(width(q)).fill(''), m: [false, false], active: 0 }),
    render(q, a, ctx) {
      const n = width(q);
      const wrap = el('div', 'q-add10k');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'add10k-sheet');
      sheet.setAttribute('aria-label', `竖式 ${q.a} ${SIGN[q.op]} ${q.b}`);
      sheet.append(head(n));
      if (q.op === '-') sheet.append(marksRow(q, a, ctx));
      sheet.append(digitsRow(n, '', String(q.a).padStart(n, ' ')), digitsRow(n, q.op, String(q.b).padStart(n, ' ')));
      if (q.op === '+') sheet.append(marksRow(q, a, ctx));
      const ans = [cell('', 'op')];
      for (let i = n - 1; i >= 0; i--) ans.push(answerCell(q, a, ctx, i));
      sheet.append(el('div', 'add10k-line'), row(n, ans));
      wrap.append(sheet);

      if (ctx.locked) return wrap;
      wrap.append(el('p', 'add10k-tip', q.op === '+' ? '满十进 1：点前一位下面的虚线小格写上 1' : '不够减：点前一位上面的虚线小格点上退位点'));
      const pad = el('div', 'keypad add10k-pad');
      for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
        pad.append(button(key, () => ctx.change(s => {
          if (key === '清空') { s.d = s.d.map(() => ''); s.active = 0; }
          else if (key === '⌫') {
            if (s.d[s.active]) s.d[s.active] = '';
            else if (s.active > 0) { s.active -= 1; s.d[s.active] = ''; }
          } else {
            s.d[s.active] = key;
            if (s.active < s.d.length - 1) s.active += 1;  // 从个位算起，一位一位往左
          }
        }), 'key'));
      }
      wrap.append(pad);
      return wrap;
    },
    value(q, a) {
      if (a.d.slice(0, 3).some(x => !x)) return { incomplete: '把得数的个位、十位、百位都填上，再提交。' };
      return { value: { d: [...a.d], m: [!!a.m[0], !!a.m[1]] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.d) || v.d.length !== width(q)) return false;
      const w = want(q), m = wantMarks(q);
      return w.every((x, i) => (v.d[i] || '') === x) && !!v.m[0] === m[0] && !!v.m[1] === m[1];
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.d)) return '';
      if (v.d[3] === '0') return '最高位是 0 不用写，千位空着就行。';
      const n = typedNumber(v.d), r = q.answer, m = wantMarks(q);
      if (n === r) {
        for (const k of [0, 1]) {
          const where = PLACE[k + 1];
          if (m[k] && !v.m[k]) return q.op === '+' ? `得数对了，${where}加上了进位的 1，记得在${where}写上进位 1。` : `得数对了，${where}退了 1，记得在${where}上点退位点。`;
          if (!m[k] && v.m[k]) return q.op === '+' ? `${where}没有进位，不用写进位 1。` : `${where}没有退 1，不用点退位点。`;
        }
        return '';
      }
      // columns a carry goes INTO (1..3) / columns that lend (1..2)
      const cols = [];
      let c = 0;
      for (let i = 0; i < 3; i++) {
        c = q.op === '+' ? (dig(q.a, i) + dig(q.b, i) + c >= 10 ? 1 : 0) : (dig(q.a, i) - c < dig(q.b, i) ? 1 : 0);
        if (c) cols.push(i + 1);
      }
      const sign = q.op === '+' ? -1 : 1;
      for (let mask = 1; mask < 1 << cols.length; mask++) {
        const used = cols.filter((_, j) => mask & (1 << j));
        if (n !== r + sign * used.reduce((t, i) => t + 10 ** i, 0)) continue;
        const i = used[0], where = PLACE[i], from = PLACE[i - 1];
        if (q.op === '+') {
          if (used.length === 1 && i === 3) return '百位相加满十，要向千位进 1，千位写上 1。';
          return `${from}相加满十向${where}进了 1，算${where}时别忘了加上进位的 1。`;
        }
        if (dig(q.a, 1) === 0 && used.includes(2)) return '十位是 0，不够退，要先从百位退 1 当 10，再退给个位；百位要减去退走的 1。';
        return `${where}退了 1 给${from}，算${where}时要记得减去退位的 1。`;
      }
      if (q.op === '-') {
        let back = 0;
        for (let i = 0; i < 3; i++) back += Math.abs(dig(q.a, i) - dig(q.b, i)) * 10 ** i;
        if (n === back) return '不够减时不能倒过来用大数减小数，要从前一位退 1 当 10 再减。';
      }
      return '相同数位对齐，从个位算起，一位一位地算。';
    },
  };
})();
