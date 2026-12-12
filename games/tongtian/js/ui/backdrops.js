// ============================================================
// 背景の絵（SVG。設計書 4.15）
// backdrop('camp') のように名前を渡すと <svg> を返す。
//   towerHall：塔の入口の広間（序章の場面）
//   camp：野営地（焚き火とテント）
// 炎のゆらぎなどの動きは CSS（game.css の .bd-）で付ける。動きを減らす設定では止まる。
// ============================================================

const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent = null) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
}

/** 決まった並びの乱数（星の位置を毎回同じにする） */
function seeded(seed) {
  let x = seed;
  return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
}

function gradient(svg, id, stops, vertical = true) {
  const defs = svg.querySelector('defs') ?? el('defs', {}, svg);
  const g = el(vertical ? 'linearGradient' : 'radialGradient', vertical ? { id, x1: 0, y1: 0, x2: 0, y2: 1 } : { id }, defs);
  stops.forEach(([o, c, a = 1]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, g));
  return `url(#${id})`;
}

// ------------------------------------------------------------
// 塔の入口の広間
// ------------------------------------------------------------
function towerHall(svg) {
  el('rect', { width: 800, height: 450, fill: gradient(svg, 'th-sky', [[0, '#1b1a22'], [0.6, '#2c2830'], [1, '#3a332f']]) }, svg);
  // 上から差す光
  el('path', { d: 'M330,0 L470,0 L560,450 L240,450 Z', fill: gradient(svg, 'th-light', [[0, '#f6e7c1', 0.28], [1, '#f6e7c1', 0]]), class: 'bd-light' }, svg);
  // 奥の壁と、刻まれた字
  el('rect', { x: 120, y: 60, width: 560, height: 250, fill: '#35302f' }, svg);
  const rnd = seeded(7);
  const glyphs = '人大日月山水火木土口目止又井天王立羊';
  for (let i = 0; i < 46; i++) {
    const t = el('text', {
      x: 140 + rnd() * 520, y: 90 + rnd() * 200, 'font-size': 14 + rnd() * 12, fill: '#4c4542',
      'font-family': 'serif', lang: 'zh-CN', opacity: 0.5 + rnd() * 0.4,
    }, svg);
    t.textContent = glyphs[Math.floor(rnd() * glyphs.length)];
  }
  // 床（遠近のある石畳）
  el('path', { d: 'M0,310 L800,310 L800,450 L0,450 Z', fill: '#2a2523' }, svg);
  for (let i = 0; i <= 10; i++) {
    const x = i * 80;
    el('line', { x1: 400 + (x - 400) * 0.45, y1: 310, x2: x * 1.6 - 240, y2: 450, stroke: '#3b3431', 'stroke-width': 2 }, svg);
  }
  for (const y of [330, 360, 400]) el('line', { x1: 0, y1: y, x2: 800, y2: y, stroke: '#3b3431', 'stroke-width': 2 }, svg);
  // 柱
  for (const x of [40, 170, 590, 720]) {
    const w = x < 400 ? (x < 100 ? 70 : 50) : (x > 700 ? 70 : 50);
    el('rect', { x, y: 0, width: w, height: 330, fill: '#433b37' }, svg);
    el('rect', { x: x + w * 0.15, y: 0, width: w * 0.12, height: 330, fill: '#4f4642' }, svg);
    el('rect', { x: x - 6, y: 310, width: w + 12, height: 24, fill: '#3a3330' }, svg);
  }
  // 漂うちり
  const dust = el('g', { class: 'bd-dust' }, svg);
  for (let i = 0; i < 24; i++) el('circle', { cx: 300 + rnd() * 240, cy: 40 + rnd() * 360, r: 1 + rnd() * 1.5, fill: '#f6e7c1', opacity: 0.25 + rnd() * 0.4 }, dust);
}

