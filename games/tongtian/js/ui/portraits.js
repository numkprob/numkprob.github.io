// ============================================================
// 立ち絵（顔の絵）を SVG で描く（設計書 4.15）
// portrait('xiaoyang', 'smile') のように、人物と表情を渡すと <svg> を返す。
// 後で本格的な絵に差し替えるときは、このファイルだけを直す
// （例：data/portraits/xiaoyang-smile.png があればそれを <img> で返す、など）。
//
// 表情（face）：normal（普通）・smile（笑顔）・laugh（大笑い）・surprise（驚き）・
//               troubled（困り）・think（考え中）・serious（真剣）
// ============================================================

const NS = 'http://www.w3.org/2000/svg';
export const FACES = ['normal', 'smile', 'laugh', 'surprise', 'troubled', 'think', 'serious'];

const LINE = '#2a2321';
const SKIN = '#f7dfca';
const SKIN_SHADE = '#e9c3a9';

// ------------------------------------------------------------
// 人物ごとの見た目（設計書 5.4）
// ------------------------------------------------------------
const LOOKS = {
  // 林晓阳：短めの黒髪、よく笑う、パーカー
  xiaoyang: {
    eye: 'round', iris: '#3d2a1f', hair: '#1f1c24', hairHi: '#3b3644',
    hairBack: 'M50,104 C42,48 70,26 100,26 C130,26 158,48 150,104 Z',
    hairFront: 'M53,96 C50,52 76,28 102,28 C130,28 152,52 147,96 L139,78 L133,94 L123,70 L115,90 L104,66 L94,88 L84,68 L76,92 L68,74 L61,96 Z',
    hairExtra: 'M98,30 C100,16 112,10 122,12 C113,17 108,24 106,32 Z',
    hairShine: 'M70,52 C80,40 96,36 108,38',
    body: (g) => {
      // パーカー（フードと紐）
      g.append(path('M18,240 C22,196 50,176 86,168 L100,182 L114,168 C150,176 178,196 182,240 Z', '#d9653b'));
      g.append(path('M62,176 C68,158 132,158 138,176 C122,190 78,190 62,176 Z', '#b44f2c'));
      g.append(path('M100,182 L100,240', 'none', '#a8482a', 2));
      g.append(path('M91,184 L88,216', 'none', '#fff4e8', 2.5));
      g.append(path('M109,184 L112,216', 'none', '#fff4e8', 2.5));
      g.append(circle(88, 218, 3, '#fff4e8'));
      g.append(circle(112, 218, 3, '#fff4e8'));
    },
  },
  // 苏云：少し長めの髪、色白で物静か、ギターを背負っている
  suyun: {
    eye: 'soft', iris: '#2d4157', hair: '#3a2f2c', hairHi: '#5a4a44',
    hairBack: 'M46,106 C38,48 70,24 100,24 C130,24 162,48 154,106 L156,152 C152,164 140,168 134,160 L138,112 L62,112 L66,160 C60,168 48,164 44,152 Z',
    hairFront: 'M52,102 C48,52 76,28 104,28 C132,28 154,52 148,102 L141,84 C135,74 128,70 120,68 C112,84 96,92 72,94 C84,86 91,77 94,68 C80,75 64,88 57,106 Z',
    hairExtra: 'M55,96 C50,122 52,142 60,158 L69,152 C64,134 64,116 67,100 Z M145,96 C150,122 148,142 140,158 L131,152 C136,134 136,116 133,100 Z',
    hairShine: 'M76,48 C88,38 104,36 116,40',
    skin: '#fae8d8',
    body: (g) => {
      // ギターの頭（右肩の後ろ）
      g.append(path('M146,196 L158,128 L172,130 L162,198 Z', '#6b4a33'));
      g.append(path('M156,128 L160,106 L176,108 L172,130 Z', '#3d2b20'));
      for (const y of [112, 119, 126]) {
        g.append(circle(155, y + 1, 2.2, '#d8c9a8'));
        g.append(circle(177, y + 3, 2.2, '#d8c9a8'));
      }
      // カーディガンと白いシャツ
      g.append(path('M18,240 C22,198 50,178 86,170 L100,186 L114,170 C150,178 178,198 182,240 Z', '#8fb0c7'));
      g.append(path('M86,170 L100,186 L114,170 L112,240 L88,240 Z', '#f4f1ea'));
      // ギターの紐（左肩から右下へ）
      g.append(path('M46,186 L60,178 L150,240 L128,240 Z', '#5b3f2c'));
    },
  },
  // 顾墨：切れ長の目、黒い服、小さな筆と墨
  gumo: {
    eye: 'narrow', iris: '#1c1c22', hair: '#141418', hairHi: '#2c2c34',
    hairBack: 'M50,104 C42,48 72,24 100,24 C130,24 158,48 150,104 L150,128 L140,116 L60,116 L50,128 Z',
    hairFront: 'M53,100 C49,54 74,28 100,28 C128,28 153,52 147,100 L143,84 C140,72 134,64 126,60 C122,76 110,90 84,99 C97,87 103,75 105,63 C91,68 76,79 66,92 L58,102 Z',
    hairShine: 'M72,46 C84,36 100,34 112,36',
    body: (g) => {
      // 立ち襟の黒い上着と、胸の筆
      g.append(path('M18,240 C22,198 50,178 86,168 L114,168 C150,178 178,198 182,240 Z', '#25252b'));
      g.append(path('M84,166 L86,184 L114,184 L116,166 Z', '#33333b'));
      g.append(path('M100,184 L100,240', 'none', '#45454f', 2));
      for (const y of [196, 214, 232]) g.append(path(`M93,${y} L107,${y}`, 'none', '#7d7d88', 2.5));
      g.append(path('M128,206 L146,180', 'none', '#8a6a44', 4));
      g.append(path('M145,182 L152,172', 'none', '#111', 4.5));
      g.append(path('M120,204 L150,204 L150,222 L120,222 Z', '#2d2d34'));
    },
  },
  // 白先生：年齢不詳の女性の学者。まとめ髪に玉のかんざし、交領（襟を前で重ねる服）
  bai: {
    eye: 'calm', iris: '#4b3a2a', hair: '#2b2626', hairHi: '#4a4242',
    hairBack: 'M46,106 C38,48 70,22 100,22 C130,22 162,48 154,106 L160,176 L40,176 Z',
    hairFront: 'M52,106 C48,52 76,30 100,32 C124,30 152,52 148,106 C142,82 128,64 102,52 L100,46 L98,52 C72,64 58,82 52,106 Z',
    hairExtra: 'M54,98 C49,124 51,150 58,172 L67,168 C62,144 62,120 64,102 Z M146,98 C151,124 149,150 142,172 L133,168 C138,144 138,120 136,102 Z',
    hairShine: 'M74,50 C86,40 100,38 110,40',
    bun: true,
    lips: '#c97a72',
    body: (g) => {
      g.append(path('M16,240 C20,198 50,178 84,168 L116,168 C150,178 180,198 184,240 Z', '#efe6d2'));
      // 交領：左右の襟を V 字に重ねる
      g.append(path('M84,168 L120,240 L104,240 L80,176 Z', '#7a5c3a'));
      g.append(path('M116,168 L96,214 L104,222 L122,176 Z', '#8d6b46'));
      g.append(path('M40,240 C46,214 60,200 76,192', 'none', '#d8ccb2', 2));
      g.append(path('M160,240 C154,214 140,200 124,192', 'none', '#d8ccb2', 2));
    },
  },
};

