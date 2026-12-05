// 凑十小能手 (一年级上册·20 以内的进位加法). Mode "tenframe": two ten-frames, q.a red dots and q.b blue dots. The
// child taps dots of the addend that is split to move them into the frame of q.target (the addend filled up to 10);
// a moved dot goes back when tapped. The bond line follows the moves. Then the sum goes in a number box. Right only
// when the target frame holds exactly 10 and the sum is right. Figures: maketen-bond (分合图 with blanks ①②③) and
// maketen-pics (two groups of emoji, with a brace when the child has to count).
(() => {
  'use strict';
  const { el, button } = PK;
  const COLOR = ['red', 'blue'];
  const NAME = ['红', '蓝'];

  const plan = q => {
    const t = [q.a, q.b][q.target], s = [q.a, q.b][1 - q.target];
    return { t, s, need: 10 - t, rest: s - (10 - t) };
  };

  function dot(color, extra) {
    return el('span', `maketen-dot ${color}${extra ? ' ' + extra : ''}`);
  }

  function frame(q, idx, a, ctx) {
    const { t, s } = plan(q);
    const target = idx === q.target;
    const own = COLOR[idx], other = COLOR[1 - idx];
    const box = el('div', 'maketen-side' + (target ? ' target' : ' source'));
    const head = el('div', 'maketen-head');
    head.append(el('b', 'maketen-num ' + own, String([q.a, q.b][idx])));
    head.append(el('span', 'maketen-tag', target ? `凑满 10（现在 ${t + a.moved} 个）` : `拆开（还剩 ${s - a.moved} 个）`));
    box.append(head);
    const grid = el('div', 'maketen-frame');
    const full = t + a.moved >= 10;
    for (let i = 0; i < 10; i++) {
      const cell = el('span', 'maketen-cell');
      if (target) {
        if (i < t) cell.append(dot(own));
        else if (i < t + a.moved) {
          const b = button('', () => ctx.change(st => { if (st.moved > 0) st.moved--; }), `maketen-dot ${other} moved`);
          b.setAttribute('aria-label', '把这个点送回去');
          b.disabled = ctx.locked;
          cell.append(b);
        }
      } else if (i < s - a.moved) {
        const b = button('', () => ctx.change(st => { if (t + st.moved < 10 && st.moved < s) st.moved++; }), `maketen-dot ${own}`);
        b.setAttribute('aria-label', `移一个${NAME[idx]}点`);
        b.disabled = ctx.locked || full;
        cell.append(b);
      }
      grid.append(cell);
    }
    box.append(grid);
    return box;
  }

  function bondLine(q, a) {
    const { t, s } = plan(q);
    const line = el('div', 'maketen-line');
    if (!a.moved) {
      line.append(el('span', '', `点${NAME[1 - q.target]}点，一个一个移过去。`));
      return line;
    }
    line.append(el('span', '', `${s} 分成 ${a.moved} 和 ${s - a.moved}`));
    line.append(el('span', '', `${t}＋${a.moved}＝${t + a.moved}`));
    if (t + a.moved === 10) line.append(el('b', 'maketen-full', `满十了！10＋${s - a.moved}＝？`));
    return line;
  }

  PK.modes.tenframe = {
    init: () => ({ moved: 0, parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-maketen');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(el('div', 'maketen-way', q.way));
      const frames = el('div', 'maketen-frames');
      frames.append(frame(q, 0, a, ctx), frame(q, 1, a, ctx));
      wrap.append(frames);
      wrap.append(bondLine(q, a));
      wrap.append(PK.numberFields([{ before: `${q.a}＋${q.b}＝`, answer: String(q.answer) }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.moved) return { incomplete: `先点${NAME[1 - q.target]}点，移到${NAME[q.target]}框里凑十。` };
      if (!a.parts[0]) return { incomplete: '移好了，再把得数填在下面。' };
      return { value: { moved: a.moved, typed: a.parts[0] } };
    },
    check: (q, v) => plan(q).t + v.moved === 10 && PK.sameNumber(v.typed, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v !== 'object') return '';
      const { t, s, need, rest } = plan(q);
      if (v.moved < need) return `${NAME[q.target]}框还差 ${need - v.moved} 个才满十：${t} 和 ${need} 凑成 10。`;
      if (v.moved > need) return `满十就停：${t} 只要再添 ${need} 个。`;
      if (PK.sameNumber(v.typed, q.answer)) return '';
      if (PK.sameNumber(v.typed, 10 + s)) return `${s} 拆出 ${need} 个去凑十，只剩 ${rest} 个：10＋${rest}＝${q.answer}。`;
      return `10 加几就是十几：10＋${rest}＝${q.answer}。`;
    },
  };

  // ---- figures ----
  // 分合图: a + b = ③, the addend that is split forks into ① (what fills the other to 10) and ② (the rest).
  PK.figures['maketen-bond'] = q => {
    const { a, b, target, blanks } = q.bond;
    const t = [a, b][target], s = [a, b][1 - target], need = 10 - t;
    const vals = { 1: need, 2: s - need, 3: a + b };
    const show = k => (blanks.includes(String(k)) ? '①②③'[k - 1] : String(vals[k]));
    const box = el('div', 'maketen-bond');
    const top = el('div', 'maketen-bond-top');
    const col = (text, cls) => el('span', 'maketen-bond-cell ' + (cls || ''), text);
    const sumCls = blanks.includes('3') ? 'blank' : 'given';
    top.append(col(String(a), target === 0 ? 'keep' : 'split'), col('＋', 'op'), col(String(b), target === 1 ? 'keep' : 'split'),
      col('＝', 'op'), col(show(3), sumCls));
    box.append(top);
    const fork = el('div', 'maketen-fork' + (target === 0 ? ' under-b' : ' under-a'));
    const lines = el('div', 'maketen-branches');
    lines.innerHTML = '<svg viewBox="0 0 96 28" aria-hidden="true"><path d="M48 2 L22 26 M48 2 L74 26"/></svg>';
    fork.append(lines);
    const kids = el('div', 'maketen-kids');
    for (const k of [1, 2]) kids.append(col(show(k), blanks.includes(String(k)) ? 'blank' : 'given'));
    fork.append(kids);
    box.append(fork);
    box.append(el('div', 'maketen-steps', `${t}＋${show(1)}＝10，10＋${show(2)}＝${show(3)}`));
    return box;
  };

  PK.figures['maketen-pics'] = q => {
    const p = q.pics;
    const box = el('div', 'maketen-pics');
    const row = el('div', 'maketen-groups');
    for (const n of [p.left, p.right]) {
      const g = el('div', 'maketen-group');
      for (let i = 0; i < n; i++) g.append(el('span', 'maketen-pic', p.item));
      row.append(g);
    }
    box.append(row);
    if (p.brace) {
      box.append(el('div', 'maketen-brace'));
      box.append(el('div', 'maketen-ask', `？${p.unit}`));
    }
    return box;
  };
})();
