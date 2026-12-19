// 传音の進行と竹简の記録のテスト：序章を最後まで通す（npm test で実行）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNewSave } from '../games/tongtian/js/core/state.js';
import { buildItems } from '../games/tongtian/js/core/data.js';
import { explorationFlags, explorationGuide, ensureThreads, next, choose, chatNotice, chatNotices, unreadCount, requiredLessons, openScenes, currentChapter, allChaptersDone, nodeOf, setPlayerName } from '../games/tongtian/js/systems/chat.js';
import { finishLesson, isLessonLearned, today, reviewQueue } from '../games/tongtian/js/systems/learning.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../games/tongtian/data/floor1/${f}`, import.meta.url), 'utf8'));
const chapter = load('dialogues/chapter0.json');
const lessons = load('lessons.json');
const items = buildItems({ vocab: load('vocab.json'), syllables: load('syllables.json'), hanzi: load('hanzi.json'), grammar: load('grammar.json') });
const NOW = Date.UTC(2026, 11, 12, 3, 0, 0);

/** スレッドを止まるところまで進める。pick：選択肢をどう選ぶか */
function runThread(state, tid, pick) {
  for (let guard = 0; guard < 200; guard++) {
    const r = next(state, chapter, tid);
    if (r.kind === 'choices') choose(state, chapter, tid, pick(r.node));
    else if (r.kind !== 'shown') return r;
  }
  throw new Error('進行が止まらない');
}
const natural = (node) => node.choices.findIndex((c) => c.grade === 'natural');
const learn = (state, id) => finishLesson(state, lessons.find((l) => l.id === id), items, [], NOW);

test('第1〜8章の探索案内は、台本が待つ目標だけを通し、達成後は会話に戻す', () => {
  const chapters = Object.fromEntries(load('floor.json').chapters.map(id => [id, load('dialogues/' + id + '.json')]));
  const flags = explorationFlags({ chapters });
  const visited = new Set();
  const s = createNewSave();
  s.story.chapter = 1;
  for (let step = 0; step < 1000 && s.story.chapter <= 8; step++) {
    const c = currentChapter(s, { chapters });
    ensureThreads(s, c);
    const guide = explorationGuide(s, c);
    const allowed = [...flags].filter(f => !s.story.flags[f] && !explorationGuide(s, c, f));
    if (!guide) {
      assert.equal(allowed.length, 1, c.id);
      const flag = allowed[0];
      visited.add(flag);
      s.story.flags[flag] = true;
      assert.ok(explorationGuide(s, c), flag);
      assert.equal(explorationGuide(s, c, flag), null);
      continue;
    }
    assert.deepEqual(allowed, [], c.id);
    const r = next(s, c, guide.id);
    if (r.kind === 'choices') choose(s, c, guide.id, natural(r.node));
    if (r.kind === 'gate') {
      assert.equal(guide.kind, 'lesson');
      for (const id of r.missing) learn(s, id);
    }
  }
  assert.equal(s.story.chapter, 9);
  assert.deepEqual(visited, flags);
});

test('空っぽの屋台は警告のあと。旧セーブで事件を見ていても再発せず、伝音から野営地へ進める', () => {
  const c = load('dialogues/chapter7.json');
  for (const seen of [false, true]) {
    const s = createNewSave();
    s.story.chapter = 7;
    s.story.flags.a4Eaten = seen;
    ensureThreads(s, c);
    const before = JSON.stringify(s);
    assert.equal(explorationGuide(s, c, 'a4Eaten')?.id, seen ? undefined : 'bai');
    assert.equal(JSON.stringify(s), before);
    next(s, c, 'bai');
    assert.equal(explorationGuide(s, c, 'a4Eaten'), null);
    if (!seen) {
      assert.match(explorationGuide(s, c, 'dingDefeated').hint, /屋台/);
      s.story.flags.a4Eaten = true;
    }
    assert.equal(explorationGuide(s, c).kind, 'ready');
    for (const l of lessons) learn(s, l.id);
    while (next(s, c, 'bai').kind === 'shown') {}
    const guide = explorationGuide(s, c, 'dingDefeated');
    assert.equal(guide.id, 'xiaoyang');
    assert.equal(guide.scene, true);
  }
});


