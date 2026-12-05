// 余数小管家 (二年级下册·第一单元 有余数的除法). Two hands-on modes:
// Mode "remain" (分一分), two kinds:
//   q.kind "plates": share q.total items equally among q.n plates. "每盘放 1 个" deals one round (only while at least
//     q.n are left), tapping a plate puts one item on it, "－" takes one back. Leftovers stay in the 「剩下」 area.
//   q.kind "groups": every q.n items make one group. "分出一份" takes q.n items from the pile, "拿回一份" undoes.
//   Then the child types 商 and 余数 (q.total ÷ q.n ＝ 商……余数). Right when every plate / group holds the same number,
//   fewer than q.n are left (no more round can be dealt), and both numbers are right. Value {held, typed: [商, 余数]}.
// Mode "longdiv" (列竖式): a drawn 竖式 for q.total ÷ q.n with three boxes — 商 (above the ones), 商×除数的积 (under the
//   dividend) and 余数 (under the line) — filled in the order 一商、二乘、三减、四比. Value [商, 积, 余数].
(() => {
  'use strict';
  const { el, button } = PK;
  const HOLDER = { plate: { icon: '🍽️', name: '盘' }, kid: { icon: '🧒', name: '号' }, box: { icon: '📦', name: '盒' } };
  const sum = list => list.reduce((s, n) => s + n, 0);
  const split = q => ({ quot: Math.floor(q.total / q.n), rem: q.total % q.n });

  const items = (n, item, cls = 'remain-item') => {
    const box = el('span', 'remain-items');
    for (let i = 0; i < n; i++) box.append(el('span', cls, item));
    return box;
  };

  // the shared number pad for the two modes; keys go into parts[active], then the cursor moves on when asked to
  function keypad(a, ctx, digits, advance) {
    const pad = el('div', 'keypad fill-pad');
    for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '⌫']) {
      pad.append(button(key, () => ctx.change(s => {
        const now = s.parts[s.active] || '';
        if (key === '清空') s.parts[s.active] = '';
        else if (key === '⌫') s.parts[s.active] = now.slice(0, -1);
        else if (now.length < digits[s.active]) {
          s.parts[s.active] = now + key;
          if (advance && s.parts[s.active].length === digits[s.active] && s.active < s.parts.length - 1) s.active++;
        }
      }), 'key'));
    }
    return pad;
  }

  // ---------------- remain: 分一分 ----------------
  function fair(q, held) {
    if (q.kind === 'plates') return held.length === q.n && held.every(n => n === held[0]);
    return held.every(n => n === q.n);
  }
  function remainWhy(q, v) {
    const { quot, rem } = split(q);
    const left = q.total - sum(v.held);
    const unit = q.unit;
    if (!fair(q, v.held)) return q.kind === 'plates' ? '每盘分得不一样多，不是平均分。' : `每份要正好是 ${q.n} ${unit}。`;
    if (left >= q.n) {
      return q.kind === 'plates' ? `还剩 ${left} ${unit}，够每盘再放 1 ${unit}，要接着分。剩下的要比 ${q.n} 少才分完。`
        : `还剩 ${left} ${unit}，还够再分出一份，要接着分。剩下的要比 ${q.n} 少才分完。`;
    }
    const [t, r] = v.typed;
    if (PK.sameNumber(t, quot) && PK.sameNumber(r, rem)) return '';
    if (PK.sameNumber(t, rem) && PK.sameNumber(r, quot)) return `商和余数填反了：${q.total}÷${q.n}＝${quot}……${rem}，余数写在后面。`;
    if (PK.sameNumber(t, q.n)) return `${q.n} 是除数（题目给的），商是${q.kind === 'plates' ? '每盘分到几' : '分成了几份'}：${quot}。`;
    if (!PK.sameNumber(t, quot)) return `分得对，商填错了：${q.kind === 'plates' ? `每盘 ${quot} ${unit}` : `分成了 ${quot} 份`}，商是 ${quot}。`;
    if (Number(r) >= q.n) return `余数一定比除数小：余数不能是 ${r}。剩下 ${rem} ${unit}，余数是 ${rem}。`;
    return `余数是剩下的个数：剩下 ${rem} ${unit}，${q.total}÷${q.n}＝${quot}……${rem}。`;
  }

  PK.modes.remain = {
    init: q => ({ held: q.kind === 'plates' ? Array(q.n).fill(0) : [], parts: ['', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-remain');
      wrap.append(el('p', 'prompt', q.prompt));
      const left = q.total - sum(a.held);
      const pile = el('div', 'remain-pile');
      pile.append(el('b', 'remain-pile-title', left ? `剩下 ${left} ${q.unit}` : '一个也不剩'));
      if (left) pile.append(items(left, q.item));
      wrap.append(pile);

      const tools = el('div', 'remain-tools');
      if (q.kind === 'plates') {
        const h = HOLDER[q.holder];
        const name = q.holder === 'kid' ? '人' : h.name;
        const round = button(left >= q.n ? `每${name}放 1 ${q.unit}` : `不够每${name}再放 1 ${q.unit}了`, () => ctx.change(s => {
          if (q.total - sum(s.held) >= q.n) s.held = s.held.map(n => n + 1);
        }), 'remain-tool');
        round.disabled = ctx.locked || left < q.n;
        tools.append(round);
      } else {
        const pack = button(left >= q.n ? `分出一份（${q.n} ${q.unit}）` : `不够 ${q.n} ${q.unit}了`, () => ctx.change(s => {
          if (q.total - sum(s.held) >= q.n) s.held.push(q.n);
        }), 'remain-tool');
        pack.disabled = ctx.locked || left < q.n;
        const undo = button('拿回一份', () => ctx.change(s => s.held.pop()), 'remain-tool');
        undo.disabled = ctx.locked || !a.held.length;
        tools.append(pack, undo);
      }
      const reset = button('重新分', () => ctx.change(s => (s.held = q.kind === 'plates' ? Array(q.n).fill(0) : [])), 'remain-tool ghost');
      reset.disabled = ctx.locked || !sum(a.held);
      tools.append(reset);
      wrap.append(tools);

      const shelf = el('div', 'remain-shelf' + (q.kind === 'groups' ? ' groups' : ''));
      const good = ctx.result ? fair(q, a.held) && left < q.n : null;
      const mark = good === null ? '' : good ? ' right' : ' wrong';
      if (q.kind === 'plates') {
        const h = HOLDER[q.holder];
        a.held.forEach((n, i) => {
          const card = el('div', 'remain-holder' + mark);
          const add = button('', () => ctx.change(s => {
            if (q.total - sum(s.held) > 0) s.held[i] += 1;
          }), 'remain-plate');
          add.disabled = ctx.locked || !left;
          add.setAttribute('aria-label', `给第 ${i + 1} 份放 1 ${q.unit}，现在有 ${n} ${q.unit}`);
          add.append(el('span', 'remain-holder-icon', h.icon),
            el('span', 'remain-holder-name', q.holder === 'kid' ? `${i + 1}号` : `第${i + 1}${h.name}`),
            items(n, q.item, 'remain-item small'));
          const back = button('－', () => ctx.change(s => (s.held[i] = Math.max(0, s.held[i] - 1))), 'remain-back');
          back.disabled = ctx.locked || !n;
          back.setAttribute('aria-label', `从第 ${i + 1} 份拿回 1 ${q.unit}`);
          card.append(add, back);
          shelf.append(card);
        });
      } else {
        if (!a.held.length) shelf.append(el('p', 'remain-empty', `还没有分，点“分出一份”。`));
        a.held.forEach((n, i) => {
          const card = el('div', 'remain-holder group' + mark);
          card.append(el('span', 'remain-holder-name', `第${i + 1}份`), items(n, q.item, 'remain-item small'));
          shelf.append(card);
        });
      }
      wrap.append(shelf);
      wrap.append(PK.numberFields([{ before: `${q.total}÷${q.n}＝`, answer: String(split(q).quot) },
        { before: '……', answer: String(split(q).rem) }], a, ctx, { digits: 2 }));
      return wrap;
    },
    value(q, a) {
      if (!sum(a.held)) return { incomplete: '先动手分一分，再填商和余数。' };
      if (!a.parts[0] || !a.parts[1]) return { incomplete: '分好了，再把商和余数都填上。' };
      return { value: { held: [...a.held], typed: [a.parts[0], a.parts[1]] } };
    },
    check(q, v) {
      if (!v || typeof v !== 'object' || !Array.isArray(v.held) || !Array.isArray(v.typed)) return false;
      const { quot, rem } = split(q);
      return fair(q, v.held) && q.total - sum(v.held) === rem && (q.kind === 'plates' || v.held.length === quot)
        && PK.sameNumber(v.typed[0], quot) && PK.sameNumber(v.typed[1], rem);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose: (q, v) => (v && typeof v === 'object' && Array.isArray(v.held) ? remainWhy(q, v) : ''),
  };

  // ---------------- longdiv: 列竖式 ----------------
  const STEP = ['一商：试商，写在被除数个位的上面', '二乘：商和除数相乘，积写在被除数下面', '三减：被除数减去积，差写在横线下面'];

  function longWhy(q, v) {
    const { quot, rem } = split(q);
    const [t, p, r] = v.map(Number);
    if (t === quot && p === quot * q.n && r === rem) return '';
    if (t < quot) return `商小了：${q.n}×${t}＝${q.n * t}，${q.total}－${q.n * t}＝${q.total - q.n * t}，余数比除数 ${q.n} 大，商还能再大。`;
    if (t > quot) return `商大了：${q.n}×${t}＝${q.n * t}，比被除数 ${q.total} 还大，不够减。`;
    if (p !== quot * q.n) return `二乘：商 ${quot} 乘除数 ${q.n}，${quot}×${q.n}＝${quot * q.n}。`;
    if (r >= q.n) return `四比：余数 ${r} 不比除数 ${q.n} 小，一定算错了。${q.total}－${quot * q.n}＝${rem}。`;
    return `三减：${q.total}－${quot * q.n}＝${rem}，余数是 ${rem}。`;
  }

  PK.modes.longdiv = {
    init: () => ({ parts: ['', '', ''], active: 0 }),
    render(q, a, ctx) {
      const { quot, rem } = split(q);
      const want = [quot, quot * q.n, rem];
      const wrap = el('div', 'q-remain');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'remain-long');
      const box = (i, cls, label) => {
        let c = 'fill-box remain-lbox ' + cls + (a.active === i && !ctx.locked ? ' active' : '');
        if (ctx.result) c += PK.sameNumber(a.parts[i], want[i]) ? ' right' : ' wrong';
        const b = button(a.parts[i] || '　', () => ctx.change(s => (s.active = i)), c);
        b.setAttribute('aria-label', label + (a.parts[i] ? '，已填 ' + a.parts[i] : ''));
        b.disabled = ctx.locked;
        return b;
      };
      const digits = String(q.total).split('');
      sheet.append(el('span', 'remain-l-quot-gap'), box(0, 'remain-l-quot', '商'));
      sheet.append(el('span', 'remain-l-divisor', String(q.n)));
      const dividend = el('span', 'remain-l-dividend');
      digits.forEach(d => dividend.append(el('span', 'remain-l-digit', d)));
      sheet.append(dividend);
      sheet.append(el('span', 'remain-l-gap'), box(1, 'remain-l-prod', '商和除数的积'));
      sheet.append(el('span', 'remain-l-gap'), el('span', 'remain-l-line'));
      sheet.append(el('span', 'remain-l-gap'), box(2, 'remain-l-rem', '余数'));
      wrap.append(sheet);
      const tip = el('p', 'remain-step', a.active < 3 && !ctx.locked ? STEP[a.active] : '四比：余数要比除数小');
      wrap.append(tip);
      if (!ctx.locked) wrap.append(keypad(a, ctx, [1, 2, 1], true));
      return wrap;
    },
    value(q, a) {
      if (a.parts.some(p => !p)) return { incomplete: '把商、积和余数三个空都填上，再提交。' };
      return { value: [...a.parts] };
    },
    check(q, v) {
      if (!Array.isArray(v) || v.length !== 3) return false;
      const { quot, rem } = split(q);
      return PK.sameNumber(v[0], quot) && PK.sameNumber(v[1], quot * q.n) && PK.sameNumber(v[2], rem);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose: (q, v) => (Array.isArray(v) && v.length === 3 ? longWhy(q, v) : ''),
  };

  // ---- figure: a row of items drawn as a repeating pattern (周期问题), q.pattern = {items: [emoji...], shown} ----
  PK.figures['remain-pattern'] = q => {
    const box = el('div', 'remain-pattern');
    const { items: list, shown } = q.pattern;
    for (let i = 0; i < shown; i++) box.append(el('span', 'remain-pat', list[i % list.length]));
    box.append(el('span', 'remain-pat more', '……'));
    return box;
  };
})();
