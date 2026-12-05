// 算盘数万千 (二年级下册·万以内数的认识). Mode "abacus": a 4-档 算盘 (千位 百位 十位 个位). Each 档 has one 上珠 (5)
// above the 梁 and four 下珠 (1 each) below it. Tapping the 上珠 moves it to / away from the 梁; tapping a 下珠 moves it
// together with every bead between it and the 梁 (like real beads). The child sets q.target (0–9999); the value is
// {up: [0|1 ×4], down: [0–4 ×4]}, index 0 = 千位. Right only when the beads show exactly q.target.
// Figure "abacus-frame": the same 算盘, read-only, set to q.abacus = [千, 百, 十, 个] (for "算盘上表示的数是几" fills).
(() => {
  'use strict';
  const { el, button } = PK;
  const PLACES = ['千位', '百位', '十位', '个位'];

  const digitsOf = n => [Math.floor(n / 1000) % 10, Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10];
  const rodDigits = v => v.up.map((u, i) => u * 5 + v.down[i]);
  const numberOf = v => rodDigits(v).reduce((t, d) => t * 10 + d, 0);
  const how = d => (d === 0 ? '一颗也不拨' : d < 5 ? `拨 ${d} 颗下珠` : d === 5 ? '拨 1 颗上珠' : `拨 1 颗上珠和 ${d - 5} 颗下珠`);
  const valid = v => !!v && Array.isArray(v.up) && Array.isArray(v.down) && v.up.length === 4 && v.down.length === 4 &&
    v.up.every(u => u === 0 || u === 1) && v.down.every(d => Number.isInteger(d) && d >= 0 && d <= 4);

  // One 算盘. up/down: bead positions per 档; tap(i, which, j) when interactive (null = read-only).
  function frame(up, down, tap, cls) {
    const box = el('div', 'abacus-frame' + (cls ? ' ' + cls : ''));
    const rods = el('div', 'abacus-rods');
    const bead = (cls2, label, act, data) => {
      const b = act ? button('', act, cls2) : el('span', cls2);
      if (act) {
        b.setAttribute('aria-label', label);
        Object.entries(data).forEach(([k, v]) => b.setAttribute('data-' + k, v));
      }
      return b;
    };
    for (let i = 0; i < 4; i++) {
      const rod = el('div', 'abacus-rod');
      const top = el('div', 'abacus-top');
      const ub = bead('abacus-bead upper' + (up[i] ? ' on' : ''), `${PLACES[i]}的上珠${up[i] ? '，已靠梁' : ''}`,
        tap && (() => tap(i, 'up', 0)), { rod: i, bead: 'up' });
      if (up[i]) top.append(el('span', 'abacus-gap'), ub); else top.append(ub, el('span', 'abacus-gap'));
      const bottom = el('div', 'abacus-bottom');
      for (let j = 0; j < 4; j++) {
        if (j === down[i]) bottom.append(el('span', 'abacus-gap'));
        bottom.append(bead('abacus-bead lower' + (j < down[i] ? ' on' : ''), `${PLACES[i]}的第 ${j + 1} 颗下珠${j < down[i] ? '，已靠梁' : ''}`,
          tap && (() => tap(i, 'down', j)), { rod: i, bead: j }));
      }
      if (down[i] === 4) bottom.append(el('span', 'abacus-gap'));
      rod.append(top, el('span', 'abacus-beam'), bottom);
      rods.append(rod);
    }
    box.append(rods);
    const labels = el('div', 'abacus-labels');
    PLACES.forEach(p => labels.append(el('span', '', p)));
    box.append(labels);
    return box;
  }

  PK.figures['abacus-frame'] = q => {
    const d = q.abacus;
    const f = frame(d.map(x => (x >= 5 ? 1 : 0)), d.map(x => x % 5), null, 'still');
    f.setAttribute('role', 'img');
    f.setAttribute('aria-label', '算盘：' + d.map((x, i) => `${PLACES[i]}${x}`).join('，'));
    return f;
  };

  PK.modes.abacus = {
    init: () => ({ up: [0, 0, 0, 0], down: [0, 0, 0, 0] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-abacus');
      wrap.append(el('p', 'prompt', q.prompt));
      const tap = ctx.locked ? null : (i, which, j) => ctx.change(s => {
        if (which === 'up') s.up[i] = s.up[i] ? 0 : 1;
        else s.down[i] = j < s.down[i] ? j : j + 1;  // an "on" bead goes back down with the ones below it
      });
      let cls = '';
      if (ctx.result) cls = ctx.result.correct ? 'right' : 'wrong';
      wrap.append(frame(a.up, a.down, tap, cls));
      if (ctx.result) {
        const got = numberOf(a);
        wrap.append(el('p', 'abacus-hint', ctx.result.correct ? `拨对了，是 ${q.target}。` : `你拨的是 ${got}，应该拨 ${q.target}，看下面的算盘。`));
        if (!ctx.result.correct) {
          const d = digitsOf(q.target);
          wrap.append(frame(d.map(x => (x >= 5 ? 1 : 0)), d.map(x => x % 5), null, 'still answer'));
        }
      } else {
        wrap.append(el('p', 'abacus-hint', '点珠子拨一拨：靠梁的珠子才算数。上珠 1 颗表示 5，下珠 1 颗表示 1。'));
        if (!ctx.locked) {
          wrap.append(button('全部拨回去', () => ctx.change(s => { s.up = [0, 0, 0, 0]; s.down = [0, 0, 0, 0]; }), 'abacus-reset'));
        }
      }
      return wrap;
    },
    value: (q, a) => (a.up.some(Boolean) || a.down.some(Boolean)
      ? { value: { up: [...a.up], down: [...a.down] } } : { incomplete: '先点珠子，拨出这个数。' }),
    check: (q, v) => valid(v) && numberOf(v) === q.target,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!valid(v)) return '';
      const want = digitsOf(q.target), got = rodDigits(v), n = numberOf(v);
      // counted the 上珠 as 1
      const asOne = want.findIndex((d, i) => got[i] !== d && v.up[i] && v.up[i] + v.down[i] === d);
      if (asOne >= 0) return `一颗上珠表示 5，不是 1。${PLACES[asOne]}要表示 ${want[asOne]}，${how(want[asOne])}。`;
      const five = want.findIndex((d, i) => d >= 5 && !v.up[i] && got[i] !== d);
      if (five >= 0) return `${PLACES[five]}是 ${want[five]}，下珠只有 4 颗，要拨 1 颗上珠（表示 5）${want[five] > 5 ? `，再拨 ${want[five] - 5} 颗下珠` : ''}。`;
      // whole number one 档 off
      if (n === q.target * 10 || (q.target % 10 === 0 && n * 10 === q.target)) {
        return '数位拨错了：从右边起，第一档是个位，第二档是十位，第三档是百位，第四档是千位。';
      }
      const bad = want.findIndex((d, i) => got[i] !== d);
      if (want[bad] === 0) return `${PLACES[bad]}上是 0，这一档一颗珠子也不靠梁。`;
      if (got[bad] === 0) return `${PLACES[bad]}上是 ${want[bad]}，这一档忘了拨。`;
      return `${PLACES[bad]}上应该是 ${want[bad]}，你拨的是 ${got[bad]}。${got[bad] > want[bad] ? '多拨了。' : '还要再拨。'}`;
    },
  };
})();
