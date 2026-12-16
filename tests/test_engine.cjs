// Grading checks for the shared renderers in shared-static/pk/types, run against the real question banks.
// Each renderer is loaded with a stub PK that only records PK.register(); no DOM is needed for check().
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..');
const renderers = {};
const PK = { register: (type, r) => (renderers[type] = r), renderer: type => renderers[type], el() {}, button() {}, svg() {}, shuffle: a => [...a], figures: {} };
const MODE_GAMES = ['mult2', 'bignum', 'cone', 'scale', 'discount', 'pigeon', 'journey', 'cylinder', 'ratio', 'fracadd', 'cuboid', 'fracmean', 'volume', 'oddcoin', 'gcdlcm', 'factors', 'triangle', 'viewmove', 'decadd', 'order4', 'average', 'decsense', 'laws', 'chicken', 'symmove', 'perim', 'div1', 'tally', 'decimal3', 'calendar', 'cover', 'add10k', 'approx', 'multdiv', 'abacus', 'remain', 'clock', 'tangram', 'rmb', 'chart100', 'vertical', 'breakten', 'partwhole', 'oral100', 'fracdiv', 'seats', 'negative', 'fracmul', 'circle', 'percent', 'solids', 'maketen', 'teens', 'lineup', 'bonds', 'sorting', 'compass', 'share', 'cm', 'times', 'nines', 'views', 'area', 'motion', 'letters', 'chance', 'decimul', 'trees', 'decidiv', 'lines', 'protractor', 'models', 'multiply', 'barchart'];  // 数学四年级上册起的游戏; each has types/<game>.js
for (const file of ['choice', 'blanks', 'tiles', 'expand', 'edit', 'measure', 'modes', 'frac', 'outfit', 'angles', 'odometer', 'shop', 'decimals', ...MODE_GAMES]) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'shared-static/pk/types', file + '.js'), 'utf8'), { PK, window: {}, NodeFilter: {} });
}
const bank = (site, game) => JSON.parse(fs.readFileSync(path.join(ROOT, 'sites', site, 'banks', game + '.json'), 'utf8'));
const apply = (q, e) => renderers.edit.value(q, e).value;

// Chinese banks are checked by renderer type, so every term's games are covered (三年级上册 sentence, g4t1-sentence, …).
// CHINESE_PREFIX=g4t1- limits the run to one term's banks while they are being written.
const chineseBanks = fs.readdirSync(path.join(ROOT, 'sites/chinese/banks')).filter(f => f.endsWith('.json'))
  .map(f => f.slice(0, -5)).filter(game => game.startsWith(process.env.CHINESE_PREFIX || ''))
  .map(game => [game, bank('chinese', game)]);
const chineseOf = type => chineseBanks.filter(([, b]) => b.type === type);

// 修改病句: every accepted edit is graded right, and deleting either copy of a doubled word counts.
for (const [game, b] of chineseOf('edit')) {
  for (const q of b.questions) {
    for (const e of q.accepted) assert.ok(renderers.edit.check(q, apply(q, e)), `${game} ${q.id} accepted edit graded wrong`);
    const d = q.accepted.find(e => e.kind === 'delete');
    const i = d && q.tokens.findIndex(t => t.id === d.target);
    for (const j of d ? [i - 1, i + 1] : []) {
      const twin = q.tokens[j];
      if (!twin || twin.text !== q.tokens[i].text) continue;
      assert.ok(renderers.edit.check(q, apply(q, { kind: 'delete', target: twin.id })), `${game} ${q.id} deleting the other copy graded wrong`);
    }
    assert.ok(!renderers.edit.check(q, q.original), `${game} ${q.id} unchanged sentence graded right`);
  }
}

// Tiles: every listed answer is right; 缩写 needs at least one kept card, and keeping every card is wrong.
for (const [game, b] of chineseOf('tiles')) {
  for (const q of b.questions) {
    for (const ans of q.answers) assert.ok(renderers.tiles.check(q, ans), `${game} ${q.id}`);
    if (q.kind !== 'keep') continue;
    assert.ok(renderers.tiles.value(q, { kept: [] }, { ui: {} }).incomplete, `${game} ${q.id} untouched 缩写 accepted`);
    const all = renderers.tiles.value(q, { kept: q.cards.map(c => c.id) }, { ui: {} }).value;
    assert.strictEqual(all, q.prompt, `${game} ${q.id} keeping every card should rebuild the sentence`);
    assert.ok(!renderers.tiles.check(q, all), `${game} ${q.id} unshortened sentence graded right`);
  }
}

// 扩写: inserting each slot's first word at its first position is right; fewer insertions are incomplete;
// moving a word to the wrong gap or using a distractor is wrong.
for (const [game, b] of chineseOf('expand')) {
  for (const q of b.questions) {
    const ins = {};
    for (const s of q.slots) ins[s.positions[0]] = s.words[0];
    const right = renderers.expand.value(q, { ins });
    assert.ok(renderers.expand.check(q, right.value), `${game} ${q.id} standard expansion graded wrong`);
    const one = { [q.slots[0].positions[0]]: q.slots[0].words[0] };
    assert.ok(renderers.expand.value(q, { ins: one }).incomplete, `${game} ${q.id} single insertion accepted`);
    const words = new Set(q.slots.flatMap(s => s.words));
    const decoy = q.cards.find(c => !words.has(c));
    const wrong = { ...ins, [q.slots[0].positions[0]]: decoy };
    assert.ok(!renderers.expand.check(q, renderers.expand.value(q, { ins: wrong }).value), `${game} ${q.id} distractor graded right`);
  }
}

// Blanks: the key and every accepted alternative are right; a wrong mark is not.
for (const [game, b] of chineseOf('blanks')) {
  for (const q of b.questions) {
    for (const ans of q.acceptedAnswers || [q.answers]) assert.ok(renderers.blanks.check(q, ans), `${game} ${q.id}`);
    assert.ok(!renderers.blanks.check(q, q.answers.map(() => '？？').slice()), `${game} ${q.id} wrong answer graded right`);
    if (!q.blankOptions) continue;
    // 修辞赏析 word cards: a blank left empty is incomplete; swapping any card into any blank is wrong unless accepted.
    const a = renderers.blanks.init(q);
    assert.ok(renderers.blanks.value(q, a).incomplete, `${game} ${q.id} empty template accepted`);
    a.fills = [...q.answers];
    assert.strictEqual(JSON.stringify(renderers.blanks.value(q, a).value), JSON.stringify(q.answers), `${game} ${q.id}`);
    const accepted = (q.acceptedAnswers || [q.answers]).map(x => JSON.stringify(x));
    q.answers.forEach((_, i) => {
      for (const card of q.blankOptions) {
        const tried = q.answers.map((x, j) => (j === i ? card : x));
        assert.strictEqual(renderers.blanks.check(q, tried), accepted.includes(JSON.stringify(tried)), `${game} ${q.id} blank ${i} card ${card}`);
      }
    });
  }
}

// Chinese choice: the key is right, every other option is wrong.
for (const [game, b] of chineseOf('choice')) {
  for (const q of b.questions) {
    for (const o of q.options) assert.strictEqual(renderers.choice.check(q, o), String(o) === String(q.answer), `${game} ${q.id} ${o}`);
  }
}

// Measure: the stored parts are right, a part that should carry into the larger unit is not.
for (const q of bank('math', 'measure').questions) {
  assert.ok(renderers.measure.check(q, q.answerParts.map(String)), q.id);
  if (q.answerParts.length === 2) {
    const ratio = { 毫米: 1, 厘米: 10, 分米: 100, 米: 1000 };
    const r = ratio[q.answerUnits[0]] / ratio[q.answerUnits[1]];
    assert.ok(!renderers.measure.check(q, [String(q.answerParts[0] - 1), String(q.answerParts[1] + r)]), `${q.id} uncarried`);
  }
}
// Choice: the key is right, every other option is wrong.
const englishGames = fs.readdirSync(path.join(ROOT, 'sites/english/banks')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
const englishBase = game => game.replace(/^g\dt\d-/, '');  // 三下起各学期的游戏叫 <学期>-<游戏>（g4t1-grammar）
const englishOf = base => englishGames.filter(game => englishBase(game) === base);
for (const [site, games] of [['math', ['conversion', 'mental', 'units', 'directions']],
  ['english', [...englishOf('listen-word'), ...englishOf('scene')]]]) {
  for (const game of games) {
    for (const q of bank(site, game).questions) {
      for (const o of q.options) assert.strictEqual(renderers.choice.check(q, o), String(o) === String(q.answer), `${game} ${q.id} ${o}`);
    }
  }
}

// English pictures: every picture a bank names is drawn by types/english.js plus the term's own types/english-<term>.js
// (plain text counts only for emoji). Each term is loaded on its own, as its game pages load only their term's file.
const pictureKeys = term => {
  const P = { ...PK, figures: {} };
  for (const file of ['english', 'english-' + term]) {
    const f = path.join(ROOT, 'shared-static/pk/types', file + '.js');
    if (fs.existsSync(f)) vm.runInNewContext(fs.readFileSync(f, 'utf8'), { PK: P, window: {} });
  }
  return P.pictureKeys;
};
for (const game of [...englishOf('listen-word'), ...englishOf('scene')]) {
  const term = (game.match(/^(g\dt\d)-/) || [, 'g3t1'])[1], keys = pictureKeys(term);
  const known = name => keys.has(name) || !/[A-Za-z]/.test(name);
  const page = fs.readFileSync(path.join(ROOT, 'sites/english/games', game + '.html'), 'utf8');
  if (term !== 'g3t1' && fs.existsSync(path.join(ROOT, `shared-static/pk/types/english-${term}.js`))) {
    assert.ok(page.includes(`/pk/types/english-${term}.js?v=`), `${game}: page does not load english-${term}.js`);
  }
  for (const q of bank('english', game).questions) {
    if (q.pictures) for (const o of q.options) assert.ok(keys.has(o), `${game} ${q.id}: no picture for option ${o}`);
    for (const item of q.pic || []) {
      for (const name of typeof item === 'object' ? [item.item, item.at] : [item]) assert.ok(known(name), `${game} ${q.id}: no picture ${name}`);
    }
  }
}

// 句子小侦探: one blank, three options, only the bank's answer is graded right, and it moves through A, B and C.
for (const game of englishOf('grammar')) {
  const grammar = bank('english', game);
  for (const q of grammar.questions) {
    assert.strictEqual(q.prompt.split('___').length, 2, `${q.id} should have one blank`);
    assert.strictEqual(q.options.length, 3, q.id);
    for (const o of q.options) assert.strictEqual(renderers.choice.check(q, o), o === q.answer, `${q.id} ${o}`);
  }
  assert.strictEqual(new Set(grammar.questions.map(q => q.options.indexOf(q.answer))).size, 3, `${game}: answers should move through A, B, C`);
}

// 读句子: a reading counts from 80 points; an unread sentence is incomplete.
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'shared-static/pk/types/read.js'), 'utf8'), { PK, window: {} });
for (const game of englishOf('read')) {
  for (const q of bank('english', game).questions) {
    assert.ok(renderers.read.value(q, { score: null }).incomplete, q.id);
    assert.ok(renderers.read.check(q, renderers.read.value(q, { score: 80, heard: '' }).value), q.id);
    assert.ok(!renderers.read.check(q, renderers.read.value(q, { score: 79, heard: '' }).value), q.id);
  }
}
// 数学 B 组 (type "modes"): each mode grades its stored answer right and the typical slip wrong.
const modes = renderers.modes;
const right = q => {
  if (!q.mode) return q.answer;
  if (q.mode === 'fill') return q.fields.map(f => f.answer);
  if (q.mode === 'dress') return q.tops.flatMap((_, t) => q.bottoms.map((_, b) => `${t}-${b}`));
  if (q.mode === 'turn') return { right: 90, acute: 60, obtuse: 120 }[q.target];
  if (q.mode === 'pick' || q.mode === 'drive' || q.mode === 'stick') return q.answer;
  if (q.mode === 'cart') return { cart: q.items.map((_, i) => q.order.find(o => o.item === i)?.count ?? 0), total: q.total };
  if (q.mode === 'pay') return q.fen;
  throw Error('unknown mode ' + q.mode);
};
for (const game of ['outfit', 'angles', 'odometer', 'shop', 'decimals']) {
  const b = bank('math', game);
  assert.strictEqual(b.type, 'modes', game);
  for (const q of b.questions) {
    assert.ok(modes.check(q, right(q)), `${q.id} right answer graded wrong`);
    assert.ok(modes.solution(q), `${q.id} has no solution text`);
    assert.ok(modes.describe(q), `${q.id} has no description`);
    if (!q.mode) for (const o of q.options) assert.strictEqual(modes.check(q, o), String(o) === String(q.answer), `${q.id} option ${o}`);
    if (q.mode === 'fill') assert.ok(!modes.check(q, q.fields.map(f => String(Number(f.answer) + 1))), `${q.id} off by one graded right`);
    if (q.mode === 'dress') {
      const missing = right(q).slice(1);
      assert.ok(!modes.check(q, missing), `${q.id} missing outfit graded right`);
      assert.ok(modes.diagnose(q, missing).includes('还差 1 套'), `${q.id} diagnose`);
    }
    if (q.mode === 'turn') assert.ok(!modes.check(q, q.target === 'right' ? 90 + q.step : 90), `${q.id} near miss graded right`);
    if (q.mode === 'pick') {
      assert.ok(!modes.check(q, q.answer.slice(1)), `${q.id} partial pick graded right`);
      assert.ok(!modes.check(q, [...q.answer, 99]), `${q.id} extra pick graded right`);
    }
    if (q.mode === 'cart') {
      const v = right(q);
      const more = { ...v, cart: v.cart.map((n, i) => (i === q.order[0].item ? n + 1 : n)) };
      assert.ok(!modes.check(q, more), `${q.id} one extra item graded right`);
      assert.ok(modes.diagnose(q, more).includes('和单子不一样'), `${q.id} diagnose`);
      assert.ok(!modes.check(q, { ...v, total: String(Number(v.total) + 1) }), `${q.id} wrong total graded right`);
    }
    if (q.mode === 'pay') assert.ok(!modes.check(q, q.fen + 45), `${q.id} 1.05 read as 1.5 graded right`);
  }
}
// 数学四年级上册起的游戏: per hands-on mode, the stored answer is graded right and each typical slip wrong.
function greedyRmb(fen, denoms) {
  const out = [];
  for (const d of [...denoms].sort((a, b) => b - a)) while (fen >= d) { out.push(d); fen -= d; }
  return fen === 0 ? out : null;
}

