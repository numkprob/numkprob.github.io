import { h, zh, playButton } from './dom.js';
import { hasChineseVoice, speak } from '../core/audio.js';

const menu = [
  { word: '豆腐', name: '豆腐', order: '我要豆腐。', reading: 'Wǒ yào dòufu.', hint: '豆から作る、白くて四角い品。' },
  { word: '茶', name: 'お茶', order: '我要一杯茶。', reading: 'Wǒ yào yì bēi chá.', hint: '湯気の立つ飲み物を、一杯。' },
  { word: '米饭', name: 'ご飯', order: '我要一碗米饭。', reading: 'Wǒ yào yì wǎn mǐfàn.', hint: 'お椀によそった主食を、一杯。' },
];

const drawings = [
  '<ellipse cx="36" cy="51" rx="30" ry="10" fill="#77bcab"/><path d="M15 28 35 17 57 27 55 45 33 54 15 44z" fill="#fff2ca" stroke="#806342" stroke-width="2"/><path d="m15 28 20 10 22-11m-22 11-2 16" fill="none" stroke="#c5a36d" stroke-width="2"/><path d="m33 22 10 5" stroke="#408855" stroke-width="3"/>',
  '<path d="M31 21c-9-6 8-8 2-15m11 15c-10-6 6-8 3-15" fill="none" stroke="#e8dfac" stroke-width="2"/><ellipse cx="36" cy="52" rx="29" ry="8" fill="#88c7a2"/><path d="M16 29h40l-5 18q-15 13-30 0z" fill="#5d9d7a" stroke="#234f49" stroke-width="2"/><ellipse cx="36" cy="29" rx="20" ry="7" fill="#c08a41" stroke="#e9c789" stroke-width="2"/>',
  '<path d="M12 33c3-11 8-12 12-13 1-8 15-10 20-4 9-1 14 5 16 17z" fill="#fff3d1" stroke="#bfa988" stroke-width="2"/><path d="M10 33h52Q59 49 45 54H27Q14 49 10 33z" fill="#608fc0" stroke="#26486b" stroke-width="2"/><path d="M23 42q13 6 26 0" fill="none" stroke="#bedef0" stroke-width="3"/><path d="m24 25 3-2m11-3 3 3m7 4 3-2" stroke="#dbbd91" stroke-width="2"/>',
];

function dish(index) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 72 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('style', 'display:block;width:100%;max-width:100px;margin:auto');
  svg.innerHTML = drawings[index];
  return svg;
}

const storageKey = 'tongtian.cihai-stall.v1';

function readHistory(storage, key) {
  try {
    const saved = JSON.parse(storage?.getItem(key));
    const round = Number.isSafeInteger(saved?.round) && saved.round >= 0 ? saved.round : 0;
    const scores = menu.map((_, i) => Number.isInteger(saved?.scores?.[i])
      ? Math.max(0, Math.min(6, saved.scores[i])) : 0);
    return { round, scores };
  } catch {
    return { round: 0, scores: [0, 0, 0] };
  }
}

export function stallOrder({ round, scores }) {
  const order = menu.map((_, i) => (i + round) % menu.length)
    .sort((a, b) => scores[b] - scores[a]);
  if (scores[order[0]] > 0) order.push(order[0]);
  return order;
}

