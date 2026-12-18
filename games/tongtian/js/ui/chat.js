import { chapterInvite } from './invitations.js';
// ============================================================
// 传音（チャット）の画面（設計書 4.3）
// スレッドの一覧 → トーク画面。進行の計算は systems/chat.js
// ============================================================

import { h, zh, playButton, sleep, reducedMotion } from './dom.js';
import { speak } from '../core/audio.js';
import { CHARACTERS } from '../systems/companions.js';
import { ensureThreads, next, choose, replyEntries, nodeOf, chatNotice, isScene, currentChapter, allChaptersDone } from '../systems/chat.js';
import { faceIcon } from './portraits.js';

const chapterOf = (game) => currentChapter(game.state, game.data);

export function chatScreen(game, params = {}) {
  const chapter = chapterOf(game);
  ensureThreads(game.state, chapter);
  if (params.thread && isScene(chapter, params.thread)) {
    queueMicrotask(() => game.go('scene', { thread: params.thread }));
    return h('div');
  }
  if (params.thread && game.state.chat.threads[params.thread]) return talkView(game, chapter, params.thread);
  return threadList(game, chapter);
}

// ------------------------------------------------------------
// スレッドの一覧
// ------------------------------------------------------------
function threadList(game, chapter) {
  const s = game.state;
  // 会って話す場面（scene）は传音には出さない
  const ids = Object.keys(chapter.threads).filter((tid) => s.chat.threads[tid] && !isScene(chapter, tid));
  return h('section', { class: 'screen chatlist' },
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '← 野営地へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('传音'), ' ', h('small', {}, 'チャット')),
    h('ul', { class: 'threads' },
      ids.map((tid) => {
        const th = s.chat.threads[tid];
        const last = lastPreview(chapter, tid, th);
        const notice = chatNotice(s, chapter, tid);
        return h('li', {},
          h('button', { class: 'thread', onclick: () => game.go('chat', { thread: tid }) },
            avatar(tid),
            h('span', { class: 'thread__body' },
              h('span', { class: 'thread__name' }, zh(CHARACTERS[tid]?.name ?? chapter.threads[tid].name)),
              h('span', { class: 'thread__last' }, notice ? noticePreview(s, chapter, tid, notice) : last),
            ),
            notice && noticeDot(notice),
            th.done && h('span', { class: 'thread__done' }, '済'),
          ));
      }),
    ),
    allChaptersDone(s, game.data) && h('p', { class: 'notice' }, '第1層の物語を踏破。野営地から词海へ進めます。'),
  );
}

export const NOTICE_TEXT = { new: '新しいメッセージ', ready: '会話を再開できます', reply: '返信待ち' };

export function noticePreview(state, chapter, id, kind) {
  if (kind === 'new') {
    const node = nodeOf(chapter, id, state.chat.threads[id].at);
    if (node?.zh && node.zh.length <= 16) return zh(node.zh);
  }
  return NOTICE_TEXT[kind];
}

export function noticeDot(kind) {
  return h('span', { class: 'chat-dot chat-dot--' + kind, role: 'img', 'aria-label': NOTICE_TEXT[kind] });
}

function lastPreview(chapter, tid, th) {
  for (let i = th.log.length - 1; i >= 0; i--) {
    const node = nodeOf(chapter, tid, th.log[i].n);
    if (th.log[i].c !== undefined) return `あなた：${node.choices[th.log[i].c].zh}`;
    if (node?.zh) return node.zh;
    if (node?.ja) return node.ja;
  }
  return '新しいメッセージ';
}

function avatar(id) {
  return faceIcon(id, { fallback: CHARACTERS[id], cls: 'avatar' });
}