test('序章：自然な返事を選び続けると最後まで進み、報酬と親密度が入る', () => {
  const state = createNewSave();
  ensureThreads(state, chapter);
  // 白先生は会って話す場面（scene）なので、传音の未読には数えず「物語の続き」に出る
  assert.equal(unreadCount(state, chapter), 0);
  assert.deepEqual(openScenes(state, chapter), ['bai']);

  // 白先生：竹简の gate で止まる
  let r = runThread(state, 'bai', natural);
  assert.equal(r.kind, 'gate');
  assert.deepEqual(r.missing, ['f1-l-00', 'f1-l-01']);
  assert.deepEqual([...requiredLessons(state, chapter)], ['f1-l-00', 'f1-l-01']);

  learn(state, 'f1-l-00');
  learn(state, 'f1-l-01');
  r = runThread(state, 'bai', natural);
  assert.equal(r.kind, 'finished');
  assert.ok(state.chat.threads.xiaoyang, '晓阳のスレッドが開く');
  assert.deepEqual(openScenes(state, chapter), []);
  assert.equal(unreadCount(state, chapter), 1, '晓阳から传音が届いている');

  // 林晓阳：2つ目の gate で止まる
  r = runThread(state, 'xiaoyang', natural);
  assert.equal(r.kind, 'gate');
  assert.deepEqual(r.missing, ['f1-l-02']);
  learn(state, 'f1-l-02');
  r = runThread(state, 'xiaoyang', natural);
  assert.equal(r.kind, 'finished');

  assert.equal(state.story.chapter, 1);
  assert.equal(state.inventory.coins, 30);
  assert.equal(state.companions.xiaoyang.affinity, 18);
  assert.equal(state.companions.xiaoyang.level, 2);
  assert.equal(state.companions.bai, undefined, '白先生は仲間ではないので親密度なし');
});

test('間違えた返事でも先へ進み、親密度は上がらない', () => {
  const state = createNewSave();
  ensureThreads(state, chapter);
  for (const l of lessons) learn(state, l.id);
  const wrong = (node) => node.choices.findIndex((c) => c.grade === 'wrong');
  runThread(state, 'bai', wrong);
  const r = runThread(state, 'xiaoyang', wrong);
  assert.equal(r.kind, 'finished');
  assert.equal(state.story.chapter, 1);
  assert.equal(state.companions.xiaoyang, undefined);
});

test('セーブを書き出して読み直しても、途中から続けられる', async () => {
  const { exportSave, importSave } = await import('../games/tongtian/js/core/state.js');
  const state = createNewSave();
  ensureThreads(state, chapter);
  runThread(state, 'bai', natural); // gate で止まる
  const restored = importSave(exportSave(state));
  assert.equal(restored.chat.threads.bai.at, 'g01');
  assert.equal(next(restored, chapter, 'bai').kind, 'gate');
});

test('竹简で学ぶと全スキルの記録ができ、今日の数が増え、10分後に復習に出る', () => {
  const state = createNewSave();
  const lesson = lessons.find((l) => l.id === 'f1-l-01');
  finishLesson(state, lesson, items, [{ itemId: 'f1-w-0003', skill: 'meaning', correct: true, ms: 4000 }], NOW);
  assert.ok(isLessonLearned(state, 'f1-l-01'));
  assert.equal(today(state, NOW).newLearned, 5);
  assert.deepEqual(Object.keys(state.srs['f1-w-0003']).sort(), ['listening', 'meaning', 'reading', 'writing']);
  assert.equal(state.srs['f1-w-0003'].meaning.stage, 1);
  assert.equal(reviewQueue(state, NOW).length, 0, '直後はまだ出ない');
  const later = NOW + 10 * 60 * 1000;
  assert.equal(reviewQueue(state, later).length, lesson.items.length, '同じ項目の別技能は次のセットへ回す');
  assert.equal(reviewQueue(state, later, { audio: false }).every((q) => q.skill !== 'listening'), true);
});

