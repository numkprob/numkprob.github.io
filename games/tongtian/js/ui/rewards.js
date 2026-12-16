import { h, ruby } from './dom.js';
import { itemIcon } from './itemArt.js';

function rewardCard(data, { id, amount }, equipped) {
  const def = id === 'coins' ? { name: '铜钱', pinyin: 'tóng qián' }
    : data.equipment.get(id) ?? data.itemDefs.items[id] ?? data.itemDefs.materials[id];
  return h('span', { class: 'loot__card' },
    itemIcon(id),
    h('strong', {}, def?.pinyin ? ruby(def.name, def.pinyin, true) : def?.name ?? id),
    h('span', { class: 'loot__amount' }, def?.slot
      ? (equipped[def.slot] === id ? '装備した' : '持ち物に追加')
      : '× ' + amount.toLocaleString()));
}

// 保存済みの獲得分だけを表示。閉じても所持数は変更しない。
export function showRewards(data, entries, equipped = {}) {
  if (!entries.length) return;
  const dialog = h('dialog', { class: 'loot', 'aria-label': '入手したもの' },
    h('button', { type: 'button', class: 'loot__dismiss' },
      h('span', { class: 'loot__heading' }, '入手'),
      h('span', { class: 'loot__cards' }, entries.map(entry => rewardCard(data, entry, equipped))),
      h('span', { class: 'loot__hint' }, 'タップで閉じる')));
  document.body.append(dialog);
  const timer = setTimeout(() => dialog.close(), 1700 + entries.length * 450);
  dialog.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    dialog.remove();
  }, { once: true });
  dialog.showModal();
  return dialog;
}
