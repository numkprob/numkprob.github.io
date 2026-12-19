import { enterPlace } from './invitations.js';
import { itemIcon } from './itemArt.js';
import { effectText } from './items.js';
import { resource } from './trainingArt.js';
import { h, zh, ruby, toast } from './dom.js';
import { sfx } from '../core/sound.js';
import { SLOTS, canCraft, craft, equip, trialPassed } from '../systems/equipment.js';
import { PLACES, isOpen } from '../systems/training.js';
import { TRIALS as FARM_TRIALS } from '../systems/toneFarm.js';
import { TRIALS as FORGE_TRIALS } from '../systems/glyphForge.js';

const TRIAL_NAMES = { toneFarm: FARM_TRIALS, glyphForge: FORGE_TRIALS };

export function trialLabel(key) {
  const [place, id] = key.split('.');
  return PLACES[place].ja + '「' + TRIAL_NAMES[place][id].name + '」';
}

export function craftScreen(game, { door = false } = {}) {
  const { state: s, data } = game;
  const inv = s.inventory;
  const list = [...data.equipment.values()].filter(e => e.craft);
  const root = h('section', { class: 'screen craft' });
  let selected = door ? data.equipment.get('qingtongbi') : null;

  function focusDetail() {
    if (!document.querySelector('dialog[open]')) root.querySelector('#craft-item-name')?.focus({ preventScroll: true });
  }

  function detail(def) {
    const owned = inv.equipment.includes(def.id);
    const worn = inv.equipped[def.slot] === def.id;
    const can = canCraft(s, def);
    const error = h('p', { class: 'field__error', role: 'alert' });
    const needs = [
      ...Object.entries(def.materials ?? {}).map(([id, n]) => {
        const amount = inv.materials[id] ?? 0;
        return need(amount >= n, resource(data, id, amount, n));
      }),
      need(inv.coins >= def.price, resource(data, 'coins', inv.coins, def.price)),
      ...(def.craft.trials ?? []).map(key => {
        const [place] = key.split('.');
        const passed = trialPassed(s, key);
        return need(passed, trialLabel(key), door && !passed && isOpen(s, place) &&
          h('button', {
            class: 'btn btn--small',
            onclick: () => enterPlace(game, place, { guided: false, returnTo: 'craft' }),
          }, '試練を確認'));
      }),
    ];

    const action = h('button', {
      class: 'btn btn--primary',
      disabled: worn || !owned && !can.ok,
      onclick: () => {
        if (action.disabled) return;
        action.disabled = true;
        const previous = structuredClone(inv);
        const result = owned ? { ok: equip(s, def.slot, def.id) } : craft(s, def);
        if (!result.ok || !game.save({ retry: true })) {
          Object.assign(inv, previous);
          error.textContent = result.reason ?? '保存できませんでした。もう一度お試しください。';
          action.disabled = false;
          return;
        }
        if (owned) toast(def.name + 'を装備した。');
        else sfx('chest');
        draw();
        focusDetail();
      },
    }, worn ? '装備中' : owned ? '装備する' : can.ok ? '作る' : '材料・条件が足りない');

    return h('article', { class: 'card-panel bag-detail craft-detail' },
      h('div', { class: 'bag-detail__type' }, SLOTS[def.slot] + (owned ? ' ・ 所持済み' : '')),
      itemIcon(def.id),
      h('h2', { id: 'craft-item-name', tabindex: '-1' }, ruby(def.name, def.pinyin)),
      h('p', { class: 'bag-detail__effect' }, effectText(def.effect, data.skills)),
      h('p', { class: 'bag-detail__desc' }, def.desc),
      !owned && h('h3', {}, '製作に必要なもの'),
      !owned && h('ul', { class: 'craft__needs' }, needs),
      error,
      action);
  }

  function draw() {
    const hasBrush = inv.equipment.includes('qingtongbi');
    root.replaceChildren(
      h('div', { class: 'screen__top' },
        h('button', {
          class: 'btn btn--ghost btn--small',
          onclick: () => {
            if (door) return game.go('explore');
            if (!selected) return game.go('base');
            const id = selected.id;
            selected = null;
            draw();
            root.querySelector('[data-recipe="' + id + '"]')?.focus();
          },
        }, door ? hasBrush ? '← 錆びた扉へ戻る' : '← 探索に戻る' : selected ? '← 装備一覧へ' : '← 野営地へ')),
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('作业台'), ' ', h('small', {}, '作業台')),
      selected ? detail(selected) :
        h('ul', { class: 'craft-recipes', 'aria-label': '製作できる装備の一覧' },
          list.map(def => h('li', {}, h('button', {
            class: 'bag-tile craft-recipe',
            'data-recipe': def.id,
            onclick: () => {
              selected = def;
              draw();
              focusDetail();
            },
          }, itemIcon(def.id), h('strong', {}, zh(def.name)))))));
  }

  draw();
  return root;
}

const need = (ok, ...content) => h('li', { class: ok ? 'craft__need craft__need--ok' : 'craft__need' },
  h('span', { class: 'recipe-status', 'aria-label': ok ? '条件を満たしています' : '不足' }, ok ? '✓' : '○'),
  h('span', { class: 'recipe-amount' }, ...content));
