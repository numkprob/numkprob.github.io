import { islands, seals, checkCihai } from './games/tongtian/js/systems/cihai.js';

const chapters = ['塔への第一歩','はじめての中国語','音の結界を越えて','甲骨の秘密','青銅の錬成師','殷墟の商人','大切な人','奪われた言葉','饕餮を討つ者','第一層の踏破者'];
const medals = ['銅印','銀印','金印'];
const titles = ['词海の旅人','词海の案内人','八島の航海士'];
export const towerLimit = chapters.length + (islands.length + 1) * medals.length;

// フレンドの旧レベル値とは区別し、共有するのは合計のみ。
const marker = 1000000;
export const shareTower = count => count ? marker + count : 0;
export const sharedTowerCount = value => value === 0 ? 0 :
  value > marker && value <= marker + towerLimit ? value - marker : null;

export function towerProgress(save) {
  const index = save?.story?.chapter ?? 0;
  if (!Number.isInteger(index) || index < 0) throw Error('Invalid chapter');
  const cleared = save?.player?.floor > 1 ? chapters.length : Math.min(index, chapters.length);
  if (save?.cihai !== undefined) checkCihai(save.cihai);
  const { stamps } = seals(save?.cihai?.records ?? {});
  const groups = [
    ['第1幕', chapters.map((title,i) => ({
      label: (i === 0 ? '序章' : i === chapters.length - 1 ? '後日談' : '第' + i + '章') + '　' + title,
      done: i < cleared
    }))],
    ['词海の印章', stamps.flatMap(s => medals.map((medal,i) => ({
      label: s.name + '　' + medal + ' · ' + ['5語','15語','全語'][i], done: s.rank > i
    })))],
    ['特別実績', titles.map((title,i) => ({
      label: title + ' · 全島の' + medals[i], done: stamps.every(s => s.rank > i)
    }))]
  ];
  return { groups, count: groups.reduce((sum,[,rows]) => sum + rows.filter(r => r.done).length, 0) };
}
