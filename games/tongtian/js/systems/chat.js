// ============================================================
// 传音（チャット）の進行（設計書 4.3・6.3）
// 台本（data/floorN/dialogues/chapterN.json）をノード単位で進める。
// 画面は、传音（チャット）が ui/chat.js、会って話す場面（スレッドに "style": "scene"）が ui/scene.js。
//
// ノードの種類（type）
//   message（省略時）：speaker の発言。zh（中国語）か ja（日本語だけ）を持つ。choices があれば返信を選ぶ
//   narration：地の文（日本語）
//   gate：requires の竹简を学ぶまで先へ進めない
//   close：このスレッドの話が終わる
//   end：章が終わる（報酬を受け取り、次の章へ）
// 共通：next（次のノード）、unlock（別のスレッドを開く）、flag（物語のフラグを立てる。例：suyunJoined＝苏云が仲間に）
// 章の欄：open（章の始めに開くスレッド。省略時は最初のスレッド）
// 場面で使う欄：face（立ち絵の表情。ui/portraits.js の FACES）。スレッドの bg（背景。ui/backdrops.js）
//
// セーブ（state.chat.threads[スレッドID]）
//   { log: [{ n: ノードID, c?: 選んだ番号 }], at: 次に進むノード, awaiting: 選択肢待ちのノード, unread, done }
// ============================================================

import { addAffinity } from './companions.js';
import { isLessonLearned } from './learning.js';

/**
 * 今の章の台本。章を終えると state.story.chapter が1つ進み、次の章になる。
 * 最後の章を終えたあとは、最後の章のまま（話はすべて終わっている）。
 */
export function currentChapter(state, data) {
  const order = data.chapterOrder ?? Object.keys(data.chapters);
  const i = Math.min(state.story.chapter ?? 0, order.length - 1);
  return data.chapters[order[i]] ?? null;
}

/** すべての章を終えたか */
export const allChaptersDone = (state, data) => (state.story.chapter ?? 0) >= (data.chapterOrder ?? Object.keys(data.chapters)).length;

/**
 * 章のスレッドを用意する（章の始めは open のスレッド、なければ最初のスレッドだけ開く）。
 * 章が変わったら、前の章のスレッドは state.chat.past に移す（履歴として残す）。
 */
export function ensureThreads(state, chapter) {
  if (state.chat.chapter !== chapter.id) {
    const old = state.chat.chapter;
    if (old && Object.keys(state.chat.threads).length) {
      state.chat.past ??= {};
      state.chat.past[old] = state.chat.threads;
      state.chat.threads = {};
    }
    state.chat.chapter = chapter.id;
    for (const tid of chapter.open ?? [Object.keys(chapter.threads)[0]]) {
      if (!state.chat.threads[tid]) state.chat.threads[tid] = newThread(chapter, tid);
    }
  }
  return state.chat.threads;
}

function newThread(chapter, tid) {
  return { log: [], at: chapter.threads[tid].start, awaiting: null, unread: true, done: false };
}

/** スレッドを開く（unlock） */
function unlockThread(state, chapter, tid) {
  if (!state.chat.threads[tid]) state.chat.threads[tid] = newThread(chapter, tid);
}

export const nodeOf = (chapter, tid, nid) => chapter.threads[tid]?.nodes[nid];

/** gate の竹简のうち、まだ学んでいないもの */
export function missingLessons(state, node) {
  return (node.requires ?? []).filter((id) => !isLessonLearned(state, id));
}

/**
 * 1歩進める。
 * 戻り値：
 *   { kind: 'shown', node }      … ノードを1つ表示した（log に入れた）。続けて next を呼べる
 *   { kind: 'choices', node }    … 返信を選ぶ番（choose を呼ぶ）
 *   { kind: 'gate', node, missing } … 竹简を学ぶまで止まる
 *   { kind: 'finished' }         … このスレッドは終わっている
 *   end ノードを表示したときは { kind: 'shown', node, chapterEnd: { reward } }
 */
export function next(state, chapter, tid) {
  const th = state.chat.threads[tid];
  if (!th || th.done) return { kind: 'finished' };
  if (th.awaiting) return { kind: 'choices', node: nodeOf(chapter, tid, th.awaiting) };

  const node = nodeOf(chapter, tid, th.at);
  if (!node) return { kind: 'finished' };
  const type = node.type ?? 'message';

  if (type === 'gate') {
    const missing = missingLessons(state, node);
    if (missing.length) return { kind: 'gate', node, missing };
  }

  th.log.push({ n: th.at });
  if (node.unlock) unlockThread(state, chapter, node.unlock);
  if (node.flag) state.story.flags[node.flag] = true;

  if (type === 'close' || type === 'end') {
    th.done = true;
    th.at = null;
    if (type === 'end') {
      const reward = node.reward ?? {};
      state.inventory.coins += reward.coins ?? 0;
      state.story.chapter = chapter.number + 1;
      state.story.flags[`${chapter.id}Done`] = true;
      return { kind: 'shown', node, chapterEnd: { reward } };
    }
    return { kind: 'shown', node };
  }

  if (node.choices) {
    th.awaiting = th.at;
  } else {
    th.at = node.next;
  }
  return { kind: 'shown', node };
}

/**
 * 返信を選ぶ。
 * 戻り値：{ choice, affinity: addAffinity の結果 }
 */
export function choose(state, chapter, tid, index) {
  const th = state.chat.threads[tid];
  const node = nodeOf(chapter, tid, th.awaiting);
  const choice = node.choices[index];
  th.log.push({ n: th.awaiting, c: index });
  th.awaiting = null;
  th.at = choice.next;
  const affinity = addAffinity(state, node.speaker, choice.affinity ?? 0);
  return { choice, affinity };
}

/** 場面（会って話す。"style": "scene"）のスレッドか。传音の一覧には出さない */
export const isScene = (chapter, tid) => chapter?.threads[tid]?.style === 'scene';

/** まだ終わっていない場面（拠点の「物語の続き」に出す） */
export function openScenes(state, chapter) {
  if (!chapter) return [];
  return Object.entries(state.chat.threads).filter(([tid, th]) => !th.done && isScene(chapter, tid)).map(([tid]) => tid);
}

/** 新しい知らせがある传音のスレッドの数（未読、または学んだことで gate を越えられるようになった） */
export function unreadCount(state, chapter) {
  if (!chapter) return 0;
  let n = 0;
  for (const [tid, th] of Object.entries(state.chat.threads)) {
    if (th.done || isScene(chapter, tid)) continue;
    const node = th.at && nodeOf(chapter, tid, th.at);
    const gateOpened = node?.type === 'gate' && missingLessons(state, node).length === 0;
    if (th.unread || gateOpened || th.awaiting) n++;
  }
  return n;
}

/** 物語で今必要な竹简（開いているスレッドの gate が求めているもの） */
export function requiredLessons(state, chapter) {
  const out = new Set();
  if (!chapter) return out;
  for (const [tid, th] of Object.entries(state.chat.threads)) {
    const node = th.at && nodeOf(chapter, tid, th.at);
    if (node?.type === 'gate') missingLessons(state, node).forEach((id) => out.add(id));
  }
  return out;
}
