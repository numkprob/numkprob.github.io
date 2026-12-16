import { countMastered } from '../../../_shared/srs.js';
import { PLAYABLE, summary } from './progress.js';
import { diagnose } from './netmap.js';

// 指令室に戻ったときの記録。復習で習熟数が下がっても称号は残す。
export function awards(state, incidents, options = {}) {
  const { chapters, plaques, solved } = summary(state, { incidents });
  const maps = Object.values(state.netmap?.latest ?? {});
  const active = maps.some(m => m.repos.some(r => !r.error && !options.ignore?.[`${m.machine}|${r.path}`]));
  const clean = active && diagnose(maps, options).every(d => d.level === 'info');
  const earned = state.awards ??= {};
  return [
    ['first', '新人駅長', '最初の駅を開業', chapters, 1],
    ['field', '現場主任', '実地ミッションに合格', plaques, 1],
    ['cards', '用語案内人', '用語カードを習熟', countMastered(state.glossary), 10],
    ['rescue', '復旧隊長', '事故対応を全問解決', solved, incidents.length],
    ['network', '保線の達人', '対象リポジトリを含む路線網で要対応の診断をゼロにする', Number(clean), 1],
    ['line', '全線指令長', '終章まで全駅を開業', chapters, PLAYABLE.length],
  ].map(([id, title, goal, value, target]) => {
    const fresh = !earned[id] && target > 0 && value >= target;
    if (fresh) earned[id] = true;
    return { id, title, goal, value, target, fresh, done: !!earned[id] };
  });
}
