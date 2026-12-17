// ============================================================
// 出題と選択肢づくり（設計書 4.2 の表）
// 画面を持たない計算だけの部品。テスト（tests/quiz.test.js）で確かめる。
// ============================================================

import { toneVariants, shuffle, TONE_LABELS, numToMarked } from '../core/pinyin.js';
import { meaningLabel } from '../core/data.js';

export const CHOICE_COUNT = 4;

// 採点用の元番号と選択肢を一緒に並べ替える。
export function shuffledEntries(choices, rand = Math.random) {
  return shuffle(choices.entries(), rand);
}

/**
 * 1問を作る。
 * @param {object} item 学習項目
 * @param {string} skill 'meaning' | 'writing' | 'listening' | 'reading' | 'tone' | 'hear' | 'order'
 * @param {{learned: object[], all: object[]}} pool 選択肢に使う項目（学んだものを優先し、足りなければ all から）
 * @param {() => number} rand 0以上1未満の乱数
 * @returns {{itemId, skill, prompt, choices, answer, speakText}}
 *   prompt：{ kind: 'hanzi'|'meaning'|'audio', text }
 *   choices：[{ label, kind: 'ja'|'zh'|'pinyin'|'tone', sub? }]
 *   answer：正解の choices の番号
 *   speakText：読み上げる中国語
 *   reveal：答え合わせで見せる字・読み・意味（文法の文など、項目そのものと違うとき）{ hanzi, pinyin, ja }
 */
export function makeQuestion(item, skill, pool, rand = Math.random) {
  const others = (key) => pickDistractors(item, key, pool, rand);
  let prompt;
  let correct;
  let wrong;

  switch (skill) {
    case 'meaning':
      prompt = { kind: 'hanzi', text: item.hanzi };
      correct = { label: meaningLabel(item), kind: 'ja' };
      wrong = others((it) => meaningLabel(it)).map((label) => ({ label, kind: 'ja' }));
      break;
    case 'writing':
      prompt = { kind: 'meaning', text: meaningLabel(item) };
      correct = { label: item.hanzi, kind: 'zh' };
      wrong = others((it) => it.hanzi).map((label) => ({ label, kind: 'zh' }));
      break;
    case 'listening':
      prompt = { kind: 'audio', text: item.hanzi };
      correct = { label: meaningLabel(item), kind: 'ja' };
      wrong = others((it) => meaningLabel(it)).map((label) => ({ label, kind: 'ja' }));
      break;
    case 'reading': {
      prompt = { kind: 'hanzi', text: item.hanzi };
      correct = { label: item.pinyin, kind: 'pinyin' };
      // 声調だけ違うまぎらわしい読みを優先し、足りなければほかの語の読み
      // 区切り（xièxie・bù kèqi など）と大文字を正解に合わせる（形で正解が分からないように）
      const variants = toneVariants(item.pinyinNum, CHOICE_COUNT - 1, rand)
        .map((p) => sameGrouping(p, item.pinyin))
        .filter((p) => p.replace(/\s/g, '') !== item.pinyin.replace(/\s/g, ''));
      const fill = others((it) => it.pinyin).filter((p) => !variants.includes(p));
      wrong = [...variants, ...fill].slice(0, CHOICE_COUNT - 1).map((label) => ({ label, kind: 'pinyin' }));
      break;
    }
    case 'tone': {
      if (item.tones) return tonePairQuestion(item, rand);
      // 1音節の声調：4つの声調から選ぶ（色に頼らず、数字・記号・形を出す）
      prompt = { kind: 'audio', text: item.hanzi };
      const choices = shuffle([1, 2, 3, 4], rand).map((t) => ({
        label: `${TONE_LABELS[t].name} ${TONE_LABELS[t].shape}`, kind: 'tone', sub: TONE_LABELS[t].hint, tone: t,
      }));
      return {
        itemId: item.id, skill, prompt, choices, answer: choices.findIndex(c => c.tone === item.tone),
        speakText: item.hanzi,
      };
    }
    case 'hear': {
      // 聞き分け：音を聞いて、まぎらわしい音（zh と z、-n と -ng など）からピンインを選ぶ
      prompt = { kind: 'audio', text: item.hanzi };
      correct = { label: item.pinyin, kind: 'pinyin' };
      const near = (item.confuse ?? []).map((n) => numToMarked(n)).filter((p) => p !== item.pinyin);
      const fill = toneVariants(item.pinyinNum, CHOICE_COUNT, rand).filter((p) => p !== item.pinyin && !near.includes(p));
      wrong = [...new Set([...shuffle(near, rand), ...fill])].slice(0, CHOICE_COUNT - 1).map((label) => ({ label, kind: 'pinyin' }));
      break;
    }
    case 'order':
      return orderQuestion(item, rand);
    default:
      throw new Error(`出題できないスキル：${skill}`);
  }

  const choices = shuffle([correct, ...wrong], rand);
  return {
    itemId: item.id,
    skill,
    prompt,
    choices,
    answer: choices.indexOf(correct),
    speakText: item.hanzi,
  };
}

/**
 * まちがいの選択肢を3つ選ぶ。
 * 正解と同じ表示になるものは除き、学んだ項目 → まだの項目の順に使う。
 * 同じ種類（音節どうし・語どうし）を優先する。
 */
