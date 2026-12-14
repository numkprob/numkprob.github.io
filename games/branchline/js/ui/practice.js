// ============================================================
// 練習場（段階1。段階3で本社の例を足した）：自由にコマンドを打って、路線図と3つの場所の動きを確かめる画面
//   左：使い方と早見表　中央と右：作業台（bench.js。ターミナル・エディタ・路線図・3つの場所）
//   スマホ幅では、上のタブで切り替える。
// 練習場の中身（ファイル・リポジトリ・打ったコマンド）は、セーブ（state.practice）に入る。
// ============================================================

import { h, confirmDialog, toast } from './dom.js';
import { createBench, createTabs, focusTerminalLater } from './bench.js';
import { chiefBox } from './chief.js';
import { Sandbox } from '../git/shell.js';
import { displayPath } from '../git/fs.js';

export function practiceScreen(game) {
  const sandbox = new Sandbox(game.state.practice ?? null);
  let root = null;
  const tabs = createTabs(() => root, { onTerm: () => bench.terminal.focus() });
  const bench = createBench({
    sandbox,
    showTab: (id) => tabs.set(id),
    onChange: () => {
      game.state.practice = sandbox.toJSON();
      game.save();
    },
  });
  const useCommand = (c) => bench.useCommand(c);
  const terminal = bench.terminal;

  const cmd = (text, note) => h('li', {},
    h('button', { type: 'button', class: 'cmd', onclick: () => useCommand(text) }, text),
    note ? h('span', { class: 'cmd__note' }, note) : null);

  const guide = h('aside', { class: 'yard__panel yard__guide', id: 'yard-guide', role: 'tabpanel', 'aria-labelledby': 'yard-tab-guide' },
    chiefBox('ここは練習場だ。画面の中の模型が動くだけなので、本物の PC のファイルには触らない。壊しても「最初に戻す」で元どおりだ。好きなだけ駅を建ててみろ。', { small: true }),
    h('section', { class: 'guide__sec' },
      h('h2', { class: 'guide__title' }, '最初の駅を建てる', h('span', { class: 'guide__ch' }, '1章')),
      h('p', { class: 'guide__lead' }, '押すと入力欄に入ります。Enter で実行。'),
      h('ol', { class: 'cmds' },
        cmd('git init', '台帳（.git）を作る'),
        cmd('echo "# 練習の路線" > README.md', 'ファイルを作る'),
        cmd('git status', '3つの場所の様子'),
        cmd('git add README.md', 'ホーム（ステージ）に載せる'),
        cmd('git commit -m "最初の駅"', '駅を建てる'),
        cmd('git log --oneline', '駅の一覧'),
        cmd('edit README.md', 'エディタで書き換える'),
        cmd('git diff', 'まだ add していない変更'),
      ),
    ),
    h('details', { class: 'guide__sec' },
      h('summary', { class: 'guide__title' }, '時刻表を戻す', h('span', { class: 'guide__ch' }, '2章')),
      h('ol', { class: 'cmds' },
        cmd('git restore README.md', '書き換えを捨てる'),
        cmd('git restore --staged README.md', 'add を取り消す'),
        cmd('git revert HEAD', '打ち消しの駅を建てる'),
        cmd('git reset --soft HEAD~1', '札だけ1駅戻す'),
        cmd('git reset --hard HEAD~1', '全部1駅戻す（変更は消える）'),
        cmd('git reflog', '運行記録'),
        cmd('git reset --hard HEAD@{1}', '1つ前の位置へ戻る'),
      ),
    ),
    h('details', { class: 'guide__sec' },
      h('summary', { class: 'guide__title' }, '分岐と合流', h('span', { class: 'guide__ch' }, '3章')),
      h('ol', { class: 'cmds' },
        cmd('git switch -c feature', '札を作って乗り換える'),
        cmd('git switch main', 'main に戻る'),
        cmd('git merge feature', '合流する'),
        cmd('git log --oneline --graph --all', '文字の路線図'),
        cmd('git merge --abort', '合流をやめる'),
        cmd('git branch -d feature', '札を外す'),
      ),
      h('p', { class: 'guide__lead' }, '衝突させるには：main と feature で、同じファイルの同じ行を別々に書き換えてから merge します。'),
    ),
    h('details', { class: 'guide__sec' },
      h('summary', { class: 'guide__title' }, '本社と申請書', h('span', { class: 'guide__ch' }, '4〜5章')),
      h('p', { class: 'guide__lead' }, '本社（GitHub）は模型です。本物にはつながりません。'),
      h('ol', { class: 'cmds' },
        cmd('gh repo create practice --public', '本社に路線網を作る'),
        cmd('git remote add origin https://github.com/trainee/practice.git', '本社を登録'),
        cmd('git push -u origin main', '最初の push'),
        cmd('git clone https://github.com/trainee/practice.git ~/lab', '別の支社を開く'),
        cmd('git fetch', '本社の様子を取り寄せる'),
        cmd('git pull', '取り寄せて合わせる'),
        cmd('git status -sb', '本社との差（ahead・behind）'),
        cmd('gh issue create --title "困りごと" --body "説明"', 'Issue を出す'),
        cmd('gh pr create --title "題名" --body "Closes #1"', '申請書を出す'),
        cmd('gh pr merge --merge --delete-branch', '申請書をマージ'),
      ),
    ),
    h('section', { class: 'guide__sec' },
      h('h2', { class: 'guide__title' }, '路線図の読み方'),
      h('dl', { class: 'legend' },
        h('dt', {}, legendDot('main'), '駅'), h('dd', {}, 'コミット。一度建てたら動かない。番号はハッシュ'),
        h('dt', {}, legendPill(), '札'), h('dd', {}, 'ブランチ。駅を指しているだけの名札'),
        h('dt', {}, legendTrain(), '列車'), h('dd', {}, 'HEAD。今乗っている所。ふつうは札に乗る'),
        h('dt', {}, legendDot('main', true), '合流駅'), h('dd', {}, '親が2つある駅（merge）'),
        h('dt', {}, legendDot('lost'), '迷子の駅'), h('dd', {}, '札からたどれない駅。reflog で救える'),
        h('dt', {}, legendDot('ghost'), '工事中'), h('dd', {}, 'ホームに載せた変更。commit で駅になる'),
      ),
    ),
    h('p', { class: 'guide__foot' }, 'help でコマンドの一覧、git help で Git のコマンドの一覧。↑↓ で前のコマンド、Tab で名前の続きを補えます。'),
  );

  root = h('section', { class: 'screen yard', 'data-tab': 'term' },
    h('header', { class: 'yard__bar' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
      h('div', { class: 'yard__heading' },
        h('p', { class: 'hq__kicker' }, 'Branch Line ／ Practice Yard'),
        h('h1', { class: 'screen__title', tabindex: '-1' }, '練習場'),
      ),
      h('button', { type: 'button', class: 'btn btn--danger btn--small', onclick: resetYard }, '最初に戻す'),
    ),
    tabs.el,
    h('div', { class: 'yard__grid' }, guide, bench.center, bench.right),
  );

  async function resetYard() {
    const ok = await confirmDialog({
      title: '練習場を最初に戻しますか？',
      body: '練習場のファイル・リポジトリ・打ったコマンドの記録がすべて消えます（指令室の記録や設定は消えません）。',
      ok: '最初に戻す',
      danger: true,
    });
    if (!ok) return;
    game.state.practice = null;
    game.save();
    toast('練習場を最初に戻しました');
    game.go('practice', {}, { keepPrevious: true });
  }

  tabs.set('term');
  // 最初のあいさつ
  if (!sandbox.findRepo() && !Object.keys(sandbox.repos).length) {
    terminal.note('（模型）練習場へようこそ。ここは ~/practice という空のフォルダです。git init から始めてみましょう。help で使えるコマンドが出ます。');
  } else {
    terminal.note(`（模型）前回の続きです（${displayPath(sandbox.cwd)}）。git status で今の様子を見られます。`);
  }
  bench.refresh();
  focusTerminalLater(root, terminal);
  return root;
}

// ---------- 早見表の小さな絵 ----------
function legendDot(kind, ring = false) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('class', `legend__icon is-${kind}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `${ring ? '<circle cx="14" cy="14" r="12" class="ring"/>' : ''}<circle cx="14" cy="14" r="7.5" class="dot"/>`;
  return svg;
}

function legendPill() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('class', 'legend__icon is-pill');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<rect x="2" y="8" width="24" height="12" rx="3"/>';
  return svg;
}

function legendTrain() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('class', 'legend__icon is-train');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<rect x="3" y="8" width="22" height="12" rx="3"/><rect x="7" y="11" width="5" height="4" class="w"/><rect x="15" y="11" width="5" height="4" class="w"/>';
  return svg;
}
