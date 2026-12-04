// 植树小队长 (五年级上册·数学广角 植树问题). Mode "plant": a road (q.shape "road", q.n intervals, so q.n + 1 points)
// or a closed loop (q.shape "circle" / "square", q.n points) with q.rule "both" | "none" | "one" | "loop". The child taps
// the points to plant or remove trees, then types how many trees there are. Right only when exactly the required
// points carry a tree ("one": either end may be the bare one) and the typed total is right.
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#3c4f47', ROAD = '#d9cfb8', GREEN = '#4f9a4a';
  const fix = n => Math.round(n * 10) / 10;
  const RULE = { both: '两端都要栽', none: '两端都不栽', one: '只栽一端（另一端不栽）', loop: '围成一圈栽' };

  const pointCount = q => (q.shape === 'road' ? q.n + 1 : q.n);
  // Every acceptable set of planted points, as sorted index lists.
  function wanted(q) {
    const all = [...Array(pointCount(q)).keys()];
    if (q.rule === 'both' || q.rule === 'loop') return [all];
    if (q.rule === 'none') return [all.slice(1, -1)];
    return [all.slice(0, -1), all.slice(1)];
  }
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const plantedOk = (q, planted) => wanted(q).some(w => same(w, planted));

  function positions(q) {
    if (q.shape === 'road') {
      const x0 = 26, x1 = 334;
      return [...Array(q.n + 1).keys()].map(i => [fix(x0 + ((x1 - x0) * i) / q.n), 92]);
    }
    if (q.shape === 'circle') {
      return [...Array(q.n).keys()].map(i => {
        const t = (Math.PI * 2 * i) / q.n - Math.PI / 2;
        return [fix(180 + 92 * Math.cos(t)), fix(136 + 92 * Math.sin(t))];
      });
    }
    // square: q.n points evenly on the perimeter, starting at the top-left corner
    const side = q.n / 4, s = 180, x0 = 90, y0 = 46;
    return [...Array(q.n).keys()].map(i => {
      const k = Math.floor(i / side), f = (i % side) / side;
      if (k === 0) return [fix(x0 + s * f), y0];
      if (k === 1) return [x0 + s, fix(y0 + s * f)];
      if (k === 2) return [fix(x0 + s - s * f), y0 + s];
      return [x0, fix(y0 + s - s * f)];
    });
  }

  function tree(x, y, color = GREEN, faded = false) {
    const o = faded ? ' opacity=".5" stroke-dasharray="3 2"' : '';
    return `<g${o}><rect x="${fix(x - 2.5)}" y="${fix(y - 14)}" width="5" height="14" fill="#8a6239"/>` +
      `<circle cx="${x}" cy="${fix(y - 22)}" r="11" fill="${color}" stroke="#2f6b2b" stroke-width="1.5"${faded ? ' fill-opacity=".35"' : ''}/></g>`;
  }

  // planted: indices with a tree; result: null while playing, else {want} to mark missing/extra trees
  function picture(q, planted, result) {
    const pts = positions(q);
    let body = '';
    if (q.shape === 'road') {
      body += `<rect x="14" y="84" width="332" height="16" rx="8" fill="${ROAD}"/>`;
      body += `<path d="M26 120V128H334V120" fill="none" stroke="${INK}" stroke-width="1.5"/><text x="180" y="146" text-anchor="middle" font-size="15" fill="${INK}">全长 ${q.length} ${q.unit}</text>`;
      const [ax] = pts[0], [bx] = pts[1];
      body += `<path d="M${fix(ax + 5)} 110H${fix(bx - 5)}" stroke="#c9792f" stroke-width="1.5" marker-end="url(#trees-arrow)" marker-start="url(#trees-arrow)"/>`;
    } else if (q.shape === 'circle') {
      body += `<circle cx="180" cy="136" r="92" fill="none" stroke="${ROAD}" stroke-width="16"/><circle cx="180" cy="136" r="60" fill="#f4d9e4"/><text x="180" y="132" text-anchor="middle" font-size="15" fill="${INK}">${q.place}</text><text x="180" y="152" text-anchor="middle" font-size="13" fill="${INK}">周长 ${q.length} ${q.unit}</text>`;
    } else {
      body += `<rect x="90" y="46" width="180" height="180" fill="none" stroke="${ROAD}" stroke-width="16" rx="4"/><rect x="112" y="68" width="136" height="136" fill="#cfe5f2"/><text x="180" y="132" text-anchor="middle" font-size="15" fill="${INK}">${q.place}</text><text x="180" y="152" text-anchor="middle" font-size="13" fill="${INK}">周长 ${q.length} ${q.unit}</text>`;
    }
    const want = result ? new Set(result.want) : null;
    pts.forEach(([x, y], i) => {
      const on = planted.includes(i);
      let mark = '';
      if (on) mark = tree(x, y, want && !want.has(i) ? '#d9735f' : GREEN);
      else if (want && want.has(i)) mark = tree(x, y, GREEN, true);
      body += `<g data-v="${i}" style="cursor:pointer"><circle cx="${x}" cy="${fix(y - 12)}" r="17" fill="transparent"/>` +
        `<circle cx="${x}" cy="${y}" r="4.5" fill="${on ? '#2f6b2b' : '#fff'}" stroke="${INK}" stroke-width="1.5"/>${mark}</g>`;
    });
    const h = q.shape === 'road' ? 156 : 248;
    return `<svg viewBox="0 ${q.shape === 'road' ? 40 : 0} 360 ${h - (q.shape === 'road' ? 40 : 0) + 4}" role="img" aria-label="${q.shape === 'road' ? '一条小路' : q.place}，可以点位置种树"><defs><marker id="trees-arrow" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="#c9792f"/></marker></defs>${body}</svg>`;
  }

  // When result is shown, choose the acceptable set closest to what was planted (for "one").
  function bestWant(q, planted) {
    const ws = wanted(q);
    const miss = w => w.filter(i => !planted.includes(i)).length + planted.filter(i => !w.includes(i)).length;
    return ws.reduce((a, b) => (miss(b) < miss(a) ? b : a));
  }

  PK.modes.plant = {
    init: () => ({ planted: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-plant');
      wrap.append(el('p', 'prompt', q.prompt));
      const tags = el('div', 'trees-tags');
      tags.append(el('span', 'trees-tag', `每隔 ${q.gap} ${q.unit}`), el('span', 'trees-tag rule', RULE[q.rule]));
      wrap.append(tags);
      const pic = svg(picture(q, a.planted, ctx.result ? { want: bestWant(q, a.planted) } : null), 'trees-pic');
      if (!ctx.locked) {
        pic.querySelectorAll('[data-v]').forEach(g => g.addEventListener('click', () => {
          const i = Number(g.dataset.v);
          ctx.change(s => {
            s.planted = s.planted.includes(i) ? s.planted.filter(v => v !== i) : [...s.planted, i].sort((x, y) => x - y);
          });
        }));
      }
      wrap.append(pic);
      wrap.append(el('p', 'trees-hint', ctx.locked ? '' : '点圆点种一棵树，再点一次拔掉。'));
      wrap.append(PK.numberFields([{ before: '一共要栽', answer: q.count, unit: '棵' }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.planted.length) return { incomplete: '先在图上点圆点种树，再提交。' };
      if (!a.parts[0]) return { incomplete: '再填一填一共要栽几棵。' };
      return { value: { planted: [...a.planted], total: a.parts[0] } };
    },
    check: (q, v) => plantedOk(q, v.planted) && PK.sameNumber(v.total, q.count),
    solution: q => q.answerText,
    describe: q => `${q.prompt}（每隔 ${q.gap} ${q.unit}，${RULE[q.rule]}）`,
    diagnose(q, v) {
      if (!plantedOk(q, v.planted)) {
        const last = pointCount(q) - 1;
        const ends = [0, last].filter(i => v.planted.includes(i)).length;
        if (q.rule === 'both' && ends < 2) return '两端都栽，起点和终点也要栽一棵。';
        if (q.rule === 'none' && ends) return '两端都不栽，起点和终点不能栽。';
        if (q.rule === 'one' && ends !== 1) return '只栽一端：起点和终点只能栽一个。';
        return '有的位置漏栽了，或者不该栽的地方栽了。每个圆点都要看一看。';
      }
      return `树种对了，一共是 ${q.count} 棵（你填的是 ${v.total}）。`;
    },
  };
})();
