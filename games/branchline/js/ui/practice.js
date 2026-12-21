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
import { createYardChallenge } from './yard-challenge.js';

export function practiceScreen(game, {mission=0,model,show=false}={}) {
  const sandbox = model ?? new Sandbox(game.state.practice ?? null);
  const challenge = createYardChallenge(game, sandbox, mission, text=>bench.useCommand(text));
  let root = null;
  const tabs = createTabs(() => root, { onTerm: () => bench.terminal.focus() });
  const bench = createBench({
    sandbox,
    showTab: (id) => tabs.set(id),
    onChange: info => {
      if (!mission) {
        game.state.practice = sandbox.toJSON();
        game.save();
      }
      challenge.refresh(info);
    },
  });
  const terminal = bench.terminal;
  const guide = h('aside', { class: 'yard__panel yard__guide', id: 'yard-guide', role: 'tabpanel', 'aria-labelledby': 'yard-tab-guide' },
    challenge.el,
    chiefBox('ここは模型だ。本物のファイルや本社には触れないぞ。', { small: true }),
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
      h('button', { type: 'button', class: 'btn btn--small', onclick: () => {

        tabs.set('guide');
        challenge.title.focus();
        challenge.el.scrollIntoView({ block: 'nearest' });
      } }, '小課題', challenge.progress),
      h('button', { type: 'button', class: 'btn btn--danger btn--small', onclick: resetYard }, mission?'課題をやり直す':'最初に戻す'),
    ),
    tabs.el,
    h('div', { class: 'yard__grid' }, guide, bench.center, bench.right),
  );

  async function resetYard() {
    if (mission) {
      if(await confirmDialog({title:'この課題をやり直しますか？',body:'今の課題の模型だけを開始時に戻します。',ok:'やり直す'})) await challenge.restart();
      return;
    }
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

  tabs.set(show?'guide':'term');
  // 最初のあいさつ
  if(mission)terminal.note('課題専用の模型です。「小課題」から次の操作を確認できます。');
  else if (!sandbox.findRepo() && !Object.keys(sandbox.repos).length) {
    terminal.note('（模型）練習場へようこそ。ここは ~/practice という空のフォルダです。git init から始めてみましょう。help で使えるコマンドが出ます。');
  } else {
    terminal.note(`（模型）前回の続きです（${displayPath(sandbox.cwd)}）。git status で今の様子を見られます。`);
  }
  bench.refresh();
  if(show)requestAnimationFrame(()=>challenge.title.focus());
  else focusTerminalLater(root, terminal);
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
