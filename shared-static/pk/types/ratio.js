// 比例配对 (六年级下册·比例). Mode "propcards", two kinds:
// - kind "cards": 4–6 number cards (q.cards). The child taps cards to fill "□∶□＝□∶□" in order (a used card greys out;
//   tapping a filled box takes its card back). Right when the four boxes hold four different cards and
//   外项积 = 内项积 (any arrangement that is a proportion counts). Value {slots: [card index ×4]}.
// - kind "solve": the four terms are shown (q.terms, one is "x" at q.x); the child types x. Value {typed}.
// Figure "ratio-table": a two-row x / y table (q.table) for 判断正反比例.
(() => {
  'use strict';
  const { el, button } = PK;
  const SIGN = '∶';
  const vals = (q, slots) => slots.map(i => q.cards[i]);
  const isProp = t => t[0] * t[3] === t[1] * t[2];
  const canForm = t => t[0] * t[1] === t[2] * t[3] || t[0] * t[2] === t[1] * t[3] || t[0] * t[3] === t[1] * t[2];
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const ratioVal = (a, b) => { const g = gcd(a, b); return b / g === 1 ? String(a / g) : `${a / g}/${b / g}`; };

  function equation(q, a, ctx) {
    const row = el('div', 'ratio-eq nofrac');
    const seps = [SIGN, '＝', SIGN];
    for (let i = 0; i < 4; i++) {
      if (q.kind === 'solve') {
        const t = q.terms[i];
        row.append(el('span', 'ratio-slot fixed' + (t === 'x' ? ' x' : ''), t));
      } else {
        const k = a.slots[i];
        const b = button(k === null ? '□' : String(q.cards[k]), () => ctx.change(s => { s.slots[i] = null; }),
          'ratio-slot' + (k === null ? ' empty' : ''));
        b.disabled = ctx.locked || k === null;
        b.setAttribute('aria-label', `第${i + 1}个方框${k === null ? '，空' : '，' + q.cards[k] + '，点一下拿回'}`);
        row.append(b);
      }
      if (i < 3) row.append(el('span', 'ratio-sep', seps[i]));
    }
    return row;
  }

  function cards(q, a, ctx) {
    const row = el('div', 'ratio-cards');
    q.cards.forEach((n, k) => {
      const used = a.slots.includes(k);
      const b = button(String(n), () => ctx.change(s => {
        const i = s.slots.indexOf(null);
        if (i >= 0 && !s.slots.includes(k)) s.slots[i] = k;
      }), 'ratio-card' + (used ? ' used' : ''));
      b.disabled = ctx.locked || used;
      row.append(b);
    });
    return row;
  }

  PK.modes.propcards = {
    init: () => ({ slots: [null, null, null, null], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-ratio');
      wrap.append(el('p', 'prompt', q.prompt));
      const board = el('div', 'ratio-board');
      board.append(equation(q, a, ctx));
      if (q.kind === 'solve') {
        const xi = q.x;
        board.append(el('p', 'ratio-note', `x 在${xi === 0 || xi === 3 ? '两端，是外项' : '中间，是内项'}`));
      } else {
        const outer = el('div', 'ratio-labels nofrac');
        ['外项', '', '内项', '', '内项', '', '外项'].forEach((w, i) => outer.append(el('span', i % 2 ? '' : (w === '外项' ? 'out' : 'in'), w)));
        board.append(outer);
        board.append(cards(q, a, ctx));
        if (ctx.result && !a.slots.includes(null)) {
          const t = vals(q, a.slots);
          const ok = isProp(t);
          board.append(el('p', 'ratio-prod nofrac' + (ok ? ' good' : ' bad'),
            `外项积 ${t[0]}×${t[3]}＝${t[0] * t[3]}，内项积 ${t[1]}×${t[2]}＝${t[1] * t[2]}${ok ? '，相等' : '，不相等'}`));
        }
      }
      wrap.append(board);
      if (q.kind === 'solve') {
        wrap.append(PK.numberFields([{ before: 'x＝', answer: q.answer }], a, ctx));
      } else if (!ctx.locked) {
        wrap.append(el('p', 'ratio-tip', '点卡片，按顺序放进方框；点方框可以把卡片拿回来。'));
      }
      return wrap;
    },
    value(q, a) {
      if (q.kind === 'solve') {
        if (!a.parts[0]) return { incomplete: '先把 x 填上。' };
        return { value: { typed: a.parts[0] } };
      }
      if (a.slots.includes(null)) return { incomplete: '4 个方框都放上卡片，再提交。' };
      return { value: { slots: [...a.slots] } };
    },
    check(q, v) {
      if (!v) return false;
      if (q.kind === 'solve') return PK.sameNumber(v.typed, q.answer);
      const s = v.slots;
      if (!Array.isArray(s) || s.length !== 4 || new Set(s).size !== 4) return false;
      if (!s.every(i => Number.isInteger(i) && i >= 0 && i < q.cards.length)) return false;
      return isProp(vals(q, s));
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      if (q.kind === 'solve') {
        const xi = q.x, pair = Number(q.terms[3 - xi]);
        const others = (xi === 0 || xi === 3 ? [1, 2] : [0, 3]).map(j => Number(q.terms[j]));
        const where = xi === 0 || xi === 3 ? '外项' : '内项';
        const other = xi === 0 || xi === 3 ? '内项' : '外项';
        return `x 是${where}，和它相乘的是另一个${where} ${pair}：${pair}x 要等于两个${other}的积 ${others[0]}×${others[1]}。`;
      }
      const s = v.slots;
      if (!Array.isArray(s) || s.length !== 4) return '';
      if (new Set(s).size !== 4) return '每张卡片只能用一次。';
      const t = vals(q, s);
      if (isProp(t)) return '';
      const prods = `外项积 ${t[0]}×${t[3]}＝${t[0] * t[3]}，内项积 ${t[1]}×${t[2]}＝${t[1] * t[2]}，不相等。`;
      if (!canForm(t)) return `${prods}这 4 个数怎么排都组不成比例，换一张卡片试试。`;
      if (t[0] * t[2] === t[1] * t[3]) {
        return `${prods}${t[0]}${SIGN}${t[1]} 的比值是 ${ratioVal(t[0], t[1])}，${t[2]}${SIGN}${t[3]} 的比值是 ${ratioVal(t[2], t[3])}，第二个比的前后项放反了。`;
      }
      return `${prods}换一换位置，让两个外项的积等于两个内项的积。`;
    },
  };

  PK.figures['ratio-table'] = q => {
    const tb = q.table;
    const table = el('table', 'ratio-table');
    for (const [label, nums] of [[tb.x, tb.xs], [tb.y, tb.ys]]) {
      const tr = el('tr');
      tr.append(el('th', '', label));
      for (const n of nums) tr.append(el('td', '', String(n)));
      tr.append(el('td', 'ratio-more', '…'));
      table.append(tr);
    }
    const box = el('div', 'ratio-table-wrap');
    box.append(table);
    return box;
  };
})();
