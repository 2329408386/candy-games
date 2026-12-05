// 负数温度计 (六年级上册·生活中的负数). Display text writes negatives with "−" (U+2212); stored answers use "-".
// Mode "numline": q.kind "line" — a horizontal number line q.min…q.max (integers); tap ticks to mark points
//   (q.multi: several points, otherwise tapping moves the one point); right when the marked set is exactly q.answer.
//   q.kind "thermo" — a thermometer q.min…q.max ℃ (1 ℃ per tick, labels every 5) starting at q.start; ▲/▼ 1 ℃ and
//   5 ℃ buttons, the reading stays hidden until submitted; right when it shows q.answer.
// Mode "signfill": one number box with a ＋/− key (fields: [{before, answer: "-8", unit}]); right when the signed
//   number equals the answer (q.decimal adds the point key).
// Figures: "negative-table" (q.table {head, rows}), "negative-line" (q.line {min, max, marks: [{v, label}]}),
//   "negative-thermo" (q.thermo {min, max, value}).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const show = n => (n < 0 ? '−' + Math.abs(n) : String(n));
  PK.negativeShow = show;

  // ---------- number line ----------
  function lineSvg(min, max, marks, opts = {}) {
    const W = 360, L = 16, R = 344, X = v => L + ((v - min) * (R - L)) / (max - min);
    const n = max - min;
    let s = `<path d="M6 40H${W - 4}" stroke="#4a5560" stroke-width="2.5"/><path d="M${W - 12} 34L${W - 2} 40L${W - 12} 46" fill="none" stroke="#4a5560" stroke-width="2.5"/>`;
    const fs = n > 14 ? 13 : 15;
    for (let v = min; v <= max; v++) {
      const big = v === 0;
      s += `<path d="M${X(v)} ${big ? 30 : 33}V${big ? 50 : 47}" stroke="#4a5560" stroke-width="${big ? 3 : 2}"/>`;
      if (!opts.hideLabels || v === 0) s += `<text x="${X(v)}" y="68" text-anchor="middle" font-size="${fs}" font-weight="${big ? 700 : 500}" fill="#33404a">${show(v)}</text>`;
    }
    for (const m of marks) {
      const c = m.color || '#d6453d';
      if (m.ring) s += `<circle cx="${X(m.v)}" cy="40" r="10" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="4 3"/>`;
      else s += `<circle cx="${X(m.v)}" cy="40" r="7.5" fill="${c}" stroke="white" stroke-width="2"/>`;
      if (m.label) s += `<text x="${X(m.v)}" y="20" text-anchor="middle" font-size="15" font-weight="700" fill="${c}">${m.label}</text>`;
    }
    if (opts.hits) for (let v = min; v <= max; v++) {
      const w = (R - L) / n;
      s += `<rect class="negative-hit" data-v="${v}" x="${X(v) - w / 2}" y="6" width="${w}" height="70" fill="transparent"/>`;
    }
    return `<svg viewBox="0 0 ${W} 78" role="img" aria-label="数轴，从 ${show(min)} 到 ${show(max)}">${s}</svg>`;
  }

  // ---------- thermometer ----------
  function thermoSvg(min, max, value, opts = {}) {
    const top = 14, bot = 314, Y = t => bot - ((t - min) * (bot - top)) / (max - min);
    let s = '<rect x="58" y="6" width="28" height="318" rx="14" fill="#f4f7fa" stroke="#7b8794" stroke-width="2"/>';
    s += `<circle cx="72" cy="338" r="20" fill="#e0453a" stroke="#a82d24" stroke-width="2"/>`;
    s += `<rect x="64" y="${Y(value)}" width="16" height="${330 - Y(value)}" fill="#e0453a"/>`;
    for (let t = min; t <= max; t++) {
      const five = t % 5 === 0;
      s += `<path d="M86 ${Y(t)}H${five ? 104 : 96}" stroke="#4a5560" stroke-width="${five ? 2 : 1.2}"/>`;
      if (five) s += `<text x="110" y="${Y(t) + 5}" font-size="15" font-weight="${t === 0 ? 700 : 500}" fill="${t === 0 ? '#1d6fb8' : '#33404a'}">${show(t)}</text>`;
    }
    s += `<path d="M30 ${Y(0)}H58" stroke="#1d6fb8" stroke-width="2" stroke-dasharray="3 3"/><text x="4" y="${Y(0) + 5}" font-size="13" fill="#1d6fb8">0℃</text>`;
    if (opts.want !== undefined) s += `<path d="M40 ${Y(opts.want)}H58" stroke="#2f8a3e" stroke-width="3"/><path d="M40 ${Y(opts.want) - 6}L52 ${Y(opts.want)}L40 ${Y(opts.want) + 6}Z" fill="#2f8a3e"/>`;
    s += '<text x="140" y="24" font-size="15" fill="#5b6670">℃</text>';
    return `<svg viewBox="0 0 160 362" role="img" aria-label="温度计">${s}</svg>`;
  }

  PK.figures['negative-line'] = q => svg(lineSvg(q.line.min, q.line.max, q.line.marks || [], { hideLabels: q.line.hideLabels }), 'negative-line negative-fig');
  PK.figures['negative-thermo'] = q => svg(thermoSvg(q.thermo.min, q.thermo.max, q.thermo.value), 'negative-thermo negative-fig');
  PK.figures['negative-table'] = q => {
    const t = el('table', 'negative-table');
    const head = el('tr');
    q.table.head.forEach(h => head.append(el('th', '', h)));
    t.append(head);
    q.table.rows.forEach(r => { const tr = el('tr'); r.forEach(c => tr.append(el('td', '', String(c)))); t.append(tr); });
    const box = el('div', 'negative-tablewrap');
    box.append(t);
    return box;
  };

  const sameSet = (a, b) => a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i]);

  PK.modes.numline = {
    init: q => (q.kind === 'thermo' ? { t: q.start, moved: false } : { picked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-negative');
      wrap.append(el('p', 'prompt', q.prompt));
      if (q.kind === 'thermo') {
        const row = el('div', 'negative-thermorow');
        const want = ctx.result && !ctx.result.correct ? q.answer : undefined;
        row.append(svg(thermoSvg(q.min, q.max, a.t, { want }), 'negative-thermo' + (ctx.result ? (ctx.result.correct ? ' right' : ' wrong') : '')));
        const side = el('div', 'negative-btns');
        const step = d => ctx.change(s => { s.t = Math.max(q.min, Math.min(q.max, s.t + d)); s.moved = true; });
        [[5, '▲ 升 5℃'], [1, '▲ 升 1℃'], [-1, '▼ 降 1℃'], [-5, '▼ 降 5℃']].forEach(([d, label]) => {
          const b = button(label, () => step(d), 'negative-btn' + (d > 0 ? ' up' : ' down'));
          b.disabled = ctx.locked || (d > 0 ? a.t >= q.max : a.t <= q.min);
          side.append(b);
        });
        row.append(side);
        wrap.append(row);
        wrap.append(el('p', 'negative-hint', ctx.result ? `你调到了 ${show(a.t)}℃。` : '按 ▲ 升温、▼ 降温（调的时候不显示读数）。'));
        return wrap;
      }
      const marks = a.picked.map(v => ({ v, color: ctx.result ? (q.answer.includes(v) ? '#2f8a3e' : '#d6453d') : '#d6453d' }));
      if (ctx.result && !ctx.result.correct) q.answer.filter(v => !a.picked.includes(v)).forEach(v => marks.push({ v, ring: true, color: '#2f8a3e' }));
      const box = svg(lineSvg(q.min, q.max, marks, { hits: !ctx.locked }), 'negative-line negative-play' + (ctx.result ? (ctx.result.correct ? ' right' : ' wrong') : ''));
      if (!ctx.locked) box.querySelectorAll('.negative-hit').forEach(r => r.addEventListener('click', () => {
        const v = Number(r.getAttribute('data-v'));
        ctx.change(s => {
          if (s.picked.includes(v)) s.picked = s.picked.filter(x => x !== v);
          else s.picked = q.multi ? [...s.picked, v] : [v];
        });
      }));
      wrap.append(box);
      wrap.append(el('p', 'negative-hint', q.multi ? '点数轴上的刻度标出点，可以点好几个；再点一次去掉。' : '点数轴上的刻度标出点；再点一次去掉。'));
      return wrap;
    },
    value(q, a) {
      if (q.kind === 'thermo') return a.moved ? { value: a.t } : { incomplete: '先按 ▲ / ▼ 调一调温度计。' };
      return a.picked.length ? { value: [...a.picked].sort((x, y) => x - y) } : { incomplete: '先在数轴上点出要找的点。' };
    },
    check(q, v) {
      if (q.kind === 'thermo') return v === q.answer;
      return Array.isArray(v) && sameSet(v, q.answer);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (q.kind === 'thermo') {
        if (v === -q.answer && v !== 0) return q.answer < 0 ? `零下 ${Math.abs(q.answer)}℃ 在 0℃ 以下，写作 ${show(q.answer)}℃。` : `零上 ${q.answer}℃ 在 0℃ 以上，不是 ${show(v)}℃。`;
        if (Math.abs(v - q.answer) <= 2) return `差了 ${Math.abs(v - q.answer)}℃，一小格是 1℃，再数一数。`;
        if (q.start) return `从 ${show(q.start)}℃ ${q.answer > q.start ? '往上' : '往下'}数 ${Math.abs(q.answer - q.start)} 格，是 ${show(q.answer)}℃。`;
        return `应该调到 ${show(q.answer)}℃：0℃ 以下是负数，越往下温度越低。`;
      }
      if (!Array.isArray(v)) return '';
      if (!q.multi && v.length === 1) {
        const p = v[0], w = q.answer[0];
        if (p === -w && p !== 0) return w < 0 ? `负数在 0 的左边：${show(w)} 在 0 左边第 ${-w} 格。` : `正数在 0 的右边：${w} 在 0 右边第 ${w} 格。`;
        if (q.dir && Math.sign(p - (q.from ?? 0)) !== Math.sign(w - (q.from ?? 0))) return '方向反了：比一个数大往右数，比一个数小往左数。';
        if (Math.abs(p - w) === 1) return `差了一格，应该是 ${show(w)}。`;
        return `应该点 ${show(w)}：在数轴上，越往左数越小，越往右数越大。`;
      }
      const miss = q.answer.filter(x => !v.includes(x)), extra = v.filter(x => !q.answer.includes(x));
      const parts = [];
      if (miss.length) parts.push(`漏了 ${miss.map(show).join('、')}`);
      if (extra.length) parts.push(`${extra.map(show).join('、')} 不该点`);
      return parts.join('，') + '。' + (q.why || '');
    },
  };

  // ---------- signed number box ----------
  const OK = /^-?\d+(\.\d+)?$/;
  const typedOf = a => (a.neg ? '-' : '') + a.digits;
  PK.modes.signfill = {
    init: () => ({ digits: '', neg: false }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-fill q-negative');
      wrap.append(el('p', 'prompt', q.prompt));
      if (q.figure) wrap.append(PK.figures[q.figure](q, ctx));
      const f = q.fields[0];
      const row = el('div', 'fill-row negative-signrow');
      if (f.before) row.append(el('span', 'fill-text', f.before));
      let cls = 'fill-box negative-box active';
      if (ctx.result) cls = 'fill-box negative-box ' + (PK.modes.signfill.check(q, typedOf(a)) ? 'right' : 'wrong');
      const shown = (a.neg ? '−' : '') + (a.digits || (a.neg ? '' : '　'));
      const b = el('span', cls, shown || '　');
      b.setAttribute('aria-label', '填的数' + (a.digits ? '：' + shown : ''));
      row.append(b);
      if (f.unit) row.append(el('span', 'fill-text', f.unit));
      wrap.append(row);
      if (ctx.locked) return wrap;
      const pad = el('div', 'keypad fill-pad negative-pad');
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', q.decimal ? '.' : '清空', '0', '⌫'];
      for (const key of keys) {
        pad.append(button(key, () => ctx.change(s => {
          if (key === '清空') { s.digits = ''; s.neg = false; }
          else if (key === '⌫') s.digits = s.digits.slice(0, -1);
          else if (key === '.') { if (s.digits && !s.digits.includes('.')) s.digits += '.'; }
          else if (s.digits.length < 6) s.digits = s.digits === '0' ? key : s.digits + key;
        }), 'key'));
      }
      pad.append(button(a.neg ? '去掉负号 −' : '加负号 −', () => ctx.change(s => (s.neg = !s.neg)), 'key negative-sign' + (a.neg ? ' on' : '')));
      wrap.append(pad);
      return wrap;
    },
    value: (q, a) => (a.digits && OK.test(typedOf(a)) ? { value: typedOf(a) } : { incomplete: '先用数字键填数，负数再按“加负号”。' }),
    check: (q, v) => OK.test(String(v)) && Number(v) === Number(q.fields[0].answer),
    solution: q => q.answerText || show(Number(q.fields[0].answer)) + (q.fields[0].unit || ''),
    describe: q => q.prompt,
    diagnose(q, v) {
      const want = Number(q.fields[0].answer), got = Number(v);
      if (got === -want && want !== 0 && q.signHint) return q.signHint;
      if (got === -want && want !== 0) return want < 0 ? `结果比 0 小，是负数，要加负号：${show(want)}。` : `结果比 0 大，是正数，不用加负号。`;
      if (Math.sign(got) === Math.sign(want)) return q.slipHint || '正负号对了，数值算错了，再算一算。';
      return q.slipHint || '';
    },
  };
})();
