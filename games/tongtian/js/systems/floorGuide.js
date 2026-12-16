import { itemStatus } from './dex.js';

// 設計書 §3 の学習目標。HSKの公式語数や収録済み語数とは別に管理する。
export const FLOOR_GOALS = [
  ['甲骨之层', '殷', 500, '2級', 'ピンイン・声調・基本文型。自己紹介や買い物の第一歩。'],
  ['百家之层', '周〜春秋戦国', 1000, '3級前半', '了・过・着、比較、ものを数える量詞。'],
  ['同文之层', '秦', 1500, '3級', '簡体字の規則、把・被の構文、補語。'],
  ['丝路之层', '漢', 2000, '4級前半', '旅行や買い物の会話、移動の方向を表す補語。'],
  ['赤壁之层', '三国', 2500, '4級', '接続詞と複文、成語の入門。'],
  ['长安之层', '隋唐', 3000, '5級前半', '漢詩に触れ、ニュースの聞き取りに挑戦。'],
  ['汴京之层', '宋', 3500, '5級', '書き言葉と説明文の読解。'],
  ['大都之层', '元', 4000, '5級後半', '意見を伝える練習と長い会話の聞き取り。'],
  ['紫禁之层', '明', 4500, '6級前半', '長文の読解と速読。'],
  ['通天之顶', '清〜頂上', 5000, '6級', '成語と書き言葉の総仕上げ。文章の要約。'],
].map(([name, era, words, exam, topic], i) => ({ floor: i + 1, name, era, words, exam, topic }));

// HSK日本実施委員会 https://www.hskj.jp/hsk3_index/ （2026-12-15確認）
export const HSK_WORDS = [300, 500, 1000, 2000, 3600, 5400];

export function floorStats(state, data) {
  const stats = { word: 0, hanzi: 0, syllable: 0, grammar: 0, learned: 0, mastered: 0 };
  for (const item of data.items.values()) {
    stats[item.kind]++;
    if (item.kind !== 'word') continue;
    const status = itemStatus(state, item);
    if (status.learned) stats.learned++;
    if (status.mastered) stats.mastered++;
  }
  return stats;
}
