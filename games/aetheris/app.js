import { analyzeDemo, analyzeMarket } from './market.js';
import { createChart } from './chart.js';

const list = document.querySelector('#list');
const detail = document.querySelector('#detail');
const status = document.querySelector('#status');
const retry = document.querySelector('#retry');
const trends = { Uptrend: '↗ 上昇', Downtrend: '↘ 下降', Mixed: '→ 混在', Unknown: '算出前' };
const signed = n => n > 0 ? '+' + n : String(n);
const price = (n, currency) => n == null ? '算出前' : n.toLocaleString('ja-JP', {
  style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: currency === 'JPY' ? 3 : 2,
});

const updateChart = createChart(document.querySelector('#chart'), price);

function sparkline(series) {
  const values = series.slice(-30).map(p => p.close);
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const points = values.map((n, i) => [i * 100 / (values.length - 1), 32 - (n - low) * 28 / range].join(','));
  return `<svg class="spark" viewBox="0 0 100 36" aria-hidden="true">
    <polyline points="${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="2"/>
  </svg>`;
}

function show(asset, button, moveFocus = false) {
  for (const row of list.querySelectorAll('button')) row.setAttribute('aria-pressed', String(row === button));
  const { name, latest: p, currency } = asset;
  const lines = p.reasons.map(r => `<li><span>${r.label.replaceAll('<', '&lt;')}</span>
    <b class="${r.points > 0 ? 'gain' : 'loss'}">${signed(r.points)}</b></li>`).join('');
  detail.innerHTML = `
    <small>SCORE BREAKDOWN</small>
    <h2>${name} の内訳</h2>
    ${asset.stale ? '<p class="stale">更新失敗・前回分の採点です。</p>' : ''}
    <div class="total"><strong>${p.score}</strong> / 100 点</div>
    <meter min="0" max="100" value="${p.score}" aria-label="合計点"></meter>
    <ul><li>基準点<b>50</b></li>${lines}</ul>
    <h3>指標 <time>${p.date}</time></h3>
    <dl>
      <dt>${asset.priceLabel ?? '終値'}（${currency}）</dt><dd>${price(p.close, currency)}</dd>
      <dt>20本の移動平均</dt><dd>${price(p.sma20, currency)}</dd>
      <dt>50本の移動平均</dt><dd>${price(p.sma50, currency)}</dd>
      <dt>RSI（14期間）</dt><dd>${p.rsi.toFixed(2)}</dd>
    </dl>
    ${p.rsiFallback ? '<p>' + p.rsiFallback + 'のためRSIを50で補完</p>' : ''}
    <p>SMAは${asset.priceLabel ?? '終値'}の単純平均です。RSIは直近の値動きに占める上昇幅の割合を示します。</p>
    <a href="#list" class="back">↑ 一覧に戻る</a>`;
  detail.hidden = false;
  updateChart(asset);
  if (moveFocus) {
    const chart = document.querySelector('#chart');
    if (matchMedia('(max-width: 900px)').matches || chart.getBoundingClientRect().top < 0) {
      document.querySelector('#plot').focus({ preventScroll: true });
      chart.scrollIntoView({ block: 'start' });
    }
  }
}

function render(assets, market = false) {
  const valid = assets.filter(a => a.latest);
  if (!valid.length) throw new Error('全資産の読み込み失敗');
  retry.hidden = true;
  if (market) {
    document.querySelector('header span').textContent = '実データ・手元のみ';
    document.querySelector('#demo').hidden = false;
    document.querySelector('footer').textContent = '個人学習用。点数は上昇確率を表しません。投資助言を目的としていません。';
  }
  const dates = valid.map(a => a.latest.date).sort();
  document.querySelector('#date').textContent = market ? '日足  /  UTC当日分を除外' : '日足  /  サンプル基準日 ' + dates.at(-1);
  status.textContent = market
    ? '手動更新のため表示はリアルタイムではありません。ドル円はECB参考レート、ETFはCSVの調整済み終値です。'
    : '資産を選ぶとチャートと最新の採点が切り替わります。一覧の小さな折れ線は直近30本の終値です。';
  list.innerHTML = '<div class="head"><span>資産</span><span>価格 / 前回比</span><span>推移</span><span>傾向</span><span>点数</span></div>';
  for (const asset of assets) {
    const { name, ticker, currency, latest: p } = asset;
    const row = document.createElement('button');
    row.type = 'button';
    row.innerHTML = `<span><b>${name}</b><em>${ticker}${['SPY','QQQ'].includes(ticker) ? ' ETF' : ''}</em></span>`;
    list.append(row);
    if (!p) {
      row.disabled = true;
      row.innerHTML += `<span class="error">${asset.source === 'CSV' ? 'CSV未読込' : '取得できません'}</span>`;
      if (!market) retry.hidden = false;
      continue;
    }
    row.innerHTML += `<span>${price(p.close, currency)}
        <em class="${p.changePct > 0 ? 'gain' : p.changePct < 0 ? 'loss' : ''}">${signed(p.changePct.toFixed(2))}%</em></span>
      ${sparkline(asset.series)}<span class="trend">${trends[p.trend]}</span>
      <b class="score">${p.score}点</b>`;
    if (market) {
      row.innerHTML += `<span class="stamp">${asset.stale ? '<strong class="stale">更新失敗・前回分 </strong>' : ''}
        ${asset.source} · 価格日 ${p.date} · ${asset.source === 'CSV' ? '取込' : '取得'} ${asset.fetched}</span>`;
    }
    row.addEventListener('click', () => show(asset, row, true));
  }
  show(valid[0], list.querySelector('button:enabled'));
}

retry.onclick = () => location.reload();
try {
  const response = await fetch('./demo.json');
  if (!response.ok) throw new Error('読み込み失敗');
  render(analyzeDemo(await response.json()));
} catch {
  status.textContent = '架空データを読み込めませんでした。';
  retry.hidden = false;
}

// 実データはローカルで明示的に選んだファイルだけをメモリに読む。
if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  document.querySelector('#local').hidden = false;
  document.querySelector('#demo').onclick = () => location.reload();
  const notice = document.querySelector('#notice');
  const input = document.querySelector('#market-file');
  input.onclick = () => { input.value = ''; };
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      if (file.size > 2_000_000) throw new Error('サイズ超過');
      const data = JSON.parse(await file.text());
      render(analyzeMarket(data), true);
      notice.textContent = '';
    } catch {
      notice.textContent = '実データを読み込めませんでした。表示は切替前のままです。';
    } finally {
      input.disabled = false;
    }
  };
}