// ------------------------------------------------------------
// SVG の部品
// ------------------------------------------------------------
function el(tag, attrs = {}) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v);
  return e;
}
function path(d, fill = 'none', stroke = LINE, width = 2, extra = {}) {
  return el('path', { d, fill, stroke, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...extra });
}
function circle(cx, cy, r, fill, stroke = 'none') {
  return el('circle', { cx, cy, r, fill, stroke });
}
function group(cls) {
  return el('g', cls ? { class: cls } : {});
}

// ------------------------------------------------------------
// 目・眉・口
// ------------------------------------------------------------
/** 片目。s = -1（向かって左）/ 1（右）。look：黒目の横のずれ */
function eye(g, look, cx, s, face) {
  const cy = 108;
  const { eye: style, iris } = look;
  if (face === 'laugh') {
    // 笑って閉じた目（∩ の形）
    g.append(path(`M${cx - 9},${cy + 2} Q${cx},${cy - 8} ${cx + 9},${cy + 2}`, 'none', LINE, 3));
    return;
  }
  const lx = face === 'think' ? 3 : 0; // 考え中は横を見る
  const tall = face === 'surprise' ? 1.25 : 1;
  const w = { round: 9, soft: 9, narrow: 10, calm: 9 }[style];
  const hgt = { round: 9.5, soft: 8.5, narrow: 6, calm: 7.5 }[style] * tall;
  // 白目
  const lidTop = cy - hgt;
  const tilt = style === 'narrow' ? -3 * s : style === 'soft' ? 1.5 * s : 0; // 目尻の上がり下がり
  const outer = cx + w * s;
  const inner = cx - w * s;
  g.append(path(`M${inner},${cy + 1} Q${cx},${lidTop - 2} ${outer},${cy + tilt} Q${cx},${cy + hgt * 0.9} ${inner},${cy + 1} Z`, '#fff', 'none'));
  // 黒目
  const irisR = face === 'surprise' ? 4.8 : style === 'narrow' ? 5.5 : 6.2;
  const clip = el('clipPath', { id: `clip-${uid}-${s}` });
  clip.append(path(`M${inner},${cy + 1} Q${cx},${lidTop - 2} ${outer},${cy + tilt} Q${cx},${cy + hgt * 0.9} ${inner},${cy + 1} Z`, '#fff', 'none'));
  g.append(clip);
  const ig = el('g', { 'clip-path': `url(#clip-${uid}-${s})` });
  ig.append(el('ellipse', { cx: cx + lx + s * 0.5, cy: cy + 1, rx: irisR, ry: irisR * 1.18, fill: iris }));
  ig.append(el('ellipse', { cx: cx + lx + s * 0.5, cy: cy + 2, rx: irisR * 0.5, ry: irisR * 0.6, fill: '#0d0b0c' }));
  ig.append(circle(cx + lx - 2 + s * 0.5, cy - 2, 1.9, '#fff'));
  g.append(ig);
  // 上まぶた（太い線）と、まつげの先
  const lidW = style === 'calm' || style === 'narrow' ? 3.6 : 3.2;
  let lid = `M${inner - s},${cy + 2} Q${cx},${lidTop - 3} ${outer + s * 2},${cy + tilt - 1}`;
  if (face === 'troubled' || face === 'think') lid = `M${inner - s},${cy + 1} Q${cx},${lidTop - 1} ${outer + s * 2},${cy + tilt}`;
  g.append(path(lid, 'none', LINE, lidW));
  if (style === 'calm' || style === 'soft') g.append(path(`M${outer + s * 2},${cy + tilt - 1} l${s * 4},-3`, 'none', LINE, 2));
  if (style === 'narrow') g.append(path(`M${outer + s * 2},${cy + tilt - 1} l${s * 3},-2`, 'none', LINE, 2.4));
  // 下まぶた（うすく）
  g.append(path(`M${cx - w * 0.5},${cy + hgt * 0.85} Q${cx},${cy + hgt * 0.95} ${cx + w * 0.5},${cy + hgt * 0.85}`, 'none', '#b98f7c', 1.2));
}