const HANDS_ON = {
  pour: {
    // poured exactly q.n times, and the 容积 when asked
    right: q => (q.kind === 'fill' ? { pours: q.n } : { pours: q.n, typed: String(q.kind === 'cone' ? q.vcyl / q.n : q.vcone * q.n) }),
    // one pour short, one too many, always 3 pours, ×/÷ swapped, 3 used instead of n, the other container's 容积
    slips: q => {
      const typed = q.kind === 'cone' ? q.vcyl / q.n : q.vcone * q.n;
      const t = x => (q.kind === 'fill' ? {} : { typed: String(x) });
      const out = [{ pours: q.n + 1, ...t(typed) }];
      if (q.n > 1) out.push({ pours: q.n - 1, ...t(typed) });
      if (q.n !== 3) out.push({ pours: 3, ...t(typed) });
      if (q.kind === 'cone' && q.n > 1) out.push({ pours: q.n, typed: String(q.vcyl * q.n) }, { pours: q.n, typed: String(q.vcyl) });
      if (q.kind === 'cone' && q.n !== 3 && q.vcyl % 3 === 0) out.push({ pours: q.n, typed: String(q.vcyl / 3) });
      if (q.kind === 'cyl' && q.n > 1) out.push({ pours: q.n, typed: String(q.vcone) });
      if (q.kind === 'cyl') out.push({ pours: q.n, typed: String(q.vcone * q.n + 1) });
      if (q.kind === 'cyl' && q.n !== 3) out.push({ pours: q.n, typed: String(q.vcone * 3) });
      return out;
    },
  },
  mapruler: {
    // measure: the 图上距离 read from the right zero and the 实际距离 in q.unit; draw: the line q.len cm long
    right: q => (q.kind === 'measure' ? { cm: String(q.len), real: String(q.real) } : { cm: q.len }),
    // measure: read from the ruler's 0 when the place sits on q.start, the centimetre number not converted, the unit
    // conversion off by 10, half a centimetre off; draw: half a centimetre off and the conversion off by 10
    slips: q => {
      const n = x => String(Math.round(x * 100) / 100);
      if (q.kind === 'draw') return [{ cm: q.len === 10 ? 9.5 : q.len + 0.5 }, { cm: q.len * 10 }];
      const out = [{ cm: n(q.len), real: n(q.len * q.n) }, { cm: n(q.len), real: n(q.real * 10) }, { cm: n(q.len + 0.5), real: n(q.real) }];
      if (q.start) out.push({ cm: n(q.start + q.len), real: n(q.real) });
      return out;
    },
  },
  pricetag: {
    // 改价签: the discount q.zhe and the price; 成数条: q.count cells and this year's amount
    right: q => (q.kind === 'tag' ? { zhe: q.zhe, typed: q.answer } : { count: q.count, typed: q.answer }),
    // tag: 便宜的部分当折扣、half a 折 off, 八折 read as 8%, the amount saved typed as the price;
    // 成数: direction reversed, only the change drawn, only the change typed, 二成 read as 2
    slips: q => {
      const r = x => String(Math.round(x * 100) / 100);
      if (q.kind === 'tag') return [
        { zhe: 100 - q.zhe, typed: q.answer }, { zhe: q.zhe - 5, typed: q.answer },
        { zhe: q.zhe, typed: r(q.orig * q.zhe / 1000) }, { zhe: q.zhe, typed: r(q.orig * (100 - q.zhe) / 100) },
      ];
      const d = q.count - 10, n = Math.abs(d);
      return [
        { count: 10 - d, typed: q.answer }, { count: n, typed: q.answer },
        { count: q.count, typed: r(q.base * n / 10) }, { count: q.count, typed: String(q.base + d) },
      ];
    },
  },
  worstcase: {
    // box: the most even placement (first m%n boxes get one extra) and ⌈m÷n⌉; draw: every colour k−1, the first k
    right: q => {
      if (q.kind === 'draw') return { counts: q.colors.map((c, i) => (i === 0 ? q.k : q.k - 1)), typed: String(q.answer) };
      const base = Math.floor(q.m / q.n), r = q.m % q.n;
      return { counts: [...Array(q.n).keys()].map(i => base + (i < r ? 1 : 0)), typed: String(q.answer) };
    },
    // box: uneven placement with the right number; 商 without +1; 余数＋1; 商＋1 when there is no remainder; all of m.
    // draw: lucky early stop; colours×(k−1) without +1; colours＋1 for k > 2; just k.
    slips: q => {
      const ok = HANDS_ON.worstcase.right(q);
      const out = [];
      if (q.kind === 'draw') {
        const c = q.colors.length;
        out.push({ counts: q.colors.map((x, i) => (i === 0 ? q.k : 0)), typed: String(q.answer) });
        out.push({ counts: ok.counts, typed: String(c * (q.k - 1)) });
        if (q.k > 2) out.push({ counts: ok.counts, typed: String(c + 1) });
        if (q.k !== q.answer) out.push({ counts: ok.counts, typed: String(q.k) });
        return out;
      }
      const uneven = ok.counts.map((x, i) => (i === 0 ? x + 1 : x));
      const j = uneven.findIndex((x, i) => i > 0 && x > 0);
      uneven[j] -= 1;
      if (Math.max(...uneven) !== q.answer) out.push({ counts: uneven, typed: String(q.answer) });
      const base = Math.floor(q.m / q.n), r = q.m % q.n;
      if (r) out.push({ counts: ok.counts, typed: String(base) });
      if (r && r + 1 !== q.answer) out.push({ counts: ok.counts, typed: String(r + 1) });
      if (!r) out.push({ counts: ok.counts, typed: String(base + 1) });
      out.push({ counts: ok.counts, typed: String(q.m) });
      return out;
    },
  },
  meettrack: {
    // stop at the meeting / catch-up time, fill the closing speed (速度和 or 速度差) and, when asked, 甲's distance from A
    right: q => {
      const c = q.kind === 'meet' ? q.va + q.vb : q.va - q.vb;
      return { t: q.t, parts: q.ask ? [String(c), String(q.va * q.t)] : [String(c)] };
    },
    // stopped one step early; one step too late; 速度差 for 相遇 / 速度和 for 追及; distance from B (or 乙's distance)
    slips: q => {
      const ok = HANDS_ON.meettrack.right(q);
      const wrongC = String(q.kind === 'meet' ? Math.abs(q.va - q.vb) : q.va + q.vb);
      const out = [{ ...ok, t: q.t - 1 }, { ...ok, t: q.t + 1 }, { t: q.t, parts: [wrongC, ...ok.parts.slice(1)] }];
      if (q.ask) out.push({ t: q.t, parts: [ok.parts[0], String(q.vb * q.t)] });
      return out;
    },
  },
  unroll: {
    // 长＝底面周长, 宽＝高, and the area asked for (长 and 宽 the other way round is right too)
    right: q => [q.C, String(q.h), q.area],
    // radius or diameter as 长, wrong 宽, 长宽 swapped with a wrong area, and the base(s) counted wrongly
    slips: q => {
      const r = q.given === 'd' ? q.value / 2 : q.value, r2 = n => String(Math.round(n * 100) / 100);
      const side = Math.round(Number(q.C) * q.h * 100) / 100, base = Math.round(3.14 * r * r * 100) / 100;
      const out = [
        [String(r), String(q.h), q.area],
        [r2(2 * r), String(q.h), q.area],
        [q.C, String(q.h + 1), q.area],
        [String(q.h), q.C, r2(Number(q.area) + 1)],
      ];
      if (q.ask === 'total') out.push([q.C, String(q.h), r2(side)], [q.C, String(q.h), r2(side + base)]);
      if (q.ask === 'open') out.push([q.C, String(q.h), r2(side + 2 * base)], [q.C, String(q.h), r2(side)]);
      if (q.ask === 'side') out.push([q.C, String(q.h), r2(side + 2 * base)]);
      return out;
    },
  },
  propcards: {
    // cards: the reference proportion q.sol; solve: x
    right: q => (q.kind === 'solve' ? { typed: q.answer } : { slots: [...q.sol] }),
    // cards: second ratio reversed, outer/inner pairs mixed, a card used twice; solve: wrong pairing, one off
    slips: q => {
      if (q.kind === 'solve') {
        const t = q.terms.map(Number), xi = q.x, pair = t[3 - xi];
        const js = xi === 0 || xi === 3 ? [1, 2] : [0, 3];
        const wrong = (pair * t[js[0]]) / t[js[1]];
        const out = [{ typed: String(Number(q.answer) + 1) }];
        if (wrong !== Number(q.answer) && Number.isInteger(wrong)) out.push({ typed: String(wrong) });
        return out;
      }
      const [a, b, c, d] = q.sol;
      return [{ slots: [a, b, d, c] }, { slots: [a, c, d, b] }, { slots: [a, b, c, c] }];
    },
  },
  fracsum: {
    // the least common multiple, both numerators scaled to it, the result in lowest terms
    right: q => {
      const g = (x, y) => (y ? g(y, x % y) : x), L = q.b * q.d / g(q.b, q.d);
      const [n, d] = String(q.answer).split('/');
      return { den: L, parts: [String(q.a * L / q.b), String(q.c * L / q.d), n, d] };
    },
    // b×d as the common denominator, a numerator not scaled, the result unreduced, denominators added, numerator off by one
    slips: q => {
      const ok = HANDS_ON.fracsum.right(q), L = ok.den, [n1, n2] = ok.parts.map(Number);
      const raw = q.op === '+' ? n1 + n2 : n1 - n2;
      const out = [
        { ...ok, parts: [...ok.parts.slice(0, 2), String(Number(ok.parts[2]) + 1), ok.parts[3]] },
        { ...ok, parts: [ok.parts[0], ok.parts[1], String(q.op === '+' ? q.a + q.c : Math.abs(q.a - q.c)), String(q.op === '+' ? q.b + q.d : Math.abs(q.b - q.d))] },
      ];
      if (q.b * q.d !== L) out.push({ ...ok, den: q.b * q.d });
      if (L !== q.b) out.push({ ...ok, parts: [String(q.a), ...ok.parts.slice(1)] });
      if (String(raw) !== ok.parts[2]) out.push({ ...ok, parts: [...ok.parts.slice(0, 2), String(raw), String(L)] });
      return out.filter(s => JSON.stringify(s) !== JSON.stringify(ok));
    },
  },
  faces: {
    // exactly the faces the situation needs, and their total area
    right: q => ({ faces: ['up', 'down', 'front', 'back', 'left', 'right'].filter(f => q.need.includes(f)), typed: String(q.answer) }),
    // one face missing, the top (or bottom) added when it is not needed, all six faces, right faces but a wrong total
    slips: q => {
      const all = ['up', 'down', 'front', 'back', 'left', 'right'];
      const need = all.filter(f => q.need.includes(f)), t = String(q.answer);
      const out = [{ faces: need.slice(1), typed: t }, { faces: need, typed: String(q.answer + 1) }];
      const extra = all.find(f => !need.includes(f));
      if (extra) out.push({ faces: all.filter(f => need.includes(f) || f === extra), typed: t }, { faces: all, typed: t });
      return out;
    },
  },
  fracshade: {
    // shade the first q.target parts (any parts count)
    right: q => ({ on: [...Array(q.target).keys()] }),
    // one too many, one too few; for 一组物体 also shading a or b of them
    slips: q => {
      const n = k => ({ on: [...Array(k).keys()] });
      const out = [n(q.target - 1)];
      if (q.target + 1 <= q.parts) out.push(n(q.target + 1));
      if (q.shape === 'group') for (const k of [q.a, q.b]) if (k !== q.target && k <= q.parts) out.push(n(k));
      return out.filter(v => v.on.length);
    },
  },
  reduce: {
    // divide by the smallest prime factor of the gcd until lowest terms
    right: q => {
      const gcd = (a, b) => (b ? gcd(b, a % b) : a);
      const chain = [[q.n, q.d]];
      for (;;) {
        const [n, d] = chain[chain.length - 1], g = gcd(n, d);
        if (g === 1) return { chain };
        const p = [2, 3, 5, 7].find(k => g % k === 0);
        chain.push([n / p, d / p]);
      }
    },
    // stopping one step early (when more than one step), a wrong last fraction, a step that divides by 1
    slips: q => {
      const chain = HANDS_ON.reduce.right(q).chain, out = [];
      if (chain.length > 2) out.push({ chain: chain.slice(0, -1) });
      const [a, b] = chain[chain.length - 1];
      out.push({ chain: [...chain.slice(0, -1), [a, b + 1]] });
      out.push({ chain: [[q.n, q.d], [q.n, q.d]] });
      return out;
    },
  },
  cubefill: {
    // the box filled exactly, and its volume
    right: q => ({ size: [q.a, q.b, q.c], typed: String(q.a * q.b * q.c) }),
    // one layer short, one cube too many in a row, the surface area typed, 长＋宽＋高 typed, only one layer counted
    slips: q => {
      const V = q.a * q.b * q.c, size = [q.a, q.b, q.c], S = 2 * (q.a * q.b + q.a * q.c + q.b * q.c);
      const out = [
        { size: [q.a, q.b, q.c + 1], typed: String(V) },
        { size: [q.a + 1, q.b, q.c], typed: String(V) },
        { size: [q.a, q.b - 1, q.c], typed: String(V) },
        { size, typed: String(S) },
        { size, typed: String(q.a + q.b + q.c) },
      ];
      if (q.c > 1) out.push({ size, typed: String(q.a * q.b) });
      return out;
    },
  },
  waterrise: {
    right: q => {
      const r = Math.round(Math.abs(q.h1 - q.h0) * 100) / 100;
      return [String(r), String(Math.round(q.l * q.w * r * 100) / 100)];
    },
    // the new water level taken as the rise, the water's volume taken as the object's, 长＋宽 instead of 长×宽
    slips: q => {
      const r = Math.round(Math.abs(q.h1 - q.h0) * 100) / 100, hi = Math.max(q.h0, q.h1), V = q.l * q.w * r;
      return [
        [String(hi), String(q.l * q.w * hi)],
        [String(r), String(q.l * q.w * hi)],
        [String(r), String((q.l + q.w) * r)],
        [String(r + 1), String(V)],
      ];
    },
  },
  balance: {
    // the 分成 3 份、尽量平均 strategy replayed against q.bad (lighter, or heavier when q.heavy), then the 次品 picked
    right: q => {
      let cand = [...Array(q.n).keys()];
      const weighs = [];
      while (cand.length > 1) {
        const p = Math.max(1, Math.floor((cand.length + 1) / 3));
        const L = cand.slice(0, p), R = cand.slice(p, 2 * p), rest = cand.slice(2 * p);
        weighs.push({ L, R });
        cand = L.includes(q.bad) ? L : R.includes(q.bad) ? R : rest;
      }
      return { weighs, pick: q.bad };
    },
    // wrong pick; picked before narrowing to one; one extra weighing (too many); a lucky 1 对 1 that is not safe;
    // unequal pans
    slips: q => {
      const ok = HANDS_ON.balance.right(q);
      const other = (q.bad + 1) % q.n;
      const out = [{ weighs: ok.weighs, pick: other }];
      const w0 = ok.weighs[0];
      const after = w0.L.includes(q.bad) ? w0.L : w0.R.includes(q.bad) ? w0.R : [...Array(q.n).keys()].filter(i => !w0.L.includes(i) && !w0.R.includes(i));
      if (after.length > 1) out.push({ weighs: [w0], pick: q.bad });
      const extra = [...ok.weighs];
      while (extra.length <= q.k) extra.push({ L: [other], R: [(q.bad + 2) % q.n] });
      out.push({ weighs: extra, pick: q.bad });
      if (q.n - 2 > 3 ** (q.k - 1)) out.push({ weighs: [{ L: [q.bad], R: [other] }], pick: q.bad });
      if (q.n >= 3) out.push({ weighs: [{ L: [0, 1], R: [2] }], pick: q.bad });
      return out;
    },
  },
  commonpick: {
    // the common factors (or multiples) of the two rows and the GCD / LCM
    right: q => {
      const g = (a, b) => (b ? g(b, a % b) : a);
      const t = q.kind === 'factor' ? g(q.a, q.b) : (q.a * q.b) / g(q.a, q.b);
      return { picked: q.rowA.filter(x => q.rowB.includes(x)), typed: String(t) };
    },
    // one common number missing, one number of only one row added, the wrong 最大/最小 (or the product)
    slips: q => {
      const g = (a, b) => (b ? g(b, a % b) : a);
      const t = q.kind === 'factor' ? g(q.a, q.b) : (q.a * q.b) / g(q.a, q.b);
      const common = q.rowA.filter(x => q.rowB.includes(x));
      const extra = q.rowA.find(x => !q.rowB.includes(x));
      const out = [
        { picked: common.slice(1), typed: String(t) },
        { picked: [...common, extra].sort((x, y) => x - y), typed: String(t) },
        { picked: common, typed: String(q.kind === 'factor' ? (t === 1 ? q.a : 1) : (t === q.a * q.b ? 2 * t : q.a * q.b)) },
        { picked: common, typed: String(t + 1) },
      ];
      return out;
    },
  },
  sieve: {
    right: q => [...q.answer],
    // one number left out, and one number too many (the first board number that does not belong, e.g. 1 for primes)
    slips: q => {
      const extra = [];
      for (let n = q.board[0]; n <= q.board[1] && !extra.length; n++) if (!q.answer.includes(n)) extra.push(n);
      return [q.answer.slice(1), [...q.answer, ...extra].sort((a, b) => a - b)].filter(s => s.length);
    },
  },
  trisides: {
    // pick3: the example set; third: every possible length
    right: q => [...q.answer],
    // pick3: every set that can't make a triangle (a+b=c and a+b<c); third: one left out, a too-long and a too-short one
    slips: q => {
      if (q.kind === 'pick3') {
        const n = q.sticks.length, out = [];
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
          const s = [q.sticks[i], q.sticks[j], q.sticks[k]].sort((x, y) => x - y);
          if (s[0] + s[1] <= s[2]) out.push([i, j, k]);
        }
        return out.slice(0, 3);
      }
      const [a, b] = q.given, idx = x => q.sticks.indexOf(x);
      const out = [q.answer.slice(1)];
      if (idx(a + b) >= 0) out.push([...q.answer, idx(a + b)].sort((x, y) => x - y));
      if (idx(b - a) >= 0) out.push([idx(b - a), ...q.answer].sort((x, y) => x - y));
      return out;
    },
  },
  trisort: {
    right: q => [...q.answer],
    // the first triangle in the next bin, and everything in one bin
    slips: q => {
      const keys = q.by === 'angle' ? ['a', 'r', 'o'] : ['e', 'i', 's'];
      const next = k => keys[(keys.indexOf(k) + 1) % 3];
      return [q.answer.map((k, i) => (i ? k : next(k))), q.answer.map(() => keys[1])];
    },
  },
  symdots: {
    right: q => [...q.answer],
    // one point left out, one extra point one square further from the axis, a point on the given side, and nothing
    // but the given half's own points (no mirroring)
    slips: q => {
      const ax = q.axis, v = ax.dir === 'v';
      const P = k => k.split(',').map(Number), K = p => `${p[0]},${p[1]}`;
      const first = P(q.answer[0]);
      const far = v ? [first[0] + 1, first[1]] : [first[0], first[1] + 1];
      const out = [q.answer.slice(1)];
      out.push([...q.answer.slice(1), K(far)].sort());
      out.push([...q.answer, K(q.half[1])].sort());
      out.push(q.half.slice(1, -1).map(K).sort());
      return out;
    },
  },
  slidecount: {
    right: q => q.moves.map(m => ({ ...m })),
    // direction reversed, the empty gap counted instead of the move, one square off, and two moves in the same direction
    slips: q => {
      const opp = { 上: '下', 下: '上', 左: '右', 右: '左' };
      const m = q.moves;
      const out = [m.map((x, i) => (i ? { ...x } : { dir: opp[x.dir], n: x.n }))];
      out.push(m.map((x, i) => (i ? { ...x } : { dir: x.dir, n: x.n + 1 })));
      const xs = q.fig.from.map(p => (m[0].dir === '左' || m[0].dir === '右' ? p[0] : p[1]));
      const gap = m[0].n - (Math.max(...xs) - Math.min(...xs));
      if (gap > 0 && gap !== m[0].n) out.push(m.map((x, i) => (i ? { ...x } : { dir: x.dir, n: gap })));
      if (m.length === 2) out.push([{ ...m[0] }, { dir: m[0].dir, n: m[1].n }]);
      else out.push([{ ...m[0] }, { dir: m[0].dir === '上' || m[0].dir === '下' ? '右' : '上', n: 1 }]);
      return out;
    },
  },
  vmpick: {
    right: q => q.answer,
    slips: q => ['A', 'B', 'C', 'D'].filter(l => l !== q.answer),
  },
  deccol: {
    // aligned (d = 0), padded, every result cell from the answer (leading cells empty)
    right: q => {
      const dp = s => (s.includes('.') ? s.split('.')[1].length : 0), il = s => s.split('.')[0].length;
      const m = Math.max(dp(q.a), dp(q.b)), hi = Math.max(il(q.a), il(q.b), il(q.answer)) - 1;
      const [ip, fp = ''] = q.answer.split('.');
      const r = [];
      for (let p = -m; p <= hi; p++) r.push(p < 0 ? fp[-p - 1] : (p < ip.length ? ip[ip.length - 1 - p] : ''));
      return { d: 0, pad: true, r };
    },
    // 末尾对齐 (not moved), not padded when the minuend needs 0s, the lowest digit one off, a carry / borrow forgotten,
    // a 0 written in front of the highest place
    slips: q => {
      const dp = s => (s.includes('.') ? s.split('.')[1].length : 0), il = s => s.split('.')[0].length;
      const m = Math.max(dp(q.a), dp(q.b)), hi = Math.max(il(q.a), il(q.b), il(q.answer)) - 1;
      const cells = ans => {
        const [ip, fp = ''] = ans.split('.');
        const r = [];
        for (let p = -m; p <= hi; p++) r.push(p < 0 ? (fp[-p - 1] || '0') : (p < ip.length ? ip[ip.length - 1 - p] : ''));
        return r;
      };
      const asStr = n => { const s = String(n).padStart(m + 1, '0'); return m ? s.slice(0, -m) + '.' + s.slice(-m) : s; };
      const R = Math.round(Number(q.answer) * 10 ** m), A = Math.round(Number(q.a) * 10 ** m), B = Math.round(Number(q.b) * 10 ** m);
      const good = cells(q.answer);
      const out = [{ d: dp(q.a) - dp(q.b), pad: true, r: good }];
      if (q.op === '-' && dp(q.a) < dp(q.b)) out.push({ d: 0, pad: false, r: good });
      const low = [...good];
      low[0] = String((Number(low[0]) + 1) % 10);
      out.push({ d: 0, pad: true, r: low });
      const dig = (x, i) => Math.floor(x / 10 ** i) % 10;
      let c = 0;
      for (let i = 0; i < String(Math.max(A, B)).length; i++) {
        c = q.op === '+' ? (dig(A, i) + dig(B, i) + c >= 10 ? 1 : 0) : (dig(A, i) - c < dig(B, i) ? 1 : 0);
        if (!c) continue;
        const wrong = q.op === '+' ? R - 10 ** (i + 1) : R + 10 ** (i + 1);
        if (wrong > 0 && String(wrong).length <= hi + m + 1) out.push({ d: 0, pad: true, r: cells(asStr(wrong)) });
        break;
      }
      const lead = good.findIndex(x => x === '');
      if (lead >= 0) { const z = [...good]; z[lead] = '0'; out.push({ d: 0, pad: true, r: z }); }
      return out;
    },
  },
  calcorder: {
    // the steps of q.answerText (每一步“＝”后的那一行): which operator collapsed, and its result
    right: q => {
      const SYM = { '＋': '+', '－': '-', '×': '*', '÷': '/' };
      const tok = s => (s.match(/\d+|[＋－×÷()]/g) || []).map(x => (/\d/.test(x) ? Number(x) : SYM[x] || x));
      const show = t => t.join(',');
      const lines = q.answerText.split('＝').map(tok), out = [];
      for (let n = 0; n + 1 < lines.length; n++) {
        const t = lines[n], ops = t.map((x, k) => ('+-*/'.includes(x) && typeof x === 'string' ? k : -1)).filter(k => k >= 0);
        const i = ops.findIndex(k => {
          if (typeof t[k - 1] !== 'number' || typeof t[k + 1] !== 'number') return false;
          const v = lines[n + 1].find((_, j) => j === k - 1 || (t[k - 2] === '(' && t[k + 2] === ')' && j === k - 2));
          let c = [...t.slice(0, k - 1), v, ...t.slice(k + 2)];
          if (c[k - 2] === '(' && c[k] === ')') c = [...c.slice(0, k - 2), v, ...c.slice(k + 1)];
          return show(c) === show(lines[n + 1]);
        });
        const k = ops[i];
        const v = { '+': t[k - 1] + t[k + 1], '-': t[k - 1] - t[k + 1], '*': t[k - 1] * t[k + 1], '/': t[k - 1] / t[k + 1] }[t[k]];
        out.push({ i, t: String(v) });
      }
      return out;
    },
    // first step done in the wrong order (outside the brackets / 加减 before 乘除 / 同级 not from the left), first and
    // last results off by one
    slips: q => {
      const right = HANDS_ON.calcorder.right(q);
      const SYM = { '＋': '+', '－': '-', '×': '*', '÷': '/' };
      const t = (q.expr.match(/\d+|[＋－×÷()]/g) || []).map(x => (/\d/.test(x) ? Number(x) : SYM[x] || x));
      const ops = t.map((x, k) => (typeof x === 'string' && '+-*/'.includes(x) ? k : -1)).filter(k => k >= 0);
      const ok = k => typeof t[k - 1] === 'number' && typeof t[k + 1] === 'number';
      const open = t.indexOf('('), close = t.indexOf(')');
      let wrong;
      if (open >= 0) wrong = ops.findIndex(k => (k < open || k > close) && ok(k));
      else if (ops.some(k => '*/'.includes(t[k])) && ops.some(k => '+-'.includes(t[k]))) wrong = ops.findIndex(k => '+-'.includes(t[k]) && ok(k));
      else wrong = 1;
      const out = [];
      if (wrong >= 0) {
        const k = ops[wrong], v = { '+': t[k - 1] + t[k + 1], '-': t[k - 1] - t[k + 1], '*': t[k - 1] * t[k + 1], '/': t[k - 1] / t[k + 1] }[t[k]];
        out.push([{ i: wrong, t: String(Math.max(0, Math.round(v))) }, ...right.slice(1).map(() => ({ i: 0, t: '1' }))]);
      }
      const bump = (j, d) => right.map((s, n) => (n === j ? { i: s.i, t: String(Number(s.t) + d) } : s));
      out.push(bump(0, 1), bump(right.length - 1, -1));
      return out;
    },
  },
  levelup: {
    // every column at the average, the average typed
    right: q => ({ cols: q.values.map(() => q.answer), typed: String(q.answer) }),
    // not moved at all; one block still out of place; level but the total typed; level but one off
    slips: q => {
      const n = q.values.length, sum = q.values.reduce((s, v) => s + v, 0);
      const lop = q.values.map(() => q.answer);
      lop[0]++;
      lop[n - 1]--;
      return [
        { cols: [...q.values], typed: String(q.answer) },
        { cols: lop, typed: String(q.answer) },
        { cols: q.values.map(() => q.answer), typed: String(sum) },
        { cols: q.values.map(() => q.answer), typed: String(q.answer + 1) },
      ];
    },
  },
  decgrid: {
    // exactly q.target parts shaded (and the decimal typed when asked)
    right: q => ({ count: q.target, typed: q.ask ? q.answer : '' }),
    // one part more or less; 0.3 shaded as 3 格 on the 百格图 (or 0.07 as 70 格); the right count with a wrong decimal typed
    slips: q => {
      const out = [{ count: q.target + 1, typed: q.ask ? q.answer : '' }, { count: q.target - 1, typed: q.ask ? q.answer : '' }];
      if (q.kind === 'hundred' && q.target % 10 === 0) out.push({ count: q.target / 10, typed: q.ask ? q.answer : '' });
      if (q.kind === 'hundred' && q.target < 10) out.push({ count: q.target * 10, typed: q.ask ? q.answer : '' });
      if (q.ask) out.push({ count: q.target, typed: String(q.target) });
      return out.filter(v => v.count > 0);
    },
  },
  movedot: {
    right: q => ({ k: q.shift }),
    // moved the wrong way; one place too few or too many; not moved
    slips: q => [{ k: -q.shift }, { k: q.shift - Math.sign(q.shift) }, { k: q.shift + Math.sign(q.shift) }].filter(v => v.k !== q.shift),
  },
  pairup: {
    right: q => ({ pick: [...q.pair], typed: [String(q.inner), String(q.answer)] }),
    // a pair that is not the round one, the bracket off by one, the result off by ten; for 连减 the slip a − (b − c)
    slips: q => {
      const n = q.nums.length, out = [];
      const other = [];
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (i !== q.pair[0] || j !== q.pair[1]) other.push([i, j]);
      out.push({ pick: other[0], typed: [String(q.inner), String(q.answer)] });
      out.push({ pick: [...q.pair], typed: [String(q.inner + 1), String(q.answer)] });
      out.push({ pick: [...q.pair], typed: [String(q.inner), String(q.answer + 10)] });
      if (q.op === '-') out.push({ pick: [...q.pair], typed: [String(q.inner), String(q.nums[0] - (q.nums[1] - q.nums[2]))] });
      return out;
    },
  },
  assume: {
    // the cage set to the right number of rabbits, both counts typed
    right: q => {
      const r = (q.legs - 2 * q.heads) / 2;
      return { rabbits: r, typed: [String(q.heads - r), String(r)] };
    },
    // one swap too few / too many, counts typed the wrong way round, one count off by one
    slips: q => {
      const r = (q.legs - 2 * q.heads) / 2, c = q.heads - r;
      const out = [
        { rabbits: r - 1, typed: [String(c + 1), String(r - 1)] },
        { rabbits: r + 1, typed: [String(c - 1), String(r + 1)] },
        { rabbits: r, typed: [String(c), String(r + 1)] },
        { rabbits: r, typed: [String(c + 1), String(r)] },
      ];
      if (c !== r) out.push({ rabbits: r, typed: [String(r), String(c)] });
      return out.filter(s => s.rabbits >= 0 && s.rabbits <= q.heads);
    },
  },
  foldaxis: {
    right: q => [...q.answer],
    // one axis left out (or "没有对称轴" when there is one), one line too many, and every line
    slips: q => {
      const extra = q.lines.map((_, i) => i).find(i => !q.answer.includes(i));
      const out = [q.answer.length ? q.answer.slice(1) : [extra]];
      if (extra !== undefined && q.answer.length) out.push([...q.answer, extra].sort((x, y) => x - y));
      if (q.lines.length !== q.answer.length) out.push(q.lines.map((_, i) => i));
      return out;
    },
  },
  movesort: {
    right: q => [...q.answer],
    // the first card in the other box, everything as 平移, everything as 旋转
    slips: q => [q.answer.map((k, i) => (i ? k : k === 'p' ? 'r' : 'p')), q.answer.map(() => 'p'), q.answer.map(() => 'r')],
  },
  edgewalk: {
    // the boundary: unit edges of the figure squares that belong to one square only
    right: q => {
      const n = new Map();
      for (const [x, y] of q.cells) for (const e of [`h:${x},${y}`, `h:${x},${y + 1}`, `v:${x},${y}`, `v:${x + 1},${y}`]) n.set(e, (n.get(e) || 0) + 1);
      return { edges: [...n].filter(([, k]) => k === 1).map(([e]) => e).sort(), typed: String(q.answer) };
    },
    // an inner edge too, one edge missing, the square count typed (area), one too many typed
    slips: q => {
      const n = new Map();
      for (const [x, y] of q.cells) for (const e of [`h:${x},${y}`, `h:${x},${y + 1}`, `v:${x},${y}`, `v:${x + 1},${y}`]) n.set(e, (n.get(e) || 0) + 1);
      const edge = [...n].filter(([, k]) => k === 1).map(([e]) => e).sort(), inner = [...n].filter(([, k]) => k === 2).map(([e]) => e);
      const t = String(q.answer), out = [{ edges: edge.slice(1), typed: t }, { edges: edge, typed: String(q.answer + 1) }];
      if (inner.length) out.push({ edges: [...edge, inner[0]].sort(), typed: t });
      if (q.cells.length !== q.answer) out.push({ edges: edge, typed: String(q.cells.length) });
      return out;
    },
  },
    divsteps: {
      // every box as the bank's layout says: no 商 before qstart, quotient digits, products, next rows
      right: q => {
        const cols = String(q.dividend).length;
        return {
          q: Array.from({ length: cols }, (_, c) => (c < q.qstart ? '' : String(q.quot[c - q.qstart]))),
          p: q.steps.map(s => String(s.prod)),
          n: q.steps.map(s => String(s.next)),
        };
      },
      // 商 over the first column although it is too small, middle/tail 0 left out, first 商 one too small,
      // product off by one, forgot to bring the next digit down, remainder off by one
      slips: q => {
        const cols = String(q.dividend).length;
        const base = () => ({
          q: Array.from({ length: cols }, (_, c) => (c < q.qstart ? '' : String(q.quot[c - q.qstart]))),
          p: q.steps.map(s => String(s.prod)),
          n: q.steps.map(s => String(s.next)),
        });
        const out = [];
        if (q.qstart > 0) { const v = base(); v.q[0] = '0'; out.push(v); const w = base(); w.q[0] = '1'; out.push(w); }
        q.quot.forEach((d, i) => { if (d === 0) { const v = base(); v.q[q.qstart + i] = ''; out.push(v); } });
        const first = q.steps[0], qd = first.prod / q.divisor;
        if (qd > 1) { const v = base(); v.q[first.at] = String(qd - 1); v.p[0] = String(first.prod - q.divisor); out.push(v); }
        { const v = base(); v.p[0] = String(first.prod + 1); out.push(v); }
        q.steps.forEach((s, i) => {
          if (s.end > s.at) { const v = base(); v.n[i] = String(s.part - s.prod); if (v.n[i] !== String(s.next)) out.push(v); }
        });
        { const v = base(), last = q.steps.length - 1; v.n[last] = String(q.steps[last].next + 1); out.push(v); }
        return out;
      },
    },
  tally: {
    // the cards recorded in order, then the asked counts typed
    right: q => ({ log: [...q.votes], typed: q.fields.map(f => f.answer) }),
    // one card skipped, one card recorded twice, one card put in the wrong row, a 正 counted as 1, a typed count off by one
    slips: q => {
      const t = q.fields.map(f => f.answer), k = q.cats.length;
      const moved = [...q.votes];
      moved[0] = (moved[0] + 1) % k;
      const zhengAsOne = q.fields.map(f => String(Math.floor(f.answer / 5) + (f.answer % 5)));
      const out = [
        { log: q.votes.slice(1), typed: t },
        { log: [...q.votes, q.votes[0]], typed: t },
        { log: moved, typed: t },
        { log: [...q.votes], typed: t.map((v, i) => (i ? v : String(Number(v) + 1))) },
      ];
      if (zhengAsOne.some((v, i) => v !== t[i])) out.push({ log: [...q.votes], typed: zhengAsOne });
      return out;
    },
  },
  placecard: {
    // exactly the cells the question needs
    right: q => ({ c: [...q.cells] }),
    // 0 placeholder left out (5.8 for 5.08), 十分位/百分位 swapped, a leading 0 in 十位, 个位 left empty for 0.xx,
    // the last digit one off, a 百分位 digit added to a one-place decimal
    slips: q => {
      const w = q.cells, out = [];
      if (w[2] === '0' && w[3]) out.push({ c: [w[0], w[1], w[3], ''] });
      if (w[3] && w[2] !== w[3]) out.push({ c: [w[0], w[1], w[3], w[2]] });
      if (!w[0]) out.push({ c: ['0', w[1], w[2], w[3]] });
      if (w[1] === '0' && !w[0]) out.push({ c: ['', '', w[2], w[3]] });
      const k = w[3] ? 3 : 2;
      const one = [...w]; one[k] = String((Number(w[k]) + 1) % 10); out.push({ c: one });
      if (!w[3]) out.push({ c: [w[0], w[1], w[2], '5'] });
      return out;
    },
  },
  calpick: {
    right: q => ({ days: [...q.answer], typed: q.count != null ? String(q.count) : null }),
    // weekday: one day missed, the next column; after: off by one both ways; last/span: the count off by one
    slips: q => {
      const t = q.count != null ? String(q.count) : null;
      if (q.kind === 'weekday') {
        const next = [];
        for (let d = 1; d <= q.cal.len; d++) if ((q.cal.first + d - 1) % 7 === (q.wd + 1) % 7) next.push(d);
        return [{ days: q.answer.slice(1), typed: t }, { days: next, typed: t }];
      }
      if (q.kind === 'after') return [{ days: [q.answer[0] - 1], typed: t }, { days: [q.answer[0] + 1], typed: t }].filter(s => s.days[0] >= 1 && s.days[0] <= q.cal.len);
      if (q.kind === 'last') {
        const out = [{ days: [...q.answer], typed: String(q.count === 31 ? 30 : q.count === 30 ? 31 : 59 - q.count) }];
        if (q.cal.len > 1) out.push({ days: [q.cal.len - 1], typed: t });
        return out;
      }
      return [{ days: [...q.answer], typed: String(q.count - 1) }, { days: [q.answer[0]], typed: t }, { days: [...q.answer], typed: String(q.count + 1) }];
    },
  },
  monthsort: {
    right: q => ({ put: Object.fromEntries(q.months.map(m => [m, [1, 3, 5, 7, 8, 10, 12].includes(m) ? 'big' : m === 2 ? 'feb' : 'small'])) }),
    // 2 月 put with the 小月; one 大月 put with the 小月
    slips: q => {
      const right = Object.fromEntries(q.months.map(m => [m, [1, 3, 5, 7, 8, 10, 12].includes(m) ? 'big' : m === 2 ? 'feb' : 'small']));
      const out = [];
      if (q.months.includes(2)) out.push({ put: { ...right, 2: 'small' } });
      const big = q.months.find(m => right[m] === 'big');
      if (big) out.push({ put: { ...right, [big]: 'small' } });
      const small = q.months.find(m => right[m] === 'small');
      if (small) out.push({ put: { ...right, [small]: 'big' } });
      return out;
    },
  },
  cover: {
    // full: every cell of the rectangle and the area; rowcol: row 0 plus column 0, then 每行 w 个 × h 行 ＝ 面积
    right: q => {
      const tiles = [];
      for (let r = 0; r < q.h; r++) for (let c = 0; c < q.w; c++) if (q.kind === 'full' || r === 0 || c === 0) tiles.push(r * 10 + c);
      const A = String(q.w * q.h);
      return { tiles, typed: q.kind === 'full' ? [A] : [String(q.w), String(q.h), A] };
    },
    // one tile missing, one tile outside the rectangle, the perimeter typed as the area, the two sides added;
    // rowcol also: the whole rectangle covered, and a row that stops one short
    slips: q => {
      const all = [], rc = [];
      for (let r = 0; r < q.h; r++) for (let c = 0; c < q.w; c++) { all.push(r * 10 + c); if (r === 0 || c === 0) rc.push(r * 10 + c); }
      const tiles = q.kind === 'full' ? all : rc, A = q.w * q.h;
      const typed = n => (q.kind === 'full' ? [String(n)] : [String(q.w), String(q.h), String(n)]);
      const out = [
        { tiles: tiles.slice(0, -1), typed: typed(A) },
        { tiles: [...tiles, q.h * 10 + q.w], typed: typed(A) },
        ...(2 * (q.w + q.h) === A ? [] : [{ tiles, typed: typed(2 * (q.w + q.h)) }]),  // 4×4, 6×3: same number
        { tiles, typed: typed(q.w + q.h) },
      ];
      if (q.kind === 'rowcol') out.push({ tiles: all, typed: typed(A) }, { tiles: rc.filter(k => k !== q.w - 1), typed: typed(A) });
      return out;
    },
  },
  colcalc: {
    // every digit of the answer (千位 empty below 1000) and exactly the marks the question needs
    right: q => {
      const s = String(q.answer), n = q.op === '+' ? 4 : 3;
      return { d: Array.from({ length: n }, (_, i) => (i < s.length ? s[s.length - 1 - i] : '')), m: [q.marks.includes(1), q.marks.includes(2)] };
    },
    // marks missing or extra, a digit one off, forgot the carry / borrowed 1 in each column, big-minus-small,
    // 千位 written as 0
    slips: q => {
      const n = q.op === '+' ? 4 : 3, dig = (x, i) => Math.floor(x / 10 ** i) % 10;
      const asD = x => { const s = String(x); return Array.from({ length: n }, (_, i) => (i < s.length ? s[s.length - 1 - i] : '')); };
      const m = [q.marks.includes(1), q.marks.includes(2)];
      const out = [{ d: asD(q.answer), m: [!m[0], m[1]] }, { d: asD(q.answer % 10 === 9 ? q.answer - 1 : q.answer + 1), m }];
      if (q.op === '+' && q.answer < 1000) out.push({ d: [...asD(q.answer).slice(0, 3), '0'], m });
      let c = 0;
      for (let i = 0; i < 3; i++) {
        c = q.op === '+' ? (dig(q.a, i) + dig(q.b, i) + c >= 10 ? 1 : 0) : (dig(q.a, i) - c < dig(q.b, i) ? 1 : 0);
        if (!c) continue;
        const wrong = q.op === '+' ? q.answer - 10 ** (i + 1) : q.answer + 10 ** (i + 1);
        if (wrong >= 100) out.push({ d: asD(wrong), m });
      }
      if (q.op === '-' && q.marks.length) {
        let back = 0;
        for (let i = 0; i < 3; i++) back += Math.abs(dig(q.a, i) - dig(q.b, i)) * 10 ** i;
        out.push({ d: asD(back), m: [false, false] });
      }
      return out;
    },
  },
  nearline: {
    right: q => ({ ...q.answer }),
    // a tick one step off, the wrong end (rounded the other way), and both wrong
    slips: q => {
      const other = q.answer.end === q.lo ? q.hi : q.lo;
      const near = q.answer.tick + (q.answer.tick < q.hi ? q.step : -q.step);
      return [{ tick: near, end: q.answer.end }, { tick: q.answer.tick, end: other }, { tick: near, end: other }];
    },
  },
  order: {
    right: q => [...q.answer],
    // the reverse order, and the first two swapped
    slips: q => [[...q.answer].reverse(), [q.answer[1], q.answer[0], ...q.answer.slice(2)]],
  },
  groups: {
    // the right model (copies laid for times, circle / part size otherwise), the right operator, the answer typed
    right: q => {
      const model = q.kind === 'times' ? q.n : q.a;
      const ans = q.kind === 'times' ? q.t : q.kind === 'ratio' ? q.n : q.a;
      return { model, op: q.kind === 'times' ? '×' : '÷', typed: String(ans) };
    },
    // one copy / one per group too few, the other operator, the answer one off, (ratio) circled by the multiple
    slips: q => {
      const model = q.kind === 'times' ? q.n : q.a;
      const op = q.kind === 'times' ? '×' : '÷';
      const ans = String(q.kind === 'times' ? q.t : q.kind === 'ratio' ? q.n : q.a);
      const out = [
        { model: model - 1, op, typed: ans },
        { model, op: op === '×' ? '÷' : '×', typed: ans },
        { model, op, typed: String(Number(ans) + 1) },
      ];
      if (q.kind !== 'times') out.push({ model: q.n, op, typed: ans });  // circled / split by the 倍数 instead
      return out.filter(s => !(s.model === model && s.op === op && s.typed === ans));
    },
  },
  abacus: {
    // beads for q.target: 千 百 十 个, 上珠 for 5
    right: q => {
      const ds = [1000, 100, 10, 1].map(p => Math.floor(q.target / p) % 10);
      return { up: ds.map(d => (d >= 5 ? 1 : 0)), down: ds.map(d => d % 5) };
    },
    // 上珠 counted as 1, the number one 档 off, one 下珠 too many / too few on 个位, a 档 left out
    slips: q => {
      const beads = n => { const ds = [1000, 100, 10, 1].map(p => Math.floor(n / p) % 10); return { up: ds.map(d => (d >= 5 ? 1 : 0)), down: ds.map(d => d % 5) }; };
      const r = beads(q.target), out = [];
      const ds = r.up.map((u, i) => u * 5 + r.down[i]);
      const i = ds.findIndex(d => d >= 2 && d <= 5);
      if (i >= 0) { const s = beads(q.target); s.up[i] = 1; s.down[i] = ds[i] - 1; out.push(s); }
      if (q.target < 1000) out.push(beads(q.target * 10));
      else if (q.target % 10 === 0) out.push(beads(q.target / 10));
      const s = beads(q.target); s.down[3] = s.down[3] < 4 ? s.down[3] + 1 : 3; out.push(s);
      const k = ds.findIndex(d => d > 0), t = beads(q.target); t.up[k] = 0; t.down[k] = 0;
      if (t.up.some(Boolean) || t.down.some(Boolean)) out.push(t);
      return out;
    },
  },
    remain: {
      // plates: every plate holds the quotient; groups: quotient groups of q.n; the remainder is left over
      right: q => {
        const t = Math.floor(q.total / q.n), r = q.total % q.n;
        return { held: q.kind === 'plates' ? Array(q.n).fill(t) : Array(t).fill(q.n), typed: [String(t), String(r)] };
      },
      // one round short (left ≥ divisor), plates not even, 商/余数 swapped, divisor typed as 商, 余数 off by one
      slips: q => {
        const t = Math.floor(q.total / q.n), r = q.total % q.n, ok = [String(t), String(r)];
        const full = q.kind === 'plates' ? Array(q.n).fill(t) : Array(t).fill(q.n);
        const short = q.kind === 'plates' ? Array(q.n).fill(t - 1) : Array(t - 1).fill(q.n);
        const out = [{ held: short, typed: [String(t - 1), String(r + q.n)] }, { held: full, typed: [String(t), String(r + 1)] }];
        if (q.kind === 'plates' && r) out.push({ held: full.map((n, i) => (i === 0 ? n + 1 : n)), typed: ok });
        if (t !== r) out.push({ held: full, typed: [String(r), String(t)] });
        if (q.n !== t) out.push({ held: full, typed: [String(q.n), String(r)] });
        return out;
      },
    },
    longdiv: {
      right: q => {
        const t = Math.floor(q.total / q.n);
        return [String(t), String(t * q.n), String(q.total % q.n)];
      },
      // 商小了 (remainder ≥ divisor), 商大了, product wrong, subtraction wrong
      slips: q => {
        const t = Math.floor(q.total / q.n), r = q.total % q.n;
        const out = [[String(t), String(t * q.n), String(r + 1 < q.n ? r + 1 : r - 1)], [String(t), String(t * q.n + 1), String(r)]];
        if (t > 1) out.push([String(t - 1), String((t - 1) * q.n), String(r + q.n)]);
        if (t < 9) out.push([String(t + 1), String((t + 1) * q.n), '0']);
        return out;
      },
    },
  hands: {
    right: q => ({ h: q.h, m: q.m }),
    // hands swapped, the minute number read as minutes, one small tick off, the hour one off
    slips: q => {
      const out = [{ h: q.h, m: (q.m + 1) % 60 }, { h: q.h % 12 + 1, m: q.m }];
      if (q.m % 5 === 0 && (q.m / 5 || 12) !== q.h) out.push({ h: q.m / 5 || 12, m: (q.h % 12) * 5 });
      if (q.m > 0 && q.m < 12) out.push({ h: q.h, m: q.m * 5 });
      return out;
    },
  },
  pieces: {
    right: q => [...q.answer],
    slips: q => {
      const out = [q.answer.slice(1)];  // one missing (q.answer.slice(1) is empty when one piece is wanted: then mark a wrong one)
      if (!out[0].length) out[0] = [q.shapes.findIndex((_, i) => !q.answer.includes(i))];
      // one extra, the most confusable shape first (正方形/长方形, 平行四边形/长方形, the next size of 七巧板 piece)
      const near = { sq: ['rect'], rect: ['sq', 'para'], para: ['rect', 'sq'], tri: ['para', 'sq'], circle: ['sq'] };
      const wantS = q.target.kind === 'shape' ? q.target.shape : null;
      const free = q.shapes.map((_, i) => i).filter(i => !q.answer.includes(i));
      const extra = free.find(i => wantS && (near[wantS] || []).includes(q.shapes[i].s)) ?? free.find(i => q.shapes[i].tan === 'mid' || q.shapes[i].tan === 'sq') ?? free[0];
      out.push([...q.answer, extra].sort((a, b) => a - b));
      out.push(q.shapes.map((_, i) => i));  // everything
      return out;
    },
  },
  wallet: {
    // the fewest pieces from the wallet that make q.target (always right, also for kind fewest)
    right: q => ({ pieces: greedyRmb(q.target, q.wallet) }),
    // one 1 角 too many, the smallest piece missing, and (fewest) the biggest piece broken into smaller ones
    slips: q => {
      const best = greedyRmb(q.target, q.wallet);
      const out = [{ pieces: [...best, 10] }, { pieces: best.slice(0, -1) }];
      if (q.kind === 'fewest') {
        const brk = greedyRmb(best[0], q.wallet.filter(d => d < best[0]));  // e.g. 5 元 paid as five 1 元
        if (brk) out.push({ pieces: [...brk, ...best.slice(1)] });
      }
      return out;
    },
  },
  chart: {
    right: q => [...q.answer],
    // one answer: the cell next to it (±1 in the same row) or above/below it (±10), inside the shown rows;
    // a set: one member left out, and one cell too many (the next number after the set, or the one before it)
    slips: q => {
      const lo = q.rows[0] * 10 + 1, hi = q.rows[1] * 10 + 10, a = q.answer, row = n => Math.floor((n - 1) / 10);
      if (a.length === 1) {
        const n = a[0];
        return [n - 1, n + 1, n - 10, n + 10].filter(x => x >= lo && x <= hi && (Math.abs(x - n) === 10 || row(x) === row(n))).map(x => [x]);
      }
      const extra = [a[a.length - 1] + 1, a[0] - 1, a[a.length - 1] + 10].find(x => x >= lo && x <= hi && !a.includes(x));
      return [a.slice(1), [...a, extra].sort((x, y) => x - y)];
    },
  },
  vertical: {
    // both digits of the answer, plus the carry 1 / borrow dot exactly when the question needs it
    right: q => ({ t: String(Math.floor(q.answer / 10)), o: String(q.answer % 10), mark: !!q.mark }),
    // mark missing or extra, ones digit one off; with a carry: forgot to add it in the tens;
    // with a borrow: forgot to take it off the tens, and big-minus-small in the ones; one-digit b put under the tens
    slips: q => {
      const d = n => ({ t: String(Math.floor(n / 10)), o: String(n % 10), mark: !!q.mark });
      const a1 = Math.floor(q.a / 10), a0 = q.a % 10, b1 = Math.floor(q.b / 10), b0 = q.b % 10;
      const out = [{ ...d(q.answer), mark: !q.mark }, d(q.answer % 10 === 9 ? q.answer - 1 : q.answer + 1)];
      if (q.op === '+' && q.mark) out.push({ ...d(q.answer - 10), mark: false });
      if (q.op === '-' && q.mark) out.push(d(q.answer + 10), { ...d((a1 - b1) * 10 + (b0 - a0)), mark: false });
      if (q.b < 10) { const n = q.op === '+' ? q.a + 10 * q.b : q.a - 10 * q.b; if (n >= 10 && n <= 99) out.push(d(n)); }
      return out;
    },
  },
    tenbreak: {
      right: q => (q.way === 'po' ? { ten: q.y, ones: 0, typed: String(q.answer) }
        : { ten: q.y - (q.m - 10), ones: q.m - 10, typed: String(q.answer) }),
      slips: q => {
        const x = q.m - 10, ok = q.way === 'po' ? { ten: q.y, ones: 0 } : { ten: q.y - x, ones: x };
        const t = String(q.answer);
        const out = [
          { ...ok, ten: ok.ten - 1, typed: t },
          { ...ok, ten: ok.ten + 1, typed: t },
          { ...ok, typed: String(q.answer + 1) },
          { ...ok, typed: String(q.y - x) },
        ];
        out.push(q.way === 'po' ? { ten: q.y - x, ones: x, typed: t } : { ten: q.y, ones: 0, typed: t });
        // typing y − x is a slip only when it is not the answer (13 − 8: 8 − 3 = 5)
        return out.filter(s => !(s.ten === ok.ten && s.ones === ok.ones && s.typed === t));
      },
    },
  partbar: {
    // every slot as in q.place, the right op and the answer typed
    right: q => ({ slots: { ...q.place }, op: q.op, typed: String(q.answer) }),
    // wrong op; ？ in another slot (its number moved to the ？ slot); the two known numbers swapped; the answer one off
    slips: q => {
      const keys = q.slots.map(s => s.key), ask = keys.find(k => q.place[k] === '?');
      const known = keys.filter(k => k !== ask), ok = { ...q.place };
      return [
        { slots: ok, op: q.op === '+' ? '-' : '+', typed: String(q.answer) },
        { slots: { ...ok, [ask]: ok[known[0]], [known[0]]: '?' }, op: q.op, typed: String(q.answer) },
        { slots: { ...ok, [known[0]]: ok[known[1]], [known[1]]: ok[known[0]] }, op: q.op, typed: String(q.answer) },
        { slots: ok, op: q.op, typed: String(q.answer + 1) },
      ];
    },
  },
  regroup: {
    right: q => ({ tens: Math.floor(q.answer / 10), ones: q.answer % 10, typed: String(q.answer) }),
    // ten loose sticks left unbundled, the mat left as it started, and the typed number one ten off (forgot the carry,
    // forgot to take the borrowed ten away) with the mat right
    slips: q => {
      const t = Math.floor(q.answer / 10), o = q.answer % 10, n = String(q.answer);
      const out = [{ tens: Math.floor(q.a / 10), ones: q.a % 10, typed: n }, { tens: t, ones: o, typed: String(q.answer + 10) }];
      if (t >= 1) out.push({ tens: t - 1, ones: o + 10, typed: n }, { tens: t, ones: o, typed: String(q.answer - 10) });
      return out;
    },
  },
  flip: {
    // ÷ turned into ×, only the divisor flipped, the result typed in lowest terms
    right: q => ({ op: true, fa: false, fb: true, parts: q.answer.split('/') }),
    // dividend flipped too, ÷ left as ÷, divisor not flipped, result unreduced, a × b typed (no flip)
    slips: q => {
      const parts = q.answer.split('/');
      const p = s => { const [n, d = '1'] = s.split('/'); return [Number(n), Number(d)]; };
      const [an, ad] = p(q.a), [bn, bd] = p(q.b);
      const g = (x, y) => (y ? g(y, x % y) : x), N = an * bn, D = ad * bd, k = g(N, D);
      const noflip = D / k === 1 ? [String(N / k)] : [String(N / k), String(D / k)];
      const out = [
        { op: true, fa: true, fb: true, parts },
        { op: false, fa: false, fb: true, parts },
        { op: true, fa: false, fb: false, parts },
      ];
      if (parts.length === 2) out.push({ op: true, fa: false, fb: true, parts: parts.map(x => String(2 * x)) });
      if (noflip.length === parts.length) out.push({ op: true, fa: false, fb: true, parts: noflip });
      return out;
    },
  },
  seat: {
    right: q => q.answer.map(([c, r]) => `${c},${r}`).sort(),
    // swapped 列/行, one cell off, opposite direction (near/move), a row instead of a column (set), one cell missing (set)
    slips: q => {
      const k = (c, r) => `${c},${r}`, g = q.grid, out = [];
      const inside = (c, r) => c >= 1 && r >= 1 && c <= g.cols && r <= g.rows;
      const [ac, ar] = q.answer[0];
      if (q.kind === 'set') {
        const all = q.answer.map(([c, r]) => k(c, r));
        out.push(all.slice(1).sort());
        const n = q.n, other = [];
        if (q.line === 'col') { for (let c = 1; c <= g.cols; c++) if (n <= g.rows) other.push(k(c, n)); }
        else { for (let r = 1; r <= g.rows; r++) if (n <= g.cols) other.push(k(n, r)); }
        if (other.length) out.push(other.sort());
        return out;
      }
      if (q.kind === 'find' && inside(ar, ac)) out.push([k(ar, ac)]);
      if (q.kind === 'near') out.push([k(q.star[0], 2 * q.star[1] - ar)]);
      if (q.kind === 'move') {
        const [mc, mr] = q.mark, b = [mc - q.shift.dx, mr - q.shift.dy];
        if (inside(...b)) out.push([k(...b)]);
      }
      out.push([k(ac === g.cols ? ac - 1 : ac + 1, ar)]);
      return out;
    },
  },
  numline: {
    right: q => (q.kind === 'thermo' ? q.answer : [...q.answer]),
    // thermometer: sign flipped (零下 read as 零上), one tick off either way; number line: sign flipped, one tick off,
    // and for several points one left out, one too many (also 0 counted as a negative)
    slips: q => {
      if (q.kind === 'thermo') return [q.answer + 1, q.answer - 1, ...(q.answer ? [-q.answer] : [])];
      const a = q.answer;
      if (!q.multi) return [[a[0] + 1], [a[0] - 1], ...(a[0] ? [[-a[0]]] : [])];
      const extra = [q.min, q.max, 0].find(v => !a.includes(v));
      return [a.slice(0, -1), [...a, extra].sort((x, y) => x - y)];
    },
  },
  signfill: {
    right: q => q.fields[0].answer,
    // the sign forgotten or flipped, and one off
    slips: q => {
      const n = Number(q.fields[0].answer);
      return [String(n + 1), ...(n ? [String(-n)] : [])];
    },
  },
  shade: {
    // the right columns/rows (or a cells in every bar) and the product in lowest terms
    right: q => {
      const [n, d] = String(q.answer).split('/');
      const parts = d ? [n, d] : [n];
      return q.kind === 'of'
        ? { cols: [...Array(q.a).keys()], rows: [...Array(q.c).keys()], parts }
        : { bars: Array.from({ length: q.n }, () => [...Array(q.a).keys()]), parts };
    },
    // one column / one row too many, the product unreduced (×2), added instead of multiplied, one bar one cell short
    slips: q => {
      const ok = HANDS_ON.shade.right(q);
      const [n, d] = String(q.answer).split('/');
      const out = [{ ...ok, parts: d ? [String(n * 2), String(d * 2)] : [String(Number(n) + 1)] }];
      if (q.kind === 'of') {
        out.push({ ...ok, cols: [...Array(q.a + 1).keys()] }, { ...ok, rows: [...Array(q.c === 1 ? 2 : q.c - 1).keys()] });
        if (`${q.a + q.c}/${q.b + q.d}` !== q.answer) out.push({ ...ok, parts: [String(q.a + q.c), String(q.b + q.d)] });
      } else {
        out.push({ ...ok, bars: ok.bars.map((b, i) => (i ? b : b.slice(1))) });
      }
      return out;
    },
  },
  scribe: {
    // the opening set to the radius (and the centre on the named point)
    right: q => (q.points ? { r: q.r, centre: q.centre } : { r: q.r }),
    // the opening set to the diameter (also C÷3.14), half a centimetre off, r² for an area, and the wrong centre
    slips: q => {
      const c = q.points ? { centre: q.centre } : {};
      const out = [{ r: 2 * q.r, ...c }, { r: q.r === 6 ? 5.5 : q.r + 0.5, ...c }];
      if (q.given === 'S' && q.r !== 1) out.push({ r: q.r * q.r, ...c });
      if (q.points) out.push({ r: q.r, centre: q.points.find(p => p.name !== q.centre).name });
      return out;
    },
  },
  hundred: {
    // exactly q.target cells shaded (a "read" question has them pre-shaded) and, when asked, the percentage typed
    right: q => ({ count: q.target, typed: q.ask ? q.answer : '' }),
    // a cell or a row too many/few, and (when asked) the unshaded part or a number one off typed
    slips: q => {
      const t = q.target, typed = q.ask ? q.answer : '';
      const out = q.kind === 'read' ? [] : [{ count: t + 1, typed }, { count: t - 1, typed }, { count: t > 10 ? t - 10 : t + 10, typed }];
      if (q.ask) out.push({ count: t, typed: String(100 - t) }, { count: t, typed: String(t + 1) });
      return out;
    },
  },
  // generic for types/frac.js "fracfill": one box per plain field, numerator/denominator (and whole) per fraction field
  fracfill: {
    right: q => q.fields.flatMap(f => {
      if (!f.frac) return [String(f.answer)];
      const m = String(f.answer).match(/^(?:(\d+)又)?(\d+)\/(\d+)$/);
      return m[1] ? [m[1], m[2], m[3]] : [m[2], m[3]];
    }),
    // the same value unreduced (×2), and the numerator one off
    slips: q => {
      const r = HANDS_ON.fracfill.right(q);
      let i = 0;
      const unreduced = [], off = [];
      for (const f of q.fields) {
        if (!f.frac) { unreduced.push(r[i]); off.push(String(Number(r[i]) + 1)); i += 1; continue; }
        const mixed = /又/.test(f.answer);
        if (mixed) { unreduced.push(r[i]); off.push(r[i]); i += 1; }
        unreduced.push(String(2 * r[i]), String(2 * r[i + 1]));
        off.push(String(Number(r[i]) + 1), r[i + 1]);
        i += 2;
      }
      return [unreduced, off].filter(x => x.join() !== r.join());
    },
  },
  solid: {
    right: q => [...q.answer],
    // one left out, one extra circled (a 正方体 for 长方体 and the other way round when there is one), and everything circled
    slips: q => {
      const out = [q.answer.slice(1)];
      const others = q.items.map((_, i) => i).filter(i => !q.answer.includes(i));
      const swap = { cube: 'cuboid', cuboid: 'cube' }[q.target.shape];
      const extra = others.find(i => q.items[i].k === swap) ?? others[0];
      out.push([...q.answer, extra].sort((a, b) => a - b));
      out.push(q.items.map((_, i) => i));
      return out;
    },
  },
  tenframe: {
    // the target frame filled to 10 and the sum typed
    right: q => ({ moved: 10 - [q.a, q.b][q.target], typed: String(q.answer) }),
    // one short of ten, one past ten, the sum one off, and 10 plus the whole other addend (forgot what was moved)
    slips: q => {
      const need = 10 - [q.a, q.b][q.target], s = [q.a, q.b][1 - q.target];
      return [
        { moved: need - 1, typed: String(q.answer) },
        { moved: need + 1, typed: String(q.answer) },
        { moved: need, typed: String(q.answer - 1) },
        { moved: need, typed: String(10 + s) },
      ];
    },
  },
  rods: {
    right: q => Object.assign({ tens: Math.floor(q.n / 10), ones: q.n % 10 }, q.ask === 'write' ? { number: String(q.n) } : {}),
    // one single too many / too few, a bundle missing (20 as 1 捆), tens and ones swapped, and for "write" the digits
    // written the wrong way round (14 → 41) or one off
    slips: q => {
      const t = Math.floor(q.n / 10), o = q.n % 10, w = q.ask === 'write' ? { number: String(q.n) } : {};
      const out = [Object.assign({ tens: t, ones: (o + 1) % 10 }, w), Object.assign({ tens: t - 1, ones: o }, w)];
      if (o <= 2 && o !== t) out.push(Object.assign({ tens: o, ones: t }, w));
      if (q.ask === 'write') {
        out.push({ tens: t, ones: o, number: String(q.n + 1) });
        if (o && o !== t) out.push({ tens: t, ones: o, number: `${o}${t}` });
      }
      return out;
    },
  },
  queue: {
    right: q => [...q.answer],
    // 第几 circled as 几只 (and the reverse), counted from the other side, one too many / too few
    slips: q => {
      const size = q.animals.length, other = q.side === 'left' ? 'right' : 'left';
      const order = side => q.animals.map((_, i) => (side === 'left' ? i : size - 1 - i));
      const out = [];
      if (q.kind === 'nth') {
        out.push(order(q.side).slice(0, q.n).sort((x, y) => x - y));
        out.push([order(other)[q.n - 1]]);
        out.push([order(q.side)[q.n - 2]]);
      } else {
        out.push([order(q.side)[q.n - 1]]);
        out.push(order(other).slice(0, q.n).sort((x, y) => x - y));
        out.push(order(q.side).slice(0, q.n + 1).sort((x, y) => x - y));
      }
      return out;
    },
  },
  split: {
    // the value is k: the first k things are one part, the rest the other
    right: q => (q.given ? (q.given.side === 'left' ? q.given.value : q.n - q.given.value) : Math.ceil(q.n / 2)),
    // all in one part (the other has 0), and when one part is given: one too many / too few on that side, or the sides swapped
    slips: q => {
      const out = [q.n];
      if (q.given) {
        const k = q.given.side === 'left' ? q.given.value : q.n - q.given.value;
        for (const s of [k - 1, k + 1, q.n - k]) if (s >= 1 && s <= q.n - 1 && s !== k && !out.includes(s)) out.push(s);
      }
      return out;
    },
  },
  bins: {
    right: q => [...q.answer],
    // one thing in the next basket, one left unsorted, and everything in the first basket
    slips: q => [
      q.answer.map((p, i) => (i === 0 ? (p + 1) % q.bins.length : p)),
      q.answer.map((p, i) => (i === q.answer.length - 1 ? -1 : p)),
      q.answer.map(() => 0),
    ],
  },
  place: {
    right: q => q.answer.map(([r, c]) => r * q.map.cols + c),
    // east/west (or north/south) mirrored around the reference, two buildings swapped, one building one cell off
    slips: q => {
      const at = q.answer.map(([r, c]) => r * q.map.cols + c), out = [];
      const pos = {};
      q.map.spots.forEach(s => (pos[s.name] = [s.r, s.c]));
      q.items.forEach((it, i) => (pos[it.name] = q.answer[i]));
      const cl = q.clues[0], i = q.items.findIndex(it => it.name === cl.a), ref = pos[cl.b], [r, c] = q.answer[i];
      const mr = 2 * ref[0] - r, mc = 2 * ref[1] - c;
      if (mr >= 0 && mr < q.map.rows && mc >= 0 && mc < q.map.cols) out.push(at.map((v, j) => (j === i ? mr * q.map.cols + mc : v)));
      if (at.length > 1) out.push([at[1], at[0], ...at.slice(2)]);
      const free = [...Array(q.map.rows * q.map.cols).keys()].find(k => !at.includes(k) && !q.map.spots.some(s => s.r * q.map.cols + s.c === k));
      out.push(at.map((v, j) => (j === at.length - 1 ? free : v)));
      return out;
    },
  },
  deal: {
    // plates: every plate gets the quotient; bags: q.total / q.size bags of q.size
    right: q => ({ held: q.kind === 'plates' ? Array(q.n).fill(q.total / q.n) : Array(q.total / q.size).fill(q.size), typed: q.answer }),
    // one plate with one extra (another one short), one item left in the pile, the divisor typed as the answer
    slips: q => {
      const ok = HANDS_ON.deal.right(q), out = [];
      if (q.kind === 'plates') out.push({ held: ok.held.map((n, i) => (i === 0 ? n + 1 : i === 1 ? n - 1 : n)), typed: q.answer });
      else out.push({ held: [...ok.held.slice(0, -1), q.size - 1, 1], typed: q.answer });
      out.push({ held: ok.held.map((n, i) => (i === ok.held.length - 1 ? n - 1 : n)), typed: q.answer });
      const given = String(q.kind === 'plates' ? q.n : q.size);
      if (given !== String(q.answer)) out.push({ held: ok.held, typed: given });
      out.push({ held: ok.held, typed: String(Number(q.answer) + 1) });
      return out;
    },
  },
  span: {
    // read: the length typed; draw: the end tick of the segment
    right: q => (q.kind === 'read' ? { length: String(q.end - q.start) } : { end: q.start + q.len }),
    // read: the right-end reading (left end not at 0), the left-end reading, one more; draw: drawn to tick q.len from a
    // start that is not 0, one tick short, one tick too far
    slips: q => {
      if (q.kind === 'read') {
        const n = q.end - q.start, out = [{ length: String(n + 1) }, { length: String(n - 1) }];
        if (q.start) out.push({ length: String(q.end) }, { length: String(q.start) });
        return out;
      }
      const out = [{ end: q.start + q.len - 1 }];
      if (q.start + q.len < q.max) out.push({ end: q.start + q.len + 1 });
      if (q.start) out.push({ end: q.len });
      return out;
    },
  },
  array: {
    right: q => ({ r: q.rows, c: q.cols, total: String(q.product) }),
    // rows and columns swapped for "几个几", one row short, and the product off by one
    slips: q => [
      ...(q.swap || q.rows === q.cols ? [] : [{ r: q.cols, c: q.rows, total: String(q.product) }]),
      { r: q.rows - 1, c: q.cols, total: String(q.product) },
      { r: q.rows, c: q.cols, total: String(q.product + 1) },
    ],
  },
  chant: {
    right: q => q.answer,
    // the two numbers swapped (八七五十六), 得 left out (一七七), the product one off (七八五十七), and an unfinished 口诀
    slips: q => {
      const out = [q.answer.slice(0, -1), q.answer.slice(0, 2) + '十' + q.answer.slice(2)];
      if (q.a !== q.b) out.push(q.answer[1] + q.answer[0] + q.answer.slice(2));
      if (q.answer.includes('得')) out.push(q.answer.replace('得', ''));
      const last = '一二三四五六七八九'.indexOf(q.answer.slice(-1));
      if (last >= 0) out.push(q.answer.slice(0, -1) + '一二三四五六七八九'[(last + 1) % 9]);
      return out;
    },
  },
  stack: {
    right: q => q.solution,
    // an extra cube on the tallest stack, and the leftmost column left empty
    slips: q => {
      const h = q.solution, top = Math.max(...h.flat());
      let done = false;
      const taller = h.map(row => row.map(v => (!done && v === top && top < 3 ? ((done = true), v + 1) : v)));
      const out = [h.map(row => row.map((v, x) => (x ? v : 0)))];
      if (done) out.push(taller);
      return out;
    },
  },
  viewpick: {
    right: q => q.answer,
    slips: q => ['A', 'B', 'C', 'D'].filter(l => l !== q.answer),
  },
  pickbase: {
    right: q => ({ picked: [...q.valid[0]], area: q.area }),
    // a slanted side used as the height; a base with the other base's height; and, for 三角形/梯形, forgetting ÷2
    slips: q => {
      const sides = q.segs.filter(s => s.kind === 'side').map(s => s.id);
      const out = [];
      if (q.shape === 'trap') {
        const leg = sides.find(id => !['AD', 'BC'].includes(id) && !q.valid.some(v => v.includes(id)));
        if (leg) out.push({ picked: ['AD', 'BC', leg], area: q.area });
        out.push({ picked: ['AD', 'BC'], area: q.area });
      } else {
        const base = q.valid[0].find(id => sides.includes(id));
        const slant = sides.find(id => id !== base);
        out.push({ picked: [base, slant], area: q.area });
        const other = q.valid[1] && q.valid[1].find(id => !sides.includes(id));
        if (other) out.push({ picked: [base, other], area: q.area });
      }
      if (q.shape !== 'para') out.push({ picked: [...q.valid[0]], area: String(Number(q.area) * 2) });
      return out;
    },
  },
  mirror: {
    right: q => q.target.map(c => [...c]),
    // the half copied across without flipping it, one cell left out, and one extra cell
    slips: q => {
      const v = q.axis.dir === 'v' ? 0 : 1, lo = Math.min(...q.target.map(c => c[v])), glo = Math.min(...q.given.map(c => c[v]));
      const copied = q.given.map(c => c.map((n, i) => (i === v ? n + lo - glo : n)));
      const spare = [...Array(q.cols * q.rows).keys()].map(i => [i % q.cols, Math.floor(i / q.cols)])
        .find(c => !q.target.some(t => t[0] === c[0] && t[1] === c[1]) && !q.given.some(g => g[0] === c[0] && g[1] === c[1]));
      return [copied, q.target.slice(1), [...q.target, spare]];
    },
  },
  slide: {
    right: q => [q.target[0] - q.start[0], q.target[1] - q.start[1]],
    // one square short, and the empty squares between the two pictures counted instead of the distance moved
    slips: q => {
      const dx = q.target[0] - q.start[0], dy = q.target[1] - q.start[1], w = Math.max(...q.shape.map(c => c[0])) + 1;
      const out = [dx ? [dx - Math.sign(dx), dy] : [dx, dy - Math.sign(dy)], [-dx, -dy]];
      if (Math.abs(dx) > w) out.push([dx - Math.sign(dx) * w, dy]);
      return out;
    },
  },
  expr: {
    right: q => [...q.target],
    // the bank's typical slips (a + 28 for a − 28, 4 ÷ m for m ÷ 4, 2 × a + b for 2 × (a + b)…), plus the target with
    // its last card dropped (an unfinished expression is not accepted as an answer either)
    slips: q => [...q.wrong, q.target.slice(0, -1)],
  },
  bag: {
    right: q => [...q.calc.example],
    // a ball of a forbidden colour, one ball more than the total, and a tie where one colour must have the most / fewest
    slips: q => {
      const ex = q.calc.example, out = [], at = c => q.colors.indexOf(c);
      const none = q.rules.find(r => r.is === 'none');
      if (none) out.push(ex.map((n, i) => (i === at(none.color) ? n + 1 : n)));
      const all = q.rules.find(r => r.is === 'all');
      if (all) out.push(ex.map((n, i) => (i === at(all.color) ? n - 1 : i === (at(all.color) + 1) % ex.length ? n + 1 : n)));
      if (q.total) out.push(ex.map((n, i) => (i === ex.findIndex(Boolean) ? n + 1 : n)));
      const most = q.rules.find(r => r.cmp === 'most' || r.cmp === 'least' || r.cmp === 'gt');
      if (most) {
        const other = most.b || q.colors.find(c => c !== most.a && !q.rules.some(r => r.is === 'none' && r.color === c));
        out.push(ex.map((n, i) => (i === at(other) ? ex[at(most.a)] : n)));
      }
      const eq = q.rules.find(r => r.cmp === 'eq');
      if (eq) out.push(ex.map((n, i) => (i === at(eq.a) ? n + 1 : n)));
      out.push(ex.map(() => 0));
      return out;
    },
  },
  dot: {
    right: q => q.answer,
    // unsimplified (末尾的 0 没去掉), the point counted from one factor only, and the point one place off
    slips: q => {
      const at = k => {
        const d = q.digits.padStart(k + 1, '0'), s = k ? `${d.slice(0, d.length - k)}.${d.slice(d.length - k)}` : d;
        return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
      };
      const one = (q.a.split('.')[1] || '').length;
      return [q.full, at(one === q.places ? q.places - 1 : one), at(q.places + 1)].filter(v => v !== q.answer);
    },
  },
  plant: {
    right: q => {
      const pts = q.shape === 'road' ? q.n + 1 : q.n, all = [...Array(pts).keys()];
      return { planted: q.rule === 'none' ? all.slice(1, -1) : q.rule === 'one' ? all.slice(0, -1) : all, total: String(q.count) };
    },
    // the first end toggled (missed when it should be planted, planted when it should not), the other end chosen too for
    // "one", and the right trees with a count off by one (e.g. 间隔数 used for 两端都栽)
    slips: q => {
      const r = HANDS_ON.plant.right(q), last = q.shape === 'road' ? q.n : q.n - 1;
      const toggled = r.planted.includes(0) ? r.planted.filter(i => i) : [0, ...r.planted];
      const out = [{ ...r, planted: toggled }, { ...r, total: String(q.count + 1) }, { ...r, total: String(q.count - 1) }];
      if (q.rule === 'one') out.push({ ...r, planted: [...r.planted, last] });
      return out;
    },
  },
  shift: {
    right: q => ({ moves: q.moves, quotient: q.quotient }),
    // one place too few, one place too many, and the 商 off by a factor of 10 (point put in the wrong place)
    slips: q => [
      { moves: q.moves - 1, quotient: q.quotient },
      { moves: q.moves + 1, quotient: q.quotient },
      { moves: q.moves, quotient: String(Number(q.quotient) * 10) },
    ],
  },
  grid: {
    right: q => q.sample,
    // P itself; a perpendicular when a parallel was asked (and the other way round); one square off a right point
    slips: q => {
      const ab = [q.b[0] - q.a[0], q.b[1] - q.a[1]], p = q.p;
      const other = q.kind === 'parallel' ? [-ab[1], ab[0]] : ab;
      const near = q.kind === 'parallel' ? (ab[1] ? [ab[0] + 1, ab[1]] : [ab[0], 1]) : (ab[0] ? [-ab[1] + 1, ab[0]] : [-ab[1], ab[0] + 1]);
      return [[...p], [p[0] + other[0], p[1] + other[1]], [p[0] + near[0], p[1] + near[1]]];
    },
  },
  quads: {
    right: q => q.answer,
    // one shape missed; one extra shape picked
    slips: q => [q.answer.slice(1), [...q.answer, q.shapes.findIndex((_, i) => !q.answer.includes(i))]],
  },
  gauge: {
    right: q => String(q.deg),
    // the other scale (180−x), one degree off, and the reading of the next big mark
    slips: q => [String(180 - q.deg), String(q.deg + 1), String(q.deg + 10)],
  },
  drawangle: {
    right: q => q.deg,
    // drawn on the other scale, one degree short, ten degrees too far
    slips: q => [180 - q.deg, q.deg - 1, q.deg + 10],
  },
  relation: {
    right: q => ({ relation: q.relation, answer: q.fields[0].answer }),
    // a wrong relation with the right number, and the right relation with a miscalculated number
    slips: q => [
      { relation: q.relations.find(r => r !== q.relation), answer: q.fields[0].answer },
      { relation: q.relation, answer: String(Number(q.fields[0].answer) + 10) },
    ],
  },
  column: {
    right: q => [...q.rows],
    // 十位乘得的积 not shifted (246 for 2460), the final sum off by 10, and 个位乘得的积 off by one
    slips: q => [
      [q.rows[0], String(Number(q.rows[1]) / 10), q.rows[2]],
      [q.rows[0], q.rows[1], String(Number(q.rows[2]) + 10)],
      [String(Number(q.rows[0]) + 1), q.rows[1], q.rows[2]],
    ],
  },
  drawbar: {
    right: q => q.chart.items.map(it => it.value / q.chart.scale),
    // the first bar one 格 off; each value drawn as its number of units (capped at the top); 每格 read as half of what it is
    slips: q => {
      const c = q.chart, h = c.items.map(it => it.value / c.scale);
      return [
        h.map((v, i) => (i ? v : v === c.cells ? v - 1 : v + 1)),
        c.items.map(it => Math.min(c.cells, it.value)),
        h.map(v => Math.min(c.cells, v * 2)),
      ];
    },
  },
  beads: {
    right: q => String(q.number).padStart(9, '0').split('').map(Number),
    // one bead too many on the 个位 rod, and the digits pushed one rod to the left (a 0 left out)
    slips: q => {
      const d = String(q.number).padStart(9, '0').split('').map(Number);
      return [d.map((v, i) => (i === 8 ? (v + 1) % 10 : v)), [...d.slice(1), 0]];
    },
  },
};
// ---- mult2: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  // HANDS_ON entries for 两位数乘两位数 (mult2).
  const parts = (q, cut) => [q.cols * cut, q.cols * (q.rows - cut), q.cols * q.rows].map(String);
  const own = {
    mult2dots: {
      // cut below the 10th row, then 列×10, 列×剩下的行, the total
      right: q => ({ cut: 10, typed: parts(q, 10) }),
      // cut at the wrong row (numbers right for that cut), ×10 written without its 0, lower block wrong, total added
      // wrong, the total right but no 10-row block
      slips: q => {
        const t = parts(q, 10);
        const wrongCut = q.rows - 10 === 1 ? 9 : 1;
        return [
          { cut: wrongCut, typed: parts(q, wrongCut) },
          { cut: 10, typed: [String(q.cols), t[1], t[2]] },
          { cut: 10, typed: [t[0], String(Number(t[1]) + q.cols), t[2]] },
          { cut: 10, typed: [t[0], t[1], String(Number(t[0]) * 10 + Number(t[1]))] },
          { cut: 7, typed: [...parts(q, 7).slice(0, 2), t[2]] },
        ];
      },
    },
  };
  return own;
})()));
// ---- boxes: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  // HANDS_ON entries for 拆盒子叠盒子 (boxes).
  const touching = (a, b) =>
    ((a[0] + a[2] === b[0] || b[0] + b[2] === a[0]) && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]) ||
    ((a[1] + a[3] === b[1] || b[1] + b[3] === a[1]) && a[0] < b[0] + b[2] && b[0] < a[0] + a[2]);
  const own = {
    boxesopp: {
      // the face opposite the marked one
      right: q => ({ face: q.answer }),
      // the marked face itself, a face touching it, and every other face that is not the answer
      slips: q => {
        const r = q.net.rects, m = q.net.mark;
        const out = [{ face: m }];
        const near = r.findIndex((x, i) => i !== m && touching(x, r[m]));
        if (near >= 0) out.push({ face: near });
        r.forEach((_, i) => { if (i !== m && i !== q.answer && i !== near) out.push({ face: i }); });
        return out;
      },
    },
    boxesfold: {
      // exactly the nets that fold into a cube
      right: q => ({ picked: [...q.answer] }),
      // one net that does not fold added, one that folds left out, everything picked
      slips: q => {
        const out = [];
        const bad = [0, 1, 2, 3].filter(i => !q.answer.includes(i));
        out.push({ picked: [...q.answer, bad[0]].sort() });
        if (q.answer.length > 1) out.push({ picked: q.answer.slice(1) });
        else out.push({ picked: [bad[1]] });
        out.push({ picked: [0, 1, 2, 3] });
        return out;
      },
    },
  };
  return own;
})()));
// ---- frac3: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  const own = {
    frac3cut: {
      // cut into q.b parts, shade the first q.a (any parts count)
      right: q => ({ parts: q.b, on: [...Array(q.a).keys()] }),
      // numerator and denominator swapped, cut into the wrong number of parts, one too few / too many shaded, the rest shaded
      slips: q => {
        const n = k => [...Array(k).keys()];
        const out = [{ parts: q.a, on: n(q.a) }, { parts: q.b, on: n(q.a - 1) }, { parts: q.b, on: n(q.b) }];
        if (q.a + 1 < q.b) out.push({ parts: q.b, on: n(q.a + 1) });
        if (q.b - q.a !== q.a) out.push({ parts: q.b, on: n(q.b - q.a) });
        const other = q.choices.find(c => c !== q.b && c > q.a);
        out.push({ parts: other, on: n(q.a) });
        return out.filter(v => v.on.length && q.choices.includes(v.parts));
      },
    },
    frac3share: {
      // q.b plates, the first q.a picked, the number of things typed
      right: q => ({ plates: q.b, on: [...Array(q.a).keys()], typed: String(q.total / q.b * q.a) }),
      // a plates instead of b, one share only, typed a, typed the rest, wrong number of plates picked
      slips: q => {
        const n = k => [...Array(k).keys()], want = q.total / q.b * q.a, per = q.total / q.b;
        const out = [
          { plates: q.b, on: n(q.a), typed: String(want + 1) },
          { plates: q.b, on: n(q.a), typed: String(q.total - want) },
          { plates: q.b, on: n(q.b), typed: String(want) },
        ];
        if (q.a > 1) out.push({ plates: q.b, on: n(q.a), typed: String(per) }, { plates: q.b, on: n(q.a), typed: String(q.a) });
        if (q.a > 1 && q.choices.includes(q.a)) out.push({ plates: q.a, on: n(q.a), typed: String(want) });
        const odd = q.choices.find(c => q.total % c);
        if (odd) out.push({ plates: odd, on: n(Math.min(q.a, odd)), typed: String(want) });
        return out;
      },
    },
    // copy of the generic HANDS_ON.fracfill in tests/test_engine.cjs (already there — do not paste this one)
    fracfill: {
      right: q => q.fields.flatMap(f => {
        if (!f.frac) return [String(f.answer)];
        const m = String(f.answer).match(/^(?:(\d+)又)?(\d+)\/(\d+)$/);
        return m[1] ? [m[1], m[2], m[3]] : [m[2], m[3]];
      }),
      slips: q => {
        const r = own.fracfill.right(q);
        let i = 0;
        const unreduced = [], off = [];
        for (const f of q.fields) {
          if (!f.frac) { unreduced.push(r[i]); off.push(String(Number(r[i]) + 1)); i += 1; continue; }
          const mixed = /又/.test(f.answer);
          if (mixed) { unreduced.push(r[i]); off.push(r[i]); i += 1; }
          unreduced.push(String(2 * r[i]), String(2 * r[i + 1]));
          off.push(String(Number(r[i]) + 1), r[i + 1]);
          i += 2;
        }
        return [unreduced, off].filter(x => x.join() !== r.join());
      },
    },
  };
  return own;
})()));
// ---- ratiobasic: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  const own = {
    ratiobasicmix: {
      // the smallest whole-number mix (kind "same"), or the only one (fixed / total)
      right: q => {
        for (let k = 1; k <= q.max; k++) for (let x = 1; x <= q.max; x++) for (let y = 1; y <= q.max; y++) {
          if (x * q.rb !== y * q.ra) continue;
          if (q.kind === 'total' && x + y !== q.total) continue;
          if (q.kind === 'fixed' && ((q.fixed[0] !== null && x !== q.fixed[0]) || (q.fixed[1] !== null && y !== q.fixed[1]))) continue;
          return { x, y };
        }
        throw Error('no mix for ' + q.id);
      },
      // front and back swapped, the same number added to both, one cup off, (total) right ratio but wrong total
      slips: q => {
        const r = own.ratiobasicmix.right(q), out = [];
        const keep = v => {
          if (q.kind === 'fixed') { if (q.fixed[0] !== null) v.x = q.fixed[0]; else v.y = q.fixed[1]; }
          if (v.x > 0 && v.y > 0 && v.x <= q.max && v.y <= q.max && !(v.x * q.rb === v.y * q.ra && (q.kind !== 'total' || v.x + v.y === q.total))) out.push(v);
        };
        if (q.ra !== q.rb) keep({ x: r.y, y: r.x });
        keep({ x: r.x + 1, y: r.y + 1 });
        keep({ x: r.x, y: r.y + 1 });
        keep({ x: r.x + 1, y: r.y });
        if (q.kind === 'total') {
          const [sa, sb] = [q.ra / gcd(q.ra, q.rb), q.rb / gcd(q.ra, q.rb)];
          if (sa !== r.x) out.push({ x: sa, y: sb });
        }
        return out;
      },
    },
    ratiobasicsplit: {
      // cut into ra + rb parts, the first ra to names[0], the rest to names[1], both amounts typed
      right: q => {
        const per = q.total / (q.ra + q.rb);
        return { cut: q.ra + q.rb, segs: [...Array(q.ra).fill(0), ...Array(q.rb).fill(1)], typed: [String(per * q.ra), String(per * q.rb)] };
      },
      // wrong number of parts, parts given the wrong way round, one share only typed, amounts swapped, total ÷ front term
      slips: q => {
        const per = q.total / (q.ra + q.rb), x = per * q.ra, y = per * q.rb, s = q.ra + q.rb, T = [String(x), String(y)];
        const out = [
          { cut: s, segs: [...Array(q.rb).fill(0), ...Array(q.ra).fill(1)], typed: T },
          { cut: s, segs: [...Array(q.ra).fill(0), ...Array(q.rb).fill(1)], typed: [String(per), String(per)] },
          { cut: s, segs: [...Array(q.ra).fill(0), ...Array(q.rb).fill(1)], typed: [String(x + 1), T[1]] },
        ];
        if (q.ra !== q.rb) {
          out.push({ cut: s, segs: [...Array(q.ra).fill(0), ...Array(q.rb).fill(1)], typed: [T[1], T[0]] });
          const wrong = Math.max(q.ra, q.rb);
          if (wrong >= 2) out.push({ cut: wrong, segs: Array(wrong).fill(0).map((_, i) => (i < Math.min(q.ra, q.rb) ? 0 : 1)), typed: T });
        }
        if (q.total % q.ra === 0 && q.ra > 1) out.push({ cut: s, segs: [...Array(q.ra).fill(0), ...Array(q.rb).fill(1)], typed: [String(q.total / q.ra), T[1]] });
        if (s * 2 <= 10) out.push({ cut: s * 2, segs: [...Array(q.ra * 2).fill(0), ...Array(q.rb * 2).fill(1)], typed: T });
        return out;
      },
    },
    // copy of the generic HANDS_ON.fracfill in tests/test_engine.cjs (already there — do not paste this one)
    fracfill: {
      right: q => q.fields.flatMap(f => {
        if (!f.frac) return [String(f.answer)];
        const m = String(f.answer).match(/^(?:(\d+)又)?(\d+)\/(\d+)$/);
        return m[1] ? [m[1], m[2], m[3]] : [m[2], m[3]];
      }),
      slips: q => {
        const r = own.fracfill.right(q);
        let i = 0;
        const unreduced = [], off = [];
        for (const f of q.fields) {
          if (!f.frac) { unreduced.push(r[i]); off.push(String(Number(r[i]) + 1)); i += 1; continue; }
          const mixed = /又/.test(f.answer);
          if (mixed) { unreduced.push(r[i]); off.push(r[i]); i += 1; }
          unreduced.push(String(2 * r[i]), String(2 * r[i + 1]));
          off.push(String(Number(r[i]) + 1), r[i + 1]);
          i += 2;
        }
        return [unreduced, off].filter(x => x.join() !== r.join());
      },
    },
  };
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  return own;
})()));
// ---- linechart: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  // HANDS_ON entries for 折线统计图 (linechart): paste into tests/test_engine.cjs.
  const own = {
    linechartplot: {
      // every point on the grid line of its value (with a 折断 the first grid line is chart.base)
      right: q => q.chart.values.map(v => (q.chart.base ? (v - q.chart.base) / q.chart.scale + 1 : v / q.chart.scale)),
      // the first point one grid line off; every value counted as 格数 (每格当作 1, capped at the top); two neighbours swapped
      slips: q => {
        const c = q.chart, k = c.values.map(v => (c.base ? (v - c.base) / c.scale + 1 : v / c.scale));
        const out = [k.map((v, i) => (i ? v : v === c.cells ? v - 1 : v + 1))];
        if (c.scale !== 1) out.push(c.values.map(v => Math.min(c.cells, c.base ? v - c.base + 1 : v)));
        const j = k.findIndex((v, i) => i + 1 < k.length && v !== k[i + 1]);
        const sw = [...k];
        [sw[j], sw[j + 1]] = [sw[j + 1], sw[j]];
        out.push(sw);
        return out;
      },
    },
    linechartseg: {
      right: q => q.answer,
      // every other segment: a gentler one, one going the other way, a flat one
      slips: q => q.chart.values.slice(1).map((_, i) => i).filter(i => i !== q.answer),
    },
  };
  return own;
})()));
// ---- piechart: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  // HANDS_ON entries for 扇形统计图 (piechart): paste into tests/test_engine.cjs.
  const piechartCells = (q, want) => want.flatMap((n, i) => Array(n).fill(i));
  const own = {
    piechartpaint: {
      // each part painted pct ÷ (100 ÷ slices) 小格, the whole circle filled
      right: q => ({ cells: piechartCells(q, q.parts.map(p => p.pct / (100 / q.slices))) }),
      // one 小格 of the first part left white; one 小格 painted in the neighbour's colour; the numbers painted as 格数
      // (count questions) or the percentages painted as 格数, cut off at the circle
      slips: q => {
        const st = 100 / q.slices, want = q.parts.map(p => p.pct / st);
        const white = piechartCells(q, want);
        white[0] = -1;
        const swap = piechartCells(q, want.map((n, i) => (i === 0 ? n - 1 : i === 1 ? n + 1 : n)));
        const raw = piechartCells(q, q.parts.map(p => (q.kind === 'count' ? p.n : p.pct))).slice(0, q.slices);
        while (raw.length < q.slices) raw.push(-1);
        const out = [{ cells: white }, { cells: swap }];
        if (raw.join() !== piechartCells(q, want).join()) out.push({ cells: raw });
        return out;
      },
    },
    piechartpick: {
      right: q => q.answer,
      // every other sector
      slips: q => q.pie.parts.map((_, i) => i).filter(i => i !== q.answer),
    },
  };
  return own;
})()));
// ---- lookaround: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  const own = {
    lookaroundgrid: {
      // the view drawn in the grid's lower-left corner
      right: q => q.view.map(c => [...c]),
      // drawn mirrored, the view from another side, one square left out, one square too many (on top of the first column)
      slips: q => {
        const v = q.view, out = [];
        const key = c => JSON.stringify([...c].map(x => [...x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
        const w = Math.max(...v.map(c => c[0]));
        const mir = v.map(([c, r]) => [w - c, r]);
        if (key(mir) !== key(v)) out.push(mir);
        if (v.length > 1) out.push(v.slice(1));
        const top0 = Math.max(...v.filter(c => c[0] === 0).map(c => c[1]));
        if (top0 < 2) out.push([...v, [0, top0 + 1]]);
        out.push([...v.map(([c, r]) => [c + 1, r]), [0, 0]].filter((c, i, a) => a.findIndex(x => x[0] === c[0] && x[1] === c[1]) === i));
        return out.filter(s => s.length && key(s) !== key(v) && s.every(([c, r]) => c < q.cols && r < q.rows));
      },
    },
    lookaroundseat: {
      // the child who took the photo; slips: each of the other three children
      right: q => q.answer,
      slips: q => ['N', 'E', 'S', 'W'].filter(p => p !== q.answer),
    },
  };
  return own;
})()));
// ---- foldshape: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  const own = {
    foldshapestamp: {
      // every print the solid's faces can stamp
      right: q => [...q.answer],
      // one right print left out (when there are two or more), one wrong print added, only the wrong prints
      slips: q => {
        const all = q.prints.map((_, i) => i), wrong = all.filter(i => !q.answer.includes(i)), out = [];
        if (q.answer.length > 1) out.push(q.answer.slice(1));
        if (wrong.length) out.push([...q.answer, wrong[0]].sort((a, b) => a - b));
        if (wrong.length) out.push([...wrong]);
        out.push(all);
        return out;
      },
    },
    foldshapeopen: {
      // the pieces counted by shape
      right: q => ({ ...q.pieces }),
      // one piece too few, one too many, squares counted as rectangles, a triangle added
      slips: q => {
        const p = q.pieces, out = [];
        const k = Object.keys(p).find(x => p[x] > 0);
        out.push({ ...p, [k]: p[k] - 1 });
        out.push({ ...p, [k]: p[k] + 1 });
        if (p.sq) out.push({ ...p, sq: 0, rect: p.rect + p.sq });
        out.push({ ...p, tri: 1 });
        return out;
      },
    },
  };
  return own;
})()));
// ---- mixed: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  // 混合运算小达人 (types/mixed.js)
  const MIXED_SYM = { '＋': '+', '－': '-', '×': '*', '÷': '/' };
  const mixedTok = s => (s.match(/\d+|[＋－×÷()]/g) || []).map(x => (/\d/.test(x) ? Number(x) : MIXED_SYM[x] || x));
  // the steps of q.answerText (each line after “＝”): which operator collapsed and its result
  const mixedRight = q => {
    const lines = q.answerText.split('＝').map(mixedTok), out = [];
    for (let n = 0; n + 1 < lines.length; n++) {
      const t = lines[n], ops = t.map((x, k) => (typeof x === 'string' && '+-*/'.includes(x) ? k : -1)).filter(k => k >= 0);
      const next = lines[n + 1].join(',');
      const i = ops.findIndex(k => {
        if (typeof t[k - 1] !== 'number' || typeof t[k + 1] !== 'number') return false;
        for (const v of [lines[n + 1].find(x => typeof x === 'number' && !t.includes(x)), ...lines[n + 1].filter(x => typeof x === 'number')]) {
          let c = [...t.slice(0, k - 1), v, ...t.slice(k + 2)];
          const j = k - 1;
          if (t[k - 2] === '(' && t[k + 2] === ')') c = [...c.slice(0, j - 1), v, ...c.slice(j + 2)];
          if (c.join(',') === next) return true;
        }
        return false;
      });
      const k = ops[i];
      out.push({ i, t: String(lines[n + 1][k - 1 - (t[k - 2] === '(' && t[k + 2] === ')' ? 1 : 0)]) });
    }
    return out;
  };
  const own = {
    mixedsteps: {
      right: mixedRight,
      // the first step's result off by one; the last step's result off by ten; a step skipped (too few steps);
      // an order slip: a step on an operator that may not go first (if the line has one)
      slips: q => {
        const r = mixedRight(q), out = [];
        out.push(r.map((s, n) => (n ? s : { i: s.i, t: String(Number(s.t) + 1) })));
        out.push(r.map((s, n) => (n === r.length - 1 ? { i: s.i, t: String(Number(s.t) + 10) } : s)));
        out.push(r.slice(1));
        const ops = mixedTok(q.expr).filter(x => typeof x === 'string' && '+-*/'.includes(x)).length;
        for (let i = 0; i < ops; i++) if (i !== r[0].i) {
          out.push([{ i, t: '1' }, ...r.slice(1)]);
          break;
        }
        return out;
      },
    },
    mixedbuild: {
      right: q => ({ expr: q.expr, typed: String(q.answer) }),
      // brackets left out (when the answer has them) or put around the wrong part; a number left out; a wrong operation;
      // the right expression with a wrong result
      slips: q => {
        const out = [{ expr: q.expr, typed: String(q.answer + 1) }];
        if (q.expr.includes('(')) out.push({ expr: q.expr.replace(/[()]/g, ''), typed: String(q.answer) });
        out.push({ expr: q.expr.replace(String(q.nums[2]), '').replace(/[＋－×÷]$/, '').replace(/^[＋－×÷]/, '').replace(/[＋－×÷]{2}/, m => m[0]).replace('()', ''), typed: String(q.answer) });
        const flipped = q.expr.replace(/[＋－]/, m => (m === '＋' ? '－' : '＋')).replace(/[×÷]/, m => (/[＋－]/.test(q.expr) ? m : m === '×' ? '÷' : '×'));
        out.push({ expr: flipped, typed: String(q.answer) });
        return out;
      },
    },
  };
  return own;
})()));
// ---- relation: hands-on modes ----
Object.assign(HANDS_ON, (({ fracfill, ...own }) => own)((() => {
  // 不计算城堡 (types/relation.js)
  const own = {
    relationcompare: {
      right: q => ({ sign: q.sign, why: q.reason }),
      // each wrong sign with the right reason; the right sign with each wrong reason
      slips: q => [
        ...['＞', '＝', '＜'].filter(s => s !== q.sign).map(s => ({ sign: s, why: q.reason })),
        ...q.reasons.filter(r => r !== q.reason).map(r => ({ sign: q.sign, why: r })),
      ],
    },
    relationscale: {
      right: q => q.answer,
      // left as it started; changed the wrong way; one off
      slips: q => {
        const out = [q.start, q.answer + 1, q.answer - 1];
        const d = q.answer - q.start;
        if (q.kind === 'mul' || q.kind === 'div') {
          const k = q.answer > q.start ? q.answer / q.start : q.start / q.answer;
          out.push(q.answer > q.start ? q.start / k : q.start * k);
        } else out.push(q.start - d);
        return [...new Set(out)].filter(n => n !== q.answer && n >= 0 && Number.isInteger(n));
      },
    },
    relationpattern: {
      right: q => [...q.answer],
      // starting a new group instead of finishing the last one; the last shown item repeated; one slot wrong
      slips: q => {
        const L = q.unit.length, out = [];
        const restart = q.answer.map((_, j) => q.unit[j % L]);
        if (restart.join() !== q.answer.join()) out.push(restart);
        out.push(q.answer.map(() => q.row[q.row.length - 1]));
        out.push(q.answer.map((x, j) => (j === 1 ? (x + 1) % q.kinds.length : x)));
        return out.filter(v => v.join() !== q.answer.join());
      },
    },
  };
  return own;
})()));
for (const game of MODE_GAMES) {
  const b = bank('math', game);
  assert.strictEqual(b.type, 'modes', game);
  for (const q of b.questions) {
    const m = HANDS_ON[q.mode];
    assert.ok(modes.check(q, m ? m.right(q) : right(q)), `${q.id} right answer graded wrong`);
    assert.ok(modes.solution(q) && modes.describe(q), `${q.id} has no solution or description`);
    if (!q.mode) for (const o of q.options) assert.strictEqual(modes.check(q, o), String(o) === String(q.answer), `${q.id} option ${o}`);
    if (q.mode === 'fill') assert.ok(!modes.check(q, q.fields.map(f => String(Number(f.answer) + 1))), `${q.id} off by one graded right`);
    if (m) for (const slip of m.slips(q)) assert.ok(!modes.check(q, slip), `${q.id} slip ${JSON.stringify(slip)} graded right`);
  }
}

