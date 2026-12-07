// 圆柱小工厂 (六年级下册·圆柱和圆锥). π 取 3.14.
// Hands-on mode "unroll" 展开圆柱: a cylinder with its 底面半径 (q.given "r") or 直径 ("d", q.value) and 高 q.h written on it.
//   The child taps ✂ 沿高剪开 first; the side then opens up beside the cylinder as a rectangle (with the base circles
//   when q.ask is "total" 表面积 or "open" 无盖, one circle). Three number boxes: 长方形的长, 宽, and the area asked for;
//   the rectangle is redrawn from the typed 长 and 宽 as they are typed. Right when 长 is the base circumference q.C and
//   宽 is q.h (either order) and the area is q.area. Value [长, 宽, 面积].
// Figure "cylinder-shape" draws the same labelled cylinder for fill questions (q.shape {given, value, h}).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const fix = n => Math.round(n * 10) / 10;
  const r2 = n => Math.round(n * 100) / 100;
  const radius = s => (s.given === 'd' ? s.value / 2 : s.value);
  const ASK = { side: '侧面积', total: '表面积', open: '表面积' };

  // The cylinder, drawn inside a box `w` wide starting at x0. Returns {out, width}.
  function cylinder(s, { x0 = 0, cut = false, top = 34 } = {}) {
    const r = radius(s), h = s.h;
    const k = Math.min(50 / r, 130 / h);
    const rx = Math.max(20, r * k), H = Math.max(36, h * k), ry = rx * 0.3;
    const cx = x0 + 70, yt = top, yb = top + H;
    let out = '';
    // side, bottom (front half solid, back half dashed), top
    out += `<path d="M${fix(cx - rx)},${fix(yt)} L${fix(cx - rx)},${fix(yb)} A${fix(rx)},${fix(ry)} 0 0 0 ${fix(cx + rx)},${fix(yb)} L${fix(cx + rx)},${fix(yt)} Z" class="cylinder-side"/>`;
    out += `<path d="M${fix(cx - rx)},${fix(yb)} A${fix(rx)},${fix(ry)} 0 0 1 ${fix(cx + rx)},${fix(yb)}" class="cylinder-hidden"/>`;
    out += `<ellipse cx="${fix(cx)}" cy="${fix(yt)}" rx="${fix(rx)}" ry="${fix(ry)}" class="cylinder-top"/>`;
    // radius or diameter on the top
    out += `<circle cx="${fix(cx)}" cy="${fix(yt)}" r="2.2" class="cylinder-dot"/>`;
    const x1 = s.given === 'd' ? cx - rx : cx;
    out += `<line x1="${fix(x1)}" y1="${fix(yt)}" x2="${fix(cx + rx)}" y2="${fix(yt)}" class="cylinder-measure"/>`;
    out += `<text x="${fix(s.given === 'd' ? cx : cx + rx / 2)}" y="${fix(yt - ry - 7)}" text-anchor="middle" class="cylinder-label">${s.given === 'd' ? 'd' : 'r'}＝${s.value}</text>`;
    // height on the right
    const hx = cx + rx + 12;
    out += `<line x1="${fix(hx)}" y1="${fix(yt)}" x2="${fix(hx)}" y2="${fix(yb)}" class="cylinder-measure"/>`;
    for (const y of [yt, yb]) out += `<line x1="${fix(hx - 4)}" y1="${fix(y)}" x2="${fix(hx + 4)}" y2="${fix(y)}" class="cylinder-measure"/>`;
    out += `<text x="${fix(hx + 6)}" y="${fix((yt + yb) / 2 + 5)}" class="cylinder-label">h＝${h}</text>`;
    if (cut) {
      const x = cx - rx * 0.35, dy = ry * 0.937;
      out += `<line x1="${fix(x)}" y1="${fix(yt + dy)}" x2="${fix(x)}" y2="${fix(yb + dy)}" class="cylinder-cut"/>`;
      out += `<text x="${fix(x)}" y="${fix(yb + dy + 18)}" text-anchor="middle" font-size="15">✂</text>`;
    }
    return { out, bottom: yb + ry + (cut ? 22 : 6) };
  }

  PK.figures['cylinder-shape'] = q => {
    const s = q.shape;
    const { out, bottom } = cylinder(s);
    const label = `圆柱：${s.given === 'd' ? '底面直径' : '底面半径'} ${s.value} 厘米，高 ${s.h} 厘米`;
    const box = el('div', 'cylinder-fig cylinder-fig-small');
    box.append(svg(`<svg viewBox="0 0 196 ${fix(bottom + 4)}" role="img" aria-label="${label}">${out}</svg>`), el('p', 'cylinder-caption', '（单位：厘米）'));
    return box;
  };

  const numOr = t => (/^\d+(\.\d+)?$/.test(String(t)) && Number(t) > 0 ? Number(t) : null);

  // The opened-up side (and base circles), drawn from the typed 长 × 宽 when both are numbers, else from the real sizes.
  function net(q, a, x0) {
    const C = Number(q.C), h = q.h, r = radius(q);
    const L = numOr(a.parts[0]), W = numOr(a.parts[1]);
    const len = L && W ? L : C, wid = L && W ? W : h;
    const circles = q.ask === 'total' ? 2 : q.ask === 'open' ? 1 : 0;
    const boxW = 190, boxH = 200;
    const s = Math.min(boxW / len, (boxH - 30) / (wid + circles * 2 * r));
    const w = Math.max(88, len * s), hh = Math.max(44, wid * s), cr = Math.max(8, r * s);
    const x = x0 + (boxW - w) / 2;
    const y = 30 + (circles === 2 ? 2 * cr : 0);
    let out = '';
    out += `<rect x="${fix(x)}" y="${fix(y)}" width="${fix(w)}" height="${fix(hh)}" class="cylinder-net"/>`;
    const cxc = x + Math.min(w / 2, Math.max(cr, w * 0.3));
    if (circles === 2) out += `<circle cx="${fix(cxc)}" cy="${fix(y - cr)}" r="${fix(cr)}" class="cylinder-base"/>`;
    if (circles) out += `<circle cx="${fix(cxc)}" cy="${fix(y + hh + cr)}" r="${fix(cr)}" class="cylinder-base"/>`;
    const tl = L && W ? `长 ${a.parts[0]}` : '长 ？';
    const tw = L && W ? `宽 ${a.parts[1]}` : '宽 ？';
    out += `<text x="${fix(x + w / 2)}" y="${fix(y + hh / 2 - 3)}" text-anchor="middle" class="cylinder-label">${tl}</text>`;
    out += `<text x="${fix(x + w / 2)}" y="${fix(y + hh / 2 + 15)}" text-anchor="middle" class="cylinder-label">${tw}</text>`;
    out += `<text x="${fix(x0 + boxW / 2)}" y="17" text-anchor="middle" class="cylinder-small">展开图</text>`;
    return { out, bottom: y + hh + (circles ? 2 * cr : 0) + 8 };
  }

  function stage(q, a) {
    const c = cylinder(q, { cut: a.cut });
    let out = c.out, bottom = c.bottom;
    if (a.cut) {
      const n = net(q, a, 182);
      out += n.out;
      bottom = Math.max(bottom, n.bottom);
    } else {
      out += `<text x="276" y="${fix(bottom / 2)}" text-anchor="middle" class="cylinder-small">先沿高剪开</text>`;
      out += `<text x="276" y="${fix(bottom / 2 + 22)}" text-anchor="middle" font-size="22">✂</text>`;
    }
    const label = `圆柱：${q.given === 'd' ? '底面直径' : '底面半径'} ${q.value} 厘米，高 ${q.h} 厘米${a.cut ? '，已沿高剪开' : ''}`;
    return `<svg viewBox="0 0 380 ${fix(bottom + 4)}" role="img" aria-label="${label}">${out}</svg>`;
  }

  const lensRight = (q, v) => {
    const C = Number(q.C);
    return (PK.sameNumber(v[0], C) && PK.sameNumber(v[1], q.h)) || (PK.sameNumber(v[0], q.h) && PK.sameNumber(v[1], C));
  };

  PK.modes.unroll = {
    init: () => ({ cut: false, parts: ['', '', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-cylinder');
      wrap.append(el('p', 'prompt', q.prompt));
      const fig = el('div', 'cylinder-fig');
      fig.append(svg(stage(q, a)), el('p', 'cylinder-caption', '（单位：厘米）'));
      wrap.append(fig);
      if (!a.cut) {
        const b = button('✂ 沿高剪开', () => ctx.change(s => (s.cut = true)), 'card cylinder-cutbtn');
        b.disabled = ctx.locked;
        const row = el('div', 'cylinder-row');
        row.append(b);
        wrap.append(row);
        return wrap;
      }
      // when 长 and 宽 were typed the other way round, colour them against that order
      const swapped = ctx.result && PK.sameNumber(a.parts[0], q.h) && PK.sameNumber(a.parts[1], Number(q.C));
      const fields = [
        { before: '长方形的长', answer: swapped ? String(q.h) : q.C, unit: '厘米' },
        { before: '宽', answer: swapped ? q.C : String(q.h), unit: '厘米' },
        { before: q.ask === 'open' ? '至少要用' : ASK[q.ask] + '是', answer: q.area, unit: '平方厘米' },
      ];
      wrap.append(PK.numberFields(fields, a, ctx, { decimal: true }));
      return wrap;
    },
    value(q, a) {
      if (!a.cut) return { incomplete: '先点“✂ 沿高剪开”，把圆柱的侧面展开。' };
      if (!a.parts[0] || !a.parts[1]) return { incomplete: '先填出展开后长方形的长和宽。' };
      if (!a.parts[2]) return { incomplete: `再算出${ASK[q.ask]}。` };
      return { value: [...a.parts] };
    },
    check: (q, v) => Array.isArray(v) && v.length === 3 && lensRight(q, v) && PK.sameNumber(v[2], q.area),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const C = Number(q.C), h = q.h, r = radius(q), d = 2 * r;
      const side = r2(C * h), base = r2(3.14 * r * r), area = Number(q.area);
      const cstep = q.given === 'd' ? `3.14×${q.value}` : `2×3.14×${q.value}`;
      if (!lensRight(q, v)) {
        const lenTyped = PK.sameNumber(v[1], h) ? v[0] : PK.sameNumber(v[0], h) ? v[1] : v[0];
        const is = x => PK.sameNumber(lenTyped, x);
        if (is(r)) return `${lenTyped} 是底面半径。长方形的长是底面周长：${cstep}＝${q.C}（厘米）。`;
        if (is(d)) return `${lenTyped} 是底面直径。侧面卷起来正好绕底面一圈，长方形的长是底面周长：${cstep}＝${q.C}（厘米）。`;
        if (is(r2(3.14 * r))) return `${lenTyped} 只是半个圆的周长。底面周长＝2×3.14×${r}＝${q.C}（厘米）。`;
        if (is(base)) return `${lenTyped} 是底面积。长方形的长是底面周长 ${q.C} 厘米。`;
        if (!PK.sameNumber(v[0], h) && !PK.sameNumber(v[1], h)) return `长方形的宽就是圆柱的高 ${h} 厘米，长是底面周长 ${q.C} 厘米。`;
        return `长方形的长是底面周长：${cstep}＝${q.C}（厘米），宽是高 ${h} 厘米。`;
      }
      const t = v[2], is = x => PK.sameNumber(t, x);
      if (q.ask === 'total') {
        if (is(side)) return `表面积还要加上 2 个底面：${side}＋${base}×2＝${area}（平方厘米）。`;
        if (is(r2(side + base))) return `有盖的圆柱上下有 2 个底面，要加 2 个：${side}＋${base}×2＝${area}。`;
        if (is(r2(side + 2 * r2(3.14 * d * d)))) return `底面积用半径算：3.14×${r}×${r}＝${base}，不是用直径。`;
      }
      if (q.ask === 'open') {
        if (is(r2(side + 2 * base))) return `无盖，只有 1 个底面：${side}＋${base}＝${area}（平方厘米）。`;
        if (is(side)) return `水桶还有底，要加 1 个底面：${side}＋${base}＝${area}（平方厘米）。`;
      }
      if (q.ask === 'side' && (is(r2(side + 2 * base)) || is(r2(side + base)))) return `只求侧面积，不加底面：${q.C}×${h}＝${side}（平方厘米）。`;
      if (is(r2(C + h)) || is(r2(2 * (C + h)))) return `面积是相乘，不是相加：侧面积＝长×宽＝${q.C}×${h}＝${side}。`;
      return q.answerText + '。';
    },
  };
})();