function brows(g, look, face) {
  for (const s of [-1, 1]) {
    const cx = 100 + s * 21;
    let inner = 93;
    let outer = 92;
    if (face === 'troubled') { inner = 87; outer = 94; }
    if (face === 'serious') { inner = 96; outer = 89; }
    if (face === 'surprise') { inner = 86; outer = 87; }
    if (face === 'think' && s === 1) { inner = 88; outer = 88; }
    const thick = look.eye === 'narrow' ? 3.4 : look.eye === 'round' ? 3.2 : 2.6;
    g.append(path(`M${cx - s * 9},${inner} Q${cx},${Math.min(inner, outer) - 4} ${cx + s * 10},${outer}`, 'none', look.hair, thick));
  }
}

function mouth(g, look, face) {
  const y = 139;
  const lips = look.lips ?? '#b4635a';
  const shapes = {
    normal: () => g.append(path(`M94,${y} Q100,${y + 2} 106,${y}`, 'none', lips, 2)),
    smile: () => g.append(path(`M91,${y - 1} Q100,${y + 6} 109,${y - 1}`, 'none', lips, 2.2)),
    laugh: () => {
      g.append(path(`M89,${y - 2} Q100,${y - 1} 111,${y - 2} Q108,${y + 11} 100,${y + 11} Q92,${y + 11} 89,${y - 2} Z`, '#7b2f2c', LINE, 1.6));
      g.append(path(`M94,${y + 7} Q100,${y + 4} 106,${y + 7} Q103,${y + 10} 100,${y + 10} Q97,${y + 10} 94,${y + 7} Z`, '#e08a7e', 'none'));
    },
    surprise: () => g.append(el('ellipse', { cx: 100, cy: y + 2, rx: 4, ry: 5, fill: '#7b2f2c', stroke: LINE, 'stroke-width': 1.5 })),
    troubled: () => g.append(path(`M93,${y + 1} Q96,${y - 2} 100,${y + 1} Q104,${y + 3} 107,${y}`, 'none', lips, 2)),
    think: () => g.append(path(`M98,${y + 1} L107,${y - 1}`, 'none', lips, 2)),
    serious: () => g.append(path(`M94,${y + 1} L106,${y + 1}`, 'none', lips, 2.2)),
  };
  const m = group('pt-mouth');
  const before = g;
  g = m;
  (shapes[face] ?? shapes.normal)();
  before.append(m);
  // 話しているときに開く口（CSS で normal の口と入れ替える）
  const open = group('pt-mouth-open');
  open.append(el('ellipse', { cx: 100, cy: y + 2, rx: 5, ry: 3.6, fill: '#7b2f2c', stroke: LINE, 'stroke-width': 1.4 }));
  before.append(open);
}

