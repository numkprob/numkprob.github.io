// ============================================================
// 出題と選択肢づくり（設計書 4.2 の表）
// 画面を持たない計算だけの部品。テスト（tests/quiz.test.js）で確かめる。
// ============================================================

import { toneVariants, shuffle, TONE_LABELS } from '../core/pinyin.js';
import { meaningLabel } from '../core/data.js';

export const CHOICE_COUNT = 4;

/**
 * 1問を作る。
 * @param {object} item 学習項目
 * @param {string} skill 'meaning' | 'writing' | 'listening' | 'reading' | 'tone'
 * @param {{learned: object[], all: object[]}} pool 選択肢に使う項目（学んだものを優先し、足りなければ all から）
 * @param {() => number} rand 0以上1未満の乱数
 * @returns {{itemId, skill, prompt, choices, answer, speakText}}
 *   prompt：{ kind: 'hanzi'|'meaning'|'audio', text }
 *   choices：[{ label, kind: 'ja'|'zh'|'pinyin'|'tone', sub? }]
 *   answer：正解の choices の番号
 *   speakText：読み上げる中国語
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
      const variants = toneVariants(item.pinyinNum, CHOICE_COUNT - 1, rand)
        .filter((p) => p.replace(/\s/g, '') !== item.pinyin.replace(/\s/g, ''));
      const fill = others((it) => it.pinyin).filter((p) => !variants.includes(p));
      wrong = [...variants, ...fill].slice(0, CHOICE_COUNT - 1).map((label) => ({ label, kind: 'pinyin' }));
      break;
    }
    case 'tone': {
      // 1音節の声調：4つの声調から選ぶ（色に頼らず、数字・記号・形を出す）
      prompt = { kind: 'audio', text: item.hanzi };
      const choices = [1, 2, 3, 4].map((t) => ({
        label: `${TONE_LABELS[t].name} ${TONE_LABELS[t].shape}`, kind: 'tone', sub: TONE_LABELS[t].hint, tone: t,
      }));
      return {
        itemId: item.id, skill, prompt, choices, answer: item.tone - 1, speakText: item.hanzi,
      };
    }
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
