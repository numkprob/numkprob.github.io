import { enterPlace, newPlaceBadge, pendingInvites } from './invitations.js';
import { h, zh } from './dom.js';
import { sfx } from '../core/sound.js';
import { faceIcon } from './portraits.js';
import { CHARACTERS } from '../systems/companions.js';
import { PLACES, PLACE_IDS, isOpen, placeState, tickIdle, stash, collectStash } from '../systems/training.js';
import { IDLE_CAP_HOURS } from '../systems/idle.js';
import { isMarketOpen } from '../systems/market.js';
import { TRIALS as FARM_TRIALS, trialStatus as farmStatus } from '../systems/toneFarm.js';
import { TRIALS as FORGE_TRIALS, trialStatus as forgeStatus } from '../systems/glyphForge.js';
import { trialCard } from './trial.js';
import { trainingArt, resource, wallet } from './trainingArt.js';

const REQUIRED = [
  { place: 'toneFarm', id: 'fourTones', trials: FARM_TRIALS, status: farmStatus },
  { place: 'toneFarm', id: 'pairs', trials: FARM_TRIALS, status: farmStatus },
  { place: 'glyphForge', id: 'parts', trials: FORGE_TRIALS, status: forgeStatus },
];

const market = { ja: '市場の店番', owner: 'xiaoyang' };
const joinHint = id => CHARACTERS[PLACES[id].owner].name + 'が仲間になると開きます。';
const available = box => box.coins > 0 || Object.keys(box.materials).length > 0;

