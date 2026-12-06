// 小数的意义 (四年级下册·第四单元 小数的意义和性质). Load after modes.js.
// Mode "decgrid" (涂一涂): q = {kind: 'ten'|'hundred', target, answer, ask}. kind ten is a strip of 10 equal parts,
//   kind hundred a 10×10 百格图 (the button at the start of each row fills or clears that row). The child shades parts;
//   with q.ask the child also types the decimal (q.answer). Right when the shaded count is q.target (any parts) and,
//   when asked, the typed number equals q.answer. Value {count, typed}.
// Mode "movedot" (移小数点): q = {start, shift, answer}. The digits of q.start sit in boxes with a red decimal point; ←
//   and → move the point one place (0s are added as needed and shown in orange; zeros the number does not need are
//   faded). Right when the point has moved exactly q.shift places (positive = right). Value {k}.
(() => {
  'use strict';
  const { el, button } = PK;
  const MAXMOVE = 4;
  const CN = ['', '一', '两', '三', '四'];
  const NUM = '零一二三四五六七八九';

  // ---------------- decgrid ----------------
  const count = cells => cells.filter(Boolean).length;
  PK.modes.decgrid = {
    init: q => ({ cells: Array(q.kind === 'ten' ? 10 : 100).fill(false), parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-decsense');
      wrap.append(el('p', 'prompt', q.prompt));
      const n = count(a.cells);
      const bad = ctx.result && n !== q.target;
      if (q.kind === 'ten') {
        const strip = el('div', 'decsense-strip' + (bad ? ' bad' : ''));
        strip.setAttribute('aria-label', '平均分成 10 份的长条');
        for (let i = 0; i < 10; i++) {
          const b = button('', () => ctx.change(s => (s.cells[i] = !s.cells[i])), 'decsense-part' + (a.cells[i] ? ' on' : ''));
          b.setAttribute('aria-label', `第 ${i + 1} 份${a.cells[i] ? '，已涂' : ''}`);
          b.disabled = ctx.locked;
          strip.append(b);
        }
        wrap.append(strip);
        wrap.append(el('p', 'decsense-count', `已涂 ${n} 份，共 10 份`));
      } else {
        const grid = el('div', 'decsense-grid' + (bad ? ' bad' : ''));
        grid.setAttribute('aria-label', '百格图，共 100 格');
        for (let r = 0; r < 10; r++) {
          const row = el('div', 'decsense-row');
          const full = a.cells.slice(r * 10, r * 10 + 10).every(Boolean);
          const rb = button(full ? '−' : '＋10', () => ctx.change(s => {
            const on = !s.cells.slice(r * 10, r * 10 + 10).every(Boolean);
            for (let c = 0; c < 10; c++) s.cells[r * 10 + c] = on;
          }), 'decsense-rowbtn');
          rb.setAttribute('aria-label', `${full ? '擦掉' : '涂满'}第 ${r + 1} 行`);
          rb.disabled = ctx.locked;
          row.append(rb);
          for (let c = 0; c < 10; c++) {
            const i = r * 10 + c;
            const b = button('', () => ctx.change(s => (s.cells[i] = !s.cells[i])), 'decsense-cell' + (a.cells[i] ? ' on' : ''));
            b.setAttribute('aria-label', `第 ${r + 1} 行第 ${c + 1} 格${a.cells[i] ? '，已涂' : ''}`);
            b.disabled = ctx.locked;
            row.append(b);
          }
          grid.append(row);
        }
        wrap.append(grid);
        wrap.append(el('p', 'decsense-count', `已涂 ${n} 格，共 100 格`));
      }
      if (q.ask) wrap.append(PK.numberFields([{ before: '写成小数：', answer: q.answer }], a, ctx, { decimal: true, digits: 5 }));
      return wrap;
    },
    value(q, a) {
      const n = count(a.cells);
      if (!n) return { incomplete: '先涂色，再提交。' };
      if (q.ask && !a.parts[0]) return { incomplete: '再把小数写进“写成小数”的框里。' };
      return { value: { count: n, typed: q.ask ? a.parts[0] : '' } };
    },
    check: (q, v) => !!v && v.count === q.target && (!q.ask || PK.sameNumber(v.typed, q.answer)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v !== 'object') return '';
      const unit = q.kind === 'ten' ? '份' : '格';
      if (v.count !== q.target) {
        if (q.kind === 'hundred' && v.count * 10 === q.target) {
          return `${q.answer} 是十分之${NUM[q.target / 10]}，也就是 ${q.target} 个百分之一，百格图里要涂 ${q.target} 格（${q.target / 10} 整行）。`;
        }
        if (q.kind === 'hundred' && q.target < 10 && v.count === q.target * 10) {
          return `${q.answer} 是百分之${NUM[q.target]}，只涂 ${q.target} 格；涂 ${v.count} 格是 ${v.count / 100}。`;
        }
        const d = v.count - q.target;
        return `${q.answer} 要涂 ${q.target} ${unit}，你涂了 ${v.count} ${unit}，${d > 0 ? '多' : '少'}了 ${Math.abs(d)} ${unit}。`;
      }
      if (q.ask && !PK.sameNumber(v.typed, q.answer)) {
        return q.kind === 'ten' ? `十分之几写成一位小数：${q.answer}。` : `百分之几写成两位小数：${q.answer}。`;
      }
      return '';
    },
  };

  // ---------------- movedot ----------------
  // digits of s and where the point sits (number of digits before it)
  function parse(s) {
    const [i, f = ''] = String(s).split('.');
    return { digits: i + f, point: i.length };
  }
  // the boxes after moving k places: [{ch, kind: 'digit'|'pad'|'faint'}], and the index the point follows
  function layout(start, k) {
    let { digits, point } = parse(start);
    point += k;
    let padL = 0, padR = 0;
    if (point < 1) { padL = 1 - point; }
    if (point > digits.length) { padR = point - digits.length; }
    const boxes = [];
    for (let i = 0; i < padL; i++) boxes.push({ ch: '0', kind: 'pad' });
    for (const ch of digits) boxes.push({ ch, kind: 'digit' });
    for (let i = 0; i < padR; i++) boxes.push({ ch: '0', kind: 'pad' });
    const at = point + padL;  // digits before the point
    // faint: leading zeros before the 个位 and trailing zeros after the point — the number does not need them
    for (let i = 0; i < at - 1 && boxes[i].ch === '0'; i++) boxes[i].kind = 'faint';
    for (let i = boxes.length - 1; i >= at && boxes[i].ch === '0'; i--) boxes[i].kind = 'faint';
    return { boxes, at };
  }
  function shown(start, k) {
    const { boxes, at } = layout(start, k);
    const keep = boxes.map(b => b.ch);
    let int = keep.slice(0, at).join('').replace(/^0+(?=\d)/, '');
    let frac = keep.slice(at).join('').replace(/0+$/, '');
    return int + (frac ? '.' + frac : '');
  }
  PK.decsenseShown = shown;

  PK.modes.movedot = {
    init: () => ({ k: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-decsense');
      wrap.append(el('p', 'prompt', q.prompt));
      const { boxes, at } = layout(q.start, a.k);
      const row = el('div', 'decsense-digits' + (ctx.result ? (a.k === q.shift ? ' right' : ' wrong') : ''));
      row.setAttribute('aria-label', `现在的数是 ${shown(q.start, a.k)}`);
      boxes.forEach((b, i) => {
        if (i === at) row.append(el('span', 'decsense-point', '.'));
        row.append(el('span', 'decsense-digit ' + b.kind, b.ch));
      });
      if (at === boxes.length) row.append(el('span', 'decsense-point ghost', '.'));
      wrap.append(row);
      const moved = a.k === 0 ? '小数点还在原来的位置' : `小数点向${a.k > 0 ? '右' : '左'}移动了${CN[Math.abs(a.k)]}位`;
      const info = el('p', 'decsense-moved');
      info.append(moved + '，现在是 ', el('b', '', shown(q.start, a.k)));
      wrap.append(info);
      if (ctx.locked) return wrap;
      const pad = el('div', 'decsense-arrows');
      const left = button('← 向左移一位', () => ctx.change(s => (s.k = Math.max(-MAXMOVE, s.k - 1))), 'decsense-arrow');
      const right = button('向右移一位 →', () => ctx.change(s => (s.k = Math.min(MAXMOVE, s.k + 1))), 'decsense-arrow');
      left.disabled = a.k <= -MAXMOVE;
      right.disabled = a.k >= MAXMOVE;
      pad.append(left, right);
      wrap.append(pad);
      const reset = button('回到原来的位置', () => ctx.change(s => (s.k = 0)), 'decsense-reset');
      reset.disabled = a.k === 0;
      wrap.append(reset);
      wrap.append(el('p', 'decsense-tip', '橙色的 0 是位数不够时补上的 0；淡色的 0 写不写都一样。'));
      return wrap;
    },
    value: (q, a) => (a.k === 0 ? { incomplete: '先按 ← 或 → 移动小数点，再提交。' } : { value: { k: a.k } }),
    check: (q, v) => !!v && v.k === q.shift,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v.k !== 'number') return '';
      const n = Math.abs(q.shift), times = 10 ** n;
      const dir = q.shift > 0 ? '右' : '左';
      if (v.k === 0) return '小数点还没有移动。';
      if (/找回原来的数/.test(q.prompt)) {
        const back = q.shift > 0 ? '左' : '右';
        return `原数的小数点向${back}移动了${CN[n]}位，找回原数要反过来，向${dir}移动${CN[n]}位；你向${v.k > 0 ? '右' : '左'}移动了${CN[Math.abs(v.k)]}位。`;
      }
      if (Math.sign(v.k) !== Math.sign(q.shift)) {
        if (/改写成以/.test(q.prompt)) {
          return q.shift > 0 ? `大单位改写成小单位要乘进率 ${times}，数变大，小数点向右移。` : `小单位改写成大单位要除以进率 ${times}，数变小，小数点向左移。`;
        }
        return q.shift > 0 ? `乘 ${times}（扩大），数要变大，小数点向右移。` : `除以 ${times}（缩小），数要变小，小数点向左移。`;
      }
      const need = q.shift > 0 ? `乘 ${times}` : `除以 ${times}`;
      let tip = `${need}，小数点向${dir}移动${CN[n]}位（${times} 后面有 ${n} 个 0）；你移动了${CN[Math.abs(v.k)]}位。`;
      if (/[克米角元吨]/.test(q.prompt)) tip = `看两个单位之间的进率：进率是 ${times}，小数点向${dir}移动${CN[n]}位；你移动了${CN[Math.abs(v.k)]}位。`;
      return tip;
    },
  };
})();
