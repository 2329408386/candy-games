// 认识立体图形 (一年级上册·认识立体图形). Every solid is drawn here as SVG: k = cuboid | cube | cyl | ball, v = the drawing
// variant (cuboid: long/box/flat/brick/tall; cube; cyl: can/tube/short/small/lie (lying down); ball: big/mid/small),
// c = colour, deco = an everyday object's decoration (label, book, grid (魔方), dice, ribbon, band, cap, wood, flame,
// stripe, lines, shine). Mode "solid": tap pictures to circle them; q.target {kind: shape (q.target.shape) | roll |
// noroll | anyroll | flat6}, q.answer the sorted indexes to circle; the value is the sorted circled indexes.
// Figures: "solids-one" (q.fig.item, its name under it when q.fig.named), "solids-row" (q.fig.items lettered A—D),
// "solids-pile" (q.fig.items on a mat), "solids-tower" (q.fig.cols: stacks of blocks, bottom first).
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const NAME = { cuboid: '长方体', cube: '正方体', cyl: '圆柱', ball: '球' };
  const ROLL = { roll: ['cyl', 'ball'], noroll: ['cuboid', 'cube'], anyroll: ['ball'], flat6: ['cuboid', 'cube'] };
  const LINE = '#3d3427';

  function mix(hex, to, t) {
    const n = parseInt(hex.slice(1), 16), m = parseInt(to.slice(1), 16);
    const ch = s => Math.round(((n >> s) & 255) * (1 - t) + ((m >> s) & 255) * t);
    return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
  }
  const light = (c, t = 0.35) => mix(c, '#ffffff', t);
  const dark = (c, t = 0.22) => mix(c, '#000000', t);
  const P = pts => pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join(' ');
  const poly = (pts, fill, extra = '') => `<polygon points="${P(pts)}" fill="${fill}" ${extra}/>`;

  // Box sizes [w, h, d]; the depth goes up and to the right (dx = 0.6d, dy = 0.45d).
  const BOX = { long: [80, 22, 22], box: [66, 32, 26], flat: [68, 16, 38], brick: [72, 28, 26], tall: [30, 64, 22], cube: [44, 44, 44] };
  const CYL = { can: [40, 54], tube: [28, 70], short: [56, 30], small: [20, 44] };
  const BALL = { big: 34, mid: 26, small: 15 };

  // Each drawing returns {w, h, body}, drawn with (0, 0) at the top-left of its own tight box.
  function boxShape(it) {
    const [w, h, d] = BOX[it.v] || BOX.box, dx = d * 0.6, dy = d * 0.45, c = it.c;
    const y0 = dy, front = [[0, y0], [w, y0], [w, y0 + h], [0, y0 + h]];
    const top = [[0, y0], [dx, 0], [w + dx, 0], [w, y0]];
    const side = [[w, y0], [w + dx, 0], [w + dx, h], [w, y0 + h]];
    const stroke = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;
    let body = poly(front, c, stroke) + poly(top, light(c), stroke) + poly(side, dark(c), stroke);
    const deco = it.deco;
    if (deco === 'grid') {
      const cols = ['#e2574c', '#4a86d6', '#4fae5a', '#ffffff', '#f08a3c', '#f2c230'];
      let g = '';
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
        g += `<rect x="${(q * w) / 3 + 2}" y="${y0 + (r * h) / 3 + 2}" width="${w / 3 - 4}" height="${h / 3 - 4}" rx="2" fill="${cols[(r * 3 + q * 2) % 6]}" stroke="${LINE}" stroke-width="0.8"/>`;
      }
      body += g;
      for (let k = 1; k < 3; k++) {
        const t = k / 3;
        body += `<path d="M${t * dx} ${y0 - t * dy}L${w + t * dx} ${y0 - t * dy}M${(w * k) / 3} ${y0}L${(w * k) / 3 + dx} 0" stroke="${LINE}" stroke-width="1"/>`;
        body += `<path d="M${w + t * dx} ${y0 - t * dy}L${w + t * dx} ${y0 - t * dy + h}M${w} ${y0 + (h * k) / 3}L${w + dx} ${(h * k) / 3}" stroke="${LINE}" stroke-width="1"/>`;
      }
    } else if (deco === 'dice') {
      const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#e2574c"/>`;
      body += dot(w * 0.27, y0 + h * 0.27) + dot(w * 0.5, y0 + h * 0.5) + dot(w * 0.73, y0 + h * 0.73);
      body += `<circle cx="${dx * 0.5 + w * 0.5}" cy="${dy * 0.5}" r="2.6" fill="#333"/>`;
      body += `<circle cx="${w + dx * 0.3}" cy="${y0 - dy * 0.3 + h * 0.3}" r="2.4" fill="#333"/><circle cx="${w + dx * 0.7}" cy="${y0 - dy * 0.7 + h * 0.7}" r="2.4" fill="#333"/>`;
    } else if (deco === 'ribbon') {
      body += `<rect x="${w / 2 - 4}" y="${y0}" width="8" height="${h}" fill="#f2c230"/>`;
      body += poly([[w / 2 - 4, y0], [w / 2 - 4 + dx, 0], [w / 2 + 4 + dx, 0], [w / 2 + 4, y0]], '#f2c230');
      body += `<path d="M${w / 2 + dx / 2} ${dy / 2}c-10 -12 -16 -2 0 0c10 -12 16 -2 0 0" fill="none" stroke="#c89a10" stroke-width="2.4"/>`;
    } else if (deco === 'label') {
      body += `<rect x="${w * 0.12}" y="${y0 + h * 0.3}" width="${w * 0.76}" height="${h * 0.4}" rx="3" fill="#ffffff" opacity="0.85"/>`;
    } else if (deco === 'book') {
      for (let k = 1; k <= 3; k++) body += `<path d="M${w + 1} ${y0 + (h * k) / 4}L${w + dx - 1} ${(h * k) / 4}" stroke="#ffffff" stroke-width="1.6"/>`;
    }
    return { w: w + dx, h: h + dy, body, bot: [w / 2 + dx / 2, y0 + h - dy / 2], top: [w / 2 + dx / 2, dy / 2] };
  }
  function cylShape(it) {
    const c = it.c, stroke = `stroke="${LINE}" stroke-width="1.6"`;
    if (it.v === 'lie') {
      const len = 68, dia = 32, rx = dia * 0.22, ry = dia / 2;
      const x0 = rx, x1 = rx + len;
      let body = `<path d="M${x0} 0L${x1} 0A${rx} ${ry} 0 0 1 ${x1} ${dia}L${x0} ${dia}A${rx} ${ry} 0 0 1 ${x0} 0Z" fill="${c}" ${stroke}/>`;
      body += `<rect x="${x0}" y="${dia * 0.62}" width="${len}" height="${dia * 0.2}" fill="${dark(c, 0.12)}" opacity="0.6"/>`;
      body += `<ellipse cx="${x1}" cy="${ry}" rx="${rx}" ry="${ry}" fill="${light(c)}" ${stroke}/>`;
      if (it.deco === 'wood') body += `<ellipse cx="${x1}" cy="${ry}" rx="${rx * 0.6}" ry="${ry * 0.6}" fill="none" stroke="${dark(c)}" stroke-width="1.2"/><ellipse cx="${x1}" cy="${ry}" rx="${rx * 0.25}" ry="${ry * 0.25}" fill="none" stroke="${dark(c)}" stroke-width="1.2"/>`;
      return { w: x1 + rx, h: dia, body, bot: [x0 + len / 2, dia], top: [x0 + len / 2, 0] };
    }
    const [w, h] = CYL[it.v] || CYL.can, ry = w * 0.2, flame = it.deco === 'flame' ? 16 : 0;
    const y0 = ry + flame, y1 = y0 + h;
    let body = `<path d="M0 ${y0}L0 ${y1}A${w / 2} ${ry} 0 0 0 ${w} ${y1}L${w} ${y0}Z" fill="${c}" ${stroke}/>`;
    body += `<path d="M${w * 0.72} ${y0 + ry * 0.9}L${w * 0.72} ${y1 + ry * 0.85}A${w / 2} ${ry} 0 0 0 ${w} ${y1}L${w} ${y0}Z" fill="${dark(c, 0.14)}" opacity="0.7"/>`;
    if (it.deco === 'band' || it.deco === 'label') {
      body += `<path d="M0 ${y0 + h * 0.3}L0 ${y0 + h * 0.65}A${w / 2} ${ry} 0 0 0 ${w} ${y0 + h * 0.65}L${w} ${y0 + h * 0.3}A${w / 2} ${ry} 0 0 1 0 ${y0 + h * 0.3}Z" fill="${it.deco === 'band' ? '#ffffff' : '#f2e2b8'}" opacity="0.85"/>`;
    }
    body += `<ellipse cx="${w / 2}" cy="${y0}" rx="${w / 2}" ry="${ry}" fill="${light(c)}" ${stroke}/>`;
    if (it.deco === 'cap') body += `<ellipse cx="${w / 2}" cy="${y0 - 2}" rx="${w * 0.2}" ry="${ry * 0.4}" fill="#cfcfcf" stroke="${LINE}" stroke-width="1"/><path d="M0 ${y0 + h * 0.22}A${w / 2} ${ry} 0 0 0 ${w} ${y0 + h * 0.22}" fill="none" stroke="#f2c230" stroke-width="3"/>`;
    if (flame) body += `<path d="M${w / 2} ${y0 - 2}L${w / 2} ${y0 - 6}" stroke="${LINE}" stroke-width="1.4"/><path d="M${w / 2} 1c5 6 5 10 0 12c-5 -2 -5 -6 0 -12Z" fill="#f2a530" stroke="#d9822b" stroke-width="1"/>`;
    return { w, h: y1 + ry, body, bot: [w / 2, y1], top: [w / 2, y0] };
  }
  function ballShape(it) {
    const r = BALL[it.v] || BALL.mid, c = it.c;
    let body = `<circle cx="${r}" cy="${r}" r="${r - 0.8}" fill="${c}" stroke="${LINE}" stroke-width="1.6"/>`;
    body += `<path d="M${r * 1.75} ${r * 0.9}A${r * 0.8} ${r * 0.8} 0 0 1 ${r * 0.7} ${r * 1.85}" fill="none" stroke="${dark(c, 0.15)}" stroke-width="${r * 0.22}" opacity="0.45"/>`;
    if (it.deco === 'lines') body += `<path d="M${r} 1V${2 * r - 1}M1 ${r}H${2 * r - 1}M${r * 0.32} ${r * 0.3}Q${r * 0.85} ${r} ${r * 0.32} ${r * 1.7}M${r * 1.68} ${r * 0.3}Q${r * 1.15} ${r} ${r * 1.68} ${r * 1.7}" fill="none" stroke="${LINE}" stroke-width="1.3"/>`;
    if (it.deco === 'stripe') body += `<path d="M${r * 0.08} ${r * 0.8}Q${r} ${r * 1.15} ${r * 1.92} ${r * 0.8}L${r * 1.95} ${r * 1.2}Q${r} ${r * 1.55} ${r * 0.05} ${r * 1.2}Z" fill="#ffffff" opacity="0.8"/>`;
    body += `<ellipse cx="${r * 0.68}" cy="${r * 0.62}" rx="${r * 0.28}" ry="${r * 0.18}" transform="rotate(-35 ${r * 0.68} ${r * 0.62})" fill="#ffffff" opacity="${it.deco === 'shine' ? 0.9 : 0.6}"/>`;
    return { w: 2 * r, h: 2 * r, body, bot: [r, 2 * r - 1], top: [r, 0] };
  }
  const SHAPE = { cuboid: boxShape, cube: boxShape, cyl: cylShape, ball: ballShape };
  function draw(it) {
    const s = SHAPE[it.k](it), pad = 2;
    return { ...s, svg: `<svg viewBox="${-pad} ${-pad} ${s.w + 2 * pad} ${s.h + 2 * pad}" aria-hidden="true">${s.body}</svg>` };
  }
  // A picture at a fixed scale (rem per drawing unit), so sizes compare across pictures.
  function picture(it, scale = 0.06, cls = 'solids-pic') {
    const d = draw(it), box = svg(d.svg, cls);
    box.style.width = ((d.w + 4) * scale).toFixed(2) + 'rem';
    box.style.height = ((d.h + 4) * scale).toFixed(2) + 'rem';
    return box;
  }
  const takes = (t, k) => (t.kind === 'shape' ? k === t.shape : ROLL[t.kind].includes(k));
  const why = (t, it, wanted) => {
    const is = `${it.name}是${NAME[it.k]}`;
    if (wanted) return t.kind === 'shape' ? `${is}，也要圈` : `${is}，${{ roll: '能滚动', noroll: '不能滚动', anyroll: '能向任意方向滚', flat6: '有 6 个平平的面' }[t.kind]}，也要圈`;
    if (t.kind === 'shape') return `${is}，不是${NAME[t.shape]}`;
    if (t.kind === 'anyroll' && it.k === 'cyl') return `${is}，只能朝一个方向滚`;
    return `${is}，${{ roll: '不能滚动', noroll: '能滚动', anyroll: '不能滚动', flat6: it.k === 'cyl' ? '只有 2 个平平的圆面' : '没有平平的面' }[t.kind]}`;
  };

  PK.modes.solid = {
    init: () => ({ marked: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-solids');
      wrap.append(el('p', 'prompt', q.prompt));
      const grid = el('div', 'solids-grid');
      q.items.forEach((it, i) => {
        const on = a.marked.includes(i), want = q.answer.includes(i);
        let cls = 'solids-tile' + (on ? ' marked' : '');
        if (ctx.result) cls += on ? (want ? ' right' : ' wrong') : want ? ' missed' : '';
        const b = button('', () => ctx.change(s => (s.marked = on ? s.marked.filter(j => j !== i) : [...s.marked, i].sort((x, y) => x - y))), cls);
        const pic = el('span', 'solids-tile-pic');
        pic.append(picture(it, 0.055));
        b.append(pic, el('span', 'solids-tile-name', it.name));
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', it.name + (on ? '，已圈' : ''));
        b.disabled = ctx.locked;
        grid.append(b);
      });
      wrap.append(grid);
      if (!ctx.locked) wrap.append(el('p', 'solids-hint', a.marked.length ? `圈了 ${a.marked.length} 个。再点一下可以不圈。` : '点一点，把要找的圈出来。'));
      return wrap;
    },
    value: (q, a) => (a.marked.length ? { value: [...a.marked] } : { incomplete: '先点图，把要找的圈出来，再提交。' }),
    check: (q, v) => v.length === q.answer.length && v.every((x, i) => x === q.answer[i]),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.items.map(it => it.name).join('、')}）`,
    diagnose(q, v) {
      const missed = q.answer.filter(i => !v.includes(i)), extra = v.filter(i => !q.answer.includes(i));
      const all = [...extra.map(i => [why(q.target, q.items[i], false), 'extra']), ...missed.map(i => [why(q.target, q.items[i], true), 'missed'])];
      if (!all.length) return '';
      const rest = all.slice(2), more = [];
      const nx = rest.filter(r => r[1] === 'extra').length, nm = rest.length - nx;
      if (nx) more.push(`还有 ${nx} 个圈错了`);
      if (nm) more.push(`还有 ${nm} 个该圈的没圈`);
      return [...all.slice(0, 2).map(r => r[0]), ...more].join('；') + '。';
    },
  };

  // ---- figures ----
  PK.figures['solids-one'] = q => {
    const box = el('div', 'solids-one');
    box.append(picture(q.fig.item, 0.1));
    if (q.fig.named) box.append(el('span', 'solids-cap', q.fig.item.name));
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', q.fig.named ? q.fig.item.name : '一个立体图形');
    return box;
  };
  PK.figures['solids-row'] = q => {
    const row = el('div', 'solids-row');
    q.fig.items.forEach((it, i) => {
      const cell = el('div', 'solids-cell');
      const pic = el('span', 'solids-tile-pic');
      pic.append(picture(it, 0.055));
      cell.append(pic, el('b', 'solids-letter', 'ABCD'[i]));
      row.append(cell);
    });
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', '四个图形，下面标着 A、B、C、D');
    return row;
  };
  PK.figures['solids-pile'] = q => {
    const mat = el('div', 'solids-mat');
    q.fig.items.forEach(it => mat.append(picture(it, 0.05)));
    mat.setAttribute('role', 'img');
    mat.setAttribute('aria-label', `${q.fig.items.length} 块积木`);
    return mat;
  };
  // One SVG for all stacks: each block's bottom-face centre sits on the top-face centre of the block below.
  PK.figures['solids-tower'] = q => {
    const scale = 0.055, parts = [];
    let x = 0, minY = 0;
    for (const col of q.fig.cols) {
      const shapes = col.map(it => SHAPE[it.k](it));
      // The bottom block stands on the ground line y = 0.
      let cx = shapes[0].bot[0], cy = shapes[0].bot[1] - shapes[0].h, left = 0, right = 0;
      const placed = shapes.map(sh => {
        const gx = cx - sh.bot[0], gy = cy - sh.bot[1];
        cx = gx + sh.top[0];
        cy = gy + sh.top[1];
        left = Math.min(left, gx);
        right = Math.max(right, gx + sh.w);
        return [sh, gx, gy];
      });
      for (const [sh, gx, gy] of placed) {
        parts.push(`<g transform="translate(${(x - left + gx).toFixed(1)} ${gy.toFixed(1)})">${sh.body}</g>`);
        minY = Math.min(minY, gy);
      }
      x += right - left + 18;
    }
    const w = x - 18, h = -minY, pad = 3;
    const box = svg(`<svg viewBox="${-pad} ${(minY - pad).toFixed(1)} ${(w + 2 * pad).toFixed(1)} ${(h + 2 * pad).toFixed(1)}" aria-hidden="true">${parts.join('')}</svg>`, 'solids-pic');
    box.style.width = ((w + 2 * pad) * scale).toFixed(2) + 'rem';
    box.style.height = ((h + 2 * pad) * scale).toFixed(2) + 'rem';
    const mat = el('div', 'solids-mat');
    mat.append(box);
    mat.setAttribute('role', 'img');
    mat.setAttribute('aria-label', '用积木搭的城堡');
    return mat;
  };
})();
