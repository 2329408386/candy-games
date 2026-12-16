// 折线统计图 (五年级下册·折线统计图). q.chart: {title, xname, axis, unit, xs [横轴的时间], scale (纵轴每格表示几),
// cells (格数), base (有折断符号时第一条格线表示的数，原点仍是 0), and either values (单式) or series [2 names] + a, b
// (复式: a 实线, b 虚线, with 图例); show puts the numbers next to the points}.
// Mode "linechartplot" 描点: under the 统计表 an empty chart; for every time the child taps the grid line at the right
// height in that column (or uses ▲▼ under it), tapping the same point again takes it away; the points are joined into
// the 折线 automatically. Value: levels [格线编号 or null]. Right when every point lies on its value.
// Mode "linechartseg" 找线段: a drawn single chart with numbers; tapping anywhere between two times picks that segment.
// q.ask "up" (上升得最快) or "down" (下降得最快); q.answer is the index of the segment (xs[i]—xs[i+1]). Value: index.
// Figures: linechart-single and linechart-double (q.chart as above) for the choice and fill questions.
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const W = 340, H = 300, L = 46, R = 34, T = 58, B = 40;
  const PH = H - T - B, PW = W - L - R;
  const INK = '#3c4f47', GRID = '#d9dfd2';
  const SERIES = ['#3d6ea6', '#e8913a']; // 实线蓝色, 虚线橙色
  const fix = n => Math.round(n * 10) / 10;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // 格线 k → 数; with a 折断 the origin is 0 and the first grid line is base
  const valAt = (c, k) => (c.base ? (k ? c.base + (k - 1) * c.scale : 0) : k * c.scale);
  const levelOf = (c, v) => (c.base ? (v - c.base) / c.scale + 1 : v / c.scale);
  const cellH = c => PH / c.cells;
  const yOfLevel = (c, k) => fix(T + PH - k * cellH(c));
  const yOf = (c, v) => yOfLevel(c, levelOf(c, v));
  const xOf = (c, i) => fix(L + (PW / c.xs.length) * (i + 0.5));
  const num = v => String(Math.round(v * 100) / 100);

  // 2019年 → 2019 under the axis and in the table head (年份 says it already)
  const xName = (c, x) => (c.xname === '年份' ? String(x).replace(/年$/, '') : String(x));

  function frame(c, inner, legend = '') {
    let out = `<text x="${W / 2}" y="17" text-anchor="middle" font-size="14" font-weight="700" fill="${INK}">${esc(c.title)}</text>`;
    out += `<text x="4" y="${T - 14}" font-size="12" fill="${INK}">${esc(c.axis)}（${esc(c.unit)}）</text>`;
    for (let i = 0; i < c.xs.length; i++) out += `<path d="M${xOf(c, i)} ${T}V${T + PH}" stroke="${GRID}" stroke-dasharray="2 4"/>`;
    for (let k = 0; k <= c.cells; k++) {
      const y = yOfLevel(c, k);
      if (k) out += `<path d="M${L} ${y}H${L + PW}" stroke="${GRID}" stroke-dasharray="3 3"/>`;
      out += `<text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="12" fill="${INK}">${num(valAt(c, k))}</text>`;
    }
    out += `<path d="M${L} ${T - 8}V${T + PH}H${L + PW + 8}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    if (c.base) {
      // 折断符号: a white gap with a zigzag between 0 and the first grid line
      const y0 = yOfLevel(c, 0), y1 = yOfLevel(c, 1), m = (y0 + y1) / 2;
      out += `<rect x="${L - 5}" y="${fix(m - 6)}" width="10" height="12" fill="#fbfcf8"/>`;
      out += `<path d="M${L} ${fix(m - 8)}V${fix(m - 5)}L${L - 5} ${fix(m - 2)}L${L + 5} ${fix(m + 2)}L${L} ${fix(m + 5)}V${fix(m + 8)}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    }
    out += `<path d="M${L - 4} ${T - 4}L${L} ${T - 11}L${L + 4} ${T - 4}M${L + PW + 4} ${T + PH - 4}L${L + PW + 11} ${T + PH}L${L + PW + 4} ${T + PH + 4}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    out += `<text x="${L + PW + 10}" y="${T + PH + 18}" font-size="11" fill="${INK}">${esc(c.xname)}</text>`;
    c.xs.forEach((x, i) => {
      const name = xName(c, x);
      out += `<text x="${xOf(c, i)}" y="${T + PH + 18}" text-anchor="middle" font-size="${name.length > 3 ? 11 : 12.5}" fill="${INK}">${esc(name)}</text>`;
    });
    out += inner;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}，折线统计图，纵轴每格表示${c.scale}${esc(c.unit)}">${out}${legend}</svg>`;
  }

  // a polyline through the points that exist (null = not placed), joining only neighbours
  function line(c, ys, color, dashed, width = 2.4) {
    let out = '';
    for (let i = 0; i + 1 < ys.length; i++) {
      if (ys[i] == null || ys[i + 1] == null) continue;
      out += `<path d="M${xOf(c, i)} ${ys[i]}L${xOf(c, i + 1)} ${ys[i + 1]}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${dashed ? ' stroke-dasharray="7 4"' : ''}/>`;
    }
    return out;
  }
  const dot = (x, y, color, r = 4.2) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="white" stroke-width="1.2"/>`;
  const label = (x, y, text, below, color = INK) =>
    `<text x="${x}" y="${fix(below ? y + 16 : y - 8)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${color}" stroke="#fbfcf8" stroke-width="3" paint-order="stroke">${esc(text)}</text>`;

  function singleSvg(c, extra = '', under = '') {
    const ys = c.values.map(v => yOf(c, v));
    let inner = under + line(c, ys, SERIES[0], false);
    c.values.forEach((v, i) => {
      inner += dot(xOf(c, i), ys[i], SERIES[0]);
      if (c.show) inner += label(xOf(c, i), ys[i], num(v), false);
    });
    return frame(c, inner + extra);
  }

  function doubleSvg(c) {
    const ya = c.a.map(v => yOf(c, v)), yb = c.b.map(v => yOf(c, v));
    let inner = line(c, ya, SERIES[0], false) + line(c, yb, SERIES[1], true);
    c.xs.forEach((_, i) => {
      inner += dot(xOf(c, i), ya[i], SERIES[0]) + dot(xOf(c, i), yb[i], SERIES[1]);
      if (c.show) {
        if (c.a[i] === c.b[i]) inner += label(xOf(c, i), ya[i], num(c.a[i]), false);
        else {
          inner += label(xOf(c, i), ya[i], num(c.a[i]), c.a[i] < c.b[i], SERIES[0]);
          inner += label(xOf(c, i), yb[i], num(c.b[i]), c.b[i] < c.a[i], '#b4621a');
        }
      }
    });
    const legend = c.series.map((s, j) => {
      const x = W - 170 + j * 86, y = T - 28;
      return `<path d="M${x} ${y}H${x + 22}" stroke="${SERIES[j]}" stroke-width="2.4"${j ? ' stroke-dasharray="7 4"' : ''}/>` +
        `<text x="${x + 26}" y="${y + 4}" font-size="12" fill="${INK}">${esc(s)}</text>`;
    }).join('');
    return frame(c, inner, legend);
  }

  function table(c) {
    const t = el('table', 'linechart-table');
    const head = el('tr'), body = el('tr');
    head.append(el('th', '', c.xname));
    body.append(el('th', '', `${c.axis}（${c.unit}）`));
    c.xs.forEach((x, i) => { head.append(el('td', '', xName(c, x))); body.append(el('td', '', num(c.values[i]))); });
    t.append(head, body);
    const box = el('div', 'linechart-table-wrap');
    box.append(el('p', 'linechart-caption', c.title.replace(/统计图$/, '统计表')), t);
    return box;
  }

  const rightLevels = c => c.values.map(v => levelOf(c, v));
  const minLevel = () => 1; // the origin (0) is never a data point here

  PK.modes.linechartplot = {
    init: q => ({ levels: q.chart.xs.map(() => null) }),
    render(q, a, ctx) {
      const c = q.chart, wrap = el('div', 'q-linechart');
      wrap.append(el('p', 'prompt', q.prompt), table(c));
      const want = rightLevels(c);
      const ys = a.levels.map(k => (k == null ? null : yOfLevel(c, k)));
      let inner = line(c, ys, SERIES[0], false);
      a.levels.forEach((k, i) => {
        const bad = ctx.result && k !== want[i];
        if (ctx.result) {
          if (bad) inner += `<circle cx="${xOf(c, i)}" cy="${yOfLevel(c, want[i])}" r="7" fill="none" stroke="#2f7d4f" stroke-width="2" stroke-dasharray="3 2"/>`;
          inner += label(xOf(c, i), yOfLevel(c, want[i]), num(c.values[i]), false, bad ? '#2f7d4f' : INK);
        }
        if (k != null) inner += dot(xOf(c, i), ys[i], bad ? '#c0392b' : SERIES[0], 4.8);
      });
      if (!ctx.locked) {
        const cw = PW / c.xs.length, h = cellH(c);
        c.xs.forEach((_, i) => {
          for (let k = minLevel(c); k <= c.cells; k++) {
            inner += `<rect data-col="${i}" data-level="${k}" x="${fix(L + cw * i)}" y="${fix(yOfLevel(c, k) - h / 2)}" width="${fix(cw)}" height="${fix(h)}" fill="transparent" style="cursor:pointer"/>`;
          }
        });
      }
      const pic = svg(frame(c, inner), 'linechart-pic');
      const set = (i, k) => ctx.change(s => (s.levels[i] = s.levels[i] === k ? null : k));
      if (!ctx.locked) pic.querySelectorAll('[data-col]').forEach(r => r.addEventListener('click', () => set(Number(r.dataset.col), Number(r.dataset.level))));
      wrap.append(pic);
      if (ctx.locked) return wrap;
      const keys = el('div', 'linechart-keys');
      keys.style.paddingLeft = (L / W) * 100 + '%';
      keys.style.paddingRight = (R / W) * 100 + '%';
      c.xs.forEach((x, i) => {
        const g = el('div', 'linechart-key-group');
        const k = a.levels[i];
        const up = button('▲', () => ctx.change(s => (s.levels[i] = s.levels[i] == null ? minLevel(c) : Math.min(c.cells, s.levels[i] + 1))), 'linechart-key');
        const down = button('▼', () => ctx.change(s => (s.levels[i] = s.levels[i] == null ? null : Math.max(minLevel(c), s.levels[i] - 1))), 'linechart-key');
        up.disabled = k != null && k >= c.cells;
        down.disabled = k == null || k <= minLevel(c);
        up.setAttribute('aria-label', `${x}的点高一格`);
        down.setAttribute('aria-label', `${x}的点低一格`);
        g.append(up, down);
        keys.append(g);
      });
      wrap.append(keys);
      const left = a.levels.filter(k => k == null).length;
      wrap.append(el('p', 'linechart-hint', left ? `还有 ${left} 个点没有描。纵轴每格表示 ${c.scale} ${c.unit}。` : '点都描好了，看看折线对不对，再提交。'));
      return wrap;
    },
    value: (q, a) => (a.levels.some(k => k == null)
      ? { incomplete: a.levels.every(k => k == null) ? '先在图上点一点，把每个点描出来。' : '每个时间都要描一个点，还有没描的。' }
      : { value: [...a.levels] }),
    check: (q, v) => Array.isArray(v) && v.length === q.chart.values.length && v.every((k, i) => k != null && valAt(q.chart, k) === q.chart.values[i]),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.chart.xs.map((x, i) => x + ' ' + num(q.chart.values[i]) + q.chart.unit).join('、')}）`,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const c = q.chart, want = rightLevels(c);
      const bad = c.xs.map((x, i) => i).filter(i => v[i] !== want[i]);
      if (!bad.length) return '';
      const placed = i => (v[i] == null ? null : valAt(c, v[i]));
      // each 格 counted as 1 (the points that would be off the chart stuck at the top)
      const asOne = i => Math.min(c.cells, c.base ? c.values[i] - c.base + 1 : c.values[i]);
      if (c.scale !== 1 && bad.length > 1 && bad.every(i => v[i] === asOne(i))) {
        const i = bad.reduce((m, j) => (want[j] > want[m] ? j : m), bad[0]);
        return `纵轴每格表示 ${c.scale} ${c.unit}，不是 1：${num(c.values[i])} ${c.unit}要${c.base ? `从 ${c.base} 那条线往上` : '从 0 往上'}数 ${want[i] - (c.base ? 1 : 0)} 格。`;
      }
      if (bad.length === 2 && bad[1] === bad[0] + 1 && v[bad[0]] === want[bad[1]] && v[bad[1]] === want[bad[0]]) {
        return `${c.xs[bad[0]]}和${c.xs[bad[1]]}的点描反了：对着统计表，一个时间描一个数。`;
      }
      const i = bad[0], d = v[i] - want[i];
      const tip = Math.abs(d) === 1 ? `${d > 0 ? '高' : '低'}了一格` : `${d > 0 ? '高' : '低'}了 ${Math.abs(d)} 格`;
      const more = bad.length > 1 ? `另外还有 ${bad.length - 1} 个点也不对。` : '';
      return `${c.xs[i]}是 ${num(c.values[i])} ${c.unit}，你描在 ${num(placed(i))} 的格线上，${tip}。纵轴每格表示 ${c.scale} ${c.unit}，先找到 ${num(c.values[i])} 那条线再描。${more}`;
    },
  };

  const segText = (c, i) => `${c.xs[i]}—${c.xs[i + 1]}`;
  const change = (c, i) => c.values[i + 1] - c.values[i];

  PK.modes.linechartseg = {
    init: () => ({ pick: null }),
    render(q, a, ctx) {
      const c = q.chart, wrap = el('div', 'q-linechart');
      wrap.append(el('p', 'prompt', q.prompt));
      let under = '', over = '';
      for (let i = 0; i + 1 < c.xs.length; i++) {
        const x0 = xOf(c, i), x1 = xOf(c, i + 1);
        const picked = a.pick === i, right = ctx.result && i === q.answer;
        const fill = right ? '#e2f3e4' : picked ? (ctx.result ? '#fbe2de' : '#fff1cf') : 'transparent';
        if (fill !== 'transparent') under += `<rect x="${x0}" y="${T}" width="${fix(x1 - x0)}" height="${PH}" fill="${fill}"/>`;
        if (picked || right) {
          const y0 = yOf(c, c.values[i]), y1 = yOf(c, c.values[i + 1]);
          over += `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="${right ? '#2f7d4f' : ctx.result ? '#c0392b' : '#e9a23b'}" stroke-width="6" stroke-linecap="round" opacity="0.85"/>`;
        }
        if (!ctx.locked) over += `<rect data-seg="${i}" x="${x0}" y="${T - 6}" width="${fix(x1 - x0)}" height="${PH + 6}" fill="transparent" style="cursor:pointer"/>`;
      }
      const pic = svg(singleSvg(c, over, under), 'linechart-pic');
      if (!ctx.locked) pic.querySelectorAll('[data-seg]').forEach(r => r.addEventListener('click', () => ctx.change(s => (s.pick = s.pick === Number(r.dataset.seg) ? null : Number(r.dataset.seg)))));
      wrap.append(pic);
      wrap.append(el('p', 'linechart-hint' + (a.pick != null ? ' picked' : ''), a.pick == null ? '点两个时间之间的那一段线。' : `选的是：${segText(c, a.pick)}`));
      return wrap;
    },
    value: (q, a) => (a.pick == null ? { incomplete: '先在图上点出一段线，再提交。' } : { value: a.pick }),
    check: (q, v) => v === q.answer,
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.chart.xs.map((x, i) => x + ' ' + num(q.chart.values[i]) + q.chart.unit).join('、')}）`,
    diagnose(q, v) {
      const c = q.chart;
      if (typeof v !== 'number' || v < 0 || v >= c.xs.length - 1) return '';
      const d = change(c, v), want = change(c, q.answer), up = q.ask === 'up';
      const what = `${segText(c, v)}`;
      if (d === 0) return `${what}这段线是平的，数量没有变化。要找${up ? '往上' : '往下'}最陡的一段。`;
      if (up && d < 0) return `${what}这段线往下走，是下降了 ${num(-d)} ${c.unit}。题目问的是上升，要找往上走的线。`;
      if (!up && d > 0) return `${what}这段线往上走，是上升了 ${num(d)} ${c.unit}。题目问的是下降，要找往下走的线。`;
      const w = up ? '上升' : '下降';
      return `${what}只${w}了 ${num(Math.abs(d))} ${c.unit}；${segText(c, q.answer)}${w}了 ${num(Math.abs(want))} ${c.unit}，${w}得更多，线也更陡。线段越陡，变化越快。`;
    },
  };

  PK.figures['linechart-single'] = q => svg(singleSvg(q.chart), 'linechart-pic');
  PK.figures['linechart-double'] = q => svg(doubleSvg(q.chart), 'linechart-pic');
})();
