// 鸽巢问题 (六年级下册·数学广角). Mode "worstcase" 最不利的放法／摸法, two kinds:
//   kind "box": q.m objects (q.emoji, q.item, q.unit) go into q.n boxes (q.box). Tapping a box drops the next object
//   into it, 「拿出 1 个」 takes one back. When all are placed, the child types “总有一个 box 至少放 □ 个”.
//   Right only when the placement is the most even one (the fullest box holds ⌈m÷n⌉ — 最不利的放法) AND the typed
//   number is ⌈m÷n⌉ (q.answer). Value {counts: [..n], typed}.
//   kind "draw": q.colors / q.dots name the colours in a bag (plenty of each). Tapping a colour “摸出” one ball of it;
//   drawing stops as soon as some colour reaches q.k. The child tries to be as unlucky as possible, then types the least
//   number that guarantees q.k of one colour. Right only when the stop came at colours×(k−1)+1 (every other colour at
//   k−1) AND the typed number is that (q.answer). Value {counts: [..colours], typed}.
(() => {
  'use strict';
  const { el, button } = PK;
  const cdiv = (m, n) => Math.ceil(m / n);
  const sum = a => a.reduce((s, x) => s + x, 0);
  const need = q => (q.kind === 'draw' ? q.colors.length * (q.k - 1) + 1 : cdiv(q.m, q.n));

  function placedRight(q, counts) {
    if (!Array.isArray(counts) || !counts.every(x => Number.isInteger(x) && x >= 0)) return false;
    if (q.kind === 'draw') {
      if (counts.length !== q.colors.length) return false;
      return counts.filter(x => x === q.k).length === 1 && counts.every(x => x === q.k || x === q.k - 1);
    }
    return counts.length === q.n && sum(counts) === q.m && Math.max(...counts) === cdiv(q.m, q.n);
  }
  const check = (q, v) => !!v && placedRight(q, v.counts) && PK.sameNumber(v.typed, need(q));

  function boxBoard(q, a, ctx) {
    const box = el('div', 'pigeon-board');
    const left = q.m - sum(a.counts);
    const tray = el('div', 'pigeon-tray');
    tray.append(el('span', 'pigeon-tray-label', left ? `还要放 ${left} ${q.unit}` : `${q.m} ${q.unit}都放好了`));
    const row = el('div', 'pigeon-tray-row');
    row.textContent = left ? q.emoji.repeat(Math.min(left, 15)) : '✓';
    tray.append(row);
    box.append(tray);
    const top = Math.max(...a.counts), goal = cdiv(q.m, q.n);
    const grid = el('div', 'pigeon-boxes n' + q.n);
    a.counts.forEach((c, i) => {
      const cell = el('div', 'pigeon-cell');
      let cls = 'pigeon-box';
      if (ctx.result && c === top) cls += placedRight(q, a.counts) ? ' top-ok' : ' top-bad';
      const b = button('', () => ctx.change(s => { if (sum(s.counts) < q.m) s.counts[i] += 1; }), cls);
      b.append(el('span', 'pigeon-box-name', `${q.box} ${i + 1}`));
      const inside = el('span', 'pigeon-inside');
      inside.textContent = q.emoji.repeat(c);
      b.append(inside, el('span', 'pigeon-count', `${c} ${q.unit}`));
      b.disabled = ctx.locked || left === 0;
      b.setAttribute('aria-label', `${q.box} ${i + 1}，有 ${c} ${q.unit}${left ? '，点一下放进 1 ' + q.unit : ''}`);
      cell.append(b);
      if (!ctx.locked) {
        const out = button('拿出', () => ctx.change(s => { if (s.counts[i] > 0) s.counts[i] -= 1; }), 'pigeon-out');
        out.disabled = c === 0;
        out.setAttribute('aria-label', `从${q.box} ${i + 1}拿出 1 ${q.unit}`);
        cell.append(out);
      }
      grid.append(cell);
    });
    box.append(grid);
    let tip;
    if (ctx.result) tip = `最不利的放法：最多的${q.box}放 ${goal} ${q.unit}。`;
    else if (left) tip = `点${q.box}放进 1 ${q.unit}，想办法让放得最多的${q.box}尽量少。`;
    else tip = `现在放得最多的${q.box}有 ${top} ${q.unit}。`;
    box.append(el('p', 'pigeon-tip', tip));
    if (!ctx.locked && sum(a.counts)) box.append(button('全部重来', () => ctx.change(s => { s.counts = s.counts.map(() => 0); }), 'pigeon-reset'));
    return box;
  }

  function drawBoard(q, a, ctx) {
    const box = el('div', 'pigeon-board');
    const total = sum(a.counts), done = a.counts.some(x => x >= q.k);
    const bag = el('div', 'pigeon-bag');
    bag.append(el('span', 'pigeon-bag-label', '袋子（闭上眼睛摸）'));
    const keys = el('div', 'pigeon-keys');
    q.colors.forEach((name, i) => {
      const b = button('', () => ctx.change(s => { if (!s.counts.some(x => x >= q.k)) { s.counts[i] += 1; s.order.push(i); } }), 'pigeon-key');
      b.append(el('span', 'pigeon-dot', q.dots[i]), el('span', '', `摸出${name}球`));
      b.disabled = ctx.locked || done;
      keys.append(b);
    });
    bag.append(keys);
    box.append(bag);
    const hand = el('div', 'pigeon-hand');
    q.colors.forEach((name, i) => {
      const c = a.counts[i];
      const line = el('div', 'pigeon-line' + (c >= q.k ? ' full' : ''));
      line.append(el('span', 'pigeon-line-name', `${name}球`));
      const balls = el('span', 'pigeon-balls');
      balls.textContent = c ? q.dots[i].repeat(c) : '—';
      line.append(balls, el('span', 'pigeon-count', `${c} 个`));
      hand.append(line);
    });
    box.append(hand);
    let tip;
    if (done) tip = `摸到第 ${total} 个，有 ${q.k} 个同色的球了！`;
    else tip = `已经摸了 ${total} 个，还没有 ${q.k} 个同色。尽量晚一点摸到 ${q.k} 个同色。`;
    box.append(el('p', 'pigeon-tip' + (done ? ' done' : ''), tip));
    if (!ctx.locked && total) {
      const tools = el('div', 'pigeon-tools');
      tools.append(
        button('放回最后一个', () => ctx.change(s => { const i = s.order.pop(); if (i !== undefined) s.counts[i] -= 1; }), 'pigeon-reset'),
        button('全部重来', () => ctx.change(s => { s.counts = s.counts.map(() => 0); s.order = []; }), 'pigeon-reset'));
      box.append(tools);
    }
    return box;
  }

  PK.modes.worstcase = {
    init: q => ({ counts: Array(q.kind === 'draw' ? q.colors.length : q.n).fill(0), order: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-pigeon');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(q.kind === 'draw' ? drawBoard(q, a, ctx) : boxBoard(q, a, ctx));
      const field = q.kind === 'draw'
        ? { before: '至少摸', answer: String(need(q)), unit: '个' }
        : { before: `总有一个${q.box}至少放`, answer: String(need(q)), unit: q.unit };
      wrap.append(PK.numberFields([field], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (q.kind === 'draw') {
        if (!a.counts.some(x => x >= q.k)) return { incomplete: `继续点颜色摸球，直到有 ${q.k} 个同色的球。` };
      } else if (sum(a.counts) < q.m) return { incomplete: `还有 ${q.m - sum(a.counts)} ${q.unit}没放，先都放进${q.box}里。` };
      if (!a.parts[0]) return { incomplete: '再把下面的数填上。' };
      return { value: { counts: [...a.counts], typed: a.parts[0] } };
    },
    check,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.counts)) return '';
      const t = v.typed, want = need(q);
      if (q.kind === 'draw') {
        const c = q.colors.length, total = sum(v.counts);
        if (!placedRight(q, v.counts)) {
          return `这样摸，第 ${total} 个就有 ${q.k} 个同色了，运气太好。运气最差时，${c} 种颜色都先摸出 ${q.k - 1} 个，`
            + `一共 ${c * (q.k - 1)} 个还没有 ${q.k} 个同色。`;
        }
        if (PK.sameNumber(t, c * (q.k - 1))) return `摸 ${t} 个时，可能每种颜色正好 ${q.k - 1} 个，还没有 ${q.k} 个同色，要再摸 1 个：${c}×${q.k - 1}＋1＝${want}。`;
        if (q.k > 2 && PK.sameNumber(t, c + 1)) return `${c}＋1 只能保证 2 个同色。要 ${q.k} 个同色：每种颜色先各摸 ${q.k - 1} 个，${c}×${q.k - 1}＋1＝${want}。`;
        if (PK.sameNumber(t, q.k)) return `只摸 ${q.k} 个，可能颜色都不一样。要按运气最差来想：${c}×${q.k - 1}＋1＝${want}。`;
        return `你刚才摸的正是最不利的情况：一共摸了 ${want} 个才有 ${q.k} 个同色。至少摸 ${c}×${q.k - 1}＋1＝${want} 个。`;
      }
      const qq = Math.floor(q.m / q.n), r = q.m % q.n, top = Math.max(...v.counts);
      if (!placedRight(q, v.counts)) {
        return `这样放，最多的${q.box}放了 ${top} ${q.unit}，还不是最不利的放法。要先平均分：每个${q.box}放 ${qq} ${q.unit}`
          + (r ? `，余下的 ${r} ${q.unit}分别放进不同的${q.box}，最多的只有 ${want} ${q.unit}。` : `，正好放完。`);
      }
      if (r && PK.sameNumber(t, qq)) return `${q.m}÷${q.n}＝${qq}……${r}，余下的 ${r} ${q.unit}还要放进${q.box}里，所以至少是 ${qq}＋1＝${want}。`;
      if (r && PK.sameNumber(t, r + 1)) return `不是余数加 1，是商加 1：${q.m}÷${q.n}＝${qq}……${r}，${qq}＋1＝${want}。`;
      if (!r && PK.sameNumber(t, qq + 1)) return `${q.m}÷${q.n}＝${qq}，正好平均分完，没有余数，至少数就是商 ${qq}。`;
      if (PK.sameNumber(t, q.m)) return `不是全放进一个${q.box}。看你摆出的最不利放法：最多的${q.box}放了 ${want} ${q.unit}。`;
      return `看你摆出的放法：最多的${q.box}放了 ${want} ${q.unit}，总有一个${q.box}至少放 ${want} ${q.unit}。`;
    },
  };
  PK.pigeon = { need, placedRight };
})();
