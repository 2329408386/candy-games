// 竖式小工匠 (一年级下册·100 以内的笔算加、减法). Load after modes.js.
// Mode "vertical" (列竖式): q = {a, b, op: '+'|'-', answer, mark}. The form is drawn in 十位/个位 columns; the child taps
//   the answer cells (个位 first, then 十位) and types digits on the keypad, and taps the small mark cell to write the
//   carry "1" (addition, under the tens of the second number) or the borrow dot (subtraction, over the tens of the top
//   number). Value {t, o, mark}. Right only when both digits are right AND the mark is there exactly when the question
//   needs one (q.mark). diagnose names the usual slips: forgot the carry, forgot the borrowed 1, big-minus-small in
//   the ones, a one-digit number put under the tens, mark missing or extra.
// Figure "vertical-sheet": a finished (or partly blank) column form, q.sheet = {op, rows: [top, second, result]},
//   each row two characters (十位, 个位); ' ' is empty and ① ② are circled blanks. Used by fix and fill questions.
(() => {
  'use strict';
  const { el, button } = PK;
  const SIGN = { '+': '＋', '-': '－' };
  const calc = (a, op, b) => (op === '+' ? a + b : a - b);
  const digitsOf = n => [n >= 10 ? String(Math.floor(n / 10)) : '', String(n % 10)];

  function cell(text, cls) {
    const c = el('span', 'vertical-cell' + (cls ? ' ' + cls : ''), text);
    return c;
  }

  // Header row: blank op column, 十位, 个位
  function head() {
    const r = el('div', 'vertical-row vertical-head');
    r.append(cell('', 'op'), cell('十位', 'tag'), cell('个位', 'tag'));
    return r;
  }

  function numberRow(op, text) {
    const r = el('div', 'vertical-row');
    r.append(cell(op ? SIGN[op] : '', 'op'));
    for (const ch of text) r.append(cell(ch === ' ' ? '' : ch, /[①②]/.test(ch) ? 'blank' : ''));
    return r;
  }

  PK.figures['vertical-sheet'] = q => {
    const s = q.sheet;
    const box = el('div', 'vertical-sheet vertical-static');
    box.setAttribute('aria-label', `竖式：${s.rows[0].trim()} ${SIGN[s.op]} ${s.rows[1].trim()} ＝ ${s.rows[2].trim()}`);
    box.append(head(), numberRow('', s.rows[0]), numberRow(s.op, s.rows[1]), el('div', 'vertical-line'),
      numberRow('', s.rows[2]));
    return box;
  };

  const markName = q => (q.op === '+' ? '进位 1' : '退位点');

  function markCell(q, a, ctx) {
    let cls = 'vertical-mark ' + (q.op === '+' ? 'carry' : 'borrow') + (a.mark ? ' on' : '');
    if (ctx.result) cls += a.mark === !!q.mark ? ' right' : ' wrong';
    const b = button(a.mark ? (q.op === '+' ? '1' : '•') : '', () => ctx.change(s => (s.mark = !s.mark)), cls);
    b.setAttribute('aria-label', `${markName(q)}${a.mark ? '，已写上' : '，没写'}`);
    b.disabled = ctx.locked;
    return b;
  }

  function answerCell(q, a, ctx, key) {
    let cls = 'vertical-ans' + (a.active === key && !ctx.locked ? ' active' : '');
    if (ctx.result) cls += a[key] === digitsOf(q.answer)[key === 't' ? 0 : 1] ? ' right' : ' wrong';
    const b = button(a[key] || '', () => ctx.change(s => (s.active = key)), cls);
    b.setAttribute('aria-label', `得数的${key === 't' ? '十位' : '个位'}${a[key] ? '，已填 ' + a[key] : ''}`);
    b.disabled = ctx.locked;
    return b;
  }

  PK.modes.vertical = {
    init: () => ({ t: '', o: '', mark: false, active: 'o' }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-vertical');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'vertical-sheet');
      sheet.setAttribute('aria-label', `竖式 ${q.a} ${SIGN[q.op]} ${q.b}`);
      sheet.append(head());
      const row = (...cells) => { const r = el('div', 'vertical-row'); r.append(...cells); return r; };
      if (q.op === '-') sheet.append(row(cell('', 'op'), markCell(q, a, ctx), cell('', 'small')));
      sheet.append(numberRow('', String(q.a).padStart(2, ' ')), numberRow(q.op, String(q.b).padStart(2, ' ')));
      if (q.op === '+') sheet.append(row(cell('', 'op'), markCell(q, a, ctx), cell('', 'small')));
      sheet.append(el('div', 'vertical-line'), row(cell('', 'op'), answerCell(q, a, ctx, 't'), answerCell(q, a, ctx, 'o')));
      wrap.append(sheet);

      if (ctx.locked) return wrap;
      wrap.append(el('p', 'vertical-tip', q.op === '+' ? '个位满十，点虚线小格写进位 1' : '个位不够减，点虚线小格点上退位点'));
      const pad = el('div', 'keypad vertical-pad');
      for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
        pad.append(button(key, () => ctx.change(s => {
          if (key === '清空') { s.t = ''; s.o = ''; s.active = 'o'; }
          else if (key === '⌫') {
            if (s[s.active]) s[s.active] = '';
            else if (s.active === 't') { s.active = 'o'; s.o = ''; }
          } else {
            s[s.active] = key;
            if (s.active === 'o') s.active = 't';  // 从个位算起，填完个位到十位
          }
        }), 'key'));
      }
      wrap.append(pad);
      return wrap;
    },
    value(q, a) {
      if (!a.t || !a.o) return { incomplete: '把得数的十位和个位都填上，再提交。' };
      return { value: { t: a.t, o: a.o, mark: !!a.mark } };
    },
    check(q, v) {
      const [t, o] = digitsOf(q.answer);
      return !!v && v.t === t && v.o === o && !!v.mark === !!q.mark;
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const n = Number(v.t + v.o), r = q.answer;
      const a1 = Math.floor(q.a / 10), a0 = q.a % 10, b1 = Math.floor(q.b / 10), b0 = q.b % 10;
      if (n === r) {
        if (q.mark && !v.mark) return q.op === '+' ? '得数对了，个位满十向十位进 1，记得写上进位 1。' : '得数对了，十位退了 1，记得点上退位点。';
        if (!q.mark && v.mark) return q.op === '+' ? '这道题个位相加不满十，不用进位。' : '这道题个位够减，不用退位。';
        return '';
      }
      if (q.op === '+' && q.mark && n === r - 10) return '个位满十要向十位进 1，十位还要加上进位的 1。';
      if (q.op === '-' && q.mark && n === r + 10) return '十位退了 1 给个位，算十位时要记得减去这个 1。';
      if (q.op === '-' && q.mark && n === (a1 - b1) * 10 + (b0 - a0)) return `个位 ${a0} 减 ${b0} 不够减，不能倒过来减，要从十位退 1 当 10。`;
      if (q.b < 10 && n === calc(q.a, q.op, q.b * 10)) return `${q.b} 是一位数，要和个位对齐，写在 ${a0} 的下面。`;
      return '从个位算起，个位对个位、十位对十位。';
    },
  };
})();
