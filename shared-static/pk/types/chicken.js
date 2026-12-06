// 鸡兔同笼 (四年级下册·数学广角). Mode "assume" 假设再调整: a cage of q.heads animals that should have q.legs legs.
// The cage starts all chickens (q.start "chicken") or all rabbits ("rabbit"); 「鸡→兔」 turns one chicken into a rabbit
// (+2 legs), 「兔→鸡」 the other way (−2). A live line shows the leg total and how far it is from q.legs (never the
// counts of each animal). Then the child types 鸡 ( ) 只、兔 ( ) 只. Right only when the cage has the right number of
// rabbits AND both typed numbers are right. Value {rabbits, typed: [鸡, 兔]}.
(() => {
  'use strict';
  const { el, button } = PK;
  const R = q => (q.legs - 2 * q.heads) / 2;  // rabbits
  const C = q => q.heads - R(q);              // chickens
  const legsOf = (q, rabbits) => 2 * q.heads + 2 * rabbits;

  function animal(kind, cls = '') {
    const a = el('span', 'chicken-animal ' + kind + cls);
    a.append(el('span', 'chicken-emoji', kind === 'rabbit' ? '🐰' : '🐔'), el('span', 'chicken-legs', kind === 'rabbit' ? '4 只脚' : '2 只脚'));
    return a;
  }

  function cage(q, a, ctx) {
    const box = el('div', 'chicken-cage');
    if (ctx.result) box.classList.add(a.rabbits === R(q) ? 'right' : 'wrong');
    const head = el('div', 'chicken-head');
    head.append(el('span', 'chicken-tag', `${q.heads} 个头`), el('span', 'chicken-tag', `要 ${q.legs} 只脚`));
    box.append(head);
    const pen = el('div', 'chicken-pen');
    for (let i = 0; i < a.rabbits; i++) pen.append(animal('rabbit'));
    for (let i = a.rabbits; i < q.heads; i++) pen.append(animal('chicken'));
    box.append(pen);
    const now = legsOf(q, a.rabbits), gap = q.legs - now;
    const line = el('p', 'chicken-now');
    line.append(`现在一共 `, el('b', '', String(now)), ' 只脚，');
    line.append(gap === 0 ? el('b', 'ok', '正好！') : el('b', gap > 0 ? 'less' : 'more', gap > 0 ? `还差 ${gap} 只` : `多了 ${-gap} 只`));
    box.append(line);
    if (!ctx.locked) {
      const tools = el('div', 'chicken-tools');
      const toR = button('换一只：🐔→🐰', () => ctx.change(s => (s.rabbits = Math.min(q.heads, s.rabbits + 1))), 'chicken-btn');
      const toC = button('换一只：🐰→🐔', () => ctx.change(s => (s.rabbits = Math.max(0, s.rabbits - 1))), 'chicken-btn');
      toR.disabled = a.rabbits >= q.heads;
      toC.disabled = a.rabbits <= 0;
      toR.setAttribute('aria-label', '把一只鸡换成兔，多 2 只脚');
      toC.setAttribute('aria-label', '把一只兔换成鸡，少 2 只脚');
      const reset = button('重新开始', () => ctx.change(s => (s.rabbits = q.start === 'rabbit' ? q.heads : 0)), 'chicken-reset');
      tools.append(q.start === 'rabbit' ? toC : toR, q.start === 'rabbit' ? toR : toC);
      box.append(tools, reset);
      box.append(el('p', 'chicken-tip', q.start === 'rabbit' ? '每把一只兔换成鸡，少 2 只脚。' : '每把一只鸡换成兔，多 2 只脚。'));
    }
    return box;
  }

  PK.modes.assume = {
    init: q => ({ rabbits: q.start === 'rabbit' ? q.heads : 0, parts: ['', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-chicken');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(cage(q, a, ctx));
      wrap.append(PK.numberFields([{ before: '鸡', answer: String(C(q)), unit: '只，' }, { before: '兔', answer: String(R(q)), unit: '只' }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (a.rabbits === (q.start === 'rabbit' ? q.heads : 0)) {
        return { incomplete: q.start === 'rabbit' ? '先点「🐰→🐔」，一只一只换成鸡，让脚数正好。' : '先点「🐔→🐰」，一只一只换成兔，让脚数正好。' };
      }
      if (!a.parts[0] || !a.parts[1]) return { incomplete: '把鸡和兔各几只都填上，再提交。' };
      return { value: { rabbits: a.rabbits, typed: [a.parts[0], a.parts[1]] } };
    },
    check: (q, v) => !!v && v.rabbits === R(q) && PK.sameNumber(v.typed[0], C(q)) && PK.sameNumber(v.typed[1], R(q)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const now = legsOf(q, v.rabbits), gap = q.legs - now;
      if (gap > 0) return `脚还不够，差 ${gap} 只。每把一只鸡换成兔多 2 只脚，再换 ${gap}÷2＝${gap / 2} 只。`;
      if (gap < 0) return `脚多了 ${-gap} 只。每把一只兔换成鸡少 2 只脚，再换 ${-gap}÷2＝${-gap / 2} 只。`;
      const [c, r] = v.typed.map(Number);
      if (c === R(q) && r === C(q) && c !== r) return `鸡和兔的只数写反了：笼子里 🐔 有 ${C(q)} 只，🐰 有 ${R(q)} 只。`;
      if (q.start === 'chicken' && r !== R(q)) return `假设全是鸡，少的 ${q.legs - 2 * q.heads} 只脚都是换成兔多出来的：兔有 ${R(q)} 只。`;
      if (q.start === 'rabbit' && c !== C(q)) return `假设全是兔，多的 ${4 * q.heads - q.legs} 只脚都是换成鸡少掉的：鸡有 ${C(q)} 只。`;
      return `笼子换对了，再数一数：🐔 ${C(q)} 只，🐰 ${R(q)} 只，一共 ${q.heads} 只。`;
    },
  };
})();
