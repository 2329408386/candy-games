// 量角小能手 (四年级上册·角的度量). Mode "gauge": read the angle on a protractor with both scales (outer scale 0° on the
// left, inner scale 0° on the right, as on a real protractor) and type the degree. Mode "drawangle": one ray lies on a
// 0° line, the other turns with ±1°/±5°/±10° until it makes the asked angle; the degree is not shown while drawing,
// reading the protractor is the skill. Figures "protractor-*" draw the pictures for the choice and fill questions.
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#2f3d36', INNER = '#c0392b', RAY = '#1f5f99', TARGET = '#2f8f4e', SOFT = '#ffe7b0', ACCENT = '#c9792f';
  const fix = n => Math.round(n * 10) / 10;
  const polar = (cx, cy, r, deg) => [fix(cx + r * Math.cos((deg * Math.PI) / 180)), fix(cy - r * Math.sin((deg * Math.PI) / 180))];
  const C = { x: 200, y: 205 }, R = 185;

  function protractor() {
    let ticks = '', labels = '';
    for (let d = 0; d <= 180; d++) {
      const len = d % 10 === 0 ? 16 : d % 5 === 0 ? 11 : 6;
      const [x1, y1] = polar(C.x, C.y, R, d), [x2, y2] = polar(C.x, C.y, R - len, d);
      ticks += `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${INK}" stroke-width="${d % 10 ? 0.8 : 1.4}"/>`;
      if (d % 10 === 0) {
        // Upright numbers; 0 and 180 move a little up the arc, off the base line where the rays lie.
        const at = d === 0 ? 3 : d === 180 ? 177 : d;
        const [ox, oy] = polar(C.x, C.y, R - 28, at), [ix, iy] = polar(C.x, C.y, R - 51, at);
        const lift = d === 0 || d === 180 ? -6 : 0;
        labels += `<text x="${ox}" y="${fix(oy + 5 + lift)}" text-anchor="middle" font-size="14" font-weight="700" letter-spacing="-0.3" fill="${INK}">${180 - d}</text>`;
        labels += `<text x="${ix}" y="${fix(iy + 4 + lift)}" text-anchor="middle" font-size="11.5" font-weight="700" letter-spacing="-0.4" fill="${INNER}">${d}</text>`;
      }
    }
    const [ax, ay] = polar(C.x, C.y, R - 64, 180), [bx, by] = polar(C.x, C.y, R - 64, 0);
    return `<path d="M${C.x - R} ${C.y}A${R} ${R} 0 0 1 ${C.x + R} ${C.y}Z" fill="#eef6fb" fill-opacity=".9" stroke="${INK}" stroke-width="1.5"/>` +
      `<path d="M${ax} ${ay}A${R - 64} ${R - 64} 0 0 1 ${bx} ${by}" fill="none" stroke="#9fb4c2" stroke-width="1"/>` +
      `<path d="M${C.x - 22} ${C.y}A22 22 0 0 1 ${C.x + 22} ${C.y}" fill="none" stroke="#9fb4c2"/>` +
      `<path d="M${C.x - R} ${C.y}L${C.x + R} ${C.y}" stroke="${INK}" stroke-width="1"/>` + ticks + labels;
  }
  const ray = (deg, color, width = 3.5, len = 198, dash = '') =>
    `<path d="M${C.x} ${C.y}L${polar(C.x, C.y, len, deg).join(' ')}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  function arc(from, to, r = 30) {
    const lo = Math.min(from, to), hi = Math.max(from, to);
    const [x1, y1] = polar(C.x, C.y, r, lo), [x2, y2] = polar(C.x, C.y, r, hi);
    return `<path d="M${C.x} ${C.y}L${x1} ${y1}A${r} ${r} 0 0 0 ${x2} ${y2}Z" fill="${SOFT}" fill-opacity=".75" stroke="${ACCENT}"/>`;
  }
  // base "right": one side on the right-hand 0° line (read the inner scale); "left": on the left-hand one (outer scale).
  const baseDeg = base => (base === 'right' ? 0 : 180);
  const otherDeg = (base, deg) => (base === 'right' ? deg : 180 - deg);
  function letters(base, deg) {
    const [ax, ay] = polar(C.x, C.y, 196, baseDeg(base)), [bx, by] = polar(C.x, C.y, 210, otherDeg(base, deg));
    return `<text x="${fix(ax + (base === 'right' ? -6 : 6))}" y="${ay + 20}" text-anchor="middle" font-size="15" fill="${INK}">A</text>` +
      `<text x="${bx}" y="${fix(by + 5)}" text-anchor="middle" font-size="15" fill="${INK}">B</text>` +
      `<text x="${C.x}" y="${C.y + 20}" text-anchor="middle" font-size="15" fill="${INK}">O</text>`;
  }
  const scene = (inner, label) => `<svg viewBox="-8 -12 416 240" role="img" aria-label="${label}">${inner}<circle cx="${C.x}" cy="${C.y}" r="3.5" fill="${INK}"/></svg>`;

  PK.modes.gauge = {
    init: () => ({ parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-gauge');
      wrap.append(el('p', 'prompt', q.prompt));
      const from = baseDeg(q.base), to = otherDeg(q.base, q.deg);
      wrap.append(svg(scene(protractor() + arc(from, to) + ray(from, RAY) + ray(to, RAY) + letters(q.base, q.deg), '量角器上的一个角'), 'gauge-pic'));
      wrap.append(PK.numberFields([{ before: '∠AOB ＝', answer: String(q.deg), unit: '°' }], a, ctx));
      return wrap;
    },
    value: (q, a) => (a.parts[0] ? { value: a.parts[0] } : { incomplete: '看清刻度，把度数填上，再提交。' }),
    check: (q, value) => PK.sameNumber(value, q.deg),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（一边对着${q.base === 'right' ? '右边' : '左边'}的 0° 刻度线，另一边对着 ${q.base === 'right' ? '内圈' : '外圈'} ${q.deg}）`,
    diagnose(q, value) {
      if (Number(value) === 180 - q.deg) return `你读的是另一圈的刻度。这个角的一边对着${q.base === 'right' ? '右边' : '左边'}的 0°，要从这一圈的 0 数起，读${q.base === 'right' ? '内圈' : '外圈'}。`;
      return '';
    },
  };

  const STEPS = [-10, -5, -1, 1, 5, 10];
  PK.modes.drawangle = {
    init: q => ({ angle: q.start }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-drawangle');
      wrap.append(el('p', 'prompt', q.prompt));
      const from = baseDeg(q.base), to = otherDeg(q.base, a.angle);
      let pic = protractor() + ray(from, INK, 3.5);
      if (ctx.result && a.angle !== q.deg) pic += ray(otherDeg(q.base, q.deg), TARGET, 3, 198, '8 6');
      pic += ray(to, ctx.result ? (a.angle === q.deg ? TARGET : INNER) : RAY, 4);
      const [px, py] = polar(C.x, C.y, 186, to);
      pic += `<circle cx="${px}" cy="${py}" r="7" fill="${ctx.result ? 'white' : SOFT}" stroke="${RAY}" stroke-width="2"/>`;
      wrap.append(svg(scene(pic, '量角器和要画的角'), 'gauge-pic'));
      if (ctx.result) {
        wrap.append(el('p', 'draw-read', a.angle === q.deg ? `画好了：${q.deg}°` : `你画的是 ${a.angle}°，绿色虚线是 ${q.deg}°`));
        return wrap;
      }
      const bar = el('div', 'draw-bar');
      // The turning ray goes counter-clockwise from the right-hand 0° line and clockwise from the left-hand one, so the
      // buttons are named "开大/合小" (bigger/smaller angle) rather than by direction.
      for (const step of STEPS) {
        const b = button(`${step > 0 ? '开大' : '合小'} ${Math.abs(step)}°`, () => ctx.change(s => (s.angle = Math.min(180, Math.max(0, s.angle + step)))), 'card draw-key');
        b.disabled = ctx.locked || (step < 0 ? a.angle + step < 0 : a.angle + step > 180);
        bar.append(b);
      }
      wrap.append(bar);
      return wrap;
    },
    value: (q, a) => (a.angle === q.start ? { incomplete: '先转动蓝色的边，画出要求的角，再提交。' } : { value: a.angle }),
    check: (q, value) => value === q.deg,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      if (value === q.deg) return '';
      if (value === 180 - q.deg) return `你画的是 ${value}°，看错了圈：从${q.base === 'right' ? '右边' : '左边'}的 0° 起，要看${q.base === 'right' ? '内圈' : '外圈'}的刻度。`;
      return `你画的是 ${value}°，要画 ${q.deg}°。`;
    },
  };

  // ---- figures ----
  function angleOnly({ deg, rot = 0, l1 = 80, l2 = 80 }, cx = 120, cy = 110, label = '一个角') {
    const p = (r, d) => polar(cx, cy, r, d).join(' ');
    let fill;
    if (deg === 360) fill = `<circle cx="${cx}" cy="${cy}" r="24" fill="${SOFT}" stroke="${ACCENT}"/>`;
    else {
      const [x1, y1] = polar(cx, cy, 24, rot), [x2, y2] = polar(cx, cy, 24, rot + deg);
      fill = `<path d="M${cx} ${cy}L${x1} ${y1}A24 24 0 ${deg > 180 ? 1 : 0} 0 ${x2} ${y2}Z" fill="${SOFT}" stroke="${ACCENT}"/>`;
    }
    if (deg === 90) {
      const a = polar(cx, cy, 14, rot), b = polar(a[0], a[1], 14, rot + 90), c = polar(cx, cy, 14, rot + 90);
      fill = `<path d="M${a.join(' ')}L${b.join(' ')}L${c.join(' ')}" fill="none" stroke="${ACCENT}" stroke-width="2"/>`;
    }
    const sides = deg === 360 ? `<path d="M${cx} ${cy}L${p(l1, rot)}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>` :
      `<path d="M${cx} ${cy}L${p(l1, rot)}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M${cx} ${cy}L${p(l2, rot + deg)}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;
    return `<svg viewBox="0 0 240 220" role="img" aria-label="${label}">${fill}${sides}<circle cx="${cx}" cy="${cy}" r="4" fill="${INK}"/></svg>`;
  }
  PK.figures['protractor-angle'] = q => svg(angleOnly(q.fig), 'fig-pic');

  PK.figures['protractor-clock'] = q => {
    const cx = 110, cy = 110;
    let marks = '';
    for (let h = 1; h <= 12; h++) {
      const [x, y] = polar(cx, cy, 80, 90 - h * 30);
      marks += `<text x="${x}" y="${fix(y + 5)}" text-anchor="middle" font-size="15" fill="${INK}">${h}</text>`;
    }
    const hand = (len, deg, w) => `<path d="M${cx} ${cy}L${polar(cx, cy, len, deg).join(' ')}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`;
    return svg(`<svg viewBox="0 0 220 220" role="img" aria-label="钟面，${q.hour}时整"><circle cx="${cx}" cy="${cy}" r="100" fill="#fbf8ef" stroke="${INK}" stroke-width="3"/>${marks}${hand(48, 90 - q.hour * 30, 6)}${hand(70, 90, 3.5)}<circle cx="${cx}" cy="${cy}" r="5" fill="${INK}"/></svg>`, 'fig-pic');
  };

  // A 平角 (total 180) or 直角 (total 90) cut into ∠1 (known) and ∠2.
  PK.figures['protractor-split'] = q => {
    const { total, a } = q.fig, cx = 130, cy = 150, rot = total === 180 ? 0 : 0;
    const p = (r, d) => polar(cx, cy, r, d).join(' ');
    const line = d => `<path d="M${cx} ${cy}L${p(110, d)}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;
    const lab = (d, t) => { const [x, y] = polar(cx, cy, 52, d); return `<text x="${x}" y="${fix(y + 5)}" text-anchor="middle" font-size="15" fill="${INK}">${t}</text>`; };
    let pic = line(rot) + line(rot + a) + line(rot + total);
    pic += lab(rot + a / 2, '∠1') + lab(rot + a + (total - a) / 2, '∠2');
    if (total === 90) {
      const s1 = polar(cx, cy, 14, 0), s2 = polar(s1[0], s1[1], 14, 90), s3 = polar(cx, cy, 14, 90);
      pic += `<path d="M${s1.join(' ')}L${s2.join(' ')}L${s3.join(' ')}" fill="none" stroke="${ACCENT}" stroke-width="2"/>`;
    }
    return svg(`<svg viewBox="0 0 260 175" role="img" aria-label="${total === 180 ? '一个平角' : '一个直角'}被分成∠1和∠2"><circle cx="${cx}" cy="${cy}" r="4" fill="${INK}"/>${pic}</svg>`, 'fig-pic wide');
  };

  PK.figures['protractor-pair'] = q => {
    const row = el('div', 'fig-pair');
    for (const [title, one] of [['角①', q.fig.a], ['角②', q.fig.b]]) {
      const box = el('div', 'fig-card');
      const len = Math.round(one.len * 1.3);
      box.append(svg(angleOnly({ deg: one.deg, rot: 0, l1: len, l2: len }, 70, 175, title).replace('viewBox="0 0 240 220"', 'viewBox="0 35 205 160"'), 'fig-pic small'), el('p', 'fig-title', title));
      row.append(box);
    }
    return row;
  };

  // A 30°-60°-90° set square and a 45°-45°-90° one, angles labelled.
  PK.figures['protractor-squares'] = () => svg(`<svg viewBox="0 0 330 150" role="img" aria-label="一副三角尺：一块的角是30°、60°、90°，另一块的角是45°、45°、90°">
    <polygon points="15,135 165,135 15,48" fill="#7fb6d6" fill-opacity=".4" stroke="#3d6886" stroke-width="2"/>
    <text x="22" y="128" font-size="14" fill="${INK}">90°</text><text x="112" y="128" font-size="14" fill="${INK}">30°</text><text x="20" y="80" font-size="14" fill="${INK}">60°</text>
    <polygon points="190,135 315,135 190,10" fill="#f4c9a0" fill-opacity=".5" stroke="#a8652a" stroke-width="2"/>
    <text x="197" y="128" font-size="14" fill="${INK}">90°</text><text x="268" y="128" font-size="14" fill="${INK}">45°</text><text x="195" y="52" font-size="14" fill="${INK}">45°</text></svg>`, 'fig-pic wide');
})();
