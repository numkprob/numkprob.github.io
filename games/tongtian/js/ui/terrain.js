// 第1層の地形だけを先に描く。視界・通行判定・人物・調べられる物は探索画面が扱う。
import { tileAt, isWall, width, height } from '../systems/explore.js';

const styles = {
  // 闇、床、石の上面、石の側面、縁、明るい装飾
  a1: ['#100e13', '#383034', '#65534b', '#493836', '#91715a', '#f2bf73'],
  a2: ['#061818', '#24443b', '#386454', '#1d3934', '#668a67', '#b4d883'],
  a3: ['#110f11', '#373135', '#46605c', '#293c3e', '#9c7250', '#f39b43'],
  a4: ['#1e1013', '#583a2d', '#904236', '#52242a', '#b87643', '#ffcc70'],
  a5: ['#0c0b19', '#322744', '#554262', '#251e38', '#8f7181', '#e9bd71'],
};

export function createTerrain(area, size) {
  const { id } = area;
  const [dark, floor, wall, side, trim, gold] = styles[id] ?? styles.a1;
  const sheet = document.createElement('canvas');
  sheet.width = width(area) * size;
  sheet.height = height(area) * size;
  const c = sheet.getContext('2d');
  c.scale(size / 40, size / 40);
  const rect = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  function oval(color, x, y, rx, ry, angle = 0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    c.fill();
  }
  function line(color, weight, ...points) {
    c.strokeStyle = color;
    c.lineWidth = weight;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }
  function glow(color, x, y, radius) {
    const light = c.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, 'transparent');
    rect(light, x - radius, y - radius, radius * 2, radius * 2);
  }
  function lantern() {
    line('#352323', 2, 20, 0, 20, 36);
    glow('#ff952b9c', 20, 22, 21);
    oval('#a02920', 20, 21, 10, 11);
    oval('#f3692c', 20, 20, 8, 10);
    oval('#ffd877', 20, 20, 4, 9);
    for (const y of [9, 30]) rect('#522721', 14, y, 12, 3);
    rect(gold, 19, 33, 2, 5);
  }
  function lotus(x, y) {
    oval('#33695a', x, y + 3, 10, 5);
    for (const a of [-1, -.5, 0, .5, 1]) oval('#f0afaf', x + a * 5, y, 2.6, 5.5, a);
    oval('#ffdf8e', x, y + 2, 3, 2);
  }
  function basin(r) {
    if (id === 'a3') {
      rect('#772d1d', 0, 0, 40, 40);
      glow('#ff9028', 20, 21, 32);
      for (let i = 0; i < 3; i++) {
        const h = 6 + i * 12;
        line('#ffcb63', 1.6, 0, h, 8, h + 2, 16, h - 2, 24, h + (r % 5), 40, h);
        oval('#67231d', 5 + (r >> (i * 3) & 27), h + 3, 4, 1.5);
      }
    } else {
      rect('#153849', 0, 0, 40, 40);
      for (let i = 0; i < 3; i++) {
        const h = 7 + i * 12;
        line('#428787', 1, 0, h, 8, h - 2, 25, h + 1, 40, h);
      }
      if (r % 3 !== 1) lotus(16 + r % 9, 19);
    }
  }
  function masonry(x, y, r) {
    const edge = !isWall(tileAt(area, x, y + 1));
    rect(side, 0, 0, 40, 40);
    rect(wall, 1, 1, 38, edge ? 21 : 37);
    rect(trim, 1, 1, 38, 2);
    rect(dark, 0, 37, 40, 3);
    if (id === 'a1') {
      line(side, 2, 0, 19, 40, 19);
      if (edge && x % 3 === 0) {
        rect('#342119', 18, 20, 4, 15);
        glow('#ed933ba0', 20, 15, 19);
        oval('#e56727', 20, 14, 5, 10, .3);
        oval('#ffe496', 20, 17, 3, 6);
        rect('#a67c52', 13, 22, 14, 4);
      }
      else {
        const dx = 8 + (r % 19);
        line('#cba07180', 1.5, dx, 6, dx + 4, 11, dx, 16, dx - 4, 11, dx, 6);
      }
    } else if (id === 'a2') {
      for (let k = 0; k < 5; k++) {
        const dx = 5 + (r >> (k * 3) & 29);
        oval(k % 2 ? '#488558' : '#83a55f', dx, 5 + k * 3, 3, 6, k % 2 ? -.8 : .8);
      }
      if (r % 4 === 1) lotus(18, 15);
      if (edge) line('#769756', 1, 6, 9, 9, 23, 6, 30, 7, 35);
    } else if (id === 'a3') {
      rect(side, 4, 5, 32, 14);
      for (let i = 7; i < 35; i += 6) rect(edge ? '#df7236' : trim, i, 7, 2, 10);
      for (const dx of [5, 35]) oval('#dbac71', dx, 26, 2, 2);
      if (edge) glow('#ff773141', 20, 12, 26);
    } else if (id === 'a4') {
      for (let dx = 0; dx < 40; dx += 8) {
        rect('#592b27', dx, 4, 2, 14);
        oval('#c35435', dx + 4, 18, 4, 3);
      }
      rect(trim, 0, 21, 40, 2);
      const stall = area.objects.find(o => o.type === 'shop' && o.x === x && o.y === y + 1);
      if (stall) {
        rect(gold, 5, 3, 30, 33);
        rect('#482323', 7, 5, 26, 29);
        const cream = '#ffe5a4';
        if (stall.goods.includes('tea')) {
          for (const x of [17, 23]) line(cream, 1.5, x, 15, x - 1, 12, x + 1, 9);
          oval(cream, 20, 21, 9, 6);
          rect(cream, 11, 18, 18, 4);
          rect(cream, 15, 26, 10, 2);
        } else {
          line(gold, 4, 16, 23, 28, 9);
          line('#130e0c', 5, 16, 22, 19, 19);
          oval(cream, 14, 25, 3, 5, .7);
          line(cream, 2, 14, 26, 10, 29);
        }
      } else if (edge && x % 3 === 1) lantern();
    } else {
      // 青銅の柱と左右対称の獣面
      rect('#253e42', 4, 4, 32, 30);
      for (const dir of [-1, 1]) {
        c.save(); c.translate(20, 0); c.scale(dir, 1);
        line('#ac8a5d', 2, 1, 29, 1, 16, 12, 9, 12, 14, 9, 14);
        line('#64958a', 2, 4, 25, 13, 25, 13, 19);
        oval(edge ? '#ffcc62' : '#98ab8e', 7, 19, 3, 2);
        c.restore();
      }
      rect(trim, 2, 32, 36, 2);
    }
  }
  function ground(x, y, ch, r) {
    rect(floor, 0, 0, 40, 40);
    rect('#0003', 0, 0, 40, 1);
    rect('#0003', 0, 0, 1, 40);
    if (id === 'a2') {
      oval('#142f2b', 20, 22, 17, 13);
      oval(ch === '.' ? '#547165' : '#405e50', 20, 20, 17, 13, (r % 5 - 2) / 10);
      oval('#517461', 16, 17, 10, 5);
      if (r % 3 === 1) oval('#a0bb62', 6, 32, 2, 5, .9);
      if (r % 7 === 0) {
        for (const a of [-.9, 0, .9]) oval('#e4a8a6', 28 + 4 * a, 27, 2, 4, a);
        oval('#ffe2a0', 28, 29, 2, 1.5);
      }
    } else if (id === 'a3') {
      for (const i of [4, 36]) for (const j of [4, 36]) oval('#806952', i, j, 1.4, 1.4);
      if (y === 11 || y === 10 || x === 11) {
        c.save();
        if (y === 11 && x !== 11) { c.translate(40, 0); c.rotate(Math.PI / 2); }
        for (const i of [7, 33]) rect('#947043', i, 0, 2, 40);
        for (let j = 5; j < 40; j += 8) rect('#191d22', 11, j, 18, 3);
        c.restore();
      }
      for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        if (tileAt(area, x + dx, y + dy) === '~') glow('#ef7e335c', 20 + dx * 20, 20 + dy * 20, 25);
      }
    } else if (id === 'a4') {
      for (let j = 1; j < 40; j += 10) {
        rect('#331c1a70', 0, j, 40, 1);
        rect('#cc966326', (r + j) % 15, j + 3, 22, 1);
      }
      if (x === 12 || (y === 16 && x >= 4 && x <= 20)) {
        c.save();
        if (x !== 12) { c.translate(40, 0); c.rotate(Math.PI / 2); }
        rect('#8e392d', 3, 0, 34, 40);
        for (const dx of [6, 32]) rect('#e1a35b', dx, 0, 2, 40);
        line('#c57542', 1, 20, 11, 27, 20, 20, 29, 13, 20, 20, 11);
        c.restore();
      }
    } else if (id === 'a5') {
      if (x === 10) {
        rect('#70263e', 0, 0, 40, 40);
        for (const i of [2, 36]) rect('#be9252', i, 0, 2, 40);
        line('#ad5560', 2, 7, 24, 20, 12, 33, 24);
      } else if ((x === 5 || x === 15) && y >= 9 && y <= 14) {
        rect('#25605a', 4, 0, 32, 40);
        for (const i of [6, 32]) rect('#bdaf70', i, 0, 2, 40);
      } else {
        line('#5d4463', 1, 20, 1, 39, 20, 20, 39, 1, 20, 20, 1);
        oval('#7b596d', 20, 20, 2, 2);
      }
    } else if (ch === ':') {
      c.save(); c.translate(12 + r % 15, 10 + (r >> 5 & 15)); c.rotate(r % 6);
      rect('#b1a183', -6, -3, 12, 6);
      line('#654f40', 1, -3, -2, 0, 2, 2, -2); c.restore();
    } else if (r % 4 === 0) line('#251f22', 1, 0, 12, 8, 16, 4, 23, 15, 27);
    if (tileAt(area, x, y - 1) === '#') rect('#0003', 0, 0, 40, 4);
  }
  for (let y = 0; y < height(area); y++) {
    for (let x = 0; x < width(area); x++) {
      const ch = tileAt(area, x, y);
      if (ch === ' ') continue;
      const r = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      c.save();
      c.translate(x * 40, y * 40);
      c.beginPath(); c.rect(0, 0, 40, 40); c.clip();
      if (ch === '#') masonry(x, y, r);
      else if (ch === '~') basin(r);
      else ground(x, y, ch, r);
      c.restore();
    }
  }
  // 祭殿の敷石に、中央の参道を挟む一対の目を象嵌する。
  if (id === 'a5') {
    for (const direction of [-1, 1]) {
      c.save(); c.translate(10.5 * 40, 6.5 * 40); c.scale(direction, 1);
      line('#94634d', 5, 23, -61, 58, -86, 132, -86, 132, -51, 105, -51, 105, -66, 154, -66, 154, -24, 129, -24);
      line('#bc935f', 2, 25, -40, 57, -66, 95, -66, 85, -55);
      line('#619284', 4, 26, 42, 68, 72, 115, 72, 115, 48, 149, 48, 149, 20);
      line('#96664d', 3, 46, 0, 66, -26, 108, -26, 128, 0, 108, 26, 66, 26, 46, 0);
      oval('#1b212b', 87, 0, 31, 18);
      oval('#916744', 87, 0, 15, 15);
      oval('#edbd69', 87, 0, 10, 10);
      oval('#302031', 87, 0, 4, 9);
      for (const dx of [32, 54]) line('#af815b', 3, dx, 21, dx, 35, dx + 9, 40);
      c.restore();
    }
  }
  return {
    dark,
    draw(ctx, x, y, px, py) {
      ctx.drawImage(sheet, x * size, y * size, size, size, Math.round(px), Math.round(py), size, size);
    },
  };
}
