import { itemIcon } from './itemArt.js';
// ============================================================
// 行囊（装備・持ち物。設計書 4.1・4.7）
// 枠ごと（筆・硯・墨・紙・印章）に、持っている装備から付けかえる。道具と素材の数も見る。
// 装備は殷墟の市場の屋台と、修行場の作业台で手に入る。
// ============================================================

import { h, zh, ruby, toast, playButton } from './dom.js';
import { hasChineseVoice, speak } from '../core/audio.js';
import { SLOTS, equip, equipStats } from '../systems/equipment.js';
import { equipmentSource } from '../systems/dex.js';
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

/** 交換する枠だけの変化。なくなる効果も表示する。 */
export function gearChanges(before = {}, after = {}, skills = {}) {
  const changes = [];
  function add(label, a, b) {
    if (a !== b) changes.push(label + ' ' + a + ' → ' + b);
  }
  add('攻撃力補正', before.atk ?? 0, after.atk ?? 0);
  add('守り', before.guard ?? 0, after.guard ?? 0);
  add('追加時間', (before.timeMs ?? 0) / 1000 + '秒', (after.timeMs ?? 0) / 1000 + '秒');
  add('属性', ELEMENTS[before.element]?.name ?? 'なし', ELEMENTS[after.element]?.name ?? 'なし');
  for (const id of new Set([...Object.keys(before.skillMult ?? {}), ...Object.keys(after.skillMult ?? {})])) {
    add(skills[id]?.name ?? id, '×' + (before.skillMult?.[id] ?? 1), '×' + (after.skillMult?.[id] ?? 1));
  }
  add('ヒント', (before.hints ?? 0) + '回', (after.hints ?? 0) + '回');
  add('初期連撃', before.comboStart ?? 0, after.comboStart ?? 0);
  add('段階4の会心', before.critStage ? 'あり' : 'なし', after.critStage ? 'あり' : 'なし');
  return changes;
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
  const isWorn = d => !!d.slot && inv.equipped[d.slot] === d.id;
  const effect = d => effectText(d.effect, data.skills);
  const name = d => d.pinyin ? zh(d.name) : d.name;
  const total = h('p', { class: 'bag-total' });
  const slots = h('div', { class: 'gear-slots', role: 'group', 'aria-label': '装備の部位' });
  const choices = h('div', { class: 'gear-choices', 'aria-live': 'polite' });
  const parts = Object.entries(SLOTS).map(([slot, label]) => {
    const defs = [...data.equipment.values()].filter(d => d.slot === slot);
    const owned = defs.filter(d => inv.equipment.includes(d.id));
    const button = h('button', { class: 'bag-tile gear-slot', type: 'button', onclick: () => {
      selected = slot;
      refresh();
    } });
    slots.append(button);
    return { slot, label, defs, owned, button };
  });
  let selected = parts.find(p => p.owned.length > 1)?.slot ?? parts.find(p => p.owned.length)?.slot ?? 'brush';

  function refresh() {
    total.textContent = effectText(equipStats(state, data.equipment), data.skills);
    for (const { slot, label, defs, owned, button } of parts) {
      const worn = data.equipment.get(inv.equipped[slot]);
      const status = worn ? worn.name : owned.length ? '未装備' : '未入手';
      button.classList.toggle('is-empty', !worn);
      button.setAttribute('aria-pressed', String(selected === slot));
      button.setAttribute('aria-label', [label, status, owned.length + '点所持'].join('、'));
      button.replaceChildren(h('strong', {}, label), itemIcon(worn?.id ?? defs[0]?.id),
        h('small', {}, worn ? name(worn) : status));
      if (slot !== selected) continue;
      const ordered = [...owned].sort((a, b) => Number(isWorn(b)) - Number(isWorn(a)));
      const sources = [...new Set(defs.map(d => equipmentSource(data, d)))];
      choices.replaceChildren(
        h('div', { class: 'bag-heading' }, h('h2', {}, label + 'の装備'),
          h('small', {}, owned.length ? '選んで詳細を見る' : '入手先')),
        ...(owned.length ? ordered.map(d => h('button', {
          class: 'gear-choice' + (isWorn(d) ? ' is-worn' : ''), type: 'button',
          'aria-haspopup': 'dialog', onclick: () => inspect(d),
        }, itemIcon(d.id), h('span', {}, h('strong', {}, name(d)),
          h('small', {}, effect(d))), h('span', {}, isWorn(d) ? '装備中' : '選ぶ ›')))
          : [h('p', { class: 'bag-empty' }, sources.join(' ／ '))]));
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
      dialog.close();
      refresh();
      slots.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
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
      d.slot && h('div', { class: 'bag-compare' },
        worn && itemIcon(worn.id),
        h('div', {}, h('small', {}, worn ? name(worn) : '未装備', ' → ', on ? '未装備' : name(d)),
          gearChanges(worn?.effect, on ? undefined : d.effect, data.skills).map(line => h('div', {}, line)))),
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
    h('strong', {}, '× ' + d.count.toLocaleString()));
    if (!d.count) button.classList.add('is-empty');
    return button;
  }

  root.append(
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '← 野営地へ'),
      h('button', { class: 'bag-coins', 'aria-haspopup': 'dialog', onclick: () => inspect(goods[0]) },
        itemIcon('coins'), zh('铜钱'), h('strong', {}, inv.coins.toLocaleString()))),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('行囊'), h('small', {}, '装備・持ち物')),
    h('div', { class: 'bag-heading' },
      h('h2', {}, '装備'), h('small', {}, '部位を選んで付け替える')),
    slots, choices,
    h('details', { class: 'bag-summary' }, h('summary', {}, '装備効果の合計'), total),
    h('div', { class: 'bag-heading' },
      h('h2', {}, '道具・素材'), h('small', {}, '選んで詳細を見る')),
    h('div', { class: 'bag-grid bag-grid--goods' }, goods.slice(1).map(tile)),
  );
  refresh();
  return root;
}
