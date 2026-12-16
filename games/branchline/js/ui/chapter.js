// ============================================================
// 章の画面（設計書 4.2）
//   左：指令長のせりふ・説明・目標・ヒント　中央と右：作業台（ターミナル・路線図・3つの場所）
//   場面の種類：talk（説明を読む）・quiz（確認の問題）・task（模型で目標を満たす）・real（実地ミッション。real.js）
// 場面の途中の様子は state.chapters[章].play にセーブする（再読み込みしても続きから）。
// ============================================================

import { h, toast, confirmDialog } from './dom.js';
import { createBench, createTabs, focusTerminalLater, fill } from './bench.js';
import { chiefBox } from './chief.js';
import { renderBody, rich } from './rich.js';
import { goalList, hintBox, cmdList } from './goals.js';
import { realScreen } from './real.js';
import { Sandbox } from '../git/shell.js';
import { DATA } from '../core/data.js';
import { sfx } from '../core/sfx.js';
import {
  prepareScene, computeMarks, checkGoals, noteCommand, allMet,
} from '../systems/mission.js';
import { chapterRecord, clearChapter } from '../systems/progress.js';

/**
 * 場面に入る：その場面の始まりの PC を用意してセーブし、画面を出す。
 * prev：前の場面から続けて来たときの PC（なければ、その場面の準備だけで作る）
 */
export async function enterScene(game, chId, idx, { prev = null } = {}) {
  const ch = DATA.chapters[chId];
  const rec = chapterRecord(game.state, chId);
  const scene = ch.scenes[idx];
  let cleared = null;
  if (scene.kind === 'real') {
    // 模型の場面を全部終えた：章クリア（2回目からは記録だけ）
    const r = clearChapter(game.state, ch, DATA.glossary.terms);
    if (r.first) cleared = r;
    rec.play = null;
  } else {
    const { sb } = await prepareScene(scene, prev);
    rec.play = {
      sb: sb.toJSON(), start: sb.toJSON(), sticky: {}, marks: computeMarks(sb, scene.marks),
      solved: scene.kind === 'talk', hints: 0, answered: null,
    };
  }
  rec.scene = idx;
  rec.reached = Math.max(rec.reached ?? 0, idx);
  game.save();
  if (cleared) sfx.play('depart');
  game.go('chapter', { id: chId, cleared });
}

