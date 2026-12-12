// ============================================================
// 探索の画面（マップ。設計書 5.5）
// 部屋をつないだ地図を、つながった部屋を選んで進む。計算は systems/explore.js。
// ============================================================

import { h, zh, ruby, toast, playButton } from './dom.js';
import { hasChineseVoice, speak } from '../core/audio.js';
import { shuffle } from '../core/pinyin.js';
import { makeQuestion } from '../systems/quiz.js';
import { answerPractice, learnedItems } from '../systems/learning.js';
import { partyMaxHp, pickBattleItem } from '../systems/battle.js';
import { evaluateSeal } from '../systems/seals.js';
import { CHARACTERS } from '../systems/companions.js';
import {
  ensureExplore, roomOf, neighbors, canMove, moveTo, visibleRooms, openChest, seeEvent, openSeal, leave,
} from '../systems/explore.js';
import { questionView } from './quizview.js';
import { playerLevel } from './base.js';

// 部屋の種類の印（地図の丸の中の1字）と名前
const TYPES = {
  start: { mark: '门', ja: '入口' },
  battle: { mark: '敌', ja: '敵' },
  chest: { mark: '宝', ja: '宝箱' },
  rest: { mark: '火', ja: '休息所' },
  event: { mark: '言', ja: '出来事' },
  seal: { mark: '封', ja: '封印' },
  exit: { mark: '梯', ja: '上への階段' },
};
const CELL = 64; // 地図の1マスの大きさ

