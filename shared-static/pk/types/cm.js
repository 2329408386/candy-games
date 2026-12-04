// 厘米和米 (二年级上册·第四单元 厘米和米、身体上的尺子). Mode "span" on a centimetre ruler 0—q.max:
// q.kind "read": an object (q.object, q.look) lies from q.start to q.end above the ruler; the child types its length,
//   right when it is q.end − q.start (the left end need not be at 0).
// q.kind "draw": a segment starts at q.start; the child taps a tick to set the other end (tap again to move, or the
//   ←/→ buttons), right when the segment is q.len centimetres long.
// Figure "cm-segs": points and segments to count (q.shape "line" with q.points points, "triangle", "square", "square-diag").
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#3c4f47', WOOD = '#f6e3a8', EDGE = '#b8913a', LINE = '#2f6fb0', GOOD = '#3f9a52', BAD = '#d9735f';
  const fix = n => Math.round(n * 10) / 10;
  const X0 = 22, X1 = 338, TOP = 78;
  const X = (q, c) => fix(X0 + (c * (X1 - X0)) / q.max);
  const LOOKS = {
    pencil: { fill: '#f2b33d', tip: true, label: '铅笔' },
    crayon: { fill: '#e2685b', tip: true, label: '蜡笔' },
    ribbon: { fill: '#c77ac9', tip: false, label: '丝带' },
    eraser: { fill: '#8cc6e8', tip: false, label: '橡皮' },
    key: { fill: '#d7b65a', tip: false, label: '钥匙' },
    leaf: { fill: '#7fbf6a', tip: false, label: '树叶' },
  };

  function ruler(q, extra) {
    let s = `<rect x="${X0 - 12}" y="${TOP}" width="${X1 - X0 + 24}" height="58" rx="6" fill="${WOOD}" stroke="${EDGE}" stroke-width="1.5"/>`;
    for (let c = 0; c <= q.max; c++) {
      const x = X(q, c);
      s += `<path d="M${x} ${TOP}V${TOP + 17}" stroke="${INK}" stroke-width="1.6"/>`;
      s += `<text x="${x}" y="${TOP + 37}" text-anchor="middle" font-size="${q.max > 12 ? 13 : 16}" font-weight="${q.max > 12 ? 400 : 600}" fill="${INK}">${c}</text>`;
      if (c < q.max) {
        const h = fix(x + (X(q, 1) - X(q, 0)) / 2);
        s += `<path d="M${h} ${TOP}V${TOP + 9}" stroke="${INK}" stroke-width="1" opacity=".45"/>`;
      }
    }
    s += `<text x="${X0 - 6}" y="${TOP + 53}" font-size="11" fill="${INK}" opacity=".75">厘米</text>`;
    return s + (extra || '');
  }

  // The object of a "read" question, from q.start to q.end, with dashed guides down to the ruler.
  function object(q) {
    const a = X(q, q.start), b = X(q, q.end), y = 40;
    let s = `<path d="M${a} ${y + 14}V${TOP}M${b} ${y + 14}V${TOP}" stroke="#7d8b84" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    if (q.look === 'segment') {
      s += `<path d="M${a} ${y + 8}H${b}" stroke="${LINE}" stroke-width="3"/><path d="M${a} ${y}V${y + 16}M${b} ${y}V${y + 16}" stroke="${LINE}" stroke-width="2.4"/>`;
      return s;
    }
    const look = LOOKS[q.look];
    const tipW = look.tip ? Math.min(16, (b - a) / 3) : 0;
    const body = fix(b - a - tipW);
    s += `<rect x="${a}" y="${y}" width="${body}" height="16" rx="${look.tip ? 2 : 6}" fill="${look.fill}" stroke="${INK}" stroke-width="1.2"/>`;
    if (look.tip) s += `<path d="M${fix(a + body)} ${y}L${b} ${y + 8}L${fix(a + body)} ${y + 16}Z" fill="#f3d9b0" stroke="${INK}" stroke-width="1.2"/>`;
    return s;
  }

  // A segment from q.start to end (null: only the start point), plus the right one dashed after a wrong answer.
  function segment(q, end, result) {
    const y = 58, a = X(q, q.start);
    let s = '';
    if (result && !result.ok) {
      const w = X(q, q.start + q.len);
      s += `<path d="M${a} ${y - 14}H${w}" stroke="${GOOD}" stroke-width="3" stroke-dasharray="6 4"/><circle cx="${w}" cy="${y - 14}" r="4" fill="${GOOD}"/><text x="${w}" y="${y - 22}" text-anchor="middle" font-size="14" font-weight="600" fill="${GOOD}">应画到 ${q.start + q.len}</text>`;
    }
    if (end != null) {
      const b = X(q, end), color = result ? (result.ok ? GOOD : BAD) : LINE;
      s += `<path d="M${a} ${y}H${b}" stroke="${color}" stroke-width="3.4"/><circle cx="${b}" cy="${y}" r="5" fill="${color}"/>`;
      s += `<path d="M${b} ${y + 6}V${TOP}" stroke="${color}" stroke-width="1.2" stroke-dasharray="3 3"/>`;
    }
    s += `<circle cx="${a}" cy="${y}" r="5" fill="${INK}"/><path d="M${a} ${y + 6}V${TOP}" stroke="${INK}" stroke-width="1.2" stroke-dasharray="3 3"/>`;
    return s;
  }

  const frame = (body, label) =>
    `<svg viewBox="0 18 360 122" role="img" aria-label="${label}">${body}</svg>`;

  PK.modes.span = {
    init: () => ({ parts: [''], active: 0, end: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-span');
      wrap.append(el('p', 'prompt', q.prompt));
      if (q.kind === 'read') {
        wrap.append(svg(frame(ruler(q, object(q)), `${q.object}放在直尺上`), 'cm-pic'));
        wrap.append(PK.numberFields([{ before: q.object + '长', answer: q.end - q.start, unit: '厘米' }], a, ctx));
        return wrap;
      }
      const result = ctx.result ? { ok: a.end != null && Math.abs(a.end - q.start) === q.len } : null;
      const pic = svg(frame(ruler(q, segment(q, a.end, result) + taps(q)), '直尺，点刻度画线段'), 'cm-pic');
      if (!ctx.locked) {
        pic.querySelectorAll('[data-c]').forEach(r => r.addEventListener('click', () => {
          const c = Number(r.dataset.c);
          if (c !== q.start) ctx.change(s => (s.end = c));
        }));
      }
      wrap.append(pic);
      if (ctx.locked) {
        if (a.end != null) wrap.append(el('p', 'cm-hint', `你画的线段从 ${q.start} 到 ${a.end}，长 ${Math.abs(a.end - q.start)} 厘米。`));
        return wrap;
      }
      const row = el('div', 'cm-nudge');
      const move = d => ctx.change(s => {
        const next = (s.end == null ? q.start : s.end) + d;
        if (next >= 0 && next <= q.max && next !== q.start) s.end = next;
      });
      row.append(button('← 左移一格', () => move(-1), 'cm-btn'), button('右移一格 →', () => move(1), 'cm-btn'));
      wrap.append(row);
      wrap.append(el('p', 'cm-hint', a.end == null ? `黑点在 ${q.start}，点尺子上的刻度定出另一个端点。` : '点别的刻度可以改，也可以用下面的按钮移动。'));
      return wrap;
    },
    value(q, a) {
      if (q.kind === 'read') return a.parts[0] ? { value: { length: a.parts[0] } } : { incomplete: '先填一填有几厘米，再提交。' };
      return a.end == null ? { incomplete: '在尺子上点一下，定出线段的另一个端点。' } : { value: { end: a.end } };
    },
    check(q, v) {
      if (q.kind === 'read') return PK.sameNumber(v.length, q.end - q.start);
      return Math.abs(v.end - q.start) === q.len;
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (q.kind === 'read') {
        const n = Number(v.length), len = q.end - q.start;
        if (q.start && n === q.end) return `左边没有对着 0，要用右边减左边：${q.end}－${q.start}＝${len}（厘米）。`;
        if (n === q.start) return `${q.start} 是左端对着的刻度，要看右端：${q.end}－${q.start}＝${len}（厘米）。`;
        return `从 ${q.start} 到 ${q.end} 有 ${len} 个 1 厘米，是 ${len} 厘米。`;
      }
      const got = Math.abs(v.end - q.start);
      if (q.start && v.end === q.len) return `从 ${q.start} 开始画，终点应该在 ${q.start}＋${q.len}＝${q.start + q.len}。`;
      return `你画了 ${got} 厘米，要画 ${q.len} 厘米：从 ${q.start} 画到 ${q.start + q.len}。`;
    },
  };

  // Invisible tap strips, one per centimetre tick (not the start).
  function taps(q) {
    const w = (X1 - X0) / q.max;
    let s = '';
    for (let c = 0; c <= q.max; c++) {
      if (c === q.start) continue;
      s += `<rect data-c="${c}" x="${fix(X(q, c) - w / 2)}" y="20" width="${fix(w)}" height="118" fill="transparent" style="cursor:pointer"/>`;
    }
    return s;
  }

  // ---- figure: count the segments ----
  function segPoints(q) {
    if (q.shape === 'line') {
      const n = q.points;
      return { pts: [...Array(n).keys()].map(i => [fix(40 + (280 * i) / (n - 1)), 60]), edges: [[0, n - 1]], names: 'ABCDE' };
    }
    if (q.shape === 'triangle') return { pts: [[180, 18], [80, 110], [280, 110]], edges: [[0, 1], [1, 2], [2, 0]] };
    const sq = [[120, 20], [240, 20], [240, 116], [120, 116]];
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0]];
    if (q.shape === 'square-diag') edges.push([0, 2]);
    return { pts: sq, edges };
  }
  PK.figures['cm-segs'] = q => {
    const { pts, edges } = segPoints(q);
    let s = edges.map(([i, j]) => `<path d="M${pts[i][0]} ${pts[i][1]}L${pts[j][0]} ${pts[j][1]}" stroke="${LINE}" stroke-width="3"/>`).join('');
    s += pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="5" fill="${INK}"/>` +
      (q.shape === 'line' ? `<text x="${x}" y="${y + 26}" text-anchor="middle" font-size="15" fill="${INK}">${'ABCDE'[i]}</text>` : '')).join('');
    const h = q.shape === 'line' ? 100 : 136;
    return svg(`<svg viewBox="0 0 360 ${h}" role="img" aria-label="数一数图中的线段">${s}</svg>`, 'cm-fig');
  };
})();
