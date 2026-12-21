// ============================================================
// お題の一覧と、お題1つの画面（設計書 3.2）
// ============================================================

import { h, toast } from './dom.js';
import { data } from '../core/data.js';
import { recordOf, setDone, setNote, doneCount, NOTE_MAX } from '../systems/records.js';

import { photoCheck } from './log.js';
import { fieldGuide } from './field-guide.js';
import { unlockCards } from '../systems/cards.js';

const MONTH_NAMES = ['', '1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

/** お題の一覧：段ごとに並べる。季節のお題は今月のものだけ */
export function themesScreen(app) {
  const month = new Date().getMonth() + 1;
  const shown = data.themes.filter((t) => t.month === null || t.month === month);
  const done = doneCount(app.state, shown);

  return h('section', { class: 'screen themes' },
    backTop(app),
    h('p', { class: 'kicker' }, 'Themes'),
    h('h1', { class: 'screen__title', tabindex: '-1' }, 'お題'),
    h('p', { class: 'lead' }, `やったお題 ${done} / ${shown.length}。上から順にやると、ダイヤルの使い方が一つずつ身につきます。`),
    data.levels.map((lv) => {
      const list = shown.filter((t) => t.level === lv);
      if (list.length === 0) return null;
      const label = lv === '季節' ? `季節（${MONTH_NAMES[month]}）` : lv;
      return h('section', { class: 'tlist' },
        h('h2', { class: 'tlist__title' }, label),
        h('ul', { class: 'tlist__items' },
          list.map((t) => {
            const r = recordOf(app.state, t.id);
            return h('li', {},
              h('button', { type: 'button', class: `titem ${r.done ? 'titem--done' : ''}`, onclick: () => app.go('theme', { id: t.id }) },
                h('span', { class: 'titem__check', 'aria-hidden': 'true' }, r.done ? '✓' : ''),
                h('span', { class: 'titem__main' },
                  h('span', { class: 'titem__title' }, t.title),
                  h('span', { class: 'titem__meta' }, `${featureTitle(t.feature)}・${t.limit}`)),
                r.done && h('span', { class: 'visually-hidden' }, '（やった）'),
              ));
          }),
        ),
      );
    }),
  );
}

/** お題1つの画面 */
export function themeScreen(app, { id } = {}) {
  const t = data.themeById.get(id);
  if (!t) {
    return h('section', { class: 'screen' }, backTop(app),
      h('h1', { class: 'screen__title', tabindex: '-1' }, 'お題が見つかりません'),
      h('p', { class: 'notice' }, 'リンクが古いか、お題が入れ替わったようです。'),
      h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => app.go('themes') }, 'お題の一覧へ'));
  }
  return h('section', { class: 'screen theme' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => app.go('themes') }, '← お題の一覧'),
    ),
    themeBody(app, t, { heading: 'h1' }),
  );
}

/**
 * お題の中身（お題1つの画面と、トップの「今日のお題」で共通）
 * @param {{heading?: 'h1'|'h2', compact?: boolean}} o  compact：トップ用に、手順とヒントを畳む
 */
