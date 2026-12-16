import { avatarPicker } from './avatar.js';
// ============================================================
// はじめから：名前を入れて、新しいセーブを作る
// ============================================================

import { h } from './dom.js';
import { createNewSave } from '../core/state.js';

export function newGameScreen(game) {
  const input = h('input', {
    id: 'player-name',
    class: 'field__input',
    type: 'text',
    maxlength: '12',
    autocomplete: 'off',
    placeholder: '例：ハル',
    required: true,
  });
  const error = h('p', { class: 'field__error', role: 'alert' });

  let avatar = 'sora';
  const form = h('form', {
    class: 'card-panel',
    onsubmit: (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) {
        error.textContent = '名前を入れてください。';
        input.focus();
        return;
      }
      const state = createNewSave();
      state.player.name = name;
      state.player.avatar = avatar;
      const previous = game.state;
      game.state = state;
      if (!game.save({ retry: true })) {
        game.state = previous;
        error.textContent = '保存できません。空き容量を確認してからもう一度お試しください。';
        return;
      }
      game.loadError = null;
      game.originalSave = null;
      game.go('scene', { thread: 'bai' }); // 序章の最初の場面（白先生）
    },
  },
    h('label', { class: 'field__label', for: 'player-name' }, 'あなたの名前'),
    input,
    h('p', { class: 'field__hint' }, '12文字まで。あとから変えられます。中国語の名前は物語の中で付けられます。'),
    error,
    avatarPicker(avatar, id => { avatar = id; return true; }),
    h('div', { class: 'form__actions' },
      h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => game.go('title') }, 'もどる'),
      h('button', { type: 'submit', class: 'btn btn--primary' }, '塔に入る'),
    ),
  );

  queueMicrotask(() => input.focus());

  return h('section', { class: 'screen newgame' },
    h('h1', { class: 'screen__title', tabindex: '-1' }, 'はじめから'),
    h('p', { class: 'lead' }, '気がつくと、あなたは見知らぬ塔の中にいた。まずは名前を教えてください。'),
    form,
  );
}