test('章が終わると次の章になり、前の章のスレッドは履歴（past）に移る。flag で物語のフラグが立つ', () => {
  const ch1 = { id: 'c1', number: 1, title: '1', open: ['a', 'b'], threads: {
    a: { start: 'a1', nodes: { a1: { speaker: 'xiaoyang', zh: '你好！', pinyin: 'Nǐ hǎo!', ja: 'やあ', next: 'a2', flag: 'testFlag' }, a2: { type: 'close' } } },
    b: { start: 'b1', nodes: { b1: { type: 'close' } } },
  } };
  const data = { chapters: { chapter0: chapter, c1: ch1 }, chapterOrder: ['chapter0', 'c1'] };
  const state = createNewSave();
  assert.equal(currentChapter(state, data).id, 'chapter0');
  ensureThreads(state, chapter);
  state.story.chapter = 1; // 序章を終えた
  assert.equal(currentChapter(state, data).id, 'c1');
  ensureThreads(state, ch1);
  assert.deepEqual(Object.keys(state.chat.threads).sort(), ['a', 'b']);
  assert.ok(state.chat.past.chapter0.bai);
  next(state, ch1, 'a');
  assert.equal(state.story.flags.testFlag, true);
  assert.equal(allChaptersDone(state, data), false);
  state.story.chapter = 2;
  assert.equal(currentChapter(state, data).id, 'c1'); // 最後の章のまま
  assert.equal(allChaptersDone(state, data), true);
});

test('第1章：竹简と看板の謎（フラグ）で進み、{me} は名前になり、最後まで遊べる', () => {
  const ch1 = load('dialogues/chapter1.json');
  const run = (state, tid, pick) => {
    for (let guard = 0; guard < 300; guard++) {
      const r = next(state, ch1, tid);
      if (r.kind === 'choices') choose(state, ch1, tid, pick(r.node));
      else if (r.kind !== 'shown') return r;
    }
    throw new Error('進行が止まらない');
  };
  const state = createNewSave();
  state.story.chapter = 1;
  state.story.flags.chapter0Done = true;
  ensureThreads(state, ch1);
  assert.deepEqual(openScenes(state, ch1), ['xiaoyang']);
  setPlayerName('ハル');
  assert.equal(nodeOf(ch1, 'xiaoyang', 'x104').choices[0].zh, '我叫ハル。');

  let r = run(state, 'xiaoyang', natural);
  assert.equal(r.kind, 'gate');
  // 竹简をすべて学ぶと、晓阳の場面は最後まで進み、白先生の传音が開く
  for (const l of lessons.filter((x) => x.chapter === 'chapter1')) learn(state, l.id);
  r = run(state, 'xiaoyang', natural);
  assert.equal(r.kind, 'finished');
  assert.ok(state.chat.threads.bai);
  assert.ok(state.companions.xiaoyang.affinity >= 12);

  // 看板の謎（a1Sign）を解くまで止まる
  r = run(state, 'bai', natural);
  assert.equal(r.kind, 'gate');
  assert.deepEqual(r.missingFlags, ['a1Sign']);
  assert.equal(state.chat.threads.bai.unread, false);
  assert.equal(unreadCount(state, ch1), 0);
  state.story.flags.a1Sign = true;
  assert.equal(chatNotice(state, ch1, 'bai'), 'ready');
  r = run(state, 'bai', natural);
  assert.equal(r.kind, 'finished');
  assert.equal(state.story.chapter, 2);
  setPlayerName('');
});

test('第2章：鐘の前（出来事のフラグ）で苏云の場面が開き、苏云が仲間になり、鐘の結界を開けると章が終わる', async () => {
  const { seeEvent, openSeal } = await import('../games/tongtian/js/systems/explore.js');
  const { isJoined } = await import('../games/tongtian/js/systems/companions.js');
  const ch2 = load('dialogues/chapter2.json');
  const area = load('map.json').areas[0];
  const run = (state, tid) => {
    for (let guard = 0; guard < 300; guard++) {
      const r = next(state, ch2, tid);
      if (r.kind === 'choices') choose(state, ch2, tid, natural(r.node));
      else if (r.kind !== 'shown') return r;
    }
    throw new Error('進行が止まらない');
  };
  const state = createNewSave();
  state.story.chapter = 2;
  ensureThreads(state, ch2);
  // 苏云の場面は、鐘の前に行くまで「物語の続き」に出ない
  assert.deepEqual(openScenes(state, ch2), []);
  assert.equal(run(state, 'xiaoyang').kind, 'finished');
  seeEvent(state, area.objects.find((o) => o.id === 'r12'));
  assert.deepEqual(openScenes(state, ch2), ['suyun']);
  for (const l of lessons.filter((x) => x.chapter === 'chapter2')) learn(state, l.id);
  assert.equal(run(state, 'suyun').kind, 'finished');
  assert.ok(isJoined(state, 'suyun'));
  let r = run(state, 'bai');
  assert.deepEqual(r.missingFlags, ['a1BellOpen']);
  openSeal(state, area.objects.find((o) => o.id === 'r10'));
  r = run(state, 'bai');
  assert.equal(r.kind, 'finished');
  assert.equal(state.story.chapter, 3);
});