export function chapterScreen(game, { id, cleared = null } = {}) {
  const ch = DATA.chapters[id];
  if (!ch) return h('p', { class: 'notice notice--error' }, 'この章はまだ工事中です。');
  const rec = chapterRecord(game.state, id);
  const idx = Math.min(rec.scene ?? 0, ch.scenes.length - 1);
  const scene = ch.scenes[idx];
  if (scene.kind === 'real') return realScreen(game, ch, rec, { cleared });
  if (!rec.play) {
    // 途中の様子がない（古いセーブなど）：準備してから出し直す
    queueMicrotask(() => enterScene(game, id, idx));
    return h('p', { class: 'boot' }, '準備中…');
  }

  const play = rec.play;
  const sandbox = new Sandbox(play.sb);
  let root = null;
  const tabs = createTabs(() => root, { onTerm: () => bench.terminal.focus() });
  const goals = scene.kind === 'task' ? goalList(scene.goals) : null;
  const doneBox = h('div', { class: 'done', hidden: true, 'aria-live': 'polite' });

  const bench = createBench({
    sandbox,
    showTab: (t) => tabs.set(t),
    onChange: async ({ result, line } = {}) => {
      play.sb = sandbox.toJSON();
      if (scene.kind === 'task') await evaluate(result, line);
      game.save();
    },
  });

  async function evaluate(result, line) {
    if (line !== undefined) noteCommand(scene.goals, line, result.code, play.sticky);
    const results = await checkGoals(sandbox, scene.goals, { sticky: play.sticky, marks: play.marks });
    goals.update(results);
    if (allMet(results) && !play.solved) {
      play.solved = true;
      sfx.play('ok');
      toast('✓ 目標達成！　' + scene.title, 'arrival');
      showDone();
      if (window.matchMedia?.('(max-width: 1099px)').matches) tabs.set('guide');
    }
  }

  const next = ch.scenes[idx + 1];
  function showDone() {
    doneBox.hidden = false;
    fill(doneBox,
      scene.kind !== 'talk' ? h('strong', { class: 'arrival' }, '✓ 目標達成　' + (idx + 1) + ' / ' + ch.scenes.length) : null,
      scene.done ? chiefBox(scene.done, { small: true }) : null,
      next ? h('button', { type: 'button', class: 'btn btn--primary btn--wide', onclick: goNext },
        h('span', { class: 'btn__main' }, '次へ →'),
        h('span', { class: 'btn__sub' }, next.kind === 'real' ? `章のまとめと実地ミッション「${next.title}」` : next.title)) : null,
    );
  }

  async function goNext() {
    await enterScene(game, id, idx + 1, { prev: sandbox });
  }

  async function restart() {
    const ok = await confirmDialog({
      title: 'この場面をやり直しますか？',
      body: 'この場面で打ったコマンドの結果が消え、場面の始まりに戻ります。',
      ok: 'やり直す',
    });
    if (!ok) return;
    rec.play = { ...play, sb: play.start, sticky: {}, solved: false, answered: null };
    game.save();
    game.go('chapter', { id }, { keepPrevious: true });
  }

  async function jump(k) {
    if (k === idx) return;
    await enterScene(game, id, k);
  }

  // ---------- 左：説明 ----------
  const nav = h('nav', { class: 'scenes', 'aria-label': '場面' },
    h('ol', { class: 'scenes__list' }, ch.scenes.map((sc, k) => {
      const reachable = k <= (rec.reached ?? 0) && sc.kind !== 'real';
      return h('li', {},
        h('button', {
          type: 'button',
          class: `scenes__dot${k === idx ? ' is-current' : ''}${k < (rec.reached ?? 0) || (rec.cleared && sc.kind !== 'real') ? ' is-done' : ''}${sc.kind === 'real' ? ' is-real' : ''}`,
          disabled: !reachable && k !== idx,
          'aria-current': k === idx ? 'step' : null,
          title: `${k + 1}. ${sc.title}`,
          onclick: () => jump(k),
        }, h('span', { class: 'visually-hidden' }, `${k + 1}. ${sc.title}`)));
    })),
    h('span', { class: 'scenes__count' }, `${idx + 1} / ${ch.scenes.length}`),
  );

  let main;
  if (scene.kind === 'quiz') main = quizPart(scene, play, () => { play.solved = true; game.save(); showDone(); }, () => game.save());
  else if (scene.kind === 'talk') main = null;
  else {
    const commands =
      scene.cmds?.length ? h('section', { class: 'guide__sec' },
        h('h3', { class: 'guide__title' }, '使うコマンド'),
        h('p', { class: 'guide__lead' }, '押すと入力欄に入ります。Enter で実行。'),
        cmdList(scene.cmds, (c) => bench.useCommand(c))) : null;
    main = [
      h('section', { class: 'guide__sec guide__sec--goals' },
        h('h3', { class: 'guide__title' }, '目標'),
        goals.el,
        hintBox(scene.hints, play.hints, (n) => { play.hints = n; game.save(); })),
      commands,
    ];
  }
  const guide = h('aside', { class: 'yard__panel yard__guide chap-guide', id: 'yard-guide', role: 'tabpanel', 'aria-labelledby': 'yard-tab-guide' },
    nav,
    chiefBox(scene.lines, { small: true }),
    scene.body ? h(scene.kind === 'task' ? 'details' : 'section', { class: 'guide__sec' },
      scene.kind === 'task' ? h('summary', { class: 'guide__title', title: '操作の意味と具体例を読む' }, '詳しい説明を読む') : null,
      renderBody(scene.body)) : null,
    main,
    doneBox,
    scene.kind === 'task' ? h('p', { class: 'guide__foot' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: restart }, 'この場面をやり直す')) : null,
  );

  root = h('section', { class: 'screen yard chap', 'data-mode': scene.kind !== 'task' ? 'read' : id === 'ch0' ? 'intro' : 'work', 'data-tab': 'guide' },
    h('header', { class: 'yard__bar' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('chapters') }, '← 章の一覧'),
      h('div', { class: 'yard__heading' },
        h('p', { class: 'hq__kicker' }, `${ch.no}章「${ch.name}」`),
        h('h1', { class: 'screen__title', tabindex: '-1' }, scene.title),
      ),
    ),
    scene.kind !== 'task' || id === 'ch0' ? h('button', {
      class: 'btn btn--ghost btn--small bench-toggle', 'aria-expanded': 'false',
      onclick: e => {
        const open = root.classList.toggle('show-bench');
        e.currentTarget.setAttribute('aria-expanded', String(open));
        e.currentTarget.textContent = open ? '説明に集中する' : '路線図・作業台を表示';
      },
    }, '路線図・作業台を表示') : null,
    tabs.el,
    h('div', { class: 'yard__grid' }, guide, bench.center, bench.right),
  );

  tabs.set('guide');
  if (scene.kind === 'task') {
    bench.terminal.note(`（模型）場面「${scene.title}」。目標を満たすと次へ進めます。`);
  }
  bench.refresh().then(() => (scene.kind === 'task' ? evaluate() : null)).then(() => {
    if (play.solved) showDone();
  });
  if (scene.kind === 'task') focusTerminalLater(root, bench.terminal);
  return root;
}

/** 確認の問題（正解すると次へ） */
function quizPart(scene, play, onSolved, onAnswer) {
  const why = h('p', { class: 'quiz__why', 'aria-live': 'polite' });
  const buttons = scene.choices.map((c, k) => h('button', {
    type: 'button', class: 'quiz__choice',
    onclick: () => answer(k),
  }, rich(c.text)));
  function answer(k, silent = false) {
    const c = scene.choices[k];
    play.answered = k;
    buttons.forEach((b, j) => {
      b.classList.toggle('is-picked', j === k);
      b.classList.toggle('is-right', j === k && !!c.correct);
      b.classList.toggle('is-wrong', j === k && !c.correct);
    });
    why.replaceChildren(h('strong', {}, c.correct ? '正解。' : 'ちがう。'), ' ', ...rich(c.why));
    why.className = `quiz__why ${c.correct ? 'is-right' : 'is-wrong'}`;
    if (!silent) sfx.play(c.correct ? 'ok' : 'error');
    if (c.correct) {
      buttons.forEach((b) => { b.disabled = true; });
      if (!silent) onSolved();
    } else {
      onAnswer();
    }
  }
  if (play.answered !== null && play.answered !== undefined) answer(play.answered, true);
  return h('section', { class: 'guide__sec quiz' },
    h('h3', { class: 'guide__title' }, '問題'),
    h('p', { class: 'quiz__q' }, rich(scene.question)),
    h('div', { class: 'quiz__choices' }, buttons),
    why,
  );
}
