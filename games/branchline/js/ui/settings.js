// ============================================================
// 設定画面
// - 音量・動きを減らす（変えたらすぐ保存）
// - セーブの書き出し・読み込み・初期化
// ============================================================

import { h, toast, confirmDialog } from './dom.js';
import { store } from '../core/state.js';
import { sfx } from '../core/sfx.js';

export function settingsScreen(game) {
  const backTo = game.previous === 'hq' && game.state ? 'hq' : 'title';
  const st = game.state;

  return h('section', { class: 'screen settings' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go(backTo) },
        backTo === 'hq' ? '← 指令室へ' : '← タイトルへ'),
    ),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '設定'),

    st ? playSettings(game) : h('p', { class: 'notice' },
      '音量と動きの設定は、ゲームを始めると変えられます。下の「読み込む」で、書き出しておいたセーブを入れることもできます。'),

    !game.testing && saveSettings(game),
  );
}

// ------------------------------------------------------------
// 音と動き
// ------------------------------------------------------------
function playSettings(game) {
  const st = game.state.settings;

  // 効果音の音量（0〜100 で見せ、0〜1 で保存する）
  const pct = Math.round(st.sound.se * 100);
  const out = h('output', { for: 'set-se', class: 'range__value' }, `${pct}`);
  const range = h('input', { id: 'set-se', type: 'range', min: '0', max: '100', step: '5', value: String(pct) });
  range.addEventListener('input', () => {
    out.textContent = range.value;
    sfx.setVolume(Number(range.value) / 100);
  });
  range.addEventListener('change', () => {
    st.sound.se = Number(range.value) / 100;
    game.save();
    sfx.play('select');
  });

  // 動きを減らす
  const motions = [
    { value: 'auto', label: '端末に合わせる' },
    { value: 'reduce', label: '減らす' },
    { value: 'full', label: '減らさない' },
  ];
  const motionGroup = h('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'motion-label' },
    motions.map((m) => {
      const id = `motion-${m.value}`;
      const input = h('input', { type: 'radio', name: 'motion', id, value: m.value, checked: st.motion === m.value });
      input.addEventListener('change', () => {
        st.motion = m.value;
        game.save();
        game.applySettings();
        toast(`動き：${m.label}`);
      });
      return h('span', { class: 'segmented__item' }, input, h('label', { for: id }, m.label));
    }),
  );

  return h('div', { class: 'settings__groups' },
    group('音',
      h('label', { class: 'field__label', for: 'set-se' }, '効果音の音量'),
      h('div', { class: 'range' }, range, out,
        h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => sfx.play('open') }, '試しに鳴らす')),
      h('p', { class: 'field__hint' }, '0 にすると鳴りません。音楽はまだありません（仕上げの段階で足します）。'),
    ),
    group('動き',
      h('p', { class: 'field__label', id: 'motion-label' }, '画面の動きを減らす'),
      motionGroup,
      h('p', { class: 'field__hint' }, '「端末に合わせる」は、パソコンやスマホの「視覚効果を減らす」設定に従います。'),
    ),
  );
}

// ------------------------------------------------------------
// セーブ：書き出す・読み込む・初期化
// ------------------------------------------------------------
function saveSettings(game) {
  const st = game.state;

  // 書き出す
  const exportBox = h('textarea', {
    id: 'export-text', class: 'field__text mono', rows: '4', readonly: true,
    placeholder: '「書き出す」を押すと、ここにセーブの文字列が出ます。',
  });
  const doExport = () => {
    game.save();
    exportBox.value = store.exportText(game.state);
    exportBox.select();
    sfx.play('ok');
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
    const a = h('a', { href: URL.createObjectURL(blob), download: `branchline-save-${today()}.txt` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // 読み込む
  const importBox = h('textarea', {
    id: 'import-text', class: 'field__text mono', rows: '4',
    placeholder: '書き出した文字列（BRANCHLINE-SAVE. で始まるもの）を貼り付けてください。',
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
      sfx.play('error');
      toast(e.message, 'error');
      return;
    }
    if (game.state) {
      const ok = await confirmDialog({
        title: 'セーブを読み込みますか？',
        body: `今のセーブ（社員番号 ${game.state.player.staffNo}）は、読み込んだセーブ（社員番号 ${data.player.staffNo || '—'}）で上書きされます。`,
        ok: '読み込む',
      });
      if (!ok) return;
    }
    game.state = data;
    game.loadError = null;
    game.save();
    game.applySettings();
    sfx.play('ok');
    toast('セーブを読み込みました');
    game.go('settings', {}, { keepPrevious: true });
  };

  // 初期化
  const doReset = async () => {
    const ok = await confirmDialog({
      title: 'セーブを初期化しますか？',
      body: 'このブラウザに保存されている Branch Line のセーブを消します。元に戻せません。残したいときは、先に「書き出す」でセーブを取っておいてください。',
      ok: '初期化する', danger: true,
    });
    if (!ok) return;
    store.remove();
    game.state = null;
    game.applySettings();
    toast('セーブを初期化しました');
    game.go('title');
  };

  return h('div', { class: 'settings__groups' },
    group('セーブ',
      h('p', { class: 'field__hint' },
        'セーブはこのブラウザの中（localStorage）に自動で保存されます。ほかの端末に移すときや、念のため取っておくときは書き出してください。'),

      st && h('div', { class: 'field' },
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

      st && h('div', { class: 'field field--danger' },
        h('p', { class: 'field__label' }, '初期化'),
        h('p', { class: 'field__hint' }, 'セーブを消して、はじめからにします。'),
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

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}
