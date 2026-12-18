// ============================================================
// タイトル画面
// ============================================================

import { h, zh, confirmDialog, formatTime } from './dom.js';

export function titleScreen(game) {
  const save = game.state;

  const continueBtn = h('button', {
    class: 'btn btn--primary',
    disabled: !save,
    onclick: async () => {
      if (game.leavingTitle) return;
      game.leavingTitle = true;
      try {
        await game.cloudSync?.beforePlay();
        if (game.current!=='title' || !game.state || game.startedFromTitle) return;
        game.startedFromTitle=true;
        enterTower(game);
      } finally {
        game.leavingTitle=false;
      }
    },
  }, 'つづきから');

  const newBtn = h('button', {
    class: save ? 'btn' : 'btn btn--primary',
    onclick: async () => {
      if (game.leavingTitle || game.startedFromTitle) return;
      game.leavingTitle=true;
      try {
        await game.cloudSync?.beforePlay();
        if (game.current!=='title') return;
      } finally {
        game.leavingTitle=false;
      }
      if (game.state || game.loadError) {
        const ok = await confirmDialog(
          'はじめから遊びますか？\n名前を決めて塔に入ると、いまのセーブは上書きされます。\n（残したいときは、先に設定画面で書き出しておけます）',
          { ok: 'はじめから', danger: true },
        );
        if (!ok) return;
      }
      if (game.current!=='title' || game.leavingTitle || game.startedFromTitle) return;
      game.startedFromTitle=true;
      game.go('newgame');
    },
  }, 'はじめから');

  return h('section', { class: 'screen title' },
    h('a', { class: 'back-link', href: '../../' }, '← Portfolio'),

    h('div', { class: 'title__hero' },
      towerArt(save?.player.floor ?? 1),
      h('h1', { class: 'title__name', tabindex: '-1' }, zh('通天塔')),
      h('p', { class: 'title__pinyin', lang: 'zh-Latn' }, 'Tōngtiān Tǎ'),
      h('p', { class: 'title__sub' }, '中国語を学ぶ塔のRPG'),
    ),

    game.loadError && h('p', { class: 'notice notice--error', role: 'alert' },
      game.loadError, h('br'), '自動保存を停止しました。再読み込みをお試しください。',
      game.originalSave != null && '設定から元データを書き出すか、バックアップを読み込めます。'),

    h('div', { class: 'title__menu' },
      save ? continueBtn : null,
      newBtn,
      h('button', { class: 'btn btn--ghost', onclick: () => game.go('settings') }, '設定'),
    ),

    save && h('p', { class: 'title__save' },
      `セーブ：${save.player.name || '名前なし'}・第${save.player.floor}層・最終保存 ${formatTime(save.lastSaved)}`),
    game.cloudSync?.panel,
    game.playtestAccount && h('button', { class: 'btn', onclick: () => game.go('playtest') }, '検証モード'),

    h('p', { class: 'title__ver' }, '第1幕（第1層） 序章〜第8章・後日談'),
  );
}

/** タイトルの塔の絵（10層の塔。下から色が変わる） */
function towerArt(floor) {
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
    // 現在の層だけ明るく
    rect.setAttribute('class', i + 1 === floor ? 'tower__floor tower__floor--open' : 'tower__floor');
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

// タイトルからの再開時だけ表示。保存や野営地への移動処理は変えない。
function enterTower(game) {
  const floor = game.state.player.floor;
  const tower = towerArt(floor);
  // 現在の階に朱の門と灯りを重ねる。
  const gate = document.createElementNS(tower.namespaceURI, 'path');
  gate.setAttribute('transform', 'translate(100 ' + (161 - (floor - 1) * 13) + ')');
  gate.setAttribute('d', 'M-4 0V-5a4 4 0 0 1 8 0V0Z M-8-6h1v3h-1Z M7-6h1v3H7Z');
  gate.setAttribute('fill', '#ffe4a8');
  gate.setAttribute('stroke', '#8a3926');
  gate.setAttribute('stroke-width', '.55');
  tower.append(gate);
  const dialog = h('dialog', { class: 'arrival', 'aria-labelledby': 'arrival-label' },
    h('button', { class: 'arrival__skip', type: 'button' },
      tower,
      h('span', { id: 'arrival-label' }, '第' + floor + '層',
        floor === 1 && zh('甲骨之层')),
      h('span', { class: 'arrival__hint' }, 'スキップ')));
  // SVGの各階の中心を拡大の基点にする。
  tower.style.setProperty('--target', (155.5 - (floor - 1) * 13) / 170 * 100 + '%');
  function finish() {
    if (!dialog.open) return;
    clearTimeout(timer);
    dialog.close();
    dialog.remove();
    game.go('base');
  }
  dialog.addEventListener('click', finish);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  document.body.append(dialog);
  dialog.showModal();
  const timer = setTimeout(finish, matchMedia('(prefers-reduced-motion: reduce)').matches ? 850 : 1800);
}