// ------------------------------------------------------------
// トーク画面
// ------------------------------------------------------------
function talkView(game, chapter, tid) {
  const s = game.state;
  const th = s.chat.threads[tid];
  // 入力中に戻った場合は、表示していないメッセージを未読のまま残す。

  const st = s.settings;
  const log = h('div', { class: 'talk__log', 'aria-live': 'polite' });
  const dock = h('div', { class: 'talk__dock' });
  let fast = reducedMotion();
  const token = {}; // 画面を離れたら進行を止めるための目印
  game.chatToken = token;
  const alive = () => game.current === 'chat' && game.chatToken === token;

  const root = h('section', {
    class: `screen talk ${st.showPinyin ? '' : 'talk--no-py'} ${st.showJa ? '' : 'talk--no-ja'}`,
  },
    h('header', { class: 'talk__head' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('chat') }, '←'),
      avatar(tid),
      h('h1', { class: 'talk__name', tabindex: '-1' }, zh(CHARACTERS[tid]?.name ?? chapter.threads[tid].name)),
      toggleBtn('拼音', 'ピンインの表示', 'showPinyin', 'talk--no-py'),
      toggleBtn('訳', '日本語訳の表示', 'showJa', 'talk--no-ja'),
    ),
    log,
    dock,
  );

  function toggleBtn(label, aria, key, cls) {
    const b = h('button', { class: 'chip', 'aria-pressed': String(st[key]), 'aria-label': aria }, label);
    b.addEventListener('click', () => {
      st[key] = !st[key];
      b.setAttribute('aria-pressed', String(st[key]));
      root.classList.toggle(cls, !st[key]);
      game.save();
    });
    return b;
  }

  // タップで、残りのメッセージをすぐに出す
  log.addEventListener('click', () => { fast = true; });

  // これまでのやりとりを描く
  for (const entry of th.log) log.append(...entryView(chapter, tid, entry));
  queueMicrotask(() => { scrollDown(true); pump(); });

  function scrollDown(instant = false) {
    const target = document.scrollingElement;
    target.scrollTo({ top: target.scrollHeight, behavior: instant || reducedMotion() ? 'auto' : 'smooth' });
  }

  /** 止まるところまで進める */
  async function pump() {
    dock.replaceChildren();
    while (alive()) {
      const peek = th.awaiting ? null : nodeOf(chapter, tid, th.at);
      // 相手の発言の前は「入力中…」を少し見せる
      if (peek && (peek.type ?? 'message') === 'message' && !fast) {
        const typing = h('div', { class: 'msg msg--typing' }, avatar(peek.speaker), h('span', { class: 'typing' }, h('i'), h('i'), h('i')));
        log.append(typing);
        scrollDown();
        await sleep(Math.min(1400, 450 + (peek.zh ?? peek.ja ?? '').length * 25));
        typing.remove();
        if (!alive()) return;
      } else if (peek && !fast) {
        await sleep(350);
        if (!alive()) return;
      }

      const r = next(s, chapter, tid);
      if (r.kind === 'shown') {
        log.append(...entryView(chapter, tid, th.log[th.log.length - 1]));
        game.save();
        scrollDown();
        if (r.chapterEnd) { showEnd(r.chapterEnd); return; }
        continue;
      }
      if (r.kind === 'choices') { showChoices(r.node); return; }
      if (r.kind === 'gate') { showGate(r.node, r.missing, r.missingFlags); return; }
      showFinished();
      return;
    }
  }

  function showChoices(node) {
    fast = reducedMotion();
    const buttons = replyEntries(node.choices).map(([i, c]) => h('button', {
      class: 'reply', onclick: () => pick(i),
    },
      zh(c.zh, 'reply__zh'),
      h('span', { class: 'reply__py msg__py', lang: 'zh-Latn' }, c.pinyin),
      h('span', { class: 'reply__ja reply__hint', hidden: true }, c.ja),
    ));
    const hintBtn = h('button', { class: 'chip', onclick: () => {
      dock.querySelectorAll('.reply__hint').forEach((el) => { el.hidden = !el.hidden; });
    } }, '選択肢の訳を見る');
    dock.replaceChildren(
      h('p', { class: 'dock__label' }, '返信を選ぶ', hintBtn),
      h('div', { class: 'replies' }, buttons),
    );
    scrollDown();
    buttons[0].focus({ preventScroll: true });

    function pick(i) {
      buttons.forEach((b) => { b.disabled = true; });
      const { choice, affinity } = choose(s, chapter, tid, i);
      log.append(...entryView(chapter, tid, th.log[th.log.length - 1]));
      game.save({ affinity: { id: node.speaker, amount: choice.affinity, result: affinity } });
      scrollDown();
      pump();
    }
  }

  function showGate(node, missing, flags = []) {
    if (!missing.length && flags.length) {
      // 探索で何かをするまで待つ
      dock.replaceChildren(h('div', { class: 'gate' },
        h('p', {}, node.ja),
        flags.includes('a4DoorOpen') && !s.inventory.equipment.includes('qingtongbi') &&
          h('button', { class: 'btn', onclick: () => game.go('craft', { door: true }) }, '青铜笔の作り方を見る'),
        node.hint && h('p', { class: 'field__hint' }, node.hint),
        h('button', { class: 'btn btn--primary', onclick: () => game.go('explore') }, '探索へ'),
      ));
      scrollDown();
      return;
    }
    const titles = missing.map((id) => `「${game.data.lessonById.get(id).title}」`).join('');
    dock.replaceChildren(h('div', { class: 'gate' },
      h('p', {}, node.ja),
      h('p', { class: 'field__hint' }, `学ぶ束：${titles}`),
      h('button', {
        class: 'btn btn--primary',
        onclick: () => game.go('learn', { lessonId: missing[0], returnTo: 'chat', returnParams: { thread: tid } }),
      }, zh('竹简'), 'で学ぶ'),
    ));
    scrollDown();
  }

  function showFinished() {
    const others = Object.entries(s.chat.threads).filter(([id, t]) => id !== tid && !t.done);
    dock.replaceChildren(h('div', { class: 'gate' },
      h('p', {}, 'このトークはここまで。'),
      others.length > 0 && h('button', { class: 'btn btn--primary', onclick: () => game.go('chat', { thread: others[0][0] }) },
        `${CHARACTERS[others[0][0]]?.name ?? ''}のトークへ`),
      h('button', { class: 'btn btn--ghost', onclick: () => game.go('chat') }, '一覧へ'),
    ));
  }

  function showEnd(end) {
    const guide = chapterInvite(game, chapter);
    dock.replaceChildren(h('div', { class: 'gate gate--end' },
      h('p', { class: 'result__big' }, `${chapter.title} クリア！`),
      end.reward?.coins ? h('p', {}, zh('铜钱'), ` +${end.reward.coins}`) : null,
      guide ?? h('p', { class: 'field__hint' }, allChaptersDone(s, game.data)
        ? '词海の八つの島で銅印を集めると、第2層への階段が開きます。' : '野営地へ戻ると、次の章が始まります。'),
      h('button', { class: guide ? 'btn btn--ghost' : 'btn btn--primary', onclick: () => game.go('base') },
        guide ? 'あとで・野営地へ' : '野営地へ'),
    ));
    scrollDown();
  }

  return root;
}

