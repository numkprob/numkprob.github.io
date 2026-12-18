import { seaRoute } from '../systems/seaRoute.js';
import { words, skills } from '../systems/cihai.js';
import { h, zh, playButton } from './dom.js';
import { shuffledEntries } from '../systems/quiz.js';
import { speak } from '../core/audio.js';
import { mapScreen } from './cihaiMap.js';

// 入口のお試し。教材一覧や本編の復習キューには登録しない。
export function cihaiScreen(game, params = {}) {
  if (params.entrance) {
    const route = seaRoute(game.state);
    if (route?.ready) return morningMarket(game, route);
    return mapScreen(game);
  }
  if (!params.practice) return mapScreen(game, params);
  const root = h('section', { class: 'screen cihai' },
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('cihai') }, '← 词海へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('词海'), '　cíhǎi'),
  );

  const result = h('div', { role: 'status' });
  const choices = shuffledEntries(['これはお茶です。', 'これは豆腐です。', 'これはご飯です。']).map(([i, label]) =>
    h('button', { class: 'btn', onclick: () => {
      for (const button of choices) button.disabled = true;
      result.append(
        h('strong', {}, i === 1 ? '正解！' : '正解は「これは豆腐です。」'),
        h('p', {}, zh('豆腐'), '（dòufu）は「とうふ」。', zh('这是'), ' の後に食べ物の名前を置きます。'),
        h('p', {}, 'Zhè shì dòufu.　これは豆腐です。'),
        h('button', { class: 'btn btn--primary', onclick: () => game.go('cihai') }, '词海へ戻る'));
    } }, label));
  root.append(h('div', { class: 'card-panel' },
    h('h2', {}, 'どんな意味？'),
    h('p', { class: 'cihai-line' }, zh('这是豆腐。'),
      playButton(() => speak('这是豆腐。'), '例文を読み上げる')),
    choices, result));
  return root;
}

// 朝市の入口は独立した短い体験。第1層の章・座標・進行中の練習はそのまま。
function morningMarket(game, route) {
  const { records, session } = game.state.cihai;
  const held = new Set(session?.queue.slice(session.index).map(q => q.id));
  const known = words.filter(w => w.island === 'food' && !held.has(w.id) &&
    skills.every(key => records[w.id]?.[key]?.correct > 0));
  const food = shuffledEntries(known).slice(0, 3).map(([, word]) => word);
  const panel = h('div', { class: 'card-panel' });
  const root = h('section', { class: 'screen cihai' },
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('cihai') }, '← 词海へ'),
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '野営地へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '第2層 ', zh('百家之层'), '　朝市'),
    h('p', { class: 'sea-total' }, '第1層 ✓ → 词海 8/8島 ✓ → 第2層'),
    h('p', {}, '階段の上に、八つの島からの荷が並ぶ。鍋の湯気の向こうから声がした。'),
    panel);
  function ask(line, hint, options, explain, advance) {
    const status = h('p', { role: 'status' });
    const buttons = shuffledEntries(options).map(([i, label]) =>
      h('button', { class: 'btn', onclick: () => {
        if (i !== 0) { status.textContent = explain; return; }
        advance();
        panel.querySelector('button')?.focus({ preventScroll: true });
      } }, label));
    panel.replaceChildren(h('strong', {}, zh('陈浩')), zh(line, 'cihai-line'),
      playButton(() => speak(line), 'せりふを聞く'), h('p', {}, hint), ...buttons, status);
  }
  function finish() {
    panel.replaceChildren(h('strong', {}, zh('谢谢！'), '　ありがとう！'),
      h('p', {}, '二杯の麺が並んだ。ところが、受け取りに来たのは一人だけだった。'),
      h('p', { class: 'field__hint' }, '今回遊べるのは朝市の入口まで。続きに備えて、各島で15語ずつ銀印を集めよう。'),
      h('p', {}, '銀印以上　' + route.silver + '/8島'),
      h('button', { class: 'btn btn--primary', onclick: () => game.go('cihai',
        route.next ? { island: route.next.id } : {}) }, route.next ? route.next.name + 'へ進む' : '词海の地図へ'));
  }
  ask('两碗，还是两杯？', '麺を待っている二人に、何を出す？',
    [zh('两碗面条'), zh('两杯茶'), zh('一碗面条')], '麺は碗で数えるよ。二人分だから「两碗」。', () => {
      if (food.length < 3) {
        panel.replaceChildren(h('p', {}, '食街で練習中の荷札がある。残りの問題を終えて、もう一度来よう。'),
          h('button', { class: 'btn btn--primary', onclick: () => game.go('cihai', { study: true }) }, '練習に戻る'));
        return;
      }
      ask('我要' + food[0].hanzi + '。', '食街の護符「湯気の小碗」が光った。頼まれたのはどれ？',
        food.map(w => w.meaning), food[0].hanzi + '（' + food[0].reading + '）は「' + food[0].meaning + '」だよ。', finish);
    });
  return root;
}
