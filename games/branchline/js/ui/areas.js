// ============================================================
// 3つの場所（設計書 2.2・4.2 の右）
//   作業フォルダ（車庫で組み立て中の車両） —add→ ステージ（発車を待つホーム） —commit→ リポジトリ（HEAD の駅）
// ファイルごとに、3つの場所それぞれの中身の番号（blob のハッシュの頭7文字）を並べる。
// 番号が同じなら中身も同じ。違う所が「次にすること」の手がかりになる。
// ============================================================

import { h, s } from './dom.js';

function place(label, caption, path, tip) {
  return h('span', { class: 'areas__place', title: tip },
    s('svg', { viewBox: '0 0 36 24', width: 36, height: 24, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' },
      s('path', { d: path })),
    label, h('small', {}, caption));
}

const WT = {
  same: null,
  modified: { text: '変更あり', tip: '作業フォルダで書き換えたが、まだ add していない', tone: 'warn' },
  untracked: { text: '未追跡', tip: 'Git がまだ知らないファイル。git add で追跡を始める', tone: 'warn' },
  deleted: { text: '消した', tip: '作業フォルダから消した（まだ add していない）', tone: 'warn' },
  conflict: { text: '衝突中', tip: '合流で衝突した。直して git add する', tone: 'danger' },
  ignored: { text: '無視', tip: '.gitignore で無視しているファイル', tone: 'muted' },
};
const IDX = {
  same: null,
  staged: { text: '載せた', tip: '次のコミットに入る（HEAD と違う）', tone: 'ok' },
  'staged-delete': { text: '消す予定', tip: '次のコミットで消える', tone: 'ok' },
  conflict: { text: '衝突', tip: '衝突が解けるまでホームに載らない', tone: 'danger' },
};

/**
 * @param {Object} view Sandbox.view()
 * @param {{ onOpen: (path: string) => void }} o
 */
export function renderAreas(view, { onOpen } = {}) {
  const repo = view.repo;
  if (!repo) return h('p', { class: 'areas__empty' }, 'リポジトリができると、ここに3つの場所が出ます。');

  const head = repo.head;
  const headText = head.hash
    ? `${head.detached ? '札なし' : head.branch} の駅 ${head.hash.slice(0, 7)}`
    : `${head.branch}（まだ駅なし）`;

  const files = repo.files.filter((f) => f.wtState !== 'ignored' || f.idx || f.head);
  const ignored = repo.files.filter((f) => f.wtState === 'ignored' && !f.idx && !f.head);

  const cell = (hash, badge, extra = '') => h('td', { class: `areas__cell ${extra}` },
    hash ? h('span', { class: 'mono areas__hash' }, hash.slice(0, 7)) : h('span', { class: 'areas__none', 'aria-label': 'なし' }, '—'),
    badge ? h('span', { class: `areas__badge is-${badge.tone}`, title: badge.tip }, badge.text) : null,
  );

  const rows = files.map((f) => h('tr', { class: f.conflict ? 'is-conflict' : '' },
    h('th', { scope: 'row', class: 'areas__file' },
      h('button', { type: 'button', class: 'areas__open mono', title: 'エディタで開く', onclick: () => onOpen?.(f.path) }, f.path)),
    cell(f.wt, WT[f.wtState], f.wt !== f.idx ? 'is-diff' : ''),
    cell(f.idx, IDX[f.idxState], f.idx !== f.head ? 'is-diff' : ''),
    cell(f.head, null),
  ));

  return h('div', { class: 'areas' },
    h('div', { class: 'areas__flow', 'aria-hidden': 'true' },
      place('作業フォルダ', '車庫・編集', 'M3 5H14L17 8H33V21H3Z M4 11H32', '今のファイル'),
      h('span', { class: 'areas__arrow' }, 'add →'),
      place('ステージ', 'ホーム・選択', 'M6 3H30V17H6Z M11 10L16 14L24 6 M3 21H33', '次の駅に入れる内容'),
      h('span', { class: 'areas__arrow' }, 'commit →'),
      place('リポジトリ', headText, 'M1 12H10 M26 12H35 M10 12A8 8 0 1 0 26 12A8 8 0 1 0 10 12 M16 12H20', '駅に記録した内容'),
    ),
    files.length
      ? h('div', { class: 'areas__scroll' }, h('table', { class: 'areas__table' },
        h('caption', { class: 'visually-hidden' }, '3つの場所にあるファイルの中身の番号'),
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, 'ファイル'),
          h('th', { scope: 'col' }, '作業フォルダ'),
          h('th', { scope: 'col' }, 'ステージ'),
          h('th', { scope: 'col' }, 'HEAD'),
        )),
        h('tbody', {}, rows),
      ))
      : h('p', { class: 'areas__empty' }, 'ファイルはまだありません。echo 文字 > a.txt か、edit a.txt で作れます。'),
    ignored.length ? h('p', { class: 'areas__ignored' }, `.gitignore で無視：${ignored.map((f) => f.path).join('、')}`) : null,
    h('p', { class: 'areas__note' }, '番号は中身から計算した blob のハッシュ（頭7文字）。番号が同じなら中身も同じです。'),
  );
}
