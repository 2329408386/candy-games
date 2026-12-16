// 混合运算小达人 (三年级上册·混合运算). Load after modes.js.
// Mode "mixedsteps" (脱式小台阶): q = {expr: "56－8×4", answer, answerText}. A two-step (a few three-step) expression with
//   at most one pair of small brackets. The child taps the operator of the part to work out first: a wrong first
//   choice is not taken, a kind hint says why instead (有小括号先算括号里面的 / 先乘除后加减 / 同级从左往右) — the
//   3rd-grade version of 运算顺序闯关, where order mistakes only show after submitting. The chosen part is underlined,
//   its result goes in on the keypad, then the next line 「＝…」 appears with the result in place and the rest copied
//   down, until one number is left. Value [{i, t}]: i = index of the operator among the operators of its line,
//   t = the typed result. Right only when every step is an allowed next step and every result is exact.
// Mode "mixedbuild" (列综合算式): q = {prompt (a two-step story), nums: [numbers in the story], answer, unit, plan}.
//   Tiles: each number of the story (each used once), ＋ － × ÷ and the small brackets. The child taps tiles to write
//   one 综合算式, then types its result. Value {expr: "50－3×8", typed: "26"}. Right when the expression uses every
//   story number exactly once, is well formed, its value (by the order of operations, exact division) is q.answer,
//   and the typed result is q.answer. (The bank only has stories where every expression of these numbers that comes
//   to the answer is the same reasoning — check_mixed enumerates them.)
// Figure "mixed-tree": q.tree is an expression drawn as a 运算树 — the numbers on top, each operation a circle that
//   joins its two parts, the last operation at the bottom. q.treeValues true writes each step's result under its
//   circle (分步算式), otherwise the circles show only the operation sign.
(() => {
  'use strict';
  const { el, button } = PK;
  const SHOW = { '+': '＋', '-': '－', '*': '×', '/': '÷' };
  const READ = { '＋': '+', '－': '-', '×': '*', '÷': '/', '+': '+', '-': '-', '*': '*', '/': '/' };
  const isOp = t => t === '+' || t === '-' || t === '*' || t === '/';
  const isNum = t => typeof t === 'number';
  const SVG = 'http://www.w3.org/2000/svg';

  function tokens(s) {
    const out = [];
    let num = '';
    for (const ch of String(s)) {
      if (/\d/.test(ch)) { num += ch; continue; }
      if (num) { out.push(Number(num)); num = ''; }
      if ('(（'.includes(ch)) out.push('(');
      else if (')）'.includes(ch)) out.push(')');
      else if (READ[ch]) out.push(READ[ch]);
      else if (ch.trim()) out.push('?');
    }
    if (num) out.push(Number(num));
    return out;
  }
  const show = t => t.map(x => (isNum(x) ? String(x) : SHOW[x] || x)).join('');
  function exact(a, op, b) {
    if (op === '+') return a + b;
    if (op === '-') return a - b;
    if (op === '*') return a * b;
    return b && a % b === 0 ? a / b : NaN;
  }

  // parse into a tree {v} | {op, l, r}; null when the tokens are not one well-formed expression
  function parse(t) {
    let k = 0;
    const atom = () => {
      if (isNum(t[k])) return { v: t[k++] };
      if (t[k] === '(') {
        k++;
        const e = sum();
        if (!e || t[k] !== ')') return null;
        k++;
        return { ...e, paren: true };
      }
      return null;
    };
    const level = (next, ops) => () => {
      let left = next();
      while (left && ops.includes(t[k])) {
        const op = t[k++];
        const right = next();
        if (!right) return null;
        left = { op, l: left, r: right };
      }
      return left;
    };
    const product = level(atom, ['*', '/']);
    const sum = level(product, ['+', '-']);
    const e = sum();
    return e && k === t.length ? e : null;
  }
  const value = n => (n.op ? exact(value(n.l), n.op, value(n.r)) : n.v);
  const leaves = n => (n.op ? [...leaves(n.l), ...leaves(n.r)] : [n.v]);

  // which operators may be worked out now: inside the innermost brackets first; in a run without brackets ×÷ before
  // ＋－, and the same level from left to right (each ×÷ run may be started at its first operation)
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
  function apply(t, k, v) {
    let out = [...t.slice(0, k - 1), v, ...t.slice(k + 2)];
    const j = k - 1;
    if (j > 0 && j < out.length - 1 && out[j - 1] === '(' && out[j + 1] === ')') out = [...out.slice(0, j - 1), v, ...out.slice(j + 2)];
    return out;
  }
  // why operator k of line t may not be worked out now (child-level), '' when it may
  function orderHint(t, k) {
    if (!computable(t, k)) return '括号里面还没算完，这一步现在还不能算。';
    if (valid(t).includes(k)) return '';
    const segs = segments(t);
    if (t.includes('(') && !segs.some(seg => seg.includes(k))) return '有小括号，要先算小括号里面的。';
    const seg = segs.find(s => s.includes(k));
    if ((t[k] === '+' || t[k] === '-') && seg.some(j => t[j] === '*' || t[j] === '/'))
      return '没有括号时，要先算乘除，后算加减。找一找 × 或 ÷ 在哪里。';
    return '同一级运算，要从左往右依次计算，先算前面的。';
  }
  function replay(q, steps) {
    let t = tokens(q.expr);
    const lines = [t], marks = [];
    for (const s of steps) {
      const k = opPositions(t)[s.i];
      if (k === undefined || !computable(t, k)) { marks.push({ bad: true }); break; }
      const want = exact(t[k - 1], t[k], t[k + 1]);
      marks.push({ allowed: valid(t).includes(k), exact: /^\d+$/.test(String(s.t)) && Number(s.t) === want, k, line: t, want });
      t = apply(t, k, Number(s.t));
      lines.push(t);
    }
    return { lines, marks, end: t };
  }
  const opCount = q => opPositions(tokens(q.expr)).length;

  // one line of the 脱式; under: [from, to] token range underlined (the part being worked out); fresh: token index of
  // the number just worked out
  function lineNode(t, { cls = '', eq = false, under = null, fresh = -1, onOp = null, picked = -1 } = {}) {
    const row = el('div', 'mixed-line' + (cls ? ' ' + cls : ''));
    row.append(el('span', 'mixed-eq', eq ? '＝' : ''));
    const ops = opPositions(t);
    t.forEach((x, k) => {
      const inPart = under && k >= under[0] && k <= under[1];
      if (isOp(x) && onOp) {
        const b = button(SHOW[x], () => onOp(ops.indexOf(k), k), 'mixed-op' + (k === picked ? ' picked' : '') + (inPart ? ' under' : ''));
        b.setAttribute('aria-label', `先算这个 ${SHOW[x]}`);
        row.append(b);
        return;
      }
      let c = isNum(x) ? 'mixed-num' : 'mixed-sym';
      if (inPart) c += ' under';
      if (k === fresh) c += ' fresh';
      row.append(el('span', c, isNum(x) ? String(x) : SHOW[x] || x));
    });
    return row;
  }

  PK.modes.mixedsteps = {
    init: () => ({ steps: [], pick: null, typed: '', msg: '' }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-mixed');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'mixed-sheet');
      const { lines, marks, end } = replay(q, a.steps);
      const done = end.length === 1;
      lines.forEach((t, n) => {
        const last = n === lines.length - 1;
        // where the number worked out in the previous step now stands
        let fresh = -1;
        if (n > 0 && !marks[n - 1].bad) {
          const prev = lines[n - 1], k = marks[n - 1].k;
          fresh = k - 1 - (prev[k - 2] === '(' && prev[k + 2] === ')' ? 1 : 0);
        }
        let cls = '';
        if (ctx.result && n > 0) cls = marks[n - 1].allowed && marks[n - 1].exact ? 'right' : 'wrong';
        // the part worked out from this line: underlined (like 画线 in the exercise book)
        const step = !last ? marks[n] : null;
        const under = step && !step.bad ? [step.k - 1, step.k + 1] : null;
        if (!last || ctx.locked || done) { sheet.append(lineNode(t, { cls, eq: n > 0, under, fresh })); return; }
        const ops = opPositions(t);
        const pk = a.pick === null ? -1 : ops[a.pick];
        sheet.append(lineNode(t, {
          cls: 'now', eq: n > 0, fresh, picked: pk, under: pk >= 0 ? [pk - 1, pk + 1] : null,
          onOp: (i, k) => ctx.change(s => {
            const why = orderHint(t, k);
            if (why) { s.msg = why; s.pick = null; return; }
            s.pick = s.pick === i ? null : i; s.typed = ''; s.msg = '';
          }),
        }));
      });
      wrap.append(sheet);
      if (ctx.locked) return wrap;

      if (done) {
        wrap.append(el('p', 'mixed-tip ok', '算完了，只剩一个数。检查一下，就可以提交。'));
      } else if (a.pick === null) {
        wrap.append(el('p', 'mixed-tip' + (a.msg ? ' warn' : ''), a.msg || (a.steps.length
          ? '没算的部分已经照抄下来了。再点下一步要算的符号。' : '想一想先算哪一步，点那个运算符号。')));
      } else {
        const t = lines[lines.length - 1], k = opPositions(t)[a.pick];
        const entry = el('div', 'mixed-entry');
        entry.append(el('span', 'mixed-step', `${t[k - 1]}${SHOW[t[k]]}${t[k + 1]}＝`));
        entry.append(el('span', 'mixed-box' + (a.typed ? '' : ' empty'), a.typed || '　'));
        wrap.append(entry);
        const pad = el('div', 'keypad mixed-pad');
        for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '确定']) {
          pad.append(button(key, () => ctx.change(s => {
            if (key === '⌫') s.typed = s.typed.slice(0, -1);
            else if (key === '确定') {
              if (!s.typed) return;
              s.steps = [...s.steps, { i: s.pick, t: s.typed }];
              s.pick = null; s.typed = ''; s.msg = '';
            } else if (s.typed.length < 4) s.typed = s.typed === '0' ? key : s.typed + key;
          }), 'key' + (key === '确定' ? ' mixed-ok' : '')));
        }
        wrap.append(pad);
      }
      if (a.steps.length) {
        const tools = el('div', 'mixed-tools');
        tools.append(button('↶ 撤销一步', () => ctx.change(s => { s.steps = s.steps.slice(0, -1); s.pick = null; s.typed = ''; s.msg = ''; }), 'mixed-tool'));
        tools.append(button('重新算', () => ctx.change(s => { s.steps = []; s.pick = null; s.typed = ''; s.msg = ''; }), 'mixed-tool'));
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
        if (m.bad) return '括号里面还没算完，不能先算括号外面的。';
        if (!m.allowed) return orderHint(m.line, m.k);
        if (!m.exact) {
          const a = m.line[m.k - 1], op = SHOW[m.line[m.k]], b = m.line[m.k + 1];
          return `顺序是对的，可是 ${a}${op}${b} 应得 ${m.want}，这一步算错了。${op === '×' || op === '÷' ? '想一想乘法口诀。' : '记得进位、退位。'}`;
        }
      }
      return '';
    },
  };

  // ---- 列综合算式 ----
  const SYMS = ['＋', '－', '×', '÷', '(', ')'];
  function built(q, expr) {
    const t = tokens(expr);
    const tree = parse(t);
    const used = t.filter(isNum);
    const want = [...q.nums].sort((x, y) => x - y).join(), have = [...used].sort((x, y) => x - y).join();
    return { t, tree, used, allUsed: want === have, val: tree ? value(tree) : NaN };
  }
  // the child's flat expression with one pair of brackets added somewhere that makes it come to the answer
  function bracketFix(q, t) {
    if (t.includes('(')) return '';
    const nums = t.map((x, k) => (isNum(x) ? k : -1)).filter(k => k >= 0);
    for (const i of nums) for (const j of nums) {
      if (j <= i) continue;
      const u = [...t.slice(0, i), '(', ...t.slice(i, j + 1), ')', ...t.slice(j + 1)];
      const tree = parse(u);
      if (tree && value(tree) === q.answer && !(i === nums[0] && j === nums[nums.length - 1])) return show(u);
    }
    return '';
  }

  PK.modes.mixedbuild = {
    init: () => ({ expr: [], typed: '', stage: 'build' }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-mixed');
      wrap.append(el('p', 'prompt', q.prompt));
      const line = el('div', 'mixed-build' + (ctx.result ? (ctx.result.correct ? ' right' : ' wrong') : ''));
      line.append(el('span', 'mixed-build-label', '综合算式'));
      const shown = el('span', 'mixed-build-expr' + (a.expr.length ? '' : ' empty'), a.expr.length ? a.expr.join('') : '点下面的卡片列式');
      line.append(shown);
      wrap.append(line);
      if (!ctx.locked) {
        const usedCount = {};
        a.expr.forEach(x => { if (/^\d+$/.test(x)) usedCount[x] = (usedCount[x] || 0) + 1; });
        const numRow = el('div', 'mixed-tiles');
        const seen = {};
        q.nums.forEach(n => {
          const key = String(n);
          seen[key] = (seen[key] || 0) + 1;
          const b = button(key, () => ctx.change(s => { s.expr = [...s.expr, key]; }), 'mixed-tile num');
          b.disabled = (usedCount[key] || 0) >= seen[key];
          numRow.append(b);
        });
        wrap.append(numRow);
        const opRow = el('div', 'mixed-tiles');
        SYMS.forEach(sym => opRow.append(button(sym, () => ctx.change(s => { s.expr = [...s.expr, sym]; }), 'mixed-tile sym')));
        const back = button('⌫', () => ctx.change(s => { s.expr = s.expr.slice(0, -1); }), 'mixed-tile tool');
        back.setAttribute('aria-label', '删掉最后一张');
        back.disabled = !a.expr.length;
        opRow.append(back);
        wrap.append(opRow);
      }
      wrap.append(PK.numberFields([{ before: '得数', answer: String(q.answer), unit: q.unit }], { parts: [a.typed], active: 0 }, {
        ...ctx,
        change: fn => ctx.change(s => {
          const tmp = { parts: [s.typed], active: 0 };
          fn(tmp);
          s.typed = tmp.parts[0];
        }),
      }));
      return wrap;
    },
    value(q, a) {
      if (!a.expr.length) return { incomplete: '先点卡片，列出综合算式。' };
      const b = built(q, a.expr.join(''));
      if (!b.tree) return { incomplete: '这个算式还没写完整（看看符号和括号），改一改再提交。' };
      if (!a.typed) return { incomplete: '算式列好了，再算出得数，填在下面。' };
      return { value: { expr: a.expr.join(''), typed: a.typed } };
    },
    check(q, v) {
      if (!v || typeof v.expr !== 'string') return false;
      const b = built(q, v.expr);
      return !!b.tree && b.allUsed && b.val === q.answer && PK.sameNumber(v.typed, q.answer);
    },
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, v) {
      if (!v || typeof v.expr !== 'string') return '';
      const b = built(q, v.expr);
      if (!b.tree) return '这个算式写得不完整，符号和括号要配好。';
      if (!b.allUsed) return `题里的 ${q.nums.join('、')} 都要用上，每个数用一次。${q.plan}`;
      if (b.val !== q.answer) {
        const fix = bracketFix(q, b.t);
        if (fix) return `没有括号就要先算乘除。你想先算的那一步要加上小括号：${fix}。`;
        return `想一想：${q.plan}`;
      }
      return `算式列对了，可是得数不对：${v.expr} 应得 ${q.answer}。一步一步再算一遍。`;
    },
  };

  // ---- figure: 运算树 ----
  PK.figures['mixed-tree'] = q => {
    const tree = parse(tokens(q.tree));
    const box = el('div', 'mixed-tree');
    if (!tree) return box;
    // layout: leaves left to right on top; an operation node sits under the middle of its two parts, one row lower
    // than the deeper of them
    const L = leaves(tree).length;
    const W = 80 * L, nodes = [], edges = [];
    let leaf = 0;
    const place = n => {
      if (!n.op) { n.x = 40 + 80 * leaf++; n.depth = 0; }
      else {
        place(n.l); place(n.r);
        n.x = (n.l.x + n.r.x) / 2; n.depth = Math.max(n.l.depth, n.r.depth) + 1;
        edges.push([n, n.l], [n, n.r]);
      }
      nodes.push(n);
    };
    place(tree);
    const rowH = 66, y = n => 24 + n.depth * rowH;
    const H = y(tree) + 26;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W + 40} ${H}`);
    svg.style.width = `${(W + 40) / 16}rem`;
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '运算树：' + show(tokens(q.tree)));
    const add = (tag, attrs, text) => {
      const node = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      if (text !== undefined) node.textContent = text;
      svg.append(node);
      return node;
    };
    for (const [p, c] of edges) add('line', { x1: c.x, y1: y(c) + (c.op ? 16 : 14), x2: p.x, y2: y(p) - 16, class: 'mixed-tree-edge' });
    for (const n of nodes) {
      if (!n.op) {
        add('rect', { x: n.x - 30, y: y(n) - 16, width: 60, height: 32, rx: 8, class: 'mixed-tree-leaf' });
        add('text', { x: n.x, y: y(n) + 7, 'text-anchor': 'middle', class: 'mixed-tree-num' }, String(n.v));
      } else {
        add('circle', { cx: n.x, cy: y(n), r: 16, class: 'mixed-tree-op' });
        add('text', { x: n.x, y: y(n) + 7, 'text-anchor': 'middle', class: 'mixed-tree-sign' }, SHOW[n.op]);
        if (q.treeValues) {
          const last = n === tree;
          add('text', { x: n.x + 22, y: y(n) + 7, 'text-anchor': 'start', class: 'mixed-tree-val' + (last ? ' last' : '') },
            last && q.treeHide ? '?' : String(value(n)));
        }
      }
    }
    box.append(svg);
    return box;
  };
  PK.mixed = { tokens, parse, value, valid, apply, replay };
})();
