import { h } from './dom.js';
import { itemIcon } from './itemArt.js';

export function trainingArt(id) {
  if (id === 'chestOpen' || id === 'chestClosed') return itemIcon(id);
  return h('span', { class: 'training-art training-art--' + id, 'aria-hidden': 'true' });
}

export function resource(data, id, amount, required) {
  const name = id === 'coins' ? '銅銭' : data.itemDefs.materials[id]?.name ?? id;
  const count = amount.toLocaleString();
  return h('span', { class: 'resource-count', title: name },
    itemIcon(id), h('span', { class: 'resource-name' }, name + ' '),
    h('strong', {}, required === undefined ? count : count + ' / ' + required.toLocaleString()));
}

export function wallet(state, data, ids = Object.keys(data.itemDefs.materials)) {
  return h('div', { class: 'resource-row resource-wallet', role: 'group', 'aria-label': '所持資源' },
    resource(data, 'coins', state.inventory.coins),
    ...ids.map(id => resource(data, id, state.inventory.materials[id] ?? 0)));
}
