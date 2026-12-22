// 测试 paper page (core/papers.py): renders window.PAPER (one draw, items without answers). Choice and judge are
// clicked; 填空, 计算 and 简答 are written by hand on a pad (or typed, after 改用键盘); 写作 is photographed. The answers
// are kept in this browser (strokes, not pictures) until 交卷 sends them, with each handwritten answer as a PNG and
// the photos, to the server; the page then goes to the marked paper (/papers/attempts/<id>).
(() => {
  const P = window.PAPER, CFG = window.PAPER_CFG;
  const body = document.getElementById('paper-body'), form = document.getElementById('paper-form');
  const KEY = 'paper-draft:' + CFG.draw;
  let draft = {};
  try { draft = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { draft = {}; }
  draft.answers ||= {}; draft.ink ||= {}; draft.mode ||= 'ink';
  const photos = {}; // item -> [File] (not kept across reloads)
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch { toast('这台设备的存储空间满了，交卷前请不要刷新页面'); } };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const toast = text => { const t = el('div', 'paper-toast', text); document.body.append(t); setTimeout(() => t.remove(), 2600); };
  const LETTERS = 'ABCD';
  const nodes = {};
  const SIZES = { fill: [600, 200], calc: [900, 420], short: [900, 520] };
  const HINTS = { fill: '把答案写在框里，写大一点', calc: '可以写算式，最后写清楚得数', short: '把答案写在框里，写不下可以写小一点' };

  // ---------- strokes -> picture ----------
  // A stroke is [[x, y], …] in the pad's own units (SIZES); pictures are drawn from strokes whenever needed.
  function draw(ctx, strokes, scale, color = '#1f2937') {
    ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 7 * scale;
    for (const s of strokes) {
      ctx.beginPath();
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x * scale, y * scale) : ctx.moveTo(x * scale, y * scale)));
      if (s.length === 1) ctx.lineTo(s[0][0] * scale + 0.1, s[0][1] * scale);
      ctx.stroke();
    }
  }
  function bounds(strokes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (const [x, y] of s) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return [x0, y0, x1, y1];
  }
  // The written part only, on white, with a margin: what the teacher (and the marked paper) sees.
  function picture(strokes, maxW = 900) {
    const [x0, y0, x1, y1] = bounds(strokes), pad = 16;
    const w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad, scale = Math.min(1, maxW / w);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.translate((pad - x0) * scale, (pad - y0) * scale);
    draw(ctx, strokes, scale);
    return c;
  }
  const thumb = strokes => { const img = el('img', 'ink-thumb'); img.alt = '手写答案'; img.src = picture(strokes, 360).toDataURL('image/png'); return img; };

  // ---------- the pad ----------
  const pad = el('dialog', 'ink-pad');
  pad.innerHTML = '<div class="ink-head"><strong class="ink-title"></strong><button type="button" class="ink-close" aria-label="关闭">×</button></div>' +
    '<p class="ink-hint"></p><div class="ink-box"><canvas></canvas></div>' +
    '<div class="ink-actions"><button type="button" class="secondary ink-undo">↶ 撤销</button><button type="button" class="secondary ink-clear">清空</button><span class="spacer"></span><button type="button" class="ink-done" autofocus>写好了</button></div>';
  document.body.append(pad);
  const canvas = pad.querySelector('canvas'), box = pad.querySelector('.ink-box');
  let editing = null; // {name, kind, strokes, onDone}
  function fit() {
    const [W, H] = SIZES[editing.kind];
    const w = Math.min(box.clientWidth || 600, 900), h = w * H / W, dpr = window.devicePixelRatio || 1;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    editing.scale = w / W;
    redraw();
  }
  function redraw() {
    const ctx = canvas.getContext('2d'), dpr = window.devicePixelRatio || 1, s = editing.scale * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const [W, H] = SIZES[editing.kind];
    ctx.strokeStyle = '#dbe4d3'; ctx.lineWidth = 1 * dpr; ctx.setLineDash([6 * dpr, 6 * dpr]);
    const lines = editing.kind === 'fill' ? [H * 0.78] : Array.from({ length: Math.floor(H / 100) }, (_, r) => (r + 1) * 100 - 12);
    for (const y of lines) { ctx.beginPath(); ctx.moveTo(0, y * s); ctx.lineTo(W * s, y * s); ctx.stroke(); }
    ctx.setLineDash([]);
    draw(ctx, editing.strokes, s);
  }
  let live = null;
  const at = e => { const r = canvas.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / editing.scale), Math.round((e.clientY - r.top) / editing.scale)]; };
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    live = [at(e)]; editing.strokes.push(live); redraw();
  });
  canvas.addEventListener('pointermove', e => {
    if (!live) return;
    const p = at(e), q = live[live.length - 1];
    if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) >= 2) { live.push(p); redraw(); }
  });
  const end = () => { live = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('pointerleave', end);
  pad.querySelector('.ink-undo').addEventListener('click', () => { editing.strokes.pop(); redraw(); });
  pad.querySelector('.ink-clear').addEventListener('click', () => { editing.strokes = []; redraw(); });
  pad.querySelector('.ink-close').addEventListener('click', () => pad.close());
  pad.querySelector('.ink-done').addEventListener('click', () => {
    if (editing.strokes.length) draft.ink[editing.name] = editing.strokes; else delete draft.ink[editing.name];
    save(); pad.close(); editing.onDone();
  });
  window.addEventListener('resize', () => { if (pad.open) fit(); });
  function openPad(name, kind, title, onDone) {
    editing = { name, kind, strokes: (draft.ink[name] || []).map(s => s.slice()), onDone };
    pad.querySelector('.ink-title').textContent = title;
    pad.querySelector('.ink-hint').textContent = HINTS[kind];
    pad.className = 'ink-pad k-' + kind;
    pad.showModal();
    requestAnimationFrame(fit);
  }
  // A place to write: shows the handwriting (or 点这里手写) and opens the pad.
  function inkSpot(name, kind, title, cls) {
    const b = el('button', 'ink-spot ' + cls);
    b.type = 'button';
    const show = () => {
      b.replaceChildren();
      if (draft.ink[name]?.length) { b.append(thumb(draft.ink[name])); b.classList.add('has-ink'); }
      else { b.append(el('span', 'ink-empty', kind === 'fill' ? '✎' : '✎ 点这里手写')); b.classList.remove('has-ink'); }
    };
    b.addEventListener('click', () => openPad(name, kind, title, show));
    b.setAttribute('aria-label', title + '：手写作答');
    show();
    return b;
  }

  // ---------- the paper ----------
  const typing = () => draft.mode === 'type';
  let n = 0;
  // {汉字|hàn zì} puts pinyin over the characters, {字} is a 加点字 (dot under it), pictures (emoji) are drawn large;
  // line breaks are kept. Same marks as core/papers.py rich().
  const HAN = /[\u3400-\u9fff]/;
  function ruby(node, base, py) {
    const syl = py.split(/\s+/).filter(Boolean), hans = [...base].filter(c => HAN.test(c));
    const one = (b, t) => { const r = el('ruby', '', b); r.append(el('rt', '', t)); return r; };
    if (hans.length !== syl.length) { node.append(one(base, py)); return; }
    let k = 0;
    for (const c of base) node.append(HAN.test(c) ? one(c, syl[k++]) : document.createTextNode(c));
  }
  function words(node, text) {
    text.split(/([\u{1F300}-\u{1FAFF}\u2600-\u27BF][\uFE0F\u200D\u{1F300}-\u{1FAFF}]*)/u).forEach((part, i) => {
      if (part) node.append(i % 2 ? el('span', 'pic', part) : document.createTextNode(part));
    });
  }
  function rich(node, text) {
    String(text || '').split('\n').forEach((line, i) => {
      if (i) node.append(el('br'));
      line.split(/\{([^{}\n]+)\}/).forEach((part, k) => {
        if (!part) return;
        if (!(k % 2)) return words(node, part);
        const bar = part.indexOf('|');
        if (bar > 0) ruby(node, part.slice(0, bar), part.slice(bar + 1));
        else if (part.length <= 4) node.append(el('span', 'dot', part));
        else words(node, '{' + part + '}');
      });
    });
    return node;
  }
  const fmt = x => String(+(+x).toFixed(1));
  function render() {
    body.replaceChildren();
    n = 0;
    if (P.layout === 'exam') return renderExam();
    for (const sec of P.sections) {
      const s = el('section', 'paper-section');
      s.append(el('h2', '', sec.title));
      if (sec.instruction) s.append(el('p', 'instruction', sec.instruction));
      if (sec.passage) {
        const box = el('div', 'passage');
        sec.passage.split('\n').filter(x => x.trim()).forEach(p => box.append(el('p', '', p)));
        s.append(box);
      }
      const list = el('ol', 'paper-items');
      list.start = 1;
      for (const it of sec.items) list.append(item(it));
      s.append(list);
      body.append(s);
    }
  }
  // Exam layout: questions numbered across the paper ("no"), a stem over their parts ("sub"), word boxes and tables.
  function table(rows) {
    const t = el('table', 'q-table');
    rows.forEach((row, r) => { const tr = el('tr'); row.forEach(c => tr.append(rich(el(r ? 'td' : 'th'), c))); t.append(tr); });
    const wrap = el('div', 'table-wrap'); wrap.append(t); return wrap;
  }
  function renderExam() {
    const score = items => items.reduce((a, it) => a + it.score, 0);
    const groups = {};
    for (const sec of P.sections) for (const it of sec.items) groups[sec.group || sec.title] = (groups[sec.group || sec.title] || 0) + it.score;
    let lastGroup = null, s = null;
    for (const sec of P.sections) {
      if (!sec.group || sec.group !== lastGroup) {
        s = el('section', 'paper-section exam');
        s.append(rich(el('h2'), `${sec.group || sec.title}（${fmt(groups[sec.group || sec.title])}分）`));
        body.append(s);
      }
      lastGroup = sec.group || null;
      if (sec.group) s.append(rich(el('h3', 'part-title'), `${sec.title}（${fmt(score(sec.items))}分）`));
      if (sec.instruction) s.append(rich(el('p', 'instruction'), sec.instruction));
      if (sec.passage) {
        const box = el('div', 'passage');
        if (sec.passageTitle) box.append(rich(el('p', 'passage-title'), sec.passageTitle));
        sec.passage.split('\n').filter(x => x.trim()).forEach(p => box.append(rich(el('p'), p)));
        s.append(box);
      }
      const qs = [];
      for (const it of sec.items) {
        const last = qs[qs.length - 1];
        if (last && it.no != null && last.no === it.no) last.items.push(it); else qs.push({ no: it.no, stem: it.stem, items: [it] });
      }
      const young = !!document.querySelector('.paper-page.young');
      for (const q of qs) {
        const box = el('div', 'exq');
        const bare = young && qs.length === 1 && !q.stem; // 一、二年级: the section title says what to do
        const one = q.items.length === 1 && !q.stem && !bare;
        if (!one && !bare) {
          const head = el('div', 'q-head');
          head.append(el('b', 'no', q.no + '. '));
          rich(head, q.stem || '');
          head.append(el('span', 'pts', `（${fmt(score(q.items))}分）`));
          box.append(head);
        }
        const list = el('ul', 'exq-items');
        for (const it of q.items) {
          const label = one ? q.no + '. ' : (it.sub || '');
          list.append(item(it, { no: q.no, label, pts: one || (!!it.sub && q.items.length > 1), title: `第${q.no}题${it.sub || ''}`, cls: one ? 'one' : '' }));
        }
        box.append(list);
        s.append(box);
      }
    }
  }
  function item(it, opt = {}) {
    n += 1;
    const no = opt.no ?? n, A = draft.answers, title = opt.title || `第${no}题`;
    const li = el('li', 'paper-item t-' + it.type + (opt.cls ? ' ' + opt.cls : ''));
    li.dataset.id = it.id;
    if (it.table && it.type !== 'writing') li.append(table(it.table));
    if (it.bank) { const b = el('div', 'bank'); it.bank.forEach(w => b.append(rich(el('span'), w))); li.append(b); }
    const q = el('div', 'q');
    if (opt.label) q.append(el('b', opt.cls === 'one' ? 'no' : 'sub-no', opt.label));
    if (it.audio) { const a = el('audio'); a.controls = true; a.preload = 'none'; a.src = CFG.audio + it.audio; li.append(a); }
    if (it.type === 'fill') {
      for (const part of it.text.split(/(\[\d+(?:\|[^\]\n]+)?\])/)) {
        const m = part.match(/^\[(\d+)(?:\|([^\]\n]+))?\]$/);
        if (!m) { rich(q, part); continue; }
        const k = +m[1];
        let host = q;
        if (m[2]) { host = el('span', 'py-blank'); host.append(el('span', 'py', m[2])); q.append(host); }
        if (typing()) {
          const input = el('input', 'blank');
          input.type = 'text'; input.autocomplete = 'off'; input.setAttribute('aria-label', `${title} 第${k + 1}空`);
          input.value = (Array.isArray(A[it.id]) ? A[it.id] : [])[k] || '';
          input.addEventListener('input', () => { const arr = Array.isArray(A[it.id]) ? A[it.id] : Array(it.blanks).fill(''); arr[k] = input.value; A[it.id] = arr; save(); });
          host.append(input);
        } else {
          const spot = inkSpot(`${it.id}:${k}`, 'fill', `${title} 第${k + 1}空`, it.boxes ? 'ink-blank ink-grid' : 'ink-blank');
          if (it.boxes) spot.style.setProperty('--boxes', it.boxes[k] || 2);
          host.append(spot);
        }
      }
    } else rich(q, it.prompt || '');
    if (opt.pts !== false) q.append(el('span', 'pts', `（${+it.score.toFixed(1)}分）`));
    li.append(q);
    if (it.table && it.type === 'writing') li.append(table(it.table));
    if (it.figure) { const f = el('div', 'figure'); f.innerHTML = it.figure; li.append(f); } // checked inline SVG (tools/papers.py)
    if (it.type === 'choice' || it.type === 'judge') {
      const opts = el('div', 'options');
      const values = it.type === 'judge' ? [[true, '√ 对'], [false, '× 错']] : it.options.map((o, i) => [o, `${LETTERS[i]}. ${o}`]);
      values.forEach(([value, text], i) => {
        const lab = el('label', 'option'), r = el('input');
        r.type = 'radio'; r.name = 'q-' + it.id; r.value = String(i); r.checked = A[it.id] === value;
        r.addEventListener('change', () => { A[it.id] = value; save(); });
        lab.append(r, rich(el('span'), text));
        opts.append(lab);
      });
      li.append(opts);
    }
    if (it.type === 'match') { // 连线: pick the right-hand item for each left-hand one
      const rows = el('div', 'match-rows');
      it.left.forEach((l, k) => {
        const row = el('label', 'match-row'), sel = el('select');
        sel.append(new Option('连到…', ''));
        it.right.forEach(r => sel.append(new Option(r.replace(/\{([^{}|]+)\|[^{}]+\}/g, '$1').replace(/\{([^{}]+)\}/g, '$1'), r)));
        const cur = Array.isArray(A[it.id]) ? A[it.id] : [];
        sel.value = cur[k] || '';
        sel.addEventListener('change', () => { const arr = Array.isArray(A[it.id]) ? A[it.id] : Array(it.left.length).fill(''); arr[k] = sel.value; A[it.id] = arr; save(); });
        row.append(rich(el('span', 'match-left'), l), el('span', 'match-dash', '——'), sel);
        rows.append(row);
      });
      li.append(rows);
    }
    if (it.type === 'calc') {
      const row = el('div', 'calc-row');
      if (typing()) {
        const input = el('input', 'calc');
        input.type = 'text'; input.autocomplete = 'off'; input.inputMode = 'decimal'; input.setAttribute('aria-label', `${title} 答案`);
        input.value = typeof A[it.id] === 'string' ? A[it.id] : '';
        input.addEventListener('input', () => { A[it.id] = input.value; save(); });
        row.append(el('span', '', '答：'), input);
        if (it.unit) row.append(el('span', 'unit', it.unit));
      } else {
        row.append(inkSpot(it.id, 'calc', title, 'ink-area'));
        if (it.unit) row.append(el('span', 'unit', '单位：' + it.unit + '（已写好，不用再写）'));
      }
      li.append(row);
    }
    if (it.type === 'short') {
      if (it.requirement) li.append(rich(el('p', 'instruction'), it.requirement));
      if (typing()) {
        const t = el('textarea', 'long');
        t.rows = 3; t.placeholder = '写下你的答案';
        t.value = typeof A[it.id] === 'string' ? A[it.id] : '';
        t.addEventListener('input', () => { A[it.id] = t.value; save(); });
        li.append(t);
      } else li.append(inkSpot(it.id, 'short', title, 'ink-area ink-tall'));
    }
    if (it.type === 'writing') {
      if (it.requirement) li.append(rich(el('p', 'instruction req'), it.requirement));
      li.append(photoPicker(it));
    }
    nodes[it.id] = { li, it };
    return li;
  }
  function photoPicker(it) {
    const wrap = el('div', 'photo-pick');
    wrap.append(el('p', 'hint', CFG.subject === 'chinese' ? '在稿纸上写好，拍照上传（最多 3 张，按顺序）。老师会像批改作文一样用红笔批在原稿上。' : '在纸上写好，拍照上传（最多 3 张）。'));
    const list = el('div', 'photo-list');
    const input = el('input');
    input.type = 'file'; input.accept = 'image/*'; input.multiple = true; input.hidden = true;
    const add = el('button', 'secondary', '📷 拍照或选照片');
    add.type = 'button';
    add.addEventListener('click', () => input.click());
    const show = () => {
      list.replaceChildren();
      (photos[it.id] || []).forEach((f, i) => {
        const cell = el('div', 'photo-cell'), img = el('img');
        img.src = URL.createObjectURL(f); img.alt = `第${i + 1}张`;
        const x = el('button', 'photo-x', '×'); x.type = 'button'; x.setAttribute('aria-label', '删掉这张');
        x.addEventListener('click', () => { photos[it.id].splice(i, 1); show(); });
        cell.append(img, x); list.append(cell);
      });
      add.hidden = (photos[it.id] || []).length >= 3;
    };
    input.addEventListener('change', () => {
      photos[it.id] = [...(photos[it.id] || []), ...input.files].slice(0, 3);
      input.value = ''; show();
    });
    wrap.append(list, add, input);
    show();
    return wrap;
  }

  // ---------- tools ----------
  const modeBtn = document.getElementById('paper-mode');
  const syncMode = () => { if (modeBtn) modeBtn.textContent = typing() ? '✍️ 改回手写' : '⌨️ 改用键盘'; };
  modeBtn?.addEventListener('click', () => { draft.mode = typing() ? 'ink' : 'type'; save(); syncMode(); render(); });
  syncMode();
  render();

  // elapsed time (a hint, not a limit)
  const clock = document.getElementById('paper-clock'), started = Date.now() - (draft.elapsed || 0) * 1000;
  setInterval(() => {
    const s = Math.floor((Date.now() - started) / 1000);
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s % 15 === 0) { draft.elapsed = s; save(); }
  }, 1000);

  // ---------- 交卷 ----------
  const blob = c => new Promise(res => c.toBlob(res, 'image/png'));
  function answered(it) {
    const a = draft.answers[it.id];
    if (it.type === 'choice' || it.type === 'judge') return a != null;
    if (it.type === 'match') return Array.isArray(a) && a.some(Boolean);
    if (it.type === 'writing') return (photos[it.id] || []).length > 0;
    if (typing()) return Array.isArray(a) ? a.some(x => x && x.trim()) : typeof a === 'string' && a.trim() !== '';
    if (it.type === 'fill') return [...Array(it.blanks).keys()].some(k => draft.ink[`${it.id}:${k}`]?.length);
    return !!draft.ink[it.id]?.length;
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('paper-submit');
    if (!btn) return;
    const empty = Object.values(nodes).filter(({ it }) => !answered(it)).length;
    if (empty && !confirm(`还有 ${empty} 道题没有作答，确定交卷吗？`)) return;
    btn.disabled = true; btn.textContent = '正在交卷…';
    try {
      const fd = new FormData();
      const answers = {};
      for (const { it } of Object.values(nodes)) {
        const a = draft.answers[it.id];
        if (it.type === 'choice' || it.type === 'judge' || it.type === 'match') { if (a != null) answers[it.id] = a; }
        else if (typing() && it.type !== 'writing' && a != null) answers[it.id] = a;
        if (!typing()) {
          const names = it.type === 'fill' ? [...Array(it.blanks).keys()].map(k => `${it.id}:${k}`) : ['calc', 'short'].includes(it.type) ? [it.id] : [];
          for (const name of names) if (draft.ink[name]?.length) fd.append('ink:' + name, await blob(picture(draft.ink[name])), name + '.png');
        }
        if (it.type === 'writing') for (const f of photos[it.id] || []) fd.append('photo:' + it.id, f, f.name || 'photo.jpg');
      }
      fd.append('answers', JSON.stringify(answers));
      fd.append('draw', String(CFG.draw));
      const t = await (await fetch('/api/csrf', { cache: 'no-store', credentials: 'same-origin' })).json();
      const r = await fetch(CFG.submit, { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': t.csrf }, body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(j.error || (r.status === 413 ? '照片太大了，请少传几张或重新拍' : '网络不太好，请再试一次'));
      try { localStorage.removeItem(KEY); } catch {}
      location.href = j.url;
    } catch (err) {
      alert(err.message);
      btn.disabled = false; btn.textContent = '交卷，请老师批改';
    }
  });
})();