export function trainingScreen(game) {
  const { state: s, data } = game;
  tickIdle(s, data, Date.now());
  game.save();

  const root = h('section', { class: 'screen training' });
  const pending = pendingInvites(s);
  const openPlaces = PLACE_IDS.filter(id => isOpen(s, id));
  const guideOwner = openPlaces.length ? PLACES[openPlaces[0]].owner : null;
  const flags = s.story.flags;
  let showGuide = !flags.harvestBoxGuideSeen;

  function placeCard(id, place, open, reason) {
    const fresh = pending.includes(id);
    const go = () => id === 'market'
      ? game.go('market', { guided: fresh, showIntro: true })
      : enterPlace(game, id, { guided: fresh || !placeState(s, id).openedAt });
    return h('li', { class: 'training-place' },
      h('button', {
        class: 'training-place__tile',
        disabled: !open,
        'aria-describedby': open ? null : 'place-lock-' + id,
        onclick: go,
      },
      trainingArt(id),
      fresh && newPlaceBadge(),
      h('span', { class: 'training-place__name' }, place.ja)),
      open
        ? !fresh && id !== 'market' && h('button', {
          class: 'btn btn--ghost btn--small training-place__guide',
          onclick: () => enterPlace(game, id, { guided: true }),
        }, CHARACTERS[place.owner].name + 'の案内')
        : h('small', { id: 'place-lock-' + id }, reason));
  }

  function boxCard(id) {
    const place = PLACES[id];
    const workshop = placeState(s, id);
    const box = stash(s, id);
    const ready = !!workshop.openedAt && available(box);
    const materialIds = Object.keys(place.rate.materials);
    const label = !workshop.openedAt ? '入場後に解放' : box.full ? '満杯' : ready ? '受け取り可' : '受取分なし';
    const error = h('p', { class: 'field__error', role: 'alert' });
    const claim = h('button', {
      class: 'btn btn--small btn--primary',
      disabled: !ready,
      'aria-label': place.ja + 'の収穫を受け取る',
      onclick: () => {
        if (claim.disabled) return;
        tickIdle(s, data, Date.now());
        if (!available(stash(s, id))) return;
        claim.disabled = true;
        const idle = structuredClone(workshop.idle);
        const { coins, materials } = s.inventory;
        const oldMaterials = { ...materials };
        collectStash(s, id);
        if (!game.save({ retry: true })) {
          workshop.idle = idle;
          s.inventory.coins = coins;
          s.inventory.materials = oldMaterials;
          claim.disabled = false;
          error.textContent = '保存できませんでした。もう一度お試しください。';
          return;
        }
        sfx('coin');
        document.getElementById('harvest-' + id).replaceWith(boxCard(id));
        root.querySelector('.resource-wallet').replaceWith(wallet(s, data));
        document.getElementById('harvest-' + id).focus({ preventScroll: true });
      },
    }, '受け取る');
    return h('article', { id: 'harvest-' + id, class: 'harvest-box', tabindex: '-1' },
      h('div', { class: 'harvest-box__top' },
        trainingArt(ready ? 'chestOpen' : 'chestClosed'),
        h('div', {}, h('h3', {}, place.ja), h('small', {}, label))),
      h('progress', { max: IDLE_CAP_HOURS, value: box.hours, 'aria-label': place.ja + 'の収穫箱の蓄積' }),
      h('div', { class: 'resource-row' }, resource(data, 'coins', box.coins),
        ...materialIds.map(m => resource(data, m, box.materials[m] ?? 0))),
      claim, error);
  }

  function toggleGuide() {
    showGuide = !showGuide;
    guide.hidden = !showGuide;
    guideToggle.setAttribute('aria-expanded', String(showGuide));
    if (!showGuide && !flags.harvestBoxGuideSeen) {
      flags.harvestBoxGuideSeen = true;
      if (!game.save({ retry: true })) delete flags.harvestBoxGuideSeen;
    }
  }
  const guideToggle = h('button', {
    class: 'btn btn--ghost btn--small', 'aria-controls': 'harvest-guide',
    'aria-expanded': String(showGuide), onclick: toggleGuide,
  }, '収穫箱の案内');
  const guide = guideOwner && h('div', { id: 'harvest-guide', class: 'harvest-guide card-panel', hidden: !showGuide },
    faceIcon(guideOwner, { face: 'smile', cls: 'avatar--small' }),
    h('div', {},
      h('strong', {}, CHARACTERS[guideOwner].name),
      h('p', {}, 'ここは、留守の間にも貯まる収穫箱。畑で作物を選んで収穫するのとは別だよ。'),
      h('p', {}, 'ファームや工房に入ったあと、復習で作物や字が「習熟（段階4）」になると、そこの箱に銅銭や素材が貯まるよ。'),
      h('p', {}, '箱が開いたら「受け取る」を押してね。貯まるのは最大8時間ぶんだよ。'),
      h('button', { class: 'btn btn--small', onclick: () => {
        toggleGuide();
        guideToggle.focus();
      } }, 'わかった')));

  const passed = REQUIRED.filter(({ place, id }) => s.minigames[place]?.trials?.[id]).length;
  root.append(
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '← 野営地へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('修行场'), ' ', h('small', {}, '修行場')),
    wallet(s, data),
    h('ul', { class: 'training-places', 'aria-label': '修行施設' },
      ...PLACE_IDS.map(id => placeCard(id, PLACES[id], isOpen(s, id), joinHint(id))),
      placeCard('market', market, isMarketOpen(s), '殷墟の市場（区域4）で開きます。')));

  if (openPlaces.length) root.append(h('section', { class: 'harvest-area' },
    h('div', { class: 'training-section-head' }, h('h2', {}, '収穫箱'), guideToggle),
    guide,
    h('div', { class: 'harvest-grid' }, openPlaces.map(boxCard))));

  root.append(h('section', {},
    h('div', { class: 'training-section-head' },
      h('h2', {}, '饕餮への試練'), h('span', { 'aria-label': passed + '件合格、全3件' }, passed + ' / 3')),
    h('ul', { class: 'trial-forts' }, REQUIRED.map(({ place, id, trials, status }, index) => {
      const st = isOpen(s, place) ? status(s, data, id) : { ok: false, reason: joinHint(place) };
      return trialCard(id, trials[id], st, index,
        () => enterPlace(game, place, { guided: false, initialTrial: id }));
    }))));
  return root;
}
