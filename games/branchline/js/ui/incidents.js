// ============================================================
// 事故対応（設計書 4.5）
// 事故が起きた状態から始まり、目標を満たせば抜け出せたことになる。
// 抜け出したら「ほかのやり方」と「どれが安全か」を見せる。
// 途中の様子は state.incidents[問題].play にセーブする。
// ============================================================

import { h, toast, confirmDialog } from './dom.js';
import { createBench, createTabs, focusTerminalLater } from './bench.js';
import { chiefBox } from './chief.js';
import { rich } from './rich.js';
import { goalList, hintBox } from './goals.js';
import { Sandbox } from '../git/shell.js';
import { DATA } from '../core/data.js';
import { sfx } from '../core/sfx.js';
import { prepareScene, checkGoals, noteCommand, allMet } from '../systems/mission.js';
import { clearIncident } from '../systems/progress.js';

const LEVEL = ['', 'やさしい', 'ふつう', '手ごわい'];

/** 問題を始める（最初から） */
export async function enterIncident(game, id) {
  const inc = DATA.incidents.incidents.find((i) => i.id === id);
  const { sb } = await prepareScene(inc, null);
  const rec = game.state.incidents[id] ?? {};
  game.state.incidents[id] = { ...rec, play: { sb: sb.toJSON(), start: sb.toJSON(), sticky: {}, moves: 0, hints: 0, solved: false } };
  game.save();
  game.go('incident', { id });
}

// ゲームの解答は作業ツリーを書き換える場合がある。実機用には確認コマンドだけを示す。
export const checks = {
  'detached-commit': 'git log -1 --oneline --decorate',
  'commit-on-main': 'git branch -vv',
  'deleted-branch': 'git reflog -10',
  'stuck-merge': 'git status',
  'reset-hard-oops': 'git reflog -10',
  'secret-committed': 'git ls-files -- .env',
  'push-rejected': 'git branch -vv',
  'pull-conflict': 'git diff --name-only --diff-filter=U',
  'no-upstream': 'git branch -vv',
  'stale-branches': 'git branch --merged',
  'large-file': 'git diff --cached --stat',
  'two-machines': 'git status -sb',
  'price-conflict': 'git diff --name-only --diff-filter=U',
  'broken-test': 'git log -10 --oneline',
  'failed-check': 'gh pr checks',
};

function fieldNote(inc) {
  const cmd = checks[inc.id];
  const status = h('small', { role: 'status' });
  const code = h('code', { style: 'overflow-wrap:anywhere;user-select:all' }, cmd);
  return h('details', { class: 'guide__sec' },
    h('summary', { style: 'cursor:pointer' }, '現場メモ · ' + inc.title),
    h('p', {}, inc.lesson),
    h('p', {}, '作業先を確かめてから、まず状態を確認します。', inc.id === 'failed-check' ? ' GitHub CLI と対象の PR が必要です。' : ''),
    code, ' ', h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: async () => {
      try {
        await navigator.clipboard.writeText(cmd);
        status.textContent = 'コピーしました';
      } catch {
        status.textContent = 'コードを選択してコピーしてください';
      }
    } }, '確認コマンドをコピー'), status);
}

export function incidentsScreen(game) {
  const st = game.state;
  const list = DATA.incidents.incidents;
  const solved = list.filter((i) => st.incidents[i.id]?.cleared).length;
  return h('section', { class: 'screen incidents' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
    ),
    h('div', {},
      h('p', { class: 'hq__kicker' }, 'Branch Line ／ Incidents'),
      h('h1', { class: 'screen__title', tabindex: '-1' }, '事故対応'),
    ),
    chiefBox([DATA.incidents.intro, `今のところ ${list.length} 問。${solved} 問を抜け出した。`]),
    h('ol', { class: 'inc-list' }, list.map((inc) => {
      const rec = st.incidents[inc.id];
      return h('li', { class: `inc-card${rec?.cleared ? ' is-cleared' : ''}` },
        h('div', { class: 'inc-card__text' },
          h('h2', { class: 'inc-card__name' }, inc.title,
            h('span', { class: `badge ${rec?.cleared ? 'badge--ok' : 'badge--wip'}` }, rec?.cleared ? `抜け出した（最少 ${rec.best} 手）` : 'まだ')),
          h('p', { class: 'inc-card__meta' }, `${LEVEL[inc.level]}・${inc.ch.replace('ch', '')}章まで進むと解きやすい`),
          h('p', { class: 'inc-card__story' }, inc.story[0]),
          rec?.cleared && fieldNote(inc)),
        h('div', { class: 'inc-card__actions' },
          rec?.play && !rec.play.solved ? h('button', { type: 'button', class: 'btn btn--primary btn--small', onclick: () => game.go('incident', { id: inc.id }) }, '続きから') : null,
          h('button', { type: 'button', class: `btn ${rec?.play && !rec.play.solved ? 'btn--ghost' : 'btn--primary'} btn--small`, onclick: () => enterIncident(game, inc.id) }, rec?.cleared ? 'もう一度' : '挑む')));
    })),
  );
}

