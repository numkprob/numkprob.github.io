import { itemIcon } from './itemArt.js';
// ============================================================
// 行囊（装備・持ち物。設計書 4.1・4.7）
// 枠ごと（筆・硯・墨・紙・印章）に、持っている装備から付けかえる。道具と素材の数も見る。
// 装備は殷墟の市場の屋台と、修行場の作业台で手に入る。
// ============================================================

import { h, zh, ruby, toast, playButton } from './dom.js';
import { hasChineseVoice, speak } from '../core/audio.js';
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
  const { state, data } = game;
  const inv = state.inventory;
  const root = h('section', { class: 'screen items' });
  const goods = [{ id: 'coins', name: '铜钱', pinyin: 'tóng qián', type: '貨幣',
    count: inv.coins, ja: '銅銭。市場の屋台での買い物や、修行場での装備作りに使う。' }];
  for (const [group, type] of [['items', '道具'], ['materials', '素材']]) {
    for (const [id, def] of Object.entries(data.itemDefs[group])) {
      goods.push({ ...def, id, type, count: inv[group][id] ?? 0 });
    }
  }
  const gear = [...data.equipment.values()].filter(d => inv.equipment.includes(d.id));
  const isWorn = d => !!d.slot && inv.equipped[d.slot] === d.id;
  const effect = d => effectText(d.effect, data.skills);
  const name = d => d.pinyin ? zh(d.name) : d.name;
  const total = h('p', { class: 'bag-total' });
  const pieces = new Map();

  function refresh() {
    for (const el of root.querySelectorAll('[data-slot-name]')) {
      el.textContent = data.equipment.get(inv.equipped[el.dataset.slotName])?.name ?? '未装備';
    }
    total.textContent = effectText(equipStats(state, data.equipment), data.skills);
    for (const [d, button] of pieces) {
      button.classList.toggle('is-worn', isWorn(d));
      button.setAttribute('aria-label', [SLOTS[d.slot], d.name, isWorn(d) ? '装備中' : '未装備'].join('、'));
    }
  }

  function inspect(d) {
    const worn = d.slot && data.equipment.get(inv.equipped[d.slot]);
    const on = isWorn(d);
    const error = h('p', { class: 'field__error', role: 'alert' });
    const change = () => {
      const previous = inv.equipped[d.slot];
      if (!equip(state, d.slot, on ? null : d.id)) return;
      if (!game.save()) {
        equip(state, d.slot, previous);
        error.textContent = '保存できなかったため、装備を元に戻しました。';
        return;
      }
      refresh();
      dialog.close();
      toast(d.name + (on ? 'を外した。' : 'を装備した。'));
    };
    const dialog = h('dialog', { class: 'dialog bag-detail', 'aria-labelledby': 'bag-name' },
      h('div', { class: 'bag-detail__type' },
        d.slot ? SLOTS[d.slot] + (on ? ' ・ 装備中' : '') : d.type + ' ・ 所持数 ' + d.count.toLocaleString()),
      itemIcon(d.id),
      h('div', { class: 'bag-detail__name' },
        h('h2', { id: 'bag-name' }, d.pinyin ? ruby(d.name, d.pinyin) : d.name),
        d.pinyin && hasChineseVoice() && playButton(() => speak(d.name), '中国語で聞く')),
      d.slot && h('p', { class: 'bag-detail__effect' }, effect(d)),
      h('p', { class: 'bag-detail__desc' }, d.desc ?? d.ja),
      worn && !on && h('div', { class: 'bag-compare' },
        itemIcon(worn.id), h('div', {}, h('small', {}, '装備中　', name(worn)), h('div', {}, effect(worn)))),
      error,
      h('div', { class: 'dialog__actions' },
        h('button', { class: 'btn btn--ghost', autofocus: true, onclick: () => dialog.close() }, '閉じる'),
        d.slot && h('button', { class: 'btn btn--primary', onclick: change },
          on ? '外す' : worn ? '付け替える' : '装備する')));
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }

  function tile(d) {
    const button = h('button', {
      class: 'bag-tile', type: 'button', 'aria-haspopup': 'dialog',
      onclick: () => inspect(d),
    }, itemIcon(d.id),
    h('span', { class: 'bag-tile__name' }, name(d)),
    d.slot ? h('small', {}, SLOTS[d.slot]) : h('strong', {}, '× ' + d.count.toLocaleString()));
    if (d.slot) pieces.set(d, button);
    else if (!d.count) button.classList.add('is-empty');
    return button;
  }

  root.append(
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '← 野営地へ'),
      h('button', { class: 'bag-coins', 'aria-haspopup': 'dialog', onclick: () => inspect(goods[0]) },
        itemIcon('coins'), zh('铜钱'), h('strong', {}, inv.coins.toLocaleString()))),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('行囊'), h('small', {}, '装備・持ち物')),
    h('div', { class: 'bag-heading' },
      h('h2', {}, '道具・素材'), h('small', {}, '選んで詳細を見る')),
    h('div', { class: 'bag-grid bag-grid--goods' }, goods.slice(1).map(tile)),
    h('div', { class: 'bag-heading' },
      h('h2', {}, '装備'), gear.length > 0 && h('small', {}, '✓ 装備中')),
    gear.length
      ? h('div', { class: 'gear-slots' }, Object.entries(SLOTS).map(([slot, label]) => {
          const owned = gear.filter(d => d.slot === slot);
          return h('details', { class: 'bag-summary' },
            h('summary', {}, label + '（' + owned.length + '）　', h('span', { 'data-slot-name': slot })),
            owned.length ? h('div', { class: 'bag-grid' }, owned.map(tile)) : 'まだ持っていません');
        }))
      : h('p', { class: 'bag-empty' }, '装備は市場の屋台や修行場の作业台で入手できます。'),
    h('details', { class: 'bag-summary' }, h('summary', {}, '装備効果の合計'), total),
  );
  refresh();
  return root;
}
