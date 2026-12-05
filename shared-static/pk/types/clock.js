// 钟表小管家 (二年级下册·时间在哪里). Mode "hands" 拨钟: a big clock face starting at 12:00; buttons move the minute
// hand (−5, −1, +1, +5 分) and the hour hand (−1, +1 时). The hands are linked like a real clock: the hour hand sits
// between two numbers in proportion to the minutes, and the minute hand passing 12 moves the hour on. Right when the
// clock shows q.h 时 q.m 分. The value is {h, m} (h 1–12). The time is only written out after submitting.
// Figure "clock-face": q.clock {h, m, s?} drawn the same way (s adds the red second hand).
(() => {
  'use strict';
  const { el, button, svg } = PK;

  const timeText = (h, m) => (m ? `${h} 时 ${m} 分` : `${h} 时`);
  PK.clockText = timeText;

  function face(h, m, s, label) {
    const C = 100;
    const pt = (deg, r) => {
      const a = (deg - 90) * Math.PI / 180;
      return [(C + r * Math.cos(a)).toFixed(2), (C + r * Math.sin(a)).toFixed(2)];
    };
    let out = `<circle cx="${C}" cy="${C}" r="94" class="clock-rim"/><circle cx="${C}" cy="${C}" r="88" class="clock-dial"/>`;
    for (let i = 0; i < 60; i++) {
      const big = i % 5 === 0;
      const [x1, y1] = pt(i * 6, big ? 74 : 79), [x2, y2] = pt(i * 6, 85);
      out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${big ? 'clock-tick big' : 'clock-tick'}"/>`;
    }
    for (let n = 1; n <= 12; n++) {
      const [x, y] = pt(n * 30, 60);
      out += `<text x="${x}" y="${y}" class="clock-num" text-anchor="middle" dominant-baseline="central">${n}</text>`;
    }
    const hand = (deg, len, cls, tail = 10) => {
      const [x, y] = pt(deg, len), [bx, by] = pt(deg + 180, tail);
      return `<line x1="${bx}" y1="${by}" x2="${x}" y2="${y}" class="${cls}"/>`;
    };
    out += hand(((h % 12) + m / 60) * 30, 44, 'clock-hour');
    out += hand(m * 6, 76, 'clock-minute');
    if (s !== undefined) out += hand(s * 6, 78, 'clock-second', 16);
    out += `<circle cx="${C}" cy="${C}" r="5.5" class="clock-pin"/>`;
    return svg(`<svg viewBox="0 0 200 200" role="img" aria-label="${label}">${out}</svg>`, 'clock-svg');
  }

  // a.t = minutes after 12:00, 0–719
  const hm = t => ({ h: Math.floor(t / 60) || 12, m: t % 60 });

  PK.modes.hands = {
    init: () => ({ t: 0, moved: false }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-clock');
      wrap.append(el('p', 'prompt', q.prompt));
      const { h, m } = hm(a.t);
      const box = el('div', 'clock-box');
      box.append(face(h, m, undefined, ctx.result ? `钟面：${timeText(h, m)}` : '拨好的钟面'));
      wrap.append(box);
      if (ctx.result) {
        wrap.append(el('div', 'clock-readout', `你拨的是 ${timeText(h, m)}`));
        return wrap;
      }
      const move = d => ctx.change(s => { s.t = (s.t + d + 720) % 720; s.moved = true; });
      const row = (label, keys) => {
        const r = el('div', 'clock-row');
        r.append(el('span', 'clock-label ' + (label === '分针' ? 'minute' : 'hour'), label));
        for (const [text, d, aria] of keys) {
          const b = button(text, () => move(d), 'clock-key');
          b.setAttribute('aria-label', aria);
          b.disabled = ctx.locked;
          r.append(b);
        }
        return r;
      };
      const pad = el('div', 'clock-pad');
      pad.append(row('分针', [['−5', -5, '分针往回拨 5 分'], ['−1', -1, '分针往回拨 1 分'], ['+1', 1, '分针往前拨 1 分'], ['+5', 5, '分针往前拨 5 分']]));
      pad.append(row('时针', [['−1 时', -60, '时针往回拨 1 时'], ['+1 时', 60, '时针往前拨 1 时']]));
      wrap.append(pad);
      wrap.append(el('div', 'clock-hint', '分针转一圈，时针走一大格。'));
      return wrap;
    },
    value(q, a) {
      if (!a.moved) return { incomplete: '先点下面的按钮拨一拨钟面。' };
      return { value: hm(a.t) };
    },
    check: (q, v) => !!v && v.h === q.h && v.m === q.m,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v !== 'object') return '';
      const { h, m } = v;
      if (h === q.h && m === q.m) return '';
      // swapped: hour hand where the minute hand belongs and the other way round
      if (q.m % 5 === 0 && m === (q.h % 12) * 5 && h === (q.m / 5 || 12)) {
        return `时针和分针弄反了：短粗的时针看“时”，长细的分针看“分”。${timeText(q.h, q.m)}，分针要指着 ${q.m / 5 || 12}。`;
      }
      if (h === q.h && q.m > 0 && q.m <= 12 && m === (q.m * 5) % 60) {
        return `分针指着 ${q.m === 12 ? 12 : q.m} 是 ${(q.m * 5) % 60 || 60} 分。${q.m} 分要从 12 起数 ${q.m} 个小格。`;
      }
      if (h === q.h && Math.abs(m - q.m) < 5) return `分针还差 ${Math.abs(m - q.m)} 小格：一小格是 1 分，从 12 起一小格一小格地数。`;
      if (h === q.h) return `时针对了，分针不对：分针从 12 走一大格是 5 分，${q.m} 分要走到 ${q.m % 5 ? `${Math.floor(q.m / 5) || 12} 后面第 ${q.m % 5} 小格` : q.m / 5 || 12}。`;
      if (m === q.m) {
        return q.m ? `分针对了，时针不对：${timeText(q.h, q.m)}，时针要刚过 ${q.h}，在 ${q.h} 和 ${q.h % 12 + 1} 之间。` : `分针对了，时针要指着 ${q.h}。`;
      }
      return q.m ? `先拨分针到 ${q.m} 分，再拨时针，让它刚过 ${q.h}。` : `整时：分针指着 12，时针指着 ${q.h}。`;
    },
  };

  PK.figures['clock-face'] = q => {
    const { h, m, s } = q.clock;
    const box = el('div', 'clock-box small');
    box.append(face(h, m, s, '钟面'));
    return box;
  };
})();
