// ============================================================
// データの検証ツール（設計書 5.10・6.4）  使い方：npm run validate
// - ID の重複、参照切れ（台本・竹简が存在しない語やノードを指していないか）
// - pinyin と pinyinNum が食い違っていないか
// - 辞書（pinyin-pro）とピンインを照合する（声調変化は付けない＝表記は元の声調）
// - 簡体字でない字（繁体字・日本の字形）が混ざっていないか（一覧にある字だけ）
// エラーがあれば終了コード 1 で終わる。
// ============================================================

import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pinyin as dict } from 'pinyin-pro';
import { numToMarked, unmarkSyllable } from '../games/tongtian/js/core/pinyin.js';
import { NON_SIMPLIFIED } from './non-simplified.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'games/tongtian/data');

const errors = [];
const warnings = [];
const infos = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
const info = (where, msg) => infos.push(`${where}: ${msg}`);
// 辞書では声調があるのに、こちらで軽声にしている字（谢谢 の2つ目など。ふつうは正しい）
const neutralChars = new Map();

const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));
const GRADES = new Set(['natural', 'ok', 'wrong']);
const SPEAKERS = new Set(['bai', 'xiaoyang', 'suyun', 'gumo']);

// ------------------------------------------------------------
// ピンインの照合
// ------------------------------------------------------------

/** 自分のピンイン（記号つき）を、文字ごとの [字母, 声調] に分ける */
function letterTones(text) {
  const out = [];
  for (const ch of text.normalize('NFC')) {
    const u = unmarkSyllable(ch);
    if (/[a-zü]/i.test(u.base)) out.push({ ch: u.base.toLowerCase(), tone: u.tone === 5 ? 0 : u.tone });
  }
  return out;
}

/**
 * 中国語の文と、そのピンインを辞書と照合する。
 * 字母が違えばエラー、声調が違えばエラー。こちらが軽声で辞書が軽声でないときは「確認」だけ。
 */
function checkPinyin(where, zh, py) {
  const ours = letterTones(py);
  const theirs = dict(zh, { type: 'array', toneType: 'num', toneSandhi: false, nonZh: 'removed' })
    .map((s) => ({ base: s.replace(/[0-5]$/, '').replace('v', 'ü'), tone: Number(s.match(/[0-5]$/)?.[0] ?? 0) }));
  const oursLetters = ours.map((x) => x.ch).join('');
  const theirLetters = theirs.map((x) => x.base).join('');
  if (oursLetters !== theirLetters) {
    err(where, `ピンインの字母が辞書と違う：「${py}」／辞書 ${theirs.map((t) => t.base + t.tone).join(' ')}`);
    return;
  }
  // 辞書の音節の長さで、自分のピンインを音節に区切って声調を比べる
  let pos = 0;
  theirs.forEach((t, i) => {
    const seg = ours.slice(pos, pos + t.base.length);
    pos += t.base.length;
    const marks = seg.filter((x) => x.tone > 0).map((x) => x.tone);
    if (marks.length > 1) { err(where, `1音節に声調記号が2つ：${t.base}`); return; }
    const mine = marks[0] ?? 0;
    const char = [...zh.replace(/[^一-鿿]/g, '')][i] ?? '?';
    if (mine === t.tone) return;
    if (mine === 0) neutralChars.set(char, (neutralChars.get(char) ?? 0) + 1);
    else if (t.tone === 0) warn(where, `「${char}」は辞書では軽声（こちらは ${mine}声）`);
    else err(where, `「${char}」の声調が辞書と違う：こちら ${mine}声／辞書 ${t.tone}声`);
  });
}

/** 簡体字でない字が混ざっていないか */
function checkSimplified(where, zh) {
  for (const ch of zh) {
    if (NON_SIMPLIFIED[ch]) err(where, `「${ch}」は簡体字ではない（簡体字は「${NON_SIMPLIFIED[ch]}」）`);
  }
}

