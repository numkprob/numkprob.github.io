import { chapterInvite } from './invitations.js';
// ============================================================
// 場面の画面（会って話す。設計書 4.3・4.15）
// 背景の上に立ち絵、画面の下に会話枠。押すか Enter・スペースで次へ。
// 進行の計算は传音と同じ systems/chat.js（スレッドに "style": "scene" が付いたもの）。
// params：{ thread }
// ============================================================

import { h, zh, ruby, sleep, reducedMotion } from './dom.js';
import { speak, stopSpeaking } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { CHARACTERS } from '../systems/companions.js';
import { ensureThreads, next, choose, replyEntries, nodeOf, chatNotices, currentChapter } from '../systems/chat.js';
import { portrait, hasPortrait } from './portraits.js';
import { backdrop } from './backdrops.js';
import { writingDemo } from './writing.js';

const TYPE_MS = 28; // 1字を出す間隔

export function sceneScreen(game, params = {}) {
  const s = game.state;
  const st = s.settings;
  const chapter = currentChapter(s, game.data);
  ensureThreads(s, chapter);
  const tid = params.thread;
  const thread = chapter.threads[tid];
  const th = s.chat.threads[tid];
  if (!thread || !th) {
    queueMicrotask(() => game.go('base'));
    return h('div');
  }
  th.unread = false;

  const token = {};
  game.sceneToken = token;
  const alive = () => game.current === 'scene' && game.sceneToken === token;

  // ---------------- 部品 ----------------
  const actor = h('div', { class: 'stage__actor' });
  const nameEl = h('p', { class: 'banner__name' });
  const zhEl = h('p', { class: 'banner__zh' });
  const jaEl = h('p', { class: 'banner__ja' });
  const replay = h('button', { class: 'banner__replay', 'aria-label': 'もう一度聞く', title: 'もう一度聞く', hidden: true }, '▶');
  const nextMark = h('span', { class: 'banner__next', 'aria-hidden': 'true' }, '▼');
  const banner = h('div', { class: 'banner', role: 'button', tabindex: '0', 'aria-label': '次へ', 'aria-live': 'polite' },
    nameEl, h('div', { class: 'banner__body' }, zhEl, jaEl), replay, nextMark);
  const choicesEl = h('div', { class: 'scene__choices', hidden: true });
  const gateEl = h('div', { class: 'scene__gate', hidden: true });
  const actionEl = h('div', { class: 'scene__action', hidden: true });

  const root = h('section', {
    class: `screen scene ${st.showPinyin ? '' : 'scene--no-py'} ${st.showJa ? '' : 'scene--no-ja'}`, 'data-sfx': 'none',
  },
    h('div', { class: 'stage' },
      backdrop(thread.bg ?? 'towerHall', 'stage__bg'),
      actor,
      h('div', { class: 'scene__tools' },
        h('h1', { class: 'sr-only', tabindex: '-1' }, `場面：${chapter.title}`),
        tool('履歴', () => showLog()),
        toggleTool('拼音', 'showPinyin', 'scene--no-py'),
        toggleTool('訳', 'showJa', 'scene--no-ja'),
        tool('野営地へ', () => game.go('base')),
      ),
      actionEl,
      choicesEl,
      gateEl,
      banner,
    ),
  );

  function tool(label, fn) {
    return h('button', { class: 'chip chip--dark', onclick: (e) => { e.stopPropagation(); fn(); } }, label);
  }
  function toggleTool(label, key, cls) {
    const b = h('button', { class: 'chip chip--dark', 'aria-pressed': String(st[key]) }, label);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      st[key] = !st[key];
      b.setAttribute('aria-pressed', String(st[key]));
      root.classList.toggle(cls, !st[key]);
      game.save();
    });
    return b;
  }

  // ---------------- 表示 ----------------
  let current = null;   // 今の人物
  let typing = null;    // 文字を出している途中なら { finish }
  let waiting = null;   // 押されるのを待っているときの resolve
  let lastVoice = null; // ▶で聞き直す内容

  function showActor(id, face = 'normal') {
    if (!id || !hasPortrait(id)) { actor.classList.add('is-away'); return; }
    actor.classList.remove('is-away', 'is-dim');
    if (current !== id) {
      actor.replaceChildren(portrait(id, face, { title: CHARACTERS[id]?.name }));
      actor.classList.remove('is-enter');
      void actor.offsetWidth; // 登場の動きをやり直す
      actor.classList.add('is-enter');
      current = id;
    } else {
      actor.firstChild?.replaceWith(portrait(id, face, { title: CHARACTERS[id]?.name }));
    }
  }

  function talking(on) {
    actor.classList.toggle('is-talking', on);
  }

  /** 声を出す（自動の設定と、▶） */
  async function voice(v, force = false) {
    lastVoice = v;
    replay.hidden = !v;
    if (!v || (!force && !st.autoVoice)) return;
    if (v.lang === 'ja' && !st.jaVoice && !force) return;
    talking(true);
    await speak(v.text, { lang: v.lang, profile: CHARACTERS[v.who]?.voice ?? null });
    talking(false);

  }
  replay.addEventListener('click', (e) => { e.stopPropagation(); if (lastVoice) voice(lastVoice, true); });

  /** 文字を1字ずつ出す。押されたら全部出す */
  function typeText(target, text) {
    target.textContent = '';
    if (reducedMotion() || !text) { target.textContent = text ?? ''; return Promise.resolve(); }
    return new Promise((resolve) => {
      let i = 0;
      const timer = setInterval(() => {
        i++;
        target.textContent = text.slice(0, i);
        if (i >= text.length) finish();
      }, TYPE_MS);
      function finish() {
        clearInterval(timer);
        target.textContent = text;
        typing = null;
        resolve();
      }
      typing = { finish };
    });
  }

  /** 会話枠に1行出す。kind：line（人物）・me（自分）・narr（地の文）・system */
  async function say({ kind, who = null, name = '', zhText = '', pinyin = '', ja = '', face = 'normal', voiceOf = null, writing = false }, animate = true) {
    banner.className = `banner banner--${kind}`;
    nextMark.hidden = true;
    if (kind === 'line') showActor(who, face);
    else if (kind === 'narr' || kind === 'system') actor.classList.add('is-dim');
    nameEl.replaceChildren(name ? (kind === 'line' ? zh(name) : name) : '');
    nameEl.hidden = !name;
    zhEl.replaceChildren(zhText ? ruby(zhText, pinyin, true, 'banner__ruby') : '');
    actionEl.replaceChildren(...(writing ? [writingDemo(animate)] : []));
    actionEl.hidden = !writing;
    root.classList.toggle('scene--writing', writing);
    zhEl.hidden = !zhText;
    if (zhText) { zhEl.classList.remove('is-in'); void zhEl.offsetWidth; zhEl.classList.add('is-in'); }
    voice(voiceOf);
    await typeText(jaEl, ja);
    nextMark.hidden = false;
  }

  /** 押されるのを待つ */
  function waitTap() {
    return new Promise((resolve) => { waiting = resolve; });
  }

  function advance() {
    if (typing) { typing.finish(); return; }
    if (waiting) {
      const w = waiting;
      waiting = null;
      stopSpeaking();
      talking(false);
      sfx('page');
      w();
    }
  }
  banner.addEventListener('click', advance);
  root.querySelector('.stage').addEventListener('click', (e) => {
    if (e.target.closest('button, .scene__choices, .scene__gate')) return;
    advance();
  });
  const onKey = (e) => {
    if (!alive()) { document.removeEventListener('keydown', onKey); return; }
    if (document.querySelector('dialog[open]')) return;
    const target = e.target instanceof Element ? e.target : document.body;
    if ((e.key === 'Enter' || e.key === ' ') && !target.closest('button:not(.banner), input, textarea, select')) {
      e.preventDefault();
      advance();
    }
  };
  document.addEventListener('keydown', onKey);

  // ---------------- ノード → 会話枠 ----------------
  function nodeLine(node) {
    const type = node.type ?? 'message';
    if (type === 'narration' || type === 'close' || type === 'end') return { kind: 'narr', ja: node.ja };
    if (type === 'gate') return { kind: 'system', ja: node.needFlags?.length ? `✓ ${node.doneText ?? '達成した'}` : '✓ 竹简で学んだ' };
    const c = CHARACTERS[node.speaker];
    return {
      kind: 'line', who: node.speaker, name: c?.name ?? '', face: node.face ?? 'normal',
      zhText: node.zh ?? '', pinyin: node.pinyin ?? '', ja: node.ja ?? '',
      writing: node.action === 'writeTraditionalJian',
      voiceOf: node.zh ? { lang: 'zh', text: node.zh, who: node.speaker } : node.ja ? { lang: 'ja', text: node.ja, who: node.speaker } : null,
    };
  }

  // ---------------- 進行 ----------------
  async function run() {
    while (alive()) {
      const r = next(s, chapter, tid);
      game.save();
      if (r.kind === 'shown') {
        await say(nodeLine(r.node));
        if (!alive()) return;
        if (r.chapterEnd) { showEnd(r.chapterEnd); return; }
        if (r.node.choices) continue; // 返事を選ぶ番へ（押さずにすぐ選択肢を出す）
        await waitTap();
        continue;
      }
      if (r.kind === 'choices') {
        const picked = await showChoices(r.node);
        if (!alive()) return;
        const { choice, affinity } = choose(s, chapter, tid, picked);
        game.save({ affinity: { id: r.node.speaker, amount: choice.affinity, result: affinity } });
        await say({
          kind: 'me', name: s.player.name, zhText: choice.zh, pinyin: choice.pinyin, ja: choice.ja,
        });
        await waitTap();
        if (!alive()) return;
        if (choice.grade !== 'natural' && choice.feedback) {
          sfx(choice.grade === 'ok' ? 'page' : 'wrong');
          await say({
            kind: 'line', who: r.node.speaker, name: CHARACTERS[r.node.speaker]?.name ?? '',
            face: choice.grade === 'ok' ? 'think' : 'troubled', ja: choice.feedback,
            voiceOf: { lang: 'ja', text: choice.feedback, who: r.node.speaker },
          });
          await waitTap();
        } else {
          sfx('correct');
        }
        continue;
      }
      if (r.kind === 'gate') { showGate(r.node, r.missing, r.missingFlags); return; }
      showFinished();
      return;
    }
  }

  function showChoices(node) {
    return new Promise((resolve) => {
      nextMark.hidden = true;
      const buttons = replyEntries(node.choices).map(([i, c]) => h('button', { class: 'reply reply--scene', onclick: (e) => { e.stopPropagation(); done(i); } },
        zh(c.zh, 'reply__zh'),
        h('span', { class: 'reply__py', lang: 'zh-Latn' }, c.pinyin),
        h('span', { class: 'reply__ja reply__hint', hidden: true }, c.ja)));
      const hintBtn = h('button', { class: 'chip chip--dark', onclick: (e) => {
        e.stopPropagation();
        choicesEl.querySelectorAll('.reply__hint').forEach((el) => { el.hidden = !el.hidden; });
      } }, '選択肢の訳を見る');
      choicesEl.replaceChildren(h('p', { class: 'scene__label' }, '返事を選ぶ', hintBtn), h('div', { class: 'replies' }, buttons));
      choicesEl.hidden = false;
      buttons[0].focus({ preventScroll: true });
      function done(i) {
        choicesEl.hidden = true;
        choicesEl.replaceChildren();
        resolve(i);
      }
    });
  }

  async function showGate(node, missing, flags = []) {
    await say({ kind: 'system', ja: node.ja });
    nextMark.hidden = true;
    if (!missing.length && flags.length) {
      gateEl.replaceChildren(
        node.hint && h('p', { class: 'field__hint' }, node.hint),
        h('button', { class: 'btn btn--primary', onclick: (e) => { e.stopPropagation(); game.go('explore'); } }, '探索へ'));
      gateEl.hidden = false;
      gateEl.querySelector('button').focus({ preventScroll: true });
      return;
    }
    const titles = missing.map((id) => `「${game.data.lessonById.get(id).title}」`).join('');
    gateEl.replaceChildren(
      h('p', { class: 'field__hint' }, `学ぶ束：${titles}`),
      h('button', {
        class: 'btn btn--primary',
        onclick: (e) => { e.stopPropagation(); game.go('learn', { lessonId: missing[0], returnTo: 'scene', returnParams: { thread: tid } }); },
      }, zh('竹简'), 'で学ぶ'));
    gateEl.hidden = false;
    gateEl.querySelector('button').focus({ preventScroll: true });
  }

  function showFinished() {
    nextMark.hidden = true;
    const others = chatNotices(s, chapter).filter(entry => entry.kind !== 'reply');
    gateEl.replaceChildren(
      h('p', {}, 'この場面はここまで。'),
      others.length > 0 && h('p', { class: 'field__hint' }, '传音に新しいメッセージが届いている。'),
      h('button', { class: 'btn btn--primary', onclick: (e) => { e.stopPropagation(); game.go('base', { welcome: true }); } }, '野営地へ'));
    gateEl.hidden = false;
    gateEl.querySelector('button').focus({ preventScroll: true });
  }

  function showEnd(end) {
    const guide = chapterInvite(game, chapter);
    nextMark.hidden = true;
    sfx('win');
    gateEl.replaceChildren(
      h('p', { class: 'result__big' }, `${chapter.title} クリア！`),
      end.reward?.coins ? h('p', {}, zh('铜钱'), ` +${end.reward.coins}`) : null,
      guide,
      h('button', { class: guide ? 'btn btn--ghost' : 'btn btn--primary',
        onclick: (e) => { e.stopPropagation(); game.go('base'); } }, guide ? 'あとで・野営地へ' : '野営地へ'));
    gateEl.hidden = false;
  }

  // ---------------- 履歴 ----------------
  function showLog() {
    const items = th.log.map((entry) => {
      const node = nodeOf(chapter, tid, entry.n);
      if (!node) return null;
      if (entry.c !== undefined) {
        const c = node.choices[entry.c];
        return h('li', { class: 'log__me' }, h('strong', {}, s.player.name), zh(c.zh), h('span', {}, c.ja));
      }
      const ln = nodeLine(node);
      if (ln.kind !== 'line') return h('li', { class: 'log__narr' }, ln.ja);
      return h('li', {}, h('strong', {}, zh(ln.name)),
        ln.writing && h('span', {}, '筆で紙に「見」を書いた。'),
        ln.zhText && zh(ln.zhText), ln.zhText && h('span', { class: 'log__py', lang: 'zh-Latn' }, ln.pinyin), h('span', {}, ln.ja));
    });
    const dialog = h('dialog', { class: 'dialog dialog--log', 'data-sfx': 'none' },
      h('h2', { class: 'group__title' }, '履歴'),
      h('ol', { class: 'log' }, items),
      h('div', { class: 'dialog__actions' }, h('button', { class: 'btn', onclick: () => dialog.close() }, '閉じる')));
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('.log').lastElementChild?.scrollIntoView({ block: 'end' });
  }

  // 始める（少し間をおいて背景を見せてから）
  queueMicrotask(async () => {
    actor.classList.add('is-away');
    await sleep(reducedMotion() ? 0 : 400);
    if (!alive()) return;
    // 返事を選ぶ途中で離れていたときは、相手の言葉をもう一度出す
    if (th.awaiting) await say(nodeLine(nodeOf(chapter, tid, th.awaiting)), false);
    if (alive()) run();
  });
  return root;
}
