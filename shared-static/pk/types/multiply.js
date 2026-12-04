// 竖式乘法工坊 (四年级上册·多位数乘两位数). Mode "column": a 竖式 on a digit grid; the child taps one of the three
// answer rows (个位乘得的积, 十位乘得的积 written in full like 2460, 积) and types it on the keypad, digits filling the
// grid from the right so they line up under the factors. Figure "multiply-sheet" draws a finished 竖式 (q.sheet, the
// 找错 questions) in the same grid. 末尾有 0 and 口算 questions are plain "fill".
(() => {
  'use strict';
  const { el, button } = PK;
  const LABELS = ['个位乘得的积', '十位乘得的积', '积'];

  const width = (q, rows) => Math.max(String(q.a).length, String(q.b).length + 1, ...rows.map(r => String(r).length)) + 1;

  // One grid row: text right-aligned over `cols` cells. Cells are spans so a row can live inside a button.
  function cells(text, cols, cls = '') {
    const row = el('span', 'mul-cells ' + cls);
    row.style.setProperty('--cols', cols);
    const s = String(text);
    for (let i = 0; i < cols; i++) {
      const ch = s[s.length - cols + i] ?? '';
      row.append(el('span', 'mul-cell', ch));
    }
    return row;
  }

  function factors(q, cols) {
    const box = el('div', 'mul-factors');
    box.append(cells(q.a, cols));
    const second = cells(q.b, cols);
    second.firstChild.textContent = '×';
    second.firstChild.classList.add('mul-sign');
    box.append(second);
    return box;
  }

  // The note beside each partial product says what was multiplied, as on the 知识点 card: ……3×123, ……20×123.
  const notes = q => [`${q.b % 10}×${q.a}`, `${Math.floor(q.b / 10) * 10}×${q.a}`, ''];

  PK.modes.column = {
    init: () => ({ parts: ['', '', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-column');
      wrap.append(el('p', 'prompt', q.prompt));
      const cols = width(q, q.rows);
      const sheet = el('div', 'mul-sheet');
      sheet.append(factors(q, cols), el('div', 'mul-rule'));
      const note = notes(q);
      a.parts.forEach((typed, i) => {
        const line = el('div', 'mul-line');
        let cls = 'mul-answer' + (a.active === i && !ctx.locked ? ' active' : '');
        if (ctx.result) cls += PK.sameNumber(typed, q.rows[i]) ? ' right' : ' wrong';
        const b = button('', () => ctx.change(s => (s.active = i)), cls);
        b.append(cells(typed, cols, typed ? '' : 'empty'));
        b.setAttribute('aria-label', `${LABELS[i]}${typed ? '，已填 ' + typed : '，点一下再输入'}`);
        b.disabled = ctx.locked;
        line.append(b, el('span', 'mul-note', note[i] ? '……' + note[i] : ''));
        sheet.append(line);
        if (i === 1) sheet.append(el('div', 'mul-rule'));
      });
      wrap.append(sheet);
      if (ctx.result && !q.rows.every((r, i) => PK.sameNumber(a.parts[i], r))) {
        const fix = el('div', 'mul-sheet mul-fix');
        fix.append(el('p', 'mul-fix-title', '正确的竖式'), factors(q, cols), el('div', 'mul-rule'));
        q.rows.forEach((r, i) => {
          const line = el('div', 'mul-line');
          line.append(cells(r, cols, 'mul-static'), el('span', 'mul-note', note[i] ? '……' + note[i] : ''));
          fix.append(line);
          if (i === 1) fix.append(el('div', 'mul-rule'));
        });
        wrap.append(fix);
      }
      if (ctx.locked) return wrap;
      wrap.append(el('p', 'mul-hint', `正在填：${LABELS[a.active]}${note[a.active] ? '（' + note[a.active] + '）' : ''}`));
      const pad = el('div', 'keypad fill-pad');
      for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
        pad.append(button(key, () => ctx.change(s => {
          const now = s.parts[s.active];
          if (key === '清空') s.parts[s.active] = '';
          else if (key === '⌫') s.parts[s.active] = now.slice(0, -1);
          else if (now.length < cols) s.parts[s.active] = now + key;
        }), 'key'));
      }
      wrap.append(pad);
      return wrap;
    },
    value: (q, a) => (a.parts.some(v => !v) ? { incomplete: '三行都要填：个位乘得的积、十位乘得的积和最后的积。' } : { value: [...a.parts] }),
    check: (q, value) => value.length === 3 && value.every((v, i) => PK.sameNumber(v, q.rows[i])),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      const [r1, r2, r3] = q.rows;
      if (!PK.sameNumber(value[0], r1)) return `个位乘得的积：${q.b % 10}×${q.a}＝${r1}，你填的是 ${value[0]}。`;
      if (PK.sameNumber(value[1], Number(r2) / 10)) return `十位乘得的积是 ${Number(r2) / 10} 个十，末尾要和十位对齐，写成 ${r2}。`;
      if (!PK.sameNumber(value[1], r2)) return `十位乘得的积：${Math.floor(q.b / 10) * 10}×${q.a}＝${r2}，你填的是 ${value[1]}。`;
      if (!PK.sameNumber(value[2], r3)) return `两次乘得的积相加：${r1}＋${r2}＝${r3}，你填的是 ${value[2]}。`;
      return '';
    },
  };

  // A finished 竖式 (the 找错 questions): q.sheet = [个位乘得的积, 十位乘得的积 as written, 积], each right-aligned.
  PK.figures['multiply-sheet'] = q => {
    const cols = width(q, q.sheet);
    const sheet = el('div', 'mul-sheet mul-figure');
    sheet.append(factors(q, cols), el('div', 'mul-rule'));
    q.sheet.forEach((r, i) => {
      sheet.append(cells(r, cols, 'mul-static'));
      if (i === 1) sheet.append(el('div', 'mul-rule'));
    });
    sheet.setAttribute('role', 'img');
    sheet.setAttribute('aria-label', `${q.a}×${q.b} 的竖式：${q.sheet.join('，')}`);
    return sheet;
  };
})();