// Typed decimals compare as numbers: 1.30 is 1.3, but 1.05 is not 1.5 and half-typed numbers are wrong.
const decimalQ = { mode: 'fill', fields: [{ answer: '1.3' }] };
assert.ok(modes.check(decimalQ, ['1.30']));
assert.ok(!modes.check({ mode: 'fill', fields: [{ answer: '1.05' }] }, ['1.5']));
assert.ok(!modes.check(decimalQ, ['1.']) && !modes.check(decimalQ, ['.3']));

// fracfill (types/frac.js): a fraction box is right only in lowest terms; mixed numbers need a proper fraction part.
const fq = { mode: 'fracfill', fields: [{ frac: true, answer: '1/2' }] };
assert.ok(modes.check(fq, ['1', '2']) && !modes.check(fq, ['2', '4']) && !modes.check(fq, ['1', '3']) && !modes.check(fq, ['1', '0']));
assert.ok(/约分/.test(modes.diagnose(fq, ['2', '4'])));
const mq = { mode: 'fracfill', fields: [{ frac: true, answer: '2又1/3' }, { answer: '5' }] };
assert.ok(modes.check(mq, ['2', '1', '3', '5']) && !modes.check(mq, ['1', '4', '3', '5']) && !modes.check(mq, ['2', '2', '6', '5']) && !modes.check(mq, ['2', '1', '3', '4']));
const iq = { mode: 'fracfill', fields: [{ frac: true, answer: '7/3' }] };
assert.ok(modes.check(iq, ['7', '3']) && !modes.check(iq, ['14', '6']));

console.log('engine ok');
