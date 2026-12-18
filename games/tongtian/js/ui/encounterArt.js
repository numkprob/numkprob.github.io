// 探索用の小さな舞台。固定の図形だけから組み立て、設問・正答・セーブの文字列は絵に埋め込まない。
import { portrait } from './portraits.js';

const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const at = (x, y, shape, scale = 1, angle = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${shape}</g>`;
const stroke = (d, color, width = 2) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
const shape = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const box = (x, y, w, h, color, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}"/>`;
const oval = (x, y, rx, ry, color) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${color}"/>`;
const ink = (x, y, label, size, color = '#34251f') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-family="KaiTi,serif" text-anchor="middle" font-weight="bold" fill="${color}" lang="zh-CN">${label}</text>`;
const gold = '#efbe71', dark = '#1d1820', jade = 'url(#jade)', stone = 'url(#stone)', paper = 'url(#paper)';
const glow = (x, y, r) => oval(x, y, r, r, 'url(#glow)');
const shadow = (x, y, w) => oval(x, y, w, w / 6, '#160e1688');
const actor = '<g id="actor"/>';
const lantern = stroke('M0 -55V27', dark, 3) + glow(0, 2, 55) + oval(0, 0, 13, 17, '#b33723') +
  oval(0, 0, 9, 17, '#ff8238') + oval(-1, 0, 5, 16, '#ffd576') +
  box(-9, -18, 18, 4, dark) + box(-9, 14, 18, 4, dark) + box(-2, 19, 4, 10, gold);
const leaf = shape('M0 0Q6 -17 29 -19Q18 1 0 0', '#749d76');
const grove = repeat(7, i => at(i * 58 - 6, 0, box(0, -20, 5, 170, '#193e37') +
  repeat(4, n => at(2, n * 27, leaf, .7, n % 2 ? 25 : -112)), 1, i % 2 ? 8 : -5));
const hall = repeat(5, i => box(i * 86, -5, 19, 118, '#271d25') +
  box(i * 86 + 2, 0, 3, 102, '#785042') + box(i * 86 - 2, 76, 23, 4, '#a76d41')) +
  stroke('M0 14H360M0 21H360', '#634233', 4);
const stairs = repeat(4, i => box(0, 83 + i * 17, 360, 17, '#403139') + box(0, 83 + i * 17, 360, 4, '#725446') +
  stroke('M' + (46 + 67 * i) + ' ' + (84 + i * 17) + 'l-5 10 9 5', dark));
const counter = box(0, 94, 360, 56, 'url(#wood)') + stroke('M0 95H360M0 127H360', '#b47b4c') +
  stroke('M0 113H360M0 134H360M78 96L61 146M253 96L273 144', '#502e25');
const canopy = repeat(12, i => at(i * 30, 0,
  shape('M0 0H30V20Q15 36 0 20Z', i % 2 ? '#dca55d' : '#b84630') + box(0, 2, 30, 4, '#773528'))) +
  at(22, 44, lantern, .75) + at(338, 44, lantern, .75);
const engraving = stroke('M-17 -16L-9 -8L-18 6M-13 -1L-6 7M-1 -17V15M-6 -9H6M10 -11L19 -16V8L11 14M9 -4H18', '#6b4830', 1.7);
const bone = shape('M-25 -45L-8 -39 6 -48 30 -40 23 -11 28 12 19 41 1 35 -16 43 -33 18 -25 -4 -34 -30Z', paper) +
  stroke('M-32 -28L-21 -20 -26 -15M19 40L10 24 18 18', '#976445') +
  at(0, -11, engraving) + at(-3, 15, engraving, .67, 9);
const shell = shadow(0, 18, 39) + oval(0, 2, 38, 22, '#432c21') + oval(0, 0, 37, 20, paper) +
  stroke('M-35 1H35M-18 -17L-10 -1 -16 17M17 -17L10 0 16 17M-25 -13L-19 -7 -24 0 -20 9M26 9L20 4 28 -6', '#805737', 1.6) +
  oval(0, -8, 3, 2, '#5f402b') + oval(0, 9, 3, 2, '#5f402b');
const mask = [-1, 1].map(d => `<g transform="scale(${d} 1)">` +
  shape('M3 -8L20 -31 54 -31 54 -13 39 -13 39 -21 30 -21 30 -4 48 7 42 21 11 18Z', '#142e30') +
  stroke('M4 -6L21 -31H54V-13H39V-21H29M8 24L42 29 54 12', '#c39254', 3) +
  oval(22, 4, 13, 9, '#ac7843') + oval(22, 4, 7, 7, '#ffe38a') + oval(22, 4, 3, 6, dark) + '</g>').join('');
const vessel = shadow(0, 37, 42) + [-29, 29].map(x => box(x - 4, 10, 8, 28, jade) +
  box(x - 6, -36, 12, 22, jade, 3) + box(x - 3, -33, 6, 13, dark)).join('') +
  shape('M-41 -18Q-37 31 0 26Q37 31 41 -18Z', jade) +
  oval(0, -18, 42, 10, '#c4a266') + oval(0, -18, 38, 7, '#102932') +
  at(0, 6, mask, .48);
const statue = shadow(0, 33, 33) + box(-27, 22, 54, 13, stone, 2) +
  shape('M-22 22L-17 -1 -8 -8H8L17 -1 22 22Z', stone) + oval(0, -16, 13, 15, stone) +
  box(-16, -31, 32, 7, '#626769', 2) + stroke('M-9 -16H-3M3 -16H9M-10 -5L4 9 -6 21M9 -5L0 4', '#555553');
const sack = shadow(0, 23, 34) + shape('M-9 -16L-18 -29Q0 -22 18 -29L9 -16C46 10 24 25 0 24C-24 25 -46 10 -9 -16', paper) +
  stroke('M-12 -15H12M0 -15L16 0M0 -15L-7 2', '#99382a', 4);
const apple = oval(0, 1, 11, 10, '#c4442d') + oval(-4, -3, 3, 2, '#ffa766') +
  stroke('M1 -5L-1 -13', '#48211b') + at(0, -9, leaf, .4);
const rods = repeat(8, i => box(-29, i * 4 - 16, 58, 3, i % 2 ? gold : '#c48a4a', 1)) +
  stroke('M-15 -18V16M15 -18V16', '#af392d', 5);
const bell = stroke('M-12 -44V-57H12V-44', '#8c8c68', 6) +
  shape('M-43 41Q-32 30 -32 -28Q0 -60 32 -28Q32 30 43 41L0 28Z', jade) +
  at(0, -3, mask, .53) + stroke('M-35 23L0 13 35 23M-31 -22H31', gold) +
  repeat(5, i => oval(i * 12 - 24, -28, 3, 3, '#c49860'));
const plaque = box(-63, -25, 126, 50, '#34272a', 4) + box(-59, -21, 118, 42, '#98623b') + box(-56, -18, 112, 36, '#472623');
const door = box(-72, -65, 144, 137, '#51342d') + box(-65, -62, 130, 137, jade) +
  stroke('M0 -60V68M-58 -57V69M58 -57V69', '#192a26', 3) + mask;
const three = (object, scale = .8) => repeat(3, i => at(81 + i * 99, 106, object, scale));
const light = (x, y) => glow(x, y, 115) + repeat(13, n => oval(x + (n * 43 % 153) - 71, y + (n * 19 % 92) - 44, 1, 1, '#ffe8b2'));
const gate = hall + stairs + at(223, 68, door, 1.1);
const paperRoll = shape('M94 91L260 98 308 136 118 130Z', paper) +
  stroke('M101 90L122 132M258 97L306 134', '#ac6041', 6);
const brush = stroke('M0 -50V0', '#42261b', 7) + stroke('M0 -46V-12', gold, 3) +
  shape('M-4 0Q-6 7 1 17Q6 7 4 0', '#19171b');
const reachingHand = (sleeve) =>
  shape('M-94 14L-34 -9 -23 8 -66 28Z', sleeve) +
  stroke('M-37 -8L-26 10', gold, 3) +
  shape('M-30 -5Q-16 -12 -6 -9L13 -7Q19 -5 13 -2L-4 -2 2 5Q1 10 -10 10L-25 6Z', '#eab58a') +
  stroke('M-9 2L-3 5M-15 4L-9 8', '#a96f55', 1.2);
const mouth = oval(0, 0, 54, 34, '#160d1b') +
  shape('M-48 -7Q0 -37 48 -7Q0 51 -48 -7', '#822837') +
  repeat(7, i => at(-37 + i * 12.3, -17 + (i - 3) ** 2, shape('M-5 0L0 12 5 0', '#ffe5b3')));
const glyphs = ['你', '们', '看', '！'];
const tablet = box(-46, -30, 92, 65, stone, 9) + box(-52, 27, 104, 9, '#545450') +
  stroke('M-35 -18H35V19H-35Z', '#686158') + engraving;
const mark = box(-29, -18, 58, 36, stone, 8) + stroke('M-21 -11H21M-21 11H21', '#6d6661');
const molds = ['亻', '也'].map((letter, i) => at(141 + i * 78, 54, box(-33, -33, 66, 66, jade, 7) +
  box(-28, -28, 56, 56, '#183432', 4) + ink(0, 16, letter, 42, gold))).join('');
const bronzePiece = shape('M-19 -9L13 -14 23 6 5 18 -21 10Z', jade) +
  stroke('M-14 -6L9 -10 19 4', gold);
const scenes = {
  r03: [hall + stairs + light(225, 70) + actor +
    at(224, 69, box(-61, -28, 122, 56, jade, 14) + box(-55, -22, 110, 44, '#183737', 10) +
      ink(3, 9, '加油！', 24, '#ffe5a7') + oval(-60, 0, 4, 4, gold) + stroke('M61 0Q80 18 64 38L68 56', '#be5930', 4) +
      oval(64, 38, 5, 6, gold), 1, -6) +
    stroke('M151 42L139 35M153 55L136 54M292 52L308 42M295 64L311 65', gold, 3), 'xiaoyang', 'smile'],
  r12: [hall + stairs + light(221, 63) + at(221, 74, bell, 1.25) +
    repeat(3, i => stroke('M' + (159 - i * 9) + ' 35q-24 38 0 72M' + (283 + i * 9) + ' 35q24 38 0 72', '#ffcd7a99')) +
    actor, 'xiaoyang', 'troubled'],
  'a2-r02': [grove + stairs + box(191, 0, 67, 105, jade) + light(218, 74) +
    shadow(215, 125, 43) + at(224, 72, bone, 1.35, 7) + actor, 'xiaoyang', 'think'],
  'a2-r07': [grove + light(174, 53) + counter + repeat(4, i => at(64, 108 - i * 9, shell, .97, -6)) +
    at(186, 73, shell, 1.85, -15) + at(306, 102, shell, .93, 17) +
    at(137, 101, reachingHand('#324e4a'), 1.18, -20) +
    at(227, 40, stroke('M0 0L45 -57', '#492422', 8) + glow(0, 0, 34) + oval(0, 0, 5, 6, '#ffae3a'))],
  'a3-r02': [gate + light(189, 119) + actor + at(313, 58, lantern, .88), 'suyun', 'surprise'],
  'a3-r06': [hall + light(122, 55) + at(285, 42, lantern) + at(8, -10, actor, .78, 4) + at(0, 12, counter) + paperRoll +
    repeat(3, i => at(153 + i * 35, 114, engraving, .64, -13)) +
    shape('M64 103Q65 88 77 86L120 63 132 81 93 109Q68 116 64 103Z', '#252632') +
    shape('M117 69L133 57 148 59 147 72 128 80Z', '#edb68c') +
    at(158, 95, brush, 1.2, -30) + stroke('M139 62L147 64M140 67L148 69M139 72L148 73', '#ffd6ae', 4) + oval(309, 111, 24, 11, dark) +
    oval(309, 108, 19, 6, '#0d1013'), 'gumo', 'serious'],
  'a3-r08': [hall + light(190, 62) + counter + shadow(93, 126, 38) + at(88, 78, bone, 1.1, -16) + at(226, 78, vessel, 1.5) +
    at(226, 51, engraving.replace('#6b4830', '#ffca77'), .49) + at(313, 39, lantern, .72) +
    at(204, 53, reachingHand('#292b40'), 1.2, 161)],
  'a4-r02': [hall + counter + canopy + actor + at(218, 49, plaque + ink(0, 7, '殷墟市场', 22, gold)) +
    repeat(7, i => at(160 + i * 22, 104 + (i % 2) * 7, apple, 1.1)) +
    box(145, 112, 176, 13, '#ab6e44', 3), 'xiaoyang', 'smile'],
  'a4-r07': [hall + canopy + counter + at(81, 78, rods, 1.45, -26) + at(273, 87, rods, 1.38, 19) +
    at(181, 86, box(-44, -46, 88, 89, paper, 5) +
      stroke('M-32 -20H-6M-32 0H-6M-32 20H-6M5 0H33M19 -22V22', '#a44427', 5)) +
    at(241, 103, reachingHand('#70453d'), 1.34, 167)],
  'a4-r14': [hall + counter + canopy + actor + glow(213, 76, 90) +
    shape('M360 25Q246 12 213 84Q302 89 286 145H360', '#17111e') + at(277, 75, mouth, 1.25, -9) +
    glyphs.map((letter, i) => at(116 + i * 32, 96 - Math.sin(i) * 22, ink(0, 6, letter, 22, '#ffe692'), 1 - i / 12, i * 13 - 15)).join(''),
    'xiaoyang', 'surprise'],
  'a5-r02': [gate + at(223, 109, mouth, .86) + light(112, 19) + actor, 'gumo', 'troubled'],
  p01: [hall + light(180, 33) + stairs + at(180, 38, bone, .96, 87) + three(statue, .91)],
  'a2-p02': [grove + light(179, 46) + counter + at(180, 49, tablet) + three(shell, .99)],
  'a3-p03': [hall + light(181, 44) + counter + molds + three(bronzePiece)],
  'a4-p04': [hall + canopy + counter + at(180, 53, plaque + ink(0, 8, '苹果', 22, gold), .88) +
    at(45, 95, apple, 1.2) + at(308, 88, apple, 1.3) + at(329, 98, apple) + three(sack, .92)],
  'a4-p05': [hall + stairs + stroke('M139 37L180 9 221 37', '#b89767', 3) +
    at(180, 53, plaque + ink(0, 10, '家', 30, gold), .89) + three(mark, 1.08)],
  'a5-p06': [hall + stairs + light(180, 39) + at(180, 40, tablet, .9) +
    at(52, 43, lantern) + at(308, 43, lantern) + three(vessel, .83)],
};
const puzzleProps = {
  p01: ['骨の看板', statue],
  'a2-p02': ['石碑', shell],
  'a3-p03': ['鋳型の文字', bronzePiece],
  'a4-p04': ['値札', sack],
  'a4-p05': ['木の札', mark],
  'a5-p06': ['祭壇の碑', vessel],
};
export function puzzlePromptLabel(id) {
  return puzzleProps[id]?.[0];
}

export function puzzleChoiceArt(id) {
  const prop = puzzleProps[id]?.[1];
  if (!prop) return null;
  // どの選択肢も同じ形・色で描く。読める文字はボタン側に置く。
  const template = document.createElement('template');
  const colors = { jade: '#6a8b79', stone: '#aca99a', paper: '#dfbb7c' };
  const art = prop.replace(/url\(#(jade|stone|paper)\)/g, (_, color) => colors[color]);
  template.innerHTML = `<svg class="puzzle__prop" viewBox="-44 -39 88 80" aria-hidden="true">${art}</svg>`;
  return template.content.firstElementChild;
}
const palette = {
  a1: ['#171423', '#955433'], a2: ['#103137', '#699d79'], a3: ['#242029', '#b5613d'],
  a4: ['#6a252a', '#db9548'], a5: ['#141226', '#5d456d'],
};
let serial = 0;

// SVGには固定の線と色だけを使用。説明文はDOM属性として付ける。
export const illustratedIds = Object.keys(scenes);

export function encounterArt(o) {
  const scene = Object.hasOwn(scenes, o.id) && scenes[o.id];
  if (!scene) return null;
  const [drawing, who, face] = scene;
  const [top, bottom] = palette[o.id.slice(0, 2)] ?? palette.a1;
  const prefix = 'illustration' + (++serial) + '-';
  const gradient = (id, colors) => `<linearGradient id="${prefix}${id}" x2="0" y2="1">` +
    colors.map((color, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${color}"/>`).join('') + '</linearGradient>';
  const defs = gradient('sky', [top, bottom]) + gradient('jade', ['#bdac68', '#658c7c', '#305c5b', '#1e3939']) +
    gradient('paper', ['#fff0bc', '#dbb471', '#a97545']) + gradient('stone', ['#ded7bc', '#9f9989', '#716f6b']) +
    gradient('wood', ['#985c38', '#3a2020']) +
    `<radialGradient id="${prefix}glow"><stop stop-color="#ffca63" stop-opacity=".68"/><stop offset="1" stop-color="#ffc667" stop-opacity="0"/></radialGradient>`;
  const template = document.createElement('template');
  const art = box(0, 0, 360, 144, 'url(#sky)') + drawing;
  template.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 144" class="encounter-art" role="img"><defs>${defs}</defs>${art.replaceAll('url(#', 'url(#' + prefix)}</svg>`;
  const svg = template.content.firstElementChild;
  svg.setAttribute('aria-label', o.text || o.name);
  if (who) {
    const person = portrait(who, face);
    for (const [key, value] of Object.entries({ x: -5, y: 1, width: 145, height: 174 })) person.setAttribute(key, value);
    svg.querySelector('#actor').replaceWith(person);
  }
  return svg;
}
