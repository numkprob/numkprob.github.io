// ============================================================
// 練習場（段階1）：自由にコマンドを打って、路線図と3つの場所の動きを確かめる画面
//   左：使い方と早見表　中央：ターミナルとエディタ　右：路線図と3つの場所（設計書 4.2）
//   スマホ幅では、上のタブで切り替える。
// 練習場の中身（ファイル・リポジトリ・打ったコマンド）は、セーブ（state.practice）に入る。
// ============================================================

import { h, confirmDialog, toast } from './dom.js';
import { createTerminal } from './terminal.js';
import { createEditor } from './editor.js';
import { renderRailmap } from './railmap.js';
import { renderAreas } from './areas.js';
import { Sandbox } from '../git/shell.js';
import { displayPath } from '../git/fs.js';
import { sfx } from '../core/sfx.js';

const TABS = [
  { id: 'guide', label: '説明' },
  { id: 'term', label: 'ターミナル' },
  { id: 'map', label: '路線図' },
];

export function practiceScreen(game) {
  const sandbox = new Sandbox(game.state.practice ?? null);
  const seen = new Set();
  let selected = null;
  let view = null;

  // ---------- 右：路線図と3つの場所 ----------
  const where = h('p', { class: 'yard__where' });
  const mapScroll = h('div', { class: 'railmap__scroll', tabindex: '-1' });
  const detail = h('div', { class: 'railmap__detail', 'aria-live': 'polite' });
  const areasBox = h('div', { class: 'yard__areas' });
  const reflogList = h('ol', { class: 'reflog-mini' });

  // ---------- 中央：エディタとターミナル ----------
  const editor = createEditor({
    sandbox,
    onSaved: async (abs) => {
      terminal.note(`（エディタ）${displayPath(abs)} を保存しました。`);
      sfx.play('ok');
      await afterChange();
    },
  });
  const terminal = createTerminal({
    sandbox,
    onRan: async (result) => {
      for (const e of result.effects) if (e.open) editor.open(e.open);
      const before = countStations(view);
      await afterChange();
      const after = countStations(view);
      if (after > before) sfx.play('depart');
      else if (result.lines.some((l) => l.text.startsWith('CONFLICT'))) sfx.play('error');
      editor.reload();
    },
  });

  /** 打ったあと・保存したあと：セーブして図を描き直す */
  async function afterChange() {
    game.state.practice = sandbox.toJSON();
    game.save();
    await refresh();
  }

  async function refresh() {
    view = await sandbox.view();
    const repo = view.repo;
    if (repo) {
      const head = repo.head;
      fill(where,
        h('span', {}, '路線網 ', h('span', { class: 'mono' }, repo.rootDisplay)),
        h('span', {}, ' ／ 列車（HEAD）：',
          head.detached
            ? h('strong', { class: 'is-detached' }, `札なし運行 ${head.hash.slice(0, 7)}`)
            : h('strong', {}, head.branch, head.hash ? ` の駅 ${head.hash.slice(0, 7)}` : '（まだ駅なし）')),
        repo.mergeHead ? h('span', { class: 'badge badge--danger' }, '合流の途中') : null,
      );
    } else {
      where.textContent = `今いるフォルダ ${displayPath(view.cwd)}（リポジトリではありません）`;
    }

    const prevScroll = mapScroll.scrollLeft;
    const hadMap = !!mapScroll.firstElementChild;
    mapScroll.replaceChildren(renderRailmap(view, { seen, selected, onPick: pick }));
    // HEAD の駅が見えるように横に送る（最初と、HEAD が見えないとき）
    requestAnimationFrame(() => {
      const headEl = mapScroll.querySelector('.is-head circle.railmap__dot, .railmap__ghost circle');
      if (!headEl) return;
      const cx = Number(headEl.getAttribute('cx'));
      const svg = mapScroll.querySelector('svg');
      const vb = svg.viewBox.baseVal;
      const px = cx - vb.x;
      const visible = px > prevScroll + 40 && px < prevScroll + mapScroll.clientWidth - 40;
      mapScroll.scrollLeft = hadMap && visible ? prevScroll : Math.max(0, px - mapScroll.clientWidth * 0.6);
    });

    areasBox.replaceChildren(renderAreas(view, { onOpen: (p) => openFile(`${repo.root}/${p}`) }));

    reflogList.replaceChildren(...(repo?.reflog ?? []).map((e, k) => h('li', {},
      h('span', { class: 'mono reflog-mini__hash' }, e.to.slice(0, 7)),
      h('span', { class: 'mono reflog-mini__at' }, `HEAD@{${k}}`),
      h('span', { class: 'reflog-mini__msg' }, e.msg),
    )));
    if (!repo?.reflog.length) reflogList.replaceChildren(h('li', { class: 'reflog-mini__empty' }, 'まだ記録がありません（駅を建てたり乗り換えたりすると残ります）'));

    renderDetail();
  }

  function pick(node) {
    selected = selected === node.hash ? null : node.hash;
    mapScroll.querySelectorAll('.railmap__stn').forEach((g) => g.classList.remove('is-selected'));
    if (selected) [...mapScroll.querySelectorAll('.railmap__stn')].find((g) => g.getAttribute('aria-label')?.includes(node.short))?.classList.add('is-selected');
    renderDetail();
  }

  function renderDetail() {
    const c = view?.repo?.commits.find((x) => x.hash === selected);
    if (!c) {
      detail.replaceChildren(h('p', { class: 'railmap__hint' }, '駅を押すと、その駅（コミット）の中身が出ます。'));
      return;
    }
    const branches = view.repo.branches.filter((b) => b.hash === c.hash).map((b) => b.name);
    fill(detail,
      h('p', { class: 'railmap__dtitle' },
        h('span', { class: 'mono' }, c.hash.slice(0, 7)), ` 「${c.subject}」`,
        c.parents.length > 1 ? h('span', { class: 'badge' }, '合流駅') : null,
        c.lost ? h('span', { class: 'badge badge--danger' }, '迷子の駅') : null),
      h('dl', { class: 'railmap__dl' },
        h('dt', {}, '駅番号'), h('dd', { class: 'mono' }, c.hash),
        h('dt', {}, '親の駅'), h('dd', { class: 'mono' }, c.parents.length ? c.parents.map((p) => p.slice(0, 7)).join('、') : 'なし（始発駅）'),
        h('dt', {}, '札'), h('dd', {}, branches.length ? branches.join('、') : 'なし'),
      ),
      c.lost ? h('p', { class: 'railmap__hint' },
        'どの札からも HEAD からもたどれない駅です。台帳には残っているので、', h('code', {}, `git branch rescue ${c.hash.slice(0, 7)}`),
        ' で札を付けると救えます（番号は git reflog でも見つかります）。') : null,
      h('div', { class: 'railmap__dactions' },
        h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => useCommand(`git show ${c.hash.slice(0, 7)}`) }, 'git show で見る'),
      ),
    );
  }

  function openFile(abs) {
    editor.open(abs);
    setTab('term');
  }

  /** 説明のコマンドを押したら、ターミナルの入力欄に入れる */
  function useCommand(cmd) {
    setTab('term');
    terminal.insert(cmd);
  }

  // ---------- タブ（スマホ幅） ----------
  const tabButtons = TABS.map((t) => h('button', {
    type: 'button', role: 'tab', class: 'yard__tab', id: `yard-tab-${t.id}`, 'aria-controls': `yard-${t.id}`,
    onclick: () => setTab(t.id),
  }, t.label));
  function setTab(id) {
    root.dataset.tab = id;
    tabButtons.forEach((b, k) => b.setAttribute('aria-selected', String(TABS[k].id === id)));
    if (id === 'term' && !window.matchMedia?.('(pointer: coarse)').matches) terminal.focus();
  }

  const cmd = (text, note) => h('li', {},
    h('button', { type: 'button', class: 'cmd', onclick: () => useCommand(text) }, text),
    note ? h('span', { class: 'cmd__note' }, note) : null);

  const guide = h('aside', { class: 'yard__panel yard__guide', id: 'yard-guide', role: 'tabpanel', 'aria-labelledby': 'yard-tab-guide' },
    h('div', { class: 'chief chief--small' },
      h('p', { class: 'chief__name' }, '指令長', h('span', { class: 'tmp' }, '（仮）')),
      h('p', { class: 'chief__line' }, 'ここは練習場だ。画面の中の模型が動くだけなので、本物の PC のファイルには触らない。壊しても「最初に戻す」で元どおりだ。好きなだけ駅を建ててみろ。'),
    ),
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

  const center = h('section', { class: 'yard__panel yard__center', id: 'yard-term', role: 'tabpanel', 'aria-labelledby': 'yard-tab-term' },
    editor.el,
    terminal.el,
    h('div', { class: 'quick', role: 'group', 'aria-label': 'よく使うコマンド' },
      ['git status', 'git add .', 'git commit -m ""', 'git log --oneline --graph --all', 'git branch', 'ls'].map((t) => h('button', {
        type: 'button', class: 'quick__btn mono', onclick: () => terminal.insert(t),
      }, t)),
    ),
  );

  const right = h('section', { class: 'yard__panel yard__right', id: 'yard-map', role: 'tabpanel', 'aria-labelledby': 'yard-tab-map' },
    where,
    h('div', { class: 'yard__box' },
      h('h2', { class: 'yard__boxtitle' }, '路線図', h('span', { class: 'yard__en' }, 'commit graph')),
      h('div', { class: 'railmap' }, mapScroll),
      detail,
    ),
    h('div', { class: 'yard__box' },
      h('h2', { class: 'yard__boxtitle' }, '3つの場所', h('span', { class: 'yard__en' }, 'working tree / index / HEAD')),
      areasBox,
    ),
    h('details', { class: 'yard__box' },
      h('summary', { class: 'yard__boxtitle' }, '運行記録（最近の5件）', h('span', { class: 'yard__en' }, 'git reflog')),
      reflogList,
    ),
  );

  const root = h('section', { class: 'screen yard', 'data-tab': 'term' },
    h('header', { class: 'yard__bar' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
      h('div', { class: 'yard__heading' },
        h('p', { class: 'hq__kicker' }, 'Branch Line ／ Practice Yard'),
        h('h1', { class: 'screen__title', tabindex: '-1' }, '練習場'),
      ),
      h('button', { type: 'button', class: 'btn btn--danger btn--small', onclick: resetYard }, '最初に戻す'),
    ),
    h('div', { class: 'yard__tabs', role: 'tablist', 'aria-label': '表示の切り替え' }, tabButtons),
    h('div', { class: 'yard__grid' }, guide, center, right),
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

  setTab('term');
  // 最初のあいさつ
  if (!sandbox.findRepo() && !Object.keys(sandbox.repos).length) {
    terminal.note('（模型）練習場へようこそ。ここは ~/practice という空のフォルダです。git init から始めてみましょう。help で使えるコマンドが出ます。');
  } else {
    terminal.note(`（模型）前回の続きです（${displayPath(sandbox.cwd)}）。git status で今の様子を見られます。`);
  }
  refresh();
  // 画面ができたあと、ターミナルに文字を打てるようにする（スマホではキーボードが勝手に出ないように、しない）
  requestAnimationFrame(() => {
    if (root.isConnected && !window.matchMedia?.('(pointer: coarse)').matches) terminal.focus();
  });
  return root;
}

/** 中身を入れ替える（null や false は飛ばす） */
function fill(el, ...children) {
  el.replaceChildren(...children.filter((c) => c !== null && c !== undefined && c !== false));
}

function countStations(view) {
  return view?.repo?.commits.filter((c) => !c.lost).length ?? 0;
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
