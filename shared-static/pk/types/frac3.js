// 分数初相识 (三年级上册·分数的初步认识). Needs frac.js (fractions in text are drawn stacked).
// Mode "frac3cut" 分一分·涂一涂: one whole thing (q.shape "circle" = a round 饼, "bar" = a strip). The child first picks
//   how many equal parts to cut it into (buttons q.choices), then taps parts to shade them (any parts). Picking another
//   number of parts starts again. Right when it is cut into q.b parts and exactly q.a parts are shaded.
//   Value {parts, on: [part indices]}.
// Mode "frac3share" 分一分（一些物体）: q.total copies of q.emoji are one whole. The child picks how many plates to share
//   them on (buttons q.choices; the things are dealt one by one, so a number that does not divide q.total gives plates
//   that are not equal), taps plates to pick some shares, then types how many things that is. Right when there are q.b
//   plates, exactly q.a plates are picked and the typed number is q.total ÷ q.b × q.a. Value {plates, on, typed}.
// Figure "frac3-pic": q.pics = [{shape: "circle" | "bar" | "grid" | "group", w (part weights, unequal when not all the
//   same) or parts, rows/cols (grid), emoji/groups/per (group), on: [shaded parts], label}] drawn side by side.
(() => {
  'use strict';
  const { el, button } = PK;
  const SVG = 'http://www.w3.org/2000/svg';
  const toggle = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const svgEl = (tag, attrs) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };

  // A circle cut into sectors with the given weights; tap(i) makes sector i a button.
  function pie(weights, on, tap, cls = '') {
    const svg = svgEl('svg', { viewBox: '-106 -106 212 212', class: 'frac3-pie ' + cls });
    const r = 100, sum = weights.reduce((x, y) => x + y, 0);
    if (weights.length === 1) {
      const c = svgEl('circle', { cx: 0, cy: 0, r, class: 'frac3-sector' + (on.includes(0) ? ' on' : '') });
      svg.append(c);
      return svg;
    }
    let acc = 0;
    weights.forEach((w, i) => {
      const t0 = (acc / sum) * 2 * Math.PI - Math.PI / 2;
      acc += w;
      const t1 = (acc / sum) * 2 * Math.PI - Math.PI / 2;
      const large = t1 - t0 > Math.PI ? 1 : 0;
      const p = svgEl('path', {
        d: `M0 0 L${(r * Math.cos(t0)).toFixed(2)} ${(r * Math.sin(t0)).toFixed(2)} `
          + `A${r} ${r} 0 ${large} 1 ${(r * Math.cos(t1)).toFixed(2)} ${(r * Math.sin(t1)).toFixed(2)} Z`,
        class: 'frac3-sector' + (on.includes(i) ? ' on' : ''),
      });
      if (tap) {
        p.setAttribute('role', 'button');
        p.setAttribute('tabindex', '0');
        p.setAttribute('aria-label', `第${i + 1}份${on.includes(i) ? '，已涂' : ''}`);
        p.addEventListener('click', () => tap(i));
        p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(i); } });
      }
      svg.append(p);
    });
    return svg;
  }

  // A strip cut into parts with the given weights; tap(i) makes part i a button.
  function strip(weights, on, tap, cls = '') {
    const row = el('div', 'frac3-strip ' + cls);
    row.style.gridTemplateColumns = weights.map(w => `${w}fr`).join(' ');
    weights.forEach((w, i) => {
      const c = 'frac3-cell' + (on.includes(i) ? ' on' : '');
      if (tap) {
        const b = button('', () => tap(i), c);
        b.setAttribute('aria-label', `第${i + 1}份${on.includes(i) ? '，已涂' : ''}`);
        row.append(b);
      } else row.append(el('span', c));
    });
    return row;
  }

  // ---------- frac3cut ----------
  const thing = q => q.thing || (q.shape === 'circle' ? '饼' : '纸条');
  PK.modes.frac3cut = {
    init: () => ({ parts: 0, on: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-frac3');
      wrap.append(el('p', 'prompt', q.prompt));
      const model = el('div', 'frac3-model');
      const pick = el('div', 'frac3-pick');
      pick.append(el('span', 'frac3-step', '① 平均分成'));
      for (const k of q.choices) {
        const b = button(`${k} 份`, () => ctx.change(s => { if (s.parts !== k) { s.parts = k; s.on = []; } }),
          'frac3-choice' + (a.parts === k ? ' on' : ''));
        b.disabled = ctx.locked;
        pick.append(b);
      }
      model.append(pick);
      const tap = ctx.locked || !a.parts ? null : i => ctx.change(s => (s.on = toggle(s.on, i)));
      const weights = Array(a.parts || 1).fill(1);
      model.append(q.shape === 'circle' ? pie(weights, a.on, tap, 'big') : strip(weights, a.on, tap, 'big'));
      let tip;
      if (!a.parts) tip = `先选：把这${q.unitWord || '个'}${thing(q)}平均分成几份？`;
      else tip = `② 平均分成了 ${a.parts} 份，已涂 ${a.on.length} 份${ctx.locked ? '' : '（点一下涂色，再点取消）'}`;
      model.append(el('p', 'frac3-count', tip));
      if (ctx.result && !ctx.result.correct) {
        model.append(el('p', 'frac3-why', `应该平均分成 ${q.b} 份，涂其中的 ${q.a} 份。`));
      }
      wrap.append(model);
      return wrap;
    },
    value(q, a) {
      if (!a.parts) return { incomplete: '先选平均分成几份。' };
      if (!a.on.length) return { incomplete: '分好了，再点一点，把要涂的几份涂上颜色。' };
      return { value: { parts: a.parts, on: [...a.on].sort((x, y) => x - y) } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.on) || v.parts !== q.b) return false;
      const ok = v.on.every(i => Number.isInteger(i) && i >= 0 && i < v.parts) && new Set(v.on).size === v.on.length;
      return ok && v.on.length === q.a;
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.on)) return '';
      const k = v.on.length;
      if (v.parts !== q.b) {
        if (v.parts === q.a && k === q.b) return `分子和分母弄反了：分母 ${q.b} 是平均分成 ${q.b} 份，分子 ${q.a} 是涂其中的 ${q.a} 份。`;
        if (v.parts === q.a) return `分母 ${q.b} 才是平均分的份数，要平均分成 ${q.b} 份，不是 ${q.a} 份。`;
        return `看分母：${q.a}/${q.b} 的分母是 ${q.b}，要平均分成 ${q.b} 份（你分成了 ${v.parts} 份）。`;
      }
      if (k === q.a) return '';
      if (q.kind === 'rest') {
        if (k === q.b - q.a) return `你涂的是吃掉的部分。吃了 ${q.b - q.a} 份，剩下的是 ${q.a} 份，要涂剩下的。`;
        return `吃了 ${q.b - q.a}/${q.b}，就是 ${q.b} 份里吃了 ${q.b - q.a} 份，剩下 ${q.a} 份（你涂了 ${k} 份）。`;
      }
      if (k === q.b) return `${q.b} 份全涂了，那是整个${thing(q)}。分子 ${q.a} 表示只涂其中的 ${q.a} 份。`;
      const why = q.kind === 'units' ? `${q.a} 个 1/${q.b} 就是 ${q.a} 份` : `分子 ${q.a} 表示涂 ${q.a} 份`;
      return k < q.a ? `还少涂了 ${q.a - k} 份：${why}。` : `多涂了 ${k - q.a} 份：${why}。`;
    },
  };

  // ---------- frac3share ----------
  // the things on each plate when q.total things are dealt one by one onto n plates
  const deal = (total, n) => Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
  PK.frac3Deal = deal;
  const want = q => (q.total / q.b) * q.a;
  PK.modes.frac3share = {
    init: () => ({ plates: 0, on: [], parts: [''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-frac3');
      wrap.append(el('p', 'prompt', q.prompt));
      const model = el('div', 'frac3-model');
      const pick = el('div', 'frac3-pick');
      pick.append(el('span', 'frac3-step', '① 平均分成'));
      for (const k of q.choices) {
        const b = button(`${k} 份`, () => ctx.change(s => { if (s.plates !== k) { s.plates = k; s.on = []; } }),
          'frac3-choice' + (a.plates === k ? ' on' : ''));
        b.disabled = ctx.locked;
        pick.append(b);
      }
      model.append(pick);
      if (!a.plates) {
        const pile = el('div', 'frac3-pile');
        for (let i = 0; i < q.total; i++) pile.append(el('span', 'frac3-thing', q.emoji));
        pile.setAttribute('aria-label', `${q.total} ${q.unit}${q.item}`);
        model.append(pile);
        model.append(el('p', 'frac3-count', `一共 ${q.total} ${q.unit}${q.item}，先选平均分成几份。`));
      } else {
        const counts = deal(q.total, a.plates);
        const plates = el('div', 'frac3-plates');
        counts.forEach((n, i) => {
          const picked = a.on.includes(i);
          const b = button('', () => ctx.change(s => (s.on = toggle(s.on, i))), 'frac3-plate' + (picked ? ' on' : ''));
          b.disabled = ctx.locked;
          b.setAttribute('aria-label', `第${i + 1}份，${n} ${q.unit}${picked ? '，已选' : ''}`);
          const items = el('span', 'frac3-plate-items');
          for (let k = 0; k < n; k++) items.append(el('span', 'frac3-thing', q.emoji));
          b.append(items, el('span', 'frac3-plate-n', `${n} ${q.unit}`));
          plates.append(b);
        });
        model.append(plates);
        const equal = counts.every(n => n === counts[0]);
        model.append(el('p', 'frac3-count' + (equal ? '' : ' warn'), equal
          ? `② 平均分成了 ${a.plates} 份，每份 ${counts[0]} ${q.unit}；已选 ${a.on.length} 份${ctx.locked ? '' : '（点一份选上，再点取消）'}`
          : `分成 ${a.plates} 份，每份不一样多，这不是平均分。换一个份数试试。`));
      }
      wrap.append(model);
      wrap.append(el('p', 'frac3-step frac3-ask', '③ 填一填'));
      wrap.append(PK.numberFields([{ before: `${q.a}/${q.b} 是`, answer: String(want(q)), unit: q.unit }], a, ctx));
      if (ctx.result && !ctx.result.correct) {
        wrap.append(el('p', 'frac3-why', `平均分成 ${q.b} 份，每份 ${q.total / q.b} ${q.unit}，取 ${q.a} 份是 ${want(q)} ${q.unit}。`));
      }
      return wrap;
    },
    value(q, a) {
      if (!a.plates) return { incomplete: '先选平均分成几份。' };
      if (!a.on.length) return { incomplete: '分好了，再点盘子，选出要的那几份。' };
      if (!a.parts[0]) return { incomplete: '最后把个数填在下面的空里。' };
      return { value: { plates: a.plates, on: [...a.on].sort((x, y) => x - y), typed: a.parts[0] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.on) || v.plates !== q.b) return false;
      const ok = v.on.every(i => Number.isInteger(i) && i >= 0 && i < v.plates) && new Set(v.on).size === v.on.length;
      return ok && v.on.length === q.a && PK.sameNumber(v.typed, want(q));
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.on)) return '';
      const per = q.total / q.b, t = Number(v.typed), k = v.on.length;
      if (v.plates !== q.b) {
        if (v.plates === q.a) return `分母 ${q.b} 才是平均分的份数：把 ${q.total} ${q.unit}平均分成 ${q.b} 份，不是 ${q.a} 份。`;
        if (q.total % v.plates) return `分成 ${v.plates} 份时每份不一样多，不是平均分。${q.a}/${q.b} 要平均分成 ${q.b} 份。`;
        return `看分母：${q.a}/${q.b} 是把这些${q.item}平均分成 ${q.b} 份（你分成了 ${v.plates} 份）。`;
      }
      if (k !== q.a) return `分子是 ${q.a}，要选其中的 ${q.a} 份（你选了 ${k} 份）。`;
      if (t === want(q)) return '';
      if (q.a > 1 && t === per) return `${per} ${q.unit}只是 1 份，也就是 1/${q.b}。${q.a}/${q.b} 是 ${q.a} 份：${per} × ${q.a} ＝ ${want(q)}。`;
      if (t === q.a) return `${q.a}/${q.b} 不是 ${q.a} ${q.unit}，是 ${q.a} 份。每份 ${per} ${q.unit}，${q.a} 份是 ${want(q)} ${q.unit}。`;
      if (t === q.total - want(q)) return `${t} ${q.unit}是没选的那几份。数一数选中的 ${q.a} 份，一共 ${want(q)} ${q.unit}。`;
      return `数一数选中的盘子：每份 ${per} ${q.unit}，${q.a} 份是 ${want(q)} ${q.unit}。`;
    },
  };

  // ---------- figure ----------
  function picture(p) {
    const box = el('div', 'frac3-pic-item');
    const on = p.on || [];
    if (p.shape === 'circle') box.append(pie(p.w || Array(p.parts).fill(1), on, null));
    else if (p.shape === 'bar') box.append(strip(p.w || Array(p.parts).fill(1), on, null));
    else if (p.shape === 'grid') {
      const g = el('div', 'frac3-grid');
      g.style.gridTemplateColumns = `repeat(${p.cols}, 1fr)`;
      for (let i = 0; i < p.rows * p.cols; i++) g.append(el('span', 'frac3-cell' + (on.includes(i) ? ' on' : '')));
      box.append(g);
    } else if (p.shape === 'group') {
      const g = el('div', 'frac3-groups');
      for (let i = 0; i < p.groups; i++) {
        const s = el('span', 'frac3-group' + (on.includes(i) ? ' on' : ''));
        for (let k = 0; k < p.per; k++) s.append(el('span', 'frac3-thing', p.emoji));
        g.append(s);
      }
      box.append(g);
    }
    if (p.label) box.append(el('span', 'frac3-pic-label', p.label));
    return box;
  }
  PK.figures['frac3-pic'] = q => {
    const box = el('div', 'frac3-pics' + (q.pics.length > 1 ? ' many' : '') + (q.pics.some(p => p.shape === 'group') ? ' wide' : ''));
    q.pics.forEach(p => box.append(picture(p)));
    return box;
  };
})();