test('第3章：庭に着く→日付の石碑→晓阳の場面→玄龟を倒すと章が終わる。階段で区域をまたげる', async () => {
  const { seeEvent, solvePuzzle, winBattle, travel } = await import('../games/tongtian/js/systems/explore.js');
  const ch3 = load('dialogues/chapter3.json');
  const map = load('map.json');
  const [a1, a2] = map.areas;
  const obj = (area, id) => area.objects.find((o) => o.id === id);
  const run = (state, tid) => {
    for (let guard = 0; guard < 300; guard++) {
      const r = next(state, ch3, tid);
      if (r.kind === 'choices') choose(state, ch3, tid, natural(r.node));
      else if (r.kind !== 'shown') return r;
    }
    throw new Error('進行が止まらない');
  };
  const state = createNewSave();
  state.story.chapter = 3;
  setPlayerName('ハル');
  ensureThreads(state, ch3);
  // 区域1の階段から区域2へ
  travel(state, obj(a1, 'r11'), a2);
  assert.equal(state.explore.area, 'a2');
  assert.deepEqual(state.explore.pos, { x: 10, y: 21 });
  assert.deepEqual(run(state, 'bai').missingFlags, ['a2Arrived']);
  seeEvent(state, obj(a2, 'a2-r02'));
  for (const l of lessons.filter((x) => x.chapter === 'chapter3')) learn(state, l.id);
  assert.deepEqual(run(state, 'bai').missingFlags, ['a2Date']);
  const p = obj(a2, 'a2-p02');
  solvePuzzle(state, p, p.answer);
  assert.equal(run(state, 'bai').kind, 'finished');
  assert.deepEqual(openScenes(state, ch3), ['xiaoyang']);
  assert.equal(run(state, 'xiaoyang').kind, 'finished');
  assert.deepEqual(run(state, 'suyun').missingFlags, ['xuanguiDefeated']);
  winBattle(state, obj(a2, 'a2-r11'), { coins: 0 });
  assert.equal(run(state, 'suyun').kind, 'finished');
  assert.equal(state.story.chapter, 4);
  setPlayerName('');
});

