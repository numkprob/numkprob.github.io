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

export function craftScreen(game) {
  const s = game.state;
  const data = game.data;
  const root = h('section', { class: 'screen craft' });
  const matName = (id) => data.itemDefs.materials[id]?.name ?? id;

  const draw = () => {
    const list = [...data.equipment.values()].filter((e) => e.craft);
    root.replaceChildren(
      h('div', { class: 'screen__top' },
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('training') }, '← 修行場へ')),
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('作业台'), ' ', h('small', {}, '装備を作る')),
      h('p', { class: 'lead' }, '修行場の素材と铜钱で装備を作る。試練を越えた腕がないと作れないものもある。'),
      h('div', { class: 'farm__bar' },
        h('span', {}, zh('铜钱'), ' ', h('strong', {}, s.inventory.coins.toLocaleString())),
        ...Object.keys(data.itemDefs.materials).map((m) => h('span', {}, `${matName(m)} `, h('strong', {}, String(s.inventory.materials[m] ?? 0))))),
      h('ul', { class: 'shop__list' }, list.map((def) => {
        const owned = s.inventory.equipment.includes(def.id);
        const worn = s.inventory.equipped[def.slot] === def.id;
        const can = canCraft(s, def);
        const needs = h('ul', { class: 'craft__needs' },
          ...(def.craft.trials ?? []).map((k) => need(trialPassed(s, k), trialLabel(k))),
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
            toast(`${def.name}を作った！${s.inventory.equipped[def.slot] === def.id ? '装備した。' : '装備の付けかえは、ここか屋台でできる。'}`);
            draw();
          } }, can.ok ? '作る' : '材料・条件が足りない');
        }
        return h('li', { class: 'shop__item' },
          h('div', { class: 'shop__head' }, ruby(def.name, def.pinyin ?? '', true), h('span', { class: 'shop__kind' }, `装備・${SLOTS[def.slot]}`)),
          h('p', { class: 'shop__desc' }, def.desc),
          !owned && needs,
          h('div', { class: 'shop__foot' }, h('span'), action));
      })),
    );
  };
  draw();
  return root;
}

const need = (ok, text) => h('li', { class: ok ? 'craft__need craft__need--ok' : 'craft__need' }, ok ? '✓ ' : '・', text);
