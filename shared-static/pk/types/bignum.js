// 大数小管家 (四年级上册·万以上数的认识). Mode "beads": a counter with nine rods, 亿位 down to 个位, coloured by level
// like the 数位顺序表; ＋/－ under each rod moves one bead. The number made so far is not shown while playing: turning
// the words into places is the exercise. The other questions are choice and "fill" (q.digits allows long numbers).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const RODS = ['亿', '千万', '百万', '十万', '万', '千', '百', '十', '个'];
  const LEVEL = i => (i === 0 ? 'yi' : i < 5 ? 'wan' : 'ge');
  const COLOR = { yi: '#e48a8a', wan: '#7cbf7c', ge: '#79a7d8' };
  const MAX = 9;

  const digitsOf = n => String(n).padStart(RODS.length, '0').split('').map(Number);
  const numberOf = beads => Number(beads.join(''));

  function rod(count, level) {
    let beads = '';
    for (let k = 0; k < count; k++) beads += `<circle cx="20" cy="${146 - k * 15}" r="8.5" fill="${COLOR[level]}" stroke="#4d5a52" stroke-width="1.2"/>`;
    return `<svg viewBox="0 0 40 160" role="img" aria-label="${count} 颗珠子"><rect x="18" y="6" width="4" height="150" rx="2" fill="#a58b62"/>${beads}<rect x="2" y="154" width="36" height="6" rx="2" fill="#7b6545"/></svg>`;
  }

  PK.modes.beads = {
    init: () => ({ beads: RODS.map(() => 0) }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-beads');
      wrap.append(el('p', 'prompt', q.prompt));
      const board = el('div', 'bead-board');
      const want = digitsOf(q.number);
      RODS.forEach((name, i) => {
        const col = el('div', 'bead-col ' + LEVEL(i));
        if (ctx.result) col.classList.add(a.beads[i] === want[i] ? 'right' : 'wrong');
        const plus = button('＋', () => ctx.change(s => (s.beads[i] = Math.min(MAX, s.beads[i] + 1))), 'bead-key');
        const minus = button('－', () => ctx.change(s => (s.beads[i] = Math.max(0, s.beads[i] - 1))), 'bead-key');
        plus.disabled = ctx.locked || a.beads[i] >= MAX;
        minus.disabled = ctx.locked || !a.beads[i];
        plus.setAttribute('aria-label', `${name}位加一颗`);
        minus.setAttribute('aria-label', `${name}位减一颗`);
        col.append(plus, svg(rod(a.beads[i], LEVEL(i)), 'bead-rod'), minus, el('span', 'bead-name', name));
        if (ctx.result) col.append(el('span', 'bead-digit', String(want[i])));
        board.append(col);
      });
      wrap.append(board);
      const levels = el('div', 'bead-levels');
      levels.append(el('span', 'yi', '亿级'), el('span', 'wan', '万级'), el('span', 'ge', '个级'));
      wrap.append(levels);
      return wrap;
    },
    value: (q, a) => (a.beads.some(Boolean) ? { value: [...a.beads] } : { incomplete: '先在计数器上拨珠子，再提交。' }),
    check: (q, value) => numberOf(value) === q.number,
    solution: q => `${q.number}`,
    describe: q => q.prompt,
    diagnose: (q, value) => (numberOf(value) === q.number ? '' : `你拨出的数是 ${numberOf(value)}。`),
  };
})();