function pickDistractors(item, labelOf, pool, rand) {
  const used = new Set([labelOf(item)]);
  const out = [];
  const sameKind = (list) => list.filter((it) => it.kind === item.kind);
  const groups = [sameKind(pool.learned), sameKind(pool.all), pool.all];
  for (const group of groups) {
    for (const it of shuffle(group, rand)) {
      if (out.length >= CHOICE_COUNT - 1) return out;
      const label = labelOf(it);
      if (it.id === item.id || !label || used.has(label)) continue;
      used.add(label);
      out.push(label);
    }
  }
  return out;
}

// ------------------------------------------------------------
// 2音節の声調の組み合わせ（例：你好 → 3声＋3声）
// ------------------------------------------------------------

const toneText = (t) => TONE_LABELS[t].name;
const toneShape = (t) => TONE_LABELS[t].shape;

/**
 * 2音節の声調：正しい組み合わせ＋1音節だけ違う組み合わせ3つ。
 * 3声＋3声は前が2声のように聞こえる（声調の変化）ので、3声＋3声と2声＋3声を同じ問題に並べない。
 */
function tonePairQuestion(item, rand) {
  const [a, b] = item.tones;
  const key = (x, y) => `${x}-${y}`;
  const ambiguous = new Set(a === 3 && b === 3 ? ['2-3'] : a === 2 && b === 3 ? ['3-3'] : []);
  const cands = [];
  for (let x = 1; x <= 4; x++) if (x !== a) cands.push([x, b]);
  for (let y = 1; y <= 5; y++) if (y !== b) cands.push([a, y]);
  const wrong = shuffle(cands.filter(([x, y]) => !ambiguous.has(key(x, y))), rand).slice(0, CHOICE_COUNT - 1);
  const make = ([x, y]) => ({ label: `${toneText(x)}＋${toneText(y)}`, kind: 'tone', sub: `${toneShape(x)} ${toneShape(y)}`, tones: [x, y] });
  const correct = make([a, b]);
  const choices = shuffle([correct, ...wrong.map(make)], rand);
  return { itemId: item.id, skill: 'tone', prompt: { kind: 'audio', text: item.hanzi }, choices, answer: choices.indexOf(correct), speakText: item.hanzi };
}

// ------------------------------------------------------------
// 語順（文法）：日本語の意味に合う、正しい並びの文を選ぶ
// ------------------------------------------------------------

/**
 * 文法の練習文（drills）から1つ選び、正しい並び＋まちがった並び3つを出す。
 * まちがった並びは、練習文の wrong（よくある間違い）を先に使い、足りなければ語を入れ替えて作る。
 */
function orderQuestion(item, rand) {
  const drills = item.drills ?? [];
  if (!drills.length) throw new Error(`${item.id} に練習文（drills）がない`);
  const d = drills[Math.floor(rand() * drills.length)];
  const label = (tokens) => tokens.join(' ');
  const right = label(d.tokens);
  const seen = new Set([right]);
  const wrongs = [];
  const add = (tokens) => {
    const l = label(tokens);
    if (!seen.has(l) && wrongs.length < CHOICE_COUNT - 1) { seen.add(l); wrongs.push(l); }
  };
  for (const w of shuffle(d.wrong ?? [], rand)) add(w);
  let guard = 0;
  while (wrongs.length < CHOICE_COUNT - 1 && guard++ < 100) add(moveOne(d.tokens, rand));
  const correct = { label: right, kind: 'sentence' };
  const choices = shuffle([correct, ...wrongs.map((l) => ({ label: l, kind: 'sentence' }))], rand);
  return {
    itemId: item.id, skill: 'order',
    prompt: { kind: 'meaning', text: d.ja },
    choices, answer: choices.indexOf(correct),
    speakText: d.zh,
    reveal: { hanzi: d.zh, pinyin: d.pinyin, ja: d.ja },
  };
}

/** 語を1つ抜き出して、別の場所に入れる（語順のまちがいを作る） */
function moveOne(tokens, rand) {
  const a = [...tokens];
  if (a.length < 2) return a;
  const from = Math.floor(rand() * a.length);
  const [t] = a.splice(from, 1);
  let to;
  do { to = Math.floor(rand() * (a.length + 1)); } while (to === from && a.length > 0);
  a.splice(to, 0, t);
  return a;
}

// ------------------------------------------------------------
// ピンインの区切りを正解にそろえる
// ------------------------------------------------------------

const bare = (t) => t.normalize('NFD').replace(/[\u0300-\u036f']/g, '').toLowerCase();

/**
 * 1音節ずつ空白で区切ったピンイン（例：xiè xiē）を、手本（例：xièxie）と同じ区切り・大文字にする。
 * 区切りが合わせられないときは、そのまま返す。
 */
export function sameGrouping(spaced, model) {
  const sylls = spaced.split(' ');
  const groups = model.split(' ');
  const out = [];
  let i = 0;
  for (const g of groups) {
    const need = bare(g).length;
    let got = '';
    let len = 0;
    while (i < sylls.length && len < need) {
      got += sylls[i];
      len += bare(sylls[i]).length;
      i++;
    }
    if (len !== need) return spaced;
    out.push(/^[A-ZĀÁǍÀĒÉĚÈŌÓǑÒ]/.test(g) ? got[0].toUpperCase() + got.slice(1) : got);
  }
  return i === sylls.length ? out.join(' ') : spaced;
}
