import { h } from './dom.js';
import { data } from '../core/data.js';
import { recordOf } from '../systems/records.js';
import { readExif } from '../systems/exif.js';
import { judge, format, labels } from '../systems/judge.js';

function result(id, values) {
  const { status, checks } = judge(id, values);
  return h('div', {},
    h('h3', { class: 'sub' }, status),
    checks.map(({ key, target, match }) => h('p', {},
      match === null ? '不明' : match ? '✓ 一致' : '△ 違い', '　', labels[key], 'の目標　', target)),
    h('dl', { class: 'exposure-grid' }, Object.entries(labels).map(([key, label]) =>
      h('div', {}, h('dt', {}, label), h('dd', {}, format(key, values[key]))))),
    h('p', { class: 'field__hint' }, '判定はこの1枚の設定のみ。枚数や写りは自分で確認して「やった！」を押しましょう。'));
}

export function photoCheck(app, t) {
  const previous = recordOf(app.state, t.id).photo;
  const output = h('div', {}, previous && result(t.id, previous.values));
  const message = h('p', { role: 'status' }, previous ? '前回の記録' : '');
  const input = h('input', { type: 'file', accept: '.jpg,.jpeg,image/jpeg', 'aria-label': '撮影したJPEGを選ぶ',
    onchange: () => inspect(input.files) });
  async function inspect(files) {
    if (input.disabled) return;
    if (files.length !== 1) {
      message.textContent = 'JPEG を1枚だけ選んでください。';
      return;
    }
    const file = files[0];
    input.disabled = true;
    message.textContent = '読み取り中…';
    try {
      const values = readExif(await file.slice(0, 2 ** 20).arrayBuffer());
      if (!input.isConnected) return;
      if (!Object.keys(values).length) {
        message.textContent = '設定が読めません。加工前のカメラの JPEG を選んでください。記録は変更していません。';
        return;
      }
      const photo = { values, status: judge(t.id, values).status };
      app.state.themes[t.id] = { ...recordOf(app.state, t.id), photo };
      output.replaceChildren(result(t.id, values));
      message.textContent = app.save() ? 'この1枚の設定と結果を記録しました。' : '保存できませんでした。';
    } catch {
      message.textContent = '読み取れませんでした。別の JPEG をお試しください。';
    } finally {
      input.value = '';
      input.disabled = false;
    }
  }
  const zone = h('section', { class: 'photo-check group' },
    h('h2', { class: 'sub' }, '写真で設定を確かめる'),
    h('p', {}, 'カメラで撮った JPEG を1枚、ここにドロップするか選んでください。'),
    h('label', { class: 'pick-jpeg btn btn--ghost' }, 'JPEG を選ぶ', input), h('p', { class: 'field__hint' }, '写真は送信しません。このブラウザに残るのは、お題ごとの最新の設定値と判定だけです。'),
    message, output);
  zone.ondragover = event => {
    event.preventDefault();
    zone.classList.add('is-over');
  };
  zone.ondragleave = event => {
    if (!zone.contains(event.relatedTarget)) zone.classList.remove('is-over');
  };
  zone.ondrop = event => {
    event.preventDefault();
    zone.classList.remove('is-over');
    return inspect(event.dataTransfer.files);
  };
  return zone;
}

export function logScreen(app) {
  const entries = data.themes.filter(t => {
    const r = recordOf(app.state, t.id);
    return r.done || r.note || r.photo;
  });
  return h('section', { class: 'screen' },
    h('button', { class: 'btn btn--ghost btn--small', onclick: () => app.go('top') }, '← トップへ'),
    h('p', { class: 'kicker' }, 'Log'),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '撮影の記録'),
    h('p', { class: 'lead' }, entries.length ? 'お題を開くと設定の詳細を確認できます。' : 'お題を開いて JPEG を選ぶか、メモや「やった！」を残すとここに並びます。'),
    h('ul', { class: 'tlist__items' }, entries.map(t => {
      const r = recordOf(app.state, t.id);
      return h('li', {}, h('button', { class: 'titem', onclick: () => app.go('theme', { id: t.id }) },
        h('span', { class: 'titem__main' },
          h('span', { class: 'titem__title' }, r.done ? '済　' : '', t.title),
          r.photo && h('span', { class: 'titem__meta' }, r.photo.status),
          r.note && h('span', { class: 'titem__meta log-note' }, r.note))));
    })),
    h('button', { class: 'btn btn--ghost', onclick: () => app.go('themes') }, 'お題を選ぶ →'));
}
