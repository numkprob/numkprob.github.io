import { h } from './dom.js';
import { portrait } from './portraits.js';

const avatars = {
  sora: '男性・短髪', ren: '男性・丸眼鏡', kai: '男性・赤い鉢巻き',
  hana: '女性・花飾り', yui: '女性・ボブ', rin: '女性・まとめ髪',
};

export function playerIcon(id) {
  const key = Object.hasOwn(avatars, id) ? id : 'sora';
  const svg = portrait(key, 'smile');
  svg.setAttribute('viewBox', '0 0 200 200');
  return h('span', { class: 'player-icon player-icon--' + key }, svg);
}

export function avatarPicker(current, select) {
  const buttons = Object.entries(avatars).map(([id, label]) =>
    h('button', {
      type: 'button', class: 'avatar-choice', 'aria-label': label,
      'aria-pressed': String(current === id),
      onclick: event => {
        if (id === current || !select(id)) return;
        current = id;
        for (const button of buttons) button.setAttribute('aria-pressed', String(button === event.currentTarget));
      },
    }, playerIcon(id)));
  return h('fieldset', { class: 'avatars' },
    h('legend', { class: 'field__label' }, '主人公のアイコン'),
    h('div', { class: 'avatars__grid' }, buttons));
}
