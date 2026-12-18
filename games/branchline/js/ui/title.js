// ============================================================
// タイトル画面
// つづきから（セーブがあるとき）／はじめから／設定
// ============================================================

import { h, confirmDialog, formatDateTime } from './dom.js';
import { titleRailmap } from './icons.js';
import { startNewGame } from '../core/state.js';

export function titleScreen(game) {
  const s = game.state;

  const startNew = async () => {
    if (s) {
      const ok = await confirmDialog({
        title: 'はじめからにしますか？',
        body: `今のセーブ（社員番号 ${s.player.staffNo}）は消えて、元に戻せません。残したいときは、先に「設定」でセーブを書き出してください。`,
        ok: 'はじめから', danger: true,
      });
      if (!ok) return;
    }
    game.state = startNewGame();
    game.save();
    game.applySettings();
    game.enterHQ();
  };

  return h('section', { class: 'screen title' },
    h('div', { class: 'title__map' }, titleRailmap()),

    h('header', { class: 'title__head' },
      h('p', { class: 'title__kicker' }, 'Git と GitHub を学ぶ路線図のゲーム'),
      h('h1', { class: 'title__name', tabindex: '-1' }, 'Branch Line'),
      h('p', { class: 'title__ja' }, '分岐線'),
    ),

    game.loadError && h('p', { class: 'notice notice--error', role: 'alert' },
      game.loadError,
      h('br'),
      '読めなかったデータは消さずに別の場所（branchline.save.broken）に残してあります。'),

    h('div', { class: 'title__actions' },
      s && h('button', { type: 'button', class: 'btn btn--primary btn--wide', onclick: () => game.enterHQ() },
        h('span', { class: 'btn__main' }, 'つづきから'),
        h('span', { class: 'btn__sub' }, `社員番号 ${s.player.staffNo}・最後の出勤 ${formatDateTime(s.player.lastVisit)}`)),
      h('button', { type: 'button', class: `btn ${s ? 'btn--ghost' : 'btn--primary'} btn--wide`, onclick: startNew },
        h('span', { class: 'btn__main' }, 'はじめから'),
        !s && h('span', { class: 'btn__sub' }, '新人の運行設計士として入社する')),
      h('button', { type: 'button', class: 'btn btn--ghost btn--wide', onclick: () => game.go('settings') },
        h('span', { class: 'btn__main' }, '設定')),
      game.testStore && h('button', { type: 'button', class: 'btn btn--ghost btn--wide',
        onclick: () => game.go('playtest') }, h('span', { class: 'btn__main' }, '検証モード')),
    ),

    h('footer', { class: 'title__foot' },
      h('a', { class: 'link-back', href: '../../' }, '← ポートフォリオへ'),
      h('span', { class: 'title__ver' }, '全11章（0章〜終章）'),
    ),
  );
}
