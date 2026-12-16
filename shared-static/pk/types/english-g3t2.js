// Pictures for the 三年级下册 English games (loaded after english.js on the g3t2 listen-word and scene pages).
(() => {
  'use strict';
  const NUM = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  // A clock face (viewBox 0 0 64 64) showing h:m.
  const clock = (h, m) => {
    const a = (m / 60) * 360, b = ((h % 12) / 12) * 360 + (m / 60) * 30;
    const hand = (deg, len, w, c) => {
      const r = (deg - 90) * Math.PI / 180;
      return `<path d="M32 32L${(32 + len * Math.cos(r)).toFixed(1)} ${(32 + len * Math.sin(r)).toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
    };
    let ticks = '';
    for (let i = 1; i < 12; i++) {
      const r = (i * 30 - 90) * Math.PI / 180, big = i % 3 === 0;
      ticks += `<path d="M${(32 + 22 * Math.cos(r)).toFixed(1)} ${(32 + 22 * Math.sin(r)).toFixed(1)}L${(32 + (big ? 17 : 19.5) * Math.cos(r)).toFixed(1)} ${(32 + (big ? 17 : 19.5) * Math.sin(r)).toFixed(1)}" stroke="#55606b" stroke-width="${big ? 3 : 2}" stroke-linecap="round"/>`;
    }
    return `<circle cx="32" cy="32" r="27" fill="#fff" stroke="#3b7ddd" stroke-width="4"/>${ticks}` +
      `<text x="32" y="15.5" font-size="7.5" font-weight="bold" text-anchor="middle" fill="#55606b" font-family="sans-serif">12</text>` +
      hand(b, 11, 4.5, '#222') + hand(a, 15.5, 3, '#e2463f') + '<circle cx="32" cy="32" r="2.6" fill="#222"/>';
  };
  const svg = {
    ostrich: '<ellipse cx="30" cy="34" rx="15" ry="10" fill="#3a3a3a"/><path d="M20 30q-6 2-6 8 6-1 9-4z" fill="#f2f2f2"/>' +
      '<path d="M40 30Q46 22 44 8" stroke="#f0c9a8" stroke-width="5" fill="none" stroke-linecap="round"/>' +
      '<circle cx="44" cy="8" r="5" fill="#f0c9a8"/><circle cx="45.5" cy="7" r="1.2" fill="#222"/><path d="M48 8l6 1.5-6 1.5z" fill="#e0a040"/>' +
      '<path d="M27 43l-3 17M35 43l4 17" stroke="#f0c9a8" stroke-width="3.5" stroke-linecap="round"/><path d="M24 60h-5M39 60h5" stroke="#f0c9a8" stroke-width="3" stroke-linecap="round"/>',
  };
  NUM.forEach((n, i) => {
    svg[`${n} o'clock`] = clock(i + 1, 0);
    svg[`half past ${n}`] = clock(i + 1, 30);
    svg[`${n} fifteen`] = clock(i + 1, 15);
  });
  PK.addPictures({
    emoji: {
      // Unit 1 Animal friends
      panda: '🐼', elephant: '🐘', bear: '🐻', giraffe: '🦒', monkey: '🐒', tiger: '🐯', lion: '🦁', zebra: '🦓', chameleon: '🦎',
      // Unit 2 Know your body
      eye: '👁️', ear: '👂', nose: '👃', mouth: '👄', hand: '✋', arm: '💪', leg: '🦵', foot: '🦶', face: '🙂', body: '🧍',
      // Unit 3 Yummy food
      strawberry: '🍓', tomato: '🍅', noodles: '🍜', carrot: '🥕', chicken: '🍗', fish: '🐟', rice: '🍚', banana: '🍌', grape: '🍇',
      cucumber: '🥒', corn: '🌽', cake: '🍰', sandwich: '🥪', dumpling: '🥟', salad: '🥗', juice: '🧃',
      // Unit 4 What's your hobby?
      swim: '🏊', read: '📖', sing: '🎤', dance: '💃', draw: '🖍️', skate: '⛸️', ski: '⛷️', kite: '🪁', robot: '🤖', insect: '🐞', plant: '🌱',
      // Unit 6 A great week
      football: '⚽', basketball: '🏀', piano: '🎹', computer: '💻', music: '🎵', art: '🎨', park: '🏞️', flower: '🌸', bookmark: '🔖', science: '🔬',
    },
    svg,
  });
})();
