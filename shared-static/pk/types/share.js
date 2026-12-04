// 平均分糖果 (二年级上册 第三单元 1—6 的表内除法). Mode "deal" (分一分), two kinds:
//   q.kind "plates": share q.total items equally among q.n holders. Tap a holder to give it one item from the pile,
//     "每份放 1 个" deals one to every holder (一个一个地分), "－" puts one back.
//   q.kind "bags": every q.size items make one bag. "装一袋" takes q.size items from the pile, "拿出一袋" undoes.
// Then the child types the answer (每份几个 / 分成几份). Right when the pile is empty, every holder or bag holds the
// same number (q.n holders / bags of q.size), and the typed number is q.answer.
// Figure "share-groups": q.fig.sets = [{label?, groups: [n, ...]}], drawn as rows of plates holding q.item.
(() => {
  'use strict';
  const { el, button } = PK;
  const HOLDER = { plate: { icon: '🍽️', name: '盘' }, kid: { icon: '🧒', name: '号' }, box: { icon: '📦', name: '盒' } };

  const items = (n, item, cls = 'share-item') => {
    const box = el('span', 'share-items');
    for (let i = 0; i < n; i++) box.append(el('span', cls, item));
    return box;
  };
  const sum = list => list.reduce((s, n) => s + n, 0);
  const goal = q => (q.kind === 'plates' ? q.n : q.total / q.size);

  function fair(q, held) {
    if (sum(held) !== q.total) return false;
    if (q.kind === 'plates') return held.length === q.n && held.every(n => n === held[0]);
    return held.every(n => n === q.size);
  }
  function why(q, value) {
    const left = q.total - sum(value.held);
    if (left > 0) return `还没分完：还剩 ${left} ${q.unit}${q.name}，要全部分完。`;
    if (!fair(q, value.held)) return q.kind === 'plates' ? '每份分得不一样多，不是平均分。' : `每${q.bag}要正好装 ${q.size} ${q.unit}。`;
    if (PK.sameNumber(value.typed, q.answer)) return '';
    const a = q.kind === 'plates' ? q.n : q.size;
    if (PK.sameNumber(value.typed, a)) return q.kind === 'plates' ? `分成 ${a} 份是题目给的，要填的是每份几${q.unit}。` : `每${q.bag} ${a} ${q.unit}是题目给的，要填的是能装几${q.bag}。`;
    return `分得对，得数填错了：${q.total}÷${a}＝${q.answer}。`;
  }

  PK.modes.deal = {
    init: q => ({ held: q.kind === 'plates' ? Array(q.n).fill(0) : [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-share');
      wrap.append(el('p', 'prompt', q.prompt));
      const left = q.total - sum(a.held);
      const pile = el('div', 'share-pile');
      pile.append(el('b', 'share-pile-title', left ? `还剩 ${left} ${q.unit}` : '分完了'));
      if (left) pile.append(items(left, q.item));
      wrap.append(pile);

      const tools = el('div', 'share-tools');
      if (q.kind === 'plates') {
        const round = button(`每份放 1 ${q.unit}`, () => ctx.change(s => {
          let rest = q.total - sum(s.held);
          for (let i = 0; i < s.held.length && rest > 0; i++, rest--) s.held[i] += 1;
        }), 'share-tool');
        round.disabled = ctx.locked || !left;
        tools.append(round);
      } else {
        const pack = button(`装一${q.bag}（${q.size} ${q.unit}）`, () => ctx.change(s => s.held.push(q.size)), 'share-tool');
        pack.disabled = ctx.locked || left < q.size;
        const undo = button(`拿出一${q.bag}`, () => ctx.change(s => s.held.pop()), 'share-tool');
        undo.disabled = ctx.locked || !a.held.length;
        tools.append(pack, undo);
      }
      const reset = button('重新分', () => ctx.change(s => (s.held = s.held.map(() => 0).slice(0, q.kind === 'plates' ? q.n : 0))), 'share-tool ghost');
      reset.disabled = ctx.locked || !sum(a.held);
      tools.append(reset);
      wrap.append(tools);

      const shelf = el('div', 'share-shelf' + (q.kind === 'bags' ? ' bags' : ''));
      const good = ctx.result ? fair(q, a.held) : null;
      if (q.kind === 'plates') {
        const h = HOLDER[q.holder];
        a.held.forEach((n, i) => {
          const card = el('div', 'share-holder' + (good === null ? '' : good ? ' right' : ' wrong'));
          const add = button('', () => ctx.change(s => (s.held[i] += 1)), 'share-plate');
          add.disabled = ctx.locked || !left;
          add.setAttribute('aria-label', `给第 ${i + 1} 份放 1 ${q.unit}，现在有 ${n} ${q.unit}`);
          add.append(el('span', 'share-holder-icon', h.icon), el('span', 'share-holder-name', q.holder === 'kid' ? `${i + 1}号` : `第${i + 1}${h.name}`), items(n, q.item, 'share-item small'));
          const back = button('－', () => ctx.change(s => (s.held[i] = Math.max(0, s.held[i] - 1))), 'share-back');
          back.disabled = ctx.locked || !n;
          back.setAttribute('aria-label', `从第 ${i + 1} 份拿回 1 ${q.unit}`);
          card.append(add, back);
          shelf.append(card);
        });
      } else {
        if (!a.held.length) shelf.append(el('p', 'share-empty', `还没有装${q.bag}，点“装一${q.bag}”。`));
        a.held.forEach((n, i) => {
          const card = el('div', 'share-holder bag' + (good === null ? '' : good ? ' right' : ' wrong'));
          card.append(el('span', 'share-holder-name', `第${i + 1}${q.bag}`), items(n, q.item, 'share-item small'));
          shelf.append(card);
        });
      }
      wrap.append(shelf);
      wrap.append(PK.numberFields([{ before: q.ask, answer: q.answer, unit: q.kind === 'plates' ? q.unit : q.bag }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!sum(a.held)) return { incomplete: '先动手分一分，再填得数。' };
      if (!a.parts[0]) return { incomplete: '分好了，再把得数填在下面。' };
      return { value: { held: [...a.held], typed: a.parts[0] } };
    },
    check: (q, value) => fair(q, value.held) && value.held.length === goal(q) && PK.sameNumber(value.typed, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose: why,
  };

  // ---- figure ----
  PK.figures['share-groups'] = q => {
    const box = el('div', 'share-figure' + (q.fig.sets.length > 1 ? ' many' : ''));
    for (const set of q.fig.sets) {
      const row = el('div', 'share-set');
      if (set.label) row.append(el('b', 'share-set-label', set.label));
      const plates = el('div', 'share-set-plates');
      for (const n of set.groups) {
        const p = el('span', 'share-mini');
        p.append(items(n, q.item, 'share-item small'));
        plates.append(p);
      }
      row.append(plates);
      box.append(row);
    }
    return box;
  };
})();
