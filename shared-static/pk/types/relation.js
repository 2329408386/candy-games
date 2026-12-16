// 不计算城堡 (三年级下册·关系与规律). Load after modes.js.
// Mode "relationcompare" (不计算城堡): q = {left: "36＋29", right: "36＋31", sign: "＜", kind, reasons: [3 texts],
//   reason}. Two castle towers carry the two expressions; the child taps ＞ ＝ ＜ for the circle between them
//   without working them out, then taps the reason card that explains it. Value {sign, why}. Right only when both the
//   sign and the reason (q.reason) are right. kind says how the numbers change (same first addend, same minuend, a
//   factor ×2 and the other ÷2 …) and picks the hint for a wrong sign.
// Mode "relationscale" (相等城堡的天平): q = {left: "26＋18", right: "28＋□", start: 18, answer: 16, kind}. A balance
//   holds the left expression on one pan and the right one on the other; the child sets the number in □ with
//   －10 －1 ＋1 ＋10 (it starts at the matching number of the left side), thinking “26 变成 28 多了 2，另一个加数就要
//   少 2”. The beam stays level while answering and tips after submitting. Value: the number. Right when both sides are
//   equal (= q.answer).
// Mode "relationpattern" (欢庆节日·接着排): q = {kinds: [{e, name}], row: [kind indexes shown], unit: [one group],
//   answer: [kind indexes of the next q.answer.length items]}. The row of lanterns / beads / flowers ends in empty
//   slots; tapping an item below puts it in the next empty slot, tapping a filled slot empties it. Value: the kind
//   indexes in the slots. Right when they continue the repeating group exactly.
// Figures: relation-row (q.kinds + q.row, followed by ……) and relation-scale (q.scale = {left, right}, a level
//   balance with one expression on each pan).
(() => {
  'use strict';
  const { el, button } = PK;
  const SIGNS = ['＞', '＝', '＜'];
  const OPS = { '＋': (a, b) => a + b, '－': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => (b && a % b === 0 ? a / b : NaN) };
  const split = s => { const m = String(s).match(/^(\d+|□)([＋－×÷])(\d+|□)$/); return m ? [m[1], m[2], m[3]] : null; };
  const calc = (s, box) => {
    const p = split(s);
    if (!p) return NaN;
    const num = x => (x === '□' ? Number(box) : Number(x));
    return OPS[p[1]](num(p[0]), num(p[2]));
  };
  const OPNAME = { '＋': ['加数', '和'], '－': ['', '差'], '×': ['因数', '积'], '÷': ['', '商'] };

  // the hint for a wrong sign: what stays, what changes and what that does
  function compareHint(q) {
    const [a, op, b] = split(q.left), [c, , d] = split(q.right);
    const A = Number(a), B = Number(b), C = Number(c), D = Number(d);
    const big = (x, y) => (x > y ? '大' : '小');
    const res = OPNAME[op][1];
    switch (q.kind) {
      case 'add-same': return A === C
        ? `第一个加数都是 ${a}，第二个加数 ${b} 比 ${d} ${big(B, D)}，所以和也${big(B, D)}，填 ${q.sign}。`
        : `第二个加数都是 ${b}，第一个加数 ${a} 比 ${c} ${big(A, C)}，所以和也${big(A, C)}，填 ${q.sign}。`;
      case 'add-swap': return `两个加数还是 ${a} 和 ${b}，只是换了位置，和不变，填 ＝。`;
      case 'add-move': return `${a} 变成 ${c}，${C > A ? '多' : '少'}了 ${Math.abs(C - A)}；${b} 变成 ${d}，${D > B ? '多' : '少'}了 ${Math.abs(D - B)}。一个多几、另一个少几，和不变，填 ＝。`;
      case 'sub-minus': return `被减数都是 ${a}，减数 ${b} 比 ${d} ${big(B, D)}。减去的${B < D ? '少' : '多'}，剩下的就${B < D ? '多' : '少'}，填 ${q.sign}。`;
      case 'sub-minuend': return `减数都是 ${b}，被减数 ${a} 比 ${c} ${big(A, C)}，所以差也${big(A, C)}，填 ${q.sign}。`;
      case 'sub-both': return `被减数和减数都${C > A ? '多' : '少'}了 ${Math.abs(C - A)}，相差的还是一样多，差不变，填 ＝。`;
      case 'mul-same': return A === C
        ? `第一个因数都是 ${a}，另一个因数 ${b} 比 ${d} ${big(B, D)}，所以积也${big(B, D)}，填 ${q.sign}。`
        : `第二个因数都是 ${b}，另一个因数 ${a} 比 ${c} ${big(A, C)}，所以积也${big(A, C)}，填 ${q.sign}。`;
      case 'mul-move': return `${a} 变成 ${c}，${b} 变成 ${d}：一个因数乘几，另一个因数就除以几，积不变，填 ＝。`;
      case 'div-divisor': return `被除数都是 ${a}，除数 ${b} 比 ${d} ${big(B, D)}。平均分的份数越多，每份就越少，商${B < D ? '大' : '小'}，填 ${q.sign}。`;
      case 'div-dividend': return `除数都是 ${b}，被除数 ${a} 比 ${c} ${big(A, C)}，所以商也${big(A, C)}，填 ${q.sign}。`;
      default: return `比一比两个算式里哪个数变了，变大还是变小，${res}会怎样变。`;
    }
  }

  // ---- 城堡塔 ----
  function towers(q, sign, cls = '') {
    const row = el('div', 'relation-castle ' + cls);
    const tower = text => {
      const t = el('div', 'relation-tower');
      t.append(el('div', 'relation-battlement'), el('div', 'relation-tower-body', text));
      return t;
    };
    row.append(tower(q.left), el('span', 'relation-sign' + (sign ? ' set' : ''), sign || '○'), tower(q.right));
    return row;
  }

  PK.modes.relationcompare = {
    init: () => ({ sign: null, why: null }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-relation');
      wrap.append(el('p', 'prompt', q.prompt));
      let cls = '';
      if (ctx.result) cls = a.sign === q.sign ? 'right' : 'wrong';
      wrap.append(towers(q, a.sign, cls));
      const signs = el('div', 'relation-signs');
      for (const s of SIGNS) {
        let c = 'relation-signkey' + (a.sign === s ? ' selected' : '');
        if (ctx.result && s === q.sign) c += ' right';
        else if (ctx.result && a.sign === s) c += ' wrong';
        const b = button(s, () => ctx.change(st => { st.sign = s; }), c);
        b.disabled = ctx.locked;
        b.setAttribute('aria-label', { '＞': '大于', '＝': '等于', '＜': '小于' }[s]);
        signs.append(b);
      }
      wrap.append(signs);
      wrap.append(el('div', 'relation-why-title', '为什么？选出理由：'));
      const list = el('div', 'relation-reasons');
      q.reasons.forEach(r => {
        let c = 'relation-reason' + (a.why === r ? ' selected' : '');
        if (ctx.result && r === q.reason) c += ' right';
        else if (ctx.result && a.why === r) c += ' wrong';
        const b = button(r, () => ctx.change(st => { st.why = r; }), c);
        b.disabled = ctx.locked;
        list.append(b);
      });
      wrap.append(list);
      return wrap;
    },
    value(q, a) {
      if (!a.sign) return { incomplete: '不用计算，先选 ＞、＝ 还是 ＜。' };
      if (!a.why) return { incomplete: '再选一个理由，说说为什么。' };
      return { value: { sign: a.sign, why: a.why } };
    },
    check: (q, v) => !!v && v.sign === q.sign && v.why === q.reason,
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.left} ○ ${q.right}）`,
    diagnose(q, v) {
      if (!v) return '';
      if (v.sign !== q.sign) return compareHint(q);
      return `符号选对了！理由要说清楚怎样变：${q.reason}。`;
    },
  };

  // ---- 天平 ----
  // a balance: tilt -1 (left pan down), 0 level, 1 (right pan down); right holds the right side (with □ shown as box)
  function balance(left, rightNode, tilt, cls = '') {
    const box = el('div', 'relation-balance ' + cls);
    const beam = el('div', 'relation-beam' + (tilt < 0 ? ' left' : tilt > 0 ? ' right' : ''));
    const pan = (content, side) => {
      const p = el('div', 'relation-pan ' + side);
      p.append(el('div', 'relation-string'));
      const plate = el('div', 'relation-plate');
      plate.append(content);
      p.append(plate);
      return p;
    };
    beam.append(pan(el('span', 'relation-expr', left), 'l'), el('div', 'relation-bar'), pan(rightNode, 'r'));
    box.append(beam, el('div', 'relation-post'), el('div', 'relation-base'));
    return box;
  }
  function rightSide(expr, value, filled) {
    const span = el('span', 'relation-expr');
    for (const part of String(expr).split(/(□)/)) {
      if (part === '□') span.append(el('span', 'relation-slot' + (filled ? ' filled' : ''), filled ? String(value) : '□'));
      else if (part) span.append(document.createTextNode(part));
    }
    return span;
  }

  PK.modes.relationscale = {
    init: q => ({ n: q.start }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-relation');
      wrap.append(el('p', 'prompt', q.prompt));
      let tilt = 0, cls = '';
      if (ctx.result) {
        const l = calc(q.left), r = calc(q.right, a.n);
        tilt = r > l ? 1 : r < l || Number.isNaN(r) ? -1 : 0;
        cls = ctx.result.correct ? 'right' : 'wrong';
      }
      wrap.append(balance(q.left, rightSide(q.right, a.n, true), tilt, cls));
      if (!ctx.locked) {
        const keys = el('div', 'relation-steps');
        for (const d of [-10, -1, 1, 10]) {
          const b = button((d > 0 ? '＋' : '－') + Math.abs(d), () => ctx.change(s => { s.n = Math.max(0, Math.min(999, s.n + d)); }), 'relation-step');
          b.disabled = (d < 0 && a.n + d < 0) || (d > 0 && a.n + d > 999);
          keys.append(b);
        }
        wrap.append(keys);
        wrap.append(el('p', 'relation-tip', '不用算出两边，想一想：左边的数到右边变了多少？□ 里的数要怎样变？'));
      }
      return wrap;
    },
    value: (q, a) => ({ value: a.n }),
    check: (q, v) => Number(v) === q.answer,
    solution: q => q.answerText,
    describe: q => `${q.prompt}（${q.left}＝${q.right}）`,
    diagnose(q, v) {
      const n = Number(v);
      const [a, op, b] = split(q.left), [c, , d] = split(q.right);
      const A = Number(a), B = Number(b);
      if (n === q.start) return q.kind === 'minuend'
        ? `□ 里还是 ${q.start}，可是减数 ${b} 已经变成了 ${d}，两边不相等。`
        : `□ 里还是 ${q.start}，可是 ${a} 已经变成了 ${c}，两边不相等。`;
      if (q.kind === 'add' || q.kind === 'sub') {
        // the right side changed its first number from a to c
        const C = Number(c), k = Math.abs(C - A), more = C > A;
        if (q.kind === 'add') {
          if (n === B + (C - A)) return `${a} 变成 ${c}，${more ? '多' : '少'}了 ${k}；另一个加数要${more ? '少' : '多'} ${k}，和才不变，□ 里是 ${q.answer}。`;
          return `一个加数${more ? '多' : '少'}了 ${k}，另一个加数就要${more ? '少' : '多'} ${k}：${B}${more ? '－' : '＋'}${k}＝${q.answer}。`;
        }
        if (n === B - (C - A)) return `被减数${more ? '多' : '少'}了 ${k}，减数也要${more ? '多' : '少'} ${k}，差才不变，□ 里是 ${q.answer}。`;
        return `被减数${more ? '多' : '少'}了 ${k}，减数也${more ? '多' : '少'} ${k}：${B}${more ? '＋' : '－'}${k}＝${q.answer}。`;
      }
      if (q.kind === 'minuend') {
        const D = Number(d), k = Math.abs(D - B), more = D > B;
        if (n === A - (D - B)) return `减数${more ? '多' : '少'}了 ${k}，被减数也要${more ? '多' : '少'} ${k}，差才不变，□ 里是 ${q.answer}。`;
        return `减数${more ? '多' : '少'}了 ${k}，被减数也${more ? '多' : '少'} ${k}：${A}${more ? '＋' : '－'}${k}＝${q.answer}。`;
      }
      if (q.kind === 'mul') {
        const C = Number(c), up = C > A, k = up ? C / A : A / C;
        if (n === (up ? B * k : B / k)) return `${a} 变成 ${c} 是${up ? '乘' : '除以'} ${k}；积不变，另一个因数要${up ? '除以' : '乘'} ${k}，□ 里是 ${q.answer}。`;
        return `一个因数${up ? '乘' : '除以'} ${k}，另一个因数就${up ? '除以' : '乘'} ${k}：${B}${up ? '÷' : '×'}${k}＝${q.answer}。`;
      }
      if (q.kind === 'div') {
        const C = Number(c), up = C > A, k = up ? C / A : A / C;
        if (n === (up ? B / k : B * k)) return `被除数${up ? '乘' : '除以'} ${k}，除数也要${up ? '乘' : '除以'} ${k}，商才不变，□ 里是 ${q.answer}。`;
        return `被除数${up ? '乘' : '除以'} ${k}，除数也${up ? '乘' : '除以'} ${k}：${B}${up ? '×' : '÷'}${k}＝${q.answer}。`;
      }
      return `两边还不相等，□ 里应是 ${q.answer}。`;
    },
  };

  // ---- 接着排 ----
  const item = (q, i, cls = '') => {
    const k = q.kinds[i];
    const s = el('span', 'relation-item ' + cls, k.e);
    s.setAttribute('aria-label', k.name);
    return s;
  };
  const groupText = q => q.unit.map(i => q.kinds[i].e).join('');

  PK.modes.relationpattern = {
    init: q => ({ slots: q.answer.map(() => null) }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-relation');
      wrap.append(el('p', 'prompt', q.prompt));
      const row = el('div', 'relation-row');
      q.row.forEach(i => row.append(item(q, i)));
      a.slots.forEach((v, j) => {
        let cls = 'relation-slotkey' + (v === null ? ' empty' : '');
        if (!ctx.locked && v === null && a.slots.indexOf(null) === j) cls += ' next';
        if (ctx.result) cls += v === q.answer[j] ? ' right' : ' wrong';
        const b = button(v === null ? '?' : q.kinds[v].e, () => ctx.change(s => { s.slots[j] = null; }), cls);
        b.disabled = ctx.locked || v === null;
        b.setAttribute('aria-label', v === null ? `第 ${q.row.length + j + 1} 个，空` : `第 ${q.row.length + j + 1} 个：${q.kinds[v].name}，点一下拿走`);
        row.append(b);
      });
      wrap.append(row);
      if (!ctx.locked) {
        const pal = el('div', 'relation-palette');
        q.kinds.forEach((k, i) => {
          const b = button('', () => ctx.change(s => { const j = s.slots.indexOf(null); if (j >= 0) s.slots[j] = i; }), 'relation-pick');
          b.append(el('span', 'relation-pick-e', k.e), el('span', 'relation-pick-name', k.name));
          b.disabled = !a.slots.includes(null);
          pal.append(b);
        });
        wrap.append(pal);
        wrap.append(el('p', 'relation-tip', '点下面的东西，放进问号里；放错了，点问号里的拿走。'));
      }
      return wrap;
    },
    value(q, a) {
      if (a.slots.includes(null)) return { incomplete: '把每个问号都放上东西，再提交。' };
      return { value: [...a.slots] };
    },
    check: (q, v) => Array.isArray(v) && v.length === q.answer.length && v.every((x, j) => x === q.answer[j]),
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const L = q.unit.length, start = q.row.length % L;
      const restart = q.answer.map((_, j) => q.unit[j % L]);
      if (start && v.every((x, j) => x === restart[j]))
        return `前面最后一组还没排完：一组是 ${groupText(q)}，${L} 个一组，要接着那一组往下排。`;
      const j = v.findIndex((x, k) => x !== q.answer[k]);
      return `一组是 ${groupText(q)}，${L} 个一组。第 ${q.row.length + j + 1} 个应该是${q.kinds[q.answer[j]].name}，一组一组地往下排。`;
    },
  };

  // ---- figures ----
  PK.figures['relation-row'] = q => {
    const box = el('div', 'relation-row fig');
    q.row.forEach(i => box.append(item(q, i)));
    box.append(el('span', 'relation-more', '……'));
    return box;
  };
  PK.figures['relation-scale'] = q => balance(q.scale.left, rightSide(q.scale.right, '', false), 0, 'fig');
})();
