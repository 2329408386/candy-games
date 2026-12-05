// 破十小能手 (一年级下册·20 以内的退位减法). Mode "tenbreak": 十几减几 with q.m = 10 + x. A full red ten-frame (the 10)
// and a blue frame with x dots (the 几). The child taps dots to cross them out (a crossed dot comes back when tapped).
// q.way "po" (破十法): cross all q.y in the red ten-frame, then 10−y plus x. q.way "ping" (平十法): first cross the x
// blue dots to get back to 10, then cross y−x red dots. Then the difference goes in a number box. Right only when the
// crossing follows the method and the difference is right. Figures: breakten-steps (分合图 with blanks ①②③, or filled
// in when q.steps.show) and breakten-pics (q.pics.total emoji, the last q.pics.gone crossed out).
(() => {
  'use strict';
  const { el, button } = PK;
  const WAY = { po: '破十法：先从 10 里减', ping: '平十法：先减掉个位凑成 10' };

  const parts = q => ({ x: q.m - 10, d: q.m - q.y });
  const want = q => (q.way === 'po' ? { ten: q.y, ones: 0 } : { ten: q.y - (q.m - 10), ones: q.m - 10 });

  function side(q, a, ctx, key, n, color, label) {
    const box = el('div', 'breakten-side ' + key);
    const crossed = a[key];
    const head = el('div', 'breakten-head');
    head.append(el('b', 'breakten-num ' + color, String(n)));
    head.append(el('span', 'breakten-tag', `${label}（划掉 ${crossed} 个，还剩 ${n - crossed} 个）`));
    box.append(head);
    const grid = el('div', 'breakten-frame');
    for (let i = 0; i < 10; i++) {
      const cell = el('span', 'breakten-cell');
      if (i < n) {
        // the crossed dots are the last ones, so the frame reads "keep … cross" left to right
        const off = i >= n - crossed;
        const b = button(off ? '✕' : '', () => ctx.change(s => {
          if (off) s[key] = Math.max(0, s[key] - 1);
          else if (s.ten + s.ones < q.y + 3 && s[key] < n) s[key]++;
        }), `breakten-dot ${color}${off ? ' off' : ''}`);
        b.setAttribute('aria-label', off ? '把这个点放回来' : '划掉这个点');
        b.disabled = ctx.locked;
        cell.append(b);
      }
      grid.append(cell);
    }
    box.append(grid);
    return box;
  }

  function line(q, a) {
    const { x } = parts(q);
    const out = el('div', 'breakten-line');
    if (!a.ten && !a.ones) {
      out.append(el('span', '', q.way === 'po' ? `点红点，从 10 里划掉 ${q.y} 个。` : `先点蓝点，把 ${x} 个都划掉。`));
      return out;
    }
    if (q.way === 'po' || !a.ones) {
      out.append(el('span', '', `10－${a.ten}＝${10 - a.ten}`));
      if (a.ones) out.append(el('span', '', `${x}－${a.ones}＝${x - a.ones}`));
      if (a.ten + a.ones === q.y) out.append(el('b', 'breakten-done', `划完 ${q.y} 个了！${10 - a.ten}＋${x - a.ones}＝？`));
    } else {
      out.append(el('span', '', `${q.m}－${a.ones}＝${q.m - a.ones}`));
      if (a.ten) out.append(el('span', '', `${q.m - a.ones}－${a.ten}＝？`));
      if (a.ten + a.ones === q.y) out.append(el('b', 'breakten-done', `划完 ${q.y} 个了！`));
    }
    return out;
  }

  PK.modes.tenbreak = {
    init: () => ({ ten: 0, ones: 0, parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-breakten');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(el('div', 'breakten-way', WAY[q.way]));
      const frames = el('div', 'breakten-frames');
      frames.append(side(q, a, ctx, 'ten', 10, 'red', '一个十'), side(q, a, ctx, 'ones', q.m - 10, 'blue', `${q.m - 10} 个一`));
      wrap.append(frames);
      wrap.append(line(q, a));
      wrap.append(PK.numberFields([{ before: `${q.m}－${q.y}＝`, answer: String(q.answer) }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (a.ten + a.ones < q.y) return { incomplete: `先点圆点，一共划掉 ${q.y} 个（还差 ${q.y - a.ten - a.ones} 个）。` };
      if (!a.parts[0]) return { incomplete: '划好了，再把得数填在下面。' };
      return { value: { ten: a.ten, ones: a.ones, typed: a.parts[0] } };
    },
    check(q, v) {
      if (!v || typeof v !== 'object') return false;
      const w = want(q);
      return v.ten === w.ten && v.ones === w.ones && PK.sameNumber(v.typed, q.answer);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v !== 'object') return '';
      const { x, d } = parts(q), w = want(q), n = v.ten + v.ones;
      if (n < q.y) return `要减 ${q.y}，还要再划掉 ${q.y - n} 个。`;
      if (n > q.y) return `多划了 ${n - q.y} 个：减几就只划掉几个。`;
      if (q.way === 'po' && v.ones) return `破十法：蓝点不动，${q.y} 个全从 10 里划：10－${q.y}＝${10 - q.y}，${10 - q.y}＋${x}＝${d}。`;
      if (q.way === 'ping' && v.ones !== w.ones) {
        return `平十法：先把 ${x} 个蓝点都划掉凑成 10，再划 ${q.y - x} 个红点：${q.m}－${x}＝10，10－${q.y - x}＝${d}。`;
      }
      if (PK.sameNumber(v.typed, d)) return '';
      if (PK.sameNumber(v.typed, q.y - x)) return `不能倒过来用 ${q.y} 减 ${x}：个位不够减，要从 10 里减。${q.m}－${q.y}＝${d}。`;
      if (PK.sameNumber(v.typed, 10 - q.y)) return `10－${q.y}＝${10 - q.y}，别忘了再加上蓝点 ${x} 个：${10 - q.y}＋${x}＝${d}。`;
      return q.way === 'po' ? `数一数没划掉的：${10 - q.y}＋${x}＝${d}。` : `10－${q.y - x}＝${d}。`;
    },
  };

  // ---- figures ----
  // 破十: m − y = ③, m forks into 10 and ①; steps 10 − y = ②, ② + ① = ③.
  // 平十: m − y = ②, y forks into x and ①; steps m − x = 10, 10 − ① = ②.
  PK.figures['breakten-steps'] = q => {
    const { m, y, way, show } = q.steps;
    const x = m - 10, d = m - y;
    const vals = way === 'po' ? [x, 10 - y, d] : [y - x, d];
    const v = k => (show ? String(vals[k - 1]) : '①②③'[k - 1]);
    const cls = show ? 'given' : 'blank';
    const col = (text, c) => el('span', 'breakten-bond-cell ' + (c || ''), text);
    const box = el('div', 'breakten-bond');
    const top = el('div', 'breakten-bond-top');
    const last = way === 'po' ? 3 : 2;
    top.append(col(String(m), way === 'po' ? 'split' : ''), col('－', 'op'), col(String(y), way === 'ping' ? 'split' : ''),
      col('＝', 'op'), col(v(last), cls));
    box.append(top);
    const fork = el('div', 'breakten-fork ' + (way === 'po' ? 'under-a' : 'under-b'));
    const lines = el('div', 'breakten-branches');
    lines.innerHTML = '<svg viewBox="0 0 96 28" aria-hidden="true"><path d="M48 2 L22 26 M48 2 L74 26"/></svg>';
    fork.append(lines);
    const kids = el('div', 'breakten-kids');
    if (way === 'po') kids.append(col('10', 'given'), col(v(1), cls));
    else kids.append(col(String(x), 'given'), col(v(1), cls));
    fork.append(kids);
    box.append(fork);
    box.append(el('div', 'breakten-steps', way === 'po' ? `10－${y}＝${v(2)}，${v(2)}＋${v(1)}＝${v(3)}`
      : `${m}－${x}＝10，10－${v(1)}＝${v(2)}`));
    return box;
  };

  PK.figures['breakten-pics'] = q => {
    const p = q.pics;
    const box = el('div', 'breakten-pics');
    const row = el('div', 'breakten-groups');
    let k = 0;
    for (const n of [10, p.total - 10]) {
      const g = el('div', 'breakten-group');
      for (let i = 0; i < n; i++, k++) {
        const pic = el('span', 'breakten-pic' + (k >= p.total - p.gone ? ' off' : ''));
        pic.append(el('span', 'breakten-item', p.item));
        g.append(pic);
      }
      row.append(g);
    }
    box.append(row);
    box.append(el('div', 'breakten-ask', `划掉 ${p.gone} ${p.unit}，还剩？${p.unit}`));
    return box;
  };
})();
