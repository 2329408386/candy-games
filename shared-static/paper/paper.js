// 自测 paper page: renders window.PAPER (items without answers), keeps the answers in this browser while the student
// works, submits them for grading (core/papers.py) and shows the score, every answer and explanation. 简答 and 作文 are
// scored by the student against the reference answer.
(() => {
  const P = window.PAPER, CFG = window.PAPER_CFG;
  const body = document.getElementById('paper-body'), form = document.getElementById('paper-form');
  const resultBox = document.getElementById('paper-result');
  const KEY = 'paper-draft:' + P.id;
  let draft = {};
  try { draft = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { draft = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch {} };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const LETTERS = 'ABCD';
  const nodes = {};
  let n = 0;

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
    for (const it of sec.items) {
      n += 1;
      const li = el('li', 'paper-item t-' + it.type);
      li.dataset.id = it.id;
      const q = el('div', 'q');
      if (it.audio) {
        const a = el('audio');
        a.controls = true; a.preload = 'none'; a.src = CFG.audio + it.audio;
        li.append(a);
      }
      if (it.type === 'fill') {
        // the text with an input at each [n]
        let i = 0;
        for (const part of it.text.split(/(\[\d+\])/)) {
          const m = part.match(/^\[(\d+)\]$/);
          if (!m) { q.append(document.createTextNode(part)); continue; }
          const k = +m[1];
          const input = el('input', 'blank');
          input.type = 'text'; input.autocomplete = 'off'; input.setAttribute('aria-label', `第${n}题 第${k + 1}空`);
          const got = Array.isArray(draft[it.id]) ? draft[it.id] : [];
          input.value = got[k] || '';
          input.addEventListener('input', () => {
            const arr = Array.isArray(draft[it.id]) ? draft[it.id] : Array(it.blanks).fill('');
            arr[k] = input.value; draft[it.id] = arr; save();
          });
          q.append(input); i += 1;
        }
      } else q.append(it.prompt || '');
      q.append(el('span', 'pts', `（${+it.score.toFixed(1)}分）`));
      li.append(q);
      if (it.figure) { const f = el('div', 'figure'); f.innerHTML = it.figure; li.append(f); }  // checked inline SVG (tools/papers.py)
      if (it.type === 'choice' || it.type === 'judge') {
        const opts = el('div', 'options');
        const values = it.type === 'judge' ? [[true, '√ 对'], [false, '× 错']] : it.options.map((o, i) => [o, `${LETTERS[i]}. ${o}`]);
        values.forEach(([value, text], i) => {
          const lab = el('label', 'option');
          const r = el('input');
          r.type = 'radio'; r.name = 'q-' + it.id; r.value = String(i);
          r.checked = draft[it.id] === value;
          r.addEventListener('change', () => { draft[it.id] = value; save(); });
          lab.append(r, el('span', '', text));
          opts.append(lab);
        });
        li.append(opts);
      }
      if (it.type === 'calc') {
        const row = el('div', 'calc-row');
        const input = el('input', 'calc');
        input.type = 'text'; input.autocomplete = 'off'; input.inputMode = 'decimal'; input.setAttribute('aria-label', `第${n}题 答案`);
        input.value = typeof draft[it.id] === 'string' ? draft[it.id] : '';
        input.addEventListener('input', () => { draft[it.id] = input.value; save(); });
        row.append(el('span', '', '答：'), input);
        if (it.unit) row.append(el('span', 'unit', it.unit));
        li.append(row);
      }
      if (it.type === 'short' || it.type === 'writing') {
        if (it.requirement) li.append(el('p', 'instruction', it.requirement));
        const t = el('textarea', 'long');
        t.rows = it.type === 'writing' ? 10 : 3;
        t.placeholder = it.type === 'writing' ? '可以写在纸上，交卷后对照提示给自己打分。' : '写下你的答案，交卷后对照参考答案自评。';
        t.value = typeof draft[it.id] === 'string' ? draft[it.id] : '';
        t.addEventListener('input', () => { draft[it.id] = t.value; save(); });
        li.append(t);
      }
      nodes[it.id] = { li, it };
      list.append(li);
    }
    s.append(list);
    body.append(s);
  }

  // elapsed time (a hint, not a limit)
  const clock = document.getElementById('paper-clock'), started = Date.now();
  const tick = () => { const s = Math.floor((Date.now() - started) / 1000); clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const timer = setInterval(tick, 1000);

  const post = async (url, data) => {
    const t = await (await fetch('/api/csrf', { cache: 'no-store', credentials: 'same-origin' })).json();
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': t.csrf }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(j.error || '网络不太好，请再试一次');
    return j;
  };
  const show = v => (v === true ? '√' : v === false ? '×' : Array.isArray(v) ? v.map(x => (Array.isArray(x) ? x[0] : x)).join('；') : v == null ? '' : String(v));

  let attempt = null;
  function render(res) {
    clearInterval(timer);
    form.classList.add('graded');
    form.querySelectorAll('input,textarea').forEach(x => { x.disabled = true; });
    for (const r of res.items) {
      const node = nodes[r.id];
      if (!node) continue;
      node.li.querySelector('.feedback')?.remove();
      const fb = el('div', 'feedback');
      node.li.classList.remove('right', 'wrong', 'self');
      if (r.right === null) {
        node.li.classList.add('self');
        if (r.reference) fb.append(el('p', 'ref', (node.it.type === 'writing' ? '写作提示：' : '参考答案：') + r.reference));
        if (r.points_hint) fb.append(el('p', 'ref', '评分要点：' + show(r.points_hint)));
        const lab = el('label', 'self-score', '我给自己打 ');
        const inp = el('input');
        inp.type = 'number'; inp.min = '0'; inp.max = String(node.it.score); inp.step = '0.5'; inp.value = r.points || '';
        inp.dataset.self = r.id;
        lab.append(inp, document.createTextNode(` 分（满分 ${node.it.score}）`));
        fb.append(lab);
        if (node.it.type === 'writing' && CFG.subject === 'chinese' && CFG.essay) {
          const a = el('a', 'text-button', '✍️ 去「作文批改」请老师帮我看看');
          a.href = CFG.essay; fb.append(a);
        }
      } else {
        node.li.classList.add(r.right ? 'right' : 'wrong');
        fb.append(el('p', 'mark', r.right ? `✓ 答对了，得 ${+r.points.toFixed(1)} 分` : `✗ 得 ${+r.points.toFixed(1)} 分　正确答案：${show(r.answers || r.answer)}${node.it.unit && !r.right ? ' ' + node.it.unit : ''}`));
      }
      if (r.explanation) fb.append(el('p', 'explain', '解析：' + r.explanation));
      node.li.append(fb);
    }
    const hasSelf = res.items.some(r => r.right === null);
    resultBox.replaceChildren(
      el('p', 'score', `${+res.score.toFixed(1)} 分`),
      el('p', '', `满分 ${res.total} 分，其中自动判分 ${+res.auto.toFixed(1)} 分。${hasSelf ? '简答和作文请对照参考答案给自己打分，再点「保存自评」。' : ''}`),
    );
    const actions = el('div', 'actions');
    if (hasSelf) {
      const b = el('button', '', '保存自评');
      b.type = 'button';
      b.addEventListener('click', async () => {
        const scores = {};
        document.querySelectorAll('[data-self]').forEach(i => { if (i.value !== '') scores[i.dataset.self] = Math.max(0, Math.min(+i.max, +i.value)); });
        b.disabled = true;
        try { render(await post(CFG.self + attempt + '/self', { scores })); } catch (e) { alert(e.message); b.disabled = false; }
      });
      actions.append(b);
    }
    const again = el('button', 'secondary', '再做一次');
    again.type = 'button';
    again.addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch {} location.reload(); });
    actions.append(again);
    resultBox.append(actions);
    resultBox.hidden = false;
    document.getElementById('paper-submit')?.setAttribute('hidden', '');
    resultBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('paper-submit');
    if (!btn) return;
    const empty = Object.values(nodes).filter(({ it }) => ['choice', 'judge', 'fill', 'calc'].includes(it.type) && (draft[it.id] == null || draft[it.id] === '' || (Array.isArray(draft[it.id]) && !draft[it.id].some(Boolean)))).length;
    if (empty && !confirm(`还有 ${empty} 道题没有作答，确定交卷吗？`)) return;
    btn.disabled = true; btn.textContent = '正在批改…';
    try {
      const res = await post(CFG.submit, { answers: draft });
      attempt = res.attempt;
      try { localStorage.removeItem(KEY); } catch {}
      render(res);
    } catch (err) {
      alert(err.message);
      btn.disabled = false; btn.textContent = '交卷，看看得分';
    }
  });
})();
