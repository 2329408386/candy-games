// 条形统计图 (四年级上册·条形统计图). Mode "drawbar": from a 统计表 and "每格代表几", draw every bar: tap a cell of the
// column to set the bar's top there (tap the top cell again to lower it one), or use ＋/－ under the column. The numbers
// are not shown on the bars while drawing (the 纵轴 labels are), the 格数 is the exercise. Figures "barchart-single"
// (q.chart, numbers on the bars when chart.show) and "barchart-double" (复式, with 图例) serve the choice/fill questions.
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const W = 340, H = 288, L = 44, R = 34, T = 54, B = 34;
  const PH = H - T - B, PW = W - L - R;
  const INK = '#3c4f47', GRID = '#d9dfd2';
  const COLORS = ['#e48a8a', '#f0a65a', '#7cbf7c', '#79a7d8', '#b48fd0'];
  const SERIES = ['#3d6ea6', '#e8913a']; // 深蓝色, 橙色: the bank's 图例 questions name these colours
  const fix = n => Math.round(n * 10) / 10;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // Axes, grid, labels; bars(c, colX, cellH) returns the bar markup. Values are bar heights in the chart's unit.
  function frame(c, inner, legend = '') {
    const cellH = PH / c.cells, cw = PW / c.items.length;
    let out = `<text x="${W / 2}" y="16" text-anchor="middle" font-size="14" font-weight="700" fill="${INK}">${esc(c.title)}</text>`;
    out += `<text x="4" y="${T - 12}" font-size="12" fill="${INK}">${esc(c.axis)}（${esc(c.unit)}）</text>`;
    for (let k = 0; k <= c.cells; k++) {
      const y = fix(T + PH - k * cellH);
      if (k) out += `<path d="M${L} ${y}H${L + PW}" stroke="${GRID}" stroke-dasharray="3 3"/>`;
      out += `<text x="${L - 5}" y="${y + 4}" text-anchor="end" font-size="12" fill="${INK}">${k * c.scale}</text>`;
    }
    out += inner(cellH, cw);
    out += `<path d="M${L} ${T - 6}V${T + PH}H${L + PW + 8}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    out += `<path d="M${L - 4} ${T - 2}L${L} ${T - 9}L${L + 4} ${T - 2}M${L + PW + 4} ${T + PH - 4}L${L + PW + 11} ${T + PH}L${L + PW + 4} ${T + PH + 4}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    out += `<text x="${L + PW + 12}" y="${T + PH + 4}" font-size="11" fill="${INK}">项目</text>`;
    c.items.forEach((it, i) => {
      out += `<text x="${fix(L + cw * (i + 0.5))}" y="${T + PH + 18}" text-anchor="middle" font-size="${it.name.length > 3 ? 11.5 : 13}" fill="${INK}">${esc(it.name)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}，条形统计图，纵轴每格代表${c.scale}${esc(c.unit)}">${out}${legend}</svg>`;
  }
  const bar = (x, w, value, c, cellH, color, label) => {
    const h = (value / c.scale) * cellH, y = T + PH - h;
    return `<rect x="${fix(x)}" y="${fix(y)}" width="${fix(w)}" height="${fix(h)}" fill="${color}" stroke="${INK}" stroke-width="0.8"/>` +
      (label ? `<text x="${fix(x + w / 2)}" y="${fix(y - 4)}" text-anchor="middle" font-size="12" font-weight="700" fill="${INK}">${value}</text>` : '');
  };

  function singleSvg(c, heights, opts = {}) {
    // heights: bar heights in 格 (drawing) or null to use the chart's values
    return frame(c, (cellH, cw) => {
      let out = '';
      c.items.forEach((it, i) => {
        const x = L + cw * i + cw * 0.22, w = cw * 0.56;
        const value = heights ? heights[i] * c.scale : it.value;
        if (opts.target && heights[i] * c.scale !== it.value) {
          const h = (it.value / c.scale) * cellH;
          out += `<rect x="${fix(x)}" y="${fix(T + PH - h)}" width="${fix(w)}" height="${fix(h)}" fill="none" stroke="#2f7d4f" stroke-width="2" stroke-dasharray="5 3"/>`;
        }
        if (value) out += bar(x, w, value, c, cellH, opts.wrong?.[i] ? '#f0b09a' : COLORS[i % COLORS.length], opts.show);
        if (opts.hit) {
          for (let k = 1; k <= c.cells; k++) {
            out += `<rect data-col="${i}" data-cell="${k}" x="${fix(L + cw * i)}" y="${fix(T + PH - k * cellH)}" width="${fix(cw)}" height="${fix(cellH)}" fill="transparent" style="cursor:pointer"/>`;
          }
        }
      });
      return out;
    });
  }

  function doubleSvg(c) {
    const legend = c.series.map((s, j) => {
      const x = W - 160 + j * 80;
      return `<rect x="${x}" y="${T - 31}" width="14" height="11" fill="${SERIES[j]}" stroke="${INK}" stroke-width="0.6"/><text x="${x + 18}" y="${T - 21}" font-size="12" fill="${INK}">${esc(s)}</text>`;
    }).join('');
    return frame(c, (cellH, cw) => {
      let out = '';
      c.items.forEach((it, i) => {
        const w = cw * 0.32, x = L + cw * i + cw * 0.18;
        out += bar(x, w, it.a, c, cellH, SERIES[0], true) + bar(x + w, w, it.b, c, cellH, SERIES[1], true);
      });
      return out;
    }, legend);
  }

  function table(c) {
    const t = el('table', 'bc-table');
    const head = el('tr'), body = el('tr');
    head.append(el('th', '', '项目'));
    body.append(el('th', '', `${c.axis}（${c.unit}）`));
    for (const it of c.items) head.append(el('td', '', it.name)), body.append(el('td', '', String(it.value)));
    t.append(head, body);
    const box = el('div', 'bc-table-wrap');
    box.append(el('p', 'bc-caption', c.title + '统计表'), t);
    return box;
  }

  PK.modes.drawbar = {
    init: q => ({ heights: q.chart.items.map(() => 0) }),
    render(q, a, ctx) {
      const c = q.chart, wrap = el('div', 'q-drawbar');
      wrap.append(el('p', 'prompt', q.prompt), table(c));
      const wrong = ctx.result ? a.heights.map((h, i) => h * c.scale !== c.items[i].value) : null;
      const pic = svg(singleSvg(c, a.heights, { hit: !ctx.locked, show: !!ctx.result, target: !!ctx.result, wrong }), 'bc-pic');
      const set = (i, k) => ctx.change(s => (s.heights[i] = s.heights[i] === k ? k - 1 : k));
      if (!ctx.locked) pic.querySelectorAll('[data-col]').forEach(r => r.addEventListener('click', () => set(Number(r.dataset.col), Number(r.dataset.cell))));
      wrap.append(pic);
      if (ctx.locked) return wrap;
      const keys = el('div', 'bc-keys');
      keys.style.paddingLeft = (L / W) * 100 + '%';
      keys.style.paddingRight = (R / W) * 100 + '%';
      c.items.forEach((it, i) => {
        const g = el('div', 'bc-key-group');
        const minus = button('－', () => ctx.change(s => (s.heights[i] = Math.max(0, s.heights[i] - 1))), 'bc-key');
        const plus = button('＋', () => ctx.change(s => (s.heights[i] = Math.min(c.cells, s.heights[i] + 1))), 'bc-key');
        minus.disabled = !a.heights[i];
        plus.disabled = a.heights[i] >= c.cells;
        minus.setAttribute('aria-label', `${it.name}的直条矮一格`);
        plus.setAttribute('aria-label', `${it.name}的直条高一格`);
        g.append(minus, plus);
        keys.append(g);
      });
      wrap.append(keys);
      return wrap;
    },
    value: (q, a) => (a.heights.some(Boolean) ? { value: [...a.heights] } : { incomplete: '先点格子或按＋，把直条画出来。' }),
    check: (q, value) => value.length === q.chart.items.length && value.every((h, i) => h * q.chart.scale === q.chart.items[i].value),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.chart.items.map(it => it.name + it.value + q.chart.unit).join('、')}）`,
    diagnose(q, value) {
      const c = q.chart;
      const bad = c.items.map((it, i) => (value[i] * c.scale === it.value ? '' :
        `${it.name}画了 ${value[i]} 格，表示 ${value[i] * c.scale} ${c.unit}，统计表上是 ${it.value} ${c.unit}`)).filter(Boolean);
      return bad.slice(0, 2).join('；') + (bad.length > 2 ? `；还有 ${bad.length - 2} 个直条也不对。` : '。');
    },
  };

  PK.figures['barchart-single'] = q => svg(singleSvg(q.chart, null, { show: q.chart.show }), 'bc-pic');
  PK.figures['barchart-double'] = q => svg(doubleSvg(q.chart), 'bc-pic');
})();
