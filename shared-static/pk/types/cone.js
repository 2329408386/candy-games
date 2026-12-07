// 圆锥倒沙子 (六年级下册·圆柱和圆锥). One hands-on mode and one figure:
// - "pour" 倒一倒: a cone-shaped container (point down, always full of q.stuff) and a cylinder-shaped container, drawn to
//   the same scale from q.cone / q.cyl ({r} or {S} plus h, in 厘米). "倒一次" empties one cone-full into the cylinder (the
//   level rises by 1/q.n of the cylinder's height, overflow is drawn), "倒回去" takes one back. q.n is the number of pours
//   that fills the cylinder exactly. q.kind "fill" asks only the pours; "cone" also asks the cone's 容积 from q.vcyl
//   (= q.vcyl ÷ n); "cyl" asks the cylinder's 容积 from q.vcone (= q.vcone × n). Value {pours, typed?}.
// - figure "cone-tri": a right triangle with legs q.legs = [axis, other] and the rotation axis dashed along the first leg
//   (vertical when q.lay is "v", horizontal when "h").
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const MAX = 12;
  const PI = 3.14;
  const fix = n => Math.round(n * 10) / 10;
  const radius = s => ('r' in s ? s.r : Math.sqrt(s.S / PI));
  const typedWant = q => (q.kind === 'cone' ? q.vcyl / q.n : q.kind === 'cyl' ? q.vcone * q.n : null);
  const COLORS = { 沙子: ['#e9c27a', '#f6dca6', '#b88a3e'], 米: ['#ecdcae', '#f8efd2', '#a08c5a'], 水: ['#a9d4f2', '#d4eafa', '#5d9fd0'] };
  const baseText = s => ('r' in s ? `底面半径 ${s.r} 厘米` : `底面积 ${s.S} 平方厘米`);

  function scene(q, pours, { fresh = false, done = false } = {}) {
    const [fill, top, edge] = COLORS[q.stuff] || COLORS['沙子'];
    const rc = radius(q.cone), ry = radius(q.cyl);
    const k = Math.min(120 / Math.max(q.cone.h, q.cyl.h), 58 / Math.max(rc, ry));
    const W = 340, base = 26 + Math.max(q.cone.h, q.cyl.h) * k + 18, H = base + 16;
    const e = rx => rx * 0.3;
    let out = '';
    // ---- cone container, point down, full ----
    const cx = 86, cr = rc * k, ctop = base - q.cone.h * k;
    out += `<ellipse cx="${cx}" cy="${fix(base + 4)}" rx="16" ry="4" fill="#d6ddd0"/>`;
    out += `<polygon points="${fix(cx - cr)},${fix(ctop)} ${fix(cx + cr)},${fix(ctop)} ${cx},${fix(base)}" fill="${fill}"/>`;
    out += `<ellipse cx="${cx}" cy="${fix(ctop)}" rx="${fix(cr)}" ry="${fix(e(cr))}" fill="${top}" stroke="${edge}" stroke-width="1.2"/>`;
    out += `<polyline points="${fix(cx - cr)},${fix(ctop)} ${cx},${fix(base)} ${fix(cx + cr)},${fix(ctop)}" fill="none" class="cone-edge"/>`;
    out += `<line x1="${cx}" y1="${fix(ctop)}" x2="${cx}" y2="${fix(base)}" class="cone-dim"/>`;
    out += `<line x1="${cx}" y1="${fix(ctop)}" x2="${fix(cx + cr)}" y2="${fix(ctop)}" class="cone-dim"/>`;
    out += `<text x="${fix(cx + 4)}" y="${fix((ctop + base) / 2 + 4)}" class="cone-letter">h</text>`;
    out += `<text x="${fix(cx + cr / 2)}" y="${fix(ctop - 4)}" text-anchor="middle" class="cone-letter">r</text>`;
    // ---- cylinder container ----
    const yx = 254, yr = ry * k, ytop = base - q.cyl.h * k, yrr = e(yr);
    const full = q.cyl.h * k, level = Math.min(pours / q.n, 1) * full, prev = Math.min(Math.max(pours - 1, 0) / q.n, 1) * full;
    const over = pours > q.n;
    out += `<ellipse cx="${yx}" cy="${fix(base)}" rx="${fix(yr)}" ry="${fix(yrr)}" fill="#eef3ea" stroke="#8a9a90" stroke-width="1.2"/>`;
    if (pours > 0) {
      const grow = fresh ? ' cone-grow' : '';
      const ly = base - level;
      if (fresh && prev > 0) out += `<rect x="${fix(yx - yr)}" y="${fix(base - prev)}" width="${fix(2 * yr)}" height="${fix(prev)}" fill="${fill}"/>`;
      const y0 = fresh ? base - prev : base;
      out += `<path d="M${fix(yx - yr)},${fix(y0)} A${fix(yr)},${fix(yrr)} 0 0 0 ${fix(yx + yr)},${fix(y0)} L${fix(yx + yr)},${fix(ly)} L${fix(yx - yr)},${fix(ly)} Z" fill="${fill}" class="${grow.trim()}"/>`;
      out += `<ellipse cx="${yx}" cy="${fix(ly)}" rx="${fix(yr)}" ry="${fix(yrr)}" fill="${top}" stroke="${edge}" stroke-width="1" class="${fresh ? 'cone-rise' : ''}" style="--dy:${fix(level - prev)}px"/>`;
      if (over) {
        // a heap above the rim and spills down both sides
        const hh = Math.min(26, 8 + (pours - q.n) * 6);
        out += `<path d="M${fix(yx - yr)},${fix(ytop)} Q${yx},${fix(ytop - hh * 2)} ${fix(yx + yr)},${fix(ytop)} Z" fill="${fill}" stroke="#c0392b" stroke-width="1.6"/>`;
        for (const sx of [-1, 1]) out += `<path d="M${fix(yx + sx * yr)},${fix(ytop)} q${sx * 8},6 ${sx * 6},${fix(Math.min(full, 40))}" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round"/>`;
      }
    }
    for (const sx of [-1, 1]) out += `<line x1="${fix(yx + sx * yr)}" y1="${fix(ytop)}" x2="${fix(yx + sx * yr)}" y2="${fix(base)}" class="cone-edge${done ? ' done' : ''}"/>`;
    out += `<path d="M${fix(yx - yr)},${fix(base)} A${fix(yr)},${fix(yrr)} 0 0 0 ${fix(yx + yr)},${fix(base)}" fill="none" class="cone-edge${done ? ' done' : ''}"/>`;
    out += `<ellipse cx="${yx}" cy="${fix(ytop)}" rx="${fix(yr)}" ry="${fix(yrr)}" fill="none" class="cone-edge${done ? ' done' : ''}"/>`;
    out += `<line x1="${fix(yx - yr - 7)}" y1="${fix(ytop)}" x2="${fix(yx - yr - 7)}" y2="${fix(base)}" class="cone-dim"/>`;
    out += `<text x="${fix(yx - yr - 11)}" y="${fix((ytop + base) / 2 + 4)}" text-anchor="end" class="cone-letter">h</text>`;
    out += `<line x1="${yx}" y1="${fix(ytop)}" x2="${fix(yx + yr)}" y2="${fix(ytop)}" class="cone-dim"/>`;
    out += `<text x="${fix(yx + yr / 2)}" y="${fix(ytop - 4)}" text-anchor="middle" class="cone-letter">r</text>`;
    // marks every 1/n of the height on the cylinder's right side, so the pours can be counted
    if (q.n > 1) for (let i = 1; i < q.n; i++) {
      const y = fix(base - (full * i) / q.n);
      out += `<line x1="${fix(yx + yr)}" y1="${y}" x2="${fix(yx + yr + 5)}" y2="${y}" class="cone-tick"/>`;
    }
    if (fresh) out += `<path d="M${fix(cx + cr * 0.6)},${fix(ctop - 6)} Q${fix((cx + yx) / 2)},${fix(Math.min(ctop, ytop) - 40)} ${yx},${fix(ytop - 4)}" class="cone-stream" stroke="${edge}"/>`;
    const label = `圆锥形容器${baseText(q.cone)}、高 ${q.cone.h} 厘米；圆柱形容器${baseText(q.cyl)}、高 ${q.cyl.h} 厘米；已经倒了 ${pours} 次`;
    const vy = Math.floor(Math.min(ctop - e(cr), ytop - yrr) - (fresh ? 46 : 22));
    return `<svg viewBox="0 ${vy} ${W} ${fix(H - vy)}" role="img" aria-label="${label}">${out}</svg>`;
  }

  function captions(q) {
    const row = el('div', 'cone-captions');
    for (const [name, s] of [['圆锥形容器', q.cone], ['圆柱形容器', q.cyl]]) {
      const c = el('div', 'cone-cap');
      c.append(el('b', '', name), el('span', '', baseText(s)), el('span', '', `高 ${s.h} 厘米`));
      row.append(c);
    }
    return row;
  }

  PK.modes.pour = {
    init: () => ({ pours: 0, parts: [''], active: 0, fresh: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-cone');
      wrap.append(el('p', 'prompt', q.prompt));
      const fresh = !ctx.locked && a.fresh && Date.now() - a.fresh < 600;
      const fig = svg(scene(q, a.pours, { fresh, done: ctx.result && a.pours === q.n }), 'cone-fig');
      fig.append(captions(q));
      wrap.append(fig);
      const row = el('div', 'cone-controls');
      const back = button('↩ 倒回去', () => ctx.change(s => { s.pours = Math.max(0, s.pours - 1); s.fresh = 0; }), 'card cone-btn');
      const pour = button('倒一次 ⤵', () => ctx.change(s => { s.pours = Math.min(MAX, s.pours + 1); s.fresh = Date.now(); }), 'card cone-btn cone-pour');
      back.disabled = ctx.locked || a.pours <= 0;
      pour.disabled = ctx.locked || a.pours >= MAX;
      let cls = 'cone-count';
      if (ctx.result) cls += a.pours === q.n ? ' right' : ' wrong';
      row.append(back, el('span', cls, `已倒 ${a.pours} 次`), pour);
      wrap.append(row);
      if (a.pours > q.n && !ctx.result) wrap.append(el('p', 'cone-note cone-warn', '溢出来了！'));
      if (ctx.result) wrap.append(el('p', 'cone-note', `倒 ${q.n} 次正好倒满`));
      if (q.kind !== 'fill') {
        const before = q.kind === 'cone' ? '圆锥形容器的容积是' : '圆柱形容器的容积是';
        wrap.append(PK.numberFields([{ before, answer: String(typedWant(q)), unit: '立方厘米' }], a, ctx));
      }
      return wrap;
    },
    value(q, a) {
      if (!a.pours) return { incomplete: '先点「倒一次」，把圆锥里的东西倒进圆柱。' };
      if (q.kind === 'fill') return { value: { pours: a.pours } };
      if (!a.parts[0]) return { incomplete: '倒好了，再填出容积。' };
      return { value: { pours: a.pours, typed: a.parts[0] } };
    },
    check: (q, v) => !!v && v.pours === q.n && (q.kind === 'fill' || PK.sameNumber(v.typed, typedWant(q))),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v.pours !== 'number') return '';
      const n = q.n, p = v.pours;
      const m = q.explanation.match(/^.*?＝\d+ 次。/), why = m ? m[0] : q.explanation.split('。')[0] + '。';
      if (p !== n && p === 3) return `不是每次都倒 3 次！只有等底等高才倒 3 次。${why}`;
      if (p > n) return `倒多了，溢出来了：倒 ${n} 次就正好满了。${why}`;
      if (p < n) return `还没倒满，圆柱里还空着一截：要倒 ${n} 次。${why}`;
      const t = v.typed, want = typedWant(q);
      if (q.kind === 'cone') {
        if (PK.sameNumber(t, q.vcyl * n)) return `圆锥形容器比圆柱小，要用除法：${q.vcyl}÷${n}＝${want}（立方厘米）。`;
        if (n !== 3 && PK.sameNumber(t, q.vcyl / 3)) return `这里倒了 ${n} 次，不是 3 次：${q.vcyl}÷${n}＝${want}（立方厘米）。`;
        if (PK.sameNumber(t, q.vcyl)) return `那是圆柱形容器的容积。圆锥形容器：${q.vcyl}÷${n}＝${want}（立方厘米）。`;
        return `倒 ${n} 次正好倒满，圆锥形容器的容积＝${q.vcyl}÷${n}＝${want}（立方厘米）。`;
      }
      if (PK.sameNumber(t, q.vcone / n)) return `圆柱形容器比圆锥大，要用乘法：${q.vcone}×${n}＝${want}（立方厘米）。`;
      if (n !== 3 && PK.sameNumber(t, q.vcone * 3)) return `这里倒了 ${n} 次，不是 3 次：${q.vcone}×${n}＝${want}（立方厘米）。`;
      if (PK.sameNumber(t, q.vcone)) return `那是圆锥形容器的容积。圆柱形容器：${q.vcone}×${n}＝${want}（立方厘米）。`;
      return `倒 ${n} 次正好倒满，圆柱形容器的容积＝${q.vcone}×${n}＝${want}（立方厘米）。`;
    },
  };

  // ---------- figure: right triangle and its rotation axis ----------
  PK.figures['cone-tri'] = q => {
    const [a, b] = q.legs;
    const vert = q.lay !== 'h';
    // axis leg along the axis direction; the other leg perpendicular to it
    const k = Math.min(120 / (vert ? a : b), 200 / (vert ? b : a));
    let out = '', w, h;
    if (vert) {
      const x0 = 70, top = 30, bot = top + a * k, right = x0 + b * k;
      w = right + 70; h = bot + 30;
      out += `<line x1="${x0}" y1="10" x2="${x0}" y2="${fix(bot + 18)}" class="cone-axis"/>`;
      out += `<polygon points="${x0},${top} ${x0},${fix(bot)} ${fix(right)},${fix(bot)}" class="cone-tri"/>`;
      out += `<polyline points="${x0},${fix(bot - 12)} ${x0 + 12},${fix(bot - 12)} ${x0 + 12},${fix(bot)}" fill="none" class="cone-right"/>`;
      out += `<text x="${x0 - 8}" y="${fix((top + bot) / 2 + 5)}" text-anchor="end" class="cone-len">${a} 厘米</text>`;
      out += `<text x="${fix((x0 + right) / 2)}" y="${fix(bot + 22)}" text-anchor="middle" class="cone-len">${b} 厘米</text>`;
      out += `<path d="M${x0 - 22},18 A22,7 0 1 0 ${x0 + 22},18" class="cone-turn"/><polygon points="${x0 + 22},12 ${x0 + 27},21 ${x0 + 17},21" class="cone-turnhead"/>`;
    } else {
      const left = 72, y0 = 40 + b * k, right = left + a * k, top = y0 - b * k;
      w = right + 40; h = y0 + 40;
      out += `<line x1="10" y1="${fix(y0)}" x2="${fix(right + 24)}" y2="${fix(y0)}" class="cone-axis"/>`;
      out += `<polygon points="${left},${fix(y0)} ${fix(right)},${fix(y0)} ${left},${fix(top)}" class="cone-tri"/>`;
      out += `<polyline points="${left},${fix(y0 - 12)} ${left + 12},${fix(y0 - 12)} ${left + 12},${fix(y0)}" fill="none" class="cone-right"/>`;
      out += `<text x="${fix((left + right) / 2)}" y="${fix(y0 + 22)}" text-anchor="middle" class="cone-len">${a} 厘米</text>`;
      out += `<text x="${left - 6}" y="${fix((top + y0) / 2 + 5)}" text-anchor="end" class="cone-len">${b} 厘米</text>`;
      const ax = fix(right + 14);
      out += `<path d="M${ax},${fix(y0 - 22)} A7,22 0 1 1 ${ax},${fix(y0 + 22)}" class="cone-turn"/><polygon points="${fix(ax - 6)},${fix(y0 + 22)} ${fix(ax + 3)},${fix(y0 + 17)} ${fix(ax + 3)},${fix(y0 + 27)}" class="cone-turnhead"/>`;
      w = Math.max(w, right + 40);
    }
    const label = `直角三角形，两条直角边 ${a} 厘米和 ${b} 厘米，虚线是旋转轴，沿 ${a} 厘米的直角边`;
    const box = svg(`<svg viewBox="0 0 ${fix(w)} ${fix(h)}" role="img" aria-label="${label}">${out}</svg>`, 'cone-fig cone-trifig');
    box.append(el('p', 'cone-caption', `虚线是旋转轴（沿 ${a} 厘米的直角边）`));
    return box;
  };
})();
