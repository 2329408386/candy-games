// 摸球可能性 (五年级上册·可能性). Mode "bag": put balls of each colour into the bag with ＋/－ until it meets q.rules
// (optional q.total). Many fillings are right; the rules decide. Rules: {color, is: "all" | "none" | "some"} and
// {cmp: "gt" | "eq", a, b} (a 比 b 多 / 一样多), {cmp: "most", a} (a 比其他每种都多) or {cmp: "least", a} (a 比其他每种都少).
// Figures: "chance-bag" (q.fig.counts), "chance-bags" (q.fig.bags: several labelled bags), "chance-spinner" (q.fig.sectors).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const COLORS = {
    red: { name: '红', fill: '#e2574c' },
    yellow: { name: '黄', fill: '#f2c230' },
    blue: { name: '蓝', fill: '#4a86d6' },
    green: { name: '绿', fill: '#4fae5a' },
    white: { name: '白', fill: '#ffffff' },
  };
  const MAX = 12;

  // Balls laid out in rows inside a drawn bag; the order is fixed by colour so the picture never hints at chance.
  function bagSvg(counts, label, w = 220) {
    const balls = [];
    for (const [c, n] of Object.entries(counts)) for (let i = 0; i < n; i++) balls.push(c);
    const perRow = 6, r = 11, gap = 26;
    const rows = Math.max(1, Math.ceil(balls.length / perRow));
    const h = 92 + rows * gap;
    let dots = '';
    balls.forEach((c, i) => {
      const row = Math.floor(i / perRow), col = i % perRow, inRow = Math.min(perRow, balls.length - row * perRow);
      const x = w / 2 + (col - (inRow - 1) / 2) * gap, y = 76 + row * gap;
      dots += `<circle cx="${x}" cy="${y}" r="${r}" fill="${COLORS[c].fill}" stroke="#5b4a35" stroke-width="1.2"/>`;
    });
    const body = `<path d="M${w / 2 - 62} 44 Q${w / 2 - 98} ${h - 10} ${w / 2 - 70} ${h - 6} L${w / 2 + 70} ${h - 6} Q${w / 2 + 98} ${h - 10} ${w / 2 + 62} 44 Z" fill="#f1e2c4" stroke="#8a6d45" stroke-width="2.5"/>`;
    const neck = `<path d="M${w / 2 - 62} 44 Q${w / 2} 30 ${w / 2 + 62} 44" fill="none" stroke="#8a6d45" stroke-width="5" stroke-linecap="round"/>`;
    const text = balls.length ? '' : `<text x="${w / 2}" y="${h / 2 + 18}" text-anchor="middle" font-size="15" fill="#8a6d45">袋子还是空的</text>`;
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}${neck}${dots}${text}</svg>`;
  }
  const countText = counts => Object.entries(counts).filter(([, n]) => n).map(([c, n]) => `${COLORS[c].name}球${n}个`).join('、') || '没有球';

  function satisfies(q, counts) {
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    if (!total || (q.total && total !== q.total)) return false;
    return q.rules.every(r => {
      if (r.is === 'all') return counts[r.color] === total;
      if (r.is === 'none') return !counts[r.color];
      if (r.is === 'some') return counts[r.color] > 0 && counts[r.color] < total;
      if (r.cmp === 'gt') return counts[r.a] > counts[r.b];
      if (r.cmp === 'eq') return counts[r.a] === counts[r.b] && counts[r.a] > 0;
      if (r.cmp === 'most') return q.colors.every(c => c === r.a || counts[r.a] > counts[c]);
      if (r.cmp === 'least') return q.colors.every(c => c === r.a || counts[r.a] < counts[c]);
      return false;
    });
  }
  const toCounts = (q, value) => Object.fromEntries(q.colors.map((c, i) => [c, value[i]]));
  function why(q, counts) {
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    if (q.total && total !== q.total) return `一共要放 ${q.total} 个球，你放了 ${total} 个。`;
    const n = c => `${COLORS[c].name}球`;
    for (const r of q.rules) {
      if (r.is === 'all' && counts[r.color] !== total) return `要“一定”摸到${n(r.color)}，袋子里就只能有${n(r.color)}。`;
      if (r.is === 'none' && counts[r.color]) return `要“不可能”摸到${n(r.color)}，袋子里就一个${n(r.color)}也不能有。`;
      if (r.is === 'some' && !(counts[r.color] > 0 && counts[r.color] < total))
        return counts[r.color] ? `全是${n(r.color)}就“一定”摸到了，不是“可能”。` : `一个${n(r.color)}也没有，就“不可能”摸到了。`;
      if (r.cmp === 'gt' && !(counts[r.a] > counts[r.b])) return `${n(r.a)}要比${n(r.b)}多，摸到${n(r.a)}的可能性才大。`;
      if (r.cmp === 'eq' && !(counts[r.a] === counts[r.b] && counts[r.a] > 0)) return `${n(r.a)}和${n(r.b)}要一样多（都不能是 0），可能性才相等。`;
      if (r.cmp === 'most' && !q.colors.every(c => c === r.a || counts[r.a] > counts[c])) return `${n(r.a)}要比其他每种颜色的球都多，摸到它的可能性才最大。`;
      if (r.cmp === 'least' && !q.colors.every(c => c === r.a || counts[r.a] < counts[c])) return `${n(r.a)}要比其他每种颜色的球都少，摸到它的可能性才最小。`;
    }
    return '';
  }

  PK.modes.bag = {
    init: q => ({ counts: q.colors.map(() => 0) }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-chance-bag');
      wrap.append(el('p', 'prompt', q.prompt));
      const counts = toCounts(q, a.counts);
      const total = a.counts.reduce((s, n) => s + n, 0);
      wrap.append(svg(bagSvg(counts, '袋子里：' + countText(counts)), 'chance-pic'));
      const row = el('div', 'chance-keys');
      q.colors.forEach((c, i) => {
        const box = el('div', 'chance-key-box');
        const minus = button('－', () => ctx.change(s => (s.counts[i] = Math.max(0, s.counts[i] - 1))), 'chance-key');
        const plus = button('＋', () => ctx.change(s => (s.counts[i] += 1)), 'chance-key');
        minus.disabled = ctx.locked || !a.counts[i];
        plus.disabled = ctx.locked || total >= MAX;
        minus.setAttribute('aria-label', `拿出一个${COLORS[c].name}球`);
        plus.setAttribute('aria-label', `放进一个${COLORS[c].name}球`);
        const dot = el('span', 'chance-dot');
        dot.style.background = COLORS[c].fill;
        const name = el('span', 'chance-name');
        name.append(dot, document.createTextNode(`${COLORS[c].name}球`));
        box.append(name, el('div', 'chance-row'));
        box.lastChild.append(minus, el('b', 'chance-count', String(a.counts[i])), plus);
        row.append(box);
      });
      wrap.append(row);
      wrap.append(el('p', 'chance-total', q.total ? `已放 ${total} 个 / 要放 ${q.total} 个` : `已放 ${total} 个（最多 ${MAX} 个）`));
      return wrap;
    },
    value: (q, a) => (a.counts.some(Boolean) ? { value: [...a.counts] } : { incomplete: '先按要求往袋子里放球，再提交。' }),
    check: (q, value) => satisfies(q, toCounts(q, value)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose: (q, value) => why(q, toCounts(q, value)),
  };

  // ---- figures ----
  function spinnerSvg(sectors) {
    const cx = 110, cy = 110, r = 92, n = sectors.length;
    let out = '';
    sectors.forEach((c, i) => {
      const a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
      const p = a => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
      out += `<path d="M${cx} ${cy}L${p(a0)}A${r} ${r} 0 0 1 ${p(a1)}Z" fill="${COLORS[c].fill}" stroke="#5b4a35" stroke-width="1.5"/>`;
    });
    const arrow = `<path d="M${cx} ${cy}L${cx + 18} ${cy - 54}" stroke="#2f3a35" stroke-width="5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="8" fill="#2f3a35"/>`;
    return `<svg viewBox="0 0 220 220" role="img" aria-label="转盘，平均分成 ${n} 份">${out}<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#5b4a35" stroke-width="3"/>${arrow}</svg>`;
  }
  PK.figures['chance-bag'] = q => {
    const box = el('div', 'chance-figure');
    box.append(svg(bagSvg(q.fig.counts, '袋子里：' + countText(q.fig.counts)), 'chance-pic'), el('p', 'chance-caption', countText(q.fig.counts)));
    return box;
  };
  PK.figures['chance-bags'] = q => {
    const row = el('div', 'chance-bags');
    for (const b of q.fig.bags) {
      const card = el('div', 'chance-bag-card');
      card.append(svg(bagSvg(b.counts, `${b.name}号袋：${countText(b.counts)}`, 200), 'chance-pic small'), el('b', 'chance-bag-name', b.name + ' 号袋'), el('span', 'chance-caption', countText(b.counts)));
      row.append(card);
    }
    return row;
  };
  PK.figures['chance-spinner'] = q => {
    const box = el('div', 'chance-figure');
    const tally = {};
    q.fig.sectors.forEach(c => (tally[c] = (tally[c] || 0) + 1));
    box.append(svg(spinnerSvg(q.fig.sectors), 'chance-pic spinner'),
      el('p', 'chance-caption', `平均分成 ${q.fig.sectors.length} 份：` + Object.entries(tally).map(([c, n]) => `${COLORS[c].name}色 ${n} 份`).join('、')));
    return box;
  };
})();
