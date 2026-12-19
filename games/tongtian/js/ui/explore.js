import { invite, pendingInvites } from './invitations.js';
import { seaRoute } from '../systems/seaRoute.js';
import { encounterArt, puzzlePromptLabel, puzzleChoiceArt } from './encounterArt.js';
import { createTerrain } from './terrain.js';
import { itemIcon } from './itemArt.js';
// ============================================================
// 探索の画面（2D のマス目の地図。設計書 5.5）
// WASD・矢印キー（スマホは仮想スティック）で上下左右に歩く。地図は <canvas> に描く。
// 計算は systems/explore.js。敵にぶつかると戦闘（ui/battle.js）へ。
// ============================================================

import { h, zh, ruby, toast, playButton, reducedMotion } from './dom.js';
import { hasChineseVoice, speak } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { shuffle } from '../core/pinyin.js';
import { makeQuestion, shuffledEntries } from '../systems/quiz.js';
import { answerPractice, learnedItems } from '../systems/learning.js';
import { partyMaxHp, pickBattleItem } from '../systems/battle.js';
import { evaluateSeal, evaluateAll } from '../systems/seals.js';
import { CHARACTERS, joinedCompanions } from '../systems/companions.js';
import {
  ensureExplore, step, tileAt, objectAt, roomAt, isRevealed, width, height, facing,
  openChest, seeEvent, openSeal, solvePuzzle, travel, leave, isPresent,
} from '../systems/explore.js';
import { questionView } from './quizview.js';
import { monster, monsterImage } from './monsters.js';
import { TEA_LIMIT } from '../systems/rewards.js';
import { SLOTS, goodsOf, canBuy, buy, equip } from '../systems/equipment.js';
import { explorationFlags, explorationGuide, currentChapter, ensureThreads } from '../systems/chat.js';
import { faceIcon } from './portraits.js';
import { playerLevel } from '../systems/level.js';
import { RINNE_BOSS, MODS, isUnlocked, rinneOf, nextRound, wuFor, wuMult } from '../systems/rinne.js';

// 地図の上のものの印と名前（凡例にも使う）
const TYPES = {
  battle: { mark: '敌', ja: '敵' },
  chest: { mark: '宝', ja: '宝箱' },
  rest: { mark: '火', ja: '焚き火' },
  event: { mark: '言', ja: '出来事' },
  seal: { mark: '封', ja: '封印の扉' },
  exit: { mark: '梯', ja: '上への階段' },
  puzzle: { mark: '谜', ja: '謎解き' },
  shop: { mark: '店', ja: '屋台' },
};
const TILE = 40;       // 1マスの大きさ（画面上の px）
const S = TILE / 32;   // 人や物は 32px の大きさで描いて、拡大する
const MOVE_MS = 130;   // 1マス歩くのにかかる時間
const KEYS = {
  w: 'up', ArrowUp: 'up', s: 'down', ArrowDown: 'down', a: 'left', ArrowLeft: 'left', d: 'right', ArrowRight: 'right',
  W: 'up', S: 'down', A: 'left', D: 'right',
};

