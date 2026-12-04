// 数量关系小达人 (四年级上册·加法模型和乘法模型). Mode "relation": first tap the relation to use (three chips), then type
// the answer; both have to be right. The figure shows the model with one "？": a 线段图 (q.fig.kind "bar": 总量 and two
// 分量), a shop tag (kind "shop": 单价, 数量, 总价) or a road (kind "road": 速度, 时间, 路程). Figure "models-fig" draws q.fig
// above the options of a choice question.
(() => {
  'use strict';
  const { el, button, svg } = PK;
  const INK = '#3c4f47', ASK = '#c9792f';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const shown = (v, unit) => (v === null ? '？' : v) + ' ' + unit;
  const text = (x, y, s, { size = 14, anchor = 'middle', ask = false } = {}) =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${ask ? ASK : INK}"${ask ? ' font-weight="700"' : ''}>${esc(s)}</text>`;
  const brace = (x0, x1, y) => {
    const m = (x0 + x1) / 2;
    return `<path d="M${x0} ${y}Q${x0} ${y + 9} ${x0 + 9} ${y + 9}L${m - 9} ${y + 9}Q${m} ${y + 9} ${m} ${y + 18}Q${m} ${y + 9} ${m + 9} ${y + 9}L${x1 - 9} ${y + 9}Q${x1} ${y + 9} ${x1} ${y}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
  };

  // 线段图: the whole bar is the 总量, cut into two 分量; names and numbers above, the 总量 under a brace.
  function barSvg(f) {
    const x0 = 20, x1 = 320, y = 52, h = 22;
    const cut = Math.round(x0 + (x1 - x0) * Math.min(0.72, Math.max(0.28, f.split)));
    const [a, b] = f.parts;
    let out = `<rect x="${x0}" y="${y}" width="${cut - x0}" height="${h}" fill="#f6cfaa" stroke="${INK}" stroke-width="1.6"/>` +
      `<rect x="${cut}" y="${y}" width="${x1 - cut}" height="${h}" fill="#bcdcf2" stroke="${INK}" stroke-width="1.6"/>`;
    for (const [part, from, to] of [[a, x0, cut], [b, cut, x1]]) {
      const m = (from + to) / 2;
      out += text(m, 20, part.label, { size: 15 }) + text(m, 41, shown(part.value, f.unit), { size: 17, ask: part.value === null });
    }
    out += brace(x0, x1, y + h + 6) + text((x0 + x1) / 2, y + h + 47, `${f.totalLabel} ${shown(f.total, f.unit)}`, { size: 17, ask: f.total === null });
    return `<svg viewBox="0 0 340 130" role="img" aria-label="线段图">${out}</svg>`;
  }

  // 商店: the goods and three tags, one of them a "？".
  function shopBox(f) {
    const box = el('div', 'models-shop');
    const goods = el('div', 'models-goods');
    goods.append(el('span', 'models-emoji', f.emoji), el('span', 'models-name', f.name));
    box.append(goods);
    const tags = el('div', 'models-tags');
    for (const [name, value, unit] of [['单价', f.price, `元/${f.unit}`], ['数量', f.count, f.unit], ['总价', f.total, '元']]) {
      const tag = el('div', 'models-tag' + (value === null ? ' ask' : ''));
      tag.append(el('span', 'models-tag-name', name), el('b', '', shown(value, unit)));
      tags.append(tag);
    }
    box.append(tags);
    return box;
  }

  // 公路: who is travelling, the 速度 and 时间 above the road, the 路程 under it.
  function roadSvg(f) {
    const x0 = 24, x1 = 316;
    const out =
      text(x0, 22, `速度：${shown(f.speed, f.speedUnit)}`, { size: 16, anchor: 'start', ask: f.speed === null }) +
      text(x1, 22, `时间：${shown(f.time, f.timeUnit)}`, { size: 16, anchor: 'end', ask: f.time === null }) +
      `<rect x="${x0 - 8}" y="62" width="${x1 - x0 + 16}" height="26" rx="5" fill="#9aa59f"/>` +
      `<path d="M${x0} 75H${x1}" stroke="#f4f1e6" stroke-width="2.5" stroke-dasharray="12 9"/>` +
      `<path d="M${x0} 88V40" stroke="${INK}" stroke-width="2"/><path d="M${x0} 40l16 6l-16 6z" fill="#d9584a"/>` +
      `<path d="M${x1} 88V40" stroke="${INK}" stroke-width="2"/><path d="M${x1} 40l16 6l-16 6z" fill="#58a05b"/>` +
      `<text x="${x0 + 22}" y="72" font-size="38">${f.emoji}</text>` +
      brace(x0, x1, 94) + text((x0 + x1) / 2, 134, `路程：${shown(f.distance, f.distanceUnit)}`, { size: 16, ask: f.distance === null });
    return `<svg viewBox="0 0 340 144" role="img" aria-label="${esc(f.who)}行路示意图">${out}</svg>`;
  }

  function figure(f) {
    if (f.kind === 'bar') return svg(barSvg(f), 'models-pic');
    if (f.kind === 'road') return svg(roadSvg(f), 'models-pic');
    if (f.kind === 'shop') return shopBox(f);
    throw Error('未知的数量关系图：' + f.kind);
  }
  PK.figures['models-fig'] = q => figure(q.fig);

  PK.modes.relation = {
    init(q, ctx) {
      if (ctx && ctx.view) ctx.view.chips = PK.shuffle(q.relations);
      return { chip: null, parts: [''], active: 0 };
    },
    render(q, a, ctx) {
      const wrap = el('div', 'q-relation');
      wrap.append(el('p', 'prompt', q.prompt), figure(q.fig));
      wrap.append(el('p', 'models-step', '① 选一选：用哪个关系式？'));
      const chips = el('div', 'models-chips');
      for (const r of ctx.view?.chips || q.relations) {
        let cls = 'card models-chip' + (a.chip === r ? ' selected' : '');
        if (ctx.result) cls = 'card models-chip' + (r === q.relation ? ' right' : a.chip === r ? ' wrong' : '');
        const b = button(r, () => ctx.change(s => (s.chip = r)), cls);
        b.setAttribute('aria-pressed', String(a.chip === r));
        b.disabled = ctx.locked;
        chips.append(b);
      }
      wrap.append(chips, el('p', 'models-step', '② 算一算：得数是多少？'));
      wrap.append(PK.numberFields(q.fields, a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.chip) return { incomplete: '先点选要用的关系式。' };
      if (!a.parts[0]) return { incomplete: '再算出得数，填在下面。' };
      return { value: { relation: a.chip, answer: a.parts[0] } };
    },
    check: (q, value) => value.relation === q.relation && PK.sameNumber(value.answer, q.fields[0].answer),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      const relOk = value.relation === q.relation, numOk = PK.sameNumber(value.answer, q.fields[0].answer);
      if (relOk && numOk) return '';
      if (!relOk && numOk) return `得数对了，但关系式选错了，应该用“${q.relation}”。`;
      if (!relOk) return `关系式选错了，应该用“${q.relation}”。`;
      return `关系式选对了，得数算错了（你填的是 ${value.answer}）。`;
    },
  };
})();
