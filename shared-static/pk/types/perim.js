// 周长小卫士 (三年级下册·长方形和正方形). Everything is on 方格纸: a small square has sides of 1 厘米, y goes down.
// Mode "edgewalk" 描周长: a figure made of whole squares (q.cells = [[x, y], …] inside a q.cols × q.rows grid). Each
// unit edge of the figure can be tapped (tap again to undo); edge ids are "h:x,y" (from (x, y) to (x+1, y)) and
// "v:x,y" (from (x, y) to (x, y+1)). Then the perimeter goes in a number box. Value {edges: [ids], typed}; right only
// when exactly the boundary edges (edges of one figure square only) are picked and typed equals q.answer.
// Figures for the other questions: perim-shapes (A–D shapes, polygon or not), perim-poly (one polygon), perim-rect
// (a rectangle or square with its side lengths) and perim-join (small squares in a × b, or two rectangles side by side).
(() => {
  'use strict';
  const { el, svg } = PK;
  const INK = '#3c4f47', GRIDLINE = '#dfe7d6', FILL = '#fde9c8', EDGE = '#8a7350', PICK = '#e07b28';
  const GOOD = '#3f8f4f', BAD = '#c4553f';

  // every unit edge of every figure square, with how many figure squares share it (1 = on the boundary)
  function edgeCount(cells) {
    const n = new Map();
    const add = id => n.set(id, (n.get(id) || 0) + 1);
    for (const [x, y] of cells) {
      add(`h:${x},${y}`); add(`h:${x},${y + 1}`); add(`v:${x},${y}`); add(`v:${x + 1},${y}`);
    }
    return n;
  }
  const boundary = q => [...edgeCount(q.cells)].filter(([, k]) => k === 1).map(([id]) => id);
  const ends = id => {
    const [t, xy] = id.split(':'), [x, y] = xy.split(',').map(Number);
    return t === 'h' ? [[x, y], [x + 1, y]] : [[x, y], [x, y + 1]];
  };
  // an edge is "in a notch" when it is on the boundary but not on the figure's bounding rectangle
  function bbox(cells) {
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1];
  }
  function onBox(id, box) {
    const [[x1, y1], [x2, y2]] = ends(id);
    return (x1 === x2 && (x1 === box[0] || x1 === box[2])) || (y1 === y2 && (y1 === box[1] || y1 === box[3]));
  }

  const S = 40, M = 12;
  const P = v => M + v * S;
  function walkSvg(q, a, ctx) {
    const count = edgeCount(q.cells), picked = new Set(a.edges);
    const done = ctx.result;
    let out = '';
    for (let x = 0; x <= q.cols; x++) out += `<path d="M${P(x)} ${P(0)}V${P(q.rows)}" stroke="${GRIDLINE}" stroke-width="1.5"/>`;
    for (let y = 0; y <= q.rows; y++) out += `<path d="M${P(0)} ${P(y)}H${P(q.cols)}" stroke="${GRIDLINE}" stroke-width="1.5"/>`;
    for (const [x, y] of q.cells) out += `<rect x="${P(x)}" y="${P(y)}" width="${S}" height="${S}" fill="${FILL}"/>`;
    const lines = [], hits = [];
    for (const [id, k] of count) {
      const [[x1, y1], [x2, y2]] = ends(id);
      const d = `M${P(x1)} ${P(y1)}L${P(x2)} ${P(y2)}`;
      const edge = k === 1, on = picked.has(id);
      let style;
      if (done) {
        if (on) style = `stroke="${edge ? GOOD : BAD}" stroke-width="7"`;
        else if (edge) style = `stroke="${GOOD}" stroke-width="5" stroke-dasharray="6 5"`;
        else style = `stroke="#d6b98a" stroke-width="1.5"`;
      } else if (on) style = `stroke="${PICK}" stroke-width="7"`;
      else style = edge ? `stroke="${EDGE}" stroke-width="2.5"` : `stroke="#d6b98a" stroke-width="1.5"`;
      lines.push(`<path d="${d}" ${style} stroke-linecap="round"/>`);
      if (!ctx.locked) hits.push(`<path class="perim-hit" data-e="${id}" d="${d}" stroke="transparent" stroke-width="20" stroke-linecap="butt"/>`);
    }
    out += lines.join('') + hits.join('');
    const w = 2 * M + q.cols * S, h = 2 * M + q.rows * S;
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="方格纸上的图形，每个小方格边长 1 厘米">${out}</svg>`;
  }

  PK.modes.edgewalk = {
    init: () => ({ edges: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-perim');
      wrap.append(el('p', 'prompt', q.prompt));
      const pic = svg(walkSvg(q, a, ctx), 'perim-walk');
      if (!ctx.locked) {
        pic.querySelectorAll('[data-e]').forEach(n => n.addEventListener('click', () => ctx.change(s => {
          const id = n.dataset.e;
          s.edges = s.edges.includes(id) ? s.edges.filter(e => e !== id) : [...s.edges, id];
        })));
      }
      wrap.append(pic);
      wrap.append(el('p', 'perim-step', ctx.result ? '绿色是图形一周的边线。' : '① 点图形一周的边线，描一圈（再点一下取消）。每小格边长 1 厘米。'));
      if (!ctx.result) wrap.append(el('p', 'perim-step', '② 数一数，填出周长。'));
      wrap.append(PK.numberFields([{ before: '周长＝', answer: String(q.answer), unit: '厘米' }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.edges.length) return { incomplete: '先点图形的边线，把一周描出来。' };
      if (!a.parts[0]) return { incomplete: '描好了，再把周长填在下面。' };
      return { value: { edges: [...a.edges].sort(), typed: a.parts[0] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.edges)) return false;
      const want = boundary(q), got = new Set(v.edges);
      return got.size === want.length && want.every(e => got.has(e)) && PK.sameNumber(v.typed, q.answer);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.edges)) return '';
      const want = new Set(boundary(q)), got = new Set(v.edges);
      const inner = [...got].filter(e => !want.has(e)), missed = [...want].filter(e => !got.has(e));
      const box = bbox(q.cells), out = [];
      if (inner.length) out.push('图形里面的线不算周长，周长只算图形一周的边线。');
      if (missed.length) {
        out.push(missed.some(e => !onBox(e, box)) ? `凹进去的地方也是边线，别漏描（还漏了 ${missed.length} 条）。`
          : `还有 ${missed.length} 条边线没描，要沿着图形描完整的一圈。`);
      }
      if (out.length) return out.join('');
      if (PK.sameNumber(v.typed, q.answer)) return '';
      if (PK.sameNumber(v.typed, q.cells.length)) return `${q.cells.length} 是小方格的个数（那是面积）。周长要数边线：一共 ${q.answer} 条，周长 ${q.answer} 厘米。`;
      return `边线描对了，再数一数一共几条：${q.answer} 条，每条 1 厘米，周长 ${q.answer} 厘米。`;
    },
  };

  // ---- figures ----
  const fix = n => Math.round(n * 10) / 10;
  const LETTERS = 'ABCD';
  // shapes drawn in a 100 × 90 box
  const SHAPES = {
    tri: 'M50 12 L88 78 L12 78 Z',
    quad: 'M18 20 L82 14 L88 76 L12 72 Z',
    rect: 'M14 22 H86 V70 H14 Z',
    pent: 'M50 10 L88 38 L74 80 L26 80 L12 38 Z',
    hex: 'M30 12 H70 L90 45 L70 78 H30 L10 45 Z',
    trap: 'M30 20 H70 L90 74 H10 Z',
    circle: 'C',
    open: 'M14 72 L30 16 L70 16 L86 72',
    curve: 'M14 74 L86 74 L86 40 Q50 -6 14 40 Z',
  };
  function shapeCell(type, label, mark) {
    const body = type === 'circle' ? `<circle cx="50" cy="45" r="34" fill="${FILL}" stroke="${INK}" stroke-width="3"/>`
      : `<path d="${SHAPES[type]}" fill="${type === 'open' ? 'none' : FILL}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    const ring = mark ? ` stroke="${mark}" stroke-width="4"` : ` stroke="#e5eadc" stroke-width="1.5"`;
    return `<rect x="2" y="2" width="96" height="86" rx="10" fill="white"${ring}/>${body}`;
  }
  PK.figures['perim-shapes'] = q => {
    const box = el('div', 'perim-shapes');
    q.shapes.forEach((t, i) => {
      const c = el('div', 'perim-shape');
      c.append(svg(`<svg viewBox="0 0 100 90" role="img" aria-label="图形 ${LETTERS[i]}">${shapeCell(t, LETTERS[i])}</svg>`, 'perim-shape-pic'));
      c.append(el('b', 'perim-letter', LETTERS[i]));
      box.append(c);
    });
    return box;
  };

  PK.figures['perim-poly'] = q => {
    const pts = q.poly.map(([x, y]) => `${fix(10 + x * 18)},${fix(10 + y * 18)}`).join(' ');
    return svg(`<svg viewBox="0 0 200 200" role="img" aria-label="一个多边形"><polygon points="${pts}" fill="${FILL}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></svg>`, 'perim-fig perim-poly');
  };

  PK.figures['perim-rect'] = q => {
    const { l, w, unit } = q.rect;
    const k = Math.min(160 / l, 110 / w), W = l * k, H = w * k, x0 = (200 - W) / 2, y0 = 22;
    let out = `<rect x="${fix(x0)}" y="${y0}" width="${fix(W)}" height="${fix(H)}" fill="${FILL}" stroke="${INK}" stroke-width="3.5"/>`;
    // right-angle marks in the corners
    for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + W, y0, -1, 1], [x0, y0 + H, 1, -1], [x0 + W, y0 + H, -1, -1]]) {
      out += `<path d="M${fix(cx + sx * 12)} ${fix(cy)}V${fix(cy + sy * 12)}H${fix(cx)}" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
    }
    out += `<text x="${fix(x0 + W / 2)}" y="${fix(y0 + H + 24)}" text-anchor="middle" font-size="18" font-weight="700" fill="${INK}">${l} ${unit}</text>`;
    if (l !== w) out += `<text x="${fix(x0 + W + 10)}" y="${fix(y0 + H / 2 + 6)}" font-size="18" font-weight="700" fill="${INK}">${w} ${unit}</text>`;
    return svg(`<svg viewBox="0 0 260 ${fix(y0 + H + 36)}" role="img" aria-label="${l === w ? '边长' + l + unit + '的正方形' : '长' + l + unit + '、宽' + w + unit + '的长方形'}">${out}</svg>`, 'perim-fig');
  };

  PK.figures['perim-join'] = q => {
    const j = q.join;
    const cellsOf = j.kind === 'grid' ? { cols: j.a, rows: j.b } : { cols: j.l, rows: j.w * 2 };
    const k = Math.min(30, 240 / cellsOf.cols, 150 / cellsOf.rows);
    const W = cellsOf.cols * k, H = cellsOf.rows * k, x0 = (260 - W) / 2, y0 = 12;
    let out = '';
    if (j.kind === 'grid') {
      for (let x = 0; x < j.a; x++) for (let y = 0; y < j.b; y++) {
        out += `<rect x="${fix(x0 + x * k)}" y="${fix(y0 + y * k)}" width="${fix(k)}" height="${fix(k)}" fill="${FILL}" stroke="${EDGE}" stroke-width="1.5"/>`;
      }
      out += `<rect x="${fix(x0)}" y="${y0}" width="${fix(W)}" height="${fix(H)}" fill="none" stroke="${INK}" stroke-width="3"/>`;
    } else {
      out += `<rect x="${fix(x0)}" y="${y0}" width="${fix(W)}" height="${fix(H / 2)}" fill="${FILL}" stroke="${INK}" stroke-width="3"/>`;
      out += `<rect x="${fix(x0)}" y="${fix(y0 + H / 2)}" width="${fix(W)}" height="${fix(H / 2)}" fill="#e3efd9" stroke="${INK}" stroke-width="3"/>`;
      out += `<path d="M${fix(x0)} ${fix(y0 + H / 2)}H${fix(x0 + W)}" stroke="${BAD}" stroke-width="3" stroke-dasharray="7 5"/>`;
      out += `<text x="${fix(x0 + W + 8)}" y="${fix(y0 + H / 4 + 6)}" font-size="16" font-weight="700" fill="${INK}">${j.w} 厘米</text>`;
      out += `<text x="130" y="${fix(y0 + H + 22)}" text-anchor="middle" font-size="16" font-weight="700" fill="${INK}">${j.l} 厘米</text>`;
    }
    const label = j.kind === 'grid' ? `${j.a * j.b} 个小正方形摆成 ${j.b} 排，每排 ${j.a} 个` : `两个长 ${j.l} 厘米、宽 ${j.w} 厘米的长方形拼在一起`;
    return svg(`<svg viewBox="0 0 260 ${fix(y0 + H + (j.kind === 'grid' ? 14 : 32))}" role="img" aria-label="${label}">${out}</svg>`, 'perim-fig');
  };
})();