test('第4章：工房に着く→鋳型→書の間で顾墨が仲間に→霧を破字で払う→夔を倒すと章が終わる', async () => {
  const { seeEvent, solvePuzzle, winBattle, openSeal, travel } = await import('../games/tongtian/js/systems/explore.js');
  const { isJoined } = await import('../games/tongtian/js/systems/companions.js');
  const ch4 = load('dialogues/chapter4.json');
  const map = load('map.json');
  const a2 = map.areas.find((a) => a.id === 'a2');
  const a3 = map.areas.find((a) => a.id === 'a3');
  const obj = (area, id) => area.objects.find((o) => o.id === id);
  const run = (state, tid) => {
    for (let guard = 0; guard < 300; guard++) {
      const r = next(state, ch4, tid);
      if (r.kind === 'choices') choose(state, ch4, tid, natural(r.node));
      else if (r.kind !== 'shown') return r;
    }
    throw new Error('進行が止まらない');
  };
  const state = createNewSave();
  state.story.chapter = 4;
  setPlayerName('ハル');
  ensureThreads(state, ch4);
  travel(state, obj(a2, 'a2-r12'), a3);
  assert.equal(state.explore.area, 'a3');
  assert.deepEqual(run(state, 'bai').missingFlags, ['a3Arrived']);
  seeEvent(state, obj(a3, 'a3-r02'));
  for (const l of lessons.filter((x) => x.chapter === 'chapter4')) learn(state, l.id);
  assert.deepEqual(run(state, 'bai').missingFlags, ['a3Mold']);
  const p = obj(a3, 'a3-p03');
  solvePuzzle(state, p, p.answer);
  assert.equal(run(state, 'bai').kind, 'finished');
  // 顾墨の場面は、書の間に行くまで「物語の続き」に出ない
  assert.deepEqual(openScenes(state, ch4), []);
  seeEvent(state, obj(a3, 'a3-r06'));
  assert.deepEqual(openScenes(state, ch4), ['gumo']);
  assert.equal(run(state, 'gumo').kind, 'finished');
  assert.ok(isJoined(state, 'gumo'));
  assert.deepEqual(run(state, 'xiaoyang').missingFlags, ['a3FogCleared']);
  openSeal(state, obj(a3, 'a3-r11'));
  assert.deepEqual(run(state, 'xiaoyang').missingFlags, ['kuiDefeated']);
  winBattle(state, obj(a3, 'a3-r12'), { coins: 0 });
  assert.equal(run(state, 'xiaoyang').kind, 'finished');
  assert.equal(state.story.chapter, 5);
  setPlayerName('');
});

test('第5・6章：市場で買い物→値札→晓阳の場面、家族の場面→門番（親密度）→家族の札で章が終わる', async () => {
  const { seeEvent, solvePuzzle, openSeal } = await import('../games/tongtian/js/systems/explore.js');
  const { evaluateSeal } = await import('../games/tongtian/js/systems/seals.js');
  const { buy, goodsOf } = await import('../games/tongtian/js/systems/equipment.js');
  const ch5 = load('dialogues/chapter5.json');
  const ch6 = load('dialogues/chapter6.json');
  const a4 = load('map.json').areas.find((a) => a.id === 'a4');
  const obj = (id) => a4.objects.find((o) => o.id === id);
  const data = {
    equipment: new Map(JSON.parse(readFileSync(new URL('../games/tongtian/data/common/equipment.json', import.meta.url), 'utf8')).map((e) => [e.id, e])),
    itemDefs: load('items.json'),
  };
  const run = (state, ch, tid) => {
    for (let guard = 0; guard < 300; guard++) {
      const r = next(state, ch, tid);
      if (r.kind === 'choices') choose(state, ch, tid, natural(r.node));
      else if (r.kind !== 'shown') return r;
    }
    throw new Error('進行が止まらない');
  };
  const state = createNewSave();
  state.story.chapter = 5;
  state.companions.xiaoyang = { affinity: 38, level: 3 };
  ensureThreads(state, ch5);
  assert.deepEqual(run(state, ch5, 'bai').missingFlags, ['a4Arrived']);
  seeEvent(state, obj('a4-r02'));
  for (const l of lessons.filter((x) => x.chapter === 'chapter5' || x.chapter === 'chapter6')) learn(state, l.id);
  assert.deepEqual(run(state, ch5, 'bai').missingFlags, ['a4Bought']);
  // 屋台で热茶を買う（屋台の flag は UI が立てる）
  state.inventory.coins = 100;
  assert.ok(buy(state, goodsOf('tea', data)).ok);
  state.story.flags[obj('a4-s02').flag] = true;
  assert.equal(state.inventory.items.tea, 4);
  assert.deepEqual(run(state, ch5, 'bai').missingFlags, ['a4Price']);
  const p = obj('a4-p04');
  solvePuzzle(state, p, p.answer);
  assert.equal(run(state, ch5, 'bai').kind, 'finished');
  assert.equal(run(state, ch5, 'xiaoyang').kind, 'finished');
  assert.equal(state.story.chapter, 6);
  // 第6章
  ensureThreads(state, ch6);
  assert.equal(run(state, ch6, 'xiaoyang').kind, 'finished');
  // 自然な返事を選んでいれば、晓阳の親密度は Lv4（門番の条件）に届いている
  assert.ok(evaluateSeal(state, obj('a4-r09').seal, {}).ok, `晓阳の親密度 ${state.companions.xiaoyang.affinity}`);
  assert.deepEqual(run(state, ch6, 'bai').missingFlags, ['a4GateOpen']);
  openSeal(state, obj('a4-r09'));
  assert.deepEqual(run(state, ch6, 'bai').missingFlags, ['a4Family']);
  const f = obj('a4-p05');
  solvePuzzle(state, f, f.answer);
  assert.equal(run(state, ch6, 'bai').kind, 'finished');
  assert.equal(state.story.chapter, 7);
});

