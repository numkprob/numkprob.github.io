import { h } from './dom.js';
import { decodeShots, shotPair } from './shot-pair.js';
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

export function photoCheck(app, t, openMemo) {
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
      const selected = Array.from(files);
      const photos = await readPhotos(t.id, selected);
      const shots = await decodeShots(selected);
      if (!input.isConnected) return;
      const table = result(t.id, photos);
      const pair = shotPair(shots, photos, openMemo);
      const records = app.state.themes;
      const before = records[t.id];
      records[t.id] = { ...recordOf(app.state, t.id), photos };
      if (!app.save()) {
        if (before) records[t.id] = before;
        else delete records[t.id];
        message.textContent = '保存できませんでした。前の記録を残しました。';
        return;
      }
      output.replaceChildren(pair, photos.length > 1
        ? h('details', {class:'all-shots'}, h('summary', {}, '全' + photos.length + '枚の設定と目標判定を見る'), table)
        : table);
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


const searchKey = value => value.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');

export function logScreen(app) {
  const entries = data.themes.flatMap(theme => {
    const record = recordOf(app.state, theme.id);
    return record.done || record.note || record.photos?.length ? [{ theme, record }] : [];
  });
  const chooseTheme = h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => app.go('themes') }, 'お題を選ぶ');
  const head = [
    h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => app.go('top') }, '← トップへ'),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '撮影の記録'),
  ];
  if (!entries.length) {
    return h('section', { class: 'screen' }, head,
      h('p', { class: 'lead' }, '記録はまだありません。お題を開き、JPEGの設定やメモを保存するとここに並びます。'),
      chooseTheme);
  }

  const query = h('input', { type: 'search', class: 'field__text', placeholder: '例：白い紙' });
  const compared = h('input', { type: 'checkbox' });
  const noted = h('input', { type: 'checkbox' });
  const count = h('p', { class: 'log-count', role: 'status' });
  const empty = h('p', { class: 'notice', hidden: true }, '条件に合う記録がありません。検索語を変えるか、絞り込みを解除してください。');
  const list = h('ul', { class: 'tlist__items' });
  const clear = h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => {
    query.value = '';
    compared.checked = false;
    noted.checked = false;
    render();
    query.focus();
  } }, '絞り込みを解除');

  function render() {
    const key = searchKey(query.value);
    const matches = entries.filter(({ theme, record }) =>
      (!key || searchKey(theme.title).includes(key) || searchKey(record.note ?? '').includes(key)) &&
      (!compared.checked || record.photos?.length >= 2) &&
      (!noted.checked || !!record.note?.trim()));
    count.textContent = matches.length + ' / ' + entries.length + '件';
    empty.hidden = matches.length > 0;
    list.hidden = !matches.length;
    clear.disabled = !query.value && !compared.checked && !noted.checked;
    list.replaceChildren(...matches.map(({ theme, record }) =>
      h('li', {}, h('button', { type: 'button', class: 'titem log-entry', onclick: () => app.go('theme', { id: theme.id }) },
        h('span', { class: 'titem__main' },
          h('span', { class: 'titem__title' }, record.done ? '済　' : '', theme.title),
          !!record.photos?.length && h('span', { class: 'titem__meta' },
            record.photos.length === 1 ? record.photos[0].status : record.photos.length + '枚を比較'),
          record.note && h('span', { class: 'titem__meta log-note' }, record.note)),
        h('span', { class: 'log-entry__action' }, '再撮影 →')))));
  }
  query.addEventListener('input', render);
  compared.addEventListener('change', render);
  noted.addEventListener('change', render);
  render();

  return h('section', { class: 'screen photo-log' }, head,
    h('div', { class: 'group log-filters' },
      h('label', {}, 'お題名・メモを検索', query),
      h('div', { class: 'log-filters__options' },
        h('label', {}, compared, ' JPEG比較済み（2枚以上）'),
        h('label', {}, noted, ' メモあり')),
      h('div', { class: 'log-filters__summary' }, count, clear)),
    empty, list, chooseTheme);
}
