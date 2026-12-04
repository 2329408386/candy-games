// 分类小管家 (二年级上册·分类与整理). Mode "bins": tap a thing, then tap the basket it belongs in (tap the tray to take it
// back out). q.items: [{e: emoji | shape: circle|triangle|square|star, tags, name}], q.bins: [{label, where}], q.answer: the
// basket index of each item. The value is the basket index of each item (-1 = not sorted yet).
// Figures: "sorting-pile" (q.fig.items, mixed up), "sorting-groups" (q.fig.groups: [{label, items}], names under the pictures when q.fig.named), "sorting-tree"
// (q.fig.items sorted layer by layer by the tag keys q.fig.by, the node at path q.fig.hide shown as "？").
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const FILL = { 红色: '#e2574c', 黄色: '#f2c230', 蓝色: '#4a86d6', 绿色: '#4fae5a' };

  function shapeSvg(it) {
    const c = FILL[it.tags.color] || '#999', big = it.tags.size !== '小';
    const r = big ? 17 : 10.5, cx = 20, cy = 20;
    let body;
    if (it.shape === 'circle') body = `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
    else if (it.shape === 'square') body = `<rect x="${cx - r * 0.88}" y="${cy - r * 0.88}" width="${r * 1.76}" height="${r * 1.76}" rx="1.5"/>`;
    else if (it.shape === 'triangle') body = `<path d="M${cx} ${cy - r}L${cx + r * 1.05} ${cy + r * 0.8}L${cx - r * 1.05} ${cy + r * 0.8}Z"/>`;
    else {
      let d = '';
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r * 1.08;
        d += (k ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + 1.5 + rr * Math.sin(a)).toFixed(1);
      }
      body = `<path d="${d}Z"/>`;
    }
    return `<svg viewBox="0 0 40 40" aria-hidden="true"><g fill="${c}" stroke="#4a3d2c" stroke-width="1.4" stroke-linejoin="round">${body}</g></svg>`;
  }
  function look(it) {
    const box = it.e ? el('span', 'sorting-emoji', it.e) : svg(shapeSvg(it), 'sorting-shape');
    box.setAttribute('aria-hidden', 'true');
    return box;
  }
  function chip(it, cls = 'sorting-chip') {
    const c = el('span', cls);
    c.title = it.name;
    c.append(look(it));
    return c;
  }

  PK.modes.bins = {
    init: q => ({ place: q.items.map(() => -1), sel: -1 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-sorting');
      wrap.append(el('p', 'prompt', q.prompt));
      const pick = i => ctx.change(s => (s.sel = s.sel === i ? -1 : i));
      const drop = b => ctx.change(s => {
        if (s.sel < 0) return;
        s.place[s.sel] = b;
        s.sel = -1;
      });
      const itemButton = i => {
        const it = q.items[i];
        let cls = 'sorting-item' + (a.sel === i ? ' selected' : '');
        if (ctx.result) cls += a.place[i] === q.answer[i] ? ' right' : ' wrong';
        const b = button('', e => { e.stopPropagation(); pick(i); }, cls);
        b.append(look(it));
        b.setAttribute('aria-label', it.name + (a.sel === i ? '，已选中' : ''));
        b.disabled = ctx.locked;
        return b;
      };
      const left = q.items.map((_, i) => i).filter(i => a.place[i] < 0);
      const tray = el('div', 'sorting-tray' + (a.sel >= 0 && a.place[a.sel] >= 0 ? ' target' : ''));
      tray.append(el('span', 'sorting-tray-label', left.length ? `还没分的（${left.length} 个）` : '都分完了'));
      const trayRow = el('div', 'sorting-row');
      left.forEach(i => trayRow.append(itemButton(i)));
      tray.append(trayRow);
      if (!ctx.locked) tray.onclick = () => drop(-1);
      wrap.append(tray);
      const hint = ctx.locked ? '' : a.sel >= 0 ? `选好了“${q.items[a.sel].name}”，点它该去的筐。` : '先点一样东西，再点它该去的筐。';
      wrap.append(el('p', 'sorting-hint', hint));
      const baskets = el('div', 'sorting-baskets n' + q.bins.length);
      q.bins.forEach((bin, b) => {
        const box = el('div', 'sorting-basket' + (a.sel >= 0 && a.place[a.sel] !== b ? ' target' : ''));
        box.append(el('b', 'sorting-basket-label', bin.label));
        const row = el('div', 'sorting-row');
        q.items.forEach((_, i) => a.place[i] === b && row.append(itemButton(i)));
        box.append(row);
        if (!ctx.locked) {
          box.onclick = () => drop(b);
          box.setAttribute('role', 'button');
          box.setAttribute('aria-label', '放进' + bin.label);
        }
        baskets.append(box);
      });
      wrap.append(baskets);
      return wrap;
    },
    value(q, a) {
      const n = a.place.filter(p => p < 0).length;
      return n ? { incomplete: `还有 ${n} 样没分，都放进筐里再提交。` } : { value: [...a.place] };
    },
    check: (q, v) => v.length === q.answer.length && v.every((p, i) => p === q.answer[i]),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.items.map(it => it.name).join('、')}）`,
    diagnose(q, v) {
      const bad = v.map((p, i) => i).filter(i => v[i] !== q.answer[i]);
      if (!bad.length) return '';
      const say = bad.slice(0, 2).map(i => v[i] < 0 ? `${q.items[i].name}还没分` : `${q.items[i].name}应该放进“${q.bins[q.answer[i]].label}”`);
      return say.join('；') + (bad.length > 2 ? `，还有 ${bad.length - 2} 个也放错了` : '') + '。';
    },
  };

  // ---- figures ----
  function pile(items) {
    const row = el('div', 'sorting-pile');
    items.forEach(it => row.append(chip(it)));
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', items.map(it => it.name).join('、'));
    return row;
  }
  PK.figures['sorting-pile'] = q => pile(q.fig.items);
  PK.figures['sorting-groups'] = q => {
    const row = el('div', 'sorting-groups');
    for (const g of q.fig.groups) {
      const box = el('div', 'sorting-group');
      box.append(el('b', 'sorting-basket-label', g.label));
      const inner = el('div', 'sorting-row');
      g.items.forEach(it => {
        if (!q.fig.named) return inner.append(chip(it));
        const c = el('span', 'sorting-named');
        c.append(chip(it), el('small', '', it.name));
        inner.append(c);
      });
      box.append(inner);
      row.append(box);
    }
    return row;
  };
  function tree(items, by) {
    const node = { n: items.length, kids: new Map() };
    if (by.length) {
      for (const it of items) {
        const v = it.tags[by[0]];
        if (!node.kids.has(v)) node.kids.set(v, null);
      }
      for (const v of node.kids.keys()) node.kids.set(v, tree(items.filter(it => it.tags[by[0]] === v), by.slice(1)));
    }
    return node;
  }
  PK.figures['sorting-tree'] = q => {
    const box = el('div', 'sorting-tree-fig');
    box.append(pile(q.fig.items));
    const t = tree(q.fig.items, q.fig.by);
    const hide = q.fig.hide.join('/');
    const pill = (label, n, path, cls) => {
      const p = el('span', 'sorting-pill ' + cls);
      p.append(el('span', '', label), el('b', path === hide ? 'hidden' : '', path === hide ? '？' : `${n} 个`));
      return p;
    };
    const top = el('div', 'sorting-tree');
    top.append(pill('一共', t.n, '', 'root'));
    const cols = el('div', 'sorting-cols');
    for (const [v, sub] of t.kids) {
      const col = el('div', 'sorting-col');
      col.append(pill(v, sub.n, v, 'big'));
      const smalls = el('div', 'sorting-smalls');
      for (const [w, leaf] of sub.kids) smalls.append(pill(w, leaf.n, v + '/' + w, 'small'));
      col.append(smalls);
      cols.append(col);
    }
    top.append(cols);
    box.append(top);
    return box;
  };
})();
