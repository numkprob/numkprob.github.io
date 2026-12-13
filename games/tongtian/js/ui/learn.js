// ============================================================
// 竹简（新しい語を学ぶ。設計書 4.2）
// 束の一覧 → 白先生の説明 → 1語ずつのカード → 小テスト → 結果
// ============================================================

import { h, zh, ruby, playButton } from './dom.js';
import { speak, hasChineseVoice } from '../core/audio.js';
import { meaningLabel } from '../core/data.js';
import { SKILLS } from '../core/srs.js';
import { TONE_LABELS } from '../core/pinyin.js';
import { makeQuestion } from '../systems/quiz.js';
import { canLearn, finishLesson, isLessonLearned, newRemaining, learnedItems } from '../systems/learning.js';
import { requiredLessons, currentChapter } from '../systems/chat.js';
import { questionView } from './quizview.js';

export function learnScreen(game, params = {}) {
  if (params.lessonId) return lessonFlow(game, params);
  return lessonList(game, params);
}

/** 今の章の台本 */
const chapterOf = (game) => currentChapter(game.state, game.data);

// ------------------------------------------------------------
// 束の一覧
// ------------------------------------------------------------
function lessonList(game, params) {
  const s = game.state;
  const now = Date.now();
  const required = requiredLessons(s, chapterOf(game));
  const left = newRemaining(s, now);
  // 今の章までの束だけ出す（先の章の束は、その章になってから）
  const order = game.data.chapterOrder ?? [];
  const cur = order.indexOf(chapterOf(game)?.id);
  const visible = game.data.lessons.filter((l) => isLessonLearned(s, l.id) || order.indexOf(l.chapter) <= cur || cur < 0);

  return h('section', { class: 'screen learn' },
    topBar(game, params),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('竹简'), ' ', h('small', {}, '新しい語を学ぶ')),
    h('p', { class: 'lead' }, `今日はあと ${left} 語学べます（1日 ${s.settings.newPerDay} 語。設定で変えられます）。物語に必要な束は、上限を超えても学べます。`),
    h('ul', { class: 'lessons' },
      visible.map((l) => {
        const learned = isLessonLearned(s, l.id);
        const isRequired = required.has(l.id);
        const { ok, reason } = canLearn(s, l, now, isRequired);
        return h('li', {},
          h('button', {
            class: `lesson ${learned ? 'lesson--done' : ''} ${isRequired ? 'lesson--required' : ''}`,
            disabled: !ok && !learned,
            onclick: () => {
              if (learned) game.go('learn', { lessonId: l.id, reviewOnly: true, returnTo: params.returnTo });
              else game.go('learn', { lessonId: l.id, returnTo: params.returnTo });
            },
          },
            zh(l.zhTitle, 'lesson__zh'),
            h('span', { class: 'lesson__title' }, l.title),
            h('span', { class: 'lesson__meta' }, countLabel(l)),
            h('span', { class: 'lesson__state' },
              learned ? '学習済み（見直す）' : isRequired ? '物語に必要' : ok ? '学べる' : reason),
          ));
      }),
    ),
    h('p', { class: 'field__hint' }, '束は物語が進むと増えます。'),
  );
}

/** 束の中身の数（語・字・音・文法） */
const UNIT = { words: '語', chat: '語', tone: '音', sounds: '音', hanzi: '字', grammar: '項目' };
const countLabel = (l) => `${l.items.length}${UNIT[l.kind] ?? '語'}`;

// 竹简から戻る先（物語の途中で学びに来たとき）
const RETURN_LABEL = { chat: '传音', scene: '物語' };

function topBar(game, params) {
  const back = RETURN_LABEL[params.returnTo] ? [params.returnTo, `← ${RETURN_LABEL[params.returnTo]}へ`] : ['base', '← 野営地へ'];
  return h('div', { class: 'screen__top' },
    h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go(back[0], params.returnParams ?? {}) }, back[1]),
  );
}

