// 长方体表面积 (五年级下册·长方体和正方体). A cuboid is drawn in oblique view: 长 left to right, 高 up, 宽 going back
// up-right. The six faces are up / down / front / back / left / right; up and down are 长×宽, front and back 长×高,
// left and right 宽×高. Hidden edges (the back-bottom-left corner) are dashed.
// Mode "faces" 选面算面积: q.box = {l, w, h, unit}, q.need = the faces the situation needs (无盖鱼缸 has no up face,
// 通风管 no up and down …). The child taps face buttons (each shows its size and lights that face on the drawing), then
// types the total area. Value {faces: [sorted keys], typed}; right only when the face set is exactly q.need and typed
// equals q.answer. Figure "cuboid-box" draws the same cuboid with its 长、宽、高 for the other questions.
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const FACES = ['up', 'down', 'front', 'back', 'left', 'right'];
  const NAME = { up: '上面', down: '下面', front: '前面', back: '后面', left: '左面', right: '右面' };
  const INK = '#3c4f47', BASE = '#f7e7c6', PICK = '#f0a043', GOOD = '#3f8f4f', BAD = '#c4553f';
  const fix = n => Math.round(n * 10) / 10;

  const dims = (box, f) => (f === 'up' || f === 'down' ? [box.l, box.w] : f === 'front' || f === 'back' ? [box.l, box.h] : [box.w, box.h]);
  const area = (box, f) => dims(box, f)[0] * dims(box, f)[1];
  const total = (box, faces) => faces.reduce((s, f) => s + area(box, f), 0);
  const sorted = list => FACES.filter(f => list.includes(f));

  // corner points of the drawing; the longest side fits about 200 px
  function geometry(box) {
    const k = Math.min(200 / (box.l + box.w * 0.55), 150 / (box.h + box.w * 0.4));
    const L = box.l * k, H = box.h * k, D = box.w * k * 0.62;
    const dx = D * 0.82, dy = -D * 0.57;
    // a fixed 390-wide canvas keeps the labels the same size for every box; the box sits in the middle
    const x0 = Math.max(72, (390 - L - dx) / 2), y0 = 16 - dy;
    const p = (x, y) => [fix(x), fix(y)];
    const F = { tl: p(x0, y0), tr: p(x0 + L, y0), br: p(x0 + L, y0 + H), bl: p(x0, y0 + H) };
    const B = {};
    for (const key in F) B[key] = p(F[key][0] + dx, F[key][1] + dy);
    const poly = {
      front: [F.tl, F.tr, F.br, F.bl], back: [B.tl, B.tr, B.br, B.bl],
      up: [F.tl, F.tr, B.tr, B.tl], down: [F.bl, F.br, B.br, B.bl],
      left: [F.tl, B.tl, B.bl, F.bl], right: [F.tr, B.tr, B.br, F.br],
    };
    return { F, B, poly, w: 390, h: fix(y0 + H + 40) };
  }
  const pts = list => list.map(p => p.join(',')).join(' ');

  // marks: {face: colour}; marked hidden faces (back, down, left) are striped over the box
  function boxSvg(box, marks = {}, label = true) {
    const g = geometry(box), { F, B } = g;
    let out = '';
    for (const f of ['front', 'up', 'right']) {
      const shade = f === 'front' ? 1 : f === 'up' ? 0.82 : 0.66;
      out += `<polygon points="${pts(g.poly[f])}" fill="${marks[f] || BASE}" fill-opacity="${marks[f] ? 0.75 : shade}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
    }
    // hidden faces that are marked show through the box, striped and dashed
    const used = [...new Set(['back', 'down', 'left'].map(f => marks[f]).filter(Boolean))];
    if (used.length) {
      out += '<defs>' + used.map(c => `<pattern id="cuboid-hatch-${c.slice(1)}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="9" fill="${c}" fill-opacity="0.55"/></pattern>`).join('') + '</defs>';
      for (const f of ['back', 'down', 'left']) {
        if (marks[f]) out += `<polygon points="${pts(g.poly[f])}" fill="url(#cuboid-hatch-${marks[f].slice(1)})" stroke="${marks[f]}" stroke-width="2.5" stroke-dasharray="6 4"/>`;
      }
    }
    // hidden edges
    for (const [a, b] of [[B.bl, B.tl], [B.bl, B.br], [B.bl, F.bl]]) {
      out += `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="${INK}" stroke-width="1.8" stroke-dasharray="6 5"/>`;
    }
    if (label) {
      const u = box.unit;
      out += `<text x="${fix((F.bl[0] + F.br[0]) / 2)}" y="${fix(F.bl[1] + 28)}" text-anchor="middle" font-size="22" font-weight="700" fill="${INK}">${box.cube ? '' : '长 '}${box.l} ${u}</text>`;
      if (!box.cube) {
        out += `<text x="${fix(F.tl[0] - 6)}" y="${fix((F.tl[1] + F.bl[1]) / 2 + 6)}" text-anchor="end" font-size="22" font-weight="700" fill="${INK}">高</text>`;
        out += `<text x="${fix(F.tl[0] - 6)}" y="${fix((F.tl[1] + F.bl[1]) / 2 + 30)}" text-anchor="end" font-size="19" font-weight="700" fill="${INK}">${box.h} ${u}</text>`;
        out += `<text x="${fix((F.br[0] + B.br[0]) / 2 + 8)}" y="${fix((F.br[1] + B.br[1]) / 2 + 10)}" font-size="22" font-weight="700" fill="${INK}">宽 ${box.w} ${u}</text>`;
      }
    }
    const aria = box.cube ? `棱长 ${box.l} ${box.unit} 的正方体` : `长 ${box.l}、宽 ${box.w}、高 ${box.h}（${box.unit}）的长方体`;
    return `<svg viewBox="0 0 ${g.w} ${g.h}" role="img" aria-label="${aria}">${out}</svg>`;
  }

  PK.modes.faces = {
    init: () => ({ faces: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-cuboid');
      wrap.append(el('p', 'prompt', q.prompt));
      const need = new Set(q.need), marks = {};
      for (const f of FACES) {
        if (ctx.result) {
          if (a.faces.includes(f)) marks[f] = need.has(f) ? GOOD : BAD;
          else if (need.has(f)) marks[f] = GOOD;
        } else if (a.faces.includes(f)) marks[f] = PICK;
      }
      wrap.append(svg(boxSvg(q.box, marks), 'cuboid-pic'));
      const row = el('div', 'cuboid-faces');
      for (const f of FACES) {
        const [x, y] = dims(q.box, f), on = a.faces.includes(f);
        let cls = 'cuboid-face' + (on ? ' on' : '');
        if (ctx.result) cls += need.has(f) ? (on ? ' right' : ' missed') : on ? ' wrong' : '';
        const b = button('', () => ctx.change(s => {
          s.faces = s.faces.includes(f) ? s.faces.filter(v => v !== f) : [...s.faces, f];
        }), cls);
        b.append(el('b', '', NAME[f]), el('span', '', `${x}×${y}`));
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.setAttribute('aria-label', `${NAME[f]}，${x}×${y}${on ? '，已选' : ''}`);
        b.disabled = ctx.locked;
        row.append(b);
      }
      wrap.append(row);
      wrap.append(el('p', 'cuboid-step', ctx.result ? '绿色是要算的面。' : '① 点要算的面（再点一下取消）。② 把这些面的面积加起来，填在下面。'));
      wrap.append(PK.numberFields([{ before: '面积＝', answer: String(q.answer), unit: `平方${q.box.unit}` }], a, ctx, { digits: 6 }));
      return wrap;
    },
    value(q, a) {
      if (!a.faces.length) return { incomplete: '先点出要算哪几个面。' };
      if (!a.parts[0]) return { incomplete: '选好了面，再把面积填在下面。' };
      return { value: { faces: sorted(a.faces), typed: a.parts[0] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.faces)) return false;
      const want = sorted(q.need);
      return v.faces.length === want.length && want.every(f => v.faces.includes(f)) && PK.sameNumber(v.typed, q.answer);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.faces)) return '';
      const need = sorted(q.need), got = sorted(v.faces);
      const extra = got.filter(f => !need.includes(f)), missed = need.filter(f => !got.includes(f));
      const names = list => list.map(f => NAME[f]).join('、');
      if (extra.length || missed.length) {
        const out = [];
        if (extra.length) out.push(`${q.why}，不用算${names(extra)}。`);
        if (missed.length) out.push(`还少了${names(missed)}，${extra.length ? '' : `${q.why}，`}要算 ${need.length} 个面。`);
        return out.join('');
      }
      if (PK.sameNumber(v.typed, q.answer)) return '';
      const t = Number(v.typed);
      const half = need.filter(f => ['up', 'front', 'left'].includes(f));
      if (need.length === 6 && t === total(q.box, half)) return '相对的面面积相等：上下、前后、左右每组都有两个面，要乘 2。';
      if (need.length < 6 && t === total(q.box, FACES)) return `这是 6 个面的面积。${q.why}，要减去没有的面。`;
      return `面选对了，再算一算：${need.map(f => `${NAME[f]} ${dims(q.box, f).join('×')}`).join('，')}，一共 ${q.answer}。`;
    },
  };

  PK.figures['cuboid-box'] = q => svg(boxSvg(q.box, {}, !q.box.nolabel), 'cuboid-pic cuboid-fig');
})();
