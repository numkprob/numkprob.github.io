// ============================================================
// 文字の色（本物の Git と同じく、ANSI の色の印を文字に混ぜる）
// 画面（terminal.js）はこの印を読んで色を付け、テストは印を消して比べる。
// ============================================================

const wrap = (code) => (text) => `\x1b[${code}m${text}\x1b[m`;

export const c = {
  red: wrap('31'),
  green: wrap('32'),
  yellow: wrap('33'),
  blue: wrap('34'),
  magenta: wrap('35'),
  cyan: wrap('36'),
  dim: wrap('2'),
  boldRed: wrap('1;31'),
  bold: wrap('1'),
  boldGreen: wrap('1;32'),
  boldCyan: wrap('1;36'),
  boldBlue: wrap('1;34'),
  boldYellow: wrap('1;33'),
};

/** 色の印を取り除く */
export function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

const CLASS = { 1: 'b', 2: 'dim', 31: 'red', 32: 'green', 33: 'yellow', 34: 'blue', 35: 'magenta', 36: 'cyan' };

/**
 * 色の印を読んで、[{ text, cls: ['red', 'b'] }] の並びにする（画面で使う）
 */
export function parseAnsi(text) {
  const parts = [];
  let cls = [];
  const re = /\x1b\[([0-9;]*)m/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), cls });
    cls = m[1] === '' || m[1] === '0' ? [] : m[1].split(';').map((n) => CLASS[n]).filter(Boolean);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ text: text.slice(last), cls });
  return parts;
}
