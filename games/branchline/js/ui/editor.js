// ============================================================
// ファイルを書き換える簡単なエディタ（設計書 4.2 の中央）
// ターミナルで edit <ファイル> と打つか、3つの場所の一覧でファイルの名前を押すと開く。
// 保存すると、画面の中の作業フォルダのファイルが書き換わる（本物の PC には触らない）。
// ============================================================

import { h } from './dom.js';
import { displayPath } from '../git/fs.js';

/**
 * @param {{ sandbox, onSaved: (abs: string) => void, onClose?: () => void }} o
 */
export function createEditor({ sandbox, onSaved, onClose }) {
  const title = h('p', { class: 'editor__name mono' });
  const state = h('span', { class: 'editor__state' });
  const area = h('textarea', {
    class: 'editor__text', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off',
    'aria-label': 'ファイルの中身',
  });
  const hint = h('p', { class: 'editor__hint' });
  const saveBtn = h('button', { type: 'button', class: 'btn btn--primary btn--small' }, '保存');
  const closeBtn = h('button', { type: 'button', class: 'btn btn--ghost btn--small' }, '閉じる');
  const el = h('section', { class: 'editor', hidden: true, 'aria-label': 'エディタ' },
    h('div', { class: 'editor__bar' },
      h('span', { class: 'editor__label' }, 'エディタ'),
      title, state,
      h('span', { class: 'editor__actions' }, closeBtn, saveBtn),
    ),
    area,
    hint,
  );

  let path = null;
  let original = '';

  const conflictHint = '衝突の印（<<<<<<< ======= >>>>>>>）の行を消して、残したい中身だけにしてから保存し、git add で「解決した」と知らせます。';

  function refreshState() {
    const changed = area.value !== original;
    state.textContent = changed ? '● 未保存' : '';
    hint.textContent = /^(<<<<<<<|=======|>>>>>>>)/m.test(area.value)
      ? conflictHint
      : 'Ctrl+S（Mac は ⌘S）でも保存できます。保存しただけではステージに載りません（git add が要ります）。';
  }

  function open(abs) {
    path = abs;
    const text = sandbox.readFile(abs);
    original = text ?? '';
    area.value = original;
    title.textContent = displayPath(abs) + (text === null ? '（新しいファイル）' : '');
    el.hidden = false;
    refreshState();
    area.focus({ preventScroll: true });
    area.setSelectionRange(0, 0);
    area.scrollTop = 0;
    el.scrollIntoView({ block: 'nearest' });
  }

  function save() {
    if (!path) return;
    let text = area.value.replace(/\r\n/g, '\n');
    // 多くのエディタと同じく、最後に改行がなければ足す（空のファイルはそのまま）
    if (text && !text.endsWith('\n')) text += '\n';
    if (!sandbox.writeFile(path, text)) {
      hint.textContent = '保存できませんでした（置くフォルダがありません）。';
      return;
    }
    original = text;
    area.value = text;
    title.textContent = displayPath(path);
    refreshState();
    onSaved?.(path);
  }

  function close() {
    el.hidden = true;
    path = null;
    onClose?.();
  }

  area.addEventListener('input', refreshState);
  area.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab' && !e.shiftKey) {
      // Tab で空白2つ（フォーカスの移動は Shift+Tab と Esc で）
      e.preventDefault();
      area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
      refreshState();
    }
  });
  saveBtn.addEventListener('click', save);
  closeBtn.addEventListener('click', close);

  return {
    el, open, close, save,
    /** ほかの操作（git restore など）でファイルが変わったら、未保存でなければ読み直す */
    reload() {
      if (!path || area.value !== original) return;
      const text = sandbox.readFile(path);
      if (text === null) { title.textContent = `${displayPath(path)}（今はありません）`; return; }
      original = text;
      area.value = text;
      refreshState();
    },
    get path() { return path; },
  };
}
