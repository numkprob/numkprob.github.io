import test from 'node:test';
import assert from 'node:assert/strict';
import demo from '../games/aetheris/demo.json' with { type: 'json' };
import { action, analyzeDemo, analyzeMarket, evaluate, history } from '../games/aetheris/market.js';
import { windowRows } from '../games/aetheris/chart.js';

function rows(values) {
  return values.map((close, i) => ({
    date: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10), close,
  }));
}

test('手元のファイルはUTCから日本時間へ変換し、価格日・前回分を維持する', () => {
  const data = { kind: 'market', version: 1, interval: '1d', assets: [
    { ticker: 'BTC-USD', source: 'Kraken', currency: 'USD', state: 'stale',
      fetchedAt: '2025-01-03T15:05:00Z', prices: rows([100, 101]) },
    { ticker: 'SPY', source: 'CSV', currency: 'USD', state: 'ok',
      fetchedAt: '2025-01-03T15:05:00Z', prices: rows([45, 46]) },
  ] };
  const [btc, eth, spy] = analyzeMarket(data);
  assert.equal(btc.latest.date, '2025-01-02');
  assert.match(btc.fetched, /2025\/0?1\/0?4 0?0:05:00 JST/);
  assert.equal(btc.stale, true);
  assert.equal(eth.latest, null);
  assert.equal(spy.priceLabel, '調整済み終値');
  assert.throws(() => analyzeMarket(demo));
  assert.throws(() => analyzeDemo(data));
  data.assets[0].fetchedAt = '2025-01-02T15:05:00Z';
  assert.equal(analyzeMarket(data)[0].latest, null);
});

test('5資産の期間切替で終値・採点・計算済みの平均を維持', () => {
  for (const { series, latest } of analyzeDemo(demo)) {
    for (const [months, start] of [[1,'2025-12-01'],[3,'2025-10-01'],[12,'2025-01-01']]) {
      const visible = windowRows(series, months);
      assert.equal(visible[0].date, start);
      assert.equal(visible.at(-1), latest);
      if (months < 12) assert.ok(visible[0].sma50 > 0);
      else assert.equal(visible[48].sma50, null);
    }
  }
});

test('月末とうるう年を扱い、休場日を補わない', () => {
  const dates = ['2024-02-29', '2024-03-01', '2024-03-04', '2024-03-31'];
  const points = dates.map(date => ({ date }));
  assert.deepEqual(windowRows(points, 1), points.slice(1));
  assert.deepEqual(windowRows(points.slice(-1), 3), points.slice(-1));
});

test('設計例の90点と35点、同値の理由', () => {
  const up = evaluate({ close: 110, sma20: 105, sma50: 100, rsi: 60, changePct: 1 });
  assert.equal(up.score, 90);
  assert.equal(up.trend, 'Uptrend');
  const flat = history(rows(Array(50).fill(100.1))).at(-1);
  assert.equal(flat.trend, 'Mixed');
  assert.equal(flat.score, 35);
  assert.deepEqual(flat.reasons.slice(0, 3).map(r => r.label),
    ['価格=SMA20', '価格=SMA50', 'SMA20=SMA50']);
});

test('14差分と20・50本の境界、下落のみの系列', () => {
  const s = history(rows(Array.from({ length: 51 }, (_, i) => 60 - i)));
  assert.equal(s[0].score, null);
  assert.equal(s[13].rsiFallback, '差分不足');
  assert.equal(s[13].rsi, 50);
  assert.equal(s[14].rsi, 0);
  assert.equal(s[14].rsiFallback, null);
  assert.equal(s[18].sma20, null);
  assert.equal(s[19].sma20, 50.5);
  assert.equal(s[48].sma50, null);
  assert.equal(s[48].trend, 'Unknown');
  assert.equal(s[49].sma50, 35.5);
  assert.equal(s[50].sma50, 34.5);
  assert.equal(s[50].trend, 'Downtrend');
});

test('下落が窓から外れた時点でRSIを50に補完する', () => {
  const s = history(rows([14, ...Array.from({ length: 15 }, (_, i) => i + 1)]));
  assert.equal(s[14].rsi, 50);
  assert.equal(s[14].rsiFallback, null);
  assert.equal(s[15].rsiFallback, '下落なし');
  assert.equal(s[15].rsi, 50);
  assert.equal(s[15].score, 65);
});

test('RSIと前回比の境界を丸めずに判定', () => {
  for (const [rsi, points] of [[29.99,10],[30,5],[44.99,5],[45,10],[65,10],[65.01,0],[75,0],[75.01,-15]]) {
    assert.equal(evaluate({ rsi }).score, 50 + points);
  }
  for (const [changePct, points] of [[-1.001,-5],[-1,0],[-0.999,0],[0.999,0],[1,0],[1.001,5]]) {
    assert.equal(evaluate({ changePct }).score, 50 + points);
  }
});

test('元版のAction境界', () => {
  assert.deepEqual([null,39,40,59,60,74,75].map(action),
    ['No data','Avoid','Hold','Hold','Watch','Watch','Buy候補']);
});

test('欠損終値を除外し、直前が0の場合も元版に合わせる', () => {
  const s = history(rows([0, null, 8, 10]));
  assert.deepEqual(s.map(p => p.changePct), [null, 0, 25]);
  assert.throws(() => history(rows([1, null])), /2本/);
  assert.throws(() => history(rows([1, NaN])), /数値/);
});

test('日付の重複・逆順・暦にない日を拒否', () => {
  const [a,b] = rows([2,3]);
  for (const series of [[a,a],[b,a],[a,{...b,date:'2025-02-29'}]]) {
    assert.throws(() => history(series), /日付/);
  }
});

test('5資産の最新値は元版と一致し、全日で点数と内訳が一致', () => {
  const results = analyzeDemo(demo);
  assert.deepEqual(results.map(a => [a.ticker, a.series.length, a.latest.score, a.latest.trend]), [
    ['BTC-USD',365,70,'Mixed'], ['ETH-USD',365,30,'Downtrend'],
    ['SPY',261,30,'Downtrend'], ['QQQ',261,70,'Uptrend'], ['JPY=X',261,45,'Mixed'],
  ]);
  for (const { series } of results) {
    for (const p of series.slice(1)) {
      assert.equal(p.score, p.reasons.reduce((n, r) => n + r.points, 50));
    }
  }
});

test('1資産の破損を他の4資産から切り離す', () => {
  const bad = structuredClone(demo);
  bad.assets[0].prices = [];
  const [first,...others] = analyzeDemo(bad);
  assert.equal(first.latest, null);
  assert.match(first.error, /2本/);
  assert.ok(others.every(a => a.latest));
  assert.ok(analyzeDemo({ ...demo, assets: [] }).every(a => a.error));
});

test('記号の重複・未知の記号・実データ混入を拒否', () => {
  for (const ticker of ['SPY', 'UNKNOWN']) {
    assert.throws(() => analyzeDemo({ ...demo, assets: [...demo.assets, { ticker }] }), /記号/);
  }
  assert.throws(() => analyzeDemo({ ...demo, kind: 'market' }), /形式/);
});