let uid = 0;

// ------------------------------------------------------------
// 立ち絵
// ------------------------------------------------------------
/**
 * 立ち絵の <svg> を返す。
 * @param {string} id 人物（companions.js の CHARACTERS の ID）
 * @param {string} face 表情
 * @param {{crop?: 'bust'|'head', title?: string}} opts crop：head なら顔だけ（小さな丸い枠用）
 */
export function portrait(id, face = 'normal', { crop = 'bust', title = '' } = {}) {
  uid++;
  const look = LOOKS[id];
  const svg = el('svg', {
    viewBox: crop === 'head' ? '48 34 104 104' : '0 0 200 240',
    class: `portrait portrait--${crop} portrait--${id}`,
    role: title ? 'img' : null,
    'aria-hidden': title ? null : 'true',
    'data-face': face,
  });
  if (title) svg.append(Object.assign(el('title'), { textContent: title }));
  if (!look) {
    // 絵のない人物：シルエット
    svg.append(path('M18,240 C22,196 52,176 100,172 C148,176 178,196 182,240 Z', '#4a4650', 'none'));
    svg.append(el('ellipse', { cx: 100, cy: 104, rx: 44, ry: 52, fill: '#4a4650' }));
    return svg;
  }
  const skin = look.skin ?? SKIN;

  // 後ろ髪・まとめ髪
  if (look.bun) {
    svg.append(circle(100, 24, 19, look.hair, LINE));
    svg.append(path('M70,8 L134,34', 'none', '#7a5c3a', 3));
    svg.append(circle(132, 33, 4.5, '#6fae8f', LINE));
  }
  svg.append(path(look.hairBack, look.hair, LINE, 2));
  // 体
  const body = group('pt-body');
  look.body(body);
  // 首
  body.append(path('M87,140 L86,174 Q100,182 114,174 L113,140 Z', SKIN_SHADE, LINE, 2));
  svg.append(body);
  // 耳と顔
  svg.append(el('ellipse', { cx: 58, cy: 112, rx: 6, ry: 10, fill: skin, stroke: LINE, 'stroke-width': 2 }));
  svg.append(el('ellipse', { cx: 142, cy: 112, rx: 6, ry: 10, fill: skin, stroke: LINE, 'stroke-width': 2 }));
  svg.append(path('M59,96 C59,62 141,62 141,96 L140,121 C137,141 117,157 100,159 C83,157 63,141 60,121 Z', skin, LINE, 2.2));
  // ほお
  if (face === 'smile' || face === 'laugh' || face === 'surprise') {
    svg.append(el('ellipse', { cx: 76, cy: 126, rx: 8, ry: 4, fill: '#f2a8a0', opacity: 0.55 }));
    svg.append(el('ellipse', { cx: 124, cy: 126, rx: 8, ry: 4, fill: '#f2a8a0', opacity: 0.55 }));
  }
  // 目（まばたき用にまとめる）
  const eyes = group('pt-eyes');
  eye(eyes, look, 79, -1, face);
  eye(eyes, look, 121, 1, face);
  svg.append(eyes);
  // 鼻
  svg.append(path('M101,118 L99,126 L102,127', 'none', '#c99a85', 1.6));
  mouth(svg, look, face);
  // 前髪（眉は前髪の上に少し透けて見えるように前に描く）
  svg.append(path(look.hairFront, look.hair, LINE, 2));
  if (look.hairExtra) svg.append(path(look.hairExtra, look.hair, LINE, 2));
  if (look.hairShine) svg.append(path(look.hairShine, 'none', look.hairHi, 4));
  brows(svg, look, face);
  look.accessory?.(svg);
  // 困ったときの汗
  if (face === 'troubled') svg.append(path('M146,78 Q152,88 148,94 Q142,92 146,78 Z', '#bfe3f2', LINE, 1.4));
  return svg;
}

