// ============================================================
// 仲間と親密度（設計書 4.3・5.4）
// ============================================================

/**
 * 仲間と登場人物の表示用の情報。
 * avatar・color：顔の絵が出せないときの代わり（色つきの丸に1字）
 * voice：人物の声（core/audio.js の speak に渡す）。zh・ja ごとに
 *   gender（m＝男性・f＝女性）、prefer（優先する声の名前の一部。Edge の声）、pitch（高さ）、rate（速さの倍率）
 */
export const CHARACTERS = {
  xiaoyang: {
    name: '林晓阳', pinyin: 'Lín Xiǎoyáng', reading: 'リン・シャオヤン', avatar: '阳', color: '#d9653b', companion: true,
    voice: { zh: { gender: 'm', prefer: ['Yunxi', 'Yunjian', 'Kangkang'], pitch: 1.05, rate: 1.05 }, ja: { gender: 'm', prefer: ['Keita', 'Naoki', 'Ichiro'], pitch: 1.05 } },
  },
  suyun: {
    name: '苏云', pinyin: 'Sū Yún', reading: 'スー・ユン', avatar: '云', color: '#4f8fb3', companion: true,
    voice: { zh: { gender: 'm', prefer: ['Yunyang', 'Yunxi'], pitch: 1.0, rate: 0.95 }, ja: { gender: 'm', prefer: ['Naoki', 'Keita'], pitch: 1.0, rate: 0.95 } },
  },
  gumo: {
    name: '顾墨', pinyin: 'Gù Mò', reading: 'グー・モー', avatar: '墨', color: '#5f9c6a', companion: true,
    voice: { zh: { gender: 'm', prefer: ['Yunjian', 'Yunyang'], pitch: 0.9, rate: 0.95 }, ja: { gender: 'm', prefer: ['Daichi', 'Keita'], pitch: 0.9, rate: 0.95 } },
  },
  bai: {
    name: '白先生', pinyin: 'Bái xiānsheng', reading: 'バイ先生', avatar: '白', color: '#c9b98f', companion: false,
    voice: { zh: { gender: 'f', prefer: ['Xiaoyi', 'Xiaoxiao'], pitch: 1.0 }, ja: { gender: 'f', prefer: ['Nanami', 'Shiori', 'Ayumi', 'Haruka'], pitch: 1.0 } },
  },
};

/** 仲間の属性（五行。設計書 5.4） */
export const ELEMENT_OF = { xiaoyang: 'fire', suyun: 'water', gumo: 'wood' };

/** 仲間が加わる条件（物語のフラグ）。晓阳は序章のあと、苏云は第2章、顾墨は第4章（仮のフラグ名） */
const JOIN_FLAG = { xiaoyang: 'chapter0Done', suyun: 'suyunJoined', gumo: 'gumoJoined' };

export const isJoined = (state, id) => !!state.story.flags[JOIN_FLAG[id]];

/** 仲間になっている人（加わった順） */
export const joinedCompanions = (state) => Object.keys(JOIN_FLAG).filter((id) => isJoined(state, id));

/** 親密度 Lv1〜10 に必要な累計（仮。調整してよい） */
export const AFFINITY_LEVELS = [0, 10, 25, 45, 70, 100, 140, 190, 250, 320];

export function levelOf(affinity) {
  let lv = 1;
  AFFINITY_LEVELS.forEach((need, i) => { if (affinity >= need) lv = i + 1; });
  return lv;
}

/** 次の Lv までに必要な残り（Lv10 なら null） */
export function toNextLevel(affinity) {
  const lv = levelOf(affinity);
  return lv >= AFFINITY_LEVELS.length ? null : AFFINITY_LEVELS[lv] - affinity;
}

/**
 * 親密度を足す（仲間でない人物には何もしない）。
 * 戻り値：{ level, leveledUp } または null
 */
export function addAffinity(state, id, amount) {
  if (!CHARACTERS[id]?.companion || !amount) return null;
  const c = (state.companions[id] ??= { affinity: 0, level: 1 });
  const before = c.level;
  c.affinity += amount;
  c.level = levelOf(c.affinity);
  return { level: c.level, leveledUp: c.level > before };
}
