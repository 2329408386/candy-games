// 扇形统计图 (六年级上册·数据的表示和分析：扇形统计图). The circle starts at 12 o'clock and runs clockwise.
// Mode "piechartpaint" 拼扇形: the circle is cut into q.slices equal 小格 (20 × 5% or 10 × 10%). q.parts [{name, pct,
// n?}] are the parts; q.kind "pct" gives their percentages, q.kind "count" gives the numbers (n, with q.total and q.unit)
// so the child first works out each percentage. The child picks a colour pen (one per part) and taps 小格 to paint them,
// tapping a 小格 already in that colour clears it. Value {cells: [part index or -1 per 小格]}. Right when every part has
// exactly pct ÷ (100 ÷ slices) 小格 and no 小格 is left white (where the painted 小格 lie is not graded).
// Mode "piechartpick" 找扇形: q.pie.parts drawn as numbered sectors ①②③… without names or percentages; q.ask
// {kind: "pct", pct} or {kind: "angle", deg}; tap the sector. Value: the sector index; right when it is q.answer.
// Figure "piechart-pie": q.pie {title, parts [{name, pct}], hide (index whose percentage shows as “?”)} with
// name and percentage in every sector.
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const S = 240, C = 120, RAD = 104;
  const INK = '#3c4f47';
  const COLORS = ['#ef8a62', '#67a9cf', '#93c572', '#f2c14e', '#b48fd0'];
  const fix = n => Math.round(n * 100) / 100;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const MARKS = '①②③④⑤';

  // point on the circle at fraction f of a turn (0 = 12 o'clock, clockwise), radius r
  const at = (f, r) => [fix(C + r * Math.sin(2 * Math.PI * f)), fix(C - r * Math.cos(2 * Math.PI * f))];
  function wedge(f0, f1, r = RAD) {
    if (f1 - f0 >= 0.9999) return `M${C} ${C - r}A${r} ${r} 0 1 1 ${C - 0.01} ${C - r}Z`;
    const [x0, y0] = at(f0, r), [x1, y1] = at(f1, r);
    return `M${C} ${C}L${x0} ${y0}A${r} ${r} 0 ${f1 - f0 > 0.5 ? 1 : 0} 1 ${x1} ${y1}Z`;
  }
  const spans = parts => {
    let f = 0;
    return parts.map(p => { const s = [f, f + p.pct / 100]; f += p.pct / 100; return s; });
  };
  const text = (x, y, t, size, weight = 700) =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="${weight}" fill="${INK}">${esc(t)}</text>`;

  // the figure: every sector with its name and percentage (hide → “?”)
  function pieSvg(pie) {
    let out = '';
    spans(pie.parts).forEach(([f0, f1], i) => {
      out += `<path d="${wedge(f0, f1)}" fill="${COLORS[i % COLORS.length]}" stroke="white" stroke-width="2"/>`;
    });
    spans(pie.parts).forEach(([f0, f1], i) => {
      const p = pie.parts[i], small = p.pct < 15;
      const [x, y] = at((f0 + f1) / 2, RAD * (small ? 0.68 : 0.6));
      out += text(x, fix(y - 2), p.name, small ? 11 : 13, 600) + text(x, fix(y + (small ? 11 : 14)), i === pie.hide ? '?' : p.pct + '%', small ? 11 : 13.5);
    });
    return `<svg viewBox="0 0 ${S} ${S}" role="img" aria-label="${esc(pie.title || '扇形统计图')}">${out}</svg>`;
  }
  const titled = (title, node) => {
    const box = el('div', 'piechart-figure');
    if (title) box.append(el('p', 'piechart-title', title));
    box.append(node);
    return box;
  };

  // ---- 拼扇形 ----
  const step = q => 100 / q.slices;
  const target = q => q.parts.map(p => Math.round(p.pct / step(q)));
  const counts = (q, cells) => q.parts.map((_, i) => cells.filter(c => c === i).length);

  function dataBox(q) {
    const t = el('table', 'piechart-table');
    const head = el('tr'), body = el('tr');
    head.append(el('th', '', '项目'));
    body.append(el('th', '', q.kind === 'count' ? q.unitName : '占总数的'));
    q.parts.forEach(p => {
      head.append(el('td', '', p.name));
      body.append(el('td', '', q.kind === 'count' ? String(p.n) : p.pct + '%'));
    });
    if (q.kind === 'count') { head.append(el('td', 'piechart-sum', '合计')); body.append(el('td', 'piechart-sum', String(q.total))); }
    t.append(head, body);
    const box = el('div', 'piechart-table-wrap');
    box.append(el('p', 'piechart-caption', q.title), t);
    return box;
  }

  PK.modes.piechartpaint = {
    init: q => ({ cells: Array(q.slices).fill(-1), pen: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-piechart');
      wrap.append(el('p', 'prompt', q.prompt), dataBox(q));
      const have = counts(q, a.cells), want = target(q);
      const pens = el('div', 'piechart-pens');
      q.parts.forEach((p, i) => {
        let cls = 'piechart-pen' + (a.pen === i && !ctx.locked ? ' on' : '');
        if (ctx.result) cls += have[i] === want[i] ? ' right' : ' wrong';
        const b = button('', () => ctx.change(s => (s.pen = i)), cls);
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `用${p.name}的颜色涂，已涂 ${have[i]} 格`);
        const sw = el('span', 'piechart-swatch');
        sw.style.background = COLORS[i % COLORS.length];
        b.append(sw, el('span', 'piechart-pen-name', p.name), el('span', 'piechart-pen-count', `${have[i]} 格 ${have[i] * step(q)}%`));
        if (ctx.result && have[i] !== want[i]) b.append(el('span', 'piechart-pen-want', `应涂 ${want[i]} 格`));
        pens.append(b);
      });
      wrap.append(pens);
      let out = '';
      for (let k = 0; k < q.slices; k++) {
        const c = a.cells[k];
        const fill = c < 0 ? (ctx.result ? '#fbe9e7' : 'white') : COLORS[c % COLORS.length];
        out += `<path data-cell="${k}" d="${wedge(k / q.slices, (k + 1) / q.slices)}" fill="${fill}" stroke="${c < 0 ? '#b9c6b4' : 'white'}" stroke-width="1.4"${ctx.locked ? '' : ' style="cursor:pointer"'}/>`;
      }
      out += `<circle cx="${C}" cy="${C}" r="${RAD}" fill="none" stroke="${INK}" stroke-width="1.6"/><circle cx="${C}" cy="${C}" r="2.5" fill="${INK}"/>`;
      const pic = svg(`<svg viewBox="0 0 ${S} ${S}" role="img" aria-label="分成 ${q.slices} 小格的圆">${out}</svg>`, 'piechart-pic');
      if (!ctx.locked) {
        pic.querySelectorAll('[data-cell]').forEach(p => p.addEventListener('click', () => ctx.change(s => {
          const k = Number(p.dataset.cell);
          s.cells[k] = s.cells[k] === s.pen ? -1 : s.pen;
        })));
      }
      wrap.append(pic);
      const left = a.cells.filter(c => c < 0).length;
      wrap.append(el('p', 'piechart-hint', `每小格是 ${step(q)}%。` + (left ? `还有 ${left} 小格没涂。` : '整个圆都涂满了。')));
      if (!ctx.locked) {
        const tools = el('div', 'piechart-tools');
        const clear = button('全部擦掉', () => ctx.change(s => (s.cells = s.cells.map(() => -1))), 'piechart-tool');
        clear.disabled = !a.cells.some(c => c >= 0);
        tools.append(clear);
        wrap.append(tools);
      }
      return wrap;
    },
    value: (q, a) => (a.cells.some(c => c >= 0) ? { value: { cells: [...a.cells] } } : { incomplete: '先选一种颜色，再点圆里的小格涂色。' }),
    check(q, v) {
      if (!v || !Array.isArray(v.cells) || v.cells.length !== q.slices || v.cells.some(c => c < 0)) return false;
      const have = counts(q, v.cells), want = target(q);
      return have.every((n, i) => n === want[i]);
    },
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.parts.map(p => p.name + (q.kind === 'count' ? p.n : p.pct + '%')).join('、')}${q.kind === 'count' ? '，合计 ' + q.total : ''}）`,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.cells)) return '';
      const have = counts(q, v.cells), want = target(q), st = step(q);
      const i = have.findIndex((n, k) => n !== want[k]);
      if (i >= 0) {
        const p = q.parts[i];
        if (q.kind === 'count' && have[i] === p.n && p.n !== want[i]) {
          return `${p.name} ${p.n}${q.unit}不是 ${p.n} 格：先算 ${p.n}÷${q.total}＝${p.pct}%，每小格是 ${st}%，要涂 ${p.pct}÷${st}＝${want[i]} 格。`;
        }
        if (have[i] === p.pct) return `${p.pct}% 不是 ${p.pct} 格：每小格是 ${st}%，${p.name}要涂 ${p.pct}÷${st}＝${want[i]} 格。`;
        const how = q.kind === 'count' ? `${p.n}÷${q.total}＝${p.pct}%，` : '';
        return `${p.name}：${how}每小格是 ${st}%，要涂 ${p.pct}÷${st}＝${want[i]} 格；你涂了 ${have[i]} 格（${have[i] * st}%）。`;
      }
      const left = v.cells.filter(c => c < 0).length;
      if (left) return `还有 ${left} 小格没涂。各部分合起来是整个圆，百分比加起来是 100%，每一格都要涂上颜色。`;
      return '';
    },
  };

  // ---- 找扇形 ----
  const askText = ask => (ask.kind === 'angle' ? `圆心角是 ${ask.deg}°` : `占 ${ask.pct}%`);
  PK.modes.piechartpick = {
    init: () => ({ pick: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-piechart');
      wrap.append(el('p', 'prompt', q.prompt));
      let out = '';
      const sp = spans(q.pie.parts);
      sp.forEach(([f0, f1], i) => {
        const picked = a.pick === i, right = ctx.result && i === q.answer;
        const [dx, dy] = picked || right ? at((f0 + f1) / 2, 8).map((v, k) => fix(v - C)) : [0, 0];
        const stroke = right ? '#2f7d4f' : picked ? (ctx.result ? '#c0392b' : '#c27a10') : 'white';
        out += `<path data-sector="${i}" d="${wedge(f0, f1)}" transform="translate(${dx} ${dy})" fill="${COLORS[i % COLORS.length]}" stroke="${stroke}" stroke-width="${picked || right ? 4 : 2}" stroke-linejoin="round"${ctx.locked ? '' : ' style="cursor:pointer"'}/>`;
      });
      sp.forEach(([f0, f1], i) => {
        const picked = a.pick === i, right = ctx.result && i === q.answer;
        const [ox, oy] = picked || right ? at((f0 + f1) / 2, 8).map(v => v - C) : [0, 0];
        const [x, y] = at((f0 + f1) / 2, RAD * 0.6);
        out += text(fix(x + ox), fix(y + oy + (ctx.result ? -2 : 6)), MARKS[i], 18);
        if (ctx.result) out += text(fix(x + ox), fix(y + oy + 15), q.pie.parts[i].pct + '%', 12.5);
      });
      const pic = svg(`<svg viewBox="-10 -10 ${S + 20} ${S + 20}" role="img" aria-label="扇形统计图，扇形编号 ${MARKS.slice(0, sp.length)}">${out}</svg>`, 'piechart-pic');
      if (!ctx.locked) pic.querySelectorAll('[data-sector]').forEach(p => p.addEventListener('click', () => ctx.change(s => (s.pick = s.pick === Number(p.dataset.sector) ? null : Number(p.dataset.sector)))));
      wrap.append(titled(q.pie.title, pic));
      wrap.append(el('p', 'piechart-hint' + (a.pick != null ? ' picked' : ''), a.pick == null ? '点一点，选出那个扇形。' : `选的是扇形${MARKS[a.pick]}`));
      return wrap;
    },
    value: (q, a) => (a.pick == null ? { incomplete: '先点出一个扇形，再提交。' } : { value: a.pick }),
    check: (q, v) => v === q.answer,
    solution: q => q.answerText,
    describe: q => `${q.prompt}（扇形 ${q.pie.parts.map((p, i) => MARKS[i] + p.pct + '%').join('、')}）`,
    diagnose(q, v) {
      const parts = q.pie.parts;
      if (typeof v !== 'number' || !parts[v]) return '';
      const got = parts[v].pct, want = parts[q.answer].pct;
      const feel = pct => (pct === 50 ? '正好是半个圆' : pct === 25 ? '正好是四分之一个圆，尖上是一个直角' : pct === 10 ? '只有圆的十分之一，很窄'
        : pct > 50 ? '比半个圆还大' : pct > 25 ? '比直角大、比半圆小' : '比直角还小');
      const ask = askText(q.ask) + (q.ask.kind === 'angle' ? `，${q.ask.deg}°÷360°＝${want}%` : '');
      return `扇形${MARKS[v]}占 ${got}%，${feel(got)}。要找的扇形${ask}，${feel(want)}。你选的扇形${got > want ? '大' : '小'}了。`;
    },
  };

  PK.figures['piechart-pie'] = q => titled(q.pie.title, svg(pieSvg(q.pie), 'piechart-pic'));
})();
