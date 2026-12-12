// ============================================================
// 戦闘の画面（設計書 4.4）
// 計算は systems/battle.js。ここは見せ方と、問題への答えを学習の記録に残すところ。
// params：{ roomId }（探索の地図の上の敵の ID）
// ============================================================

import { h, zh, toast, reducedMotion } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { faceIcon } from './portraits.js';
import { makeQuestion } from '../systems/quiz.js';
import { answerPractice, learnedItems } from '../systems/learning.js';
import {
  ELEMENTS, COMBO_MAX, TIME_LIMIT_MS, DEFENSE_LIMIT_MS, partyMaxHp,
  createBattle, actions, chooseAction, resolveAnswer, enemyTurn, resolveDefense, pickBattleItem, rewardOf,
} from '../systems/battle.js';
import { objectOf, winBattle, defeat } from '../systems/explore.js';
import { CHARACTERS, ELEMENT_OF, joinedCompanions } from '../systems/companions.js';
import { questionView } from './quizview.js';
import { playerLevel } from './base.js';

export function battleScreen(game, params = {}) {
  const s = game.state;
  const data = game.data;
  const area = data.areas.get(s.explore.area);
  const room = area && objectOf(area, params.roomId);
  const enemyData = room && data.enemies.get(room.enemy);
  if (!enemyData) {
    queueMicrotask(() => game.go('explore'));
    return h('div');
  }

  const audio = hasChineseVoice();
  const lv = playerLevel(s);
  const maxHp = partyMaxHp(lv);
  const companions = joinedCompanions(s).map((id) => ({
    id,
    name: CHARACTERS[id].name,
    level: s.companions[id]?.level ?? 1,
    element: ELEMENT_OF[id],
    skills: Object.values(data.skills).filter((sk) => sk.owner === id),
  }));
  const b = createBattle(enemyData, {
    lv, maxHp, hp: s.explore.hp ?? maxHp, companions, tea: s.inventory.items.tea ?? 0,
  });

  const root = h('section', { class: 'screen battle' });
  const pool = () => ({ learned: learnedItems(s, data.items), all: [...data.items.values()] });

  // ---------------- 表示の部品 ----------------
  const bar = (value, max, cls) => h('div', {
    class: `hpbar ${cls}`, role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(value),
  }, h('span', { style: `width:${Math.max(0, (value / max) * 100)}%` }));

  const element = (id) => id && h('span', { class: 'elem', style: `--elem:${ELEMENTS[id].color}`, title: `属性：${ELEMENTS[id].name}` }, zh(ELEMENTS[id].zh));

  const enemyPanel = () => h('div', { class: 'foe card-panel' },
    h('div', { class: 'foe__head' },
      h('div', {},
        h('ruby', { class: 'foe__name', lang: 'zh-CN' }, b.enemy.name, h('rt', { lang: 'zh-Latn' }, b.enemy.pinyin)),
        h('span', { class: 'foe__ja' }, b.enemy.ja)),
      element(b.enemy.element),
    ),
    bar(b.enemy.hp, b.enemy.maxHp, 'hpbar--foe'),
    h('p', { class: 'foe__meta' }, `体力 ${b.enemy.hp} / ${b.enemy.maxHp}・出題：${b.enemy.question.label}`),
  );

  const partyPanel = () => h('div', { class: 'party' },
    h('div', { class: 'party__row' },
      h('span', { class: 'party__name' }, s.player.name, companions.map((c) => faceIcon(c.id, { fallback: CHARACTERS[c.id], cls: 'avatar--small' }))),
      h('span', { class: 'party__hp' }, `体力 ${b.party.hp} / ${b.party.maxHp}`),
    ),
    bar(b.party.hp, b.party.maxHp, b.party.hp / b.party.maxHp < 0.3 ? 'hpbar--low' : ''),
    h('div', { class: 'party__row' },
      h('span', { class: 'combo', 'aria-label': `連撃ゲージ ${b.combo} / ${COMBO_MAX}` },
        '連撃 ', Array.from({ length: COMBO_MAX }, (_, i) => h('i', { class: i < b.combo ? 'on' : '' }))),
      b.atkUpTurns > 0 && h('span', { class: 'buff' }, `攻撃力アップ あと${b.atkUpTurns}`),
    ),
  );

  const logView = () => h('ul', { class: 'blog', 'aria-live': 'polite' },
    b.log.slice(-3).map((line) => h('li', {}, line)));

  const frame = (...body) => {
    root.replaceChildren(
      h('h1', { class: 'sr-only', tabindex: '-1' }, `戦闘：${b.enemy.name}`),
      enemyPanel(), logView(), partyPanel(), ...body,
    );
  };

  const hitEffect = (cls) => {
    if (reducedMotion()) return;
    const el = root.querySelector(cls === 'foe' ? '.foe' : '.party');
    el?.classList.add('hit');
  };

  // ---------------- 流れ ----------------
  const save = () => {
    s.explore.hp = b.party.hp;
    s.inventory.items.tea = b.tea;
    game.save();
  };

  // プレイヤーの番：行動を選ぶ
  const playerTurn = () => {
    frame(h('div', { class: 'acts' }, actions(b).map((a) => h('button', {
      class: `act${a.special ? ' act--special' : ''}`, disabled: a.disabled,
      onclick: () => act(a.id),
    },
      h('span', { class: 'act__label', lang: a.zh ? 'zh-CN' : null }, a.label),
      h('span', { class: 'act__sub' }, a.disabled && a.reason ? a.reason : a.sub),
    ))));
    root.querySelector('.act:not(:disabled)')?.focus({ preventScroll: true });
  };

  const act = (id) => {
    const r = chooseAction(b, id);
    if (r.question) return ask(r.question, r.kind);
    if (id === 'tea') sfx('heal');
    if (id === 'attack') { sfx('hit'); hitEffect('foe'); }
    save();
    after(r);
  };

  // 問題を出す。kind：word / skill / combo / defense
  const LABEL = { word: '言灵：答えて攻撃', skill: '仲間の技：答えて発動', combo: '合体技', defense: '敵の攻撃！ 正解で守る' };
  const ask = (spec, kind) => {
    const pick = pickBattleItem(s.srs, data.items, spec, { now: Date.now(), audio });
    if (!pick) {
      // 学んだ語がひとつもないとき（ふつうは起きない）
      toast('まだ学んだ語がありません。竹简で学びましょう。');
      return kind === 'defense' ? after(resolveDefense(b, { correct: false })) : after(resolveAnswer(b, { correct: false, ms: TIME_LIMIT_MS }));
    }
    const { item, skill } = pick;
    const q = makeQuestion(item, skill, pool());
    let result = null;
    const step = kind === 'combo' ? `（${b.pending.step} / 2）` : '';
    frame(questionView(q, item, {
      header: h('p', { class: `bq__label bq__label--${kind}` }, LABEL[kind] + step),
      timeLimit: kind === 'defense' ? DEFENSE_LIMIT_MS : TIME_LIMIT_MS,
      showPinyin: s.settings.showPinyin,
      onAnswer: (correct, ms) => {
        const stage = answerPractice(s, item.id, skill, correct, ms, Date.now());
        result = kind === 'defense' ? resolveDefense(b, { correct }) : resolveAnswer(b, { correct, ms, stage });
        save();
        // 答え合わせの間に、体力の変化を先に見せる
        root.querySelector('.foe').replaceWith(enemyPanel());
        root.querySelector('.party').replaceWith(partyPanel());
        root.querySelector('.blog').replaceWith(logView());
        if (result.damage && kind !== 'defense') hitEffect('foe');
        if (kind === 'defense' && !correct) hitEffect('party');
        // 正解・不正解の音のあとに、攻撃・守りの音
        setTimeout(() => {
          if (kind === 'defense') sfx(correct ? 'guard' : 'hurt');
          else if (result.heal && !result.damage) sfx('buff');
          else if (result.damage) sfx(result.crit > 1 ? 'crit' : kind === 'combo' ? 'combo' : 'hit');
        }, 220);
      },
      extra: () => result && h('p', { class: 'bq__effect' }, effectText(result, kind)),
      onNext: () => after(result),
      nextLabel: '続ける',
    }));
  };

  const effectText = (r, kind) => {
    if (kind === 'defense') return `受けたダメージ ${r.damage}`;
    if (r.next === 'question') return '2問目へ！';
    const parts = [];
    if (r.damage) parts.push(`${r.damage} のダメージ`);
    if (r.speed > 1.01) parts.push(`速さ ×${r.speed.toFixed(2)}`);
    if (r.crit > 1) parts.push('会心（覚えかけの語に正解）');
    if (r.heal) parts.push(`体力 +${r.heal}`);
    return parts.join('・');
  };

  const after = (r) => {
    if (r.next === 'question') return ask(r.question, r.kind);
    if (r.next === 'enemy') {
      const e = enemyTurn(b);
      return ask(e.question, 'defense');
    }
    if (r.next === 'won') return won();
    if (r.next === 'lost') return lost();
    return playerTurn();
  };

  const won = () => {
    sfx('win');
    const reward = rewardOf(enemyData);
    const { firstTime } = winBattle(s, room, reward);
    save();
    const mats = Object.entries(reward.materials).map(([id, n]) => `${data.itemDefs.materials[id]?.name ?? id} ×${n}`);
    frame(h('div', { class: 'card-panel result' },
      h('p', { class: 'result__big' }, '勝利！'),
      h('p', {}, `铜钱 +${reward.coins}${mats.length ? `・${mats.join('・')}` : ''}`),
      firstTime && h('p', {}, 'この先へ進めるようになった。'),
      h('p', { class: 'result__note' }, '戦闘で答えた問題は、復習の記録にも残ります。'),
      h('div', { class: 'form__actions' },
        h('button', { class: 'btn btn--primary', onclick: () => game.go('explore') }, '探索へ戻る')),
    ));
    root.querySelector('.result button')?.focus();
  };

  const lost = () => {
    sfx('lose');
    const { lost: coins } = defeat(s, area);
    game.save();
    frame(h('div', { class: 'card-panel result' },
      h('p', { class: 'result__big result__big--lose' }, '力尽きた……'),
      h('p', {}, `気がつくと野営地にいた。${coins > 0 ? `探索で拾った铜钱のうち ${coins} 枚を落としてしまった。` : ''}`),
      h('p', { class: 'result__note' }, '学んだ語や復習の記録は失われません。復習してから、また挑もう。'),
      h('div', { class: 'form__actions' },
        h('button', { class: 'btn btn--primary', onclick: () => game.go('base') }, '野営地へ')),
    ));
    root.querySelector('.result button')?.focus();
  };

  playerTurn();
  return root;
}