// ------------------------------------------------------------
// 野営地（夜、焚き火とテント）
// ------------------------------------------------------------
function camp(svg) {
  el('rect', { width: 800, height: 450, fill: gradient(svg, 'cp-sky', [[0, '#0f1426'], [0.55, '#25284a'], [1, '#3b3150']]) }, svg);
  // 星と月
  const rnd = seeded(3);
  const stars = el('g', { class: 'bd-stars' }, svg);
  for (let i = 0; i < 70; i++) el('circle', { cx: rnd() * 800, cy: rnd() * 230, r: 0.6 + rnd() * 1.3, fill: '#fff', opacity: 0.3 + rnd() * 0.6 }, stars);
  el('circle', { cx: 640, cy: 125, r: 26, fill: '#f3ecd2' }, svg);
  el('circle', { cx: 650, cy: 118, r: 23, fill: '#1f2444' }, svg);
  // 遠くの山と塔の影
  el('path', { d: 'M0,280 L90,220 L170,262 L260,200 L360,258 L450,226 L560,270 L650,214 L740,252 L800,236 L800,450 L0,450 Z', fill: '#1d1d33' }, svg);
  el('path', { d: 'M108,262 L108,96 L118,86 L128,96 L128,262 Z', fill: '#16162a' }, svg);
  el('rect', { x: 102, y: 120, width: 32, height: 6, fill: '#16162a' }, svg);
  el('rect', { x: 102, y: 170, width: 32, height: 6, fill: '#16162a' }, svg);
  // 地面
  el('path', { d: 'M0,318 C200,300 600,300 800,318 L800,450 L0,450 Z', fill: '#2b2433' }, svg);
  // 焚き火の明かり（地面を照らす）
  el('ellipse', { cx: 400, cy: 372, rx: 260, ry: 70, fill: gradient(svg, 'cp-glow', [[0, '#ffb463', 0.5], [1, '#ffb463', 0]], false), class: 'bd-glow' }, svg);
  // テント（左・右）
  tent(svg, 150, 330, 1.0, '#7b5a45', '#5d4234');
  tent(svg, 610, 322, 0.85, '#55667a', '#3f4c5c');
  // つるしたランタン
  el('line', { x1: 250, y1: 262, x2: 250, y2: 286, stroke: '#3a2f2a', 'stroke-width': 2 }, svg);
  el('circle', { cx: 250, cy: 292, r: 8, fill: '#ffcf7d', class: 'bd-lantern' }, svg);
  el('line', { x1: 230, y1: 262, x2: 300, y2: 262, stroke: '#3a2f2a', 'stroke-width': 3 }, svg);
  el('line', { x1: 300, y1: 262, x2: 300, y2: 340, stroke: '#3a2f2a', 'stroke-width': 4 }, svg);
  // 丸太の腰かけ
  el('rect', { x: 268, y: 362, width: 70, height: 18, rx: 9, fill: '#5a3e2c' }, svg);
  el('rect', { x: 466, y: 366, width: 74, height: 18, rx: 9, fill: '#5a3e2c' }, svg);
  // 焚き火
  const fire = el('g', {}, svg);
  el('path', { d: 'M368,382 L432,366', stroke: '#4a3326', 'stroke-width': 10, 'stroke-linecap': 'round' }, fire);
  el('path', { d: 'M368,366 L432,382', stroke: '#5a3e2c', 'stroke-width': 10, 'stroke-linecap': 'round' }, fire);
  el('path', { d: 'M400,372 C372,356 380,330 392,312 C394,330 404,330 402,304 C420,322 432,350 400,372 Z', fill: '#ff8a3d', class: 'bd-flame bd-flame--1' }, fire);
  el('path', { d: 'M400,372 C384,360 388,342 396,328 C398,342 406,342 406,326 C416,340 420,358 400,372 Z', fill: '#ffd36b', class: 'bd-flame bd-flame--2' }, fire);
  // 火の粉
  const sparks = el('g', { class: 'bd-sparks' }, svg);
  for (let i = 0; i < 8; i++) el('circle', { cx: 388 + rnd() * 24, cy: 300 - rnd() * 40, r: 1.4, fill: '#ffcf7d', style: `animation-delay:${(i * 0.35).toFixed(2)}s` }, sparks);
}

function tent(svg, x, y, s, c1, c2) {
  const g = el('g', { transform: `translate(${x},${y}) scale(${s})` }, svg);
  el('path', { d: 'M-90,0 L0,-110 L90,0 Z', fill: c1 }, g);
  el('path', { d: 'M0,-110 L90,0 L40,0 Z', fill: c2 }, g);
  el('path', { d: 'M-22,0 L0,-52 L22,0 Z', fill: '#1a1622' }, g);
  el('line', { x1: 0, y1: -110, x2: 0, y2: -124, stroke: '#3a2f2a', 'stroke-width': 3 }, g);
}

const SCENES = { towerHall, camp };
export const BACKDROPS = Object.keys(SCENES);

/** 背景の <svg> を返す（知らない名前なら暗い背景だけ） */
export function backdrop(name, cls = '') {
  const svg = el('svg', { viewBox: '0 0 800 450', preserveAspectRatio: 'xMidYMid slice', class: `backdrop ${cls}`, 'aria-hidden': 'true' });
  (SCENES[name] ?? ((s) => el('rect', { width: 800, height: 450, fill: '#1e1c22' }, s)))(svg);
  return svg;
}
