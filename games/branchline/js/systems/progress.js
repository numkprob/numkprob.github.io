// ============================================================
// 進み具合（設計書 4.9）：章のクリア・実地ミッションの合格・事故対応・ごほうび
// セーブ（state）の形を知っているのはここと core/state.js だけ。画面には触らない。
// ============================================================

import { unlockTerms } from './glossary.js';

/** 遊べる章（段階5で終章まで） */
export const PLAYABLE = ['ch0', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8', 'ch9', 'final'];

/**
 * 章の記録（なければ作る）
 * { scene: 今の場面の番号, cleared, clearedAt, reached: 進んだいちばん先の場面, play: 今の場面の途中の様子, real: 実地ミッション }
 * play：{ sb: Sandbox.toJSON(), start: 場面の始まりの Sandbox, sticky: {目標の番号: true}, marks: {名前: ハッシュ}, solved, hints }
 * real：{ passed, at, facts }（貼った文字は残さない）
 */
export function chapterRecord(state, id) {
  state.chapters[id] ??= { scene: 0, reached: 0, cleared: false, clearedAt: 0, play: null, real: null };
  const rec = state.chapters[id];
  rec.reached ??= rec.scene ?? 0;
  return rec;
}

/** 章の様子：'new'（まだ）・'playing'（途中）・'cleared'（クリア）・'plaque'（実地ミッションも合格） */
export function chapterStatus(state, id) {
  const rec = state.chapters[id];
  if (!rec) return 'new';
  if (rec.cleared && rec.real?.passed) return 'plaque';
  if (rec.cleared) return 'cleared';
  return rec.scene > 0 || rec.play ? 'playing' : 'new';
}

/**
 * 章をクリアした。その章の用語をカードに加える。
 * @returns {{ first: boolean, added: number }} 初めてのクリアか、加わったカードの数
 */
export function clearChapter(state, chapter, glossaryTerms, now = Date.now()) {
  const rec = chapterRecord(state, chapter.id);
  const first = !rec.cleared;
  rec.cleared = true;
  if (!rec.clearedAt) rec.clearedAt = now;
  const terms = glossaryTerms.filter((t) => (chapter.terms ?? []).includes(t.id));
  const added = unlockTerms(state.glossary, terms, now);
  return { first, added };
}

/** 実地ミッションに合格した（facts は判定の要点だけ。貼った文字は入れない） */
export function passReal(state, chapterId, facts = {}, now = Date.now()) {
  const rec = chapterRecord(state, chapterId);
  const first = !rec.real?.passed;
  rec.real = { passed: true, at: rec.real?.at || now, facts };
  return first;
}

/** 事故対応を抜け出した。best は少ない手数の記録 */
export function clearIncident(state, id, moves, now = Date.now()) {
  const rec = state.incidents[id] ?? {};
  const first = !rec.cleared;
  state.incidents[id] = {
    ...rec,
    cleared: true,
    at: rec.at || now,
    best: rec.best ? Math.min(rec.best, moves) : moves,
    play: null,
  };
  return first;
}

/** 運用ルール帳の項目が書けるか（その章をクリアしたか。事故対応の項目は1問でも抜け出したら） */
export function isRuleUnlocked(rule, state) {
  if (rule.ch === 'incidents') return Object.values(state.incidents ?? {}).some((i) => i?.cleared);
  return !!state.chapters?.[rule.ch]?.cleared;
}

/** 指令室に出す数字 */
export function summary(state, { incidents = [], rules = [] } = {}) {
  const chapters = PLAYABLE.filter((id) => state.chapters[id]?.cleared).length;
  const plaques = PLAYABLE.filter((id) => state.chapters[id]?.real?.passed).length;
  const solved = incidents.filter((i) => state.incidents[i.id]?.cleared).length;
  const written = ['research', 'dev'].reduce((n, b) => n + Object.keys(state.rulebook?.[b] ?? {}).length, 0);
  return { chapters, plaques, solved, incidents: incidents.length, written, rules: rules.length * 2 };
}
