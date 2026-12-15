// 通天塔：新しいセーブから後日談まで、物語と地図を通して進められるかを確かめる（段階3-8）
// 地図の上のものは、入口から実際にたどれるときだけ使う（途中の敵は倒し、封印は条件がそろえば開ける）。
// 会話は自然な返事を選ぶ。竹简は、関門で求められたときに初めて学ぶ。銅銭・素材は実際に拾った分だけ使う。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { ensureThreads, next, choose, allChaptersDone } from '../games/tongtian/js/systems/chat.js';
import { finishLesson } from '../games/tongtian/js/systems/learning.js';
import {
  reachable, winBattle, openSeal, seeEvent, solvePuzzle, openChest, isPresent,
} from '../games/tongtian/js/systems/explore.js';
import { evaluateSeal, evaluateAll } from '../games/tongtian/js/systems/seals.js';
import { rewardOf } from '../games/tongtian/js/systems/battle.js';
import { buy, goodsOf, craft, canCraft } from '../games/tongtian/js/systems/equipment.js';
import { openPlace } from '../games/tongtian/js/systems/training.js';
import * as farm from '../games/tongtian/js/systems/toneFarm.js';
import * as forge from '../games/tongtian/js/systems/glyphForge.js';
import { checkAchievements } from '../games/tongtian/js/systems/achievements.js';

