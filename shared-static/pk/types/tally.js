// 统计小调查 (三年级下册·第五单元 数据的收集与整理). Mode "tally": q.votes is a row of vote cards (indexes into q.cats,
// each {e, name}). The child records them in order: each tap on a category's 「记一笔」 row adds one stroke to its 正
// (strokes drawn 一 丨 一 丨 一, five make one 正) and ticks off the next card; 「撤销」 takes the last stroke back. Then the
// numbers asked in q.fields (q.ask lists the category of each field) go in number boxes. Right only when every
// category has exactly as many strokes as cards and every typed number is right. Value {log: [cat…], typed: [..]}.
// Figures: tally-table (复式统计表 from q.table with 合计 row and column; q.table.blanks cells show ①②),
// tally-list (q.data.values as number chips) and tally-strokes (q.strokes drawn as 正 strokes).
(() => {
  'use strict';
  const { el, button } = PK;
  const SVG = 'http://www.w3.org/2000/svg';
  // the five strokes of 正 in writing order, in a 40×40 box
  const STROKES = ['M7 6H33', 'M20 6V34', 'M20 20H31', 'M10 21V34', 'M4 34H36'];

  PK.tallyStrokes = (n, cls = '') => {
    const box = el('span', 'tally-zheng ' + cls);
    box.setAttribute('aria-label', `${n} 笔`);
    for (let g = 0; g < Math.ceil(n / 5); g++) {
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('viewBox', '0 0 40 40');
      svg.setAttribute('aria-hidden', 'true');
      for (let s = 0; s < Math.min(5, n - g * 5); s++) {
        const p = document.createElementNS(SVG, 'path');
        p.setAttribute('d', STROKES[s]);
        svg.append(p);
      }
      box.append(svg);
    }
    if (!n) box.append(el('span', 'tally-none', '还没记'));
    return box;
  };

  const realCounts = q => q.cats.map((_, i) => q.votes.filter(v => v === i).length);
  const logCounts = (q, log) => q.cats.map((_, i) => log.filter(v => v === i).length);
  const zh = n => '正'.repeat(Math.floor(n / 5)) + ['', '一', '丅', '下', '止'][n % 5];

  PK.modes.tally = {
    init: q => ({ log: [], parts: q.fields.map(() => ''), active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-tally');
      wrap.append(el('p', 'prompt', q.prompt));
      const cards = el('div', 'tally-cards');
      q.votes.forEach((v, i) => {
        let cls = 'tally-card';
        if (i < a.log.length) cls += ' done';
        if (i === a.log.length && !ctx.locked) cls += ' next';
        if (ctx.result && i < a.log.length && a.log[i] !== v) cls += ' miss';
        if (ctx.result && i >= a.log.length) cls += ' skipped';
        const c = el('span', cls, q.cats[v].e);
        c.setAttribute('aria-label', `第 ${i + 1} 张：${q.cats[v].name}`);
        cards.append(c);
      });
      wrap.append(cards);
      wrap.append(el('div', 'tally-hint', ctx.locked ? '' : a.log.length < q.votes.length
        ? `看亮框里的第 ${a.log.length + 1} 张，在下面它的那一行记一笔。` : '每张都记好了，数一数，填在下面。'));
      const sheet = el('div', 'tally-sheet');
      const counts = logCounts(q, a.log), real = realCounts(q);
      q.cats.forEach((cat, i) => {
        let cls = 'tally-row';
        if (ctx.result) cls += counts[i] === real[i] ? ' right' : ' wrong';
        const row = button('', () => ctx.change(s => { if (s.log.length < q.votes.length + 5) s.log.push(i); }), cls);
        row.disabled = ctx.locked;
        row.setAttribute('aria-label', `${cat.name}记一笔，已记 ${counts[i]} 笔`);
        const label = el('span', 'tally-label');
        label.append(el('span', 'tally-emoji', cat.e), el('span', 'tally-name', cat.name));
        row.append(label, PK.tallyStrokes(counts[i]));
        if (!ctx.locked) row.append(el('span', 'tally-plus', '＋1'));
        if (ctx.result && counts[i] !== real[i]) row.append(el('span', 'tally-real', `应是 ${real[i]}`));
        sheet.append(row);
      });
      wrap.append(sheet);
      if (!ctx.locked) {
        const tools = el('div', 'tally-tools');
        const undo = button('↶ 撤销一笔', () => ctx.change(s => s.log.pop()), 'tally-tool');
        undo.disabled = !a.log.length;
        const clear = button('重新记', () => ctx.change(s => (s.log = [])), 'tally-tool');
        clear.disabled = !a.log.length;
        tools.append(undo, clear);
        wrap.append(tools);
      }
      wrap.append(PK.numberFields(q.fields, a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.log.length) return { incomplete: '先看卡片，一张一张画“正”字记下来。' };
      if (a.parts.some(v => !v)) return { incomplete: '记好了，再把数填在下面的空里。' };
      return { value: { log: [...a.log], typed: [...a.parts] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.log) || !Array.isArray(v.typed)) return false;
      const c = logCounts(q, v.log), r = realCounts(q);
      return c.every((n, i) => n === r[i]) && v.log.length === q.votes.length
        && q.fields.every((f, i) => PK.sameNumber(v.typed[i], f.answer));
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.log)) return '';
      const n = q.votes.length, c = logCounts(q, v.log), r = realCounts(q);
      if (v.log.length < n) return `漏记了：一共 ${n} 张卡片，只记了 ${v.log.length} 笔。一张记一笔，不要漏。`;
      if (v.log.length > n) return `多记了：一共 ${n} 张卡片，却记了 ${v.log.length} 笔。每张只记一次。`;
      const bad = q.cats.map((cat, i) => (c[i] !== r[i] ? `${cat.name}应有 ${r[i]} 笔，记成了 ${c[i]} 笔` : '')).filter(Boolean);
      if (bad.length) return `有的记到别的行里了：${bad.join('，')}。对着卡片，一个一个记。`;
      for (let k = 0; k < q.fields.length; k++) {
        const want = Number(q.fields[k].answer), t = Number(v.typed[k]);
        if (t === want) continue;
        const name = q.cats[q.ask[k]].name;
        if (want >= 5 && t === Math.floor(want / 5) + (want % 5)) return `一个“正”字是 5，不是 1：${name} ${zh(want)} 是 ${want}。`;
        return `数一数${name}的笔数：${zh(want)}，5 个 5 个地数，是 ${want}。`;
      }
      return '';
    },
  };

  // ---- figures ----
  PK.figures['tally-table'] = q => {
    const t = q.table;
    const box = el('div', 'tally-table-box');
    box.append(el('div', 'tally-table-name', t.name));
    const table = el('table', 'tally-table');
    const head = el('tr');
    head.append(el('th', 'tally-corner', '项目'), ...t.cols.map(c => el('th', '', c)), el('th', 'tally-sum', '合计'));
    table.append(head);
    const grid = t.cells.map(r => [...r, r.reduce((x, y) => x + y, 0)]);
    grid.push(grid[0].map((_, c) => grid.reduce((s, r) => s + r[c], 0)));
    const blanks = t.blanks || [];
    grid.forEach((row, r) => {
      const tr = el('tr', r === grid.length - 1 ? 'tally-sumrow' : '');
      tr.append(el('th', '', r === grid.length - 1 ? '合计' : t.rows[r]));
      row.forEach((v, c) => {
        const k = blanks.findIndex(b => b[0] === r && b[1] === c);
        const td = el('td', (c === row.length - 1 ? 'tally-sum' : '') + (k >= 0 ? ' tally-blank' : ''));
        td.append(k >= 0 ? el('span', 'tally-mark', '①②③'[k]) : String(v));
        tr.append(td);
      });
      table.append(tr);
    });
    box.append(table);
    box.append(el('div', 'tally-table-unit', '单位：人'));
    return box;
  };

  PK.figures['tally-list'] = q => {
    const box = el('div', 'tally-list');
    q.data.values.forEach(v => box.append(el('span', 'tally-chip', String(v))));
    return box;
  };

  PK.figures['tally-strokes'] = q => {
    const box = el('div', 'tally-strokes-fig');
    box.append(PK.tallyStrokes(q.strokes, 'big'));
    return box;
  };
})();
