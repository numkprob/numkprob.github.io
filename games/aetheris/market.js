export const assets = {
  'BTC-USD': { name: 'BTC', currency: 'USD' },
  'ETH-USD': { name: 'ETH', currency: 'USD' },
  SPY: { name: 'S&P500', currency: 'USD' },
  QQQ: { name: 'NASDAQ100', currency: 'USD' },
  'JPY=X': { name: 'USDJPY', currency: 'JPY' },
};

// 元版との照合専用。公開画面には表示しない。
export function action(score) {
  if (score == null) return 'No data';
  if (score >= 75) return 'Buy候補';
  if (score >= 60) return 'Watch';
  return score >= 40 ? 'Hold' : 'Avoid';
}

export function evaluate({ close, sma20, sma50, rsi, changePct }) {
  const reasons = [];
  const add = (label, points) => reasons.push({ label, points });
  function compare(a, b, left, right, penalty) {
    if (a == null || b == null) return;
    const sign = a > b ? '>' : a === b ? '=' : '<';
    add(left + sign + right, a > b ? 10 : penalty);
  }
  compare(close, sma20, '価格', 'SMA20', -10);
  compare(close, sma50, '価格', 'SMA50', -10);
  compare(sma20, sma50, 'SMA20', 'SMA50', -5);
  if (rsi != null) {
    if (rsi < 30) add('RSI売られすぎ候補', 10);
    else if (rsi < 45) add('RSIやや弱い', 5);
    else if (rsi <= 65) add('RSI安定圏', 10);
    else if (rsi > 75) add('RSI過熱気味', -15);
  }
  if (changePct > 1) add('直近+1%超', 5);
  if (changePct < -1) add('直近-1%未満', -5);

  let trend = 'Unknown';
  if (close != null && sma20 != null && sma50 != null) {
    if (close > sma20 && sma20 > sma50) trend = 'Uptrend';
    else if (close < sma20 && sma20 < sma50) trend = 'Downtrend';
    else trend = 'Mixed';
  }
  const score = Math.max(0, Math.min(100, reasons.reduce((n, r) => n + r.points, 50)));
  return { trend, score, reasons };
}

function sma(rows, i, size) {
  if (i + 1 < size) return null;
  let sum = 0;
  let correction = 0;
  // 小数の足し合わせで同値の価格が誤って加点されるのを抑える。
  for (let j = i + 1 - size; j <= i; j++) {
    const value = rows[j].close - correction;
    const next = sum + value;
    correction = (next - sum) - value;
    sum = next;
  }
  return rows.slice(i + 1 - size, i + 1).every(r => r.close === rows[i].close)
    ? rows[i].close : sum / size;
}

function momentum(rows, i) {
  if (i < 14) return { rsi: 50, rsiFallback: '差分不足' };
  let gain = 0, loss = 0;
  for (let j = i - 13; j <= i; j++) {
    const delta = rows[j].close - rows[j - 1].close;
    gain += Math.max(0, delta);
    loss += Math.max(0, -delta);
  }
  // 元版では上昇が続いた場合も50に補完する。
  if (!loss) return { rsi: 50, rsiFallback: '下落なし' };
  return { rsi: 100 - 100 / (1 + (gain / 14) / (loss / 14)), rsiFallback: null };
}

// 日付順の終値列を受け取り、期間を切り出す前に全日分を計算する。
export function history(prices) {
  if (!Array.isArray(prices)) throw new Error('価格列がありません');
  const rows = prices.filter(row => row?.close !== null);
  if (rows.length < 2) throw new Error('終値が2本未満です');
  return rows.map(({ date, close }, i) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date
        || (i && date <= rows[i - 1].date)) throw new Error('日付または並び順が不正です');
    if (!Number.isFinite(close)) throw new Error('終値が数値ではありません');
    const previous = rows[i - 1]?.close;
    const changePct = i === 0 ? null : previous === 0 ? 0 : (close / previous - 1) * 100;
    const point = { date, close, changePct, sma20: sma(rows, i, 20), sma50: sma(rows, i, 50),
      ...momentum(rows, i) };
    return i === 0 ? { ...point, score: null, trend: 'Unknown', reasons: [] }
      : { ...point, ...evaluate(point) };
  });
}

export function analyzeDemo(data) {
  return analyze(data, 'demo');
}

export function analyzeMarket(data) {
  return analyze(data, 'market');
}

const sources = { 'BTC-USD': 'Kraken', 'ETH-USD': 'Kraken', SPY: 'CSV', QQQ: 'CSV', 'JPY=X': 'ECB / Frankfurter' };
const jst = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'medium',
});

function analyze(data, kind) {
  if (data?.version !== 1 || data.kind !== kind || data.interval !== '1d'
      || !Array.isArray(data.assets)) throw new Error('デモ形式が不正です');
  const byTicker = new Map();
  for (const item of data.assets) {
    if (!Object.hasOwn(assets, item.ticker) || byTicker.has(item.ticker)) {
      throw new Error('未知または重複した記号です');
    }
    byTicker.set(item.ticker, item);
  }
  return Object.entries(assets).map(([ticker, meta]) => {
    const item = byTicker.get(ticker);
    const asset = { ticker, ...meta };
    if (kind === 'market') {
      asset.source = sources[ticker];
      asset.priceLabel = ticker === 'JPY=X' ? '参考レート' : asset.source === 'CSV' ? '調整済み終値' : '終値';
    }
    try {
      if (item?.currency !== meta.currency) throw new Error('資産または通貨が不正です');
      if (kind === 'market') {
        if (item.source !== asset.source || !['ok', 'stale'].includes(item.state)
            || typeof item.fetchedAt !== 'string'
            || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(item.fetchedAt)
            || item.prices.some(p => !(p.close > 0) || p.date >= item.fetchedAt.slice(0, 10))) {
          throw new Error('実データが不足または不正です');
        }
        asset.stale = item.state === 'stale';
        asset.fetched = jst.format(new Date(item.fetchedAt)) + ' JST';
      }
      const series = history(item.prices);
      return { ...asset, series, latest: series.at(-1) };
    } catch (error) {
      return { ...asset, series: [], latest: null, error: error.message };
    }
  });
}
