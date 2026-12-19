// 公開候補のコミットを検査する。作業ツリーや配信先は変更しない。
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const approved = ['aetheris', 'branchline', 'climbtrack', 'issho', 'kaggle', 'nandakke', 'numbers', 'pittari', 'shutterbiyori', 'solo', 'tongtian', 'yoriai'];
const cwd = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const commit = git('rev-parse', '--verify', '--end-of-options',
  (process.argv[2] ?? 'HEAD') + '^{commit}').trim();
const files = git('ls-tree', '-r', '-z', '--name-only', commit, 'games').split('\0').filter(Boolean);
const dirs = new Set(files.map(path => path.split('/')[1]));
dirs.delete('_shared');
const html = git('show', commit + ':index.html');
const cards = new Set([...html.matchAll(/href=["'](?:\.\/)?games\/([^/"']+)\//g)].map(m => m[1]));
for (const id of new Set([...approved, ...dirs, ...cards])) {
  if (!approved.includes(id) || !files.includes(`games/${id}/index.html`) || !cards.has(id)) {
    console.error(`公開作品の差異: ${id}（承認一覧・games・トップを確認）`);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log(commit, '公開作品一致', approved.length);
