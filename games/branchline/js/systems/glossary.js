// ============================================================
// 用語カード（設計書 3章）：用語とコマンドを間隔反復で覚える
// 間隔の計算は共通部品（games/_shared/srs.js）に任せ、ここでは「何を問うか」を決める。
//
// 1つの用語に2つのスキルがある：
//   meaning：用語を見て、意味を選ぶ
//   command：したいことを見て、コマンドを選ぶ（コマンドのある用語だけ）
// セーブの形（state.glossary）：{ 用語ID: { meaning: rec, command: rec } }
// ============================================================

import { newRecord } from '../../../_shared/srs.js';

export const SKILLS = {
  meaning: { name: '意味', ask: 'この用語の意味は？' },
  command: { name: 'コマンド', ask: 'どのコマンドを打つ？' },
};

export function skillsOf(term) {
  return term.cmd ? ['meaning', 'command'] : ['meaning'];
}

/**
 * 用語をカードに加える（もうあるものはそのまま）。章をクリアした直後に復習できるよう、最初の期限は今にする。
 * @returns {number} 加わったカード（スキル）の数
 */
export function unlockTerms(glossary, terms, now = Date.now()) {
  let n = 0;
  for (const t of terms) {
    for (const skill of skillsOf(t)) {
      if (glossary[t.id]?.[skill]) continue;
      glossary[t.id] ??= {};
      glossary[t.id][skill] = { ...newRecord(now), due: now };
      n++;
    }
  }
  return n;
}

function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 4択の問題を作る。
 * @returns {{ termId, skill, prompt, ask, choices: string[], answer: number, explain: string }}
 */
export function makeQuestion(term, skill, terms, rand = Math.random) {
  const key = skill === 'command' ? 'cmd' : 'meaning';
  const others = terms.filter((t) => t.id !== term.id && t[key] && t[key] !== term[key]);
  // 同じ章の用語を先に混ぜる（見分けがいのある選択肢にする）
  const near = shuffle(others.filter((t) => t.ch === term.ch), rand);
  const far = shuffle(others.filter((t) => t.ch !== term.ch), rand);
  const wrong = [...new Set([...near, ...far].map((t) => t[key]))].slice(0, 3);
  const choices = shuffle([term[key], ...wrong], rand);
  return {
    termId: term.id,
    skill,
    prompt: skill === 'command' ? term.task : term.term,
    ask: SKILLS[skill].ask,
    choices,
    answer: choices.indexOf(term[key]),
    explain: `${term.term}：${term.meaning}（この会社では「${term.rail}」）${term.cmd ? `　例：${term.cmd}` : ''}`,
  };
}
