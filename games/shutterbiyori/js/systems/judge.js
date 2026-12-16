// 1枚から検証できる条件だけ。複数枚や見た目は本人が確かめる。
const wideOpen = { program: [3], mm: [50], aperture: [6.3] };
export const rules = {
  t01: wideOpen,
  t02: { ...wideOpen, aperture: [6.3, 11, 22] },
  t03: { program: [3, 2], ev: [0, 1] },
  t04: { program: [3, 2], ev: [0, -1] },
  t05: { mm: [16, 50] },
  t06: {}, t07: {},
  t08: { program: [4], seconds: [1 / 1000] },
  t09: { program: [4], seconds: [1 / 15] },
  t10: { program: [3], iso: [400, 1600, 6400] },
  t11: {}, t12: {},
  t13: wideOpen,
  t14: { program: [3, 2], ev: [-1, -2 / 3] },
  t15: {program: [3], ev: [0]},
  t16: {program: [3], aperture: [8]},
  t17: {program: [1], aperture: [8], iso: [400]},
  t18: {program: [1], aperture: [8], seconds: [1 / 30, 1 / 15, 1 / 8]},
  t19: {program: [4], seconds: [1 / 125, 1 / 15]},
  t20: {program: [3], aperture: [8], ev: [-1, 0, 1]},
  t21: {program: [3], mm: [50], ev: [0, 1]},
  t22: {program: [3], aperture: [8]},
  t23: {program: [3], ev: [0]},
  t24: {program: [3], mm: [50], aperture: [6.3, 11]},
  t25: {program: [3], mm: [50], ev: [0, 1]},
  t26: {program: [3], aperture: [8]},
  t27: {program: [3], ev: [0]},
  t28: {program: [3], mm: [50], aperture: [6.3, 11]},
  t29: {program: [3], mm: [50], ev: [0, 1]},
  t30: {program: [3], aperture: [8]},
  t31: {program: [3], ev: [0]},
  t32: {program: [3], mm: [50], aperture: [6.3, 11]},
  t33: {program: [3], mm: [50], ev: [0, 1]},
  t34: {program: [3], aperture: [8]},
  t35: {program: [3], ev: [0]},
  t36: {program: [3], mm: [50], aperture: [6.3, 11]},
  t37: {program: [3], mm: [50], ev: [0, 1]},
  t38: {program: [3], aperture: [8]},
  t39: {program: [3], ev: [0]},
  t40: {program: [3], mm: [50], aperture: [6.3, 11]},
  t41: {program: [3], mm: [50], ev: [0, 1]},
  t42: {program: [3], aperture: [8]},
};

export const labels = { program: 'モード', aperture: '絞り', seconds: 'シャッター', iso: '感度', mm: '焦点距離', ev: '露出補正' };
export function format(key, n) {
  if (!Number.isFinite(n)) return '不明';
  if (key === 'program') return ['', 'M', 'P', 'A', 'S', 'クリエイティブ', 'アクション', '人物', '風景'][n] || '不明';
  if (key === 'seconds') return (n < 1 && Number.isInteger(1/n) ? '1/' + 1/n : n) + '秒';
  if (key === 'aperture') return 'F' + n;
  if (key === 'iso') return 'ISO ' + n;
  if (key === 'mm') return n + ' mm';
  return (n > 0 ? '+' : '') + Number(n.toFixed(2)) + ' EV';
}

export function judge(id, values) {
  const checks = Object.entries(rules[id]).map(([key, options]) => {
    const n = values[key];
    const match = !Number.isFinite(n) ? null : options.some(x =>
      id === 't14' && key === 'ev' ? n >= -1 && n <= -0.66 :
      key === 'seconds' ? Math.abs(n / x - 1) < 0.02 : n === x);
    const target = id === 't14' && key === 'ev' ? '−1〜−0.67 EV' : options.map(x => format(key, x)).join(' または ');
    return { key, target, match };
  });
  const status = !checks.length ? '目で確認' : checks.some(c => c.match === false) ? '設定に違いあり' :
    checks.some(c => c.match === null) ? '情報不足' : '設定が一致';
  return { status, checks };
}
