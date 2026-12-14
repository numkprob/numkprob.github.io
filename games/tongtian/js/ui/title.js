// ============================================================
// タイトル画面
// ============================================================

import { h, zh, confirmDialog, formatTime } from './dom.js';

export function titleScreen(game) {
  const save = game.state;

  const continueBtn = h('button', {
    class: 'btn btn--primary',
    disabled: !save,
    onclick: () => game.go('base'),
  }, 'つづきから');

  const newBtn = h('button', {
    class: save ? 'btn' : 'btn btn--primary',
    onclick: async () => {
      if (save) {
        const ok = await confirmDialog(
          'はじめから遊びますか？\n名前を決めて塔に入ると、いまのセーブは上書きされます。\n（残したいときは、先に設定画面で書き出しておけます）',
          { ok: 'はじめから', danger: true },
        );
        if (!ok) return;
      }
      game.go('newgame');
    },
  }, 'はじめから');

  return h('section', { class: 'screen title' },
    h('a', { class: 'back-link', href: '../../' }, '← Portfolio'),

    h('div', { class: 'title__hero' },
      towerArt(),
      h('h1', { class: 'title__name', tabindex: '-1' }, zh('通天塔')),
      h('p', { class: 'title__pinyin', lang: 'zh-Latn' }, 'Tōngtiān Tǎ'),
      h('p', { class: 'title__sub' }, '中国語を学ぶ塔のRPG'),
    ),

    game.loadError && h('p', { class: 'notice notice--error', role: 'alert' },
      game.loadError, h('br'), '読めなかったデータは消さずに別の場所へ残してあります。'),

    h('div', { class: 'title__menu' },
      save ? continueBtn : null,
      newBtn,
      h('button', { class: 'btn btn--ghost', onclick: () => game.go('settings') }, '設定'),
    ),

    save && h('p', { class: 'title__save' },
      `セーブ：${save.player.name || '名前なし'}・第${save.player.floor}層・最終保存 ${formatTime(save.lastSaved)}`),

    h('p', { class: 'title__ver' }, '第1層 制作中 / 序章〜第8章・後日談'),
  );
}

/** タイトルの塔の絵（10層の塔。下から色が変わる） */
function towerArt() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 200 170');
  svg.setAttribute('class', 'title__tower');
  svg.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 10; i++) {
    const w = 130 - i * 12;
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', String(100 - w / 2));
    rect.setAttribute('y', String(150 - i * 13));
    rect.setAttribute('width', String(w));
    rect.setAttribute('height', '11');
    rect.setAttribute('rx', '1');
    // 第1層だけ明るく（今遊べる層）
    rect.setAttribute('class', i === 0 ? 'tower__floor tower__floor--open' : 'tower__floor');
    rect.style.setProperty('--i', String(i));
    svg.append(rect);
  }
  const spire = document.createElementNS(ns, 'line');
  spire.setAttribute('x1', '100'); spire.setAttribute('x2', '100');
  spire.setAttribute('y1', '10'); spire.setAttribute('y2', '33');
  spire.setAttribute('class', 'tower__spire');
  svg.append(spire);
  return svg;
}
