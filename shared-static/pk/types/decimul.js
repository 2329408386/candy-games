// 小数乘法点点看 (五年级上册·小数乘法). Mode "dot": the product of the two factors read as whole numbers is shown as
// digit tiles (q.digits); the child taps the gap where the decimal point goes, adds 0s in front when there are not
// enough digits (0.06×0.7: 42 → 0.042), and taps trailing 0s to strike them out (7.2×3.5 → 25.20 → 25.2). The value
// is the number built that way, and it must equal q.answer exactly, so an unsimplified 25.20 is wrong.
(() => {
  'use strict';
  const { el, button } = PK;
  const MAX_ZEROS = 3;
  const placesOf = s => (String(s).split('.')[1] || '').length;

  const tilesOf = (q, a) => '0'.repeat(a.zeros) + q.digits;
  function compose(q, a) {
    const tiles = tilesOf(q, a);
    let int = '', frac = '';
    for (let i = 0; i < tiles.length; i++) {
      if (a.struck.includes(i)) continue;
      if (i < a.point) int += tiles[i];
      else frac += tiles[i];
    }
    int = int.replace(/^0+/, '') || '0';
    return frac ? `${int}.${frac}` : int;
  }

  PK.modes.dot = {
    init: () => ({ zeros: 0, point: null, struck: [] }),
    render(q, a, ctx) {
      const wrap = el('div', 'q-decimul');
      wrap.append(el('p', 'prompt', q.prompt));
      const sheet = el('div', 'decimul-sheet');
      sheet.append(el('div', 'decimul-factors', `${q.a} × ${q.b} ＝`));
      const row = el('div', 'decimul-row');
      const tiles = tilesOf(q, a);
      for (let i = 0; i <= tiles.length; i++) {
        const on = a.point === i;
        const gap = button(on ? '•' : '·', () => ctx.change(s => (s.point = s.point === i ? null : i)), 'decimul-gap' + (on ? ' on' : ''));
        gap.setAttribute('aria-label', on ? `小数点在第 ${i} 个数字后面，点一下拿掉` : `把小数点放在第 ${i} 个数字后面`);
        gap.disabled = ctx.locked;
        row.append(gap);
        if (i === tiles.length) break;
        const struck = a.struck.includes(i), padded = i < a.zeros;
        const tile = button(tiles[i], () => ctx.change(s => {
          s.struck = s.struck.includes(i) ? s.struck.filter(v => v !== i) : [...s.struck, i];
        }), 'decimul-tile' + (struck ? ' struck' : '') + (padded ? ' padded' : ''));
        tile.setAttribute('aria-label', `${tiles[i]}${padded ? '（补的 0）' : ''}${struck ? '，已划去' : ''}，点一下${struck ? '恢复' : '划去'}`);
        tile.disabled = ctx.locked;
        row.append(tile);
      }
      sheet.append(row);
      const built = a.point === null ? '还没点小数点' : compose(q, a);
      sheet.append(el('p', 'decimul-built', `你点出的积：${built}`));
      if (ctx.result) sheet.append(el('p', 'decimul-answer', `${q.a} 有 ${placesOf(q.a)} 位小数，${q.b} 有 ${placesOf(q.b)} 位小数，积有 ${q.places} 位小数：${q.full}${q.full !== q.answer ? ' → ' + q.answer : ''}`));
      wrap.append(sheet);
      if (ctx.locked) return wrap;
      const bar = el('div', 'decimul-bar');
      const pad = button('在前面补一个 0', () => ctx.change(s => {
        s.zeros += 1;
        if (s.point !== null) s.point += 1;
        s.struck = s.struck.map(v => v + 1);
      }), 'card decimul-key');
      pad.disabled = a.zeros >= MAX_ZEROS;
      const unpad = button('拿掉补的 0', () => ctx.change(s => {
        s.zeros -= 1;
        if (s.point !== null) s.point = Math.max(0, s.point - 1);
        s.struck = s.struck.filter(v => v !== 0).map(v => v - 1);
      }), 'card decimul-key');
      unpad.disabled = !a.zeros;
      bar.append(pad, unpad);
      wrap.append(bar, el('p', 'decimul-help', '点数字之间的空隙放小数点；点一下数字可以划去（去掉小数末尾的 0）。'));
      return wrap;
    },
    value: (q, a) => (a.point === null ? { incomplete: '先点数字之间的空隙，放上小数点。' } : { value: compose(q, a) }),
    check: (q, value) => value === q.answer,
    solution: q => q.answerText,
    describe: q => q.prompt,
    diagnose(q, value) {
      if (value === q.answer) return '';
      if (value === q.full) return `小数末尾的 0 要去掉，化简成 ${q.answer}。`;
      if (/\.\d*0$/.test(value)) return '小数末尾的 0 要划去。';
      const d = placesOf(value);
      if (d !== q.places && (d === placesOf(q.a) || d === placesOf(q.b)))
        return `你只数了一个因数的小数位数。两个因数一共有 ${q.places} 位小数，积也要有 ${q.places} 位小数。`;
      return `两个因数一共有 ${q.places} 位小数，积也要从右往左数出 ${q.places} 位，再点小数点。`;
    },
  };
})();
