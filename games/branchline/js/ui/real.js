// ============================================================
// 実地ミッションの画面（設計書 4.4・4.8）
// 自分の PC で打つ手順を見せ、出力を貼ってもらって判定する。
//   - 貼った文字は保存しない（画面を離れると消える）。残すのは判定の結果だけ。
//   - 鍵らしい文字列が入っていたら、判定もせずに欄を空にして警告する。
// ============================================================

import { h, toast, formatDateTime } from './dom.js';
import { review } from './review.js';
import { fill } from './bench.js';
import { chiefBox } from './chief.js';
import { rich } from './rich.js';
import { DATA } from '../core/data.js';
import { sfx } from '../core/sfx.js';
import { judgePaste } from '../systems/realcheck.js';
import {
  parseRepoRef, readRepo, API_JUDGES, apiErrorText,
} from '../systems/hubapi.js';
import { passReal, PLAYABLE } from '../systems/progress.js';
import { compareStart, ensureNet, judgeNetmap } from '../systems/netmap.js';
import { netOptions } from './netview.js';

const MARK = { ok: '✓', warn: '!', ng: '×' };

export function realScreen(game, ch, rec, { cleared = null } = {}) {
  const scene = ch.scenes[ch.scenes.length - 1];
  const nextId = PLAYABLE[PLAYABLE.indexOf(ch.id) + 1];

  const area = h('textarea', {
    class: 'real__paste mono', rows: 10, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off',
    'aria-label': `${scene.command} の出力を貼る欄`, placeholder: `ここに ${scene.command} の出力を貼る`,
  });
  const result = h('div', { class: 'real__result', 'aria-live': 'polite' });
  const status = h('p', { class: 'real__status' });

  function renderStatus() {
    status.replaceChildren(...(rec.real?.passed
      ? [h('span', { class: 'badge badge--ok' }, '合格'), ` ${formatDateTime(rec.real.at)} に合格。駅の銘板を授与済み。${scene.check === 'netmap' ? 'もう一度判定することもできます。' : 'もう一度貼って確かめることもできます。'}`]
      : [h('span', { class: 'badge badge--wip' }, 'まだ'), ' 合格すると、指令室の路線図のこの章の駅に銘板が付きます。']));
  }

  function judge() {
    const text = area.value;
    if (!text.trim()) {
      result.replaceChildren(h('p', { class: 'real__msg is-ng' }, '欄が空です。ターミナルに出た文字を全部選んでコピーし、貼ってください。'));
      return;
    }
    const r = judgePaste(scene.check, text);
    if (r.blocked) {
      area.value = ''; // 鍵らしいものは画面にも残さない
      sfx.play('error');
      result.replaceChildren(h('div', { class: 'real__secret', role: 'alert' },
        h('p', {}, h('strong', {}, '鍵やトークンらしい文字列が入っていました。判定せずに欄を空にしました（保存もしていません）。')),
        h('ul', {}, r.secrets.map((s) => h('li', {}, s))),
        h('p', {}, `貼るのは ${scene.command} の出力だけにしてください。鍵・トークン・パスワードは、ゲームにも人にも見せないものです。もし本物の鍵を貼ってしまったなら、念のため発行元（GitHub の Settings など）で無効にして作り直すと安心です。`),
      ));
      return;
    }
    const head = r.pass
      ? h('p', { class: 'real__msg is-ok' }, h('strong', {}, '合格。'), ` ${ch.no}章「${ch.name}」の駅に銘板を授与する。`)
      : h('p', { class: 'real__msg is-ng' }, h('strong', {}, 'まだ合格ではありません。'), ' 下の「×」を直してから、もう一度貼ってください。');
    fill(result, head, renderItems(r), r.pass && scene.after ? h('p', { class: 'real__after' }, rich(scene.after)) : null);
    // 貼った URL から、公開 API の欄を補う（画面の中だけ。保存しない）
    if (r.repoRef && apiInput && !apiInput.value) apiInput.value = r.repoRef;
    award(r);
  }

  function award(r) {
    if (r.pass) {
      const first = passReal(game.state, ch.id, r.facts);
      game.save();
      sfx.play(first ? 'depart' : 'ok');
      if (first) toast(`銘板を授与：${ch.no}章「${ch.name}」`);
      renderStatus();
    } else {
      sfx.play('error');
    }
  }

  function renderItems(r) {
    return h('ul', { class: 'real__items' }, r.items.map((it) => h('li', { class: `real__item is-${it.level}` },
      h('span', { class: 'real__mark', 'aria-hidden': 'true' }, MARK[it.level]),
      h('span', { class: 'visually-hidden' }, { ok: 'よい：', warn: '直すとよい：', ng: '足りない：' }[it.level]),
      h('span', { class: 'real__text' }, it.text,
        it.fix ? h('span', { class: 'real__fix' }, '直すコマンド：', copyable(it.fix)) : null))));
  }

  // ---------- 公開 API で確かめる（公開した練習用リポジトリ） ----------
  let apiInput = null;
  const apiResult = h('div', { class: 'real__result', 'aria-live': 'polite' });
  let apiBusy = false;
  async function judgeApi(btn) {
    if (apiBusy) return;
    const ref = parseRepoRef(apiInput.value);
    if (!ref) {
      apiResult.replaceChildren(h('p', { class: 'real__msg is-ng' }, '「ユーザー名/branchline-practice」か、リポジトリの URL（https://github.com/…）を入れてください。'));
      return;
    }
    apiBusy = true;
    btn.disabled = true;
    apiResult.replaceChildren(h('p', { class: 'real__msg' }, 'GitHub に問い合わせています…'));
    try {
      const res = await readRepo(scene.api, ref);
      if (!res.ok) {
        sfx.play('error');
        apiResult.replaceChildren(h('p', { class: 'real__msg is-ng' }, apiErrorText(res)));
        return;
      }
      const r = API_JUDGES[scene.api](res.data);
      fill(apiResult,
        r.pass
          ? h('p', { class: 'real__msg is-ok' }, h('strong', {}, '合格。'), ` 本社の様子から確かめました。${ch.no}章「${ch.name}」の駅に銘板を授与する。`)
          : h('p', { class: 'real__msg is-ng' }, h('strong', {}, 'まだ合格ではありません。'), ' 下の「×」を直してから、もう一度押してください。'),
        renderItems(r),
        res.remaining !== null ? h('p', { class: 'field__hint' }, `公開 API は、この1時間にあと ${res.remaining} 回読めます。`) : null);
      award(r);
    } finally {
      apiBusy = false;
      btn.disabled = false;
    }
  }

  function apiSection() {
    if (!scene.api) return null;
    apiInput = h('input', {
      type: 'text', class: 'field__input mono', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off',
      placeholder: 'ユーザー名/branchline-practice', 'aria-label': '練習用リポジトリ（ユーザー名/名前 か URL）',
    });
    const btn = h('button', { type: 'button', class: 'btn btn--primary', onclick: () => judgeApi(btn) }, '公開 API で確かめる');
    return h('section', { class: 'group' },
      h('h2', { class: 'group__title' }, 'または：公開したリポジトリを GitHub から読んで確かめる'),
      h('p', { class: 'field__hint' }, rich('練習用リポジトリを **公開（Public）** にしていれば、GitHub の公開 API（鍵なしで誰でも読める窓口）で、本社の様子を直接確かめられます。押したときだけ GitHub に問い合わせます（1時間に60回まで）。入れた名前は保存しません。')),
      h('div', { class: 'field__row' }, apiInput, btn),
      apiResult,
    );
  }

  // ---------- 6章：自分の路線網で判定する（貼り付けのかわり） ----------
  function openingReview() {
    const net = ensureNet(game.state);
    const cmp = compareStart(net, netOptions(game.state));
    return h('section', { class: 'group' },
      h('h2', {}, '出発点から開業まで'),
      h('p', {}, cmp.rescanned.length
        ? `要確認の診断　出発点 ${cmp.startCount} 件 → 今 ${cmp.nowCount} 件（再点検した計算機 ${cmp.rescanned.length} 台）`
        : '同じ計算機で再点検した記録を読み込むと、ここで出発点と比べられます。'),
      h('div', { class: 'field__row' },
        h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => game.go('netmap') }, '自分の路線網を開く'),
        h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => game.go('rulebook') }, '運用ルール帳を開く')));
  }

  function netmapSection() {
    const net = ensureNet(game.state);
    const machines = Object.keys(net.latest);
    const box = h('div', { class: 'real__result', 'aria-live': 'polite' });
    return h('section', { class: 'group' },
      h('h2', { class: 'group__title' }, '自分の路線網で判定する'),
      h('p', { class: 'field__hint' }, rich(scene.privacy)),
      h('p', { class: 'real__status' }, machines.length
        ? `読み込んだ計算機：${machines.join('・')}（診断は「自分の路線網」で見られます）`
        : 'まだ路線網を読み込んでいません。'),
      h('div', { class: 'field__actions' },
        h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => game.go('netmap') }, '自分の路線網を開く'),
        h('button', {
          type: 'button', class: 'btn btn--primary',
          onclick: () => {
            const r = judgeNetmap(net, netOptions(game.state));
            fill(box,
              r.pass
                ? h('p', { class: 'real__msg is-ok' }, h('strong', {}, '合格。'), ` 君の路線網が一歩整った。${ch.no}章「${ch.name}」の駅に銘板を授与する。`)
                : h('p', { class: 'real__msg is-ng' }, h('strong', {}, 'まだ合格ではありません。'), ' 下の「×」を片付けてから、もう一度押してください。'),
              renderItems(r),
              r.pass && scene.after ? h('p', { class: 'real__after' }, rich(scene.after)) : null);
            award(r);
          },
        }, '判定する')),
      box,
      status);
  }

  renderStatus();

  return h('section', { class: 'screen real' },
    h('header', { class: 'yard__bar' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('chapters') }, '← 章の一覧'),
      h('div', { class: 'yard__heading' },
        h('p', { class: 'hq__kicker' }, `${ch.no}章「${ch.name}」／ 実地ミッション`),
        h('h1', { class: 'screen__title', tabindex: '-1' }, scene.title),
      ),
    ),

    cleared ? h('div', { class: 'cleared', role: 'status' },
      h('p', { class: 'cleared__title' }, `${ch.no}章「${ch.name}」クリア`),
      chiefBox(ch.clear),
      h('ul', { class: 'cleared__list' },
        cleared.added ? h('li', {}, `用語カードに ${cleared.added} 枚加わりました（指令室の「用語カード」）。`) : null,
        h('li', {}, '運用ルール帳に、書ける項目が増えました。'),
        h('li', {}, '指令室の路線図で、この章の駅に明かりがつきました。'),
      ),
    ) : h('p', { class: 'real__cleared' }, h('span', { class: 'badge badge--ok' }, 'クリア済み'), ` ${ch.no}章の模型の場面は終わっています。`),

    review(ch.id),
    chiefBox(scene.lines),
    ch.id === 'final' ? openingReview() : null,

    h('section', { class: 'group real__steps' },
      h('h2', { class: 'group__title' }, '自分の PC でやること'),
      h('ol', { class: 'steps' }, scene.steps.map((st) => h('li', { class: 'steps__item' },
        h('p', { class: 'steps__text' }, rich(st.text)),
        st.ps ? [h('p', {}, 'PowerShell'), copyable(st.ps), h('p', {}, 'Git Bash / macOS')] : null,
        st.cmd ? copyable(st.cmd) : null))),
    ),

    scene.check === 'netmap' ? netmapSection() : h('section', { class: 'group' },
      h('h2', { class: 'group__title' }, '出力を貼る'),
      h('p', { class: 'field__hint' }, rich(scene.privacy)),
      area,
      h('div', { class: 'field__actions' },
        h('button', { type: 'button', class: 'btn btn--primary', onclick: judge }, '判定する'),
        h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => { area.value = ''; result.replaceChildren(); area.focus(); } }, '欄を空にする'),
      ),
      result,
      status,
    ),

    apiSection(),

    h('footer', { class: 'real__foot' },
      h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => game.go('hq') }, '指令室へ'),
      nextId && DATA.chapters[nextId] ? h('button', {
        type: 'button', class: 'btn btn--primary', onclick: () => game.go('chapters', { focus: nextId }),
      }, `次の章へ（${DATA.chapters[nextId].no}章「${DATA.chapters[nextId].name}」）`) : null,
    ),
  );
}

/** コマンドとコピーのボタン */
export function copyable(cmd) {
  const code = h('code', { class: 'copy__code' }, cmd);
  return h('span', { class: 'copy' }, code,
    h('button', {
      type: 'button', class: 'btn btn--ghost btn--small copy__btn',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(cmd);
          toast('コピーしました');
        } catch {
          const range = document.createRange();
          range.selectNodeContents(code);
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(range);
          toast('選びました。Ctrl+C（Mac は ⌘+C）でコピーしてください');
        }
      },
    }, 'コピー'));
}
