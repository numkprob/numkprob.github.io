import { h, zh, playButton } from './dom.js';
import { shuffledEntries } from '../systems/quiz.js';
import { speak } from '../core/audio.js';
import { mapScreen } from './cihaiMap.js';

// 入口のお試し。教材一覧や本編の復習キューには登録しない。
export function cihaiScreen(game, params = {}) {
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
