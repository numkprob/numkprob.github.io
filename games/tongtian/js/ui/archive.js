import { h, zh, playButton } from './dom.js';
import { speak } from '../core/audio.js';
import { CHARACTERS } from '../systems/companions.js';
import { faceIcon } from './portraits.js';
import { entryView } from './chat.js';

const tabs = { stories: '本編', events: '小話' };

export function memoryView(game, { stories, events }, { memory = 'stories', index, resume } = {}) {
  const selected = (memory === 'events' ? events : stories)[index];
  const go = params => game.go('dex', { tab: 'memories', memory, ...params });
  const root = h('section', { class: 'archive', 'aria-label': '回想' });
  if (selected) {
    const { chapter, tid, log, event } = selected;
    const title = h('h2', { tabindex: '-1' }, event?.name ?? chapter.title);
    root.append(h('button', { class: 'btn btn--ghost btn--small', onclick: () => go({ resume: index }) }, '← 回想一覧へ'),
      title,
      event ? h('div', { class: 'card-panel ev' },
        h('p', {}, event.text), (event.lines ?? []).map(eventLine))
        : h('div', { class: 'talk__log' }, log.flatMap(e => entryView(chapter, tid, e))));
    focusArchiveRow(title, 'start');
    return root;
  }

  const open = i => () => go({ index: i });
  const list = [];
  if (memory === 'events') {
    events.forEach(({ area, event }, i) => list.push(archiveRow(zh('言'), event.name, area.name, open(i))));
  } else {
    let last;
    stories.forEach(({ chapter, tid, log }, i) => {
      if (last !== chapter) list.push(h('h2', { class: 'archive-chapter' }, chapter.title));
      last = chapter;
      const c = CHARACTERS[tid];
      list.push(archiveRow(faceIcon(tid, { fallback: c, cls: 'avatar' }), zh(c?.name ?? tid),
        (chapter.threads[tid].style === 'scene' ? '対話' : '传音') + ' ・ ' + log.length + '件', open(i)));
    });
  }
  const empty = { stories: '物語を進めると、ここに会話が残ります。', events: '探索で「言」の印を探してみましょう。' };
  root.append(h('div', { class: 'dex__tabs' }, Object.entries(tabs).map(([id, label]) =>
    h('button', { class: 'dex__tab' + (id === memory ? ' is-on' : ''), 'aria-pressed': String(id === memory),
      onclick: () => go({ memory: id }) }, label))));
  root.append(list.length ? h('div', { class: 'archive-list' }, list)
    : h('p', { class: 'field__hint' }, empty[memory]));
  if (resume !== undefined) focusArchiveRow(root.querySelectorAll('.archive-row')[resume]);
  return root;
}

export function archiveRow(mark, title, note, onclick) {
  return h('button', { class: 'archive-row', onclick },
    mark, h('span', {}, h('strong', {}, title), h('small', {}, note)),
    h('span', { 'aria-hidden': 'true' }, '›'));
}

export function focusArchiveRow(target, block = 'nearest') {
  queueMicrotask(() => {
    if (!target?.isConnected) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block });
  });
}

function eventLine(line) {
  if (!line.zh) return h('p', { class: 'msg--narration' }, line.ja);
  const c = CHARACTERS[line.speaker];
  return h('div', { class: 'ev__line' },
    c && faceIcon(line.speaker, { fallback: c, cls: 'avatar--small' }),
    h('div', {}, c && h('span', { class: 'ev__who' }, c.name),
      h('p', {}, zh(line.zh), playButton(() => speak(line.zh, { profile: c?.voice }), '読み上げる')),
      h('p', { class: 'msg__py', lang: 'zh-Latn' }, line.pinyin),
      h('p', { class: 'ev__ja' }, line.ja)));
}
