// 群島の共通画布。座標は水面中央 (160, 157) を基準にした斜め俯瞰。
const group = (x, y, scale, body) => `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const oval = (x, y, rx, ry, fill) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const line = (d, color, width = 2) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const shadow = oval(12, 0, 45, 9, '#20393755');
const tree = (x, y, s, bloom = false) => group(x, y, s,
  oval(8, 0, 22, 5, '#25423c66') + line('M0 0l3-37M2-13l-12-12', '#663e31', 5) +
  [[5,-45],[-11,-32],[14,-29]].map(([a,b]) =>
    oval(a,b,18,14,bloom ? '#b95159' : '#165957') + oval(a-3,b-5,16,11,bloom ? '#f79c93' : '#429773') +
    oval(a-7,b-10,10,5,bloom ? '#ffdbb2' : '#a5c96e')).join(''));
const roof = color => path('M-62-46Q-40-43-26-68L23-75Q38-58 60-58L32-40-39-34Z','#482c29') +
  path('M-62-49Q-40-46-26-71L23-78Q38-61 60-61L32-45-39-39Z',color) +
  path('M23-78Q38-61 60-61L32-45 8-57Z','#132b4055') +
  repeat(8,i => line(`M${i*6-24} ${-70-i}q-6 19 -17 29`, '#fff1b541',1.4)) +
  line('M-62-49L-39-39 32-45 60-61M-30-74Q-28-70-23-71L23-78l4-4','#ffcc78',2.6);
const house = (x,y,s,color,sign) => group(x,y,s,shadow +
  path('M-41-44L27-50V-4L-41 2Z','#f7cd8c') + path('M27-50L46-61V-18L27-4Z','#a35339') +
  path('M-18 0V-30L4-32V-2Z','#5c3030') + line('M-39 0v-43M24-5v-43M-6-2v-29','#af3926',4) +
  [-29,14].map(a => group(a,-20,1,path('M-6-8h12V7H-6Z','#73342b') + line('M-2-6V5M2-6V5','#ffde74'))).join('') +
  roof(color) + path('M-20-44L6-46V-30L-20-28Z','#382e2b') +
  `<text x="-7" y="-32" text-anchor="middle" font-size="13" font-weight="bold" fill="#ffe79f">${sign}</text>`);
const stall = (x,y,c) => group(x,y,.83,shadow + path('M-29-4v-16h58V-4L22 2H-22Z','#95452d') +
  line('M-24-12v-32M24-12v-32','#593227',4) + repeat(7,i => oval(i*7-21,-18,5,5,i%2 ? '#ffd25b' : '#e66336')) +
  repeat(7,i => path(`M${i*10-35}-30l9-19h8l-7 19q-5 9-10 0`,i%2 ? '#ffe2a3' : c)));
const lantern = (x,y) => group(x,y,1,line('M0-4V23','#ffd677') + oval(0,5,8,11,'#b73324') + oval(-2,4,5,9,'#ff7740') + line('M-5-4H5M-5 14H5','#ffcf57'));
const teal = '#287377', red = '#b64229';
const scenes = {
  food: house(206,123,.92,teal,'茶') + house(117,144,1.19,red,'食') +
    lantern(57,94) + lantern(155,95) + stall(213,152,red) +
    line('M196 108q-9-8 0-15t-1-14M210 106q-8-7 1-13','#fff6d8',3),
  market: house(163,117,.85,red,'市') + line('M63 57Q155 136 257 56','#633927') +
    repeat(7,i => lantern(76+28*i,67+23*Math.sin(i*Math.PI/6))) +
    stall(90,138,teal) + stall(227,136,red) + stall(153,158,'#dc9032'),
  home: house(113,119,.8,teal,'安') + tree(174,114,1.2,true) + house(209,147,1,teal,'家') +
    repeat(10,i => line(`M${59+9*i} ${143+i}v-15`,'#ffe3a4',5)) + line('M54 135l91 10','#a36136',4),
  school: house(160,98,.88,teal,'学') + house(160,130,1.23,teal,'堂') +
    repeat(5,i => path(`M${133-3*i} ${130+i*5}h${45+6*i}l-4 5h-${45+6*i}Z`,i%2 ? '#b19c79' : '#f6dda8')) +
    tree(73,144,.87) + tree(242,143,.96),
  station: house(115,125,.93,red,'驿') + line('M64 145L249 128M76 156L259 138','#524438',4) +
    group(187,143,1, path('M-54-35L34-43 54-33V-5L-54 4Z','#2d716b') +
      path('M-59-35L-42-44 39-50 57-34Z','#e7bd67') + repeat(5,i => path(`M${i*17-48} ${-28-i}h12v13h-12Z`,'#ffde8a')) +
      [-37,29].map(a=>oval(a,1,8,8,'#302e32')).join('') + oval(47,-15,5,5,'#fff8b1')),
  garden: tree(113,131,1.6,true) + house(203,117,.76,teal,'亭') + tree(241,132,1,true) +
    oval(160,145,80,19,'#419e9a') + line('M106 154q51-45 105-6','#822d20',10) +
    line('M106 145q51-45 105-6','#fa7148',5) + repeat(7,i=>line(`M${109+i*16} ${148-22*Math.sin(i*Math.PI/6)-i}v-13`,'#aa392c',4)),
  clothes: house(124,134,1.1,'#664671','衣') + line('M151 91Q200 110 249 85V139','#633c36',4) +
    ['#f07568','#ffe394','#56babb','#cb82ae'].map((c,i)=>group(166+21*i,95+4*Math.sin(i*1.6),1,
      path('M0 0h18v41l-9-4-9 4Z',c) + line('M2 23l7 7 7-7','#fff3bb'))).join(''),
  square: house(156,117,.8,red,'乐') + oval(155,147,67,17,'#d19a62') + oval(155,143,65,15,'#ffdfa1') +
    line('M158 143Q248 119 218 43q-11-17 11-25','#fff3c6') +
    path('M228 6l22 14-29 25-11-30Z','#ef5c43') + path('M228 6l-7 39-11-30Z','#ffc64f') +
    [89,218].map(x=>group(x,149,1,oval(0,-8,15,18,'#b74026') + oval(-3,-10,13,16,'#ffce77') + oval(-4,-10,9,12,'#ffedbd'))).join(''),
};

export function islandArt(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 320 210');
  svg.setAttribute('aria-hidden','true');
  // 固定の描画部品のみ。セーブ由来の文字列は挿入しない。
  svg.innerHTML = oval(160,163,151,40,'#8fead84d') + oval(160,159,143,39,'#123f50') +
    path('M24 128L294 122 282 155 248 176 181 191 96 183 44 163Z','#774534') +
    path('M25 129L78 159 99 183 44 163Z M124 168L177 173 180 191 145 185Z M225 164L276 144 248 176 212 181Z','#ba7950') +
    oval(160,133,137,42,'#f0c47b') + oval(160,127,136,41,'#8db557') + oval(158,130,105,32,'#edcf86') +
    tree(69,124,1) + tree(245,118,1.15) + scenes[id] + tree(49,143,.54) + tree(269,145,.6) +
    line('M12 165h31m185 22h30M62 184h21m49 14h34m111-34h29','#a9ebe1',2);
  return svg;
}

export function archipelagoArt(islands) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'camp-archipelago');
  svg.setAttribute('viewBox', '0 0 360 235');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = oval(180, 116, 172, 105, '#163d49') +
    oval(180, 117, 153, 89, '#205561') + oval(180, 118, 109, 60, '#24717b') +
    line('M122 120q22-8 44 0m28-28q25-8 50 0m-75 48q22 7 43 0M28 113h21m266 13h17M144 208h22', '#86c9c6', 2);
  // 地図と同じ巡回順で、北から時計回りに並べる。
  islands.map(({ id }, index) => {
    const angle = index * 2 * Math.PI / islands.length - Math.PI / 2;
    return { id, x: 180 + 123 * Math.cos(angle), y: 111 + 74 * Math.sin(angle) };
  }).sort((a, b) => a.y - b.y).forEach(({ id, x, y }) => {
    const island = islandArt(id);
    island.setAttribute('x', x - 49);
    island.setAttribute('y', y - 36);
    island.setAttribute('width', 98);
    island.setAttribute('height', 64);
    svg.append(island);
  });
  return svg;
}