export function exploreScreen(game) {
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
        h('p', {}, '传音で序章を進め、仲間と合流してから探索しよう。'),
        h('div', { class: 'form__actions' },
          h('button', { class: 'btn btn--primary', onclick: () => game.go('chat') }, '传音へ'))));
    return root;
  }

  const area = data.areas.get(s.explore.area) ?? data.areas.get(data.firstArea);
  ensureExplore(s, area);
  const audio = hasChineseVoice();
  const maxHp = partyMaxHp(playerLevel(s));
  const sealCtx = { items: data.items, skills: data.skills, audio };
  const pool = () => ({ learned: learnedItems(s, data.items), all: [...data.items.values()] });

  // ---------------- 地図 ----------------
  const mapView = () => {
    const seen = visibleRooms(s, area);
    const rooms = area.rooms.filter((r) => seen.has(r.id));
    const w = (Math.max(...area.rooms.map((r) => r.x)) + 1) * CELL;
    const hgt = (Math.max(...area.rooms.map((r) => r.y)) + 1) * CELL;
    const cx = (r) => r.x * CELL + CELL / 2;
    const cy = (r) => r.y * CELL + CELL / 2;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    svg.setAttribute('class', 'map__svg');
    svg.setAttribute('aria-hidden', 'true');
    const el = (tag, attrs, text) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (text) e.textContent = text;
      svg.append(e);
      return e;
    };
    // 通路
    for (const r of rooms) {
      for (const n of r.links ?? []) {
        const o = roomOf(area, n);
        if (!seen.has(n)) continue;
        const locked = (r.type === 'seal' && !s.explore.opened[r.id] && r.seal.leadsTo?.includes(n));
        el('line', { x1: cx(r), y1: cy(r), x2: cx(o), y2: cy(o), class: `map__link${locked ? ' map__link--locked' : ''}` });
      }
    }
    // 部屋
    const here = s.explore.room;
    const reach = new Set(neighbors(area, here).filter((n) => canMove(s, area, n).ok));
    for (const r of rooms) {
      const visited = !!s.explore.visited[r.id];
      const done = (r.type === 'battle' && s.explore.cleared[r.id]) || (r.type === 'chest' && s.explore.taken[r.id]) || (r.type === 'seal' && s.explore.opened[r.id]);
      const cls = ['map__room', `map__room--${r.type}`, visited ? 'is-visited' : 'is-unknown', r.id === here ? 'is-here' : '', reach.has(r.id) ? 'is-reach' : '', done ? 'is-done' : ''].join(' ');
      const g = el('g', { class: cls, 'data-room': r.id });
      const c = document.createElementNS(ns, 'circle');
      Object.entries({ cx: cx(r), cy: cy(r), r: CELL * 0.38 }).forEach(([k, v]) => c.setAttribute(k, v));
      const t = document.createElementNS(ns, 'text');
      Object.entries({ x: cx(r), y: cy(r) + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central', lang: 'zh-CN' }).forEach(([k, v]) => t.setAttribute(k, v));
      t.textContent = TYPES[r.type].mark;
      g.append(c, t);
    }
    // 地図の丸を押しても移れる（キーボードと読み上げソフトでは下の「進む」ボタンを使う）
    svg.addEventListener('click', (e) => {
      const id = e.target.closest('[data-room]')?.dataset.room;
      if (id && reach.has(id)) go(id);
    });
    return h('div', { class: 'map card-panel' }, svg,
      h('p', { class: 'map__legend' }, Object.entries(TYPES).map(([, t]) => h('span', {}, zh(t.mark), t.ja))));
  };

  // ---------------- 部屋 ----------------
  const go = (to) => {
    const m = moveTo(s, area, to);
    if (!m.ok) { toast(m.reason); return; }
    game.save();
    if (m.encounter) { game.go('battle', { roomId: to }); return; }
    render();
  };

  const roomPanel = () => {
    const room = roomOf(area, s.explore.room);
    const body = [];
    if (room.type === 'event') {
      const reward = seeEvent(s, room);
      game.save();
      body.push(h('div', { class: 'ev' }, (room.lines ?? []).map(lineView)));
      if (reward) body.push(h('p', { class: 'room__got' }, rewardText(reward)));
    }
    if (room.type === 'battle') {
      const cleared = s.explore.cleared[room.id];
      const enemy = data.enemies.get(room.enemy);
      body.push(h('p', { class: 'room__foe' }, cleared ? '倒した敵がまた現れることがある。' : '敵が道をふさいでいる。', ' ',
        ruby(enemy.name, enemy.pinyin, true), `（${enemy.ja}）`));
      body.push(h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: `btn ${cleared ? '' : 'btn--primary'}`, onclick: () => game.go('battle', { roomId: room.id }) },
          cleared ? 'もう一度戦う（復習になる）' : '戦う')));
    }
    if (room.type === 'chest') {
      body.push(s.explore.taken[room.id]
        ? h('p', { class: 'room__note' }, '箱は空っぽだ。')
        : h('div', { class: 'form__actions form__actions--start' },
          h('button', { class: 'btn btn--primary', onclick: () => { const r = openChest(s, room); game.save(); toast(rewardText(r)); render(); } }, '箱を開ける')));
    }
    if (room.type === 'rest') {
      const hp = s.explore.hp ?? maxHp;
      body.push(h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--primary', disabled: hp >= maxHp, onclick: () => { s.explore.hp = null; game.save(); toast('焚き火で休んだ。体力が戻った。'); render(); } },
          hp >= maxHp ? '体力は満タン' : '休む（体力が戻る）')));
    }
    if (room.type === 'seal') body.push(sealView(room));

    return h('div', { class: 'room card-panel' },
      h('p', { class: 'room__type' }, zh(TYPES[room.type].mark), TYPES[room.type].ja),
      h('h2', { class: 'room__name' }, room.name),
      h('p', { class: 'room__text' }, room.text),
      ...body,
      movesView(),
    );
  };

  const lineView = (ln) => {
    const c = ln.speaker && CHARACTERS[ln.speaker];
    if (!ln.zh) return h('p', { class: 'ev__narr' }, ln.ja);
    return h('div', { class: 'ev__line' },
      c && h('span', { class: 'avatar avatar--small', style: `--c:${c.color}`, 'aria-hidden': 'true' }, zh(c.avatar)),
      h('div', {},
        c && h('span', { class: 'ev__who' }, c.name),
        h('p', {}, ruby(ln.zh, ln.pinyin, s.settings.showPinyin), playButton(() => speak(ln.zh))),
        s.settings.showJa && h('p', { class: 'ev__ja' }, ln.ja)));
  };

  const rewardText = (r) => {
    if (!r) return '';
    const parts = [];
    if (r.coins) parts.push(`铜钱 +${r.coins}`);
    for (const [id, n] of Object.entries(r.items ?? {})) parts.push(`${data.itemDefs.items[id]?.name ?? id} ×${n}`);
    for (const [id, n] of Object.entries(r.materials ?? {})) parts.push(`${data.itemDefs.materials[id]?.name ?? id} ×${n}`);
    return `手に入れた：${parts.join('・')}`;
  };

  // 進める部屋（ボタン）
  const movesView = () => {
    const list = neighbors(area, s.explore.room).map((id) => {
      const r = roomOf(area, id);
      const c = canMove(s, area, id);
      const known = s.explore.visited[id];
      return h('button', { class: 'move', disabled: !c.ok, onclick: () => go(id) },
        h('span', { class: 'move__mark', lang: 'zh-CN' }, TYPES[r.type].mark),
        h('span', {}, known ? r.name : `${TYPES[r.type].ja}の部屋`),
        !c.ok && h('span', { class: 'move__why' }, c.reason));
    });
    return h('div', { class: 'moves' }, h('p', { class: 'field__label' }, '進む'), list);
  };

  // ---------------- 封印 ----------------
  const sealView = (room) => {
    if (s.explore.opened[room.id]) return h('p', { class: 'room__note' }, room.openText ?? '封印は解けている。');
    const ev = evaluateSeal(s, room.seal, sealCtx);
    const wrap = h('div', { class: 'seal' },
      h('p', { class: 'seal__sum' }, '開ける条件：', ev.summary),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(ev.progress * 100)) },
        h('span', { style: `width:${ev.progress * 100}%` })),
      h('ul', { class: 'seal__lines' }, ev.lines.map((l) => h('li', { class: l.ok ? 'is-ok' : '' },
        h('span', { class: 'seal__mark' }, l.ok ? '○' : '・'), zh(l.label), h('span', {}, l.detail)))),
    );
    const btns = h('div', { class: 'form__actions form__actions--start' });
    if (room.seal.kind === 'companionSkill') {
      const skill = data.skills[room.seal.skill];
      btns.append(h('button', { class: 'btn btn--primary', disabled: !ev.ok, onclick: () => skillOpen(room, skill) },
        ev.ok ? `${skill.name}で開ける` : 'まだ開けられない'));
    } else {
      if (room.seal.practice) btns.append(h('button', { class: `btn ${ev.ok ? '' : 'btn--primary'}`, onclick: () => practiceSeal(room) }, '扉の前で練習する'));
      btns.append(h('button', { class: `btn ${ev.ok ? 'btn--primary' : ''}`, disabled: !ev.ok, onclick: () => unseal(room) }, '扉を開ける'));
    }
    wrap.append(btns);
    if (!audio && room.seal.skills?.includes('tone')) {
      wrap.append(h('p', { class: 'room__note' }, '中国語の音声がないため、声調の代わりに読み（ピンイン）の正解で数えます。'));
    }
    return wrap;
  };

  const unseal = (room) => {
    openSeal(s, room);
    game.save();
    toast(room.openText ?? '封印が解けた！');
    render();
  };

  // 封印の練習：条件の項目を1回ずつ（順番はばらばら）
  const practiceSeal = (room) => {
    const skills = room.seal.skills.filter((sk) => audio || sk !== 'tone' && sk !== 'listening');
    const qs = shuffle(room.seal.items, Math.random).map((id) => ({ id, skill: skills[0] ?? 'reading' }))
      .filter((x) => s.srs[x.id]?.[x.skill]);
    if (qs.length === 0) { toast('まず竹简で「四声」を学びましょう。'); return; }
    let i = 0;
    let ok = 0;
    const next = () => {
      if (i >= qs.length) {
        toast(`${ok} / ${qs.length} 正解`);
        render();
        return;
      }
      const { id, skill } = qs[i];
      const item = data.items.get(id);
      const panel = h('div', { class: 'room card-panel' },
        h('p', { class: 'learn__step' }, `${room.name}の練習 ${i + 1} / ${qs.length}`),
        questionView(makeQuestion(item, skill, pool()), item, {
          showPinyin: s.settings.showPinyin,
          onAnswer: (correct, ms) => { if (correct) ok++; answerPractice(s, id, skill, correct, ms, Date.now()); game.save(); },
          onNext: () => { i++; next(); },
          nextLabel: i + 1 < qs.length ? '次へ' : '結果を見る',
        }));
      root.querySelector('.room').replaceWith(panel);
      panel.querySelector('.q__choices button')?.focus({ preventScroll: true });
    };
    next();
  };

  // 仲間の技で開ける封印：技の問題に1問正解すると開く
  const skillOpen = (room, skill) => {
    const pick = pickBattleItem(s.srs, data.items, skill.domain, { now: Date.now(), audio });
    if (!pick) { toast('まだ学んだ語がありません。'); return; }
    let passed = false;
    const panel = h('div', { class: 'room card-panel' },
      h('p', { class: 'learn__step' }, `${skill.name}で封印を解く`),
      questionView(makeQuestion(pick.item, pick.skill, pool()), pick.item, {
        showPinyin: s.settings.showPinyin,
        onAnswer: (correct, ms) => { passed = correct; answerPractice(s, pick.item.id, pick.skill, correct, ms, Date.now()); game.save(); },
        onNext: () => (passed ? unseal(room) : (toast('封印はびくともしない。もう一度。'), render())),
        nextLabel: '続ける',
      }));
    root.querySelector('.room').replaceWith(panel);
  };

  // ---------------- 全体 ----------------
  const render = () => {
    const hp = s.explore.hp ?? maxHp;
    root.replaceChildren(top,
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('探索'), ' ', h('small', {}, `${area.name}（${area.chapter}）`)),
      h('div', { class: 'xhud' },
        h('span', {}, `体力 ${hp} / ${maxHp}`),
        h('div', { class: 'hpbar', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(maxHp), 'aria-valuenow': String(hp) },
          h('span', { style: `width:${(hp / maxHp) * 100}%` })),
        h('span', {}, zh('热茶'), ` ×${s.inventory.items.tea ?? 0}`),
      ),
      h('div', { class: 'xwrap' }, mapView(), roomPanel()),
    );
  };

  render();
  return root;
}