export function incidentScreen(game, { id } = {}) {
  const inc = DATA.incidents.incidents.find((i) => i.id === id);
  const rec = game.state.incidents[id];
  if (!inc || !rec?.play) {
    queueMicrotask(() => (inc ? enterIncident(game, id) : game.go('incidents')));
    return h('p', { class: 'boot' }, '準備中…');
  }
  const play = rec.play;
  const sandbox = new Sandbox(play.sb);
  let root = null;
  const tabs = createTabs(() => root, { onTerm: () => bench.terminal.focus() });
  const goals = goalList(inc.goals);
  const moves = h('span', { class: 'mono' }, String(play.moves));
  const doneBox = h('div', { class: 'done', hidden: true, 'aria-live': 'polite' });

  const bench = createBench({
    sandbox,
    showTab: (t) => tabs.set(t),
    onChange: async ({ result, line } = {}) => {
      play.sb = sandbox.toJSON();
      if (line !== undefined) {
        if (!/^(clear|help|git help)$/.test(line.trim())) play.moves += 1;
        moves.textContent = String(play.moves);
        noteCommand(inc.goals, line, result.code, play.sticky);
      }
      await evaluate();
      game.save();
    },
  });

  async function evaluate() {
    const results = await checkGoals(sandbox, inc.goals, { sticky: play.sticky });
    goals.update(results);
    if (allMet(results) && !play.solved) {
      play.solved = true;
      const first = clearIncident(game.state, id, play.moves);
      game.state.incidents[id].play = play; // 抜け出したあとの様子も、画面を離れるまでは見られるように
      sfx.play('depart');
      toast(first ? '抜け出した！ 運用ルール帳に項目が増えるかもしれない' : '抜け出した！');
      showDone();
      if (window.matchMedia?.('(max-width: 1099px)').matches) tabs.set('guide');
    }
  }

  function showDone() {
    const r = game.state.incidents[id];
    doneBox.hidden = false;
    doneBox.replaceChildren(
      chiefBox(`抜け出した。${play.moves} 手だ（これまでの最少は ${r.best} 手）。${inc.lesson}`, { small: true }),
      h('section', { class: 'guide__sec' },
        fieldNote(inc),
        h('h3', { class: 'guide__title' }, 'ほかのやり方'),
        h('ul', { class: 'alts' }, inc.alternatives.map((a) => h('li', { class: `alts__item ${a.safe ? 'is-safe' : 'is-risky'}` },
          h('span', { class: `badge ${a.safe ? 'badge--ok' : 'badge--danger'}` }, a.safe ? '安全' : '危ない'),
          h('div', { class: 'alts__cmds' }, a.cmds.map((c) => h('code', {}, c))),
          h('p', { class: 'alts__text' }, rich(a.text)))))),
      h('div', { class: 'done__actions' },
        h('button', { type: 'button', class: 'btn btn--primary', onclick: () => game.go('incidents') }, '事故対応の一覧へ'),
        h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => enterIncident(game, id) }, 'もう一度')),
    );
  }

  async function restart() {
    const ok = await confirmDialog({ title: '最初からやり直しますか？', body: '事故が起きた直後の状態に戻ります。手数も0に戻ります。', ok: 'やり直す' });
    if (ok) enterIncident(game, id);
  }

  const guide = h('aside', { class: 'yard__panel yard__guide chap-guide', id: 'yard-guide', role: 'tabpanel', 'aria-labelledby': 'yard-tab-guide' },
    chiefBox(inc.story, { small: true }),
    h('section', { class: 'guide__sec guide__sec--goals' },
      h('h3', { class: 'guide__title' }, '抜け出す条件', h('span', { class: 'guide__ch' }, '手数 ', moves)),
      goals.el,
      hintBox(inc.hints, play.hints, (n) => { play.hints = n; game.save(); })),
    doneBox,
    h('p', { class: 'guide__foot' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: restart }, '最初からやり直す')),
  );

  root = h('section', { class: 'screen yard chap', 'data-tab': 'guide' },
    h('header', { class: 'yard__bar' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('incidents') }, '← 事故対応の一覧'),
      h('div', { class: 'yard__heading' },
        h('p', { class: 'hq__kicker' }, `事故対応・${LEVEL[inc.level]}`),
        h('h1', { class: 'screen__title', tabindex: '-1' }, inc.title),
      ),
    ),
    tabs.el,
    h('div', { class: 'yard__grid' }, guide, bench.center, bench.right),
  );

  tabs.set('guide');
  bench.terminal.note('（模型）事故が起きた直後です。まず git status で様子を見てみましょう。');
  bench.refresh().then(evaluate).then(() => { if (play.solved) showDone(); });
  focusTerminalLater(root, bench.terminal);
  return root;
}
