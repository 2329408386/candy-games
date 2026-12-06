// 运算顺序闯关 (四年级下册·四则运算). Load after modes.js.
// Mode "calcorder" (一步一步算): q = {expr: "120－36÷4×3", answer, answerText}. The expression is worked like a
//   脱式计算: the child taps the operator to do now, types that step's result on the keypad and taps 确定; the step
//   collapses into the typed number and a new line "＝…" appears, until one number is left. 撤销 takes back the last
//   step. Value [{i, t}]: i = index of the operator among the operators of the line it was picked in, t = typed result.
//   Right only when every step is an allowed next step — inside the innermost brackets first; in a run without
//   brackets 先乘除后加减 and 同级从左往右 (each ×÷ run may be started at its first operation, so 12×3＋48÷6 may begin
//   with either product) — AND every typed result is exact.
(() => {
  'use strict';
  const { el, button } = PK;
  const SHOW = { '+': '＋', '-': '－', '*': '×', '/': '÷' };
  const READ = { '＋': '+', '－': '-', '×': '*', '÷': '/', '+': '+', '-': '-', '*': '*', '/': '/' };
  const isOp = t => t === '+' || t === '-' || t === '*' || t === '/';
  const isNum = t => typeof t === 'number';

  function tokens(s) {
    const out = [];
    let num = '';
    for (const ch of String(s)) {
      if (/\d/.test(ch)) { num += ch; continue; }
      if (num) { out.push(Number(num)); num = ''; }
      if ('(（'.includes(ch)) out.push('(');
      else if (')）'.includes(ch)) out.push(')');
      else if (READ[ch]) out.push(READ[ch]);
    }
    if (num) out.push(Number(num));
    return out;
  }
  const text = t => t.map(x => (isNum(x) ? String(x) : SHOW[x] || x)).join('');

  // token runs where the next step may be: the innermost bracket groups, or the whole line
  function segments(t) {
    const groups = [], stack = [];
    t.forEach((x, k) => {
      if (x === '(') stack.push(k);
      else if (x === ')') {
        const start = stack.pop(), inner = [];
        for (let j = start + 1; j < k; j++) inner.push(j);
        if (!inner.some(j => t[j] === '(' || t[j] === ')')) groups.push(inner);
      }
    });
    return groups.length ? groups : [t.map((_, k) => k)];
  }
  function valid(t) {
    const ok = [];
    for (const seg of segments(t)) {
      const ops = seg.filter(k => isOp(t[k]));
      if (ops.some(k => t[k] === '*' || t[k] === '/')) {
        let prev = null;
        for (const k of ops) {
          if ((t[k] === '*' || t[k] === '/') && (prev === null || t[prev] === '+' || t[prev] === '-')) ok.push(k);
          prev = k;
        }
      } else if (ops.length) ok.push(ops[0]);
    }
    return ok;
  }
  const opPositions = t => t.map((x, k) => (isOp(x) ? k : -1)).filter(k => k >= 0);
  const computable = (t, k) => isNum(t[k - 1]) && isNum(t[k + 1]);
  function exact(a, op, b) {
    if (op === '+') return a + b;
    if (op === '-') return a - b;
    if (op === '*') return a * b;
    return b ? a / b : NaN;
  }
  function apply(t, k, v) {
    let out = [...t.slice(0, k - 1), v, ...t.slice(k + 2)];
    const j = k - 1;
    if (j > 0 && j < out.length - 1 && out[j - 1] === '(' && out[j + 1] === ')') out = [...out.slice(0, j - 1), v, ...out.slice(j + 2)];
    return out;
  }
  // replay the child's steps: lines (token arrays), and for each step whether it was allowed / exact
  function replay(q, steps) {
    let t = tokens(q.expr);
    const lines = [t], marks = [];
    for (const s of steps) {
      const k = opPositions(t)[s.i];
      if (k === undefined || !computable(t, k)) { marks.push({ bad: true }); break; }
      const want = exact(t[k - 1], t[k], t[k + 1]);
      const typed = Number(s.t);
      marks.push({ allowed: valid(t).includes(k), exact: /^\d+$/.test(String(s.t)) && typed === want, k, line: t, want });
      t = apply(t, k, typed);
      lines.push(t);
    }
    return { lines, marks, end: t };
  }
  const opCount = q => opPositions(tokens(q.expr)).length;

  function lineNode(t, cls, extra) {
    const row = el('div', 'order4-line' + (cls ? ' ' + cls : ''));
    if (extra) row.append(el('span', 'order4-eq', '＝'));
    t.forEach(x => row.append(el('span', isNum(x) ? 'order4-num' : 'order4-sym', isNum(x) ? String(x) : SHOW[x] || x)));
    return row;
  }

  PK.modes.calcorder = {
    init: () => ({ steps: [], pick: null, typed: '', msg: '' }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-order4');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'order4-sheet');
      const { lines, marks, end } = replay(q, a.steps);
      const done = end.length === 1;
      lines.forEach((t, n) => {
        const last = n === lines.length - 1;
        let cls = '';
        if (ctx.result && n > 0) cls = marks[n - 1].allowed && marks[n - 1].exact ? 'right' : 'wrong';
        if (!last || ctx.locked || done) { sheet.append(lineNode(t, cls, n > 0)); return; }
        // the line to work on: operators are buttons
        const row = el('div', 'order4-line now');
        if (n > 0) row.append(el('span', 'order4-eq', '＝'));
        const ops = opPositions(t);
        const pk = a.pick === null ? -1 : ops[a.pick];
        t.forEach((x, k) => {
          if (isOp(x)) {
            const i = ops.indexOf(k);
            const b = button(SHOW[x], () => ctx.change(s => {
              if (!computable(t, k)) { s.msg = '括号里的还没算完，这一步现在还不能算。'; s.pick = null; return; }
              s.pick = s.pick === i ? null : i; s.typed = ''; s.msg = '';
            }), 'order4-op' + (k === pk ? ' picked' : ''));
            b.setAttribute('aria-label', `运算符号 ${SHOW[x]}`);
            row.append(b);
          } else {
            const near = pk >= 0 && (k === pk - 1 || k === pk + 1);
            row.append(el('span', (isNum(x) ? 'order4-num' : 'order4-sym') + (near ? ' hl' : ''), isNum(x) ? String(x) : x));
          }
        });
        sheet.append(row);
      });
      wrap.append(sheet);
      if (ctx.locked) return wrap;

      if (done) {
        wrap.append(el('p', 'order4-tip ok', '算完了，只剩一个数。检查一下，就可以提交。'));
      } else if (a.pick === null) {
        wrap.append(el('p', 'order4-tip', a.msg || '先点这一步要算的运算符号。'));
      } else {
        const t = lines[lines.length - 1], k = opPositions(t)[a.pick];
        const entry = el('div', 'order4-entry');
        entry.append(el('span', 'order4-step', `${t[k - 1]}${SHOW[t[k]]}${t[k + 1]}＝`));
        entry.append(el('span', 'order4-box' + (a.typed ? '' : ' empty'), a.typed || '　'));
        wrap.append(entry);
        const pad = el('div', 'keypad order4-pad');
        for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '确定']) {
          pad.append(button(key, () => ctx.change(s => {
            if (key === '⌫') s.typed = s.typed.slice(0, -1);
            else if (key === '确定') {
              if (!s.typed) return;
              s.steps = [...s.steps, { i: s.pick, t: s.typed }];
              s.pick = null; s.typed = ''; s.msg = '';
            } else if (s.typed.length < 5) s.typed = s.typed === '0' ? key : s.typed + key;
          }), 'key' + (key === '确定' ? ' order4-ok' : '')));
        }
        wrap.append(pad);
      }
      if (a.steps.length) {
        const tools = el('div', 'order4-tools');
        tools.append(button('↶ 撤销一步', () => ctx.change(s => { s.steps = s.steps.slice(0, -1); s.pick = null; s.typed = ''; s.msg = ''; }), 'order4-tool'));
        tools.append(button('重新算', () => ctx.change(s => { s.steps = []; s.pick = null; s.typed = ''; s.msg = ''; }), 'order4-tool'));
        wrap.append(tools);
      }
      return wrap;
    },
    value(q, a) {
      if (a.steps.length < opCount(q)) return { incomplete: '还没算完：一步一步算到只剩一个数，再提交。' };
      return { value: a.steps.map(s => ({ i: s.i, t: s.t })) };
    },
    check(q, v) {
      if (!Array.isArray(v) || v.length !== opCount(q)) return false;
      const { marks, end } = replay(q, v);
      return end.length === 1 && marks.length === v.length && marks.every(m => m.allowed && m.exact);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!Array.isArray(v)) return '';
      const { marks } = replay(q, v);
      for (const m of marks) {
        if (m.bad) return '括号里的还没算完，不能先算括号外面的。';
        if (!m.allowed) {
          const t = m.line, k = m.k;
          if (t.includes('(') && !segments(t).some(seg => seg.includes(k))) return '有括号的，要先算括号里面的。';
          const seg = segments(t).find(s => s.includes(k));
          const hasMulDiv = seg.some(j => t[j] === '*' || t[j] === '/');
          if ((t[k] === '+' || t[k] === '-') && hasMulDiv) return '既有乘除又有加减，要先算乘除，后算加减。';
          return '同一级运算，要从左往右依次计算。';
        }
        if (!m.exact) return `顺序对了，但 ${m.line[m.k - 1]}${SHOW[m.line[m.k]]}${m.line[m.k + 1]} 应得 ${m.want}，这一步算错了。`;
      }
      return '';
    },
  };
  PK.order4 = { tokens, text, valid, apply, replay };
})();
