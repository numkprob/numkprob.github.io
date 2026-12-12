// ============================================================
// 画面づくりの小さな道具
// ============================================================

/**
 * HTML の部品を作る。
 * 例：h('button', { class: 'btn', onclick: fn }, 'はじめから')
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2), value);
    } else if (key === 'class') {
      el.className = value;
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, value);
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** 中国語の部分（lang="zh-CN" を付けて簡体字のフォントで出す） */
export function zh(text, cls = '') {
  return h('span', { lang: 'zh-CN', class: cls }, text);
}

/**
 * 確認の小窓。「はい」なら true を返す。
 * ブラウザ標準の confirm() は見た目を変えられないので、<dialog> で作る。
 */
export function confirmDialog(message, { ok = 'はい', cancel = 'やめる', danger = false } = {}) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'dialog' },
      h('p', { class: 'dialog__msg' }, message),
      h('div', { class: 'dialog__actions' },
        h('button', { class: 'btn btn--ghost', value: 'cancel', onclick: () => dialog.close('cancel') }, cancel),
        h('button', { class: danger ? 'btn btn--danger' : 'btn', value: 'ok', onclick: () => dialog.close('ok') }, ok),
      ),
    );
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok');
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** 画面の下に短く出るお知らせ */
export function toast(message) {
  const el = h('div', { class: 'toast', role: 'status' }, message);
  document.body.append(el);
  setTimeout(() => el.classList.add('toast--out'), 1800);
  setTimeout(() => el.remove(), 2300);
}

/** 日時を「12/12 20:31」のように短く出す */
export function formatTime(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
