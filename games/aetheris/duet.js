const data = {
  freight: { label: '港の運賃', unit: '架空円', values: [2000, 2030, 2015, 2080, 2070, 2120, 2150, 2190, 2180, 2220] },
  cargo: { label: '倉庫の取扱量', unit: '箱', values: [80, 82, 81, 84, null, 83, 84, 86, 85, 88] },
  visits: { label: '展望台の来場者', unit: '人', values: [120, 120, 126, 122, 129, 136, null, 131, 134, 138] },
};
const dates = Array.from({ length: 10 }, (_, day) => '4月' + (day + 1) + '日');
const dialog = document.querySelector('#duet');
const left = dialog.querySelector('#duet-a');
const right = dialog.querySelector('#duet-b');
const period = dialog.querySelector('#duet-period');
const plot = dialog.querySelector('#duet-plot');
const slider = dialog.querySelector('#duet-date');
const values = dialog.querySelector('#duet-values');
const status = dialog.querySelector('#duet-status');
const previous = dialog.querySelector('#duet-prev');
const next = dialog.querySelector('#duet-next');
let day = 0;
let model;

for (const [id, series] of Object.entries(data)) {
  left.add(new Option(series.label, id));
  right.add(new Option(series.label, id));
}
right.value = 'cargo';
const number = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 2 });
const text = value => value === null ? '観測なし' : number.format(value);
const points = value => value === null ? '比較不可' : (value > 0 ? '+' : '') + text(value) + ' pt';
const smallPlot = { left: 49, right: 466, top: 18, bottom: 171 };
function prepare() {
  const a = data[left.value], b = data[right.value];
  const first = dates.length - Number(period.value);
  const base = dates.findIndex((_, i) => i >= first && a.values[i] !== null && b.values[i] !== null);
  if (a === b || base < 0) {
    model = null;
    status.textContent = a === b ? '異なる系列を2つ選んでください。' : 'この期間には両方の値がそろう日がありません。';
  } else {
    const index = series => series.values.slice(base).map(v => v === null ? null : v / series.values[base] * 100);
    model = { a, b, base, lines: [index(a), index(b)] };
    status.textContent = dates[base] + 'の値を両系列とも100とします。欠損日は線をつなぎません。';
    day = dates.length - base - 1;
  }
  render();
}
function render() {
  slider.disabled = !model;
  plot.setAttribute('tabindex', model ? '0' : '-1');
  previous.disabled = next.disabled = true;
  plot.replaceChildren();
  values.replaceChildren();
  if (!model) return;

  const { a, b, base, lines } = model;
  const end = lines[0].length - 1;
  const { left, right, top, bottom } = smallPlot;
  const min = Math.floor(Math.min(100, ...lines.flat().filter(v => v !== null)) / 5) * 5 - 5;
  const max = Math.ceil(Math.max(100, ...lines.flat().filter(v => v !== null)) / 5) * 5 + 5;
  const x = i => left + (right - left) * i / Math.max(1, end);
  const y = v => bottom - (bottom - top) * (v - min) / (max - min);
  const shape = (tag, attrs, title) => {
    const item = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
    if (title) item.textContent = title;
    plot.append(item);
  };
  for (const level of [min, 100, max]) {
    shape('line', { x1: left, x2: right, y1: y(level), y2: y(level), class: 'duet-grid' });
    shape('text', { x: 4, y: y(level) + 5 }, String(level));
  }
  shape('line', { x1: x(day), x2: x(day), y1: top, y2: bottom, class: 'duet-cursor' });
  lines.forEach((line, group) => {
    let d = '', connected = false;
    line.forEach((v, i) => {
      if (v === null) { connected = false; return; }
      d += (connected ? ' L ' : ' M ') + x(i) + ' ' + y(v);
      connected = true;
    });
    shape('path', { d, class: 'duet-line duet-line-' + group });
    line.forEach((v, i) => {
      if (v !== null) shape('circle', { cx: x(i), cy: y(v), r: i === day ? 6 : 3, class: 'duet-dot-' + group });
    });
  });

  const selectedDate = dates[base + day];
  slider.max = String(end);
  slider.value = String(day);
  slider.setAttribute('aria-valuetext', selectedDate);
  plot.setAttribute('aria-label', selectedDate + '、左右キーで日付を変更');
  previous.disabled = day === 0;
  next.disabled = day === end;
  const el = (tag, content, className) => {
    const node = document.createElement(tag);
    node.textContent = content;
    if (className) node.className = className;
    return node;
  };
  values.append(el('h3', selectedDate));
  [a, b].forEach((series, group) => {
    const row = el('p', '', 'duet-answer');
    const original = series.values[base + day];
    row.append(el('strong', (group ? '破線 · ' : '実線 · ') + series.label, 'duet-key-' + group),
      el('span', original === null ? '観測なし' : text(original) + ' ' + series.unit + ' ／ 開始比 ' + text(lines[group][day])));
    values.append(row);
  });
  const [aDay, bDay] = lines.map(line => line[day]);
  values.append(el('p', '開始比の差（実線 − 破線） ' + points(aDay === null || bDay === null ? null : aDay - bDay)));
}
function selectDay(i) {
  if (!model) return;
  day = Math.max(0, Math.min(model.lines[0].length - 1, i));
  render();
}
[left, right, period].forEach(control => control.addEventListener('change', prepare));
slider.addEventListener('input', () => selectDay(Number(slider.value)));
previous.addEventListener('click', () => selectDay(day - 1));
next.addEventListener('click', () => selectDay(day + 1));
plot.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    selectDay(day + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
plot.addEventListener('click', event => {
  if (!model) return;
  const coord = new DOMPoint(event.clientX, event.clientY).matrixTransform(plot.getScreenCTM().inverse());
  selectDay(Math.round((coord.x - smallPlot.left) / (smallPlot.right - smallPlot.left) * (model.lines[0].length - 1)));
});
document.querySelector('#duet-open').addEventListener('click', () => {
  prepare();
  dialog.showModal();
});
