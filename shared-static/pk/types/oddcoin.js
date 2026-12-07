// 找次品 (五年级下册·数学广角). Mode "balance" 天平称一称: q.n look-alike items (q.emoji, q.item), one of them (q.bad,
// 0-based) is the 次品 — lighter, or heavier when q.heavy. The child taps items to select them, puts them on the 左盘 /
// 右盘, presses 「称一称」 (both pans must hold the same number) and the balance tips; after each weighing the pans empty
// and every item that can no longer be the 次品 turns grey (正品). When one item is left, the child selects it and taps
// 「就是它！」. Right only when (1) the pick is the 次品, (2) at most q.k weighings were used (q.k = least number that always
// works: 3 个以内 1 次，4—9 个 2 次，10—27 个 3 次), (3) every weighing was safe — even in its worst outcome the items still
// in doubt fit in the weighings left (≤ 3^(left−1)), so a lucky 1 对 1 that happens to hit the 次品 does not count — and
// (4) the weighings really narrowed it to one item (no guessing). Value {weighs: [{L: [i…], R: [i…]}], pick}.
// Figure "oddcoin-scene": a drawn balance for choice questions, from q.scene {left, right, rest, out: "L"|"R"|"="}.
(() => {
  'use strict';
  const { el, button } = PK;
  const MARK = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫';
  const name = i => MARK[i] || String(i + 1);
  const names = list => list.map(name).join('');
  // least number of weighings that always finds one odd item among n
  const need = n => { let k = 0, c = 1; while (c < n) { c *= 3; k++; } return k; };

  // "L": left pan goes down (heavier), "R": right pan down, "=": level
  function outcome(q, L, R) {
    const inL = L.includes(q.bad), inR = R.includes(q.bad);
    if (!inL && !inR) return '=';
    return (inL === !!q.heavy) ? 'L' : 'R';
  }
  // the pan the 次品 must be on, given a tipped balance
  const oddPan = (q, out, L, R) => ((out === 'L') === !!q.heavy ? L : R);
  const sayOut = (q, out) => (out === '=' ? '天平平衡' : q.heavy ? (out === 'L' ? '左边下沉' : '右边下沉') : (out === 'L' ? '右边上翘' : '左边上翘'));

  // replay the weighings: candidates after each, and whether each weighing was safe
  function replay(q, weighs) {
    let cand = [...Array(q.n).keys()];
    const steps = [];
    weighs.forEach((w, i) => {
      const left = q.k - i;
      const inL = cand.filter(c => w.L.includes(c)), inR = cand.filter(c => w.R.includes(c));
      const rest = cand.filter(c => !w.L.includes(c) && !w.R.includes(c));
      const worst = Math.max(inL.length, inR.length, rest.length);
      const out = outcome(q, w.L, w.R);
      const before = cand.length;
      cand = out === '=' ? rest : oddPan(q, out, inL, inR);
      steps.push({ out, worst, before, safe: left >= 1 && worst <= 3 ** (left - 1), cand: [...cand] });
    });
    return { cand, steps };
  }
  const validWeigh = (q, w) => w && Array.isArray(w.L) && Array.isArray(w.R) && w.L.length > 0 && w.L.length === w.R.length
    && [...w.L, ...w.R].every(i => Number.isInteger(i) && i >= 0 && i < q.n) && new Set([...w.L, ...w.R]).size === w.L.length * 2;

  function check(q, v) {
    if (!v || !Array.isArray(v.weighs) || !v.weighs.every(w => validWeigh(q, w))) return false;
    if (v.weighs.length > q.k) return false;
    const r = replay(q, v.weighs);
    return r.steps.every(s => s.safe) && r.cand.length === 1 && v.pick === q.bad && r.cand[0] === q.bad;
  }

  function scale(tilt) {
    const box = el('div', 'oddcoin-scale' + (tilt === 'L' ? ' down-l' : tilt === 'R' ? ' down-r' : ''));
    const beam = el('div', 'oddcoin-beam');
    beam.append(el('span', 'oddcoin-hook l'), el('span', 'oddcoin-hook r'));
    box.append(beam, el('div', 'oddcoin-post'), el('div', 'oddcoin-base'));
    return box;
  }

  function board(q, a, ctx) {
    const box = el('div', 'oddcoin-board');
    const { cand, steps } = replay(q, a.weighs);
    const goal = el('div', 'oddcoin-goal');
    goal.append(el('span', 'oddcoin-tag', `最多称 ${q.k} 次`), el('span', 'oddcoin-tag used' + (a.weighs.length > q.k ? ' over' : ''), `已称 ${a.weighs.length} 次`));
    box.append(goal);
    const last = steps.length ? steps[steps.length - 1].out : '';
    const showTilt = a.loaded ? '' : last;  // the balance shows the last result until new items go on
    box.append(scale(showTilt === '=' ? '' : showTilt));
    const pans = el('div', 'oddcoin-pans' + (showTilt === 'L' ? ' down-l' : showTilt === 'R' ? ' down-r' : ''));
    for (const side of ['L', 'R']) {
      const pan = el('div', 'oddcoin-pan');
      pan.append(el('span', 'oddcoin-pan-title', side === 'L' ? '左盘' : '右盘'));
      const row = el('div', 'oddcoin-pan-row');
      a.pos.forEach((p, i) => {
        if (p !== side) return;
        const b = button(`${q.emoji}${name(i)}`, () => ctx.change(s => { s.pos[i] = ''; s.loaded = s.pos.some(x => x); }), 'oddcoin-chip');
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `${name(i)}号，在${side === 'L' ? '左' : '右'}盘，点一下拿回来`);
        row.append(b);
      });
      if (!row.childNodes.length) row.append(el('span', 'oddcoin-empty', '空'));
      pan.append(row);
      pans.append(pan);
    }
    box.append(pans);
    if (last && !a.loaded) box.append(el('p', 'oddcoin-result', `第 ${steps.length} 次：${sayOut(q, last)}`));

    const shelf = el('div', 'oddcoin-shelf');
    for (let i = 0; i < q.n; i++) {
      if (a.pos[i]) continue;
      const good = !cand.includes(i);
      let cls = 'oddcoin-item' + (good ? ' good' : '') + (a.sel.includes(i) ? ' sel' : '') + (a.pick === i ? ' pick' : '');
      if (ctx.result && i === q.bad) cls += ' bad';
      const b = button('', () => ctx.change(s => {
        s.sel = s.sel.includes(i) ? s.sel.filter(x => x !== i) : [...s.sel, i];
      }), cls);
      b.append(el('span', 'oddcoin-emoji', q.emoji), el('span', 'oddcoin-num', name(i)));
      if (good) b.append(el('span', 'oddcoin-ok', '正品'));
      if (ctx.result && i === q.bad) b.append(el('span', 'oddcoin-badtag', '次品'));
      b.disabled = ctx.locked;
      b.setAttribute('aria-label', `${name(i)}号${good ? '，已经知道是正品' : ''}${a.sel.includes(i) ? '，已选中' : ''}`);
      shelf.append(b);
    }
    box.append(shelf);

    if (!ctx.locked) {
      const nL = a.pos.filter(p => p === 'L').length, nR = a.pos.filter(p => p === 'R').length;
      const tools = el('div', 'oddcoin-tools');
      const toL = button('放左盘', () => ctx.change(s => { s.sel.forEach(i => (s.pos[i] = 'L')); s.sel = []; s.loaded = true; s.pick = null; }), 'oddcoin-btn');
      const toR = button('放右盘', () => ctx.change(s => { s.sel.forEach(i => (s.pos[i] = 'R')); s.sel = []; s.loaded = true; s.pick = null; }), 'oddcoin-btn');
      toL.disabled = toR.disabled = !a.sel.length;
      const weigh = button('⚖ 称一称', () => ctx.change(s => {
        const L = [], R = [];
        s.pos.forEach((p, i) => (p === 'L' ? L : p === 'R' ? R : null)?.push(i));
        s.weighs = [...s.weighs, { L, R }];
        s.pos = s.pos.map(() => '');
        s.loaded = false;
        s.sel = [];
      }), 'oddcoin-btn weigh');
      weigh.disabled = !(nL > 0 && nL === nR);
      const pick = button('就是它！', () => ctx.change(s => { s.pick = s.sel[0]; s.sel = []; }), 'oddcoin-btn pickbtn');
      pick.disabled = a.sel.length !== 1;
      tools.append(toL, toR, weigh, pick);
      box.append(tools);
      const tip = el('p', 'oddcoin-tip');
      if (nL !== nR) tip.textContent = `两边个数要一样多（现在左 ${nL} 个、右 ${nR} 个）。`;
      else if (a.pick !== null && a.pick !== undefined) tip.textContent = `你选了 ${name(a.pick)} 当次品，可以提交了。`;
      else tip.textContent = '点物品选中，再放到天平上；点盘里的物品拿回来。找到次品后，只选中它，点「就是它！」。';
      box.append(tip);
      const reset = button('全部重来', () => ctx.change(s => Object.assign(s, PK.modes.balance.init(q))), 'oddcoin-reset');
      box.append(reset);
    }
    if (a.weighs.length) {
      const log = el('ol', 'oddcoin-log');
      a.weighs.forEach((w, i) => log.append(el('li', '', `${names(w.L)} 对 ${names(w.R)}：${sayOut(q, steps[i].out)}`)));
      box.append(log);
    }
    return box;
  }

  PK.modes.balance = {
    init: q => ({ pos: Array(q.n).fill(''), sel: [], weighs: [], pick: null, loaded: false }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-oddcoin');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(board(q, a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.weighs.length) return { incomplete: '先选几个物品放到天平两边，点「⚖ 称一称」。' };
      if (a.pick === null || a.pick === undefined) return { incomplete: '找出次品后，只选中它，再点「就是它！」。' };
      return { value: { weighs: a.weighs.map(w => ({ L: [...w.L], R: [...w.R] })), pick: a.pick } };
    },
    check,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.weighs)) return '';
      if (!v.weighs.every(w => validWeigh(q, w))) return '天平两边放的个数要一样多，才能比出轻重。';
      const { cand, steps } = replay(q, v.weighs);
      if (v.pick !== q.bad) {
        if (cand.length > 1) return `还没找出来就选了：称完以后还有 ${names(cand)} 都可能是次品。要继续称，直到只剩 1 个。`;
        return `选错了。根据称的结果，次品是 ${name(cand[0])}。`;
      }
      if (v.weighs.length > q.k) return `称了 ${v.weighs.length} 次，多了。把物品分成 3 份、尽量平均，${q.n} 个最多称 ${q.k} 次就能保证找出次品。`;
      const bad = steps.findIndex(s => !s.safe);
      if (bad >= 0) {
        const s = steps[bad], left = q.k - bad;
        return `这次是运气好。第 ${bad + 1} 次称的时候还有 ${s.before} 个可能是次品，这样放最坏还剩 ${s.worst} 个，剩下的 ${left - 1} 次不能保证找出。要分成 3 份、尽量平均。`;
      }
      if (cand.length > 1) return `猜对了，但称完还有 ${cand.length} 个都可能是次品，不能保证找出。要称到只剩 1 个。`;
      return '';
    },
  };

  // a drawn balance with groups on it, for choice questions
  PK.figures['oddcoin-scene'] = q => {
    const s = q.scene, box = el('div', 'oddcoin-board oddcoin-fig');
    box.append(scale(s.out === '=' ? '' : s.out));
    const pans = el('div', 'oddcoin-pans' + (s.out === 'L' ? ' down-l' : s.out === 'R' ? ' down-r' : ''));
    for (const [title, n] of [['左盘', s.left], ['右盘', s.right]]) {
      const pan = el('div', 'oddcoin-pan');
      pan.append(el('span', 'oddcoin-pan-title', `${title} ${n} 个`), el('div', 'oddcoin-pan-row', (q.emoji || '🍬').repeat(Math.min(n, 9)) + (n > 9 ? '…' : '')));
      pans.append(pan);
    }
    box.append(pans);
    if (s.rest) box.append(el('p', 'oddcoin-rest', `没上天平的：${s.rest} 个`));
    return box;
  };
  PK.oddcoin = { need, replay, outcome };
})();