/** 小さな丸い顔（传音・戦闘の仲間の欄など）。絵のない人物は色つきの丸に1字 */
export function faceIcon(id, { face = 'normal', fallback = null, cls = '' } = {}) {
  const wrap = document.createElement('span');
  wrap.className = `face-icon ${cls}`;
  wrap.setAttribute('aria-hidden', 'true');
  if (LOOKS[id]) {
    wrap.append(portrait(id, face, { crop: 'head' }));
  } else if (fallback) {
    wrap.classList.add('face-icon--text');
    wrap.style.setProperty('--c', fallback.color ?? '#888');
    const s = document.createElement('span');
    s.lang = 'zh-CN';
    s.textContent = fallback.avatar ?? '?';
    wrap.append(s);
  }
  return wrap;
}

export const hasPortrait = (id) => !!LOOKS[id];

// 日本から塔に迷い込んだ主人公。仲間と同じ顔・表情の描画を使う。
function traveler(coat, trim, details) {
  return {
    eye: 'round', iris: '#583c29', hair: '#22212c', hairHi: '#484559',
    hairBack: 'M48 107Q35 21 100 22Q165 21 152 107L142 124H58Z',
    hairShine: 'M66 55Q76 40 99 39',
    body(g) {
      g.append(path('M14 240Q23 180 86 164L100 184L114 164Q177 180 186 240Z', coat));
      g.append(path('M67 169L83 161L100 181L117 161L133 169L100 213Z', trim));
      g.append(path('M72 169L100 195L128 169', 'none', '#f6e4be', 3));
    },
    ...details,
  };
}
LOOKS.sora = traveler('#2f6273', '#234154', {
  hairFront: 'M49 100L41 73L50 75L44 43L59 49Q72 21 112 18L108 26L143 23L136 35Q159 55 148 104L130 72L126 92L111 69L96 94L91 72L70 91L72 74Z',
});
LOOKS.ren = traveler('#516950', '#323b2d', {
  eye: 'soft', hair: '#49332d', hairHi: '#835a45',
  hairFront: 'M51 108Q35 19 104 22Q166 27 148 107Q136 79 115 60Q108 83 66 88L87 68Q66 78 51 108Z',
  accessory(g) {
    for (const x of [79, 121]) g.append(el('circle', { cx: x, cy: 110, r: 16, stroke: '#39343a', 'stroke-width': 3, fill: 'none' }));
    g.append(path('M95 108Q100 104 105 108', 'none', '#39343a', 3));
  },
});
LOOKS.kai = traveler('#a64634', '#592c2b', {
  eye: 'narrow', skin: '#e6bb94', hair: '#312729', hairHi: '#65483c',
  hairFront: 'M50 106L39 67L50 68L46 38L63 43L74 18L90 29L112 11L114 26L139 20L135 35L159 44L150 104L134 79L100 70L69 78Z',
  accessory(g) {
    g.append(path('M48 64Q100 49 152 64L150 81Q100 68 50 81Z', '#a73e31'));
    g.append(circle(100, 64, 6, '#f3cf87'));
  },
});
LOOKS.hana = traveler('#b44d58', '#742f46', {
  eye: 'soft', hair: '#312032', hairHi: '#67455c',
  hairBack: 'M30 200Q44 161 42 88Q42 20 100 20Q158 20 158 88Q156 161 170 200L123 174H77Z',
  hairFront: 'M54 151Q15 20 100 20Q185 20 146 151L137 83L112 86L105 65L103 86L70 84L64 75Z',
  accessory(g) {
    for (let i = 0; i < 5; i++) {
      const a = i * 2 * Math.PI / 5;
      g.append(circle(145 + Math.cos(a) * 9, 75 + Math.sin(a) * 9, 7, '#f89a99'));
    }
    g.append(circle(145, 75, 6, '#ffe198'));
  },
});
LOOKS.yui = traveler('#ca8139', '#87412a', {
  hair: '#6b392b', hairHi: '#ad6442',
  hairBack: 'M48 94Q45 19 100 22Q155 19 152 94L161 156Q100 183 39 156Z',
  hairFront: 'M52 150Q19 28 98 22Q173 19 149 151L137 93Q109 80 92 57Q86 78 63 90Z',
  accessory(g) { g.append(path('M48 69L70 77M49 79L67 86', 'none', '#ffdc86', 5)); },
});
LOOKS.rin = traveler('#557885', '#314162', {
  bun: true, eye: 'narrow', hair: '#1f2532', hairHi: '#44516a',
  hairFront: 'M51 105Q30 24 100 26Q168 20 149 110L128 60Q105 91 78 92L99 65Q66 74 51 105Z',
  hairExtra: 'M51 89Q49 144 70 158Q58 119 66 86Z M149 89Q151 144 130 158Q142 119 134 86Z',
  accessory(g) { for (const x of [52, 148]) g.append(circle(x, 130, 5, '#77d5b9', LINE)); },
});