const data = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/${f}`, import.meta.url), 'utf8'));
const floor = (f) => data(`floor1/${f}`);
const lessons = floor('lessons.json');
const map = floor('map.json');
const enemies = new Map(floor('enemies.json').map((e) => [e.id, e]));
const order = floor('floor.json').chapters;
const chapters = order.map((id) => floor(`dialogues/${id}.json`));
const items = buildItems({
  vocab: floor('vocab.json'), syllables: floor('syllables.json'), hanzi: floor('hanzi.json'), grammar: floor('grammar.json'),
});
const shopData = { equipment: new Map(data('common/equipment.json').map((e) => [e.id, e])), itemDefs: floor('items.json') };
// 修行場で使うデータ（段階4）
const placeData = { items, farm: floor('farm.json'), forge: floor('forge.json') };
const skills = Object.fromEntries(data('common/skills.json').map((s) => [s.id, s]));
const NOW = Date.UTC(2026, 11, 14);

test('新しいセーブから後日談まで、関門を順に越えて進められる', () => {
  const state = createNewSave();
  state.player.name = 'テスト';
  const log = [];

  const areaOf = (id) => map.areas.find((a) => a.id === id);
  const key = (o) => `${o.x},${o.y}`;
  const objAreaOf = (o) => map.areas.find((a) => a.objects.includes(o));

  // 区域に入れるか（前の区域の階段まで、たどり着けるか）
  const entered = new Set([map.areas[0].id]);
  function enterArea(area) {
    if (entered.has(area.id)) return;
    const from = map.areas.find((a) => a.objects.some((o) => o.type === 'exit' && o.to === area.id && a.id !== area.id && entered.has(a.id)))
      ?? map.areas.find((a) => a.objects.some((o) => o.type === 'exit' && o.to === area.id && a.id !== area.id));
    assert.ok(from, `区域 ${area.id} へ続く階段がない`);
    const exit = from.objects.find((o) => o.type === 'exit' && o.to === area.id);
    reach(from, exit);
    entered.add(area.id);
    log.push(`→ ${area.name}`);
  }

  // 目当てのものまで、途中の敵を倒し・封印を開けながら進む
  function reach(area, target) {
    enterArea(area);
    for (let guard = 0; guard < 50; guard++) {
      const seen = reachable(area, state);
      if (seen.has(key(target))) return;
      let progressed = false;
      for (const o of area.objects) {
        if (!seen.has(key(o)) || !isPresent(state, o)) continue;
        if (o.type === 'battle' && !state.explore.cleared[o.id]) { fight(o); progressed = true; }
        if (o.type === 'seal' && !state.explore.opened[o.id] && tryOpen(o)) progressed = true;
      }
      assert.ok(progressed, `${area.name} の「${target.name ?? target.id}」(${key(target)}) にたどり着けない（第${state.story.chapter}章）`);
    }
  }
  function fight(o) {
    if (o.require) meetRequire(o);
    const reward = rewardOf(enemies.get(o.enemy), () => 0); // 銅銭は少ないほう、素材は必ず
    winBattle(state, o, reward);
    log.push(`倒した ${enemies.get(o.enemy).name}`);
  }
  function tryOpen(o) {
    if (o.seal.kind === 'equipment' && !state.inventory.equipment.includes(o.seal.item) && shopData.equipment.get(o.seal.item)?.craft) {
      makeAtWorkbench(shopData.equipment.get(o.seal.item));
    } else if (o.seal.kind === 'equipment' && !state.inventory.equipment.includes(o.seal.item)) {
      const r = buy(state, goodsOf(o.seal.item, shopData));
      assert.ok(r.ok, `「${o.seal.label}」が買えない：${r.reason ?? ''}（銅銭 ${state.inventory.coins}・素材 ${JSON.stringify(state.inventory.materials)}）`);
      log.push(`買った ${o.seal.label}`);
    }
    // 竹简・習熟の封印（accuracy・mastery）は、ここでは開けたものとする（練習問題に答える封印）
    const ok = ['accuracy', 'mastery'].includes(o.seal.kind) || evaluateSeal(state, o.seal, { skills }).ok;
    if (ok) { openSeal(state, o); log.push(`開けた ${o.name}`); }
    return ok;
  }
  // 挑む条件（段階5。饕餮）：修行場の試練を越え、親密度が足りなければ屋台の贈り物で上げる
  function meetRequire(o) {
    for (const c of o.require) {
      if (c.kind === 'trials') for (const k of c.trials) passTrial(k);
      if (c.kind === 'affinityAll') {
        for (const id of ['xiaoyang', 'suyun', 'gumo']) {
          const gift = Object.keys(shopData.itemDefs.gifts).find((g) => shopData.itemDefs.gifts[g].gift === id);
          let n = 0;
          while ((state.companions[id]?.level ?? 1) < c.level) {
            const r = buy(state, goodsOf(gift, shopData));
            assert.ok(r.ok, `${id}への贈り物が買えない（銅銭 ${state.inventory.coins}）`);
            n++;
          }
          if (n) log.push(`贈り物 ${gift} ×${n}`);
        }
      }
    }
    const ev = evaluateAll(state, o.require, { skills });
    assert.ok(ev.ok, `挑む条件がそろわない：${JSON.stringify(ev.lines)}`);
  }
  function passTrial(key) {
    const [place, id] = key.split('.');
    if (state.minigames[place]?.trials?.[id]) return;
    const T = NOW;
    openPlace(state, 'toneFarm', T);
    openPlace(state, 'glyphForge', T);
    const mod = place === 'toneFarm' ? farm : forge;
    const st = mod.trialStatus(state, placeData, id);
    assert.ok(st.ok, `試練「${key}」を受けられない：${st.reason}`);
    const size = place === 'toneFarm' ? mod.TRIALS[id] : mod.trialSize(placeData, id);
    const r = place === 'toneFarm' ? mod.finishTrial(state, id, size.count, T) : mod.finishTrial(state, placeData, id, size.count, T);
    assert.ok(r.passed);
    log.push(`試練 ${key}`);
  }

  // 作业台で作る（段階4）：修行場の試練を越え、畑と工房で素材を集めてから作る。答えはすべて正解とする
  function makeAtWorkbench(def) {
    const T = NOW;
    openPlace(state, 'toneFarm', T);
    openPlace(state, 'glyphForge', T);
    for (const key of def.craft.trials) passTrial(key);
    let answers = 0;
    const need = def.materials ?? {};
    while ((state.inventory.materials.moDing ?? 0) < (need.moDing ?? 0)) {
      const g = forge.suggestGlyph(state, placeData, T, () => 0);
      if (forge.formOf(state, g.id) === forge.LAST_FORM) forge.restart(state, g.id);
      forge.answerRefine(state, g.id, { correct: true, ms: 2000, skill: forge.refineSkill(state, g.id), now: T });
      assert.ok(++answers < 500, '墨锭が集まらない');
    }
    while ((state.inventory.materials.yinZhong ?? 0) < (need.yinZhong ?? 0)) {
      const c = farm.suggestCrop(state, placeData, T, { rand: () => 0 });
      assert.ok(c, 'まける作物がない');
      assert.ok(farm.plant(state, placeData, 0, c.id, T).ok, '種をまけない');
      for (let i = 0; i < farm.GROW_STEPS; i++) farm.answerPlot(state, placeData, 0, { correct: true, ms: 2000, skill: 'tone', now: T });
      assert.ok(farm.harvest(state, placeData, 0, T).ok);
      assert.ok(++answers < 500, '音の種が集まらない');
    }
    const can = canCraft(state, def);
    assert.ok(can.ok, `${def.name}が作れない：${can.reason}（銅銭 ${state.inventory.coins}・素材 ${JSON.stringify(state.inventory.materials)}）`);
    assert.ok(craft(state, def).ok);
    log.push(`作った ${def.name}（修行場で ${answers}問）`);
  }

  // フラグを立てるもの
  function setFlag(flag) {
    const all = map.areas.flatMap((a) => a.objects.map((o) => [a, o]));
    const found = all.find(([, o]) => o.flag === flag && isPresent(state, o));
    assert.ok(found, `フラグ「${flag}」を立てるものが、今の地図にない（第${state.story.chapter}章）`);
    const [area, o] = found;
    reach(area, o);
    if (o.type === 'event') seeEvent(state, o);
    else if (o.type === 'puzzle') solvePuzzle(state, o, o.answer);
    else if (o.type === 'battle') { if (!state.explore.cleared[o.id]) fight(o); }
    else if (o.type === 'seal') assert.ok(state.explore.opened[o.id] || tryOpen(o), `封印「${o.name}」の条件がそろわない：${JSON.stringify(evaluateSeal(state, o.seal, { skills }).summary)}`);
    else if (o.type === 'shop') {
      assert.ok(buy(state, goodsOf('tea', shopData)).ok, '屋台で热茶が買えない');
      state.story.flags[o.flag] = true;
    }
    assert.ok(state.story.flags[flag], `フラグ「${flag}」が立たなかった`);
    log.push(`フラグ ${flag}`);
  }

  for (let ci = 0; ci < chapters.length; ci++) {
    const ch = chapters[ci];
    assert.equal(state.story.chapter, ci, `${ch.id} の前に章が ${state.story.chapter}`);
    ensureThreads(state, ch);
    for (let guard = 0; guard < 500 && state.story.chapter === ci; guard++) {
      let moved = false;
      for (const tid of Object.keys(state.chat.threads)) {
        const r = next(state, ch, tid);
        if (r.kind === 'shown') moved = true;
        else if (r.kind === 'choices') { choose(state, ch, tid, r.node.choices.findIndex((c) => c.grade === 'natural')); moved = true; }
        else if (r.kind === 'gate') {
          for (const lid of r.missing) {
            const l = lessons.find((x) => x.id === lid);
            assert.ok(order.indexOf(l.chapter) <= ci, `${ch.id} の関門が、先の章の竹简 ${lid}（${l.chapter}）を求めている`);
            finishLesson(state, l, items, [], NOW);
          }
          for (const f of r.missingFlags) setFlag(f);
          moved = true;
        }
      }
      if (!moved) assert.fail(`${ch.id} で進めなくなった：${JSON.stringify(Object.fromEntries(Object.entries(state.chat.threads).map(([k, v]) => [k, v.at])))}`);
    }
    assert.equal(state.story.chapter, ci + 1, `${ch.id} が終わらなかった`);
    log.push(`== ${ch.title} 終わり（銅銭 ${state.inventory.coins}）`);
  }
  assert.ok(allChaptersDone(state, { chapterOrder: order }));
  // 竹简はすべて、どこかの関門で求められた
  const unlearned = lessons.filter((l) => !state.learning.lessons[l.id]).map((l) => l.id);
  assert.deepEqual(unlearned, [], '関門で一度も求められない竹简がある');
  // 宝箱を全部開けても、エラーにならない
  for (const a of map.areas) for (const o of a.objects) if (o.type === 'chest') openChest(state, o);
  // 実績（段階5-4）：物語の実績はすべて取れ、竹简・語・宝箱の「全部」も取れる
  const achData = { items, lessons, enemies, areas: new Map(map.areas.map((a) => [a.id, a])), equipment: shopData.equipment, achievements: floor('achievements.json') };
  const got = new Set(checkAchievements(state, achData, NOW).map((a) => a.id));
  for (const a of achData.achievements.filter((x) => x.group === 'story')) assert.ok(got.has(a.id), `物語の実績「${a.name}」が取れない`);
  for (const id of ['lesson-all', 'word-all', 'hanzi-all', 'chest-all', 'area-5', 'boss-ding']) assert.ok(got.has(id), `実績 ${id} が取れない`);
  if (process.env.FULLGAME_LOG) console.log(`実績 ${got.size} / ${achData.achievements.length}`);
  if (process.env.FULLGAME_LOG) console.log(log.join('\n'));
});