test('第7・8章と後日談：晓阳の言葉→鼎（青铜片）→青铜笔で錆びた扉→饕餮→後日談で話が終わる', async () => {
  const { seeEvent, winBattle, openSeal, blocker, isPresent } = await import('../games/tongtian/js/systems/explore.js');
  const { evaluateSeal } = await import('../games/tongtian/js/systems/seals.js');
  const { buy, goodsOf, canCraft, craft } = await import('../games/tongtian/js/systems/equipment.js');
  const { rewardOf } = await import('../games/tongtian/js/systems/battle.js');
  const { allChaptersDone } = await import('../games/tongtian/js/systems/chat.js');
  const map = load('map.json');
  const a4 = map.areas.find((a) => a.id === 'a4');
  const a5 = map.areas.find((a) => a.id === 'a5');
  const obj = (area, id) => area.objects.find((o) => o.id === id);
  const enemies = load('enemies.json');
  const data = {
    equipment: new Map(JSON.parse(readFileSync(new URL('../games/tongtian/data/common/equipment.json', import.meta.url), 'utf8')).map((e) => [e.id, e])),
    itemDefs: load('items.json'),
  };
  const ch = (f) => load(`dialogues/${f}.json`);
  const run = (state, c, tid) => {
    for (let guard = 0; guard < 300; guard++) {
      const r = next(state, c, tid);
      if (r.kind === 'choices') choose(state, c, tid, natural(r.node));
      else if (r.kind !== 'shown') return r;
    }
    throw new Error('進行が止まらない');
  };
  const state = createNewSave();
  state.story.chapter = 7;
  state.story.flags.chapter6Done = true;
  for (const l of lessons) learn(state, l.id);
  const c7 = ch('chapter7');
  ensureThreads(state, c7);
  // 空っぽの屋台は第6章を終えると現れる。鼎は晓阳の場面のあとで現れる
  assert.ok(isPresent(state, obj(a4, 'a4-r14')));
  assert.equal(isPresent(state, obj(a4, 'a4-r15')), false);
  assert.equal(blocker(state, a4, 12, 4), null, '鼎が現れる前は、扉の前の通路はふさがれていない');
  assert.deepEqual(run(state, c7, 'bai').missingFlags, ['a4Eaten']);
  seeEvent(state, obj(a4, 'a4-r14'));
  assert.equal(run(state, c7, 'bai').kind, 'finished');
  assert.equal(run(state, c7, 'xiaoyang').kind, 'finished');
  assert.ok(isPresent(state, obj(a4, 'a4-r15')));
  assert.equal(blocker(state, a4, 12, 4).kind, 'enemy');
  assert.deepEqual(run(state, c7, 'gumo').missingFlags, ['dingDefeated']);
  const ding = enemies.find((e) => e.id === 'taotiewending');
  winBattle(state, obj(a4, 'a4-r15'), rewardOf(ding, () => 0));
  assert.equal(state.inventory.materials.qingtongPian, 1);
  assert.deepEqual(run(state, c7, 'gumo').missingFlags, ['a4DoorOpen']);
  const door = obj(a4, 'a4-r13');
  assert.equal(evaluateSeal(state, door.seal, {}).ok, false);
  // 青铜笔は作业台で作る（段階4）：四声の試練と部品の試練を越え、墨锭と音の種を足す
  state.inventory.coins = 300;
  Object.assign(state.inventory.materials, { moDing: 3, yinZhong: 3 });
  const brush = goodsOf('qingtongbi', data);
  assert.equal(canCraft(state, brush).ok, false, '試練の前は作れない');
  state.minigames.toneFarm.trials = { fourTones: 1 };
  state.minigames.glyphForge.trials = { parts: 1 };
  assert.ok(craft(state, brush).ok);
  assert.ok(evaluateSeal(state, door.seal, {}).ok);
  openSeal(state, door);
  assert.equal(run(state, c7, 'gumo').kind, 'finished');
  assert.equal(state.story.chapter, 8);
  // 第8章
  const c8 = ch('chapter8');
  ensureThreads(state, c8);
  assert.deepEqual(run(state, c8, 'bai').missingFlags, ['a5Arrived']);
  seeEvent(state, obj(a5, 'a5-r02'));
  assert.deepEqual(run(state, c8, 'bai').missingFlags, ['taotieDefeated']);
  assert.equal(isPresent(state, obj(a5, 'a5-r09')), false, '第2層への階段は饕餮を倒すまで見えない');
  winBattle(state, obj(a5, 'a5-r08'), { coins: 0 });
  assert.ok(isPresent(state, obj(a5, 'a5-r09')));
  assert.equal(run(state, c8, 'bai').kind, 'finished');
  // 後日談
  const ep = ch('epilogue');
  ensureThreads(state, ep);
  assert.equal(run(state, ep, 'xiaoyang').kind, 'finished');
  assert.ok(allChaptersDone(state, { chapterOrder: load('floor.json').chapters }));
});

