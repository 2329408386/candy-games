// 平均数和条形图 (四年级下册·平均数和条形统计图). Mode "levelup" 移多补少: columns of blocks (q.values, q.names). Tap a
// column to lift its top block, then tap another column to drop it there; 撤销 takes the last move back. When the columns
// are level the child types the average. Right only when every column holds q.answer blocks AND the typed number is
// q.answer (the moves themselves are not graded). Value {cols, typed}.
// Figure "average-chart": a 复式条形统计图 (q.chart: title, series [2], axis, unit, scale, cells, items [{name, a, b}],
// horiz for 横向, base for a broken axis that starts at 0 and jumps to base, show for numbers on the bars).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const COLORS = ['#e48a8a', '#f0a65a', '#7cbf7c', '#79a7d8', '#b48fd0'];
  const SERIES = ['#3d6ea6', '#e8913a']; // 深蓝色, 橙色: the bank's 图例 questions name these colours
  const INK = '#3c4f47', GRID = '#d9dfd2';
  const STEP = 2.25; // rem per block (2rem block + 0.25rem gap)

  const total = q => q.values.reduce((s, v) => s + v, 0);
  const level = cols => cols.every(v => v === cols[0]);

  PK.modes.levelup = {
    init: q => ({ cols: [...q.values], pick: null, moves: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-average');
      wrap.append(el('p', 'prompt', q.prompt));
      const top = Math.max(...q.values) + 1;
      const board = el('div', 'average-board');
      const stage = el('div', 'average-stage');
      stage.style.height = `${top * STEP}rem`;
      const pick = ctx.locked ? null : a.pick;
      a.cols.forEach((n, i) => {
        const col = button('', () => ctx.change(s => {
          if (s.pick === null) { if (s.cols[i] > 0) s.pick = i; return; }
          if (s.pick !== i) { s.cols[s.pick]--; s.cols[i]++; s.moves.push([s.pick, i]); }
          s.pick = null;
        }), 'average-col' + (pick === i ? ' picked' : '') + (pick !== null && pick !== i ? ' target' : ''));
        col.style.setProperty('--c', COLORS[i % COLORS.length]);
        col.disabled = ctx.locked;
        col.setAttribute('aria-label', `${q.names[i]}，${n} ${q.unit}` + (a.pick === null ? '，点一下拿起最上面一块' : a.pick === i ? '，点一下放回去' : '，点一下放到这里'));
        const stack = el('span', 'average-stack');
        for (let k = 0; k < n; k++) {
          const b = el('span', 'average-block' + (pick === i && k === n - 1 ? ' up' : ''), q.emoji);
          stack.append(b);
        }
        col.append(stack);
        stage.append(col);
      });
      if (ctx.result) {
        const line = el('div', 'average-line');
        line.style.bottom = `${q.answer * STEP - 0.125}rem`;
        stage.append(line);
      }
      board.append(stage);
      const names = el('div', 'average-names');
      a.cols.forEach((n, i) => {
        const tag = el('span', 'average-name');
        tag.append(el('b', '', `${n}`), el('span', '', q.names[i]));
        names.append(tag);
      });
      board.append(names);
      wrap.append(board);
      const say = pick !== null ? `再点另一列，把${q.names[a.pick]}的一${q.unit}放过去（点原来那列就放回）。`
        : level(a.cols) ? `一样高了！每人 ${a.cols[0]} ${q.unit}。` : '点高的一列，拿起最上面的一块。';
      if (ctx.result) wrap.append(el('p', 'average-say done', `绿色虚线就是平均数：每人 ${q.answer} ${q.unit}。`));
      else wrap.append(el('p', 'average-say' + (level(a.cols) && pick === null ? ' done' : ''), say));
      if (!ctx.locked) {
        const tools = el('div', 'average-tools');
        const undo = button('↶ 撤销一步', () => ctx.change(s => {
          s.pick = null;
          const m = s.moves.pop();
          if (m) { s.cols[m[0]]++; s.cols[m[1]]--; }
        }), 'average-tool');
        undo.disabled = !a.moves.length;
        const reset = button('重新摆', () => ctx.change(s => { s.cols = [...q.values]; s.moves = []; s.pick = null; }), 'average-tool');
        reset.disabled = !a.moves.length;
        tools.append(undo, reset);
        wrap.append(tools);
      }
      wrap.append(PK.numberFields([{ before: '平均每人', answer: String(q.answer), unit: q.unit }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.moves.length) return { incomplete: '先移一移：点高的一列，再点矮的一列。' };
      if (!a.parts[0]) return { incomplete: '移好了，再把平均数填在下面。' };
      return { value: { cols: [...a.cols], typed: a.parts[0] } };
    },
    check: (q, v) => !!v && Array.isArray(v.cols) && v.cols.length === q.values.length &&
      v.cols.every(n => n === q.answer) && PK.sameNumber(v.typed, q.answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.cols)) return '';
      const n = q.values.length, sum = total(q);
      if (!level(v.cols)) return `还没有一样高：再从高的移给矮的。总数 ${sum}÷${n}＝${q.answer}，每列应该是 ${q.answer} 个。`;
      if (PK.sameNumber(v.typed, q.answer)) return '';
      if (PK.sameNumber(v.typed, sum)) return `${sum} 是总数，还要除以份数：${sum}÷${n}＝${q.answer}。`;
      return `移好后每列是 ${q.answer} 个，平均数就是 ${q.answer}（总数÷份数＝${sum}÷${n}）。`;
    },
  };

  // ---- figure: 复式条形统计图 ----
  const fix = n => Math.round(n * 10) / 10;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const tickValue = (c, k) => (c.base ? (k ? c.base + (k - 1) * c.scale : 0) : k * c.scale);
  const cellsOf = (c, v) => (c.base ? (v <= 0 ? 0 : 1 + (v - c.base) / c.scale) : v / c.scale);

  function legend(c, x0, y) {
    return c.series.map((s, j) => {
      const x = x0 + j * 86;
      return `<rect x="${x}" y="${y}" width="14" height="11" fill="${SERIES[j]}" stroke="${INK}" stroke-width="0.6"/>` +
        `<text x="${x + 18}" y="${y + 10}" font-size="12" fill="${INK}">${esc(s)}</text>`;
    }).join('');
  }

  function vertical(c) {
    const W = 340, H = 300, L = 44, R = 30, T = 60, B = 34, PH = H - T - B, PW = W - L - R;
    const cellH = PH / c.cells, cw = PW / c.items.length;
    let out = `<text x="${W / 2}" y="16" text-anchor="middle" font-size="14" font-weight="700" fill="${INK}">${esc(c.title)}</text>`;
    out += legend(c, W - 190, 26);
    out += `<text x="4" y="${T - 12}" font-size="12" fill="${INK}">${esc(c.axis)}（${esc(c.unit)}）</text>`;
    for (let k = 0; k <= c.cells; k++) {
      const y = fix(T + PH - k * cellH);
      if (k) out += `<path d="M${L} ${y}H${L + PW}" stroke="${GRID}" stroke-dasharray="3 3"/>`;
      out += `<text x="${L - 5}" y="${y + 4}" text-anchor="end" font-size="12" fill="${INK}">${tickValue(c, k)}</text>`;
    }
    c.items.forEach((it, i) => {
      const w = cw * 0.3, x = L + cw * i + cw * 0.2;
      [it.a, it.b].forEach((v, j) => {
        const h = cellsOf(c, v) * cellH, bx = x + j * w, y = T + PH - h;
        out += `<rect x="${fix(bx)}" y="${fix(y)}" width="${fix(w)}" height="${fix(h)}" fill="${SERIES[j]}" stroke="${INK}" stroke-width="0.8"/>`;
        if (c.show) out += `<text x="${fix(bx + w / 2)}" y="${fix(y - 4)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${INK}">${v}</text>`;
      });
      out += `<text x="${fix(L + cw * (i + 0.5))}" y="${T + PH + 18}" text-anchor="middle" font-size="${it.name.length > 3 ? 11.5 : 13}" fill="${INK}">${esc(it.name)}</text>`;
    });
    out += `<path d="M${L} ${T - 6}V${T + PH}H${L + PW + 8}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    if (c.base) { // 闪电线: the axis is broken between 0 and base
      const y = T + PH - cellH * 0.5;
      out += `<path d="M${L - 6} ${fix(y + 6)}L${L + 6} ${fix(y + 1)}L${L - 6} ${fix(y - 1)}L${L + 6} ${fix(y - 6)}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}，纵向复式条形统计图，每格代表${c.scale}${esc(c.unit)}">${out}</svg>`;
  }

  function horizontal(c) {
    const W = 340, L = 62, R = 24, T = 46, B = 40, band = 46;
    const H = T + B + band * c.items.length, PH = band * c.items.length, PW = W - L - R;
    const cellW = PW / c.cells;
    let out = `<text x="${W / 2}" y="16" text-anchor="middle" font-size="14" font-weight="700" fill="${INK}">${esc(c.title)}</text>`;
    out += legend(c, W - 190, 24);
    for (let k = 0; k <= c.cells; k++) {
      const x = fix(L + k * cellW);
      if (k) out += `<path d="M${x} ${T}V${T + PH}" stroke="${GRID}" stroke-dasharray="3 3"/>`;
      out += `<text x="${x}" y="${T + PH + 16}" text-anchor="middle" font-size="11.5" fill="${INK}">${tickValue(c, k)}</text>`;
    }
    out += `<text x="${W - 4}" y="${T + PH + 34}" text-anchor="end" font-size="12" fill="${INK}">${esc(c.axis)}（${esc(c.unit)}）</text>`;
    c.items.forEach((it, i) => {
      const h = band * 0.3, y0 = T + band * i + band * 0.2;
      [it.a, it.b].forEach((v, j) => {
        const w = cellsOf(c, v) * cellW, y = y0 + j * h;
        out += `<rect x="${L}" y="${fix(y)}" width="${fix(w)}" height="${fix(h)}" fill="${SERIES[j]}" stroke="${INK}" stroke-width="0.8"/>`;
        if (c.show) out += `<text x="${fix(L + w + 4)}" y="${fix(y + h - 2)}" font-size="11.5" font-weight="700" fill="${INK}">${v}</text>`;
      });
      out += `<text x="${L - 6}" y="${fix(T + band * (i + 0.5) + 4)}" text-anchor="end" font-size="12.5" fill="${INK}">${esc(it.name)}</text>`;
    });
    out += `<path d="M${L} ${T - 6}V${T + PH}H${L + PW + 8}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}，横向复式条形统计图，每格代表${c.scale}${esc(c.unit)}">${out}</svg>`;
  }

  PK.figures['average-chart'] = q => svg(q.chart.horiz ? horizontal(q.chart) : vertical(q.chart), 'average-chart');
})();
