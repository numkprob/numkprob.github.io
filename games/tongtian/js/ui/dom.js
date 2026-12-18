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
 * 字の上にピンインを出す（<ruby> ＝ふりがな）。showPinyin が false なら字だけ。
 * 例：ruby('你好', 'nǐ hǎo')
 */
export function ruby(hanzi, pinyin, showPinyin = true, cls = '') {
  if (!showPinyin || !pinyin) return zh(hanzi, cls);
  return h('ruby', { lang: 'zh-CN', class: cls }, hanzi, h('rt', {}, pinyin));
}

/** 少し待つ */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 動きを減らす設定になっているか */
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** 音を鳴らすボタン（▶）。onPlay は Promise を返す関数 */
export function playButton(onPlay, label = '音を聞く', cls = '') {
  const btn = h('button', { type: 'button', class: `play ${cls}`, 'aria-label': label, title: label }, '▶');
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    btn.classList.add('play--on');
    await onPlay();
    btn.classList.remove('play--on');

  });
  return btn;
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

/** 通知を同じ列に並べ、加入や昇級の表示が重ならないようにする。 */
export function appendNotice(el) {
  let stack = document.querySelector('.toast-stack');
  if (!stack) {
    stack = h('div', { class: 'toast-stack' });
    document.body.append(stack);
  }
  stack.append(el);
}

/** 画面の上に短く出るお知らせ */
export function toast(message, duration = 1800) {
  const el = h('div', { class: 'toast', role: 'status' }, message);
  appendNotice(el);
  setTimeout(() => el.classList.add('toast--out'), duration);
  setTimeout(() => el.remove(), duration + 500);
}

/** 日時を「12/12 20:31」のように短く出す */
export function formatTime(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
