// 開場・練習の記録から案内を復元する。案内を見ただけでは新着を消さない。
import { h, toast } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { isOpen, openPlace, PLACES } from '../systems/training.js';
import { isMarketOpen, canPlay } from '../systems/market.js';

const guides = {
  toneFarm: { screen: 'farm', chapter: 2, action: '苏云と種をまく',
    text: '声調ファームが開いたよ。種をまいて、3回正解したら収穫しよう。' },
  glyphForge: { screen: 'forge', chapter: 4, action: '顾墨と一字進める',
    text: '漢字錬成工房が開いた。覚えた字を簡体字まで育てると、筆の材料が手に入るぞ。' },
  market: { screen: 'market', text: '晓阳の店番を手伝おう。注文の品物と数を選んでね。' },
};

export function pendingInvites(s) {
  const { toneFarm: farm, glyphForge: forge, market } = s.minigames;
  const used = {
    toneFarm: farm?.harvests || farm?.plots?.some(p => p.crop) || Object.keys(farm?.classHist ?? {}).length,
    glyphForge: forge?.completed || Object.keys(forge?.forms ?? {}).length ||
      Object.keys(forge?.radicals ?? {}).length || Object.keys(forge?.composed ?? {}).length,
    market: market?.played || market?.served,
  };
  return Object.keys(guides).filter(id => !used[id] &&
    (id === 'market' ? isMarketOpen(s) : isOpen(s, id)));
}

export function enterPlace(game, id, { guided, returnTo } = {}) {
  const s = game.state;
  if (!PLACES[id] || !isOpen(s, id)) return;
  const previous = s.minigames[id];
  const materials = s.inventory.materials;
  // 初回素材と開場時刻を一緒に保存する。途中で失敗したら未訪問のまま。
  if (!previous?.openedAt) {
    s.minigames[id] = structuredClone(previous ?? {});
    s.inventory.materials = { ...materials };
  }
  const starter = openPlace(s, id, Date.now());
  if (!game.save({ retry: true })) {
    if (starter) {
      if (previous) s.minigames[id] = previous;
      else delete s.minigames[id];
      s.inventory.materials = materials;
    }
    toast('保存できませんでした。保存を再試行してください。');
    return;
  }
  if (starter?.yinZhong) toast('苏云から音の種 ×' + starter.yinZhong);
  game.go(guides[id].screen, { guided: guided ?? (starter !== null), returnTo });
}

export function invite(game, id, returnTo = 'base') {
  const guide = guides[id];
  const market = id === 'market';
  const label = market ? (canPlay(game.state, game.data).ok
    ? hasChineseVoice() ? '最初の注文を聞く' : '最初の注文を読む'
    : '店番に必要な語を確認する') : guide.action;
  return h('div', { class: 'travel-call' },
    h('p', {}, guide.text),
    h('button', { class: 'btn btn--primary', onclick: e => {
      e.stopPropagation();
      if (market) game.go('market', { guided: true, returnTo });
      else enterPlace(game, id, { guided: true, returnTo });
    } }, label));
}

export function chapterInvite(game, chapter) {
  const id = pendingInvites(game.state).find(key => guides[key].chapter === chapter.number);
  return id ? invite(game, id) : null;
}

export function campInvites(game) {
  const ids = pendingInvites(game.state);
  if (!ids.length) return null;
  const label = ids.length === 1 ? (PLACES[ids[0]]?.ja ?? '市場の店番') : ids.length + '件';
  return h('details', { class: 'sea-book' }, h('summary', {}, '新着　修行場 › ' + label),
    ids.map(id => invite(game, id)));
}