function checkZh(where, zh, py) {
  if (!zh) return;
  checkSimplified(where, zh);
  if (py === undefined) { err(where, 'zh があるのに pinyin がない'); return; }
  checkPinyin(where, zh, py);
}

// ------------------------------------------------------------
// 各ファイルの検証
// ------------------------------------------------------------

async function validateFloor(floorDir) {
  const name = path.basename(floorDir);
  const vocab = await readJson(path.join(floorDir, 'vocab.json'));
  const syllables = await readJson(path.join(floorDir, 'syllables.json'));
  const lessons = await readJson(path.join(floorDir, 'lessons.json'));
  const items = new Map();

  // 語と音節
  for (const [file, list] of [['vocab', vocab], ['syllables', syllables]]) {
    for (const it of list) {
      const where = `${name}/${file} ${it.id ?? '(IDなし)'} ${it.hanzi ?? ''}`;
      for (const key of ['id', 'hanzi', 'pinyin', 'pinyinNum', 'meaning']) {
        if (it[key] === undefined) err(where, `${key} がない`);
      }
      if (items.has(it.id)) err(where, 'ID が重複している');
      items.set(it.id, it);
      if (!Array.isArray(it.meaning) || it.meaning.length === 0) err(where, 'meaning は1つ以上の配列にする');
      if (it.pinyin && it.pinyinNum && numToMarked(it.pinyinNum).replace(/\s/g, '') !== it.pinyin.normalize('NFC').replace(/\s/g, '')) {
        err(where, `pinyin「${it.pinyin}」と pinyinNum「${it.pinyinNum}」（→${numToMarked(it.pinyinNum)}）が食い違う`);
      }
      checkZh(where, it.hanzi, it.pinyin);
      if (it.chars && it.chars.join('') !== it.hanzi) err(where, `chars（${it.chars.join('')}）が hanzi と違う`);
      if (file === 'syllables' && it.tone && !it.pinyinNum.endsWith(String(it.tone))) err(where, 'tone が pinyinNum と違う');
      (it.examples ?? []).forEach((ex, i) => {
        if (!ex.ja) err(`${where} 例文${i + 1}`, 'ja がない');
        checkZh(`${where} 例文${i + 1}`, ex.zh, ex.pinyin);
      });
    }
  }

  // 竹简の束
  const lessonIds = new Set();
  for (const l of lessons) {
    const where = `${name}/lessons ${l.id}`;
    if (lessonIds.has(l.id)) err(where, 'ID が重複している');
    lessonIds.add(l.id);
    for (const id of l.items ?? []) if (!items.has(id)) err(where, `存在しない項目 ${id}`);
    if (!l.items?.length) err(where, '項目がない');
  }

  // 台本
  const dialogDir = path.join(floorDir, 'dialogues');
  for (const file of (await readdir(dialogDir)).filter((f) => f.endsWith('.json'))) {
    const ch = await readJson(path.join(dialogDir, file));
    const allNodes = new Map();
    for (const [tid, thread] of Object.entries(ch.threads)) {
      for (const [nid, node] of Object.entries(thread.nodes)) {
        if (allNodes.has(nid)) err(`${name}/${file} ${nid}`, 'ノードの ID が重複している');
        allNodes.set(nid, { ...node, thread: tid });
      }
      if (!thread.nodes[thread.start]) err(`${name}/${file} ${tid}`, `開始ノード ${thread.start} がない`);
    }
    for (const [nid, node] of allNodes) {
      const where = `${name}/${file} ${nid}`;
      const type = node.type ?? 'message';
      const local = ch.threads[node.thread].nodes;
      const needNext = !['close', 'end'].includes(type) && !node.choices;
      if (needNext && !local[node.next]) err(where, `next「${node.next}」が同じスレッドにない`);
      if (type === 'message' && !SPEAKERS.has(node.speaker)) err(where, `speaker「${node.speaker}」が不明`);
      if (type === 'message' && !node.zh && !node.ja) err(where, 'zh も ja もない');
      if (node.zh && !node.ja) err(where, 'zh に日本語訳（ja）がない');
      checkZh(where, node.zh, node.pinyin);
      if (type === 'gate') for (const lid of node.requires ?? []) if (!lessonIds.has(lid)) err(where, `存在しない竹简 ${lid}`);
      if (node.unlock && !ch.threads[node.unlock]) err(where, `存在しないスレッド ${node.unlock} を開こうとしている`);
      for (const id of node.items ?? []) if (!items.has(id)) err(where, `存在しない項目 ${id}`);
      (node.choices ?? []).forEach((c, i) => {
        const w = `${where} 選択肢${i + 1}`;
        if (!GRADES.has(c.grade)) err(w, `grade「${c.grade}」が不明`);
        if (!local[c.next]) err(w, `next「${c.next}」が同じスレッドにない`);
        if (c.grade !== 'natural' && !c.feedback) err(w, '自然でない選択肢に feedback（直し方の説明）がない');
        if (!c.ja) err(w, 'ja がない');
        checkZh(w, c.zh, c.pinyin);
      });
      if (node.choices && !node.choices.some((c) => c.grade === 'natural')) err(where, '自然な選択肢が1つもない');
    }
  }
  // 道具・素材
  const itemDefs = await readJson(path.join(floorDir, 'items.json'));
  for (const [group, defs] of Object.entries(itemDefs)) {
    for (const [id, d] of Object.entries(defs)) {
      const where = `${name}/items ${group}.${id}`;
      if (!d.name || !d.ja) err(where, 'name か ja がない');
      if (d.pinyin) checkZh(where, d.name, d.pinyin);
    }
  }
  const materialIds = new Set(Object.keys(itemDefs.materials ?? {}));
  const consumableIds = new Set(Object.keys(itemDefs.items ?? {}));

  // 敵
  const QUESTION_SKILLS = new Set(['meaning', 'writing', 'listening', 'reading', 'tone']);
  const enemies = await readJson(path.join(floorDir, 'enemies.json'));
  const enemyIds = new Set();
  for (const e of enemies) {
    const where = `${name}/enemies ${e.id}`;
    if (enemyIds.has(e.id)) err(where, 'ID が重複している');
    enemyIds.add(e.id);
    for (const key of ['name', 'pinyin', 'element', 'hp', 'atk', 'question']) if (e[key] === undefined) err(where, `${key} がない`);
    if (!ELEMENT_IDS.has(e.element)) err(where, `element「${e.element}」が不明`);
    for (const sk of e.question?.skills ?? []) if (!QUESTION_SKILLS.has(sk)) err(where, `出題のスキル「${sk}」が不明`);
    for (const d of e.drops ?? []) if (!materialIds.has(d.id)) err(where, `存在しない素材 ${d.id}`);
    checkZh(where, e.name, e.pinyin);
  }

  // 地図
  const ROOM_TYPES = new Set(['start', 'battle', 'chest', 'rest', 'event', 'seal', 'exit']);
  const SEAL_KINDS = new Set(['accuracy', 'mastery', 'companionSkill', 'equipment', 'affinity']);
  const map = await readJson(path.join(floorDir, 'map.json'));
  for (const area of map.areas) {
    const ids = new Set(area.rooms.map((r) => r.id));
    if (ids.size !== area.rooms.length) err(`${name}/map ${area.id}`, '部屋の ID が重複している');
    if (!ids.has(area.start)) err(`${name}/map ${area.id}`, `入口 ${area.start} がない`);
    const linked = new Map([...ids].map((id) => [id, new Set()]));
    for (const r of area.rooms) {
      const where = `${name}/map ${area.id}/${r.id}`;
      if (!ROOM_TYPES.has(r.type)) err(where, `部屋の種類「${r.type}」が不明`);
      for (const l of r.links ?? []) {
        if (!ids.has(l)) err(where, `存在しない部屋 ${l} につながっている`);
        else { linked.get(r.id).add(l); linked.get(l).add(r.id); }
      }
      if (r.type === 'battle' && !enemyIds.has(r.enemy)) err(where, `存在しない敵 ${r.enemy}`);
      if (r.type === 'seal') {
        if (!SEAL_KINDS.has(r.seal?.kind)) err(where, `封印の種類「${r.seal?.kind}」が不明`);
        for (const id of r.seal?.leadsTo ?? []) if (!ids.has(id)) err(where, `封印の先 ${id} がない`);
        for (const id of r.seal?.items ?? []) if (!items.has(id)) err(where, `封印の条件に存在しない項目 ${id}`);
        if (r.seal?.skill && !skillIds.has(r.seal.skill)) err(where, `存在しない技 ${r.seal.skill}`);
      }
      const rw = r.reward ?? {};
      for (const id of Object.keys(rw.items ?? {})) if (!consumableIds.has(id)) err(where, `存在しない道具 ${id}`);
      for (const id of Object.keys(rw.materials ?? {})) if (!materialIds.has(id)) err(where, `存在しない素材 ${id}`);
      (r.lines ?? []).forEach((ln, i) => {
        if (ln.speaker && !SPEAKERS.has(ln.speaker)) err(`${where} 台詞${i + 1}`, `speaker「${ln.speaker}」が不明`);
        if (ln.zh && !ln.ja) err(`${where} 台詞${i + 1}`, 'zh に ja がない');
        checkZh(`${where} 台詞${i + 1}`, ln.zh, ln.pinyin);
      });
    }
    // 入口からすべての部屋へたどれるか
    const reach = new Set([area.start]);
    const stack = [area.start];
    while (stack.length) for (const n of linked.get(stack.pop()) ?? []) if (!reach.has(n)) { reach.add(n); stack.push(n); }
    for (const id of ids) if (!reach.has(id)) err(`${name}/map ${area.id}/${id}`, '入口からたどり着けない');
  }

  return { items: items.size, lessons: lessons.length, enemies: enemies.length, rooms: map.areas.reduce((a, x) => a + x.rooms.length, 0) };
}

