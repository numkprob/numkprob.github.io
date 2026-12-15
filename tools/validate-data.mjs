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
import { FACES } from '../games/tongtian/js/ui/portraits.js';
import { BACKDROPS } from '../games/tongtian/js/ui/backdrops.js';
import { reachable, width, height, isWall, tileAt } from '../games/tongtian/js/systems/explore.js';
import { TRIALS as FARM_TRIALS } from '../games/tongtian/js/systems/toneFarm.js';
import { TRIALS as FORGE_TRIALS } from '../games/tongtian/js/systems/glyphForge.js';

const PLACE_TRIALS = { toneFarm: FARM_TRIALS, glyphForge: FORGE_TRIALS };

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
  // 1字だけでは辞書が別の読みを返す字（助詞の「了」は le。辞書は liǎo）
  const SOLO = { 了: ['le0'] };
  const theirs = (SOLO[zh] ?? dict(zh, { type: 'array', toneType: 'num', toneSandhi: false, nonZh: 'removed' }))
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
  // 台本の {me}（プレイヤーの名前）は照合しない
  zh = zh.replaceAll('{me}', '');
  py = py?.replaceAll('{me}', '');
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
  const hanzi = await readJson(path.join(floorDir, 'hanzi.json'));
  const grammar = await readJson(path.join(floorDir, 'grammar.json'));
  const lessons = await readJson(path.join(floorDir, 'lessons.json'));
  const floorInfo = await readJson(path.join(floorDir, 'floor.json'));
  const items = new Map();
  const PINYIN_NUM = /^[a-zü]+[1-5](\s[a-zü]+[1-5])*$/;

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
      if (file === 'syllables' && !it.tone && !it.tones) err(where, 'tone（1音節）か tones（2音節）がない');
      if (file === 'syllables' && it.tones) {
        const nums = it.pinyinNum.split(' ').map((x) => Number(x.slice(-1)));
        if (it.tones.length !== 2 || nums.join() !== it.tones.join()) err(where, `tones（${it.tones}）が pinyinNum と違う`);
      }
      for (const n of it.confuse ?? []) if (!PINYIN_NUM.test(n)) err(where, `confuse「${n}」は数字つきピンイン（zhi1 など）にする`);
      (it.examples ?? []).forEach((ex, i) => {
        if (!ex.ja) err(`${where} 例文${i + 1}`, 'ja がない');
        checkZh(`${where} 例文${i + 1}`, ex.zh, ex.pinyin);
      });
    }
  }

  // 漢字
  for (const it of hanzi) {
    const where = `${name}/hanzi ${it.id ?? '(IDなし)'} ${it.hanzi ?? ''}`;
    for (const key of ['id', 'hanzi', 'pinyin', 'pinyinNum', 'meaning']) if (it[key] === undefined) err(where, `${key} がない`);
    if (items.has(it.id)) err(where, 'ID が重複している');
    items.set(it.id, it);
    if ([...(it.hanzi ?? '')].length !== 1) err(where, 'hanzi は1字にする');
    if (it.pinyin && it.pinyinNum && numToMarked(it.pinyinNum) !== it.pinyin.normalize('NFC')) err(where, `pinyin と pinyinNum が食い違う`);
    checkZh(where, it.hanzi, it.pinyin);
    if (it.jp && it.jp === it.hanzi) err(where, 'jp（日本の字）が簡体字と同じ。違うときだけ書く');
  }
  const hanziIds = new Set(hanzi.map((x) => x.id));
  for (const it of hanzi) {
    for (const id of it.words ?? []) if (!items.has(id) || hanziIds.has(id)) err(`${name}/hanzi ${it.id}`, `words に語でない・存在しない ${id}`);
    for (const id of it.words ?? []) if (items.get(id) && !items.get(id).hanzi.includes(it.hanzi)) err(`${name}/hanzi ${it.id}`, `${id}（${items.get(id).hanzi}）にこの字がない`);
  }

  // 文法
  const stripPunct = (t) => t.replace(/[，。？！、：；“”‘’（）…\s,.?!]/g, '');
  for (const g of grammar) {
    const where = `${name}/grammar ${g.id ?? '(IDなし)'}`;
    for (const key of ['id', 'title', 'explain', 'examples', 'drills']) if (g[key] === undefined) err(where, `${key} がない`);
    if (items.has(g.id)) err(where, 'ID が重複している');
    items.set(g.id, { ...g, hanzi: g.examples?.[0]?.zh });
    (g.examples ?? []).forEach((ex, i) => {
      if (!ex.ja) err(`${where} 例文${i + 1}`, 'ja がない');
      checkZh(`${where} 例文${i + 1}`, ex.zh, ex.pinyin);
    });
    if (!g.drills?.length) err(where, '練習文（drills）がない');
    (g.drills ?? []).forEach((d, i) => {
      const w = `${where} 練習${i + 1}`;
      if (!d.ja) err(w, 'ja がない');
      checkZh(w, d.zh, d.pinyin);
      if (!Array.isArray(d.tokens) || d.tokens.length < 2) { err(w, 'tokens（語のカード）は2つ以上'); return; }
      if (d.tokens.join('') !== stripPunct(d.zh)) err(w, `tokens をつなげた「${d.tokens.join('')}」が zh「${d.zh}」と違う`);
      const sorted = (a) => [...a].sort().join('|');
      for (const wr of d.wrong ?? []) {
        if (sorted(wr) !== sorted(d.tokens)) err(w, `wrong「${wr.join(' ')}」は tokens の並べ替えにする`);
        if (wr.join(' ') === d.tokens.join(' ')) err(w, 'wrong が正しい並びと同じ');
      }
      const distinct = new Set(d.tokens).size;
      if (distinct < 3 && !(d.wrong?.length >= 1)) warn(w, '語のカードが少なく、まちがいの並びが3つ作れないかもしれない');
    });
  }

  // 竹简の束
  const LESSON_KINDS = new Set(['tone', 'sounds', 'words', 'chat', 'hanzi', 'grammar']);
  const lessonIds = new Set();
  for (const l of lessons) {
    const where = `${name}/lessons ${l.id}`;
    if (lessonIds.has(l.id)) err(where, 'ID が重複している');
    lessonIds.add(l.id);
    for (const id of l.items ?? []) if (!items.has(id)) err(where, `存在しない項目 ${id}`);
    if (!l.items?.length) err(where, '項目がない');
    if (!LESSON_KINDS.has(l.kind)) err(where, `kind「${l.kind}」が不明（${[...LESSON_KINDS].join('・')}）`);
    if (!floorInfo.chapters.includes(l.chapter)) err(where, `chapter「${l.chapter}」が floor.json にない`);
  }
  const inLesson = new Set(lessons.flatMap((l) => l.items));
  const loose = [...items.keys()].filter((id) => !inLesson.has(id));
  if (loose.length) info(`${name}/lessons`, `どの竹简にも入っていない項目 ${loose.length}件（${loose.slice(0, 8).join(' ')}${loose.length > 8 ? ' …' : ''}）`);

  const flagsSet = new Set(['chapter0Done']);
  const flagsNeeded = [];
  // 台本（floor.json の chapters の順に、number は 0, 1, 2 …）
  const dialogDir = path.join(floorDir, 'dialogues');
  const files = (await readdir(dialogDir)).filter((f) => f.endsWith('.json'));
  for (const id of floorInfo.chapters) if (!files.includes(`${id}.json`)) err(`${name}/floor.json`, `台本 ${id}.json がない`);
  for (const file of files.filter((f) => !floorInfo.chapters.includes(f.replace('.json', '')))) warn(`${name}/dialogues ${file}`, 'floor.json の chapters に入っていない（読み込まれない）');
  for (const file of files.filter((f) => floorInfo.chapters.includes(f.replace('.json', '')))) {
    const ch = await readJson(path.join(dialogDir, file));
    if (ch.id !== file.replace('.json', '')) err(`${name}/${file}`, `id「${ch.id}」がファイル名と違う`);
    if (ch.number !== floorInfo.chapters.indexOf(ch.id)) err(`${name}/${file}`, `number（${ch.number}）が floor.json の順番（${floorInfo.chapters.indexOf(ch.id)}）と違う`);
    for (const tid of ch.open ?? []) if (!ch.threads[tid]) err(`${name}/${file}`, `open のスレッド ${tid} がない`);
    const allNodes = new Map();
    for (const [tid, thread] of Object.entries(ch.threads)) {
      for (const [nid, node] of Object.entries(thread.nodes)) {
        if (allNodes.has(nid)) err(`${name}/${file} ${nid}`, 'ノードの ID が重複している');
        allNodes.set(nid, { ...node, thread: tid });
      }
      if (!thread.nodes[thread.start]) err(`${name}/${file} ${tid}`, `開始ノード ${thread.start} がない`);
      if (thread.style && thread.style !== 'scene') err(`${name}/${file} ${tid}`, `style「${thread.style}」が不明（場面なら scene）`);
      if (thread.bg && !BACKDROPS.includes(thread.bg)) err(`${name}/${file} ${tid}`, `背景「${thread.bg}」がない（${BACKDROPS.join('・')}）`);
    }
    for (const [nid, node] of allNodes) {
      const where = `${name}/${file} ${nid}`;
      const type = node.type ?? 'message';
      const local = ch.threads[node.thread].nodes;
      const needNext = !['close', 'end'].includes(type) && !node.choices;
      if (needNext && !local[node.next]) err(where, `next「${node.next}」が同じスレッドにない`);
      if (type === 'message' && !SPEAKERS.has(node.speaker)) err(where, `speaker「${node.speaker}」が不明`);
      if (type === 'message' && !node.zh && !node.ja) err(where, 'zh も ja もない');
      if (node.face && !FACES.includes(node.face)) err(where, `表情「${node.face}」が不明（${FACES.join('・')}）`);
      if (node.zh && !node.ja) err(where, 'zh に日本語訳（ja）がない');
      checkZh(where, node.zh, node.pinyin);
      if (type === 'gate') for (const lid of node.requires ?? []) if (!lessonIds.has(lid)) err(where, `存在しない竹简 ${lid}`);
      if (type === 'gate' && !node.requires?.length && !node.needFlags?.length) err(where, 'gate に requires も needFlags もない');
      if (node.needFlags?.length && !node.hint) err(where, 'needFlags の gate に hint（何をすればよいか）がない');
      for (const f of node.needFlags ?? []) flagsNeeded.push([where, f]);
      if (node.flag) flagsSet.add(node.flag);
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
  // 声調ファームの作物（farm.json。段階4）
  const farm = await readJson(path.join(floorDir, 'farm.json'));
  const cropIds = new Set();
  for (const c of farm.crops ?? []) {
    const where = `${name}/farm ${c.id ?? '(IDなし)'} ${c.hanzi ?? ''}`;
    if (cropIds.has(c.id)) err(where, 'ID が重複している');
    cropIds.add(c.id);
    if (!['pairs', 'sandhi'].includes(c.tier)) err(where, `tier「${c.tier}」は pairs か sandhi`);
    for (const key of ['hanzi', 'pinyin', 'pinyinNum', 'meaning']) if (c[key] === undefined) err(where, `${key} がない`);
    if (c.pinyin && c.pinyinNum && numToMarked(c.pinyinNum).replace(/\s/g, '') !== c.pinyin.normalize('NFC').replace(/\s/g, '')) {
      err(where, `pinyin「${c.pinyin}」と pinyinNum「${c.pinyinNum}」が食い違う`);
    }
    if (c.tier === 'pairs' && c.pinyinNum?.split(' ').length !== 2) err(where, '組み合わせ（pairs）は2音節にする');
    if (c.tier === 'sandhi' && /3 \S+3 \S+3/.test(c.pinyinNum ?? '')) err(where, '3声が3つ続く語は変調の問題に使わない');
    for (const w of c.words ?? []) if (!items.has(w) || items.get(w).id !== w) err(where, `words の語 ${w} がない`);
    checkZh(where, c.hanzi, c.pinyin);
  }

  // 漢字錬成工房の部品の紹介（forge.json。段階4）
  const forge = await readJson(path.join(floorDir, 'forge.json'));
  const allParts = new Set(hanzi.flatMap((x) => x.parts ?? []));
  const radicalParts = new Set();
  for (const r of forge.radicals ?? []) {
    const where = `${name}/forge ${r.part}`;
    if (radicalParts.has(r.part)) err(where, '部品が重複している');
    radicalParts.add(r.part);
    if (!r.name || !r.note) err(where, 'name か note がない');
    if (!allParts.has(r.part)) err(where, 'hanzi.json の parts にない部品');
    else if (hanzi.filter((x) => x.parts?.includes(r.part)).length < 2) warn(where, 'この部品を持つ字が2つより少ない（工房に出ない）');
  }
  // 合成：同じ部品の組み合わせで2つの字ができないか
  const byParts = new Map();
  for (const x of hanzi.filter((y) => (y.parts?.length ?? 0) >= 2)) {
    const key = [...x.parts].sort().join('+');
    if (byParts.has(key)) err(`${name}/hanzi ${x.id}`, `部品 ${key} が ${byParts.get(key)} と同じ（合成で区別できない）`);
    byParts.set(key, x.hanzi);
  }

  // 市場の店番（market.json。段階4）
  const market = await readJson(path.join(floorDir, 'market.json'));
  const wordOk = (where, id) => { if (!items.has(id) || !vocab.some((w) => w.id === id)) err(where, `語 ${id} がない`); };
  for (const g of market.goods ?? []) {
    const where = `${name}/market goods ${g.word}`;
    wordOk(where, g.word);
    wordOk(where, g.measure);
    if (!g.unitJa) err(where, 'unitJa（量詞の日本語）がない');
  }
  for (const id of market.numbers ?? []) wordOk(`${name}/market numbers`, id);
  for (const t of market.templates ?? []) {
    const where = `${name}/market template ${t.zh}`;
    for (const w of t.words ?? []) wordOk(where, w);
    // 例の品物・数で文を組んで、ピンインを照合する
    const ex = vocab.find((w) => w.id === market.goods[0].word);
    const unit = vocab.find((w) => w.id === market.goods[0].measure);
    const two = vocab.find((w) => w.id === market.numbers[1]);
    const fill = (s, p) => s.replace(/\{(\w)\}/g, (_, k) => p[k]);
    checkZh(where, fill(t.zh, { n: two.hanzi, m: unit.hanzi, x: ex.hanzi }),
      fill(t.pinyin, { n: two.pinyin, m: unit.pinyin, x: ex.pinyin, X: ex.pinyin[0].toUpperCase() + ex.pinyin.slice(1) }));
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
  // 装備（共通）と贈り物。屋台で売れるもの
  const equipment = await readJson(path.join(DATA, 'common/equipment.json'));
  const SLOT_IDS = new Set(['brush', 'inkstone', 'ink', 'paper', 'stamp']);
  for (const e of equipment) {
    const where = `common/equipment ${e.id}`;
    if (!SLOT_IDS.has(e.slot)) err(where, `slot「${e.slot}」が不明`);
    if (!(e.price >= 0)) err(where, 'price がない');
    if (e.pinyin) checkZh(where, e.name, e.pinyin);
    for (const m of Object.keys(e.materials ?? {})) if (!materialIds.has(m)) err(where, `素材 ${m} がない`);
    if (e.effect?.element && !['wood', 'fire', 'earth', 'metal', 'water'].includes(e.effect.element)) err(where, '属性が不明');
    // 作业台で作るもの（段階4）：越える試練が実在するか
    for (const k of e.craft?.trials ?? []) {
      const [place, id] = k.split('.');
      if (!PLACE_TRIALS[place]?.[id]) err(where, `試練「${k}」がない`);
    }
    const skillIds = (await readJson(path.join(DATA, 'common/skills.json'))).map((sk) => sk.id);
    for (const sk of Object.keys(e.effect?.skillMult ?? {})) if (!skillIds.includes(sk)) err(where, `技「${sk}」がない`);
  }
  for (const [id, g] of Object.entries(itemDefs.gifts ?? {})) {
    if (!['xiaoyang', 'suyun', 'gumo'].includes(g.gift)) err(`${name}/items gifts.${id}`, `渡す相手「${g.gift}」が不明`);
    if (!(g.price >= 0)) err(`${name}/items gifts.${id}`, 'price がない');
  }
  const goodsIds = new Set([...equipment.map((e) => e.id), ...Object.keys(itemDefs.gifts ?? {}),
    ...Object.entries(itemDefs.items ?? {}).filter(([, d]) => d.price).map(([id]) => id)]);

  // 敵
  const QUESTION_SKILLS = new Set(['meaning', 'writing', 'listening', 'reading', 'tone', 'hear', 'order']);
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
    if (e.ward?.skill && !skillIds.has(e.ward.skill)) err(where, `守りを破る技「${e.ward.skill}」がない`);
    // ボスの段階（段階5）：at は 1 から小さくなる順。守りを破る技・出題のスキルが実在するか
    if (e.phases) {
      if (e.phases[0]?.at !== 1) err(where, '最初の段階の at は 1');
      e.phases.forEach((ph, i) => {
        const pw = `${where} 段階${i + 1}`;
        if (!ph.name) err(pw, 'name がない');
        if (i > 0 && !(ph.at > 0 && ph.at < e.phases[i - 1].at)) err(pw, 'at は前の段階より小さく、0 より大きい');
        if (ph.mode && ph.mode !== 'devour') err(pw, `mode「${ph.mode}」が不明`);
        if (ph.ward?.skill && !skillIds.has(ph.ward.skill)) err(pw, `守りを破る技「${ph.ward.skill}」がない`);
        for (const sk of ph.question?.skills ?? []) if (!QUESTION_SKILLS.has(sk)) err(pw, `出題のスキル「${sk}」が不明`);
        if (ph.timeMult !== undefined && !(ph.timeMult > 0 && ph.timeMult <= 1)) err(pw, 'timeMult は 0〜1');
      });
    }
    checkZh(where, e.name, e.pinyin);
  }

  // 地図（2D のマス目）
  const OBJECT_TYPES = new Set(['battle', 'chest', 'rest', 'event', 'seal', 'exit', 'puzzle', 'shop']);
  const SEAL_KINDS = new Set(['accuracy', 'mastery', 'companionSkill', 'equipment', 'affinity']);
  const TILE_CHARS = new Set(['#', '.', ':', ' ', ',', '~']);
  const map = await readJson(path.join(floorDir, 'map.json'));
  let objectCount = 0;
  for (const area of map.areas) {
    const at = `${name}/map ${area.id}`;
    const w = width(area);
    area.tiles.forEach((row, y) => {
      if (row.length !== w) err(`${at} 行${y}`, `行の長さが違う（${row.length}、ほかは ${w}）`);
      for (const ch of row) if (!TILE_CHARS.has(ch)) err(`${at} 行${y}`, `知らないマスの字「${ch}」`);
    });
    const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < height(area);
    if (!area.start || isWall(tileAt(area, area.start.x, area.start.y))) err(at, '入口（start）が床の上にない');
    const ids = new Set();
    for (const r of area.rooms ?? []) {
      if (ids.has(r.id)) err(`${at}/${r.id}`, 'ID が重複している');
      ids.add(r.id);
      if (!r.name || !r.text) err(`${at}/${r.id}`, '部屋に name か text がない');
      if (!inside(r.x, r.y) || !inside(r.x + r.w - 1, r.y + r.h - 1)) err(`${at}/${r.id}`, '部屋が地図の外にはみ出している');
    }
    const cells = new Set();
    for (const o of area.objects ?? []) {
      objectCount++;
      const where = `${at}/${o.id}`;
      if (ids.has(o.id)) err(where, 'ID が重複している');
      ids.add(o.id);
      if (!OBJECT_TYPES.has(o.type)) err(where, `種類「${o.type}」が不明`);
      if (!inside(o.x, o.y) || isWall(tileAt(area, o.x, o.y))) err(where, `(${o.x}, ${o.y}) が床の上にない`);
      if (cells.has(`${o.x},${o.y}`)) err(where, '同じマスに2つ置いている');
      cells.add(`${o.x},${o.y}`);
      if (o.type !== 'battle' && !o.name) err(where, 'name がない');
      if (o.type === 'battle' && !enemyIds.has(o.enemy)) err(where, `存在しない敵 ${o.enemy}`);
      // 挑む条件（饕餮など）
      for (const c of o.require ?? []) {
        if (!['affinityAll', 'trials', 'affinity', 'equipment'].includes(c.kind)) err(where, `挑む条件の種類「${c.kind}」が不明`);
        for (const k of c.trials ?? []) { const [place, id] = k.split('.'); if (!PLACE_TRIALS[place]?.[id]) err(where, `試練「${k}」がない`); }
      }
      if (o.type === 'seal') {
        if (!SEAL_KINDS.has(o.seal?.kind)) err(where, `封印の種類「${o.seal?.kind}」が不明`);
        for (const id of o.seal?.items ?? []) if (!items.has(id)) err(where, `封印の条件に存在しない項目 ${id}`);
        if (o.seal?.skill && !skillIds.has(o.seal.skill)) err(where, `存在しない技 ${o.seal.skill}`);
      }
      if (o.type === 'puzzle') {
        if (!o.sign?.zh || !o.sign?.ja) err(where, '看板（sign）の zh か ja がない');
        else checkZh(`${where} 看板`, o.sign.zh, o.sign.pinyin);
        if (!o.question) err(where, 'question（問い）がない');
        if (!Array.isArray(o.choices) || o.choices.length < 2) err(where, '選択肢（choices）は2つ以上');
        if (!(o.answer >= 0 && o.answer < (o.choices?.length ?? 0))) err(where, `answer（${o.answer}）が選択肢の番号にない`);
        for (const c of o.choices ?? []) checkSimplified(where, c.zh ?? '');
      }
      if (o.type === 'shop') {
        if (!o.goods?.length) err(where, '売り物（goods）がない');
        for (const g of o.goods ?? []) if (!goodsIds.has(g)) err(where, `売り物 ${g} が装備・贈り物・道具にない`);
        for (const g of o.goods ?? []) if (equipment.find((e) => e.id === g)?.craft) err(where, `売り物 ${g} は作业台で作るもの（屋台に並べない）`);
        if (o.keeper?.zh) checkZh(where, o.keeper.zh, o.keeper.pinyin);
      }
      if (o.type === 'exit' && o.to) {
        const toArea = map.areas.find((x) => x.id === o.to);
        if (!toArea) info(where, `行き先の区域 ${o.to} はまだない（階段は説明だけになる）`);
        else if (o.arrive && (isWall(tileAt(toArea, o.arrive.x, o.arrive.y)) || (toArea.objects ?? []).some((t) => t.x === o.arrive.x && t.y === o.arrive.y))) err(where, `着く場所 (${o.arrive.x}, ${o.arrive.y}) が ${o.to} の空いた床ではない`);
      }
      if (o.needFlag) flagsNeeded.push([where, o.needFlag]);
      if (o.flag) {
        if (!['puzzle', 'event', 'seal', 'battle', 'shop'].includes(o.type)) err(where, 'flag を立てられるのは謎解き・出来事・封印・戦闘・屋台（最初に買ったとき）だけ');
        flagsSet.add(o.flag);
      }
      const rw = o.reward ?? {};
      for (const id of Object.keys(rw.items ?? {})) if (!consumableIds.has(id)) err(where, `存在しない道具 ${id}`);
      for (const id of Object.keys(rw.materials ?? {})) if (!materialIds.has(id)) err(where, `存在しない素材 ${id}`);
      (o.lines ?? []).forEach((ln, i) => {
        if (ln.speaker && !SPEAKERS.has(ln.speaker)) err(`${where} 台詞${i + 1}`, `speaker「${ln.speaker}」が不明`);
        if (ln.zh && !ln.ja) err(`${where} 台詞${i + 1}`, 'zh に ja がない');
        checkZh(`${where} 台詞${i + 1}`, ln.zh, ln.pinyin);
      });
    }
    // 入口から、地図の上のものすべてへ歩いてたどれるか（敵・封印は通れるものとして）
    const reach = reachable(area);
    for (const o of area.objects ?? []) if (!reach.has(`${o.x},${o.y}`)) err(`${at}/${o.id}`, '入口からたどり着けない');
    for (const r of area.rooms ?? []) {
      let ok = false;
      for (let y = r.y; y < r.y + r.h && !ok; y++) for (let x = r.x; x < r.x + r.w && !ok; x++) ok = reach.has(`${x},${y}`);
      if (!ok) err(`${at}/${r.id}`, '入口からたどり着けない部屋');
    }
  }

  for (const ch of floorInfo.chapters) flagsSet.add(`${ch}Done`);
  for (const [where, f] of flagsNeeded) if (!flagsSet.has(f)) err(where, `フラグ「${f}」を立てるもの（台本の flag・地図の謎解き）がない`);

  // 実績（段階5-4）
  const ACH_KINDS = new Set(['chapter', 'flag', 'lessons', 'learned', 'mastered', 'level', 'stat', 'wins', 'sameFoe', 'foes', 'count', 'affinity', 'minigame', 'trial', 'toneClasses', 'equipment', 'crafted', 'slots', 'coins', 'rinne']);
  const achievements = await readJson(path.join(floorDir, 'achievements.json'));
  const achIds = new Set();
  for (const a of achievements) {
    const where = `${name}/achievements ${a.id}`;
    if (achIds.has(a.id)) err(where, 'ID が重複している');
    achIds.add(a.id);
    if (!a.name || !a.desc || !a.group) err(where, 'name・desc・group のどれかがない');
    const c = a.cond ?? {};
    if (!ACH_KINDS.has(c.kind)) err(where, `条件の種類「${c.kind}」が不明`);
    if (c.kind === 'flag' && !flagsSet.has(c.flag)) err(where, `フラグ「${c.flag}」を立てるものがない`);
    if (c.kind === 'chapter' && !(c.atLeast >= 1 && c.atLeast <= floorInfo.chapters.length)) err(where, `章の番号 ${c.atLeast} が範囲の外`);
    if (c.kind === 'trial') { const [place, id] = c.trial.split('.'); if (!PLACE_TRIALS[place]?.[id]) err(where, `試練「${c.trial}」がない`); }
    if (c.kind === 'affinity' && !['xiaoyang', 'suyun', 'gumo', 'all'].includes(c.companion)) err(where, `仲間「${c.companion}」が不明`);
    if (c.kind === 'learned' && c.itemKind && !['word', 'hanzi', 'grammar', 'syllable'].includes(c.itemKind)) err(where, `項目の種類「${c.itemKind}」が不明`);
  }
  if (achievements.length < 50) info('実績', `実績が ${achievements.length} 個（設計書の目安は1層あたり50個以上）`);
  return { items: items.size, words: vocab.length, hanzi: hanzi.length, grammar: grammar.length, syllables: syllables.length, chapters: floorInfo.chapters.length, lessons: lessons.length, enemies: enemies.length, rooms: map.areas.reduce((a, x) => a + (x.rooms?.length ?? 0), 0), objects: objectCount };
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

// 共通データ（仲間のプロフィール。図鑑）
for (const c of await readJson(path.join(DATA, 'common/companions.json'))) {
  const where = `common/companions ${c.id}`;
  if (!['xiaoyang', 'suyun', 'gumo'].includes(c.id)) err(where, '仲間の ID が不明');
  for (const key of ['from', 'age', 'role', 'profile', 'likes', 'chatStyle']) if (c[key] === undefined) err(where, `${key} がない`);
  if (c.fromPinyin) checkZh(where, c.from, c.fromPinyin);
}

// ------------------------------------------------------------
const floors = (await readdir(DATA, { withFileTypes: true }))
  .filter((d) => d.isDirectory() && /^floor\d+$/.test(d.name))
  .map((d) => path.join(DATA, d.name));

for (const f of floors) {
  const r = await validateFloor(f);
  console.log(`${path.basename(f)}：語 ${r.words}・字 ${r.hanzi}・文法 ${r.grammar}・音 ${r.syllables}（項目 ${r.items}）・竹简 ${r.lessons}・章 ${r.chapters}・敵 ${r.enemies}・部屋 ${r.rooms}・地図の上のもの ${r.objects}`);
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