// ------------------------------------------------------------
// 1つの束を学ぶ
// ------------------------------------------------------------
function lessonFlow(game, params) {
  const s = game.state;
  const lesson = game.data.lessonById.get(params.lessonId);
  const items = lesson.items.map((id) => game.data.items.get(id));
  const root = h('section', { class: 'screen learn' });
  const tested = [];
  let phase = 'intro';
  let index = 0;

  const render = () => {
    root.replaceChildren(
      topBar(game, { ...params, returnTo: params.returnTo }),
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh(lesson.zhTitle), lesson.title !== lesson.zhTitle && h('small', {}, lesson.title)),
      progress(),
      body(),
    );
    root.querySelector('.q__choices button, .learn__next')?.focus({ preventScroll: true });
  };

  const progress = () => {
    const total = items.length * 2;
    const done = phase === 'intro' ? 0 : phase === 'card' ? index : phase === 'test' ? items.length + index : total;
    return h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(done) },
      h('span', { style: `width:${(done / total) * 100}%` }));
  };

  const body = () => {
    if (phase === 'intro') {
      return h('div', { class: 'card-panel teacher' },
        h('p', { class: 'teacher__name' }, '白先生'),
        lesson.intro.map((p) => h('p', {}, p)),
        lesson.kind === 'tone' && toneTable(),
        h('div', { class: 'form__actions' },
          h('button', { class: 'btn btn--primary learn__next', onclick: () => { phase = 'card'; index = 0; render(); } },
            params.reviewOnly ? 'カードを見直す' : 'はじめる')),
      );
    }
    if (phase === 'card') return card(items[index], game.data.items, () => {
      index++;
      if (index >= items.length) {
        if (params.reviewOnly) { game.go('learn', { returnTo: params.returnTo }); return; }
        phase = 'test'; index = 0;
      }
      render();
    }, index, items.length);
    if (phase === 'test') return testQuestion();
    return result();
  };

  // 小テスト：語・字は「意味」、文法は「語順」、音節は「声調」か「聞き分け」（音声がなければ「読み」）
  const testQuestion = () => {
    const item = items[index];
    const skill = testSkill(item);
    const pool = { learned: [...learnedItems(s, game.data.items), ...items], all: [...game.data.items.values()] };
    const q = makeQuestion(item, skill, pool);
    return h('div', {},
      h('p', { class: 'learn__step' }, `小テスト ${index + 1} / ${items.length}`),
      questionView(q, item, {
        showPinyin: s.settings.showPinyin,
        onAnswer: (correct, ms) => tested.push({ itemId: item.id, skill, correct, ms }),
        onNext: () => {
          index++;
          if (index >= items.length) {
            finishLesson(s, lesson, game.data.items, tested, Date.now());
            game.save();
            phase = 'result';
          }
          render();
        },
      }),
    );
  };

  const result = () => {
    const ok = tested.filter((t) => t.correct).length;
    return h('div', { class: 'card-panel result' },
      h('p', { class: 'result__big' }, `${ok} / ${tested.length} 正解`),
      h('p', {}, `「${lesson.title}」の ${countLabel(lesson)}を竹简に記しました。10分後から复习（復習）に出てきます。`),
      ok < tested.length && h('p', { class: 'field__hint' }, '間違えた語は、复习で多めに出ます。'),
      h('div', { class: 'form__actions' },
        RETURN_LABEL[params.returnTo]
          ? h('button', { class: 'btn btn--primary learn__next', onclick: () => game.go(params.returnTo, params.returnParams ?? {}) }, `${RETURN_LABEL[params.returnTo]}にもどる`)
          : h('button', { class: 'btn btn--primary learn__next', onclick: () => game.go('learn') }, '竹简の一覧へ'),
      ),
    );
  };

  render();
  return root;
}

/** 小テストで出すスキル */
function testSkill(item) {
  const voice = hasChineseVoice();
  if (item.kind === 'syllable') return !voice ? 'reading' : item.confuse?.length ? 'hear' : 'tone';
  if (item.kind === 'grammar') return 'order';
  return 'meaning';
}

/** 1つのカード（種類で見せ方を変える） */
function card(item, all, onNext, index, total) {
  if (item.kind === 'grammar') return grammarCard(item, onNext, index, total);
  return wordCard(item, all, onNext, index, total);
}

const nextButton = (onNext, index, total) => h('div', { class: 'form__actions' },
  h('button', { class: 'btn btn--primary learn__next', onclick: onNext }, index + 1 < total ? '次へ' : '小テストへ'));

const exampleList = (examples) => examples.length > 0 && h('div', { class: 'examples' },
  examples.map((ex) => h('div', { class: 'example' },
    h('div', { class: 'example__zh' }, zh(ex.zh), playButton(() => speak(ex.zh), '例文を聞く')),
    h('p', { class: 'example__py', lang: 'zh-Latn' }, ex.pinyin),
    h('p', { class: 'example__ja' }, ex.ja),
  )));

