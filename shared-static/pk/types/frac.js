// Fractions for the 六年级 games. Load after modes.js.
// 1. Text: inside the game card every "a/b" (also "-a/b" and mixed "2又1/3") in a text node is drawn as a stacked
//    fraction, so banks write fractions as plain text ("3/8 × 4 ＝？") and the mistake book and docs still read well.
//    Elements with class "nofrac" (and inputs, keypads) are left alone. PK.fracText(text) builds the same markup.
// 2. Mode "fracfill": like "fill", but a field may be {frac: true, answer: "3/8"} (or "2又1/3", or a whole number
//    shown as a fraction box when q.fracOnly) — a numerator box over a denominator box (mixed answers add a whole
//    box). Right only when the value matches AND it is in lowest terms; an equal but unreduced fraction says
//    "还要约分". Plain fields ({answer}) behave like fill. a.parts holds one string per box, a.active the box index.
(() => {
  'use strict';
  const { el, button } = PK;
  const FRAC = /(\d+又)?(\d+)\/(\d+)/g;

  function fracNode(whole, num, den) {
    const span = el('span', 'frac-wrap');
    if (whole) span.append(el('span', 'frac-whole', whole));
    const f = el('span', 'frac');
    f.append(el('span', 'frac-num', num), el('span', 'frac-den', den));
    f.setAttribute('aria-label', `${whole ? whole + '又' : ''}${den}分之${num}`);
    span.append(f);
    return span;
  }

  // A line may break next to any inline fraction box, which strands "(" or "○ 4/5" on a line of their own; so each run
  // of fractions, digits, brackets and operators that holds a fraction is kept on one line (class frac-run). "＝" and
  // words still allow breaks, so a long equation can wrap at the equals sign.
  const MATH = /[0-9.×÷+\-−○()（）\s]/;
  PK.fracText = text => {
    text = String(text);
    const pieces = [];  // {math: bool, text} | {frac: node}
    const push = t => { for (const ch of t) {
      const m = MATH.test(ch), last = pieces[pieces.length - 1];
      if (last && !last.frac && last.math === m) last.text += ch; else pieces.push({ math: m, text: ch });
    } };
    let last = 0;
    FRAC.lastIndex = 0;
    text.replace(FRAC, (m, whole, num, den, at) => {
      push(text.slice(last, at));
      pieces.push({ frac: fracNode(whole ? whole.slice(0, -1) : '', num, den) });
      last = at + m.length;
      return m;
    });
    push(text.slice(last));
    const out = document.createDocumentFragment();
    let run = [];
    const flush = () => {
      if (!run.some(p => p.frac)) run.forEach(p => out.append(p.frac || p.text));
      else {
        const first = run[0], end = run[run.length - 1];
        const lead = first.frac ? '' : first.text.match(/^\s*/)[0], tail = end.frac ? '' : end.text.match(/\s*$/)[0];
        if (lead) out.append(lead);
        const span = el('span', 'frac-run');
        run.forEach((p, i) => {
          if (p.frac) return span.append(p.frac);
          let t = p.text;
          if (i === 0) t = t.slice(lead.length);
          if (i === run.length - 1) t = t.slice(0, t.length - tail.length);
          if (t) span.append(t);
        });
        out.append(span);
        if (tail) out.append(tail);
      }
      run = [];
    };
    for (const p of pieces) {
      if (p.frac || p.math) run.push(p);
      else { flush(); out.append(p.text); }
    }
    flush();
    return out;
  };

  const SKIP = 'input, textarea, .nofrac, .keypad, .frac, .frac-run, script, style';
  function convert(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (FRAC.lastIndex = 0, FRAC.test(n.nodeValue) && !n.parentElement.closest(SKIP)
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    const hits = [];
    while (walker.nextNode()) hits.push(walker.currentNode);
    hits.forEach(n => { FRAC.lastIndex = 0; n.replaceWith(PK.fracText(n.nodeValue)); });
  }
  const watch = () => {
    const root = document.body;
    convert(root);
    new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => {
      if (n.nodeType === 1) convert(n);
      else if (n.nodeType === 3 && n.parentElement) convert(n.parentElement);
    }))).observe(root, { childList: true, subtree: true });
  };
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') { /* engine tests: no DOM */ }
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();

  // ---- values ----
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  // "3/8" | "2又1/3" | "5" → {n, d} (not reduced), or null
  PK.parseFrac = s => {
    const m = String(s).trim().match(/^(?:(\d+)又)?(\d+)\/(\d+)$/);
    if (m) {
      const w = Number(m[1] || 0), n = Number(m[2]), d = Number(m[3]);
      return d ? { n: w * d + n, d } : null;
    }
    return /^\d+$/.test(String(s).trim()) ? { n: Number(s), d: 1 } : null;
  };
  const isMixed = s => /又/.test(String(s));
  // the boxes one field needs: plain 1; fraction 2 (num, den); mixed 3 (whole, num, den)
  const boxes = f => (!f.frac ? 1 : isMixed(f.answer) ? 3 : 2);

  // What the child typed for field f starting at parts[i] → {n, d, reduced} or null when incomplete
  function typed(f, parts, i) {
    if (!f.frac) return parts[i] ? { plain: parts[i] } : null;
    const [w, n, d] = boxes(f) === 3 ? parts.slice(i, i + 3) : ['0', parts[i], parts[i + 1]];
    if (!n || !d || (boxes(f) === 3 && !w)) return null;
    const N = Number(n), D = Number(d), W = Number(w);
    if (!D) return { n: 0, d: 0, reduced: false, zeroDen: true };
    // lowest terms; a mixed number also needs a proper fraction part (0 < N < D)
    const reduced = gcd(N, D) === 1 && (boxes(f) !== 3 || (N > 0 && N < D));
    return { n: W * D + N, d: D, reduced };
  }
  function fieldRight(f, t) {
    if (!t) return false;
    if (!f.frac) return PK.sameNumber(t.plain, f.answer);
    const want = PK.parseFrac(f.answer);
    return !!want && t.d > 0 && t.n * want.d === want.n * t.d && t.reduced;
  }

  function fracBox(a, ctx, idx, cls, label) {
    let c = 'fill-box frac-box ' + cls + (a.active === idx && !ctx.locked ? ' active' : '');
    const b = button(a.parts[idx] || '　', () => ctx.change(s => (s.active = idx)), c);
    b.setAttribute('aria-label', label + (a.parts[idx] ? '，已填 ' + a.parts[idx] : ''));
    b.disabled = ctx.locked;
    return b;
  }

  PK.fracFields = (fields, a, ctx, { digits = 4, decimal = false } = {}) => {
    const box = el('div', 'fill-area');
    const row = el('div', 'fill-row');
    let idx = 0;
    fields.forEach((f, k) => {
      const group = el('span', 'fill-group');
      if (f.before) group.append(PK.fracText(f.before));
      const start = idx;
      let mark = '';
      if (ctx.result) mark = fieldRight(f, typed(f, a.parts, start)) ? ' right' : ' wrong';
      if (!f.frac) {
        group.append(fracBox(a, ctx, idx++, mark.trim(), `第${k + 1}个空`));
      } else {
        const wrap = el('span', 'frac-input' + mark);
        if (boxes(f) === 3) wrap.append(fracBox(a, ctx, idx++, 'frac-wholebox', `第${k + 1}个空的整数部分`));
        const st = el('span', 'frac-stack');
        st.append(fracBox(a, ctx, idx++, 'frac-numbox', `第${k + 1}个空的分子`), el('span', 'frac-bar'),
          fracBox(a, ctx, idx++, 'frac-denbox', `第${k + 1}个空的分母`));
        wrap.append(st);
        group.append(wrap);
      }
      if (f.unit) group.append(PK.fracText(f.unit));
      row.append(group);
    });
    box.append(row);
    if (ctx.locked) return box;
    const pad = el('div', 'keypad fill-pad');
    for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', decimal ? '.' : '清空', '0', '⌫']) {
      pad.append(button(key, () => ctx.change(s => {
        const now = s.parts[s.active] || '';
        if (key === '清空') s.parts[s.active] = '';
        else if (key === '⌫') s.parts[s.active] = now.slice(0, -1);
        else if (key === '.') { if (now && !now.includes('.')) s.parts[s.active] = now + '.'; }
        else if (now.length < digits) {
          s.parts[s.active] = now + key;
        }
      }), 'key'));
    }
    if (idx > 1) {
      pad.append(button('下一个空 →', () => ctx.change(s => (s.active = (s.active + 1) % s.parts.length)), 'key frac-next'));
    }
    box.append(pad);
    return box;
  };

  const total = q => q.fields.reduce((t, f) => t + boxes(f), 0);
  PK.modes.fracfill = {
    init: q => ({ parts: Array(total(q)).fill(''), active: 0 }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-fill');
      wrap.append(el('p', 'prompt', q.prompt));
      if (q.figure) wrap.append(PK.figures[q.figure](q, ctx));
      wrap.append(PK.fracFields(q.fields, a, ctx, { decimal: q.decimal, digits: q.digits }));
      return wrap;
    },
    value(q, a) {
      if (a.parts.some(v => !v)) return { incomplete: '请把每个空（分子和分母）都填上，再提交。' };
      return { value: [...a.parts] };
    },
    check(q, value) {
      if (value.length !== total(q)) return false;
      let i = 0;
      return q.fields.every(f => { const ok = fieldRight(f, typed(f, value, i)); i += boxes(f); return ok; });
    },
    solution: q => q.answerText || q.fields.map(f => (f.before || '') + f.answer + (f.unit || '')).join(' '),
    describe: q => q.prompt,
    diagnose(q, value) {
      let i = 0;
      for (const f of q.fields) {
        const t = typed(f, value, i);
        i += boxes(f);
        if (!f.frac || !t) continue;
        if (t.zeroDen) return '分母不能是 0。';
        const want = PK.parseFrac(f.answer);
        if (want && t.d > 0 && t.n * want.d === want.n * t.d && !t.reduced) {
          return boxes(f) === 3 ? '得数对了，但要写成带分数，分数部分还要约成最简。' : '得数对了，但还要约分，写成最简分数。';
        }
      }
      return '';
    },
  };
  PK.fracCheck = { boxes, typed, fieldRight, total };
})();
