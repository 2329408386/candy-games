// 小数初相识 (三年级下册·第六单元 小数的初步认识). Load after modes.js.
// Mode "placecard" (填数位表): q = {given, kind: 'money'|'length'|'plain', unit, cells: [十位, 个位, 十分位, 百分位]}.
//   A 数位表 十位 | 个位 | 小数点 | 十分位 | 百分位 (整数部分 / 小数部分). The child taps a cell and types one digit; the
//   小数点 is printed. q.cells holds the digit each cell needs ('' = stays empty: 十位 of a number below 10, 百分位 when
//   there is no 分 / 厘米). Right only when every cell matches — the 0 placeholder in 十分位 (5 元 8 分 → 5.08) and the
//   0 in 个位 (8 角 5 分 → 0.85) are required; a 0 written in an empty 百分位 (4.60) is accepted, a leading 0 in 十位 is
//   not. Value {c: [十位, 个位, 十分位, 百分位]} digit strings.
// Figure "decimal3-column": q.column = {a, b, op} (decimal strings), drawn as a column with the decimal points lined up.
(() => {
  'use strict';
  const { el, button } = PK;
  const SIGN = { '+': '＋', '-': '－' };
  const PLACE = ['十位', '个位', '十分位', '百分位'];

  // the decimal the child has built, '□' for an empty 个位
  function built(c) {
    const int = (c[0] || '') + (c[1] || '□');
    return int + '.' + (c[2] || (c[3] ? '□' : '')) + (c[3] || '');
  }
  function cellRight(q, c, i) {
    const want = q.cells[i], got = c[i] || '';
    if (got === want) return true;
    return i === 3 && want === '' && got === '0' && !!c[2];  // 4.60 = 4.6
  }
  const allRight = (q, c) => [0, 1, 2, 3].every(i => cellRight(q, c, i));

  PK.modes.placecard = {
    init: () => ({ c: ['', '', '', ''], active: 1 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-decimal3');
      wrap.append(el('p', 'prompt', q.prompt));
      const given = el('div', 'decimal3-given', q.given);
      wrap.append(given);

      const table = el('div', 'decimal3-table');
      table.setAttribute('aria-label', '数位表');
      table.append(el('span', 'decimal3-part int', '整数部分'), el('span', 'decimal3-part dot', ''), el('span', 'decimal3-part frac', '小数部分'));
      ['十位', '个位', '', '十分位', '百分位'].forEach(t => table.append(el('span', 'decimal3-tag', t)));
      [0, 1, 'dot', 2, 3].forEach(i => {
        if (i === 'dot') return table.append(el('span', 'decimal3-dot', '.'));
        let cls = 'decimal3-cell' + (a.active === i && !ctx.locked ? ' active' : '');
        if (ctx.result) cls += cellRight(q, a.c, i) ? ' right' : ' wrong';
        const b = button(a.c[i] || '', () => ctx.change(s => (s.active = i)), cls);
        b.setAttribute('aria-label', `${PLACE[i]}${a.c[i] ? '，已填 ' + a.c[i] : '，空着'}`);
        b.disabled = ctx.locked;
        table.append(b);
      });
      wrap.append(table);

      const any = a.c.some(Boolean);
      const shown = el('p', 'decimal3-built');
      shown.append('你填的数：', el('b', '', any ? built(a.c) : '—'), q.unit ? ` ${q.unit}` : '');
      wrap.append(shown);
      if (ctx.locked) return wrap;

      wrap.append(el('p', 'decimal3-tip', '点格子，再按数字。没有数的高位空着；中间没有数要写 0 占位。'));
      const pad = el('div', 'keypad decimal3-pad');
      for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
        pad.append(button(key, () => ctx.change(s => {
          if (key === '清空') { s.c = ['', '', '', '']; s.active = 1; }
          else if (key === '⌫') {
            if (s.c[s.active]) s.c[s.active] = '';
            else if (s.active > 0) { s.active -= 1; s.c[s.active] = ''; }
          } else {
            s.c[s.active] = key;
            if (s.active < 3) s.active += 1;
          }
        }), 'key'));
      }
      wrap.append(pad);
      return wrap;
    },
    value(q, a) {
      if (!a.c[2] && !a.c[3]) return { incomplete: '小数部分还没有填，填好再提交。' };
      return { value: { c: a.c.map(x => x || '') } };
    },
    check: (q, v) => !!v && Array.isArray(v.c) && v.c.length === 4 && allRight(q, v.c),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.c)) return '';
      const c = v.c.map(x => x || ''), w = q.cells;
      const big = { money: '元', length: '米' }[q.kind];
      const mid = { money: '角', length: '分米' }[q.kind];
      const low = { money: '分', length: '厘米' }[q.kind];
      if (c[0] === '0') return '整数部分最高位的 0 不用写，十位空着就行。';
      if (!c[1] && w[1] === '0') return '整数部分是 0 的时候，个位要写 0，比如 0.85。';
      if (c[0] !== w[0] || c[1] !== w[1]) return big ? `${big}和小数的整数部分对应：有几${big === '元' ? '元' : '米'}，整数部分就是几。` : '整数部分填错了，先看整数部分是几。';
      if (w[2] === '0' && c[2] === w[3] && !c[3] && w[3]) {
        return mid ? `一${mid === '角' ? '角' : '分米'}也没有，十分位要写 0 占位，再在百分位写${low}的数。` : '小数点后第一位是 0，十分位要写 0 占位。';
      }
      if (c[2] === w[3] && c[3] === w[2] && w[2] !== w[3]) {
        return mid ? `${mid}和小数点后第一位（十分位）对应，${low}和第二位（百分位）对应。` : '十分位是小数点后第一位，百分位是第二位，别填反了。';
      }
      if (c[3] && !w[3] && c[3] !== '0') return low ? `没有${low}，百分位空着（或写 0）。` : '这个小数只有一位小数，百分位空着。';
      if (!c[3] && w[3]) return low ? `还有${low}，要写在百分位上。` : '百分位上还有数，别漏了。';
      return mid ? `${big}对应整数部分，${mid}对应十分位，${low}对应百分位。` : '整数部分写在小数点左边，小数部分依次写在十分位、百分位。';
    },
  };

  // column with the decimal points lined up; every row split as [integer, fraction]
  PK.figures['decimal3-column'] = q => {
    const { a, b, op } = q.column;
    const split = s => { const [i, f = ''] = String(s).split('.'); return [i, f]; };
    const rows = [split(a), split(b)];
    const iw = Math.max(...rows.map(r => r[0].length)), fw = Math.max(...rows.map(r => r[1].length));
    const box = el('div', 'decimal3-column');
    box.setAttribute('aria-label', `竖式 ${a} ${SIGN[op]} ${b}，小数点对齐`);
    rows.forEach(([i, f], k) => {
      const r = el('div', 'decimal3-crow');
      r.append(el('span', 'decimal3-ch op', k === 1 ? SIGN[op] : ''));
      for (const ch of i.padStart(iw, ' ')) r.append(el('span', 'decimal3-ch', ch === ' ' ? '' : ch));
      r.append(el('span', 'decimal3-ch point', fw ? (f ? '.' : '') : ''));
      for (const ch of f.padEnd(fw, ' ')) r.append(el('span', 'decimal3-ch', ch === ' ' ? '' : ch));
      box.append(r);
    });
    box.append(el('div', 'decimal3-cline'));
    const r = el('div', 'decimal3-crow');
    r.append(el('span', 'decimal3-ch op', ''));
    for (let k = 0; k < iw + fw + 1; k++) r.append(el('span', 'decimal3-ch ' + (k === iw ? 'point' : 'blank'), k === iw ? '.' : ''));
    box.append(r);
    return box;
  };
})();
