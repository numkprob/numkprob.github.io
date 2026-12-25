// 公開候補のコミットを検査する。作業ツリーや配信先は変更しない。
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const approved = ['aetheris', 'branchline', 'climbtrack', 'cookbook', 'issho', 'kaggle', 'nandakke', 'numbers', 'pittari', 'shutterbiyori', 'solo', 'tongtian', 'yoriai'];
const cwd = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const commit = git('rev-parse', '--verify', '--end-of-options',
  (process.argv[2] ?? 'HEAD') + '^{commit}').trim();
const files = git('ls-tree', '-r', '-z', '--name-only', commit, 'games').split('\0').filter(Boolean);
const dirs = new Set(files.map(path => path.split('/')[1]));
dirs.delete('_shared');
const html = git('show', commit + ':index.html');

// ブラウザによる閉じタグの補完前に、Works のカード構造を調べる。
function checkWorksMarkup(html) {
  const listStart = /<ul\s+[^>]*\bclass=(["'])works\1[^>]*>/i.exec(html);
  if (!listStart) return '作品一覧の <ul class="works"> がない';

  const start = listStart.index;
  const end = html.indexOf('</section>', start);
  const works = html.slice(start, end === -1 ? undefined : end);
  const tags = /<!--[^]*?-->|<(\/?)([a-z][\w:-]*)(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const stack = [];
  let card = '';

  for (const { 0: tag, 1: closing, 2: name, index } of works.matchAll(tags)) {
    if (!name) continue; // HTML コメント
    const element = name.toLowerCase();
    const parent = stack.at(-1);
    const fail = message => {
      const line = html.slice(0, start + index).split('\n').length;
      return `index.html:${line}${card ? ` (${card})` : ''} ${message}`;
    };
    if (closing) {
      if (parent !== element) return fail(`</${parent}> が閉じられる前に </${element}> が出現`);
      stack.pop();
      if (stack.length === 0) return;
      continue;
    }

    if (stack.length === 1 && element !== 'li') return fail('作品一覧の直下は <li> が必要');
    if (element === 'article' && (stack.length !== 2 || parent !== 'li')) {
      return fail('作品カードが入れ子、または一覧の直下にない');
    }
    if (element === 'a') {
      if (stack.includes('a')) return fail('リンクが入れ子');
      const href = /\bhref=(["'])((?:\.\/)?games\/[^"'\/]+\/)\1/i.exec(tag);
      if (href) card = href[2];
    }
    if (!voidTags.has(element) && !(tag.endsWith('/>') && stack.includes('svg'))) {
      stack.push(element);
    }
  }
  return '作品一覧の閉じタグがない';
}

const markupError = checkWorksMarkup(html);
if (markupError) {
  console.error(`公開作品の構造エラー: ${markupError}`);
  process.exit(1);
}


const cards = new Set([...html.matchAll(/href=["'](?:\.\/)?games\/([^/"']+)\//g)].map(m => m[1]));
for (const id of new Set([...approved, ...dirs, ...cards])) {
  if (!approved.includes(id) || !files.includes(`games/${id}/index.html`) || !cards.has(id)) {
    console.error(`公開作品の差異: ${id}（承認一覧・games・トップを確認）`);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log(commit, '公開作品一致', approved.length);
