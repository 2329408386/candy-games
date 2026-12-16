// 比的认识 (六年级上册·比的认识). Needs frac.js (fractions in text are drawn stacked). Ratio sign "∶" (U+2236).
// Mode "ratiobasicmix" 调一调: two ingredients q.ing = [{name, e}, {name, e}] (前项, 后项), target ratio q.ra∶q.rb.
//   Tap ＋/－ to pour cups into each jar (0–q.max each). kind "same": any mix whose ratio equals q.ra∶q.rb is right
//   (q.ra∶q.rb may be not simplest, e.g. 6∶9, so 2∶3 and 4∶6 count too); kind "fixed": q.fixed = [x, null] or
//   [null, y] — that jar is already poured and locked, the other must make the ratio; kind "total": exactly q.total
//   cups in all. Right when x∶y = q.ra∶q.rb (x×rb = y×ra, both > 0) and the kind's condition holds. Value {x, y}.
// Mode "ratiobasicsplit" 按比分配: q.total things (q.unit) shared by q.names[0], q.names[1] in the ratio q.ra∶q.rb.
//   ① pick how many equal parts to cut the bar into (buttons 2–10), ② choose a name and tap parts to give them to
//   that name, ③ type both amounts. Right when the bar has q.ra + q.rb parts, q.ra of them given to names[0] and the
//   other q.rb to names[1], and both typed amounts are right. Value {cut, segs: [0|1|-1 per part], typed: [x, y]}.
(() => {
  'use strict';
  const { el, button } = PK;
  const SIGN = '∶';
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const simp = (a, b) => { const g = gcd(a, b) || 1; return [a / g, b / g]; };

  // ---------- ratiobasicmix ----------
  const fixedOf = q => (q.kind === 'fixed' ? q.fixed : [null, null]);
  const mixRight = (q, x, y) => x > 0 && y > 0 && x * q.rb === y * q.ra
    && (q.kind !== 'total' || x + y === q.total)
    && fixedOf(q).every((f, i) => f === null || f === [x, y][i]);

  function jar(q, a, ctx, i) {
    const col = el('div', 'ratiobasic-col');
    const ing = q.ing[i], n = i ? a.y : a.x, locked = fixedOf(q)[i] !== null;
    col.append(el('div', 'ratiobasic-name', `${ing.e} ${ing.name}`));
    const box = el('div', 'ratiobasic-jar ratiobasic-jar' + i);
    for (let k = 0; k < n; k++) box.append(el('span', 'ratiobasic-cup'));
    box.setAttribute('aria-label', `${ing.name} ${n} 杯`);
    col.append(box);
    col.append(el('div', 'ratiobasic-num', `${n} ${q.cup || '杯'}`));
    if (!ctx.locked) {
      if (locked) col.append(el('div', 'ratiobasic-lock', '已经倒好'));
      else {
        const tools = el('div', 'ratiobasic-tools');
        const minus = button('－', () => ctx.change(s => { if (i) s.y = Math.max(0, s.y - 1); else s.x = Math.max(0, s.x - 1); }), 'ratiobasic-btn');
        const plus = button('＋', () => ctx.change(s => { if (i) s.y = Math.min(q.max, s.y + 1); else s.x = Math.min(q.max, s.x + 1); }), 'ratiobasic-btn plus');
        minus.disabled = n <= 0;
        plus.disabled = n >= q.max;
        minus.setAttribute('aria-label', `${ing.name}倒出 1 ${q.cup || '杯'}`);
        plus.setAttribute('aria-label', `${ing.name}加 1 ${q.cup || '杯'}`);
        tools.append(minus, plus);
        col.append(tools);
      }
    }
    return col;
  }

  PK.modes.ratiobasicmix = {
    init: q => { const f = fixedOf(q); return { x: f[0] ?? 0, y: f[1] ?? 0 }; },
    render(q, a, ctx) {
      const wrap = el('div', 'q-ratiobasic');
      wrap.append(el('p', 'prompt', q.prompt));
      const board = el('div', 'ratiobasic-board');
      const jars = el('div', 'ratiobasic-jars');
      jars.append(jar(q, a, ctx, 0), el('span', 'ratiobasic-sign', SIGN), jar(q, a, ctx, 1));
      board.append(jars);
      let now = `现在 ${q.ing[0].name}${SIGN}${q.ing[1].name} ＝ ${a.x}${SIGN}${a.y}`;
      if (q.kind === 'total') now += `，一共 ${a.x + a.y} ${q.cup || '杯'}`;
      const line = el('p', 'ratiobasic-now nofrac' + (ctx.result ? (ctx.result.correct ? ' good' : ' bad') : ''), now);
      board.append(line);
      if (ctx.result && !ctx.result.correct) board.append(el('p', 'ratiobasic-why nofrac', `可以这样调：${q.answerText}`));
      wrap.append(board);
      return wrap;
    },
    value(q, a) {
      if (!a.x || !a.y) return { incomplete: `两种都要倒一些，${q.ing[0].name}和${q.ing[1].name}都不能是 0 ${q.cup || '杯'}。` };
      return { value: { x: a.x, y: a.y } };
    },
    check: (q, v) => !!v && Number.isInteger(v.x) && Number.isInteger(v.y) && mixRight(q, v.x, v.y),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v) return '';
      const { x, y } = v, [sa, sb] = simp(q.ra, q.rb), A = q.ing[0].name, B = q.ing[1].name;
      if (mixRight(q, x, y)) return '';
      if (q.kind === 'total' && x + y !== q.total && x * q.rb === y * q.ra) {
        return `比对了，可是一共要 ${q.total} ${q.cup || '杯'}，你倒了 ${x + y} ${q.cup || '杯'}。${sa}∶${sb} 一共 ${sa + sb} 份，每份 ${q.total / (sa + sb)} ${q.cup || '杯'}。`;
      }
      if (q.ra !== q.rb && x * q.ra === y * q.rb) return `前后反了：${A}是前项，${B}是后项。${A}∶${B} 要等于 ${q.ra}∶${q.rb}，${A}应该是 ${sa} 份。`;
      if (x - y === q.ra - q.rb && x !== q.ra) return `比的前项和后项要同时乘（或除以）同一个数，不是同时加上（或减去）同一个数。`;
      if (q.kind === 'fixed') {
        const i = q.fixed[0] !== null ? 0 : 1, f = q.fixed[i], k = f / (i ? q.rb : q.ra);
        const other = i ? A : B, need = (i ? q.ra : q.rb) * k;
        const c = q.cup || '杯';
        return `${i ? B : A}占 ${i ? q.rb : q.ra} 份，已经有 ${f} ${c}，1 份是 ${k} ${c}；${other}占 ${i ? q.ra : q.rb} 份，要倒 ${need} ${c}（你倒了 ${i ? x : y} ${c}）。`;
      }
      if (q.kind === 'total') return `${q.ra}∶${q.rb} 一共是 ${q.ra}＋${q.rb}＝${q.ra + q.rb} 份，每份 ${q.total}÷${q.ra + q.rb}＝${q.total / (q.ra + q.rb)} ${q.cup || '杯'}，再分别乘份数。`;
      const [nx, ny] = simp(x, y);
      return `现在是 ${x}∶${y}，化简后是 ${nx}∶${ny}；要调的 ${q.ra}∶${q.rb} 化简后是 ${sa}∶${sb}，不一样。`;
    },
  };

  // ---------- ratiobasicsplit ----------
  const CUTS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const shares = q => { const per = q.total / (q.ra + q.rb); return [per * q.ra, per * q.rb]; };
  const count = (segs, who) => segs.filter(s => s === who).length;

  PK.modes.ratiobasicsplit = {
    init: () => ({ cut: 0, segs: [], pen: 0, parts: ['', ''], active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-ratiobasic');
      wrap.append(el('p', 'prompt', q.prompt));
      const board = el('div', 'ratiobasic-board');
      const pick = el('div', 'ratiobasic-pick');
      pick.append(el('span', 'ratiobasic-step', '① 平均分成'));
      for (const k of CUTS) {
        const b = button(String(k), () => ctx.change(s => { if (s.cut !== k) { s.cut = k; s.segs = Array(k).fill(-1); } }),
          'ratiobasic-cut' + (a.cut === k ? ' on' : ''));
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `平均分成 ${k} 份`);
        pick.append(b);
      }
      pick.append(el('span', 'ratiobasic-step', '份'));
      board.append(pick);
      board.append(el('div', 'ratiobasic-total', `共 ${q.total} ${q.unit}`));
      const bar = el('div', 'ratiobasic-bar');
      const n = a.cut || 1;
      bar.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
      for (let i = 0; i < n; i++) {
        const who = a.cut ? a.segs[i] : -1;
        const cls = 'ratiobasic-seg' + (who >= 0 ? ' who' + who : '');
        if (!a.cut) { bar.append(el('span', cls)); continue; }
        const b = button(who >= 0 ? q.names[who].slice(0, 1) : '', () => ctx.change(s => { s.segs[i] = s.segs[i] === s.pen ? -1 : s.pen; }), cls);
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', `第${i + 1}份${who >= 0 ? '，给' + q.names[who] : ''}`);
        bar.append(b);
      }
      board.append(bar);
      if (a.cut && !ctx.locked) {
        const pens = el('div', 'ratiobasic-pens');
        pens.append(el('span', 'ratiobasic-step', '② 点一份，给'));
        q.names.forEach((name, i) => {
          pens.append(button(name, () => ctx.change(s => (s.pen = i)), `ratiobasic-pen who${i}` + (a.pen === i ? ' on' : '')));
        });
        board.append(pens);
      }
      board.append(el('p', 'ratiobasic-now', a.cut
        ? `平均分成 ${a.cut} 份：${q.names[0]} ${count(a.segs, 0)} 份，${q.names[1]} ${count(a.segs, 1)} 份`
        : `先选：按 ${q.ra}${SIGN}${q.rb} 分，一共要平均分成几份？`));
      if (ctx.result && !ctx.result.correct) {
        const [x, y] = shares(q);
        board.append(el('p', 'ratiobasic-why', `平均分成 ${q.ra}＋${q.rb}＝${q.ra + q.rb} 份，每份 ${q.total / (q.ra + q.rb)} ${q.unit}；${q.names[0]} ${q.ra} 份是 ${x} ${q.unit}，${q.names[1]} ${q.rb} 份是 ${y} ${q.unit}。`));
      }
      wrap.append(board);
      wrap.append(el('p', 'ratiobasic-step ratiobasic-ask', '③ 填一填'));
      const [x, y] = shares(q);
      wrap.append(PK.numberFields([{ before: q.names[0], answer: String(x), unit: q.unit }, { before: q.names[1], answer: String(y), unit: q.unit }], a, ctx));
      return wrap;
    },
    value(q, a) {
      if (!a.cut) return { incomplete: '先选平均分成几份。' };
      if (a.segs.some(s => s < 0)) return { incomplete: '每一份都要分给一个人：选名字，再点长条里的格子。' };
      if (a.parts.some(p => !p)) return { incomplete: '最后把两个数都填上。' };
      return { value: { cut: a.cut, segs: [...a.segs], typed: [...a.parts] } };
    },
    check(q, v) {
      if (!v || !Array.isArray(v.segs) || !Array.isArray(v.typed) || v.cut !== q.ra + q.rb || v.segs.length !== v.cut) return false;
      const [x, y] = shares(q);
      return count(v.segs, 0) === q.ra && count(v.segs, 1) === q.rb && PK.sameNumber(v.typed[0], x) && PK.sameNumber(v.typed[1], y);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || !Array.isArray(v.segs)) return '';
      const [x, y] = shares(q), per = q.total / (q.ra + q.rb), [A, B] = q.names;
      const t = (v.typed || []).map(Number);
      if (v.cut !== q.ra + q.rb) {
        return `按 ${q.ra}∶${q.rb} 分，${A}占 ${q.ra} 份，${B}占 ${q.rb} 份，一共要平均分成 ${q.ra}＋${q.rb}＝${q.ra + q.rb} 份（你分成了 ${v.cut} 份）。`;
      }
      const c0 = count(v.segs, 0), c1 = count(v.segs, 1);
      if (c0 !== q.ra || c1 !== q.rb) {
        if (c0 === q.rb && c1 === q.ra) return `给反了：比的前项 ${q.ra} 是${A}的份数，后项 ${q.rb} 是${B}的份数。`;
        return `${A}要 ${q.ra} 份，${B}要 ${q.rb} 份（你给了${A} ${c0} 份、${B} ${c1} 份）。`;
      }
      if (t[0] === x && t[1] === y) return '';
      if (t[0] === y && t[1] === x) return `两个数填反了：${A}是 ${q.ra} 份，${q.ra}×${per}＝${x}。`;
      if (t[0] === per || t[1] === per) return `${per} ${q.unit}只是 1 份。${A}有 ${q.ra} 份：${per}×${q.ra}＝${x}；${B}有 ${q.rb} 份：${per}×${q.rb}＝${y}。`;
      if (q.total % q.ra === 0 && t[0] === q.total / q.ra) return `不能用总数直接除以 ${q.ra}。先求 1 份：${q.total}÷（${q.ra}＋${q.rb}）＝${per}，再乘份数。`;
      if (t[0] + t[1] !== q.total) return `两个数合起来要等于总数 ${q.total}。先求 1 份：${q.total}÷${q.ra + q.rb}＝${per}。`;
      return `每份 ${per} ${q.unit}：${A} ${per}×${q.ra}＝${x}，${B} ${per}×${q.rb}＝${y}。`;
    },
  };
})();
