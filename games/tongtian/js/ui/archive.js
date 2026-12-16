import { h, zh, playButton } from './dom.js';
import { speak } from '../core/audio.js';
import { memories } from '../systems/archive.js';
import { isLessonLearned } from '../systems/learning.js';
import { CHARACTERS } from '../systems/companions.js';
import { faceIcon } from './portraits.js';
import { entryView } from './chat.js';

const tabs = { stories: '本編', events: '小話', units: '単元復習' };

export function archiveScreen(game, { tab = 'stories', index, resume } = {}) {
  const { state: s, data } = game;
  const { stories, events } = memories(s, data);
  const units = data.lessons.filter(l => isLessonLearned(s, l.id));
  const selected = (tab === 'stories' ? stories : events)[index];
  const back = () => game.go('archive', { tab, resume: index });
  const top = h('div', { class: 'screen__top' },
    h('button', { class: 'btn btn--ghost btn--small', onclick: selected ? back : () => game.go('base') },
      selected ? '← 一覧へ' : '← 野営地へ'));
  const root = h('section', { class: 'screen archive' }, top);
  if (selected) {
    const { chapter, tid, log, event } = selected;
    root.append(h('h1', { class: 'screen__title', tabindex: '-1' }, event?.name ?? chapter.title),
      event ? h('div', { class: 'card-panel ev' },
        h('p', {}, event.text), (event.lines ?? []).map(eventLine))
        : h('div', { class: 'talk__log' }, log.flatMap(e => entryView(chapter, tid, e))),
      h('button', { class: 'btn', onclick: back }, '一覧へ戻る'));
    return root;
  }

  const row = (mark, title, note, onclick) => h('button', { class: 'archive-row', onclick },
    mark, h('span', {}, h('strong', {}, title), h('small', {}, note)),
    h('span', { 'aria-hidden': 'true' }, '›'));
  const open = i => () => game.go('archive', { tab, index: i });
  const list = [];
  if (tab === 'stories') {
    let last;
    stories.forEach(({ chapter, tid, log }, i) => {
      if (last !== chapter) list.push(h('h2', { class: 'archive-chapter' }, chapter.title));
      last = chapter;
      const c = CHARACTERS[tid];
      list.push(row(faceIcon(tid, { fallback: c, cls: 'avatar' }), zh(c?.name ?? tid),
        (chapter.threads[tid].style === 'scene' ? '対話' : '传音') + ' ・ ' + log.length + '件', open(i)));
    });
  } else if (tab === 'events') {
    events.forEach(({ area, event }, i) => list.push(row(zh('言'), event.name, area.name, open(i))));
  } else {
    let last;
    units.forEach(l => {
      const chapter = data.chapters[l.chapter];
      if (chapter && last !== chapter) list.push(h('h2', { class: 'archive-chapter' }, chapter.title));
      last = chapter;
      list.push(row(zh('练'), l.title, l.items.length + '問 ・ ' + l.zhTitle,
        () => game.go('review', { unitId: l.id })));
    });
  }
  const notes = {
    stories: '読んだ会話と、あなたが選んだ返信を振り返れます。',
    events: '探索で出会った出来事を読み返せます。',
    units: '学習済みの単元を何度でも練習できます。記録や復習予定は変わりません。',
  };
  const empty = { stories: '物語を進めると、ここに会話が残ります。', events: '探索で「言」の印を探してみましょう。', units: '竹简で学んだ単元がここに並びます。' };
  root.append(h('h1', { class: 'screen__title', tabindex: '-1' }, zh('回忆录'), ' ', h('small', {}, '回想・単元復習')),
    h('div', { class: 'dex__tabs' }, Object.entries(tabs).map(([id, label]) =>
      h('button', { class: 'dex__tab' + (id === tab ? ' is-on' : ''), 'aria-pressed': String(id === tab),
        onclick: () => game.go('archive', { tab: id }) }, label))),
    h('p', { class: 'field__hint' }, list.length ? notes[tab] : empty[tab]),
    h('div', { class: 'archive-list' }, list));
  if (resume !== undefined) {
    const pos = tab === 'units' ? units.findIndex(l => l.id === resume) : resume;
    const target = root.querySelectorAll('.archive-row')[pos];
    queueMicrotask(() => {
      if (!target?.isConnected) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    });
  }
  return root;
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