export function exploreScreen(game, params = {}) {
  const s = game.state;
  const data = game.data;
  const root = h('section', { class: 'screen explore' });

  const top = h('div', { class: 'screen__top' },
    h('button', { class: 'btn btn--ghost btn--small', onclick: () => { leave(s); game.save(); game.go('base'); } }, '← 野営地へ'));

  // 序章を終えるまでは探索できない（晓阳が仲間になってから）
  if ((s.story.chapter ?? 0) < 1) {
    root.append(top,
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('探索'), ' ', h('small', {}, 'マップと戦闘')),
      h('div', { class: 'card-panel empty' },
        h('p', { class: 'empty__big' }, 'まだ塔の奥へは進めない'),
        h('p', {}, '物語（第1幕 序章）を進め、仲間と合流してから探索しよう。'),
        h('div', { class: 'form__actions' },
          h('button', { class: 'btn btn--primary', onclick: () => game.go('chat') }, '传音へ'))));
    return root;
  }

  const area = data.areas.get(s.explore.area) ?? data.areas.get(data.firstArea);
  ensureExplore(s, area);
  const ex = s.explore;
  const audio = hasChineseVoice();
  const maxHp = partyMaxHp(playerLevel(s));
  const sealCtx = { items: data.items, skills: data.skills, audio };
  const pool = () => ({ learned: learnedItems(s, data.items), all: [...data.items.values()] });
  const follower = joinedCompanions(s)[0] ?? null; // 後ろをついてくる仲間
  const alive = () => game.current === 'explore' && root.isConnected;

  // ---------------- 部品 ----------------
  const canvas = h('canvas', { class: 'tmap__canvas', role: 'img', 'aria-label': `${area.name}の地図` });
  const rematch = h('button', {
    class: 'btn tmap__rematch', hidden: true,
    onclick: () => {
      const foe = clearedHere();
      if (foe && canMove() && anim.t === 1) showObject(foe);
    },
  });
  const mapBox = h('div', { class: 'tmap' }, canvas, rematch);
  const hud = h('div', { class: 'xhud' });
  const panel = h('div', { class: 'room card-panel', 'aria-live': 'polite' });
  const { pad, resetStick } = dpad();
  const location = h('small', { title: area.chapter });
  function updateLocation() {
    const room = roomAt(area, ex.pos.x, ex.pos.y);
    location.textContent = area.name + ' ｜ ' + (room?.name ?? '通路');
    canvas.setAttribute('aria-label', location.textContent + ' の地図');
  }
  updateLocation();

  root.append(top,
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('探索'), ' ', location),
    hud,
    h('div', { class: 'xwrap xwrap--map' },
      h('div', { class: 'tmap__col' }, mapBox,
        h('div', { class: 'tmap__under' }, pad,
          h('p', { class: 'map__legend' },
            h('span', { class: 'tmap__keys' }, 'WASD・矢印キーで歩く'),
            Object.values(TYPES).map((t) => h('span', {}, zh(t.mark), t.ja))))),
      panel));

  // ---------------- 体力など ----------------
  const drawHud = () => {
    const hp = ex.hp ?? maxHp;
    hud.replaceChildren(
      h('span', {}, `体力 ${hp} / ${maxHp}`),
      h('div', { class: 'hpbar', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(maxHp), 'aria-valuenow': String(hp) },
        h('span', { style: `width:${(hp / maxHp) * 100}%` })),
      h('span', {}, itemIcon('tea'), zh('热茶'), ` ×${s.inventory.items.tea ?? 0}`),
      h('span', {}, itemIcon('coins'), zh('铜钱'), ` ${s.inventory.coins}`),
    );
  };

  // ============================================================
  // 地図を描く
  // ============================================================
  const g = canvas.getContext('2d');
  let view = { w: 0, h: 0 };
  // 歩く動き：from から pos へ、t（0〜1）
  const anim = { from: { ...ex.pos }, t: 1, start: 0, trail: { ...ex.pos }, trailFrom: { ...ex.pos }, bumpAt: 0, flashAt: 0 };

  const resize = () => {
    const w = Math.min(mapBox.clientWidth || 600, width(area) * TILE + 2 * TILE);
    // スマホでは移動ボタンを地図に重ねる。
    const tall = window.innerWidth < 640 ? Math.max(7 * TILE, window.innerHeight - 230) : Math.max(9 * TILE, window.innerHeight - 330);
    const hh = Math.min(13 * TILE, height(area) * TILE + TILE, tall);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${hh}px`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = { w, h: hh };
  };

  const terrain = createTerrain(area, TILE);
  function drawTile(x, y, px, py, lit) {
    if (tileAt(area, x, y) === ' ' || !isRevealed(s, area, x, y)) return;
    terrain.draw(g, x, y, px, py);
    if (!lit) {
      // 覚えているだけの所は暗く
      g.fillStyle = 'rgba(8,6,5,.55)';
      g.fillRect(px, py, TILE, TILE);
    }
  }

  function glyph(text, px, py, color, size = 15) {
    g.fillStyle = color;
    g.font = `700 ${size}px "Noto Sans SC", "Microsoft YaHei", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, px + 16, py + 17);
  }

  function drawObject(o, x, y, now) {
    g.save();
    g.translate(x, y);
    g.scale(S, S);
    drawObjectAt(o, now);
    g.restore();
  }

  // 32×32 の中に描く
  function drawObjectAt(o, now) {
    const px = 0;
    const py = 0;
    const T = 32;
    const cx = 16;
    const cy = 16;
    const bob = reducedMotion() ? 0 : Math.sin(now / 300 + o.x) * 1.5;
    if (o.type === 'battle') {
      const enemy = data.enemies.get(o.enemy);
      const done = ex.cleared[o.id];
      const img = enemy && monsterImage(enemy.id, enemy.name);
      g.globalAlpha = done ? 0.3 : 1;
      if (img) {
        // 敵の姿（中ボスは少し大きく）。足もとに赤い輪
        const size = enemy.boss ? 40 : 32;
        if (!done) {
          // 暗い床でも見えるよう、後ろをほんのり照らす
          const glow = g.createRadialGradient(cx, T - size / 2, 2, cx, T - size / 2, size / 1.6);
          glow.addColorStop(0, 'rgba(255,170,130,.38)');
          glow.addColorStop(1, 'rgba(255,170,130,0)');
          g.fillStyle = glow;
          g.fillRect(cx - size, T - size * 1.2, size * 2, size * 1.3);
          g.strokeStyle = 'rgba(224,102,79,.75)';
          g.lineWidth = 1.5;
          g.beginPath(); g.ellipse(cx, T - 4, size / 2.6, 3.5, 0, 0, Math.PI * 2); g.stroke();
        }
        if (done) g.filter = 'grayscale(1)';
        g.drawImage(img, cx - size / 2, T - size - 1 + bob, size, size);
        g.filter = 'none';
      } else {
        g.fillStyle = done ? '#4a4040' : '#7d2a22';
        g.beginPath(); g.arc(cx, cy + bob, 12, 0, Math.PI * 2); g.fill();
        g.strokeStyle = done ? '#776' : '#e0664f';
        g.lineWidth = 2; g.stroke();
        glyph(enemy?.name?.[0] ?? '敌', px, py + bob, '#f4e2c8', 14);
      }
      g.globalAlpha = 1;
    } else if (o.type === 'chest') {
      const open = ex.taken[o.id];
      g.fillStyle = '#6b4a2e';
      g.fillRect(px + 6, py + 12, T - 12, T - 18);
      g.fillStyle = open ? '#2a1e14' : '#83603d';
      g.fillRect(px + 6, py + (open ? 8 : 9), T - 12, open ? 5 : 8);
      g.fillStyle = '#d9b25f';
      g.fillRect(cx - 2, py + 14, 4, 5);
    } else if (o.type === 'rest') {
      const f = reducedMotion() ? 1 : 1 + Math.sin(now / 120) * 0.12;
      g.fillStyle = '#4a3326';
      g.fillRect(px + 7, py + 22, T - 14, 4);
      g.fillStyle = '#ff8a3d';
      g.beginPath(); g.moveTo(cx - 8, py + 23); g.quadraticCurveTo(cx, py + 23 - 18 * f, cx + 8, py + 23); g.fill();
      g.fillStyle = '#ffd36b';
      g.beginPath(); g.moveTo(cx - 4, py + 23); g.quadraticCurveTo(cx, py + 23 - 10 * f, cx + 4, py + 23); g.fill();
    } else if (o.type === 'seal') {
      if (ex.opened[o.id]) {
        g.strokeStyle = 'rgba(95,156,138,.5)';
        g.lineWidth = 2;
        g.strokeRect(px + 5, py + 5, T - 10, T - 10);
      } else {
        g.fillStyle = '#5d554c';
        g.fillRect(px + 2, py + 1, T - 4, T - 2);
        g.strokeStyle = reducedMotion() ? '#5f9c8a' : `rgba(95,156,138,${0.55 + Math.sin(now / 400) * 0.35})`;
        g.lineWidth = 2;
        g.strokeRect(px + 3, py + 2, T - 6, T - 4);
        glyph('封', px, py, '#bfe0d4', 15);
      }
    } else if (o.type === 'event') {
      const seen = ex.seen[o.id];
      g.globalAlpha = seen ? 0.45 : 1;
      g.fillStyle = 'rgba(95,156,138,.25)';
      g.beginPath(); g.arc(cx, cy, 11 + (seen || reducedMotion() ? 0 : Math.sin(now / 250) * 2), 0, Math.PI * 2); g.fill();
      glyph('言', px, py, '#9fd3c2', 14);
      g.globalAlpha = 1;
    } else if (o.type === 'shop') {
      // 屋台：布の日よけと台
      g.fillStyle = '#5a3b26';
      g.fillRect(px + 5, py + 18, T - 10, 10);
      g.fillStyle = '#8a5a34';
      g.fillRect(px + 4, py + 16, T - 8, 4);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i % 2 ? '#e8d8b8' : '#b8402e';
        g.fillRect(px + 3 + i * 6.5, py + 4, 6.5, 8);
      }
      g.fillStyle = '#3a2a1e';
      g.fillRect(px + 5, py + 12, 2, 6); g.fillRect(px + T - 7, py + 12, 2, 6);
      g.fillStyle = '#d9b25f';
      g.beginPath(); g.arc(cx - 4, py + 15, 2.5, 0, Math.PI * 2); g.arc(cx + 4, py + 15, 2.5, 0, Math.PI * 2); g.fill();
    } else if (o.type === 'puzzle') {
      // 字の刻まれた骨の看板
      const done = ex.solved?.[o.id];
      g.fillStyle = '#d8cbb0';
      g.beginPath(); g.ellipse(cx, cy, 13, 10, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = done ? '#5f9c8a' : reducedMotion() ? '#c9a24a' : `rgba(201,162,74,${0.6 + Math.sin(now / 350) * 0.35})`;
      g.lineWidth = 2; g.stroke();
      glyph(done ? '解' : '谜', px, py, '#4a3a28', 13);
    } else if (o.type === 'exit') {
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i % 2 ? '#6d6259' : '#857a6f';
        g.fillRect(px + 4 + i * 2, py + 6 + i * 6, T - 8 - i * 4, 6);
      }
    }
  }

  /** 人（プレイヤーと仲間）。face：向き */
  function drawPerson(x, y, face, body, hair) {
    g.save();
    g.translate(x, y);
    g.scale(S, S);
    drawPersonAt(face, body, hair);
    g.restore();
  }

  function drawPersonAt(face, body, hair) {
    const cx = 16;
    // 影
    g.fillStyle = 'rgba(0,0,0,.4)';
    g.beginPath(); g.ellipse(cx, 28, 9, 3.5, 0, 0, Math.PI * 2); g.fill();
    // 体（明るい縁取りで、暗い床でも見えるように）
    g.strokeStyle = 'rgba(255,240,220,.55)';
    g.lineWidth = 1.5;
    g.fillStyle = body;
    g.beginPath(); g.moveTo(cx - 9, 27); g.quadraticCurveTo(cx, 8, cx + 9, 27); g.closePath(); g.fill(); g.stroke();
    // 頭
    g.fillStyle = '#f7dfca';
    g.beginPath(); g.arc(cx, 11, 7.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = hair;
    g.beginPath();
    if (face === 'up') g.arc(cx, 11, 7.5, 0, Math.PI * 2);
    else { g.arc(cx, 10, 7.5, Math.PI, Math.PI * 2); g.rect(cx - 7.5, 9, 15, 2); }
    g.fill();
    // 髪のつや
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, 10, 5, Math.PI * 1.15, Math.PI * 1.6); g.stroke();
    if (face !== 'up') {
      g.fillStyle = '#1b1414';
      const off = face === 'left' ? -2.5 : face === 'right' ? 2.5 : 0;
      if (face !== 'right') g.fillRect(cx - 4 + off, 12, 2, 3);
      if (face !== 'left') g.fillRect(cx + 2 + off, 12, 2, 3);
    }
  }

  const ease = (t) => 1 - (1 - t) * (1 - t);

  function draw(now) {
    const t = anim.t >= 1 ? 1 : ease(anim.t);
    const px = anim.from.x + (ex.pos.x - anim.from.x) * t;
    const py = anim.from.y + (ex.pos.y - anim.from.y) * t;
    const tx = anim.trailFrom.x + (anim.trail.x - anim.trailFrom.x) * t;
    const ty = anim.trailFrom.y + (anim.trail.y - anim.trailFrom.y) * t;
    // カメラ：プレイヤーを真ん中に（地図の端では止める）
    const mw = width(area) * TILE;
    const mh = height(area) * TILE;
    let camX = px * TILE + TILE / 2 - view.w / 2;
    let camY = py * TILE + TILE / 2 - view.h / 2;
    camX = mw <= view.w ? (mw - view.w) / 2 : Math.max(0, Math.min(mw - view.w, camX));
    camY = mh <= view.h ? (mh - view.h) / 2 : Math.max(0, Math.min(mh - view.h, camY));
    // ぶつかったときの小さな揺れ
    const since = now - anim.bumpAt;
    const shake = since < 120 && !reducedMotion() ? Math.sin(since / 12) * 2 : 0;

    g.fillStyle = terrain.dark;
    g.fillRect(0, 0, view.w, view.h);
    const x0 = Math.floor(camX / TILE);
    const y0 = Math.floor(camY / TILE);
    const here = roomAt(area, ex.pos.x, ex.pos.y);
    for (let y = y0; y <= y0 + Math.ceil(view.h / TILE) + 1; y++) {
      for (let x = x0; x <= x0 + Math.ceil(view.w / TILE) + 1; x++) {
        const sx = x * TILE - camX + shake;
        const sy = y * TILE - camY;
        const near = Math.abs(x - ex.pos.x) <= 3 && Math.abs(y - ex.pos.y) <= 3;
        const inRoom = here && x >= here.x - 1 && x <= here.x + here.w && y >= here.y - 1 && y <= here.y + here.h;
        drawTile(x, y, sx, sy, near || inRoom);
      }
    }
    for (const o of area.objects) {
      if (!isRevealed(s, area, o.x, o.y) || !isPresent(s, o)) continue;
      drawObject(o, o.x * TILE - camX + shake, o.y * TILE - camY, now);
    }
    if (follower && (tx !== px || ty !== py)) {
      drawPerson(tx * TILE - camX + shake, ty * TILE - camY, ex.face, CHARACTERS[follower]?.color ?? '#d9653b', '#1f1c24');
    }
    drawPerson(px * TILE - camX + shake, py * TILE - camY, ex.face, '#5f9c8a', '#2b2626');
    // 光（周りだけ明るく）
    const grad = g.createRadialGradient(px * TILE - camX + TILE / 2, py * TILE - camY + TILE / 2, TILE * 2, px * TILE - camX + TILE / 2, py * TILE - camY + TILE / 2, TILE * 7);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = grad;
    g.fillRect(0, 0, view.w, view.h);
    // 敵にぶつかったときの白い光
    const fl = now - anim.flashAt;
    if (fl < 400) {
      g.fillStyle = `rgba(255,240,220,${0.7 * (1 - fl / 400)})`;
      g.fillRect(0, 0, view.w, view.h);
    }
  }

  // 描きつづける（炎のゆらぎ・歩く動き）
  const loop = (now) => {
    if (!alive()) { cleanup(); return; }
    // 動きの途中の位置（歩き終わりはタイマーで決める。画面が隠れていて描けないときも歩けるように）
    if (anim.t < 1) anim.t = Math.max(0, Math.min(0.999, (performance.now() - anim.start) / MOVE_MS));
    draw(now);
    requestAnimationFrame(loop);
  };

  // ============================================================
  // 歩く
  // ============================================================
  let held = null;     // 押しっぱなしの向き
  let busy = false;    // 問題を解いている間などは歩けない
  let pendingObj = null;
  let stepId = 0;
  const queued = [];   // 歩いている途中に押された向き（歩き終わったら順に進む。3つまで）

  function canMove() {
    return alive() && !busy && !document.hidden && !document.querySelector('dialog[open]')
      && !(panelMode === 'object' && window.innerWidth < 640);
  }

  function stopMoving() {
    resetStick();
    held = null;
    queued.length = 0;
  }

  function tryMove(dir) {
    if (!canMove()) { stopMoving(); return; }
    if (anim.t < 1) { if (queued.length < 3) queued.push(dir); return; }
    const before = { ...ex.pos };
    const r = step(s, area, dir);
    if (r.result === 'wall') { bump(); return; }
    if (r.result === 'encounter') { encounter(r.obj); return; }
    if (r.result === 'bump') { bump(); queued.length = 0; showObject(r.obj); game.save(); return; }
    // 歩いた
    rematch.hidden = true;
    anim.trailFrom = { ...anim.trail };
    anim.trail = before;
    anim.from = before;
    anim.start = performance.now();
    anim.t = 0;
    pendingObj = r;
    const id = ++stepId;
    setTimeout(() => {
      if (id !== stepId || !alive()) return;
      anim.t = 1;
      afterStep();
    }, reducedMotion() ? 0 : MOVE_MS);
    sfx('step');
  }

  function afterStep() {
    const r = pendingObj;
    pendingObj = null;
    if (r) {
      updateLocation();
      game.save();
      if (r.obj && (r.obj.type === 'event' || r.obj.type === 'exit')) showObject(r.obj);
      else if (r.newRoom || !r.room || panelMode !== 'room') showRoom();
      else updateRematch();
    }
    const nextDir = queued.shift() ?? held;
    if (nextDir && !busy) tryMove(nextDir);
  }

  function bump() {
    anim.bumpAt = performance.now();
    sfx('bump');
  }

  function encounter(obj) {
    if (!ex.cleared[obj.id] && needsStory(obj)) return;
    // 挑む条件（饕餮など）：そろうまで戦えない。足りないものを見せる
    if (obj.require && !ex.cleared[obj.id]) {
      const ev = evaluateAll(s, obj.require, sealCtx);
      if (!ev.ok) {
        stopMoving();
        bump();
        showGate(obj, ev);
        return;
      }
    }
    busy = true;
    stopMoving();
    anim.flashAt = performance.now();
    sfx('encounter');
    game.save();
    setTimeout(() => { if (alive()) game.go('battle', { roomId: obj.id }); }, reducedMotion() ? 0 : 420);
  }

  // キーボード
  const onKey = (e) => {
    if (!alive()) { cleanup(); return; }
    const target = e.target instanceof Element ? e.target : document.body;
    if (target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
    const dir = KEYS[e.key];
    if (dir) {
      e.preventDefault();
      if (e.repeat) return;
      resetStick();
      held = dir;
      tryMove(dir);
      return;
    }
    // Enter・スペース：向いている先のもの・足もとのものを調べる（ボタンの上では押したボタンが優先）
    if ((e.key === 'Enter' || e.key === ' ') && !target.closest('button')) {
      const f = facing(s);
      const o = clearedHere() ?? objectAt(area, f.x, f.y, s) ?? objectAt(area, ex.pos.x, ex.pos.y, s);
      if (o) { e.preventDefault(); showObject(o); }
    }
  };
  const onKeyUp = (e) => { if (KEYS[e.key] === held) held = null; };

  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', stopMoving);
  window.addEventListener('pagehide', stopMoving);
  document.addEventListener('visibilitychange', stopMoving);
  const ro = new ResizeObserver(() => resize());
  ro.observe(mapBox);
  function cleanup() {
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKeyUp);
    stopMoving();
    window.removeEventListener('blur', stopMoving);
    window.removeEventListener('pagehide', stopMoving);
    document.removeEventListener('visibilitychange', stopMoving);
    ro.disconnect();
  }

  // 仮想スティック。移動中は次の一歩に最新の向きだけを使う。
  function dpad() {
    const btn = (dir, label, arrow) => {
      const b = h('button', { class: `dpad__btn dpad__btn--${dir}`, 'aria-label': label, 'data-sfx': 'none' }, arrow);

      b.addEventListener('click', (e) => { if (e.detail === 0) tryMove(dir); }); // キーボードで押したとき
      return b;
    };
    const knob = h('span', { class: 'dpad__knob', 'aria-hidden': 'true' });
    const stick = h('div', { class: 'dpad', role: 'group', 'aria-label': '移動' },
      btn('up', '上へ', '▲'), btn('left', '左へ', '◀'), btn('right', '右へ', '▶'), btn('down', '下へ', '▼'), knob);
    let active = null;
    function steer(e) {
      if (active !== e.pointerId) return;
      if (!canMove()) { stopMoving(); return; }
      const box = stick.getBoundingClientRect();
      const x = e.clientX - box.left - box.width / 2;
      const y = e.clientY - box.top - box.height / 2;
      const distance = Math.hypot(x, y);
      const radius = (box.width - knob.offsetWidth) / 2;
      const scale = radius / Math.max(radius, distance, 1);
      knob.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
      const dir = distance < 17 ? null
        : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
      stick.dataset.dir = dir ?? '';
      if (dir === held) return;
      held = dir;
      if (dir && anim.t >= 1) tryMove(dir);
    }
    function resetStick() {
      if (active === null) return;
      const id = active;
      active = held = null;
      stick.dataset.dir = '';
      knob.style.transform = '';
      if (stick.hasPointerCapture(id)) stick.releasePointerCapture(id);
    }
    stick.addEventListener('contextmenu', e => e.preventDefault());
    stick.addEventListener('pointerdown', e => {
      if (active !== null || e.button !== 0 || !canMove()) return;
      e.preventDefault();
      stopMoving();
      active = e.pointerId;
      stick.setPointerCapture(active);
      steer(e);
    });
    stick.addEventListener('pointermove', steer);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      stick.addEventListener(type, e => {
        if (e.pointerId !== active) return;
        resetStick();
      });
    }
    return { pad: stick, resetStick };
  }

  // ============================================================
  // 右（スマホでは下）の欄
  // ============================================================
  let panelMode = 'room';

  const chapter = currentChapter(s, data);
  if (chapter) ensureThreads(s, chapter);
  const storyFlags = explorationFlags(data);
  const notice = h('div', { class: 'explore-notice', 'aria-live': 'polite' });
  top.append(notice);

  function guideButton(guide, primary = false) {
    const name = CHARACTERS[guide.id]?.name ?? chapter.threads[guide.id].name;
    const label = guide.kind === 'goal' ? '目的を確認する'
      : guide.kind === 'lesson' ? name + 'と竹简を確認'
      : guide.scene ? name + 'と話す'
      : guide.kind === 'reply' ? name + 'に返信する'
      : guide.kind === 'ready' ? name + 'からの続報を読む'
      : name + 'の伝音を開く';
    return h('button', { class: primary ? 'btn btn--primary' : 'btn', onclick: () => {
      game.save();
      game.go(guide.scene ? 'scene' : 'chat', { thread: guide.id });
    } }, label + ' ›');
  }
  function notifyChat() {
    const guide = explorationGuide(s, chapter);
    if (!guide) { notice.replaceChildren(); return; }
    const key = guide.id + '-' + guide.kind;
    if (notice.dataset.thread === key && notice.childElementCount) return;
    notice.dataset.thread = key;
    notice.replaceChildren(guideButton(guide));
  }

  function needsStory(o) {
    if (!storyFlags.has(o.flag)) return false;
    const guide = explorationGuide(s, chapter, o.flag);
    if (!guide) return false;
    panelMode = 'object';
    panel.replaceChildren(
      h('h2', { class: 'room__name' }, o.name ?? data.enemies.get(o.enemy)?.name),
      h('p', { class: 'room__text' }, guide.hint ?? (guide.kind === 'lesson'
        ? '先に、仲間が教えてくれた竹简を確認しよう。' : 'この先へ進む前に、仲間の話を聞こう。')),
      guideButton(guide, true));
    inspectRoom();
    return true;
  }
  function inspectRoom() {
    stopMoving();
    rematch.hidden = true;
    panel.classList.add('room--open');
    panel.scrollTop = 0;
    panel.append(h('button', { class: 'btn room-close', onclick: () => { held = null; showRoom(); } }, '地図に戻る'));
    notifyChat();
  }
  // 撃破後は通過を止めない。セーブから戻ったときも足元の敵だけを選べる。
  function clearedHere() {
    const o = objectAt(area, ex.pos.x, ex.pos.y, s);
    return o?.type === 'battle' && ex.cleared[o.id] ? o : null;
  }
  function updateRematch() {
    const foe = clearedHere();
    rematch.hidden = !foe;
    if (foe) rematch.textContent = foe.enemy === RINNE_BOSS && isUnlocked(s) ? '再戦・輪回 ›' : '再戦 ›';
  }
  function showRoom() {
    panel.classList.remove('room--open');
    updateRematch();
    notifyChat();
    panelMode = 'room';
    const room = roomAt(area, ex.pos.x, ex.pos.y);
    panel.replaceChildren(
      h('p', { class: 'room__type' }, room ? '部屋' : '通路'),
      h('h2', { class: 'room__name' }, room?.name ?? '細い通路'),
      h('p', { class: 'room__text' }, room?.text ?? '石の通路が続いている。'),
      h('p', { class: 'room__note' }, '敵・宝箱・焚き火・封印の扉には、ぶつかると調べられる。'),
    );
  }

  function showObject(o, direct = false) {
    if (!direct && needsStory(o)) return;
    panelMode = 'object';
    const body = [];
    const head = (name, text) => [
      h('p', { class: 'room__type' }, zh(TYPES[o.type].mark), TYPES[o.type].ja),
      h('h2', { class: 'room__name' }, name),
      text && h('p', { class: 'room__text' }, text),
    ];
    const illustratedHead = () => {
      const art = encounterArt(o);
      if (!art) return head(o.name, o.text);
      return [
        h('h2', { class: 'encounter-title' }, zh(TYPES[o.type].mark), o.name),
        art,
        h('details', { class: 'encounter-notes' },
          h('summary', {}, '情景を読む'), h('p', { class: 'room__text' }, o.text)),
      ];
    };
    if (o.type === 'battle') {
      const enemy = data.enemies.get(o.enemy);
      body.push(...head(enemy.name, null),
        monster(enemy.id, { name: enemy.name, cls: 'room__mon' }),
        h('p', { class: 'room__foe' }, '倒した敵の影が、まだ残っている。', ' ', ruby(enemy.name, enemy.pinyin, true), `（${enemy.ja}）`),
        h('div', { class: 'form__actions form__actions--start' },
          h('button', { class: 'btn', onclick: () => encounter(o) }, 'もう一度戦う（復習になる）')));
      if (o.enemy === RINNE_BOSS && isUnlocked(s)) body.push(rinneView(o));
    }
    if (o.flag === 'a4Eaten' && s.story.flags.a4Eaten) {
      body.push(...head(o.name, s.story.flags.dingDefeated
        ? '屋台から影が消え、市場のざわめきが戻っている。'
        : '晓阳の言葉を奪った影は、奥の錆びた扉へ逃げた。'));
    } else if (o.type === 'event') {
      const arrival = o.flag === 'a4Arrived' && !ex.seen[o.id];
      const reward = seeEvent(s, o);
      game.save();
      body.push(...illustratedHead(), h('div', { class: 'ev' }, (o.lines ?? []).map(lineView)));
      if (reward) { body.push(h('p', { class: 'room__got' }, rewardText(reward))); sfx('coin'); drawHud(); }
      if (arrival && pendingInvites(s).includes('market')) body.push(invite(game, 'market', 'explore'));
      const first = o.lines?.find((l) => l.zh);
      if (first && s.settings.autoVoice) speak(first.zh, { profile: CHARACTERS[first.speaker]?.voice });
    }
    if (o.type === 'chest') {
      body.push(...head(o.name, o.text));
      if (ex.taken[o.id]) body.push(h('p', { class: 'room__note' }, '箱は空っぽだ。'));
      else {
        const got = openChest(s, o);
        game.save();
        sfx('chest');
        drawHud();
        body.push(h('p', { class: 'room__got' }, rewardText(got)));
      }
    }
    if (o.type === 'rest') {
      const hp = ex.hp ?? maxHp;
      body.push(...head(o.name, o.text), h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--primary', disabled: hp >= maxHp, onclick: () => {
          ex.hp = null; game.save(); sfx('heal'); toast('焚き火で休んだ。体力が戻った。'); drawHud(); showObject(o);
        } }, hp >= maxHp ? '体力は満タン' : '休む（体力が戻る）')));
    }
    if (o.type === 'seal') body.push(...head(o.name, o.text), sealView(o));
    if (o.type === 'exit') {
      const sea = o.id === 'a5-r09' && seaRoute(s);
      body.push(...head(o.name, sea ? sea.note : o.text));
      if (sea) body.push(h('div', { class: 'travel-call' }, h('strong', {}, sea.progress),
        h('button', { class: 'btn btn--primary', onclick: () => game.go('cihai', sea.params) }, sea.title)));
      const to = o.to && data.areas.get(o.to);
      if (to) {
        body.push(h('div', { class: 'form__actions form__actions--start' },
          h('button', { class: 'btn btn--primary', onclick: () => {
            travel(s, o, to);
            game.save();
            sfx('door');
            game.go('explore');
          } }, `${to.name}へ${o.dir === 'down' ? '下りる' : '上る'}`)));
      }
    }
    if (o.type === 'puzzle') body.push(...illustratedHead(), puzzleView(o));
    if (o.type === 'shop') body.push(...head(o.name, o.text), shopView(o));
    // スマホでは上部の通知が隠れても、目的を果たした場面から直接続けられる。
    const guide = explorationGuide(s, chapter);
    if (guide && o.flag && s.story.flags[o.flag]) body.push(guideButton(guide, true));
    panel.replaceChildren(...body.filter(Boolean));
    inspectRoom();
  }

  /**
   * 謎解き：看板の中国語を読んで答える。看板は古い字なので、訳（加護）は解くまで出ない。
   * 1回まちがえるとピンイン、2回で字ごとのヒントが出る。
   */
  function puzzleView(o) {
    const solved = ex.solved?.[o.id];
    const tries = ex.tries?.[o.id] ?? 0;
    const sign = h('div', { class: 'puzzle__sign' },
      h('span', { class: 'puzzle__source' }, puzzlePromptLabel(o.id) ?? '手掛かり'),
      zh(o.sign.zh, 'puzzle__zh'),
      playButton(() => speak(o.sign.zh)),
      (solved || tries >= 1) && h('p', { class: 'puzzle__py', lang: 'zh-Latn' }, o.sign.pinyin),
      solved && h('p', { class: 'puzzle__ja' }, o.sign.ja),
      !solved && tries >= 2 && o.hint && h('p', { class: 'room__note' }, `ヒント：${o.hint}`));
    if (solved) {
      return h('div', { class: 'puzzle' }, sign, h('p', { class: 'room__got' }, o.solvedText ?? '謎は解けている。'));
    }
    const msg = h('p', { class: 'room__note', 'aria-live': 'polite' });
    const buttons = shuffledEntries(o.choices).map(([i, c]) => h('button', { class: 'choice choice--zh puzzle__choice', lang: 'zh-CN', onclick: () => {
      const r = solvePuzzle(s, o, i);
      game.save();
      if (!r.correct) {
        sfx('wrong');
        showObject(o);
        toast(o.wrongText ?? '何も起きない。もう一度、看板を読んでみよう。');
        return;
      }
      sfx('correct');
      if (r.reward) { sfx('chest'); drawHud(); }
      showObject(o);
      if (r.reward) panel.append(h('p', { class: 'room__got' }, rewardText(r.reward)));
    } }, puzzleChoiceArt(o.id), h('span', { class: 'choice__label' }, c.zh), c.label && h('span', { class: 'choice__sub' }, c.label)));
    return h('div', { class: 'puzzle' }, sign,
      h('p', { class: 'puzzle__q' }, o.question),
      h('div', { class: 'q__choices puzzle__choices' + (o.choices.some(c => c.zh.length > 5) ? ' puzzle__choices--long' : ''), 'data-sfx': 'none' }, buttons), msg);
  }

  const lineView = (ln) => {
    const c = ln.speaker && CHARACTERS[ln.speaker];
    if (!ln.zh) return h('p', { class: 'ev__narr' }, c && faceIcon(ln.speaker, { face: 'troubled', cls: 'avatar--small' }), ln.ja);
    return h('div', { class: 'ev__line' },
      c && faceIcon(ln.speaker, { fallback: c, cls: 'avatar--small' }),
      h('div', {},
        c && h('span', { class: 'ev__who' }, c.name),
        h('p', {}, ruby(ln.zh, ln.pinyin, s.settings.showPinyin), playButton(() => speak(ln.zh, { profile: c?.voice }))),
        s.settings.showJa && h('p', { class: 'ev__ja' }, ln.ja)));
  };

  const rewardText = (r) => {
    if (!r) return '';
    const parts = [];
    if (r.coins) parts.push(`铜钱 +${r.coins}`);
    for (const [id, n] of Object.entries(r.items ?? {})) parts.push(`${data.itemDefs.items[id]?.name ?? id} ×${n}`);
    for (const [id, n] of Object.entries(r.materials ?? {})) parts.push(`${data.itemDefs.materials[id]?.name ?? id} ×${n}`);
    const got = parts.length ? '手に入れた：' + parts.join('・') : '';
    const note = r.teaLimited ? `熱茶の補充は所持${TEA_LIMIT}杯まで` : '';
    return got && note ? `${got}（${note}）` : got || note;
  };

  // ---------------- 屋台 ----------------
  const shopView = (o) => {
    const wrap = h('div', { class: 'shop' });
    if (o.keeper) wrap.append(lineView(o.keeper));
    const list = h('ul', { class: 'shop__list' });
    for (const id of o.goods ?? []) {
      const def = goodsOf(id, data);
      if (!def) continue;
      const owned = def.slot && s.inventory.equipment.includes(def.id);
      const worn = def.slot && s.inventory.equipped[def.slot] === def.id;
      const can = canBuy(s, def);
      const mats = Object.entries(def.materials ?? {}).map(([m, n]) => `${data.itemDefs.materials[m]?.name ?? m} ×${n}`);
      const kind = def.slot ? `装備・${SLOTS[def.slot]}` : def.gift ? `贈り物（${CHARACTERS[def.gift].name}へ・Lv4から1日1回）` : `道具（持っている：${s.inventory.items[def.id] ?? 0}）`;
      let action;
      if (owned) {
        action = worn
          ? h('span', { class: 'shop__worn' }, '付けている')
          : h('button', { class: 'btn btn--small', onclick: () => { equip(s, def.slot, def.id); game.save(); sfx('select'); toast(`${def.name}を付けた。`); showObject(o); } }, '付ける');
      } else {
        action = h('button', { class: 'btn btn--small btn--primary', disabled: !can.ok, onclick: () => {
          const r = buy(s, def);
          if (!r.ok) return;
          if (o.flag) s.story.flags[o.flag] = true;
          game.save({ affinity: { id: def.gift, amount: def.affinity ?? 3, result: r.affinity, gift: def.name } });
          sfx('coin');
          drawHud();
          showObject(o);
        } }, can.ok ? '買う' : can.material ? `${data.itemDefs.materials[can.material]?.name ?? can.material}が足りない` : can.reason);
      }
      list.append(h('li', { class: 'shop__item' },
        h('div', { class: 'shop__head' }, itemIcon(def.id),
          ruby(def.name, def.pinyin ?? '', true),
          h('span', { class: 'shop__kind' }, kind)),
        h('p', { class: 'shop__desc' }, def.desc ?? def.ja ?? '',
          def.id === 'tea' && ` 1戦1杯。市場での初回購入を除き、所持${TEA_LIMIT}杯まで。`),
        h('div', { class: 'shop__foot' },
          h('span', { class: 'shop__price' }, owned ? '' : `${def.price} 铜钱${mats.length ? `＋${mats.join('・')}` : ''}`),
          action)));
    }
    wrap.append(list, h('p', { class: 'room__note' }, `持っている铜钱：${s.inventory.coins}`));
    return wrap;
  };

  // ---------------- 輪回（饕餮を倒したあと） ----------------
  function rinneView(o) {
    const r = rinneOf(s);
    const round = nextRound(s);
    const mods = { listen: false, half: false, type: false };
    const gain = h('strong');
    const showGain = () => { gain.textContent = `悟り +${wuFor(mods)}`; };
    showGain();
    const boxes = Object.entries(MODS).map(([k, m]) => {
      const off = k === 'listen' && !audio;
      return h('label', { class: `rinne__mod${off ? ' is-off' : ''}` },
        h('input', { type: 'checkbox', disabled: off, onchange: (e) => { mods[k] = e.target.checked; showGain(); } }),
        h('span', {}, h('b', {}, m.name), h('small', {}, off ? '中国語の声がないため選べない' : m.desc)));
    });
    const best = r.best[round] ? `（この輪の最速 ${Math.round(r.best[round] / 1000)}秒）` : '';
    return h('div', { class: 'rinne' },
      h('h3', { class: 'rinne__title' }, zh('轮回'), ` 輪回 第${round}輪`),
      h('p', { class: 'room__note' }, `饕餮が輪を重ねて蘇る。輪ごとに体力と攻撃が上がり、答える時間が短くなる。勝つと「悟り」がたまり、修行場の放置収益が増える（今 ${r.wu}・×${wuMult(s).toFixed(1)}）。${best}`),
      h('div', { class: 'rinne__mods' }, boxes),
      h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--primary', onclick: () => {
          busy = true;
          sfx('encounter');
          game.save();
          game.go('battle', { roomId: o.id, rinne: { round, mods: { ...mods } } });
        } }, `第${round}輪に挑む`), gain));
  }

  // ---------------- 挑む条件（ボス） ----------------
  function showGate(o, ev) {
    panelMode = 'object';
    const enemy = data.enemies.get(o.enemy);
    panel.replaceChildren(
      h('p', { class: 'room__type' }, zh(TYPES.battle.mark), TYPES.battle.ja),
      h('h2', { class: 'room__name' }, enemy.name),
      monster(enemy.id, { name: enemy.name, cls: 'room__mon room__mon--alive' }),
      o.requireText && h('p', { class: 'room__text' }, o.requireText),
      h('div', { class: 'seal' },
        h('p', { class: 'seal__sum' }, '挑む条件：', ev.summary),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(ev.progress * 100)) },
          h('span', { style: `width:${ev.progress * 100}%` })),
        h('ul', { class: 'seal__lines' }, ev.lines.map((l) => h('li', { class: l.ok ? 'is-ok' : '' },
          h('span', { class: 'seal__mark' }, l.ok ? '○' : '・'), zh(l.label), h('span', {}, l.detail)))),
        h('p', { class: 'room__note' }, '親密度は传音の返事と屋台の贈り物で、試練は野営地の修行场で。'),
        h('div', { class: 'form__actions form__actions--start' },
          h('button', { class: 'btn btn--primary', onclick: () => { leave(s); game.save(); game.go('training'); } }, '修行場へ（野営地に戻る）'))),
    );
    inspectRoom();
  }

  // ---------------- 封印 ----------------
  const sealView = (o) => {
    if (ex.opened[o.id]) return h('p', { class: 'room__note' }, o.openText ?? '封印は解けている。');
    const ev = evaluateSeal(s, o.seal, sealCtx);
    const wrap = h('div', { class: 'seal' },
      h('p', { class: 'seal__sum' }, '開ける条件：', ev.summary),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(ev.progress * 100)) },
        h('span', { style: `width:${ev.progress * 100}%` })),
      h('ul', { class: 'seal__lines' }, ev.lines.map((l) => h('li', { class: l.ok ? 'is-ok' : '' },
        h('span', { class: 'seal__mark' }, l.ok ? '○' : '・'), zh(l.label), h('span', {}, l.detail)))),
    );
    const btns = h('div', { class: 'form__actions form__actions--start' });
    if (o.seal.kind === 'companionSkill') {
      const skill = data.skills[o.seal.skill];
      btns.append(h('button', { class: 'btn btn--primary', disabled: !ev.ok, onclick: () => skillOpen(o, skill) },
        ev.ok ? `${skill.name}で開ける` : 'まだ開けられない'));
    } else {
      if (!ev.ok && o.seal.item === 'qingtongbi') {
        btns.append(h('button', { class: 'btn btn--primary',
          onclick: () => game.go('craft', { door: true }) }, '青铜笔の作り方を見る'));
      }
      if (o.seal.practice) btns.append(h('button', { class: `btn ${ev.ok ? '' : 'btn--primary'}`, onclick: () => practiceSeal(o) }, '扉の前で練習する'));
      btns.append(h('button', { class: `btn ${ev.ok ? 'btn--primary' : ''}`, disabled: !ev.ok, onclick: () => unseal(o) }, '扉を開ける'));
    }
    wrap.append(btns);
    if (!audio && o.seal.skills?.includes('tone')) {
      wrap.append(h('p', { class: 'room__note' }, '中国語の音声がないため、声調の代わりに読み（ピンイン）の正解で数えます。'));
    }
    return wrap;
  };

  const unseal = (o) => {
    openSeal(s, o);
    game.save();
    sfx('door');
    toast(o.openText ?? '封印が解けた！');
    busy = false;
    showObject(o);
  };

  // 封印の練習：条件の項目を1回ずつ（順番はばらばら）。解いている間は歩けない
  const practiceSeal = (o) => {
    const skills = o.seal.skills.filter((sk) => audio || (sk !== 'tone' && sk !== 'listening'));
    const qs = shuffle(o.seal.items, Math.random).map((id) => ({ id, skill: skills[0] ?? 'reading' }))
      .filter((x) => s.srs[x.id]?.[x.skill]);
    if (qs.length === 0) { toast('まず竹简で「四声」を学びましょう。'); return; }
    busy = true;
    let i = 0;
    let ok = 0;
    const next = () => {
      if (i >= qs.length) {
        toast(`${ok} / ${qs.length} 正解`);
        busy = false;
        showObject(o);
        return;
      }
      const { id, skill } = qs[i];
      const item = data.items.get(id);
      panel.replaceChildren(
        h('p', { class: 'learn__step' }, `${o.name}の練習 ${i + 1} / ${qs.length}`),
        questionView(makeQuestion(item, skill, pool()), item, {
          showPinyin: s.settings.showPinyin,
          onAnswer: (correct, ms) => { if (correct) ok++; answerPractice(s, id, skill, correct, ms, Date.now()); game.save(); },
          onNext: () => { i++; next(); },
          nextLabel: i + 1 < qs.length ? '次へ' : '結果を見る',
        }));
      panel.querySelector('.q__choices button')?.focus({ preventScroll: true });
    };
    next();
  };

  // 仲間の技で開ける封印：技の問題に1問正解すると開く
  const skillOpen = (o, skill) => {
    const pick = pickBattleItem(s.srs, data.items, skill.domain, { now: Date.now(), audio });
    if (!pick) { toast('まだ学んだ語がありません。'); return; }
    busy = true;
    let passed = false;
    panel.replaceChildren(
      h('p', { class: 'learn__step' }, `${skill.name}で封印を解く`),
      questionView(makeQuestion(pick.item, pick.skill, pool()), pick.item, {
        showPinyin: s.settings.showPinyin,
        onAnswer: (correct, ms) => { passed = correct; answerPractice(s, pick.item.id, pick.skill, correct, ms, Date.now()); game.save(); },
        onNext: () => {
          if (passed) { unseal(o); return; }
          busy = false;
          toast('封印はびくともしない。もう一度。');
          showObject(o);
        },
        nextLabel: '続ける',
      }));
  };

  // ---------------- 始める ----------------
  drawHud();
  const under = objectAt(area, ex.pos.x, ex.pos.y, s);
  // 伝音を読んで同じマスに戻ったら、未読の出来事をその場で再開する。
  if (game.playtestKey && under?.type === 'event' && under.id === params.playtestEvent) showObject(under, true);
  else if (under?.type === 'event' && !ex.seen[under.id] && storyFlags.has(under.flag)
      && !explorationGuide(s, chapter, under.flag)) showObject(under);
  else showRoom();
  queueMicrotask(() => { resize(); requestAnimationFrame(loop); });
  return root;
}
