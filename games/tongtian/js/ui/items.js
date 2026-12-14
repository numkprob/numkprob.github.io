// ============================================================
// 行囊（装備・持ち物。設計書 4.1・4.7）
// 枠ごと（筆・硯・墨・紙・印章）に、持っている装備から付けかえる。道具と素材の数も見る。
// 装備は殷墟の市場の屋台と、修行場の作业台で手に入る。
// ============================================================

import { h, zh, ruby, toast } from './dom.js';
import { sfx } from '../core/sound.js';
import { SLOTS, equip, equipStats } from '../systems/equipment.js';
import { ELEMENTS } from '../systems/battle.js';

/** 装備の効果を短い日本語にする */
export function effectText(effect = {}, skills = {}) {
  const parts = [];
  if (effect.atk) parts.push(`攻撃力 +${effect.atk}`);
  if (effect.timeMs) parts.push(`答える時間 +${effect.timeMs / 1000}秒`);
  if (effect.guard) parts.push(`守り +${effect.guard}`);
  if (effect.element) parts.push(`攻撃の属性：${ELEMENTS[effect.element]?.name ?? effect.element}`);
  for (const [sk, m] of Object.entries(effect.skillMult ?? {})) parts.push(`${skills[sk]?.name ?? sk} ×${m}`);
  if (effect.hints) parts.push(`ヒント ${effect.hints}回（戦闘ごと）`);
  if (effect.comboStart) parts.push(`連撃ゲージ +${effect.comboStart}（始めから）`);
  if (effect.critStage) parts.push('覚えた語でも会心');
  return parts.join('・') || '効果なし';
}

export function itemsScreen(game) {
  const s = game.state;
  const data = game.data;
  const root = h('section', { class: 'screen items' });

  const draw = () => {
    const gear = equipStats(s, data.equipment);
    const owned = s.inventory.equipment.map((id) => data.equipment.get(id)).filter(Boolean);
    const slotBox = (slot) => {
      const worn = data.equipment.get(s.inventory.equipped[slot]);
      const mine = owned.filter((d) => d.slot === slot);
      return h('li', { class: 'bag__slot' },
        h('div', { class: 'bag__slot-head' },
          h('span', { class: 'bag__slot-name' }, SLOTS[slot]),
          worn ? ruby(worn.name, worn.pinyin ?? '', true) : h('span', { class: 'bag__empty' }, '（なし）'),
          worn && h('span', { class: 'bag__effect' }, effectText(worn.effect, data.skills))),
        mine.length === 0
          ? h('p', { class: 'bag__note' }, '持っていない')
          : h('ul', { class: 'bag__list' }, mine.map((d) => {
            const on = worn?.id === d.id;
            return h('li', { class: `bag__item${on ? ' is-on' : ''}` },
              h('div', {},
                zh(d.name, 'bag__item-name'), ' ', h('span', { class: 'bag__effect' }, effectText(d.effect, data.skills)),
                h('p', { class: 'bag__desc' }, d.desc ?? '')),
              on
                ? h('button', { class: 'btn btn--small', onclick: () => { equip(s, slot, null); game.save(); sfx('select'); toast(`${d.name}を外した。`); draw(); } }, '外す')
                : h('button', { class: 'btn btn--small btn--primary', onclick: () => { equip(s, slot, d.id); game.save(); sfx('select'); toast(`${d.name}を付けた。`); draw(); } }, '付ける'));
          })));
    };
    const name = (d) => (d.pinyin ? zh(d.name) : h('span', {}, d.name)); // 音の種は日本語の名前
    const count = (n) => h('strong', {}, String(n ?? 0));
    root.replaceChildren(
      h('div', { class: 'screen__top' },
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '← 野営地へ')),
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('行囊'), ' ', h('small', {}, '装備・持ち物')),
      h('p', { class: 'lead' }, '装備は殷墟の市場の屋台と、修行場の作业台で手に入る。枠ごとに1つ付けられる。'),
      h('p', { class: 'bag__total' }, '今の装備の合計：', effectText(gear, data.skills)),
      h('h2', { class: 'bag__h' }, '装備'),
      h('ul', { class: 'bag__slots' }, Object.keys(SLOTS).map(slotBox)),
      h('h2', { class: 'bag__h' }, '持ち物'),
      h('ul', { class: 'bag__goods' },
        h('li', {}, zh('铜钱'), ' ', count(s.inventory.coins.toLocaleString())),
        ...Object.entries(data.itemDefs.items).map(([id, d]) => h('li', { title: d.ja }, name(d), ' ', count(s.inventory.items[id]), h('span', { class: 'bag__desc' }, d.ja))),
        ...Object.entries(data.itemDefs.materials).map(([id, d]) => h('li', { title: d.ja }, name(d), ' ', count(s.inventory.materials[id]), h('span', { class: 'bag__desc' }, d.ja)))),
    );
  };
  draw();
  return root;
}
