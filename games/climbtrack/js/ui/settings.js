// ============================================================
// 設定画面（設計書 docs/climbtrack-design.md 3.8）
// - 見え方：文字の大きさ
// - 保存の状態：使っている容量・消されにくい保存・記録の件数
// - 書き出し・読み込み（ファイル）
// - iPhone のホーム画面に追加する手順
// - 記録をすべて消す
// ============================================================

import { h, toast, confirmDialog } from './dom.js';
import { shareGlyph, addHomeGlyph } from './icons.js';
import { TEXT_SIZES, mergeSettings } from '../core/state.js';
import { storageStatus, requestPersist, formatBytes, usagePercent, persistLabel } from '../core/storage.js';
import { exportBackup, parseBackup, applyBackup, backupFileName, BACKUP_STORES } from '../core/backup.js';
import { STORE_NAMES, DB_VERSION } from '../core/db.js';
import { VERSION } from '../core/catalog.js';

/** 保存先の名前を、人に見せる言葉にする */
export const STORE_LABELS = { sessions: 'セッション', problems: '課題', posts: '投稿', videos: '動画', wellness: '体調', pain: '痛み（日数）', measurements:'能力測定', goals:'目標', favorites:'お気に入りジム' };

export function settingsScreen(app) {
  return h('section', { class: 'screen settings' },
    h('h1', { class: 'screen__title', tabindex: '-1' }, '設定'),
    app.canPlaytest && h('a',{class:'btn btn--ghost',href:'?playtest'},'検証モード'),
    !app.demo && h('a',{class:'btn btn--ghost',href:'?demo'},'架空のデータで試す'),
    viewGroup(app),
    !app.demo && storageGroup(app),
    !app.demo && backupGroup(app),
    homeGroup(),
    !app.demo && dangerGroup(app),
    h('p', { class: 'version' }, `climbtrack · v${VERSION} · 記録の保存場所 v${DB_VERSION}`),
  );
}

// ------------------------------------------------------------
// 見え方
// ------------------------------------------------------------
function viewGroup(app) {
  const st = app.state.settings;
  return group('見え方',
    segmented('text', '文字の大きさ', st.text, TEXT_SIZES, (v, label) => {
      st.text = v;
      app.save();
      app.applySettings();
      toast(`文字の大きさ：${label}`);
    }),
    h('p', { class: 'field__hint' }, 'ジムで汗をかいた手で操作するときは、大きい文字のほうが押し間違えにくくなります。'),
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
// 保存の状態
// ------------------------------------------------------------
function storageGroup(app) {
  const list = h('dl', { class: 'facts', 'aria-live': 'polite' }, h('div', {}, h('dt', {}, '調べています…'), h('dd', {}, '')));

  const refresh = async () => {
    const [status, counts] = await Promise.all([storageStatus(), app.db.counts()]);
    const pct = usagePercent(status.usage, status.quota);
    const rows = [
      ['使っている容量', status.usage === null ? 'このブラウザでは調べられません' : formatBytes(status.usage)],
      ['使える量の目安', status.quota === null ? '—' : `${formatBytes(status.quota)}${pct === null ? '' : `（いま ${pct}%）`}`],
      ['消されにくい保存', persistLabel(status.persisted)],
      ['記録の件数', STORE_NAMES.map((s) => `${STORE_LABELS[s]} ${counts[s]}`).join(' · ')],
    ];
    list.replaceChildren(...rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
    list.dataset.persisted = String(status.persisted);
  };

  const askPersist = async () => {
    const r = await requestPersist();
    app.persisted = r;
    if (r === true) toast('消されにくい保存が許可されました');
    else if (r === false) toast('ブラウザが許可しませんでした（ホーム画面に追加すると許されやすくなります）', 'error');
    else toast('このブラウザには、その仕組みがありません', 'error');
    refresh();
  };

  refresh();
  return group('保存の状態',
    h('p', { class: 'field__hint' },
      '記録と動画はこの端末に保存します。クラウド保存や自動同期には体調・痛み・測定値も含まれます。壁の写真と動画はクラウドに送りません。'),
    h('portfolio-sync-summary', { role: 'status' }),
    h('p',{class:'field__hint'},'フレンドへの共有対象は練習回数です。体調や痛みの内容、動画は表示されません。公開・非公開は相手ごとに切り替えられます。'),
    h('a',{href:'../../friends.html'},'フレンドごとの公開範囲を確認'),
    h('a', { href: '../../account.html#sync-title' }, 'マイページで同期設定を確認'),
    h('p', { class: 'field__hint' }, 'ブラウザは、容量が足りなくなるとサイトのデータを消すことがあります。「消されにくい保存」が許されていると、消される心配が減ります。'),
    list,
    h('div', { class: 'field__actions' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: refresh }, '調べ直す'),
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: askPersist }, '消されにくい保存をお願いする'),
    ),
  );
}

