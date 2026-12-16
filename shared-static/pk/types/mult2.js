// 两位数乘两位数 (三年级下册·整数乘法). Mode "mult2dots" 点子图分一分: a dot array of q.rows rows with q.cols dots each
// (q.row says 行 or 排). The child taps the gap between two rows (anywhere on the picture: the nearest gap is taken; the
// ↑ ↓ buttons move it one row) to split the array into two blocks, then types three numbers on the keypad: the dots
// in the upper block (q.cols×上面的行数), in the lower block and in all (q.cols×q.rows). Value {cut, typed: [3]};
// right only when one block is exactly 10 rows (cut is 10 or q.rows−10) and the three numbers are right for that cut.
// Figure "mult2-sheet" draws a 竖式 of q.sheet = {a, b, rows: [第一次乘得的积, 第二次乘得的积 (0 omitted), 积],
// shift: [empty cells on the right of each row], mark: the coloured row or null}.
(() => {
  'use strict';
  const { el, button } = PK;
  const NS = 'http://www.w3.org/2000/svg';
  const S = 20, TOP = 30, LEFT = 12, RIGHT = 64, R = 5.2;
  const UP = '#2f7fc1', DOWN = '#e08a2c', INK = '#43524a', CUT = '#c0392b', GOOD = '#3c8a4f';

  const node = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const parts = (q, cut) => [q.cols * cut, q.cols * (q.rows - cut), q.cols * q.rows];
  const goodCut = (q, cut) => cut === 10 || cut === q.rows - 10;

  function dotsPicture(q, a, ctx) {
    const W = LEFT + q.cols * S + RIGHT, H = TOP + q.rows * S + 6;
    const pic = node('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `点子图：${q.rows} ${q.row}，每${q.row} ${q.cols} 个` });
    const y = k => TOP + k * S; // the gap below row k
    pic.append(node('text', { x: LEFT + (q.cols * S) / 2, y: 18, 'text-anchor': 'middle', class: 'mult2-top' }, `每${q.row} ${q.cols} 个`));
    const cut = a.cut;
    for (let r = 0; r < q.rows; r++) {
      const fill = cut == null ? INK : r < cut ? UP : DOWN;
      for (let c = 0; c < q.cols; c++) pic.append(node('circle', { cx: LEFT + c * S + S / 2, cy: TOP + r * S + S / 2, r: R, fill }));
    }
    if (cut != null) {
      // the cut line and how many rows each block has
      pic.append(node('line', { x1: LEFT - 6, x2: LEFT + q.cols * S + 6, y1: y(cut), y2: y(cut), stroke: CUT, 'stroke-width': 3, 'stroke-dasharray': '7 4' }));
      const lx = LEFT + q.cols * S + 10;
      pic.append(node('text', { x: lx, y: (TOP + y(cut)) / 2 + 6, class: 'mult2-side', fill: UP }, `${cut} ${q.row}`));
      pic.append(node('text', { x: lx, y: (y(cut) + y(q.rows)) / 2 + 6, class: 'mult2-side', fill: DOWN }, `${q.rows - cut} ${q.row}`));
    }
    if (ctx.result && !ctx.result.correct && !goodCut(q, cut)) {
      pic.append(node('line', { x1: LEFT - 6, x2: LEFT + q.cols * S + 6, y1: y(10), y2: y(10), stroke: GOOD, 'stroke-width': 3, 'stroke-dasharray': '3 4' }));
    }
    if (!ctx.locked) {
      // tapping row k's lower half or row k+1's upper half picks the gap below row k
      for (let k = 1; k < q.rows; k++) {
        const hit = node('rect', { x: 0, y: y(k) - S / 2, width: W, height: S, fill: 'transparent', class: 'mult2-hit' });
        hit.addEventListener('click', () => ctx.change(s => (s.cut = k)));
        pic.append(hit);
      }
    }
    const box = el('div', 'mult2-dots');
    box.append(pic);
    return box;
  }

  PK.modes.mult2dots = {
    init: () => ({ cut: null, parts: ['', '', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-mult2dots');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(dotsPicture(q, a, ctx));
      if (!ctx.locked) {
        const tools = el('div', 'mult2-tools');
        const up = button(`↑ 上移一${q.row}`, () => ctx.change(s => (s.cut = Math.max(1, s.cut - 1))), 'mult2-tool');
        const down = button(`↓ 下移一${q.row}`, () => ctx.change(s => (s.cut = Math.min(q.rows - 1, s.cut + 1))), 'mult2-tool');
        up.disabled = a.cut == null || a.cut === 1;
        down.disabled = a.cut == null || a.cut === q.rows - 1;
        tools.append(up, down);
        wrap.append(tools);
      }
      if (a.cut == null) {
        wrap.append(el('p', 'mult2-hint', `点两${q.row}点子中间的缝，把点子图分成两块，让一块正好是 10 ${q.row}。`));
        return wrap;
      }
      const k = a.cut, p = parts(q, k);
      const fields = [
        { before: `上面 ${k} ${q.row}：${q.cols}×${k}＝`, answer: String(p[0]) },
        { before: `下面 ${q.rows - k} ${q.row}：${q.cols}×${q.rows - k}＝`, answer: String(p[1]) },
        { before: `一共：${q.cols}×${q.rows}＝`, answer: String(p[2]) },
      ];
      // with no 10-row block the numbers are not judged one by one: the green line shows where to cut
      const bad = ctx.result && !goodCut(q, k);
      if (bad) wrap.append(el('p', 'mult2-hint', `绿色虚线：在第 10 ${q.row}下面分开，就有一块正好是 10 ${q.row}。`));
      const area = PK.numberFields(fields, a, bad ? { ...ctx, result: null } : ctx);
      area.classList.add('mult2-fields');
      wrap.append(area);
      return wrap;
    },
    value(q, a) {
      if (a.cut == null) return { incomplete: `先在点子图上点一下，分出 10 ${q.row}。` };
      if (a.parts.some(v => !v)) return { incomplete: '三个空都要填：上面一块、下面一块和一共有多少。' };
      return { value: { cut: a.cut, typed: [...a.parts] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.typed) || !goodCut(q, v.cut)) return false;
      return parts(q, v.cut).every((n, i) => PK.sameNumber(v.typed[i], n));
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.typed)) return '';
      const { cols: c, rows: r, row } = q;
      if (!goodCut(q, v.cut)) {
        const total = PK.sameNumber(v.typed[2], c * r) ? '一共有多少算对了！不过' : '';
        return `${total}要分出整十${row}：从上往下数 10 ${row}，在第 10 ${row}下面分开，${c}×10＝${c * 10} 一下就能算出，再算剩下的 ${r - 10} ${row}。`;
      }
      const p = parts(q, v.cut), names = ['上面', '下面'];
      for (let i = 0; i < 2; i++) {
        if (PK.sameNumber(v.typed[i], p[i])) continue;
        const n = i ? r - v.cut : v.cut;
        if (n === 10 && PK.sameNumber(v.typed[i], c)) return `${names[i]}是 10 ${row}，${c}×10 是 ${c} 个十，等于 ${c * 10}，别忘了末尾的 0。`;
        return `${names[i]} ${n} ${row}，每${row} ${c} 个：${c}×${n}＝${p[i]}。`;
      }
      if (PK.sameNumber(v.typed[2], p[0] * 10 + p[1]) || PK.sameNumber(v.typed[2], p[0] + p[1] * 10))
        return `两块合起来就是一共：${p[0]}＋${p[1]}＝${p[2]}，个位和个位对齐再加。`;
      return `两块合起来就是一共：${p[0]}＋${p[1]}＝${p[2]}。`;
    },
  };

  // ---- figure: a finished 竖式, digits in a grid ----
  function cells(text, cols, shift, cls) {
    const row = el('div', 'mult2-row ' + (cls || ''));
    row.style.setProperty('--cols', cols);
    const s = String(text);
    for (let i = 0; i < cols; i++) {
      const at = s.length - (cols - shift - i);
      row.append(el('span', 'mult2-cell', at >= 0 && at < s.length ? s[at] : ''));
    }
    return row;
  }
  PK.figures['mult2-sheet'] = q => {
    const sh = q.sheet;
    const cols = Math.max(String(sh.a).length, String(sh.b).length + 1, ...sh.rows.map((r, i) => r.length + sh.shift[i])) + 1;
    const box = el('div', 'mult2-sheet');
    box.append(cells(sh.a, cols, 0));
    const second = cells(sh.b, cols, 0);
    second.firstChild.textContent = '×';
    box.append(second, el('div', 'mult2-rule'));
    sh.rows.forEach((r, i) => {
      box.append(cells(r, cols, sh.shift[i], sh.mark === i ? 'mark' : ''));
      if (i === 1) box.append(el('div', 'mult2-rule'));
    });
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', `${sh.a}×${sh.b} 的竖式：${sh.rows.join('，')}`);
    return box;
  };
})();