export function stallEntrance(enter) {
  const art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  art.setAttribute('viewBox', '0 0 164 112');
  art.setAttribute('aria-hidden', 'true');
  art.setAttribute('style', 'width:min(100%, 164px);height:auto;display:block;margin:auto');
  art.innerHTML = '<path d="M17 31h130l-9 66H27z" fill="#457168"/><path d="M10 25 36 8h92l26 17v15H10z" fill="#bd6446"/><path d="M36 8h20L49 40H30zm38 0h18v32H73zm37 0h17l13 32h-20z" fill="#f4ca82"/><path d="M36 42h92v33H36z" fill="#261d27"/><path d="M24 76h116v13H24zM30 93h104v13H30z" fill="#e1a66d"/><path d="M42 62h23l-3 10H46zm44-3h25l-4 13H90z" fill="#fff0b9"/><path d="M50 59q-5-4 0-9m44 5q-4-3 0-7" fill="none" stroke="#ffe6a4" stroke-width="2"/><circle cx="132" cy="49" r="7" fill="#f3a44e"/>';
  return h('button', { type: 'button', class: 'btn btn--primary cihai-stall-entry', onclick: enter,
    style: 'width:100%;margin-block:8px 16px;padding:8px 14px;min-height:96px;display:grid;grid-template-columns:minmax(0,164px) minmax(0,1fr);gap:10px;align-items:center;text-align:left' },
    art, h('span', {}, h('strong', {}, '词海の小さな屋台'), h('span', { style: 'display:block' }, '注文を聞いて、品を手渡す →')));
}
export function marketTrial(onBack, suffix = '') {
  const key = storageKey + (suffix ? '.' + suffix : '');
  let storage;
  try { storage = globalThis.localStorage; } catch { /* 保存できない環境でも遊べる */ }
  let history = readHistory(storage, key);
  const firstVisit = history.round === 0;
  const order = stallOrder(history);
  function saveHistory(change) {
    history = change(storage ? readHistory(storage, key) : history);
    try { storage?.setItem(key, JSON.stringify(history)); } catch { storage = undefined; }
  }
  saveHistory(previous => ({ ...previous, round: previous.round + 1 }));
  function adjust(id, by) {
    saveHistory(previous => ({
      ...previous,
      scores: previous.scores.map((score, index) => index === id ? Math.max(0, Math.min(6, score + by)) : score),
    }));
  }
  const root = h('section', { class: 'screen cihai' });
  const uncertain = new Set();
  const audio = hasChineseVoice();
  const button = (label, action, style = '') =>
    h('button', { type: 'button', class: 'btn ' + style, onclick: action }, label);
  function show(title, ...content) {
    const heading = h('h1', { class: 'screen__title', tabindex: '-1' }, title);
    root.replaceChildren(h('div', { class: 'screen__top' }, button('← 词海の地図へ', onBack, 'btn--ghost')),
      heading, ...content);
    if (root.isConnected) heading.focus();
  }
  function run(queue, retry = false) {
    let position = 0;
    function next() {
      const id = queue[position];
      if (id === undefined) {
        show('屋台の店じまい', h('div', { class: 'card-panel' },
          h('p', {}, '注文した品をすべて手渡しました。'),
          uncertain.size > 0 && button('迷った注文を解き直す', () => run([...uncertain], true), 'btn--primary'),
          button('词海の地図へ戻る', onBack, uncertain.size ? 'btn--ghost' : 'btn--primary')));
        return;
      }
      const item = menu[id];
      let handed = false;
      let neededHelp = false;
      let missed = false;
      const feedback = h('div', { class: 'q__feedback', role: 'status' });
      const choices = menu.map((option, picked) => h('button', {
        type: 'button', class: 'btn', style: 'min-width:0;padding:6px;overflow-wrap:anywhere',
        onclick: () => {
          if (handed) return;
          if (picked !== id) {
            if (!missed) adjust(id, 2);
            missed = true;
            neededHelp = true;
            uncertain.add(id);
            feedback.replaceChildren(h('p', { class: 'q__result q__result--ng' },
              '選んだ品は「' + option.name + '」。お客さんは ', zh(item.word),
              '（' + item.name + '）を頼んでいます。もう一度、品を選んでください。'));
            return;
          }
          handed = true;
          if (!neededHelp && !help.open) adjust(id, -1);
          if (retry && !neededHelp && !help.open) uncertain.delete(id);
          for (const choice of choices) choice.disabled = true;
          choices[picked].classList.add('choice--correct');
          feedback.replaceChildren(h('p', { class: 'q__result q__result--ok' }, zh('谢谢！'), '　' + item.name + 'を渡しました。'),
            button(position + 1 === queue.length ? '結果を見る' : '次のお客さん', () => { position++; next(); }, 'btn--primary'));
          feedback.querySelector('button').focus();
        },
      }, dish(picked), h('span', {}, option.name)));
      const help = h('details', {}, h('summary', {}, '読み・意味の助け'),
        h('p', { lang: 'zh-Latn' }, item.reading), h('p', {}, item.hint));
      help.addEventListener('toggle', () => {
        if (help.open && !handed) { neededHelp = true; uncertain.add(id); }
      });
      show(retry ? '迷った注文をもう一度' : '词海の小さな屋台',
        h('div', { class: 'card-panel', style: 'border-top:6px solid #aa7134' },
          h('p', { class: 'learn__step' }, '注文 ' + (position + 1) + ' / ' + queue.length),
          h('p', { class: 'cihai-line' }, zh(item.order),
            audio && playButton(() => speak(item.order), '注文を聞き直す')),
          firstVisit && !retry && position === 0 ? h('p', {}, '「我要」は「〜をください」。', item.hint) : null,
          help,
          h('div', { style: 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px' }, choices),
          feedback));
    }
    next();
  }
  run(order);
  return root;
}