// ------------------------------------------------------------
// 書き出し・読み込み
// ------------------------------------------------------------
function backupGroup(app) {
  const doExport = async () => {
    try {
      const text = await exportBackup(app.db, app.state.settings);
      const blob = new Blob([text], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: backupFileName() });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('記録をファイルに書き出しました');
    } catch (e) {
      toast(`書き出せませんでした：${e.message}`, 'error');
    }
  };

  const fileInput = h('input', {
    type: 'file', accept: '.json,application/json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true',
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    let parsed;
    try {
      parsed = parseBackup(await file.text());
    } catch (e) {
      toast(e.message, 'error');
      return;
    }
    const summary = BACKUP_STORES.map((s) => `${STORE_LABELS[s]} ${parsed.counts[s]}件`).join('・');
    const ok = await confirmDialog({
      title: '記録を読み込みますか？',
      body: `ファイルの中身：${summary}。今のこの端末の記録（${BACKUP_STORES.map((s) => STORE_LABELS[s]).join('・')}）は、ファイルの中身で置き換わります。動画はそのまま残ります。`,
      ok: '読み込む',
    });
    if (!ok) return;
    try {
      await applyBackup(app.db, parsed);
    } catch (e) {
      toast(`読み込めませんでした（記録は元のままです）：${e.message}`, 'error');
      return;
    }
    mergeSettings(app.state, parsed.settings);
    app.save();
    app.applySettings();
    toast('記録を読み込みました');
    app.go('settings');
  });

  return group('書き出し・読み込み',
    h('p', { class: 'field__hint' },
      '記録（セッション・課題・投稿・体調・痛み）と設定を、1つのファイル（.json）にします。壁の写真・印や体重なども入るので共有先に注意してください。機種を変えるときや、念のための控えに使ってください。動画は大きいので入りません。元の動画は iPhone の写真に残しておいてください。'),
    h('div', { class: 'field__actions' },
      h('button', { type: 'button', class: 'btn btn--primary btn--small', onclick: doExport }, 'ファイルに書き出す'),
      fileInput,
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => fileInput.click() }, 'ファイルから読み込む'),
    ),
  );
}

// ------------------------------------------------------------
// ホーム画面に追加する手順（iPhone の Safari）
// ------------------------------------------------------------
function homeGroup() {
  const standalone = globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.navigator?.standalone === true;
  return group('ホーム画面に追加する（iPhone）',
    standalone
      ? h('p', { class: 'notice notice--ok' }, 'いまはホーム画面から開いています。このまま使えます。')
      : h('p', { class: 'field__hint' }, 'ホーム画面に追加すると、アプリのように全画面で開けて、記録も消されにくくなります。'),
    h('ol', { class: 'howto' },
      h('li', {}, h('span', {}, 'iPhone の ', h('b', {}, 'Safari'), ' でこのページを開く')),
      h('li', {}, h('span', {}, '画面の下（または上）の ', shareGlyph(), h('b', {}, '共有'), ' を押す')),
      h('li', {}, h('span', {}, '一覧を下へ送り、', addHomeGlyph(), h('b', {}, 'ホーム画面に追加'), ' を押す')),
      h('li', {}, h('span', {}, '名前が「climbtrack」になっていることを確かめて、', h('b', {}, '追加'), ' を押す')),
    ),
    h('p', { class: 'field__hint' }, 'ホーム画面に追加したアプリと Safari で開いたページは、記録の置き場所が別になります。記録は、ホーム画面のアプリのほうで付けてください。'),
  );
}

// ------------------------------------------------------------
// 記録をすべて消す
// ------------------------------------------------------------
function dangerGroup(app) {
  const doClear = async () => {
    const ok = await confirmDialog({
      title: '記録をすべて消しますか？',
      body: 'この端末に保存した climbtrack の記録（セッション・課題・投稿・体調・痛み・動画・測定・目標・お気に入りジム）を消します。元に戻せません。残したいときは、先に「ファイルに書き出す」で控えを取ってください（動画は控えに入りません）。',
      ok: 'すべて消す', danger: true,
    });
    if (!ok) return;
    try {
      await app.db.replace(Object.fromEntries(STORE_NAMES.map((s) => [s, []])));
    } catch (e) {
      toast(`消せませんでした：${e.message}`, 'error');
      return;
    }
    toast('記録をすべて消しました');
    app.go('settings');
  };
  return group('記録を消す',
    h('div', { class: 'field field--danger' },
      h('p', { class: 'field__hint' }, '設定（文字の大きさ）は残ります。'),
      h('div', { class: 'field__actions' },
        h('button', { type: 'button', class: 'btn btn--danger btn--small', onclick: doClear }, '記録をすべて消す'),
      ),
    ),
  );
}

function group(title, ...children) {
  return h('section', { class: 'group' }, h('h2', { class: 'group__title' }, title), ...children);
}
