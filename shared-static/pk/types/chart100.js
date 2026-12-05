// 百数图寻宝 (一年级下册·100 以内数的认识). Mode "chart": a window of the 百数图 (rows q.rows[0]..q.rows[1], row r
// holds r*10+1 … r*10+10). Numbers in q.hidden show as empty cells, numbers in q.marks as "?", q.ring is ringed
// (the number the question starts from). The child taps cells; right only when the tapped set equals q.answer.
// q.calc = {kind, n, d}: find (n), step (n, d = ±1 / ±10), ones (d), tens (d), blank (n).
// Figures: "chart100-abacus" (计数器 百位 十位 个位 with q.abacus = [h, t, o] beads), "chart100-grid" (a read-only
// window of the chart with "?" cells, for fill questions).
(() => {
  'use strict';
  const { el, button, svg } = PK;

  const rowOf = n => Math.floor((n - 1) / 10);
  const colOf = n => (n - 1) % 10;

  // one window of the chart; cell(n) returns the node for number n
  function grid(rows, cell, cls) {
    const box = el('div', 'chart100-grid ' + (cls || ''));
    for (let r = rows[0]; r <= rows[1]; r++) {
      for (let c = 0; c < 10; c++) box.append(cell(r * 10 + c + 1));
    }
    return box;
  }

  function label(q, n) {
    if ((q.marks || []).includes(n)) return '?';
    if ((q.hidden || []).includes(n)) return '';
    return String(n);
  }

  PK.figures['chart100-grid'] = q => grid(q.chart.rows, n => {
    const t = label(q.chart, n);
    const c = el('span', 'chart100-cell' + (t === '?' ? ' mark' : t === '' ? ' blank' : ''), t);
    return c;
  }, 'still');

  PK.figures['chart100-abacus'] = q => {
    const [h, t, o] = q.abacus;
    const cols = [['百位', h], ['十位', t], ['个位', o]];
    let s = '<rect x="10" y="150" width="280" height="16" rx="4" fill="#9c6b3c"/>';
    cols.forEach(([name, k], i) => {
      const x = 60 + i * 90;
      s += `<rect x="${x - 3}" y="18" width="6" height="134" rx="3" fill="#7b5a3a"/>`;
      for (let j = 0; j < k; j++) {
        const y = 140 - j * 13;
        s += `<ellipse cx="${x}" cy="${y}" rx="20" ry="6.5" fill="${['#d6453d', '#3b7dd8', '#e0a020'][i]}" stroke="#fff" stroke-width="1.5"/>`;
      }
      s += `<text x="${x}" y="190" text-anchor="middle" font-size="17" font-weight="700" fill="#33404a">${name}</text>`;
    });
    return svg(`<svg viewBox="0 0 300 200" role="img" aria-label="计数器：百位 ${h} 颗，十位 ${t} 颗，个位 ${o} 颗">${s}</svg>`, 'chart100-abacus');
  };

  const sorted = xs => [...xs].sort((a, b) => a - b);
  const same = (a, b) => a.length === b.length && sorted(a).every((x, i) => x === sorted(b)[i]);

  PK.modes.chart = {
    init: () => ({ picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-chart100');
      wrap.append(el('p', 'prompt', q.prompt));
      const want = ctx.result ? q.answer : null;
      const box = grid(q.rows, n => {
        const on = a.picked.includes(n);
        // after answering, the cells that matter show their numbers
        const t = want && (on || want.includes(n)) ? String(n) : label(q, n);
        let cls = 'chart100-cell' + (t === '?' ? ' mark' : t === '' ? ' blank' : '') + (n === q.ring ? ' ring' : '');
        if (want) {
          if (on) cls += want.includes(n) ? ' right' : ' wrong';
          else if (want.includes(n)) cls += ' missed';
        } else if (on) cls += ' picked';
        const b = button(t, () => ctx.change(s => {
          s.picked = s.picked.includes(n) ? s.picked.filter(x => x !== n) : [...s.picked, n];
        }), cls);
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', t === '' ? '空格' : t === '?' ? '问号格' : String(n));
        return b;
      });
      wrap.append(box);
      let hint = q.answer.length > 1 ? '点格子圈出来，要找的都要点；再点一次取消。' : '点一个格子；再点一次取消。';
      if (ctx.result && !ctx.result.correct) hint = '虚线框是应该点的格子。';
      wrap.append(el('p', 'chart100-hint', hint));
      return wrap;
    },
    value: (q, a) => (a.picked.length ? { value: sorted(a.picked) } : { incomplete: '先点一点格子。' }),
    check: (q, v) => Array.isArray(v) && same(v, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const { kind, n, d } = q.calc;
      const ans = q.answer;
      if (ans.length === 1) {
        const want = ans[0];
        if (v.length > 1) return '只要点一格。';
        const got = v[0];
        if (kind === 'step' && Math.abs(d) === 10 && Math.abs(got - want) === 1 && Math.abs(got - n) === 1) {
          return `从上到下依次加 10：比 ${n} ${d > 0 ? '大' : '少'} 10 的数在它的正${d > 0 ? '下' : '上'}方，是 ${want}。`;
        }
        if (kind === 'step' && Math.abs(d) === 1 && Math.abs(got - n) === 10) {
          return `从左到右依次加 1：比 ${n} ${d > 0 ? '大' : '少'} 1 的数在它的${d > 0 ? '右' : '左'}边，是 ${want}。`;
        }
        if (kind === 'step' && got === n) return `${n} 是开始的数，要找比它${d > 0 ? '大' : '少'} ${Math.abs(d)} 的数。`;
        const r = rowOf(want), first = r * 10 + 1;
        if (rowOf(got) !== r) return `${want} 在 ${first} 开头的那一行（从上往下数第 ${r - q.rows[0] + 1} 行）。`;
        return `${want} 在 ${first} 开头的那一行，从 ${first} 往右数到第 ${colOf(want) + 1} 格。`;
      }
      const missing = ans.filter(x => !v.includes(x)), extra = v.filter(x => !ans.includes(x));
      if (kind === 'tens') {
        if (missing.includes(d * 10)) return `${d * 10} 的十位也是 ${d}，它在上一行的最后一格。`;
        if (extra.includes((d + 1) * 10)) return `${(d + 1) * 10} 的十位是 ${d + 1}，不是 ${d}。`;
      }
      if (kind === 'ones') return `个位是 ${d} 的数都在同一竖列里，从上到下依次加 10${missing.length ? `，还少了 ${missing.length} 个` : ''}${extra.length ? `，多点了 ${extra.length} 个` : ''}。`;
      const parts = [];
      if (missing.length) parts.push(`还少了 ${missing.length} 个`);
      if (extra.length) parts.push(`多点了 ${extra.length} 个`);
      return parts.join('，') + '。';
    },
  };
})();
