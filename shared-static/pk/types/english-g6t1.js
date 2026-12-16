// Pictures for the 六年级上册 English games (外研版三起新教材: Unit 1 money, Unit 2 opinions, Unit 3 nature,
// Unit 4 inventions, Unit 5 health, Unit 6 see the world). Loaded after english.js on the g6t1 listen-word and scene pages.
(() => {
  'use strict';
  PK.addPictures({
    emoji: {
      // Unit 1
      money: '💵', 'pocket money': '👛', crayon: '🖍️', smile: '😊', surprised: '😮', robot: '🤖',
      'ice cream': '🍦', toy: '🧸', gift: '🎁', shop: '🏪', king: '🤴',
      // Unit 2
      dinosaur: '🦕', 'fairy tale': '🧚', elephant: '🐘', sweets: '🍬', carrot: '🥕', banana: '🍌', cake: '🍰', mouse: '🐭',
      // Unit 3
      desert: '🏜️', mountain: '⛰️', forest: '🌲', sea: '🌊', island: '🏝️',
      // Unit 4
      wheelchair: '🦽', phone: '📱', umbrella: '☂️', drum: '🥁', string: '🧵', tooth: '🦷', scissors: '✂️', paper: '📄',
      computer: '💻', guitar: '🎸',
      // Unit 5
      fever: '🤒', headache: '🤕', 'runny nose': '🤧', virus: '🦠', medicine: '💊', doctor: '👨‍⚕️', glasses: '👓',
      hospital: '🏥', sleep: '😴', water: '💧',
      // Unit 6
      bridge: '🌉', splash: '💦', camera: '📷', plane: '✈️', map: '🗺️', world: '🌍', suitcase: '🧳', tower: '🗼',
      train: '🚄', ship: '🚢',
    },
    svg: {
      gold: '<path d="M8 46l8-18h32l8 18z" fill="#e8b923"/><path d="M16 28l4-8h24l4 8z" fill="#f6d55c"/><path d="M8 46h48v6H8z" fill="#c9971a"/><path d="M22 34l4-8" stroke="#fff6c8" stroke-width="3" stroke-linecap="round"/>',
      grey: '<path d="M32 6c12 0 26 8 26 24S46 58 30 58 6 48 6 32 20 6 32 6z" fill="#9a9a9a"/>',
      lake: '<path d="M4 30l14-14 10 10 10-12 22 16z" fill="#7fb07f"/><ellipse cx="32" cy="44" rx="28" ry="14" fill="#4a90d9"/><path d="M16 42h10M34 48h12M24 52h8" stroke="#cfe6f7" stroke-width="2.5" stroke-linecap="round"/>',
      river: '<rect x="2" y="2" width="60" height="60" rx="6" fill="#8cc68c"/><path d="M14 2c10 14-8 22 6 34s4 20 10 26h14c-6-8 6-16-6-28S30 14 26 2z" fill="#4a90d9"/><path d="M24 20c2 4 0 8 2 12M30 44c2 4 2 6 4 10" stroke="#cfe6f7" stroke-width="2" fill="none" stroke-linecap="round"/>',
      waterfall: '<path d="M4 6h22v52H4zM38 6h22v52H38z" fill="#8a7a6a"/><path d="M24 6h16v40H24z" fill="#6fb3e8"/><path d="M28 10v32M34 10v32" stroke="#e8f4fd" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="32" cy="50" rx="18" ry="7" fill="#4a90d9"/><path d="M20 46c4-4 8 0 12-3s8 1 12-1" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
      grassland: '<rect x="2" y="2" width="60" height="30" fill="#cfe6f7"/><circle cx="50" cy="12" r="6" fill="#f6cf2f"/><path d="M2 32c16-6 44-6 60 0v30H2z" fill="#6cbf5a"/><path d="M10 50l2-6 2 6M24 42l2-6 2 6M40 52l2-6 2 6M52 44l2-6 2 6" stroke="#3f8f3a" stroke-width="2" fill="none" stroke-linecap="round"/>',
      plateau: '<rect x="2" y="2" width="60" height="60" rx="6" fill="#cfe6f7"/><path d="M2 54l14-26h34l12 26z" fill="#b08a5a"/><path d="M16 28h34l-3 6H19z" fill="#e8e2d0"/><path d="M2 54h60v8H2z" fill="#8cc68c"/>',
      glue: '<rect x="20" y="22" width="24" height="36" rx="5" fill="#f2f2f2" stroke="#7a8590" stroke-width="2"/><rect x="20" y="34" width="24" height="12" fill="#f5922f"/><path d="M26 22l3-10h6l3 10z" fill="#e2463f"/><rect x="30" y="4" width="4" height="9" rx="2" fill="#e2463f"/>',
      fan: '<path d="M32 54L6 24a36 36 0 0 1 52 0z" fill="#e07a6a"/><path d="M32 54L14 17M32 54L23 12M32 54V10M32 54L41 12M32 54L50 17" stroke="#9a3f33" stroke-width="2"/><path d="M6 24a36 36 0 0 1 52 0" fill="none" stroke="#9a3f33" stroke-width="2"/><circle cx="32" cy="54" r="4" fill="#6b4a2c"/>',
      cloth: '<path d="M8 18c8-6 16 2 24-4s16 2 24-2v36c-8 4-16-4-24 2s-16-2-24 4z" fill="#6f95c9"/><path d="M8 30c8-6 16 2 24-4s16 2 24-2M8 42c8-6 16 2 24-4s16 2 24-2" stroke="#cfe0f5" stroke-width="3" fill="none"/>',
      'bird feeder': '<path d="M32 2v10" stroke="#6b4a2c" stroke-width="2"/><path d="M18 18l14-6 14 6z" fill="#b98a5a"/><rect x="22" y="18" width="20" height="30" rx="4" fill="#cfe6f7" stroke="#6b8bb5" stroke-width="2"/><path d="M22 36h20v12H22z" fill="#d9a45a"/><path d="M14 50h36v4H14z" fill="#b98a5a"/><path d="M50 40c4-4 10-3 10 2s-6 6-10 4l-4 2 2-4c-2-2 0-3 2-4z" fill="#e2463f"/><circle cx="56" cy="41" r="1" fill="#222"/>',
      toothache: '<path d="M18 12c6-4 10 0 14 0s8-4 14 0c6 4 4 16 0 24l-4 18c-1 4-6 4-6 0l-2-12c0-3-4-3-4 0l-2 12c0 4-5 4-6 0l-4-18c-4-8-6-20 0-24z" fill="#ffffff" stroke="#7a8590" stroke-width="2.5"/><path d="M4 18l8 4M4 30h8M60 18l-8 4M60 30h-8" stroke="#e2463f" stroke-width="3" stroke-linecap="round"/>',
      blackboard: '<rect x="4" y="8" width="56" height="38" rx="2" fill="#2f5d3a" stroke="#9a6f45" stroke-width="4"/><path d="M12 20h20M12 28h30M12 36h14" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/><path d="M18 46l-6 14M46 46l6 14" stroke="#9a6f45" stroke-width="3"/><rect x="40" y="40" width="10" height="3" fill="#fff"/>',
    },
  });
})();
