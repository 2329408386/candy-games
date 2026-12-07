// 相遇与追及 (六年级下册·总复习 行程问题). Mode "meettrack" 走一走: a straight road drawn in SVG. q.kind "meet": A is at
// the left end, B at the right end, q.D apart; 甲 (q.va) starts at A and 乙 (q.vb) at B at the same time, 相向而行.
// q.kind "chase": 甲 starts at A, 乙 is q.D ahead at B, both go right (同向), 甲 is faster (q.va > q.vb). The child taps
// 「−1」「+1」「+5」 to move time on (q.tu: 分钟 or 小时), sees both walkers move and the gap shrink, stops at the moment
// they meet / 甲 catches up, and fills 每 1 分钟（小时）两人的距离缩短几（速度和 / 速度差）and, when q.ask, how far from A
// they meet. Right only when the time is q.t and every box is right. Value {t, parts: [closing, fromA?]}.
// Figure "journey-map": the same road, still, for fill questions — q.scene {kind, D, va, vb, du, vu, a, b, ae, be};
// a number that is asked for is shown as "?" (D null).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const fix = n => Math.round(n * 10) / 10;
  const closing = q => (q.kind === 'meet' ? q.va + q.vb : q.va - q.vb);
  // positions (in q.du from A) of 甲 and 乙 after t time units
  const posA = (q, t) => q.va * t;
  const posB = (q, t) => (q.kind === 'meet' ? q.D - q.vb * t : q.D + q.vb * t);
  const gapAt = (q, t) => Math.abs(posB(q, t) - posA(q, t));
  // the road drawn: meet → A to B; chase → A to a bit past the catch-up point
  const roadLen = q => (q.kind === 'meet' ? q.D : q.va * (q.t + 2));
  const maxT = q => q.t * 2 + 3;

  function road(o) {
    // o: {kind, D, len, a: {x, e, name}, b: {x, e, name}, met, labelD, va, vb, vu, du}
    const W = 340, x0 = 22, x1 = W - 22, y = 74, H = 128;
    const X = v => fix(x0 + (Math.max(0, Math.min(o.len, v)) / o.len) * (x1 - x0));
    let out = `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" class="journey-road"/>`;
    out += `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" class="journey-dash"/>`;
    const flag = (x, t) => `<line x1="${x}" y1="${y - 8}" x2="${x}" y2="${y + 8}" class="journey-end"/><text x="${x}" y="${y + 26}" class="journey-place">${t}</text>`;
    out += flag(X(0), 'A');
    out += flag(X(o.D), 'B');
    // distance A–B (or the head start)
    const lx = X(0), rx = X(o.D);
    out += `<line x1="${lx}" y1="${y + 36}" x2="${rx}" y2="${y + 36}" class="journey-span"/>`;
    out += `<line x1="${lx}" y1="${y + 31}" x2="${lx}" y2="${y + 41}" class="journey-span"/><line x1="${rx}" y1="${y + 31}" x2="${rx}" y2="${y + 41}" class="journey-span"/>`;
    out += `<text x="${fix(Math.max(x0 + 42, (lx + rx) / 2))}" y="${y + 52}" class="journey-len">${o.labelD}</text>`;  // kept clear of the left edge when the span is short
    // walkers above the road, with a small arrow for the direction (emoji people and vehicles face left, so mirror the ones going right)
    const walker = (w, dir, row) => {
      const x = X(w.x), yy = y - 14 - row * 30;
      const flip = dir > 0 ? ` transform="translate(${2 * x},0) scale(-1,1)"` : '';
      return `<g${flip}><text x="${x}" y="${yy}" class="journey-emoji">${w.e}</text></g>`
        + `<text x="${fix(x + dir * 20)}" y="${yy - 6}" class="journey-arrow">${dir > 0 ? '→' : '←'}</text>`
        + `<line x1="${x}" y1="${yy + 3}" x2="${x}" y2="${y}" class="journey-pin"/>`;
    };
    const near = Math.abs(X(o.a.x) - X(o.b.x)) < 30;
    out += walker(o.b, o.kind === 'meet' ? -1 : 1, near ? 1 : 0);
    out += walker(o.a, 1, 0);
    if (o.met) out += `<circle cx="${X(o.a.x)}" cy="${y}" r="7" class="journey-meet"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.aria}">${out}</svg>`;
  }

  const legend = (q, s) => {
    const box = el('div', 'journey-legend');
    box.append(el('span', 'journey-chip a', `${s.ae} ${s.a}：${s.va ?? '?'} ${s.vu}`), el('span', 'journey-chip b', `${s.be} ${s.b}：${s.vb ?? '?'} ${s.vu}`));
    return box;
  };

  function trackView(q, t, ctx) {
    const met = t === q.t;
    const len = roadLen(q);
    return svg(road({
      kind: q.kind, D: q.D, len, met,
      a: { x: posA(q, t), e: q.ae }, b: { x: posB(q, t), e: q.be },
      labelD: q.kind === 'meet' ? `全长 ${q.D} ${q.du}` : `相距 ${q.D} ${q.du}`,
      aria: `${q.a}从 A 出发，${q.b}从 B 出发，已经走了 ${t} ${q.tu}`,
    }), 'journey-fig');
  }

  function status(q, t) {
    const pa = posA(q, t), pb = posB(q, t);
    const passed = pa > pb;
    const g = gapAt(q, t);
    if (t === 0) return `出发前：${q.who}相距 ${q.D} ${q.du}。`;
    if (g === 0) return `过了 ${t} ${q.tu}：${q.who}到了同一个地方！`;
    if (passed) return q.kind === 'meet' ? `过了 ${t} ${q.tu}：已经错过了，${q.who}又分开 ${g} ${q.du}。` : `过了 ${t} ${q.tu}：${q.a}已经到了${q.b}前面 ${g} ${q.du}。`;
    return `过了 ${t} ${q.tu}：${q.who}还相距 ${g} ${q.du}。`;
  }

  const fieldsOf = q => {
    const f = [{ before: `每 1 ${q.tu}${q.who}的距离缩短`, answer: String(closing(q)), unit: q.du }];
    if (q.ask) f.push({ before: q.kind === 'meet' ? '相遇的地方离 A 点' : '追上的地方离 A 点', answer: String(q.va * q.t), unit: q.du });
    return f;
  };

  PK.modes.meettrack = {
    init: q => ({ t: 0, parts: fieldsOf(q).map(() => ''), active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-journey');
      wrap.append(el('p', 'prompt', q.prompt));
      wrap.append(legend(q, q));
      const board = el('div', 'journey-board');
      board.append(trackView(q, a.t, ctx));
      const clock = el('div', 'journey-clock');
      const tag = el('span', 'journey-time' + (ctx.result ? (a.t === q.t ? ' right' : ' wrong') : ''), `${a.t} ${q.tu}`);
      const step = d => {
        const b = button(d > 0 ? `+${d}` : `−${-d}`, () => ctx.change(s => (s.t = Math.max(0, Math.min(maxT(q), s.t + d)))), 'journey-step');
        b.disabled = ctx.locked || a.t + d < 0 || a.t + d > maxT(q);
        b.setAttribute('aria-label', `${d > 0 ? '再走' : '退回'} ${Math.abs(d)} ${q.tu}`);
        return b;
      };
      clock.append(step(-1), tag, step(1), step(5));
      board.append(clock);
      board.append(el('p', 'journey-status', status(q, a.t)));
      if (ctx.result && a.t !== q.t) board.append(el('p', 'journey-status right', `应该停在 ${q.t} ${q.tu}：${status(q, q.t)}`));
      wrap.append(board);
      wrap.append(el('p', 'journey-tip', ctx.locked ? '' : `按「+1」让时间走起来，停在${q.kind === 'meet' ? `${q.who}相遇` : `${q.a}追上${q.b}`}的那一刻，再填空。`));
      wrap.append(PK.numberFields(fieldsOf(q), a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.t) return { incomplete: `先按「+1」让时间走起来，停在${q.who}到同一个地方的那一刻。` };
      if (a.parts.some(p => !p)) return { incomplete: '请把每个空都填上，再提交。' };
      return { value: { t: a.t, parts: [...a.parts] } };
    },
    check: (q, v) => !!v && v.t === q.t && Array.isArray(v.parts) && v.parts.length === fieldsOf(q).length
      && fieldsOf(q).every((f, i) => PK.sameNumber(v.parts[i], f.answer)),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.parts)) return '';
      const c = closing(q), other = q.kind === 'meet' ? Math.abs(q.va - q.vb) : q.va + q.vb;
      const word = q.kind === 'meet' ? '速度和' : '速度差';
      if (v.t < q.t) return `停早了：过了 ${v.t} ${q.tu}，${q.who}还相距 ${gapAt(q, v.t)} ${q.du}。`;
      if (v.t > q.t) return `走过头了：${q.kind === 'meet' ? q.who : q.a}在第 ${q.t} ${q.tu}就${q.kind === 'meet' ? '相遇' : `追上${q.b}`}了。`;
      if (!PK.sameNumber(v.parts[0], c)) {
        if (PK.sameNumber(v.parts[0], other)) return q.kind === 'meet'
          ? `相向而行，${q.who}一起缩短距离，要用速度和：${q.va}＋${q.vb}＝${c}（${q.du}）。`
          : `同向而行，快的每 1 ${q.tu}只比慢的多${q.v}一些，要用速度差：${q.va}－${q.vb}＝${c}（${q.du}）。`;
        return `每 1 ${q.tu}缩短的是${word}：${q.va}${q.kind === 'meet' ? '＋' : '－'}${q.vb}＝${c}（${q.du}）。`;
      }
      if (q.ask && !PK.sameNumber(v.parts[1], q.va * q.t)) {
        if (q.kind === 'meet' && PK.sameNumber(v.parts[1], q.vb * q.t)) return `${q.vb * q.t} ${q.du}是离 B 点的距离。离 A 点要看${q.a}${q.v}的：${q.va}×${q.t}＝${q.va * q.t}（${q.du}）。`;
        return `离 A 点的距离就是${q.a}${q.v}的路程：${q.va}×${q.t}＝${q.va * q.t}（${q.du}）。`;
      }
      return '';
    },
  };

  // still road for fill questions
  PK.figures['journey-map'] = q => {
    const s = q.scene;
    const wrap = el('div', 'journey-board journey-still');
    wrap.append(legend(q, s));
    const len = s.kind === 'meet' ? 10 : 16, D = 10;
    wrap.append(svg(road({
      kind: s.kind, D, len, met: false,
      a: { x: 0, e: s.ae }, b: { x: D, e: s.be },
      labelD: `${s.kind === 'meet' ? '全长' : '相距'} ${s.D ?? '?'} ${s.du}`,
      aria: `${s.a}从 A 出发，${s.b}从 B 出发`,
    }), 'journey-fig'));
    return wrap;
  };
  PK.journey = { closing, posA, posB, gapAt };
})();