/** 文法のカード：白先生の説明・形・例文 */
function grammarCard(item, onNext, index, total) {
  return h('div', { class: 'wordcard card-panel grammar' },
    h('p', { class: 'learn__step' }, `${index + 1} / ${total}　${SKILLS.order.name}`),
    h('h2', { class: 'grammar__title' }, item.title),
    item.pattern && h('p', { class: 'grammar__pattern', lang: 'zh-CN' }, item.pattern),
    (item.explain ?? []).map((p) => h('p', {}, p)),
    exampleList(item.examples ?? []),
    item.note && h('p', { class: 'wordcard__note' }, item.note),
    nextButton(onNext, index, total),
  );
}

/** 声調の表示（1音節、または2音節の組み合わせ） */
function toneLine(item) {
  if (item.tones) return `${item.tones.map((t) => TONE_LABELS[t].name).join('＋')}　${item.tones.map((t) => TONE_LABELS[t].shape).join(' ')}（${item.pinyinNum}）`;
  return `${TONE_LABELS[item.tone].name} ${TONE_LABELS[item.tone].shape}（${item.pinyinNum}）`;
}

/** 1語（音節・字）のカード */
function wordCard(item, all, onNext, index, total) {
  const showPinyin = true; // 竹简では読み方を必ず見せる
  const examples = item.examples ?? [];
  queueMicrotask(() => speak(item.hanzi));
  return h('div', { class: 'wordcard card-panel' },
    h('p', { class: 'learn__step' }, `${index + 1} / ${total}`),
    h('div', { class: 'wordcard__head' },
      ruby(item.hanzi, item.pinyin, showPinyin, 'wordcard__hanzi'),
      h('div', { class: 'wordcard__play' },
        playButton(() => speak(item.hanzi), '音を聞く', 'play--big'),
        playButton(() => speak(item.hanzi, { slow: true }), 'ゆっくり聞く', 'play--slow'),
      ),
    ),
    item.kind === 'syllable' && (item.tone || item.tones) && h('p', { class: 'wordcard__tone' }, toneLine(item)),
    item.kind === 'syllable' && item.confuse?.length > 0 && h('p', { class: 'wordcard__confuse' },
      '聞き比べ：', item.confuse.map((n) => {
        const near = [...all.values()].find((x) => x.pinyinNum === n);
        return near
          ? h('button', { type: 'button', class: 'chip', onclick: () => speak(near.hanzi) }, `▶ ${near.pinyin}`)
          : h('span', { class: 'chip chip--plain', lang: 'zh-Latn' }, n);
      })),
    h('p', { class: 'wordcard__meaning' }, meaningLabel(item)),
    item.kind === 'hanzi' && hanziInfo(item, all),
    item.note && h('p', { class: 'wordcard__note' }, item.note),
    exampleList(examples),
    nextButton(onNext, index, total),
  );
}

/** 漢字の部品・日本の字形・この字を使う語 */
function hanziInfo(item, all) {
  const words = (item.words ?? []).map((id) => all.get(id)).filter(Boolean);
  return h('div', { class: 'hanzi-info' },
    item.parts?.length > 0 && h('p', {}, h('span', { class: 'hanzi-info__k' }, '部品'), zh(item.parts.join(' ＋ ')), item.partsNote && `　${item.partsNote}`),
    item.jp && h('p', {}, h('span', { class: 'hanzi-info__k' }, '日本の字'), h('span', { class: 'hanzi-info__jp', lang: 'ja' }, item.jp), item.jpNote && `　${item.jpNote}`),
    words.length > 0 && h('p', {}, h('span', { class: 'hanzi-info__k' }, 'この字の語'),
      words.map((w) => h('button', { type: 'button', class: 'chip', lang: 'zh-CN', onclick: () => speak(w.hanzi) }, `${w.hanzi} ${meaningLabel(w)}`))),
  );
}

/** 四声の説明の表 */
function toneTable() {
  return h('table', { class: 'tones' },
    h('tbody', {},
      [1, 2, 3, 4, 5].map((t) => h('tr', {},
        h('th', {}, TONE_LABELS[t].name),
        h('td', { class: 'tones__shape', 'aria-hidden': 'true' }, TONE_LABELS[t].shape),
        h('td', { lang: 'zh-Latn' }, TONE_LABELS[t].mark),
        h('td', {}, TONE_LABELS[t].hint),
      )),
    ),
  );
}

