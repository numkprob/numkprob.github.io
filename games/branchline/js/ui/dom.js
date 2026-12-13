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
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** SVG の部品を作る（h の SVG 版） */
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue;
    el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** 画面の下に短い知らせを出す（読み上げソフトにも伝わる） */
export function toast(text, kind = '') {
  const box = document.getElementById('toast');
  if (!box) return;
  const item = h('p', { class: `toast__item ${kind ? `toast__item--${kind}` : ''}` }, text);
  box.append(item);
  setTimeout(() => item.classList.add('toast__item--out'), 2600);
  setTimeout(() => item.remove(), 3000);
}

/**
 * 確認の窓を出す。「はい」なら true、「やめる」や Esc なら false。
 * @param {{title: string, body: string, ok?: string, cancel?: string, danger?: boolean}} o
 */
export function confirmDialog({ title, body, ok = 'はい', cancel = 'やめる', danger = false }) {
  return new Promise((resolve) => {
    const okBtn = h('button', { type: 'button', class: `btn ${danger ? 'btn--danger' : 'btn--primary'}` }, ok);
    const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, cancel);
    const dlg = h('dialog', { class: 'dialog', 'aria-labelledby': 'dialog-title' },
      h('h2', { id: 'dialog-title', class: 'dialog__title' }, title),
      h('p', { class: 'dialog__body' }, body),
      h('div', { class: 'dialog__actions' }, cancelBtn, okBtn),
    );
    const finish = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    okBtn.addEventListener('click', () => finish(true));
    cancelBtn.addEventListener('click', () => finish(false));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
    document.body.append(dlg);
    dlg.showModal();
    cancelBtn.focus(); // 危ない操作に備え、最初は「やめる」に合わせておく
  });
}

/** 動きを減らすか（設定 → 端末の設定の順に見る） */
export function reducedMotion() {
  const m = document.documentElement.dataset.motion;
  if (m === 'reduce') return true;
  if (m === 'full') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** 日時を「2026/12/13 14:05」の形にする */
export function formatDateTime(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
