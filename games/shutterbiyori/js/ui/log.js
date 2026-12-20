import { h } from './dom.js';
import { data } from '../core/data.js';
import { recordOf } from '../systems/records.js';
import { readExif } from '../systems/exif.js';
import { judge, format, labels } from '../systems/judge.js';

function result(id, photos) {
  const checks = photos.map(p => judge(id, p.values).checks);
  return h('div', {},
    checks[0].map(({ key, target }) => h('p', {}, labels[key], 'の目標　', target)),
    photos.length > 2 && h('p', { class: 'field__hint' }, '表が収まらないときは左右にスクロールできます。'),
    h('div', { class: 'photo-table', tabindex: 0, role: 'region', 'aria-label': '写真ごとの撮影設定' },
      h('table', { style: '--count:' + photos.length },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '選択順'),
          photos.map((_, i) => h('th', { scope: 'col' }, (i + 1) + '枚目')))),
        h('tbody', {},
          h('tr', {}, h('th', { scope: 'row' }, '判定'), photos.map(p => h('td', {}, p.status))),
          Object.entries(labels).map(([key, label]) => h('tr', {},
            h('th', { scope: 'row' }, label),
            photos.map(({ values }, i) => {
              const match = checks[i].find(c => c.key === key)?.match;
              return h('td', { 'data-match': String(match) },
                match === true ? '✓ ' : match === false ? '△ ' : '', format(key, values[key]));
            })))))),
    h('p', { class: 'field__hint' }, '✓ は目標と一致、△ は違いあり。判定は1枚ごとです。必要な設定がすべてそろったか、写りがどう変わったかは自分で確認しましょう。'));
}

export async function readPhotos(id, files) {
  const photos = [];
  for (const file of files) {
    const values = readExif(await file.slice(0, 2 ** 20).arrayBuffer());
    if (!Object.keys(values).length) throw new Error((photos.length + 1) + '枚目の設定が読めません。');
    photos.push({ values, status: judge(id, values).status });
  }
  return photos;
}

export function photoCheck(app, t) {
  const previous = recordOf(app.state, t.id).photos;
  if (app.testing) return h('section', { class: 'photo-check group' },
    h('h2', { class: 'sub' }, '架空の撮影設定'),
    previous?.length ? result(t.id, previous) : null);
  const output = h('div', {}, previous?.length ? result(t.id, previous) : null);
  const message = h('p', { role: 'status' }, previous?.length ? '前回の記録（' + previous.length + '枚）' : '');
  const input = h('input', { type: 'file', multiple: true, accept: '.jpg,.jpeg,image/jpeg', 'aria-label': '撮影したJPEGを選ぶ（複数可）',
    onchange: () => inspect(input.files) });
  async function inspect(files) {
    if (input.disabled || !files.length) return;
    input.disabled = true;
    message.textContent = '読み取り中…';
    try {
      const photos = await readPhotos(t.id, Array.from(files));
      if (!input.isConnected) return;
      const table = result(t.id, photos);
      const records = app.state.themes;
      const before = records[t.id];
      records[t.id] = { ...recordOf(app.state, t.id), photos };
      if (!app.save()) {
        if (before) records[t.id] = before;
        else delete records[t.id];
        message.textContent = '保存できませんでした。前の記録を残しました。';
        return;
      }
      output.replaceChildren(table);
      message.textContent = photos.length + '枚の設定と判定を記録しました。';
    } catch (error) {
      message.textContent = error.message + ' 加工前の JPEG を選び直してください。記録は変更していません。';
    } finally {
      input.value = '';
      input.disabled = false;
    }
  }
  const zone = h('section', { class: 'photo-check group' },
    h('h2', { class: 'sub' }, 'JPEGの設定を比較する'),
    h('p', {}, '比べたい JPEG をまとめて選ぶか、ここにドロップしてください。'),
    h('label', { class: 'pick-jpeg btn btn--ghost' }, 'JPEG を選ぶ（複数可）', input), h('p', { class: 'field__hint' }, '写真は送信しません。選び直すと、このお題の設定と判定を今回の分に置き換えます。写真やファイル名は保存しません。'),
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
    return r.done || r.note || r.photos?.length;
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
          r.photos?.length ? h('span', { class: 'titem__meta' }, r.photos.length === 1 ? r.photos[0].status : r.photos.length + '枚を比較') : null,
          r.note && h('span', { class: 'titem__meta log-note' }, r.note))));
    })),
    h('button', { class: 'btn btn--ghost', onclick: () => app.go('themes') }, 'お題を選ぶ →'));
}
