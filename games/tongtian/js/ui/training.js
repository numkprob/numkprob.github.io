// ============================================================
// 修行場（拠点から入る。設計書 4.1・4.9・5.7）
// 声調ファーム（苏云）・漢字錬成工房（顾墨）への入口と、放置収益の収穫箱
// ============================================================

import { h, zh, toast } from './dom.js';
import { sfx } from '../core/sound.js';
import { faceIcon } from './portraits.js';
import { CHARACTERS } from '../systems/companions.js';
import {
  PLACES, PLACE_IDS, IDLE_MAX_COUNT, isOpen, placeState, openPlace, tickIdle, ratesOf, stash, collectStash,
} from '../systems/training.js';
import { IDLE_CAP_HOURS } from '../systems/idle.js';
import { isMarketOpen } from '../systems/market.js';

// 修行場ごとの画面（作ったものから足していく）
const SCREEN_OF = { toneFarm: 'farm', glyphForge: 'forge' };

export function trainingScreen(game) {
  const s = game.state;
  const data = game.data;
  const now = Date.now();
  tickIdle(s, data, now);
  game.save();

  const matName = (id) => data.itemDefs.materials[id]?.name ?? id;
  const gotText = (got) => [got.coins ? `铜钱 ${got.coins}` : '', ...Object.entries(got.materials ?? got).filter(([, n]) => n > 0).map(([m, n]) => `${matName(m)} ${n}`)]
    .filter(Boolean).join('・');

  const root = h('section', { class: 'screen training' });
  const coins = h('strong', {}, s.inventory.coins.toLocaleString());

  const card = (id) => {
    const p = PLACES[id];
    const owner = CHARACTERS[p.owner];
    const open = isOpen(s, id);
    const head = h('div', { class: 'place__head' },
      faceIcon(p.owner, { face: open ? 'smile' : 'normal', cls: 'avatar--small' }),
      h('div', {},
        h('h2', { class: 'place__name' }, zh(p.zh), ' ', h('small', {}, p.ja)),
        h('p', { class: 'place__desc' }, p.desc)));
    if (!open) {
      return h('article', { class: 'place card-panel place--locked' }, head,
        h('p', { class: 'place__lock' }, `${owner.name}が仲間になると開く。`));
    }
    const m = placeState(s, id);
    const rates = ratesOf(s, data, id);
    const box = stash(s, id);
    const production = rates.count >= IDLE_MAX_COUNT ? '基本生産量は最大' : IDLE_MAX_COUNT + '件で基本生産量が最大';
    const ready = !!SCREEN_OF[id];
    const stashLine = m.openedAt
      ? h('div', { class: 'place__stash' },
        h('p', {},
          h('strong', {}, '収穫箱　'),
          box.coins || Object.keys(box.materials).length ? gotText({ coins: box.coins, materials: box.materials }) : 'まだ空',
          h('span', { class: 'place__hours' }, `（${box.hours.toFixed(1)} / ${IDLE_CAP_HOURS}時間ぶん${box.full ? '・満杯' : ''}）`)),
        h('p', { class: 'place__rate' },
          rates.count > 0
            ? `習熟 ${rates.count}件・${production}　毎時 铜钱 ${fmt(rates.coins)}${Object.entries(rates.materials).map(([mm, v]) => `・${matName(mm)} ${fmt(v)}`).join('')}`
            : `習熟した${p.unit}がまだない。復習を重ねて習熟する（段階4）と、遊んでいない間も生産する。`),
        h('button', {
          class: 'btn btn--small', disabled: !box.coins && !Object.keys(box.materials).length,
          onclick: () => {
            tickIdle(s, data, Date.now());
            const got = collectStash(s, id);
            game.save();
            sfx('coin');
            toast(`受け取った：${gotText(got)}`);
            draw();
          },
        }, '受け取る'))
      : null;
    return h('article', { class: 'place card-panel' }, head, stashLine,
      !m.openedAt && h('p', { class: 'place__desc' }, owner.name + (id === 'toneFarm'
        ? '「空いた畑にまいて、3回正解したら収穫よ。まずは四声の試練を目指そう！」'
        : '「おまかせで字を進めよう。簡体字を納品すると装備の材料になるぞ。」')),
      h('div', { class: 'form__actions' },
        ready
          ? h('button', {
            class: 'btn btn--primary',
            onclick: () => {
              const starter = openPlace(s, id, Date.now());
              game.save();
              if (starter && Object.keys(starter).length) toast(`${owner.name}から：${gotText(starter)}`);
              game.go(SCREEN_OF[id], { guided: starter !== null });
            },
          }, m.openedAt ? `${p.ja}へ` : `${owner.name}と始める`)
          : h('span', { class: 'place__soon' }, '準備中（このあとの更新で開きます）'),
        m.openedAt && ready && h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go(SCREEN_OF[id], { guided: true }) }, `${owner.name}の案内をもう一度`)));
  };

  const draw = () => {
    const required = [
      { name: '声調ファーム・四声', passed: s.minigames.toneFarm?.trials?.fourTones },
      { name: '声調ファーム・組み合わせ', passed: s.minigames.toneFarm?.trials?.pairs },
      { name: '漢字錬成工房・部品', passed: s.minigames.glyphForge?.trials?.parts },
    ];
    coins.textContent = s.inventory.coins.toLocaleString();
    root.replaceChildren(
      h('div', { class: 'screen__top' },
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '← 野営地へ')),
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('修行场'), ' ', h('small', {}, '修行場')),
      h('p', { class: 'lead' }, '仲間が作った修行場。習熟した項目が多いほど、遊んでいない間にも収穫がたまる（8時間ぶんまで）。'),
      h('p', { class: 'training__coins' }, zh('铜钱'), ' ', coins),
      h('details', { class: 'card-panel' },
        h('summary', {}, '饕餮に挑むための試練　' + required.filter(t => t.passed).length + ' / ' + required.length),
        required.map(t => h('p', {}, t.passed ? '✓ ' : '○ ', t.name))),
      ...PLACE_IDS.map(card),
      h('button', { class: 'btn', onclick: () => game.go('review') }, '復習　忘れそうな語を練習する'),
      // 作业台：修行場の素材で装備を作る
      h('article', { class: 'place card-panel' },
        h('div', { class: 'place__head' },
          h('span', { class: 'place__icon', 'aria-hidden': 'true' }, '⚒'),
          h('div', {},
            h('h2', { class: 'place__name' }, zh('作业台'), ' ', h('small', {}, '装備を作る')),
            h('p', { class: 'place__desc' }, '修行場の素材と铜钱で、青铜笔や清音の墨などの装備を作る。'))),
        h('div', { class: 'form__actions' },
          h('button', { class: 'btn btn--primary', onclick: () => game.go('craft') }, '作业台へ'))),
      // 市場の店番（殷墟の市場に着くと開く）
      h('article', { class: `place card-panel${isMarketOpen(s) ? '' : ' place--locked'}` },
        h('div', { class: 'place__head' },
          faceIcon('xiaoyang', { face: isMarketOpen(s) ? 'smile' : 'normal', cls: 'avatar--small' }),
          h('div', {},
            h('h2', { class: 'place__name' }, zh('小摊'), ' ', h('small', {}, '市場の店番')),
            h('p', { class: 'place__desc' }, '晓阳の屋台を手伝う。客の注文を聞いて、品物と数を当てる。'))),
        isMarketOpen(s)
          ? h('div', { class: 'form__actions' }, h('button', { class: 'btn btn--primary', onclick: () => game.go('market') }, '店番へ'))
          : h('p', { class: 'place__lock' }, '殷墟の市場（区域4）に着くと開く。')),
    );
  };
  draw();
  return root;
}

const fmt = (v) => (Number.isInteger(v) ? String(v) : String(+v.toFixed(3)));
