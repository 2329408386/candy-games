// 七八九口诀 (二年级上册·7—9 的表内乘、除法). Mode "chant": the child builds the 乘法口诀 for q.a × q.b by tapping
// chips 一…十 and 得 (退一格/清空). Right only when the built text is exactly q.answer: the smaller number first,
// 得 when the product is under 10 (一七得七), 十八 not 一十八, 四十 not 四十零.
(() => {
  'use strict';
  const { el, button } = PK;
  const CHIPS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '得'];
  const MAX = 6;
  const D = '零一二三四五六七八九';

  // The 口诀 for a × b, computed the same way as the bank generator (tools/banks.py check_nines).
  function chant(a, b) {
    const s = Math.min(a, b), l = Math.max(a, b), p = s * l;
    let tail;
    if (p < 10) tail = '得' + D[p];
    else if (p < 20) tail = '十' + (p % 10 ? D[p % 10] : '');
    else tail = D[Math.floor(p / 10)] + '十' + (p % 10 ? D[p % 10] : '');
    return D[s] + D[l] + tail;
  }
  PK.ninesChant = chant;

  function slots(text, result) {
    const row = el('div', 'nines-slots' + (result ? (result.correct ? ' right' : ' wrong') : ''));
    const chars = [...text];
    if (!chars.length) row.append(el('span', 'nines-empty', '点下面的字拼口诀'));
    for (const c of chars) row.append(el('span', 'nines-slot' + (c === '得' ? ' de' : ''), c));
    if (!result && chars.length < MAX && chars.length) row.append(el('span', 'nines-slot next', ''));
    return row;
  }

  PK.modes.chant = {
    init: () => ({ built: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-nines');
      wrap.append(el('p', 'prompt', q.prompt));
      if (q.show) wrap.append(el('div', 'nines-show', q.show));
      wrap.append(slots(a.built.join(''), ctx.result));
      if (ctx.locked) return wrap;
      const chips = el('div', 'nines-chips');
      for (const c of CHIPS) {
        const b = button(c, () => ctx.change(s => { if (s.built.length < MAX) s.built.push(c); }), 'nines-chip' + (c === '得' ? ' de' : c === '十' ? ' ten' : ''));
        b.setAttribute('aria-label', '加上“' + c + '”');
        b.disabled = a.built.length >= MAX;
        chips.append(b);
      }
      wrap.append(chips);
      const tools = el('div', 'nines-tools');
      const back = button('⌫ 退一格', () => ctx.change(s => s.built.pop()), 'nines-tool');
      const clear = button('清空', () => ctx.change(s => (s.built = [])), 'nines-tool');
      back.disabled = clear.disabled = !a.built.length;
      tools.append(back, clear);
      wrap.append(tools);
      return wrap;
    },
    value(q, a) {
      if (!a.built.length) return { incomplete: '先点下面的字拼出口诀，再提交。' };
      if (a.built.length < 4) return { incomplete: '口诀至少有四个字，接着拼。' };
      return { value: a.built.join('') };
    },
    check: (q, v) => v === q.answer,
    solution: q => q.answerText,
    describe: q => q.prompt + (q.show ? `（${q.show}）` : ''),
    diagnose(q, v) {
      if (typeof v !== 'string' || v === q.answer) return '';
      const s = Math.min(q.a, q.b), l = Math.max(q.a, q.b), p = s * l, tail = q.answer.slice(2);
      if (s !== l && v === D[l] + D[s] + tail) return `口诀里小的数在前：先说“${D[s]}”，再说“${D[l]}”。`;
      if (p < 10 && !v.includes('得')) return `${s}×${l}＝${p}，积小于 10，要说“得”：${q.answer}。`;
      if (v.slice(0, 2) === q.answer.slice(0, 2)) return `前两个字对了，积说错了：${s}×${l}＝${p}，读作“${tail.replace('得', '')}”。`;
      return `这道题是 ${s}×${l}，口诀是“${q.answer}”。`;
    },
  };
})();
