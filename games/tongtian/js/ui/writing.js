import { reducedMotion } from './dom.js';

// 「見」の七画。上の目と下の二画を分け、筆先を画ごとに紙から離す。
const strokes = [
  'M119 24L118 70',
  'M119 25Q139 22 159 23L158 69',
  'M120 39L157 38',
  'M120 53L157 52',
  'M119 67L158 65',
  'M132 69Q128 88 109 94',
  'M144 69L143 87Q143 93 153 93L168 92Q174 91 174 80',
];

export function writingDemo(animate) {
  const template = document.createElement('template');
  template.innerHTML = `
    <svg class="writing-demo" viewBox="0 0 280 112" role="img" aria-label="顾墨が筆で紙に『見』を書く。">
      <path d="M85 8L191 6L194 103L87 106Z" fill="#b79565"/>
      <path d="M82 5L189 4L191 101L84 104Z" fill="#f4dfb4"/>
      <path d="M88 11L183 9L185 95L90 98Z" fill="none" stroke="#d2b688"/>
      <g class="writing-demo__ink" fill="none" stroke="#30251f" stroke-linecap="round"
         stroke-linejoin="round">
        ${strokes.map((d, i) => `<path d="${d}" stroke-width="${[5, 6, 3, 3, 4, 5, 5][i]}"/>`).join('')}
      </g>
      <g class="writing-demo__brush" transform="translate(213 85) rotate(-8)">
        <path d="M19 -44L64 -83L80 -49L32 -22Z" fill="#252637" stroke="#827764" stroke-width="2"/>
        <path d="M15 -25Q11 -34 20 -40L31 -40Q38 -31 32 -23L22 -18Z" fill="#eab991" stroke="#9a5f49" stroke-width="1.6"/>
        <path d="M8 -12L42 -58" stroke="#34231b" stroke-width="6" stroke-linecap="round"/>
        <path d="M12 -17L41 -57" stroke="#b18455" stroke-width="2" stroke-linecap="round"/>
        <path d="M5 -16Q8 -17 12 -10Q8 -4 0 0Q1 -9 5 -16Z" fill="#251d1b"/>
        <path d="M18 -32L23 -28M17 -28L22 -24M16 -24L20 -20" stroke="#f1c8a2" stroke-width="3.5" stroke-linecap="round"/>
      </g>
    </svg>`;
  const art = template.content.firstElementChild;
  if (!animate || reducedMotion()) return art;

  const brush = art.querySelector('.writing-demo__brush');
  const paths = [...art.querySelectorAll('.writing-demo__ink path')];
  const length = paths.map(path => path.getTotalLength());
  paths.forEach((path, i) => {
    path.style.strokeDasharray = length[i];
    path.style.visibility = 'hidden';
  });
  const traceMs = 165;
  const liftMs = 48;
  const stepMs = traceMs + liftMs;
  let start;
  function draw(now) {
    if (!art.isConnected) return;
    start ??= now;
    const elapsed = reducedMotion() ? paths.length * stepMs : now - start;
    paths.forEach((path, i) => {
      const progress = Math.max(0, Math.min(1, (elapsed - i * stepMs) / traceMs));
      path.style.visibility = progress > 0 ? '' : 'hidden';
      path.style.strokeDashoffset = length[i] * (1 - progress);
    });
    const i = Math.floor(elapsed / stepMs);
    if (i >= paths.length) {
      brush.setAttribute('transform', 'translate(213 85) rotate(-8)');
      return;
    }
    const t = elapsed % stepMs;
    const end = paths[i].getPointAtLength(length[i] * Math.min(1, t / traceMs));
    const next = paths[i + 1]?.getPointAtLength(0) ?? { x: 213, y: 85 };
    const lift = Math.max(0, (t - traceMs) / liftMs);
    const x = end.x + (next.x - end.x) * lift;
    const y = end.y + (next.y - end.y) * lift - 5 * Math.sin(lift * Math.PI);
    brush.setAttribute('transform', `translate(${x} ${y})`);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  return art;
}
