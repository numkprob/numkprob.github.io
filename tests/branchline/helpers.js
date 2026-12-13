// Branch Line の模型の Git のテストで使う道具
import { Sandbox } from '../../games/branchline/js/git/shell.js';
import { stripAnsi } from '../../games/branchline/js/git/ansi.js';

export const START = Date.UTC(2026, 11, 13, 3, 0, 0); // 2026-12-13 12:00:00 +0900

/** 時計を1回呼ぶごとに1秒進める練習場（ハッシュが毎回同じになるように） */
export function makeSandbox(data = null) {
  let t = START;
  return new Sandbox(data, { now: () => (t += 1000), tz: 540 });
}

/** 1行を実行し、色の印を消した出力（stdout と stderr を出た順に）と終了コードを返す */
export async function run(sb, line) {
  const r = await sb.exec(line);
  return { text: r.lines.map((l) => stripAnsi(l.text)).join('\n'), code: r.code, effects: r.effects, lines: r.lines };
}

/** 複数の行を順に実行し、最後の結果を返す。途中で失敗したら知らせる */
export async function runAll(sb, lines, { allowFail = false } = {}) {
  let last;
  for (const line of lines) {
    last = await run(sb, line);
    if (!allowFail && last.code !== 0) throw new Error(`「${line}」が失敗しました（${last.code}）：\n${last.text}`);
  }
  return last;
}

/** 練習場のリポジトリ（~/practice） */
export function repoOf(sb) {
  return sb.findRepo();
}

/** ファイルの中身（~/practice から見た名前） */
export function readFile(sb, name) {
  return sb.fs.read(`/home/trainee/practice/${name}`);
}

/** init して、ファイル a.txt を1つコミットしたところ */
export async function withFirstCommit(sb = makeSandbox()) {
  await runAll(sb, ['git init', 'echo hello > a.txt', 'git add a.txt', 'git commit -m "first"']);
  return sb;
}
