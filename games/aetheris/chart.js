
// 同日の翌日から末尾まで。前の月に同日がなければ月末を境界とする。
export function windowRows(series, months) {
  const end = new Date(series.at(-1).date);
  const year = end.getUTCFullYear();
  const month = end.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cutoff = new Date(Date.UTC(year, month, Math.min(end.getUTCDate(), lastDay)));
  return series.filter(p => p.date > cutoff.toISOString().slice(0, 10));
}

export function createChart(root, price) {
  const lines = [['close', '終値'], ['sma20', 'SMA20'], ['sma50', 'SMA50']];
  const plot = root.querySelector('#plot');
  const periods = root.querySelectorAll('[data-months]');
  let asset, rows, index;
  let months = 3;
  const format = value => price(value, asset.currency);

  function select(i) {
    index = Math.max(0, Math.min(rows.length - 1, i));
    const point = rows[index];
    root.querySelector('#day').textContent = point.date;
    root.querySelector('#legend').innerHTML = lines.map(([key, label]) =>
      `<span class="${key}">${label}<b>${format(point[key])}</b></span>`).join('');
    plot.setAttribute('aria-valuenow', index + 1);
    plot.setAttribute('aria-valuetext', [point.date, ...lines.map(([key, label]) =>
      label + ' ' + format(point[key]))].join('、'));
    const x = position(index);
    plot.querySelector('#marker').innerHTML = `<path d="M${x} 12V190" stroke="currentColor" opacity=".6"/>` +
      lines.filter(([key]) => point[key] != null).map(([key]) =>
        `<circle cx="${x}" cy="${height(point[key])}" r="4" class="${key}" />`).join('');
  }

  const left = 8;
  let width, low, span;
  const position = i => left + width * i / Math.max(1, rows.length - 1);
  const height = n => 190 - 178 * (n - low) / span;

  function draw() {
    if (!asset || !plot.clientWidth) return;
    width = Math.max(1, plot.clientWidth - left - 74);
    const values = rows.flatMap(p => lines.map(([k]) => p[k])).filter(n => n != null);
    const min = Math.min(...values), max = Math.max(...values);
    const padding = (max - min) * 0.06 || Math.abs(min) * 0.01 || 1;
    low = min - padding;
    span = max - min + padding * 2;
    const right = left + width;
    let svg = '';
    for (let i = 0; i <= 4; i++) {
      const n = low + span * i / 4;
      const y = height(n);
      svg += `<path d="M${left} ${y}H${right}" stroke="var(--line)"/>
        <text x="${right + 10}" y="${y + 4}">${n.toLocaleString('ja-JP', { maximumFractionDigits: 3 })}</text>`;
    }
    const ticks = Math.min(rows.length, width < 360 ? 3 : 6);
    for (let t = 0; t < ticks; t++) {
      const i = Math.round(t * (rows.length - 1) / Math.max(1, ticks - 1));
      svg += `<text x="${position(i)}" y="214" text-anchor="${t ? 'middle' : 'start'}">${rows[i].date.slice(5).replace('-', '/')}</text>`;
    }
    for (const [key] of lines) {
      const path = rows.map((p, i) => p[key] == null ? '' :
        (rows[i - 1]?.[key] == null ? 'M' : 'L') + position(i) + ' ' + height(p[key])).join('');
      if (path) svg += `<path d="${path}" class="${key}" fill="none" stroke="currentColor" stroke-width="2"/>`;
    }
    plot.innerHTML = svg + '<g id="marker"></g>';
    select(index);
  }

  function refresh() {
    rows = windowRows(asset.series, months);
    index = rows.length - 1;
    plot.setAttribute('aria-valuemax', rows.length);
    for (const b of periods) b.setAttribute('aria-pressed', Number(b.dataset.months) === months);
    root.querySelector('tbody').innerHTML = rows.slice().reverse().map(p =>
      `<tr><th scope="row">${p.date}</th>${lines.map(([key]) => '<td>' + format(p[key]) + '</td>').join('')}</tr>`
    ).join('');
    root.querySelector('.scroll').scrollTop = 0;
    draw();
  }

  for (const button of periods) button.onclick = () => {
    months = Number(button.dataset.months);
    refresh();
  };
  plot.onkeydown = event => {
    const keys = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: rows.length - 1 };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    select(keys[event.key]);
  };
  function inspect(event) {
    const x = event.clientX - plot.getBoundingClientRect().left - left;
    select(Math.round(x / width * (rows.length - 1)));
  }
  plot.onpointerdown = inspect;
  plot.onpointermove = event => { if (event.buttons) inspect(event); };
  new ResizeObserver(draw).observe(plot);
  return selected => {
    asset = selected;
    lines[0][1] = asset.priceLabel ?? '終値';
    root.querySelector('#value-label').textContent = lines[0][1];
    root.hidden = false;
    root.querySelector('#symbol').textContent = asset.name + ' · ' + asset.currency;
    refresh();
  };
}