// 共通データ（技）
const ELEMENT_IDS = new Set(['wood', 'fire', 'earth', 'metal', 'water']);
const skillsData = await readJson(path.join(DATA, 'common/skills.json'));
const skillIds = new Set();
for (const sk of skillsData) {
  const where = `common/skills ${sk.id}`;
  if (skillIds.has(sk.id)) err(where, 'ID が重複している');
  skillIds.add(sk.id);
  if (!SPEAKERS.has(sk.owner)) err(where, `owner「${sk.owner}」が不明`);
  if (!sk.domain?.skills?.length) err(where, 'domain.skills がない');
  if (!['rally', 'attack'].includes(sk.effect?.type)) err(where, `effect.type「${sk.effect?.type}」が不明`);
  checkZh(where, sk.name, sk.pinyin);
}

// ------------------------------------------------------------
const floors = (await readdir(DATA, { withFileTypes: true }))
  .filter((d) => d.isDirectory() && /^floor\d+$/.test(d.name))
  .map((d) => path.join(DATA, d.name));

for (const f of floors) {
  const r = await validateFloor(f);
  console.log(`${path.basename(f)}：項目 ${r.items}・竹简 ${r.lessons}・敵 ${r.enemies}・部屋 ${r.rooms}`);
}
if (neutralChars.size) {
  info('軽声', '辞書では声調があるが、軽声にしている字（回数）：'
    + [...neutralChars].map(([c, n]) => `${c}(${n})`).join(' '));
}
const show = (title, list) => { if (list.length) console.log(`\n${title}（${list.length}件）\n  ` + list.join('\n  ')); };
show('確認（直さなくてよいことが多い）', infos);
show('注意', warnings);
show('エラー', errors);
console.log(errors.length ? `\nエラー ${errors.length}件` : '\nエラーなし');
process.exitCode = errors.length ? 1 : 0;
