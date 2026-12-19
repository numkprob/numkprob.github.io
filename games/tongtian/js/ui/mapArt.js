// 地図と凡例で共有する32角の絵。描画命令は初回だけ組み立てる。
const paths = new Map();
export function drawSign(g, type, done = false) {
  g.save();
  g.lineJoin = g.lineCap = 'round';
  const ink = '#231719', gold = '#ffda82', jade = '#87efce', red = '#c84930', ivory = '#fff0ca';
  function paint(d, fill, stroke = ink, width = 1.5) {
    if (!paths.has(d)) paths.set(d, new Path2D(d));
    const path = paths.get(d);
    if (fill) { g.fillStyle = fill; g.fill(path); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(path); }
  }
  const line = (d, color, w = 2) => paint(d, null, color, w);
  if (done) g.globalAlpha *= .68;
  if (type === 'chest') {
    paint(done ? 'M4 15V5H28V15Z' : 'M4 16V11Q4 6 10 6H22Q28 6 28 11V16Z', red);
    paint('M4 14H28V26H4Z', '#963d23');
    line('M8 9V25M24 9V25M4 15H28M5 25H27', gold);
    if (done) paint('M4 18L7 12H25L28 18Z', ink, gold);
    else paint('M13 13H19V19H13Z', gold);
  } else if (type === 'rest') {
    line('M6 27L26 22M6 22L26 27', ink, 5);
    line('M6 27L26 22M6 22L26 27', '#df9561');
    paint('M16 24Q3 23 9 10L12 14Q17 9 14 2Q22 5 21 14L24 10Q29 23 16 24Z', '#fa5c29');
    paint('M16 24Q8 22 17 12Q24 22 16 24Z', gold, null);
  } else if (type === 'event') {
    paint('M7 6H25V26H7Z', ivory);
    paint('M4 4H28V8H4ZM4 24H28V28H4Z', '#bd7943');
    line('M11 12H20M11 16H17M11 20H14', '#844726', 1.6);
    paint('M21 16L25 20L21 24L17 20Z', red, null);
  } else if (type === 'seal') {
    paint('M4 29V7H28V29H23V11H9V29Z', '#356158', jade);
    paint('M2 8L7 3H25L30 8Z', '#22483f', gold);
    if (!done) {
      paint('M9 11H23V29H9Z', '#71332f');
      line('M12 18V15C12 9 20 9 20 15V18', gold);
      paint('M10 17H22V25H10Z', gold);
      line('M16 20V22', ink);
    }
  } else if (type === 'puzzle') {
    g.translate(16, 16);
    g.rotate(Math.PI / 4);
    paint('M-10 -10H10V10H-10Z', '#ae5d24', gold);
    paint('M-10 -10H0V-5C7 -9 7 0 0 -2V3H-4C-1 -4 -11 -4 -8 3H-10Z', gold);
    paint('M1 4H5C2 -3 12 -3 9 4H10V10H1Z', ivory);
    g.rotate(-Math.PI / 4);
    g.translate(-16, -16);
  } else if (type === 'shop') {
    paint('M6 9H26V27H6Z', '#783f26');
    paint('M8 11H24V19H8Z', ink);
    line('M4 20H28M6 26H26', gold);
    paint('M2 13L6 4H26L30 13Q26 17 23 13Q19 17 16 13Q12 17 9 13Q5 17 2 13Z', red);
    paint('M9 13L11 5H16V13Q12 17 9 13M23 13L21 5H26L29 13Q26 16 23 13', ivory, null);
  } else if (type === 'exit') {
    paint('M3 27V21H9V15H15V9H21V4H28V27Z', '#736658', ivory);
    line('M4 22H27M10 16H27M16 10H27', gold);
  } else {
    paint('M3 4L11 9H21L29 4L26 17L21 25L16 28L11 25L6 17Z', '#963128', '#ff9976');
    line('M10 15L14 17M22 15L18 17', ivory);
  }
  if (done) {
    g.globalAlpha = 1;
    line('M17 23L21 27L29 18', ink, 6);
    line('M17 23L21 27L29 18', jade, 3);
  }
  g.restore();
}
