import { enterPlace } from './invitations.js';
import { itemIcon } from './itemArt.js';
// ============================================================
// 作业台（装備を作る。設計書 4.7）
// 修行場の素材と铜钱で装備を作る。上位の装備は、修行場の試練を越えていると作れる。
// ============================================================

import { h, zh, ruby, toast } from './dom.js';
import { sfx } from '../core/sound.js';
import { SLOTS, canCraft, craft, equip, trialPassed } from '../systems/equipment.js';
import { PLACES } from '../systems/training.js';
import { TRIALS as FARM_TRIALS } from '../systems/toneFarm.js';
import { TRIALS as FORGE_TRIALS } from '../systems/glyphForge.js';

const TRIAL_NAMES = { toneFarm: FARM_TRIALS, glyphForge: FORGE_TRIALS };

/** "toneFarm.fourTones" → 「声調ファーム：四声の試練」 */
export function trialLabel(key) {
  const [place, id] = key.split('.');
  return `${PLACES[place]?.ja ?? place}「${TRIAL_NAMES[place]?.[id]?.name ?? id}」`;
}

export function craftScreen(game, { door = false } = {}) {
  const s = game.state;
  const data = game.data;
  const root = h('section', { class: 'screen craft' });
  const matName = (id) => data.itemDefs.materials[id]?.name ?? id;

  const draw = () => {
    const list = [...data.equipment.values()].filter(e => e.craft && (!door || e.id === 'qingtongbi'));
    root.replaceChildren(
      h('div', { class: 'screen__top' },
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('training') }, '← 修行場へ')),
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('作业台'), ' ', h('small', {}, '装備を作る')),
      h('p', { class: 'lead' }, '修行場の素材と铜钱で装備を作る。試練を越えた腕がないと作れないものもある。'),
      h('div', { class: 'farm__bar' },
        h('span', {}, itemIcon('coins'), zh('铜钱'), ' ', h('strong', {}, s.inventory.coins.toLocaleString())),
        ...Object.keys(data.itemDefs.materials).map((m) => h('span', {}, itemIcon(m), `${matName(m)} `, h('strong', {}, String(s.inventory.materials[m] ?? 0))))),
      door && !s.inventory.equipment.includes('qingtongbi') &&
        h('button', { class: 'btn btn--ghost', onclick: () => game.go('explore') }, '探索に戻る'),
      door && s.inventory.equipment.includes('qingtongbi') &&
        h('button', { class: 'btn btn--primary', onclick: () => game.go('explore') }, '錆びた扉へ戻る'),
      h('ul', { class: 'shop__list' }, list.map((def) => {
        const owned = s.inventory.equipment.includes(def.id);
        const worn = s.inventory.equipped[def.slot] === def.id;
        const can = canCraft(s, def);
        const needs = h('ul', { class: 'craft__needs' },
          ...(def.craft.trials ?? []).map((k) => need(trialPassed(s, k), trialLabel(k),
            door && !trialPassed(s, k) && h('button', { class: 'btn btn--small', onclick: () =>
              enterPlace(game, k.split('.')[0], { guided: false, returnTo: 'craft' }) }, '試練を確認'))),
          ...Object.entries(def.materials ?? {}).map(([m, n]) => need((s.inventory.materials[m] ?? 0) >= n, `${matName(m)} ${s.inventory.materials[m] ?? 0} / ${n}`)),
          need(s.inventory.coins >= def.price, `铜钱 ${def.price}`));
        let action;
        if (owned) {
          action = worn
            ? h('span', { class: 'shop__worn' }, '付けている')
            : h('button', { class: 'btn btn--small', onclick: () => { equip(s, def.slot, def.id); game.save(); toast(`${def.name}を付けた。`); draw(); } }, '付ける');
        } else {
          action = h('button', { class: 'btn btn--small btn--primary', disabled: !can.ok, onclick: () => {
            const r = craft(s, def);
            if (!r.ok) { toast(r.reason); return; }
            game.save();
            sfx('chest');
            draw();
          } }, can.ok ? '作る' : '材料・条件が足りない');
        }
        return h('li', { class: 'shop__item' },
          h('div', { class: 'shop__head' }, itemIcon(def.id), ruby(def.name, def.pinyin ?? '', true), h('span', { class: 'shop__kind' }, `装備・${SLOTS[def.slot]}`)),
          h('p', { class: 'shop__desc' }, def.desc),
          !owned && needs,
          h('div', { class: 'shop__foot' }, h('span'), action));
      })),
    );
  };
  draw();
  return root;
}

const need = (ok, text, link) => h('li', { class: ok ? 'craft__need craft__need--ok' : 'craft__need' }, ok ? '✓ ' : '・', text, link);
