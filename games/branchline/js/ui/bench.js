// ============================================================
// 作業台：画面の中の PC を動かす部分（設計書 4.2 の中央と右）
//   中央：エディタとターミナル、よく使うコマンドのボタン
//   右：今の様子・路線図（駅を押すと中身）・3つの場所・運行記録
// 練習場・章・事故対応の画面が共通で使う。左の区切り（説明）は各画面が作る。
// ============================================================

import { h } from './dom.js';
import { createTerminal } from './terminal.js';
import { createEditor } from './editor.js';
import { renderRailmap } from './railmap.js';
import { renderAreas } from './areas.js';
import { displayPath } from '../git/fs.js';
import { sfx } from '../core/sfx.js';

/**
 * @param {{
 *   sandbox: import('../git/shell.js').Sandbox,
 *   onChange: (info: { result?: Object, line?: string, saved?: string }) => Promise<void>|void,
 *   showTab: (id: 'guide'|'term'|'map') => void,
 *   quick?: string[],
 * }} o
 */
export function createBench({ sandbox, onChange, showTab, quick }) {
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
      await refresh();
      await onChange?.({ saved: abs });
    },
  });
  const terminal = createTerminal({
    sandbox,
    onRan: async (result, line) => {
      for (const e of result.effects) if (e.open) editor.open(e.open);
      const before = countStations(view);
      await refresh();
      const after = countStations(view);
      if (after > before) sfx.play('depart');
      else if (result.lines.some((l) => l.text.startsWith('CONFLICT'))) sfx.play('error');
      editor.reload();
      await onChange?.({ result, line });
    },
  });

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
    return view;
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
    showTab('term');
  }

  /** 説明のコマンドを押したら、ターミナルの入力欄に入れる */
  function useCommand(cmd) {
    showTab('term');
    terminal.insert(cmd);
  }

  const center = h('section', { class: 'yard__panel yard__center', id: 'yard-term', role: 'tabpanel', 'aria-labelledby': 'yard-tab-term' },
    editor.el,
    terminal.el,
    h('div', { class: 'quick', role: 'group', 'aria-label': 'よく使うコマンド' },
      (quick ?? ['git status', 'git add .', 'git commit -m ""', 'git log --oneline --graph --all', 'git branch', 'ls']).map((t) => h('button', {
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

  return { center, right, terminal, editor, refresh, useCommand, openFile, get view() { return view; } };
}

/** タブ（スマホ幅）。root の data-tab で見せる区切りを切り替える */
export const BENCH_TABS = [
  { id: 'guide', label: '説明' },
  { id: 'term', label: 'ターミナル' },
  { id: 'map', label: '路線図' },
];

export function createTabs(getRoot, { onTerm } = {}) {
  const buttons = BENCH_TABS.map((t) => h('button', {
    type: 'button', role: 'tab', class: 'yard__tab', id: `yard-tab-${t.id}`, 'aria-controls': `yard-${t.id}`,
    onclick: () => set(t.id),
  }, t.label));
  function set(id) {
    getRoot().dataset.tab = id;
    buttons.forEach((b, k) => b.setAttribute('aria-selected', String(BENCH_TABS[k].id === id)));
    if (id === 'term' && !window.matchMedia?.('(pointer: coarse)').matches) onTerm?.();
  }
  const el = h('div', { class: 'yard__tabs', role: 'tablist', 'aria-label': '表示の切り替え' }, buttons);
  return { el, set };
}

/** 中身を入れ替える（null や false は飛ばす） */
export function fill(el, ...children) {
  el.replaceChildren(...children.filter((c) => c !== null && c !== undefined && c !== false));
}

function countStations(view) {
  return view?.repo?.commits.filter((c) => !c.lost).length ?? 0;
}

/** 画面ができたあと、ターミナルに文字を打てるようにする（スマホではキーボードが勝手に出ないように、しない） */
export function focusTerminalLater(root, terminal) {
  requestAnimationFrame(() => {
    if (root.isConnected && !window.matchMedia?.('(pointer: coarse)').matches) terminal.focus();
  });
}
