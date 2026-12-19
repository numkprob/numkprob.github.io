import { actionInfo, actionFaces, actionMark } from './battleIcons.js';
import { playerIcon } from './avatar.js';
import { itemIcon } from './itemArt.js';
// ============================================================
// 戦闘の画面（設計書 4.4）
// 計算は systems/battle.js。ここは見せ方と、問題への答えを学習の記録に残すところ。
// params：{ roomId }（探索の地図の上の敵の ID）、輪回のときは rinne: { round, mods }（systems/rinne.js）
// ============================================================

import { h, zh, toast, reducedMotion } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { faceIcon } from './portraits.js';
import { monster } from './monsters.js';
import { equipStats } from '../systems/equipment.js';
import { makeQuestion } from '../systems/quiz.js';
import { seals } from '../systems/cihai.js';
import { sealSlots } from './sealSlots.js';
import { battlePick, battleQuestion, battleAnswer } from '../systems/cihaiLink.js';
import { answerPractice, learnedItems } from '../systems/learning.js';
import {
  ELEMENTS, COMBO_MAX, TIME_LIMIT_MS, partyMaxHp, EATEN_MAX,
  createBattle, actions, chooseAction, resolveAnswer, enemyTurn, resolveDefense, pickBattleItem, rewardOf,
  answerLimit, wantsWord, pickDevourWord, currentStage, useHint,
} from '../systems/battle.js';
import { objectOf, winBattle, defeat } from '../systems/explore.js';
import { CHARACTERS, ELEMENT_OF, joinedCompanions } from '../systems/companions.js';
import { questionView, typedQuestionView } from './quizview.js';
import { RINNE_BOSS, isUnlocked, rinneEnemy, rinneBattleOpts, finishRinne, rinneOf, wuMult } from '../systems/rinne.js';
import { playerLevel } from '../systems/level.js';
import { companionSkills } from '../systems/training.js';
import { addStat, maxStat } from '../systems/achievements.js';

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
    skills: companionSkills(s, data, id), // 修行場の試練・装備で強くなった技
  }));
  const gear = equipStats(s, data.equipment);
  // 輪回：饕餮が輪ごとに強くなり、縛り（聞き取りだけ・時間半分・ピンイン入力）が付く
  const rinne = params.rinne && room.enemy === RINNE_BOSS && isUnlocked(s) ? params.rinne : null;
  const ropts = rinne ? rinneBattleOpts(rinne.round, rinne.mods) : null;
  const foeData = rinne ? { ...rinneEnemy(enemyData, rinne.round), ja: `${enemyData.ja}・輪回 第${rinne.round}輪` } : enemyData;
  const startedAt = Date.now();
  let turnDelay = 0; // 手番の演出で増えた待ち時間は輪回の記録に含めない
  const b = createBattle(foeData, {
    timeScale: ropts?.timeScale, questionOverride: ropts?.question ?? null,
    lv, maxHp, hp: s.explore.hp ?? maxHp, companions, tea: s.inventory.items.tea ?? 0,
    atkBonus: gear.atk, timeMs: gear.timeMs, guard: gear.guard, element: gear.element,
    hints: gear.hints, comboStart: gear.comboStart, critStage: gear.critStage ?? undefined,
  });

  const root = h('section', { class: 'screen battle' });
  const pool = () => ({ learned: learnedItems(s, data.items), all: [...data.items.values()] });

  // ---------------- 表示の部品 ----------------
  // 敵の姿・体力・仲間の体力は最初に1回だけ作り、値だけを書きかえる（体力の減り方や動きを見せるため）
  const motion = !reducedMotion();
  const wait = (ms) => new Promise((r) => setTimeout(r, motion ? ms : 0));

  const bar = (cls) => {
    const el = h('div', { class: `hpbar ${cls}`, role: 'meter', 'aria-valuemin': '0' },
      h('span', { class: 'hpbar__ghost' }), h('span', { class: 'hpbar__fill' }));
    return el;
  };
  const setBar = (el, value, max) => {
    const pct = `${Math.max(0, (value / max) * 100)}%`;
    el.setAttribute('aria-valuemax', String(max));
    el.setAttribute('aria-valuenow', String(value));
    el.querySelector('.hpbar__fill').style.width = pct;
    el.querySelector('.hpbar__ghost').style.width = pct;
  };

  const element = (id) => id && h('span', { class: 'elem', style: `--elem:${ELEMENTS[id].color}`, title: `属性：${ELEMENTS[id].name}` }, zh(ELEMENTS[id].zh));

  // 敵：名前・体力の帯と、姿の舞台（数字や斬撃はその上の fx に出す）
  const foeBar = bar('hpbar--foe');
  const foeMeta = h('p', { class: 'foe__meta' });
  const belly = h('p', { class: 'belly', 'aria-live': 'polite' });
  const turnTag = h('span', { class: 'turn-tag', role: 'status', 'aria-atomic': 'true' });
  const cutIn = h('div', { class: 'turn-in', 'aria-hidden': 'true' });
  const banner = h('div', { class: 'bstage__banner', 'aria-live': 'assertive' });
  const foeArt = monster(enemyData.id, { name: enemyData.name, cls: 'bstage__mon' });
  const foeFx = h('div', { class: 'fx', 'aria-hidden': 'true' });
  // 味方
  const partyBar = bar('');
  const partyHp = h('span', { class: 'party__hp' });
  const partyStatus = h('div', { class: 'party__row' });
  const partyFx = h('div', { class: 'fx fx--party', 'aria-hidden': 'true' });
  const party = h('div', { class: 'party bhud bhud--party' },
    h('div', { class: 'party__row' },
      h('span', { class: 'party__name' }, playerIcon(s.player.avatar), h('span', { class: 'party__player' }, s.player.name), companions.map((c) => faceIcon(c.id, { fallback: CHARACTERS[c.id], cls: 'avatar--small' })), gear.element ? element(gear.element) : ''),
      partyHp),
    partyBar, partyStatus);

  // 舞台：敵の姿の上に、敵と味方の体力を重ねる（問題に答えている間も見えるよう、画面の上に留まる）
  const stage = h('div', { class: `bstage${enemyData.boss ? ' bstage--boss' : ''}` },
    h('div', { class: 'bstage__mon-wrap' }, foeArt),
    foeFx,
    h('div', { class: 'foe bhud bhud--foe' },
      h('div', { class: 'foe__head' },
        h('ruby', { class: 'foe__name', lang: 'zh-CN' }, b.enemy.name, h('rt', { lang: 'zh-Latn' }, b.enemy.pinyin)),
        h('span', { class: 'foe__ja' }, b.enemy.ja),
        element(b.enemy.element)),
      foeBar, foeMeta, belly),
    party, partyFx, turnTag, banner, cutIn,
  );

  const logBox = h('ul', { class: 'sr-only', 'aria-live': 'polite' });
  const body = h('div', { class: 'battle__body' });
  const flash = h('div', { class: 'battle__flash', 'aria-hidden': 'true' });

  const refresh = () => {
    setBar(foeBar, b.enemy.hp, b.enemy.maxHp);
    foeMeta.textContent = `体力 ${b.enemy.hp} / ${b.enemy.maxHp}・防御：${b.enemy.question.label}`;
    if (b.enemy.ward && b.wardUp) foeMeta.append(h('span', { class: 'ward', title: b.enemy.ward.hint }, `⚡ ${b.enemy.ward.name}`));
    stage.classList.toggle('bstage--warded', !!(b.enemy.ward && b.wardUp));
    // 饕餮：今の段階と、腹の中の語
    const st = currentStage(b);
    if (st) foeMeta.prepend(h('span', { class: 'stage-tag' }, `${st.name.split(' ')[0]} / ${b.enemy.phases.length}`), ' ');
    belly.replaceChildren(...(b.eaten.length ? ['腹の中 ', ...b.eaten.map((w) => zh(w.hanzi, 'belly__word')), h('span', { class: 'belly__note' }, `（${b.eaten.length}/${EATEN_MAX}・1語ごとに攻撃+2）`)] : []));
    belly.hidden = !b.eaten.length;
    if (b.stageChanged !== undefined) showStage();
    setBar(partyBar, b.party.hp, b.party.maxHp);
    partyBar.classList.toggle('hpbar--low', b.party.hp / b.party.maxHp < 0.3);
    partyHp.textContent = `体力 ${b.party.hp} / ${b.party.maxHp}`;
    partyStatus.replaceChildren(
      h('span', { class: 'combo', 'aria-label': `連撃ゲージ ${b.combo} / ${COMBO_MAX}` },
        '連撃 ', Array.from({ length: COMBO_MAX }, (_, i) => h('i', { class: i < b.combo ? 'on' : '' }))),
      b.atkUpTurns > 0 ? h('span', { class: 'buff' }, `攻撃力アップ あと${b.atkUpTurns}`) : '',
    );
    logBox.replaceChildren(...b.log.slice(-3).map((line) => h('li', {}, line)));
  };

  root.append(h('h1', { class: 'sr-only', tabindex: '-1' }, `戦闘：${b.enemy.name}`), stage, logBox, body, flash);
  refresh();

  const frame = (...children) => {
    refresh();
    body.replaceChildren(...children);
  };

  // ---------------- 動きと数字 ----------------
  /** 一度だけ動かすクラス（同じクラスを続けて付けても、もう一度動く） */
  const play = (el, cls, ms = 600) => {
    if (!motion || !el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  };
  /** 飛び出す数字・文字。kind：dmg / crit / heal / guard / miss / hurt */
  const pop = (layer, text, kind) => {
    const el = h('span', { class: `pop pop--${kind}`, style: `--dx:${Math.round(Math.random() * 40 - 20)}px` }, text);
    layer.append(el);
    setTimeout(() => el.remove(), motion ? 1400 : 900);
  };
  /** 斬撃・技の光。kind：word / skill / combo / attack */
  const slash = (kind) => {
    if (!motion) return;
    const paths = {
      attack: ['M40,40 L160,160'],
      word: ['M30,60 C80,70 120,120 170,150'],
      skill: ['M100,20 C150,20 180,60 180,100 C180,150 140,180 100,180 C50,180 20,140 20,100 C20,60 50,20 100,20'],
      combo: ['M30,50 C80,60 120,120 170,160', 'M170,40 C120,60 80,120 30,160'],
    }[kind] ?? ['M40,40 L160,160'];
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.setAttribute('class', `slash slash--${kind}`);
    svg.innerHTML = paths.map((d, i) => `<path d="${d}" pathLength="1" style="animation-delay:${i * 120}ms"/>`).join('');
    foeFx.append(svg);
    setTimeout(() => svg.remove(), 900);
  };

  /** 敵が受けた変化を見せる（体力の差から） */
  const showFoeChange = (before, kind) => {
    const dmg = before - b.enemy.hp;
    if (dmg > 0) {
      slash(kind);
      setTimeout(() => {
        play(foeArt, 'is-hurt', 500);
        pop(foeFx, String(dmg), lastCrit ? 'crit' : 'dmg');
        if (lastCrit) pop(foeFx, '会心！', 'crit-label');
      }, motion ? 160 : 0);
    } else if (kind !== 'heal') {
      pop(foeFx, 'ミス', 'miss');
    }
  };
  /** 味方が受けた変化を見せる */
  const showPartyChange = (before, { guarded = false } = {}) => {
    const diff = b.party.hp - before;
    if (diff > 0) pop(partyFx, `+${diff}`, 'heal');
    if (diff < 0) {
      if (guarded) {
        pop(partyFx, '守った！', 'guard-label');
        pop(partyFx, String(-diff), 'guard');
        play(party, 'is-guard', 500);
      } else {
        pop(partyFx, String(-diff), 'hurt');
        play(party, 'is-hurt', 500);
        play(root, 'is-shake', 400);
        play(flash, 'is-on', 450);
      }
    }
  };
  let lastCrit = false;

  /** ボスの段階が変わったときの帯 */
  function showStage() {
    const st = b.enemy.phases[b.stageChanged];
    delete b.stageChanged;
    banner.replaceChildren(h('strong', {}, st.name), st.text && h('span', {}, st.text));
    banner.classList.add('is-on');
    if (b.stage > 0) { sfx('encounter'); play(stage, 'is-shake', 400); }
    clearTimeout(showStage.t);
    showStage.t = setTimeout(() => banner.classList.remove('is-on'), motion ? 3200 : 4000);
  }

  // 手番が移るときだけ表示。合体技の2問目・敵の連続攻撃は同じ手番のまま。
  const turnMs = 760;
  function showTurn(side) {
    const mine = side === 'player';
    const label = mine ? 'あなたの番' : '敵の番';
    stage.dataset.turn = side;
    turnTag.textContent = label;
    cutIn.replaceChildren();
    if (!motion) return;
    const face = mine ? playerIcon(s.player.avatar) : monster(enemyData.id, { name: enemyData.name });
    const strip = h('div', { class: 'turn-in__strip', style: '--turn-ms:' + turnMs + 'ms' },
      h('span', { class: 'turn-in__face' }, face),
      h('span', { class: 'turn-in__text' },
        h('small', {}, 'TURN ' + b.turn), h('strong', {}, label)));
    cutIn.append(strip);
    setTimeout(() => strip.remove(), turnMs);
  }

  function endTurns() {
    cutIn.replaceChildren();
    turnTag.hidden = true;
    delete stage.dataset.turn;
  }

  // ---------------- 流れ ----------------
  const save = () => {
    s.explore.hp = b.party.hp;
    s.inventory.items.tea = b.tea;
    return game.save();
  };

  // プレイヤーの番：行動を選ぶ
  const playerTurn = () => {
    showTurn('player');
    const sea = battlePick(s, ropts, previous, Date.now());
    const menu = actions(b);
    if (sea) menu.push({ id: 'cihai', label: '词海', zh: true, sub: '词海の既習語で言灵を使う' });
    frame(h('div', { class: 'acts' }, menu.map(a => {
      if (a.id === 'cihai') return h('button', {
        class: 'act act--special', title: a.sub, onclick: () => act('word', sea),
      }, h('span', { class: 'act__label' }, zh(a.label)),
      h('span', { class: 'act__sub' }, sea.due ? '復習で攻撃' : '練習で攻撃'));
      const info = actionInfo(b, a.id);
      const actor = info.skill ? CHARACTERS[info.actors[0]].name : '';
      const hint = a.disabled && a.reason ? a.reason : info.hint;
      return h('button', {
        class: 'act' + (a.special ? ' act--special' : ''), disabled: a.disabled,
        title: info.skill?.desc ?? a.sub, onclick: () => act(a.id),
      },
        actionFaces(info, s.player, enemyData),
        h('span', { class: 'act__label', lang: a.zh ? 'zh-CN' : null },
          a.id === 'tea' && itemIcon('tea'), a.label),
        actionMark(info.type),
        h('span', { class: 'act__sub' }, actor && zh(actor), actor && ' ・ ', hint));
    })));
    root.querySelector('.act:not(:disabled)')?.focus({ preventScroll: true });
  };

  const act = async (id, sea = null) => {
    const foeBefore = b.enemy.hp;
    const partyBefore = b.party.hp;
    cutIn.replaceChildren(); // 演出中でもすぐ行動できる
    const r = chooseAction(b, id);
    if (r.question) return ask(r.question, r.kind, sea);
    if (r.ignored) return;
    body.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    lastCrit = false;
    if (id === 'tea') { sfx('heal'); showPartyChange(partyBefore); }
    if (id === 'attack') { sfx('hit'); showFoeChange(foeBefore, 'attack'); }
    save();
    refresh();
    if (r.next === 'enemy') return after(r, 750);
    await wait(750);
    after(r);
  };

  // 問題を出す。kind：word / skill / combo / defense
  const questionHeader = (kind, step) => {
    const info = actionInfo(b, kind === 'skill' ? 'skill:' + b.pending.skill.id : kind);
    const label = {
      word: '言灵', skill: info.skill?.name, combo: '合体技',
      defense: '敵の攻撃！ 正解で守る', reclaim: '取り返す',
    }[kind];
    return h('p', { class: 'bq__label bq__label--' + kind },
      actionFaces(info, s.player, enemyData),
      info.skill && zh(CHARACTERS[info.actors[0]].name),
      kind === 'skill' || kind === 'word' ? zh(label) : label,
      actionMark(info.type), step);
  };
  let previous = null;
  const ask = (spec, kind, sea = null) => {
    // 食べられた語は、取り返すまで出ない
    const pick = sea ? { item: sea.word, skill: sea.skill } :
      pickBattleItem(s.srs, data.items, spec, { now: Date.now(), audio, previous, exclude: b.eaten.map((w) => w.id) });
    if (!pick) {
      // 学んだ語がひとつもないとき（ふつうは起きない）
      toast('まだ学んだ語がありません。竹简で学びましょう。');
      return kind === 'defense' ? after(resolveDefense(b, { correct: false })) : after(resolveAnswer(b, { correct: false, ms: TIME_LIMIT_MS }));
    }
    const { item, skill } = pick;
    previous = item.id;
    const q = sea ? battleQuestion(sea, s.cihai.records, data.items) : makeQuestion(item, skill, pool());
    let result = null;
    const step = kind === 'combo' ? `（${b.pending.step} / 2）` : kind === 'defense' && b.volleyLeft > 1 ? `（あと${b.volleyLeft}回）` : '';
    const foeBefore = b.enemy.hp;
    const partyBefore = b.party.hp;
    // 敵の攻撃：構える（答えるまで）
    foeArt.classList.toggle('is-windup', kind === 'defense' && motion);
    // ピンイン入力（輪回の縛り）：読みのある項目は、打って答える。記録は「読み」に入れる
    const typed = !!(ropts?.typing && item.pinyinNum && item.kind !== 'grammar');
    const recSkill = typed && s.srs[item.id]?.reading ? 'reading' : skill;
    const view = typed ? (o) => typedQuestionView(item, o) : (o) => questionView(q, item, o);
    frame(view({
      header: questionHeader(kind, sea ? '・词海' : step),
      timeLimit: answerLimit(b, kind === 'defense' ? 'defense' : 'attack'),
      hint: b.hints > 0 ? { left: () => b.hints, use: () => useHint(b) } : null,
      showPinyin: s.settings.showPinyin,
      onAnswer: (correct, ms) => {
        const rank = () => seals(s.cihai.records).stamps.find(a => a.id === sea.word.island);
        const before = sea && rank();
        const stage = sea ? battleAnswer(s, sea, correct, ms, Date.now()) :
          answerPractice(s, item.id, recSkill, correct, ms, Date.now());
        result = kind === 'defense' ? resolveDefense(b, { correct }) : resolveAnswer(b, { correct, ms, stage });
        // 実績の記録：連撃ゲージの最高と、決めた合体技
        maxStat(s, 'bestCombo', b.combo);
        if (kind === 'combo' && result.next !== 'question' && result.damage) addStat(s, 'combos');
        if (save() && sea) {
          const earned = rank();
          if (earned.rank > before.rank) {
            const toast = h('div', { class: 'battle-seal', role: 'status' },
              earned.name + 'の' + earned.medal + '印を獲得！', sealSlots(earned, true));
            root.append(toast);
            setTimeout(() => toast.remove(), 2500);
          }
        }
        // 答え合わせの間に、体力の変化と動きを先に見せる
        lastCrit = (result.crit ?? 1) > 1;
        refresh();
        if (kind === 'defense') {
          foeArt.classList.remove('is-windup');
          play(foeArt, 'is-lunge', 520);
          setTimeout(() => showPartyChange(partyBefore, { guarded: correct }), motion ? 220 : 0);
        } else if (result.next !== 'question') {
          if (b.enemy.hp < foeBefore || !result.heal) showFoeChange(foeBefore, kind === 'skill' ? 'skill' : kind === 'combo' ? 'combo' : 'word');
          if (result.reclaimed) pop(foeFx, `「${result.reclaimed.hanzi}」を取り返した！`, 'crit-label');
          showPartyChange(partyBefore);
        }
        // 正解・不正解の音のあとに、攻撃・守りの音
        setTimeout(() => {
          if (kind === 'defense') sfx(correct ? 'guard' : 'hurt');
          else if (result.heal && !result.damage) sfx('buff');
          else if (result.damage) sfx(result.crit > 1 ? 'crit' : kind === 'combo' ? 'combo' : 'hit');
        }, 220);
      },
      extra: () => result && h('p', { class: 'bq__effect' }, effectText(result, kind)),
      onNext: () => after(result),
      tapAnywhere: true, nextLabel: 'タップで続ける',
    }));
  };

  const effectText = (r, kind) => {
    if (kind === 'defense') return `受けたダメージ ${r.damage}${r.next === 'defense' ? '・まだ来る！' : ''}`;
    if (r.next === 'question') return '2問目へ！';
    const parts = [];
    if (r.damage) parts.push(`${r.damage} のダメージ`);
    if (r.speed > 1.01) parts.push(`速さ ×${r.speed.toFixed(2)}`);
    if (r.crit > 1) parts.push('会心（覚えかけの語に正解）');
    if (r.reclaimed) parts.push(`「${r.reclaimed.hanzi}」を取り返した`);
    if (r.heal) parts.push(`体力 +${r.heal}`);
    return parts.join('・');
  };

  const after = async (r, actionMs = 0) => {
    if (r.next === 'question') return ask(r.question, r.kind);
    if (r.next === 'defense') return ask(r.question, 'defense'); // 続けて攻撃してくる（饕餮の咆哮）
    if (r.next === 'enemy') {
      // 解答タイマーと読み上げは帯が消えたあとで開始。連打で二重進行させない。
      body.querySelectorAll('button').forEach(button => { button.disabled = true; });
      if (motion && actionMs) await wait(300); // 通常攻撃・回復の数字を先に見せる
      if (!root.isConnected) return;
      showTurn('enemy');
      if (motion) {
        await wait(turnMs);
        turnDelay += turnMs + (actionMs ? 300 - actionMs : 0);
        if (!root.isConnected) return;
      }
      // 饕餮の第1段階：覚えた語を食べる
      const word = wantsWord(b) ? pickDevourWord(s.srs, data.items, b.eaten.map((w) => w.id)) : null;
      const e = enemyTurn(b, { word });
      if (e.ate) { pop(foeFx, `「${e.ate.hanzi}」を食べた！`, 'crit-label'); play(foeArt, 'is-lunge', 520); }
      return ask(e.question, 'defense');
    }
    if (r.next === 'won') return won();
    if (r.next === 'lost') return lost();
    return playerTurn();
  };

  const won = async () => {
    endTurns();
    body.replaceChildren();
    // 腹の中の語は、倒すと戻る
    if (b.eaten.length) { b.log.push(`食べられていた言葉（${b.eaten.map((w) => w.hanzi).join('・')}）が戻ってきた。`); b.eaten = []; refresh(); }
    if (motion) {
      foeArt.classList.add('is-dead');
      await wait(900);
    }
    sfx('win');
    const reward = rewardOf(enemyData);
    const { firstTime } = winBattle(s, room, reward);
    const elapsed = Math.max(0, Date.now() - startedAt - turnDelay);
    const rin = rinne ? finishRinne(s, { round: rinne.round, mods: rinne.mods, ms: elapsed }) : null;
    save();
    const secs = Math.round(elapsed / 1000);
    const mats = Object.entries(reward.materials).map(([id, n]) => `${data.itemDefs.materials[id]?.name ?? id} ×${n}`);
    const firstBoss = !rinne && firstTime && room.id === 'a5-r08';
    frame(h('div', { class: 'card-panel result' },
      h('p', { class: 'result__big' }, '勝利！'),
      h('p', {}, `铜钱 +${reward.coins}${mats.length ? `・${mats.join('・')}` : ''}`),
      firstBoss && h('div', { class: 'travel-call' },
        h('strong', {}, '第1層 ✓ → 词海 → 第2層'),
        h('p', {}, '白先生「階段は戻った。上の町へ行くには、海に散った八つの印が要る」'),
        h('button', { class: 'btn btn--primary', onclick: () => game.go('cihai') }, '词海の地図を見る')),
      !rinne && firstTime && !firstBoss && h('p', {}, 'この先へ進めるようになった。'),
      rin && h('p', { class: 'result__rinne' }, `輪回 第${rinne.round}輪を越えた！ 悟り +${rin.wu}（合計 ${rinneOf(s).wu}・修行場の放置収益 ×${wuMult(s).toFixed(1)}）`),
      rin && h('p', {}, `かかった時間 ${Math.floor(secs / 60)}分${secs % 60}秒${rin.best ? '（この輪の最速）' : ''}`),
      h('p', { class: 'result__note' }, '戦闘で答えた問題は、復習の記録にも残ります。'),
      h('div', { class: 'form__actions' },
        h('button', { class: firstBoss ? 'btn' : 'btn btn--primary', onclick: () => game.go('explore') }, '探索へ戻る')),
    ));
    root.querySelector('.result button')?.focus();
  };

  const lost = () => {
    endTurns();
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