export function themeBody(app, t, { heading = 'h1', compact = false } = {}) {
  const r = recordOf(app.state, t.id);
  const titleId = `theme-${t.id}-title`;

  // 保存に失敗した入力は画面に残し、確定済みの記録やカードには混ぜない。
  const retry = h('button', { type: 'button', hidden: true, class: 'btn btn--ghost btn--small' }, '未保存のメモをもう一度保存');
  function commit(change) {
    const previous = app.state;
    app.state = { ...previous, themes: { ...previous.themes }, glossary: { ...previous.glossary } };
    try {
      change(app.state);
      if (app.save()) return true;
    } catch (error) {
      app.state = previous;
      throw error;
    }
    app.state = previous;
    return false;
  }

  const doneBtn = h('button', {
    type: 'button', class: `btn ${r.done ? 'btn--ghost' : 'btn--primary'} stamp-btn`, 'aria-pressed': String(r.done),
    onclick: () => {
      if (!retry.hidden) { retry.focus(); return; }
      if (!commit(state => {
        setDone(state, t.id, !r.done);
        unlockCards(state, data.cards);
      })) return;
      toast(!r.done ? `「${t.title}」をやった！` : 'やった印を外しました');
      app.render(app.current, { id: t.id });
    },
  }, r.done ? 'やった印を外す' : 'やった！');

  const note = h('textarea', {
    id: `note-${t.id}`, class: 'field__text', rows: '3', maxlength: String(NOTE_MAX),
    placeholder: '例　2枚目は羽根がくっきり。次は少し遅くして動きを残す。',
  });
  note.value = r.note ?? '';
  const hint = h('p', { class: 'field__hint', role: 'status' }, '欄を離れると保存します。');
  note.addEventListener('input', () => { hint.textContent = '編集中 · 欄を離れると保存します。'; });
  function saveNote() {
    const saved = commit(state => setNote(state, t.id, note.value));
    if (saved && !retry.hidden) toast('メモを保存しました');
    retry.hidden = saved;
    hint.textContent = saved ? '✓ メモを保存しました' : 'まだ保存できていません。入力はこの欄に残っています。';
    return saved;
  }
  note.addEventListener('change', saveNote);
  retry.addEventListener('click', saveNote);

  const steps = h('ol', { class: 'steps' }, t.steps.map((s) => h('li', {}, s)));
  const hints = h('ul', { class: 'hints' }, t.hints.map((s) => h('li', {}, s)));
  const features = [t.feature, ...t.related].map((fid) => data.featureById.get(fid)).filter(Boolean);

  const shooting = h('h2', { class: 'sub', tabindex: '-1' }, '撮影中');
  const review = h('h2', { class: 'sub', tabindex: '-1' }, '帰宅後の比較・記録');

  return h('article', { class: `tcard ${r.done ? 'tcard--done' : ''}`, 'aria-labelledby': titleId },
    r.done && h('span', { class: 'tcard__stamp', 'aria-hidden': 'true' }, '済'),
    h('p', { class: 'tcard__level' }, t.level === '季節' ? `季節のお題・${t.month}月` : `${t.level}のお題`),
    h(heading, { id: titleId, class: 'tcard__title', tabindex: heading === 'h1' ? '-1' : null }, t.title),

    !compact && h('nav', { class: 'tcard__actions theme-jump', 'aria-label': 'お題の進め方' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => shooting.focus() }, '撮影中'),
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => review.focus() }, '帰宅後の比較・記録')),
    !compact && shooting,
    !compact && fieldGuide(t.id, r),

    h('dl', { class: 'formula' },
      h('div', {}, h('dt', {}, '機能'), h('dd', {}, featureTitle(t.feature))),
      h('div', {}, h('dt', {}, '被写体'), h('dd', {}, t.subject)),
      h('div', {}, h('dt', {}, '制約'), h('dd', {}, t.limit)),
    ),
    h('p', { class: 'tcard__aim' }, t.aim),

    compact
      ? h('details', { class: 'fold' }, h('summary', {}, '設定の手順とヒント'), steps, h('h3', { class: 'sub' }, 'ヒント'), hints)
      : [h('h2', { class: 'sub' }, '設定の手順'), steps, h('h2', { class: 'sub' }, 'ヒント'), hints],

    h('p', { class: 'look' }, h('span', { class: 'look__label' }, '撮ったら見るところ'), t.look),

    !compact && features.length > 0 && h('div', { class: 'related' },
      h('h2', { class: 'sub' }, '関係する解説'),
      h('ul', { class: 'chips' }, features.map((f) => h('li', {},
        h('button', { type: 'button', class: 'chip', onclick: () => app.go('feature', { id: f.id }) }, f.title))))),

    !compact && review,
    !compact && photoCheck(app, t, () => {
        note.focus({preventScroll:true});
        note.scrollIntoView({block:'center'});
      }),
    !compact && h('div', { class: 'field shot-note' },
      h('label', { class: 'field__label', for: `note-${t.id}` }, '撮影メモ'),
      note, hint,
      retry,
      h('p', { class: 'field__hint' }, app.testing ? '検証用メモは通常の記録と分けて保存します。' : 'メモはこの端末に保存します。クラウド保存や自動同期にも含まれます。'),
    ),

    h('div', { class: 'tcard__actions' },
      doneBtn,
      !compact && !app.testing && h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => app.go('log') }, '撮影の記録を見る'),
      compact && h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => app.go('theme', { id: t.id }) }, '撮影手順・記録へ'),
    ),
  );
}

function featureTitle(fid) {
  return data.featureById.get(fid)?.title ?? fid;
}

function backTop(app) {
  return h('div', { class: 'screen__top' },
    h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => app.go('top') }, '← トップへ'));
}