/** log の1件を描く（返信を選んだ件は、自分の吹き出し＋直し方） */
export function entryView(chapter, tid, entry) {
  const node = nodeOf(chapter, tid, entry.n);
  if (!node) return [];
  const type = node.type ?? 'message';

  if (entry.c !== undefined) {
    const c = node.choices?.[entry.c];
    if (!c) return [];
    const out = [h('div', { class: 'msg msg--me' },
      h('div', { class: 'bubble bubble--me' },
        h('p', { class: 'msg__zh' }, zh(c.zh)),
        h('p', { class: 'msg__py', lang: 'zh-Latn' }, c.pinyin),
        h('p', { class: 'msg__ja' }, c.ja),
      ),
    )];
    if (c.grade !== 'natural' && c.feedback) {
      out.push(h('div', { class: `feedback feedback--${c.grade}` },
        h('span', { class: 'feedback__mark' }, c.grade === 'ok' ? '△' : '✎'),
        h('span', {}, c.feedback)));
    }
    return out;
  }

  if (type === 'narration' || type === 'close' || type === 'end') {
    return [h('p', { class: 'msg msg--narration' }, node.ja)];
  }
  if (type === 'gate') {
    return [h('p', { class: 'msg msg--system' }, node.needFlags?.length ? `✓ ${node.doneText ?? '達成した'}` : '✓ 竹简で学んだ')];
  }

  // 相手の発言
  const bubble = node.zh
    ? h('div', { class: 'bubble' },
      h('p', { class: 'msg__zh' }, zh(node.zh), playButton(() => speak(node.zh, { profile: CHARACTERS[node.speaker]?.voice }), '読み上げる', 'play--small')),
      h('p', { class: 'msg__py', lang: 'zh-Latn' }, node.pinyin),
      h('p', { class: 'msg__ja' }, node.ja))
    : h('div', { class: 'bubble bubble--ja' }, h('p', {}, node.ja));
  return [h('div', { class: 'msg' }, avatar(node.speaker), h('div', { class: 'msg__col' },
    h('span', { class: 'msg__name' }, zh(CHARACTERS[node.speaker]?.name ?? '')), bubble))];
}
