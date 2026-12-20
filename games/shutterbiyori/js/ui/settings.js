import { data as catalog } from '../core/data.js';
import { unlockCards } from '../systems/cards.js';
// ============================================================
// 設定画面
// - 文字の大きさ・動きを減らす（変えたらすぐ保存）
// - セーブの書き出し・読み込み・初期化
// ============================================================

import { h, toast, confirmDialog, todayStamp } from './dom.js';
import { store, createNewSave } from '../core/state.js';

export function settingsScreen(app) {
  return h('section', { class: 'screen settings' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => app.go('top') }, '← トップへ'),
    ),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '設定'),
    gearSettings(app),
    viewSettings(app),
    !app.testing && saveSettings(app),
  );
}

// ------------------------------------------------------------
// 機材（段階1では作者の機材に決め打ち。お題と解説はこの機材に合わせてある）
// ------------------------------------------------------------
function gearSettings() {
  return h('div', { class: 'settings__groups' },
    group('機材',
      h('dl', { class: 'gear' },
        h('div', {}, h('dt', {}, 'カメラ'), h('dd', {}, 'Nikon Z fc')),
        h('div', {}, h('dt', {}, 'レンズ'), h('dd', {}, 'NIKKOR Z DX 16-50mm f/3.5-6.3 VR（キットレンズ）')),
        h('div', {}, h('dt', {}, '撮る形式'), h('dd', {}, 'RAW＋FINE（RAW と JPEG を両方残す）')),
      ),
      h('p', { class: 'field__hint' }, 'お題と解説は、この機材に合わせてあります。レンズの設定は固定です。'),
    ),
  );
}

// ------------------------------------------------------------
// 見え方：文字の大きさと動き
// ------------------------------------------------------------
function viewSettings(app) {
  const st = app.state.settings;

  const textGroup = segmented('text', '文字の大きさ', st.text, [
    { value: 'normal', label: 'ふつう' },
    { value: 'large', label: '大きい' },
  ], (v, label) => {
    st.text = v;
    app.save();
    app.applySettings();
    toast(`文字の大きさ：${label}`);
  });

  const motionGroup = segmented('motion', '画面の動きを減らす', st.motion, [
    { value: 'auto', label: '端末に合わせる' },
    { value: 'reduce', label: '減らす' },
    { value: 'full', label: '減らさない' },
  ], (v, label) => {
    st.motion = v;
    app.save();
    app.applySettings();
    toast(`動き：${label}`);
  });

  return h('div', { class: 'settings__groups' },
    group('見え方',
      textGroup,
      h('p', { class: 'field__hint' }, '外でスマホを見ながら撮るときは「大きい」が読みやすくなります。'),
      motionGroup,
      h('p', { class: 'field__hint' }, '「端末に合わせる」は、パソコンやスマホの「視覚効果を減らす」設定に従います。'),
    ),
  );
}

/** いくつかの中から1つ選ぶ部品 */
function segmented(name, label, current, options, onChange) {
  const labelId = `${name}-label`;
  return h('div', { class: 'field' },
    h('p', { class: 'field__label', id: labelId }, label),
    h('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': labelId },
      options.map((o) => {
        const id = `${name}-${o.value}`;
        const input = h('input', { type: 'radio', name, id, value: o.value, checked: current === o.value });
        input.addEventListener('change', () => onChange(o.value, o.label));
        return h('span', { class: 'segmented__item' }, input, h('label', { for: id }, o.label));
      }),
    ),
  );
}

// ------------------------------------------------------------
// セーブ：書き出す・読み込む・初期化
// ------------------------------------------------------------
function saveSettings(app) {
  const exportBox = h('textarea', {
    id: 'export-text', class: 'field__text mono', rows: '4', readonly: true,
    placeholder: '「書き出す」を押すと、ここにセーブの文字列が出ます。',
  });
  const doExport = () => {
    app.save();
    exportBox.value = store.exportText(app.state);
    exportBox.select();
  };
  const doCopy = async () => {
    if (!exportBox.value) doExport();
    try {
      await navigator.clipboard.writeText(exportBox.value);
      toast('コピーしました');
    } catch {
      exportBox.select();
      toast('コピーできませんでした。文字列を選んで手でコピーしてください', 'error');
    }
  };
  const doDownload = () => {
    if (!exportBox.value) doExport();
    const blob = new Blob([exportBox.value], { type: 'text/plain' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `shutterbiyori-save-${todayStamp()}.txt` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importBox = h('textarea', {
    id: 'import-text', class: 'field__text mono', rows: '4',
    placeholder: '書き出した文字列（SHUTTERBIYORI-SAVE. で始まるもの）を貼り付けてください。',
  });
  const fileInput = h('input', { type: 'file', accept: '.txt,.json,text/plain,application/json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (file) importBox.value = await file.text();
    fileInput.value = '';
  });
  const doImport = async () => {
    let data;
    try {
      data = store.importText(importBox.value);
    } catch (e) {
      toast(e.message, 'error');
      return;
    }
    const ok = await confirmDialog({
      title: 'セーブを読み込みますか？',
      body: '今の記録（お題の記録・設定）は、読み込んだセーブで上書きされます。',
      ok: '読み込む',
    });
    if (!ok) return;
    unlockCards(data, catalog.cards);
    app.state = data;
    app.save();
    app.applySettings();
    toast('セーブを読み込みました');
    app.go('settings');
  };

  const doReset = async () => {
    const ok = await confirmDialog({
      title: 'セーブを初期化しますか？',
      body: 'このブラウザに保存されているシャッター日和の記録を消します。元に戻せません。残したいときは、先に「書き出す」でセーブを取っておいてください。',
      ok: '初期化する', danger: true,
    });
    if (!ok) return;
    store.remove();
    app.state = createNewSave();
    app.save();
    app.applySettings();
    toast('セーブを初期化しました');
    app.go('top');
  };

  return h('div', { class: 'settings__groups' },
    group('セーブ',
      h('p', { class: 'field__hint' },
        '記録はこのブラウザに保存します。クラウド保存や自動同期にはメモ・撮影設定・判定も含まれます。写真そのものは送りません。控えが必要なときは書き出してください。'),
      h('portfolio-sync-summary', { role: 'status' }),
      h('a', { href: '../../account.html#sync-title' }, 'マイページで同期設定を確認'),
      h('div', { class: 'field' },
        h('label', { class: 'field__label', for: 'export-text' }, '書き出す'),
        exportBox,
        h('div', { class: 'field__actions' },
          h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: doExport }, '書き出す'),
          h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: doCopy }, 'コピー'),
          h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: doDownload }, 'ファイルに保存'),
        ),
      ),
      h('div', { class: 'field' },
        h('label', { class: 'field__label', for: 'import-text' }, '読み込む'),
        importBox,
        h('div', { class: 'field__actions' },
          h('button', { type: 'button', class: 'btn btn--primary btn--small', onclick: doImport }, '読み込む'),
          fileInput,
          h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => fileInput.click() }, 'ファイルから'),
        ),
      ),
      h('div', { class: 'field field--danger' },
        h('p', { class: 'field__label' }, '初期化'),
        h('p', { class: 'field__hint' }, '記録を消して、はじめからにします。'),
        h('div', { class: 'field__actions' },
          h('button', { type: 'button', class: 'btn btn--danger btn--small', onclick: doReset }, 'セーブを初期化する'),
        ),
      ),
    ),
  );
}

function group(title, ...children) {
  return h('section', { class: 'group' }, h('h2', { class: 'group__title' }, title), ...children);
}
