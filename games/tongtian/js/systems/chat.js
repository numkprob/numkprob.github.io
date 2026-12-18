// ============================================================
// 传音（チャット）の進行（設計書 4.3・6.3）
// 台本（data/floorN/dialogues/chapterN.json）をノード単位で進める。
// 画面は、传音（チャット）が ui/chat.js、会って話す場面（スレッドに "style": "scene"）が ui/scene.js。
//
// ノードの種類（type）
//   message（省略時）：speaker の発言。zh（中国語）か ja（日本語だけ）を持つ。choices があれば返信を選ぶ
//   narration：地の文（日本語）
//   gate：requires の竹简を学ぶまで、needFlags の物語のフラグ（探索の謎解きなどで立つ）がそろうまで先へ進めない。
//         フラグ待ちのときは hint（何をすればよいか）を出す
//   close：このスレッドの話が終わる
//   end：章が終わる（報酬を受け取り、次の章へ）
// 共通：next（次のノード）、unlock（別のスレッドを開く）、flag（物語のフラグを立てる。例：suyunJoined＝苏云が仲間に）
// 章の欄：open（章の始めに開くスレッド。省略時は最初のスレッド）
// 文の中の {me} は、プレイヤーの名前に置きかえる（setPlayerName）
// 場面で使う欄：face（立ち絵の表情。ui/portraits.js の FACES）。スレッドの bg（背景。ui/backdrops.js）
//
// セーブ（state.chat.threads[スレッドID]）
//   { log: [{ n: ノードID, c?: 選んだ番号 }], at: 次に進むノード, awaiting: 選択肢待ちのノード, unread, done }
// ============================================================

import { addAffinity } from './companions.js';
import { isLessonLearned } from './learning.js';
import { shuffle } from '../core/pinyin.js';

// 表示順だけを変える。分岐・親密度・回想には台本の元の番号を使う。
export function replyEntries(choices, random = Math.random) {
  const entries = [...choices.entries()];
  return shuffle(entries, random);
}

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

let meName = 'わたし';
/** 台本の {me} に入れる名前（画面を切り替えるたびに main.js が渡す） */
export function setPlayerName(name) {
  meName = name || 'わたし';
}

/** ノードの文の {me} を名前に置きかえる（置きかえるものがなければ元のまま） */
function personalize(node) {
  if (!node) return node;
  const text = JSON.stringify(node);
  if (!text.includes('{me}')) return node;
  return JSON.parse(text.replaceAll('{me}', JSON.stringify(meName).slice(1, -1)));
}

export const nodeOf = (chapter, tid, nid) => personalize(chapter.threads[tid]?.nodes[nid]);

/** gate の物語のフラグのうち、まだ立っていないもの */
export function missingFlags(state, node) {
  return (node.needFlags ?? []).filter((f) => !state.story.flags[f]);
}

/** gate の竹简のうち、まだ学んでいないもの */
export function missingLessons(state, node) {
  return (node.requires ?? []).filter((id) => !isLessonLearned(state, id));
}

/**
 * 1歩進める。
 * 戻り値：
 *   { kind: 'shown', node }      … ノードを1つ表示した（log に入れた）。続けて next を呼べる
 *   { kind: 'choices', node }    … 返信を選ぶ番（choose を呼ぶ）
 *   { kind: 'gate', node, missing, missingFlags } … 竹简を学ぶ・フラグがそろうまで止まる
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
    const flags = missingFlags(state, node);
    if (missing.length || flags.length) return { kind: 'gate', node, missing, missingFlags: flags };
  }

  // 入力中に画面を離れた場合には、ここまで進まないので未読を保てる。
  th.unread = false;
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

/** まだ終わっていない場面（拠点の「物語の続き」に出す）。探索での達成を待っている場面は出さない */
export function openScenes(state, chapter) {
  if (!chapter) return [];
  return Object.entries(state.chat.threads).filter(([tid, th]) => {
    if (th.done || !isScene(chapter, tid)) return false;
    const node = th.at && nodeOf(chapter, tid, th.at);
    return !(node?.type === 'gate' && missingFlags(state, node).length);
  }).map(([tid]) => tid);
}

/** 传音の知らせ。場面・完了・条件未達は除き、返信待ちは新着と区別する。 */
export function chatNotice(state, chapter, tid) {
  const th = state.chat.threads[tid];
  if (!chapter?.threads[tid] || !th || th.done || isScene(chapter, tid)) return null;
  if (th.awaiting) return 'reply';
  const node = th.at && chapter.threads[tid].nodes[th.at];
  if (!node) return null;
  if (node.type === 'gate') {
    return missingLessons(state, node).length || missingFlags(state, node).length ? null : 'ready';
  }
  // 返信直後など、相手の次のせりふが表示される前に閉じた会話も拾う。
  const incoming = (node.type ?? 'message') === 'message' && node.speaker === tid;
  return th.unread || incoming ? 'new' : null;
}

/** 新着・再開を返信待ちより先に表示する。既読状態は変更しない。 */
export function chatNotices(state, chapter) {
  return Object.keys(chapter?.threads ?? {})
    .map(id => ({ id, kind: chatNotice(state, chapter, id) }))
    .filter(entry => entry.kind)
    .sort((a, b) => Number(a.kind === 'reply') - Number(b.kind === 'reply'));
}

// 探索の要所だけ、台本の進行を照合する。会話は読んだことにしない。
export function explorationFlags(data) {
  const flags = new Set();
  for (const chapter of Object.values(data.chapters)) {
    for (const thread of Object.values(chapter.threads)) {
      for (const node of Object.values(thread.nodes)) {
        for (const flag of node.needFlags ?? []) flags.add(flag);
      }
    }
  }
  return flags;
}

// flag なしは上部のお知らせ。指定時はその目的を今達成してよいなら null。
export function explorationGuide(state, chapter, flag) {
  if (!chapter || (flag && state.story.flags[flag])) return null;
  const pending = [];
  for (const [id, thread] of Object.entries(state.chat.threads)) {
    if (thread.done || !chapter.threads[id]) continue;
    const node = nodeOf(chapter, id, thread.at);
    if (!node) continue;
    const waiting = node.type === 'gate' && missingFlags(state, node).length > 0;
    const lesson = node.type === 'gate' && missingLessons(state, node).length > 0;
    const scene = isScene(chapter, id);
    const kind = waiting ? 'goal' : lesson ? 'lesson' : scene ? 'scene' : chatNotice(state, chapter, id) ?? 'resume';
    pending.push({ id, scene, kind, goals: node.needFlags, hint: waiting ? node.hint ?? node.ja : null, closing: node.type === 'close' });
  }
  // 次の相手が開いた瞬間に離れた場合、前の相手の終了文より次の目的を優先。
  const guide = pending.find(p => !p.closing) ?? pending[0];
  if (guide?.kind === 'goal' && (!flag || guide.goals.includes(flag))) return null;
  return guide ?? null;
}

export function unreadCount(state, chapter) {
  return chatNotices(state, chapter).length;
}

/** 探索などで達成を待っている gate の案内（hint）。竹简がまだのものは出さない */
export function pendingGoals(state, chapter) {
  if (!chapter) return [];
  const out = [];
  for (const [tid, th] of Object.entries(state.chat.threads)) {
    const node = !th.done && th.at && nodeOf(chapter, tid, th.at);
    if (node?.type === 'gate' && !missingLessons(state, node).length && missingFlags(state, node).length) {
      out.push({ thread: tid, text: node.hint ?? node.ja });
    }
  }
  return out;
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