test('传音：場面は除外。通知確認だけでは未読を消さず、返信待ちと完了を区別', () => {
  const s = createNewSave();
  const ch = load('dialogues/chapter2.json');
  ensureThreads(s, ch);
  const before = structuredClone(s);
  assert.deepEqual(chatNotices(s, ch), [{ id: 'xiaoyang', kind: 'new' }]);
  assert.deepEqual(s, before);
  assert.equal(chatNotice(s, ch, 'suyun'), null);
  assert.equal(chatNotice(s, ch, 'bai'), null);
  assert.equal(chatNotice(s, null, 'xiaoyang'), null);
  next(s, ch, 'xiaoyang');
  assert.equal(chatNotice(s, ch, 'xiaoyang'), 'reply');
  choose(s, ch, 'xiaoyang', 0);
  assert.equal(chatNotice(s, ch, 'xiaoyang'), 'new', '未表示の次のせりふも通知する');
  while (next(s, ch, 'xiaoyang').kind === 'shown') { /* 終了まで */ }
  assert.equal(s.chat.threads.xiaoyang.done, true);
  assert.deepEqual(chatNotices(s, ch), []);
});

test('传音：学習と探索の両方が揃うと再開通知。新着は返信待ちより上', () => {
  const s = createNewSave();
  const ch = { id: 'test', open: ['a', 'b'], threads: {
    a: { start: 'm', nodes: { m: { choices: [{}] } } },
    b: { start: 'g', nodes: { g: { type: 'gate', requires: ['lesson'], needFlags: ['bell'] } } },
  } };
  ensureThreads(s, ch);
  next(s, ch, 'a');
  assert.equal(chatNotice(s, ch, 'b'), null);
  s.learning.lessons.lesson = NOW;
  assert.equal(chatNotice(s, ch, 'b'), null);
  s.story.flags.bell = true;
  assert.deepEqual(chatNotices(s, ch), [{ id: 'b', kind: 'ready' }, { id: 'a', kind: 'reply' }]);
});

import { buy } from '../games/tongtian/js/systems/equipment.js';
test('在庫が多くても初回の買い物は可能。市場の門に必要なLv4まで贈れる', () => {
  const state = createNewSave();
  state.inventory.coins = 2000;
  state.inventory.items.tea = 8;
  const tea = { id: 'tea', price: 20, consumable: true };
  assert.ok(buy(state, tea).ok);
  state.story.flags.a4Bought = true;
  assert.equal(buy(state, tea).ok, false);
  assert.equal(state.inventory.items.tea, 9);
  const gift = { gift: 'xiaoyang', affinity: 4, price: 30 };
  for (let i = 0; i < 12; i++) assert.ok(buy(state, gift).ok);
  assert.equal(state.companions.xiaoyang.level, 4);
  assert.equal(buy(state, gift).ok, false);
  state.companions.xiaoyang.lastGift = '2000-01-01';
  assert.ok(buy(state, gift).ok);
});
