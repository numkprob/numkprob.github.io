// ============================================================
// 漢字錬成工房の画面（顾墨の修行場。設計書 5.7 B）
// 錬成（問題に答えて字を進化させる）・部品の紹介・合成（部品を組んで字を作る）・強化・試練
// ============================================================

import { h, zh, toast } from './dom.js';
import { sfx } from '../core/sound.js';
import { faceIcon } from './portraits.js';
import { questionView } from './quizview.js';
import { learnedItems } from '../systems/learning.js';
import {
  forgeOf, FORMS, LAST_FORM, learnedGlyphs, allGlyphs, formOf, refineQuestion, answerRefine, restart, refineBatch,
  partShelf, compose, radicalsOf, radicalQuestion, learnRadical, radicalReady, composable,
  UPGRADES, upgradeCost, buyUpgrade, COMPLETE_REWARD, COMPOSE_REWARD,
  TRIALS, trialStatus, trialQuestions, recordTrialAnswer, finishTrial, trialSize,
} from '../systems/glyphForge.js';
import { trialPanel } from './trial.js';

const REFINE_BATCH = 5; // おまかせで続けて錬成する数
const lastPresentedBatch = new WeakMap(); // セーブごとに、このプレイ中に表示した直近の組

// 試練の画面（trial.js）に渡す、工房の試練の部品
const FORGE_TRIALS = {
  trials: TRIALS,
  host: 'gumo',
  status: trialStatus,
  questions: (s, d, id, pool, opts) => trialQuestions(s, d, id, pool, opts),
  record: recordTrialAnswer,
  finish: null, // 画面の中で data を渡して作る
  size: trialSize,
  rewardText: (r) => [r.coins && `铜钱 ${r.coins}`, r.pozi && `破字の威力 +${r.pozi}`].filter(Boolean).join('・'),
};

export function forgeScreen(game, { guided = false, returnTo } = {}) {
  const s = game.state;
  const data = game.data;
  const root = h('section', { class: 'screen forge' });
  let view = 'shop';
  let trialId = null;
  const trials = { ...FORGE_TRIALS, finish: (st, id, c, now) => finishTrial(st, data, id, c, now) };
  let queue = [];
  let shownInBatch = null;
  let restartId = null;
  let radicalPart = null;
  let picked = [];
  let composeMsg = null;

  const matName = (id) => data.itemDefs.materials[id]?.name ?? id;
  const rewardText = (r) => [r.coins ? `铜钱 ${r.coins}` : '', ...Object.entries(r.materials ?? {}).map(([m, n]) => `${matName(m)} ${n}`)].filter(Boolean).join('・');
  const pool = () => ({ learned: learnedItems(s, data.items), all: [...data.items.values()] });
  const back = () => { view = 'shop'; draw(); };

  const inventoryBar = () => h('div', { class: 'farm__bar' },
    h('span', {}, zh('铜钱'), ' ', h('strong', {}, s.inventory.coins.toLocaleString())),
    h('span', {}, '墨锭 ', h('strong', {}, String(s.inventory.materials.moDing ?? 0))),
    h('span', {}, '甲骨片 ', h('strong', {}, String(s.inventory.materials.jiaguPian ?? 0))));
  const refreshInventory = () => root.querySelector('.farm__bar')?.replaceWith(inventoryBar());

  const header = () => [
    h('div', { class: 'screen__top' },
      returnTo && h('button', { class: 'btn btn--ghost btn--small',
        onclick: () => game.go(returnTo, returnTo === 'craft' ? { door: true } : {}) },
        returnTo === 'craft' ? '← 作业台へ' : '← 冒険へ戻る'),
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => (view === 'shop' ? game.go('training') : back()) },
        view === 'shop' ? '← 修行場へ' : '← 工房へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('炼字工坊'), ' ', h('small', {}, '漢字錬成工房')),
    inventoryBar(),
  ];

  /** 字を、今の段階の見た目で出す（古い字形は、ぼかした影と段階の名前だけ） */
  const glyphFace = (g, form = formOf(s, g.id)) => h('span', { class: `glyph glyph--f${form}`, lang: 'zh-CN' }, g.hanzi);

  // ---------------- 工房（一覧） ----------------
  const shopView = () => {
    const glyphs = learnedGlyphs(s, data);
    if (guided) {
      // すでに納品した字は案内で再錬成しない。
      const glyph = glyphs.find(g => formOf(s, g.id) < LAST_FORM);
      const left = glyph ? LAST_FORM - formOf(s, glyph.id) : 0;
      const text = glyph ? '「' + glyph.hanzi + '」を一緒に仕上げよう。正解するたび字形が進む。あと' + left + '段で簡体字を納品できるぞ。'
        : glyphs.length ? '学んだ字は全部納品済みだ。今度は部品の試練に挑んでみよう。'
        : '竹简で漢字を学ぼう。学んだ字が工房の棚に並ぶぞ。';
      return [
        h('div', { class: 'farm__host card-panel' }, faceIcon('gumo', { face: 'normal', cls: 'avatar--small' }),
          h('div', {}, h('strong', {}, '顾墨と錬成する'), h('p', {}, text))),
        glyph && h('button', { class: 'btn btn--primary guide-action', onclick: () => startRefine(glyph.id) }, '一緒に錬成する'),
        !glyphs.length && h('button', { class: 'btn btn--primary', onclick: () => game.go('learn') }, '竹简へ'),
        h('button', { class: 'btn btn--ghost', onclick: () => { guided = false; draw(); } }, '工房の棚を見る'),
      ];
    }
    const total = allGlyphs(data).length;
    const done = glyphs.filter((g) => formOf(s, g.id) === LAST_FORM).length;
    return [
      h('div', { class: 'farm__host card-panel' },
        faceIcon('gumo', { face: 'normal', cls: 'avatar--small' }),
        h('p', {}, glyphs.length
          ? '……字に問いかけて、正しく答えると一段進む。甲骨文から簡体字まで錬成すれば、墨锭と甲骨片が取れる。'
          : '……まだ錬成できる字がない。竹简で字を学んでこい。')),
      h('p', { class: 'forge__forms' }, FORMS.map((f, i) => h('span', { class: 'forge__form' }, zh(f.zh), i < LAST_FORM ? ' → ' : ''))),
      h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--primary', disabled: done === glyphs.length, onclick: () => startRefine(null) },
          done === glyphs.length ? 'おまかせで錬成' : `おまかせで錬成（${Math.min(REFINE_BATCH, glyphs.length - done)}問）`)),
      glyphs.length > 0 && done === glyphs.length &&
        h('p', { class: 'farm__note' }, '学んだ字はすべて納品済み。もう一度錬成するには、棚から字を選ぼう。'),
      h('div', { class: 'card-panel' },
        h('h2', { class: 'farm__h2' }, `字の棚（学んだ字 ${glyphs.length} / ${total}・簡体字 ${done}・累計納品 ${forgeOf(s).completed}件）`),
        glyphs.length
          ? h('ul', { class: 'glyphs' }, glyphs.map((g) => {
            const form = formOf(s, g.id);
            return h('li', {}, h('button', {
              class: `glyph-card${form === LAST_FORM ? ' glyph-card--done' : ''}`,
              onclick: () => startRefine(g.id),
              'aria-label': form === LAST_FORM ? `${g.hanzi}（納品済み）の詳細` : `${g.hanzi}を錬成する（今：${FORMS[form].zh}）`,
            },
              glyphFace(g),
              h('span', { class: 'glyph-card__form' }, form === LAST_FORM ? '納品済み' : zh(FORMS[form].zh)),
              h('span', { class: 'glyph-card__bar' }, h('span', { style: `width:${(form / LAST_FORM) * 100}%` }))));
          }))
          : h('p', { class: 'notice' }, '第1幕 第4章で字を学ぶと、ここに並ぶ。'),
        h('p', { class: 'farm__note' }, `簡体字まで錬成すると：${rewardText(COMPLETE_REWARD)}。意味を習熟（段階4）した字は、遊んでいない間も工房で生産される。`)),
      h('button', { class: 'btn', disabled: partShelf(s, data).length < 2, onclick: () => { view = 'compose'; picked = []; composeMsg = null; draw(); } }, '部品を組む'),
      radicalsView(),
      upgradesView(),
      trialPanel(game, { adapter: trials, onStart: (id) => { trialId = id; view = 'trial'; draw(); } }),
    ];
  };

  // ---------------- 錬成 ----------------
  const startRefine = (id) => {
    if (id && formOf(s, id) === LAST_FORM) {
      restartId = id;
      view = 'restart';
      draw();
      return;
    }
    queue = id ? [id] : refineBatch(s, data, Date.now(), REFINE_BATCH, Math.random, lastPresentedBatch.get(s));
    if (!queue.length) return;
    shownInBatch = id ? null : [];
    if (shownInBatch) lastPresentedBatch.set(s, shownInBatch);
    view = 'refine';
    draw();
  };

  const restartView = () => {
    const g = data.items.get(restartId);
    return h('div', { class: 'card-panel' },
      h('div', { class: 'forge__refine' }, glyphFace(g), h('h2', { class: 'farm__h2', tabindex: '-1' }, '納品済み')),
      h('p', {}, '再錬成を始めると、この字は甲骨文に戻る。受け取った褒美と累計納品は残る。'),
      h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--primary', onclick: () => {
          if (!restart(s, g.id)) return;
          if (!game.save()) {
            forgeOf(s).forms[g.id] = LAST_FORM;
            return;
          }
          guided = false;
          startRefine(g.id);
        } }, '再錬成を始める')));
  };

  const delivery = (label, reward) => h('div', { class: 'forge__delivery' },
    label,
    h('div', {},
      h('strong', {}, '納品完了'),
      h('p', {}, `累計納品 ${forgeOf(s).completed}件`),
      h('p', {}, `褒美　${rewardText(reward)}`)));

  const refineView = () => {
    const id = queue[0];
    const g = data.items.get(id);
    shownInBatch?.push(id);
    let lastResult = null;
    const from = formOf(s, id);
    const q = refineQuestion(s, g, pool());
    return [
      h('div', { class: 'forge__refine' },
        glyphFace(g, from),
        h('p', {}, zh(FORMS[from].zh), ` → `, zh(FORMS[from + 1].zh), queue.length > 1 ? `　あと${queue.length}字` : '')),
      guided && h('p', { class: 'farm__note' }, '顾墨　' + FORMS[from + 1].ja + '。正解で一段進むぞ。'),
      questionView(q, g, {
        onAnswer: (correct, ms) => {
          const r = answerRefine(s, id, { correct, ms, skill: q.skill, now: Date.now() });
          game.save();
          refreshInventory();
          if (r.completed) sfx('chest');
          else if (r.advanced) sfx('coin');
          lastResult = r;
          if (guided && r.completed) guided = false;
        },
        extra: (correct) => {
          const r = lastResult;
          if (!correct) return h('p', { class: 'q__note' }, '……錬成は失敗だ。字はそのまま。');
          if (r.completed) return delivery(glyphFace(g, r.form), { ...r.reward, coins: r.reward.coins + r.coins });
          return h('div', { class: 'forge__got' },
            glyphFace(g, r.form),
            h('p', { class: 'q__note' }, `${FORMS[r.form].zh}に進んだ（铜钱 +${r.coins}）`));
        },
        nextLabel: guided ? '結果を確認して進む' : queue.length > 1 ? '次の字へ' : '工房に戻る',
        onNext: () => {
          if (guided && !lastResult.completed) { draw(); return; }
          guided = false;
          queue.shift();
          if (!queue.length) view = 'shop';
          draw();
        },
      }),
    ];
  };

  // ---------------- 部品の紹介 ----------------
  const radicalsView = () => {
    const list = radicalsOf(s, data);
    if (!list.length) return null;
    const now = Date.now();
    return h('div', { class: 'card-panel' },
      h('h2', { class: 'farm__h2' }, '部品の紹介'),
      h('p', { class: 'farm__note' }, '部品を1つ学ぶと、その部品を持つ字がまとめて一段進化する（部品ごとに1日1回）。'),
      h('ul', { class: 'radicals' }, list.map((r) => h('li', { class: 'radical' },
        h('span', { class: 'radical__part', lang: 'zh-CN' }, r.part),
        h('div', { class: 'radical__body' },
          h('strong', {}, r.name, r.simplified ? h('span', { class: 'radical__tag' }, '簡体字の形') : ''),
          h('p', {}, r.note),
          h('p', { class: 'radical__glyphs' }, ...r.glyphs.map((g) => zh(g.hanzi)))),
        radicalReady(s, r.part, now)
          ? h('button', { class: 'btn btn--small', onclick: () => { radicalPart = r.part; view = 'radical'; draw(); } }, r.learned ? 'もう一度' : '学ぶ')
          : h('span', { class: 'upg__max' }, '今日は済み')))));
  };

  const radicalView = () => {
    const r = radicalsOf(s, data).find((x) => x.part === radicalPart);
    const q = radicalQuestion(r, [...data.items.values()].filter((g) => g.kind === 'hanzi' && s.srs[g.id]));
    let res = null;
    return [
      h('div', { class: 'card-panel radical radical--big' },
        h('span', { class: 'radical__part', lang: 'zh-CN' }, r.part),
        h('div', { class: 'radical__body' }, h('strong', {}, r.name), h('p', {}, r.note))),
      questionView(q, data.items.get(q.itemId), {
        onAnswer: (correct) => {
          if (correct) res = learnRadical(s, data, r.part, Date.now());
          game.save();
          if (res?.advanced.length) sfx('chest');
        },
        extra: (correct) => (correct && res
          ? h('div', {},
            h('p', { class: 'q__note' }, `「${r.part}」を持つ字が一段進化した：`, ...res.advanced.map((id) => zh(data.items.get(id).hanzi)), res.first ? `（初めて：铜钱 +10）` : ''),
            res.completed > 0 && h('p', { class: 'q__note forge__done' }, `${res.completed}字が簡体字まで錬成された！`))
          : h('p', { class: 'q__note' }, '……違う。部品をよく見て、また来い。')),
        nextLabel: '工房に戻る',
        onNext: back,
      }),
    ];
  };

  // ---------------- 合成 ----------------
  const composeView = () => {
    const shelf = partShelf(s, data);
    const made = Object.keys(forgeOf(s).composed).length;
    const can = learnedGlyphs(s, data).filter(composable).length;
    return [
      h('p', { class: 'lead' }, '部品を2つか3つ選んで組むと、字ができる（女＋子＝好）。初めて作った字は褒美がある。'),
      h('p', { class: 'farm__note' }, `作った字 ${made} / ${can}。初めて作ると：${rewardText(COMPOSE_REWARD)}`),
      h('div', { class: 'compose__slots' },
        [0, 1, 2].map((i) => h('span', { class: `compose__slot${picked[i] ? ' compose__slot--on' : ''}`, lang: 'zh-CN' }, picked[i] ?? '')),
        h('span', { class: 'compose__eq' }, '＝'),
        h('span', { class: 'compose__out', lang: 'zh-CN' }, composeMsg?.glyph?.hanzi ?? '？')),
      composeMsg && h('p', { class: `compose__msg${composeMsg.ok ? ' compose__msg--ok' : ''}`, 'aria-live': 'polite' }, composeMsg.text),
      h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--primary', disabled: picked.length < 2, onclick: doCompose }, '組む'),
        h('button', { class: 'btn btn--ghost', disabled: !picked.length, onclick: () => { picked = []; composeMsg = null; draw(); } }, 'やり直す')),
      h('ul', { class: 'shelf' }, shelf.map((p) => h('li', {}, h('button', {
        class: `shelf__part${picked.includes(p) ? ' shelf__part--on' : ''}`, lang: 'zh-CN',
        disabled: !picked.includes(p) && picked.length >= 3,
        onclick: () => {
          picked = picked.includes(p) ? picked.filter((x) => x !== p) : [...picked, p];
          composeMsg = null;
          draw();
        },
      }, p)))),
    ];
  };

  const doCompose = () => {
    const r = compose(s, data, picked, Date.now());
    if (!r.ok) {
      sfx('wrong');
      composeMsg = { ok: false, text: '……字にならない。組み合わせを変えてみろ。' };
    } else {
      sfx(r.first ? 'chest' : 'correct');
      game.save();
      composeMsg = { ok: true, glyph: r.glyph, text: `${picked.join('＋')}＝${r.glyph.hanzi}（${r.glyph.pinyin}・${r.glyph.meaning.join('、')}）${r.first ? `　初めて作った！ ${rewardText(r.reward)}` : ''}` };
    }
    draw();
  };

  // ---------------- 強化 ----------------
  const upgradesView = () => {
    const cost = upgradeCost(s, 'furnace');
    const lv = forgeOf(s).level.furnace;
    return h('div', { class: 'card-panel' },
      h('h2', { class: 'farm__h2' }, '強化'),
      h('ul', { class: 'upgs' }, h('li', { class: 'upg' },
        h('div', {}, h('strong', {}, UPGRADES.furnace.name), h('span', { class: 'upg__desc' }, `${UPGRADES.furnace.desc}（今：1問 ${[2, 3, 4, 5][lv]}铜钱）`)),
        cost === null
          ? h('span', { class: 'upg__max' }, '最大')
          : h('button', { class: 'btn btn--small', disabled: s.inventory.coins < cost, onclick: () => {
            const r = buyUpgrade(s, 'furnace');
            if (!r.ok) { toast(r.reason); return; }
            game.save(); sfx('coin'); toast('炉を強くした。'); draw();
          } }, `${cost} 铜钱`))));
  };

  const draw = () => {
    let body;
    if (view === 'refine') body = refineView();
    else if (view === 'restart') body = restartView();
    else if (view === 'radical') body = radicalView();
    else if (view === 'compose') body = composeView();
    else if (view === 'trial') body = trialPanel(game, {
      adapter: trials, run: trialId, onDone: back,
      onReward: () => { const el = root.querySelector('.farm__bar strong'); if (el) el.textContent = s.inventory.coins.toLocaleString(); },
    });
    else body = shopView();
    root.replaceChildren(...header(), ...[body].flat().filter(Boolean));
    root.querySelector('.q__choices button, .card-panel h2[tabindex]')?.focus({ preventScroll: true });
  };
  draw();
  if (returnTo === 'craft') queueMicrotask(() => root.querySelector('.trials')?.scrollIntoView({ block: 'start' }));
  return root;
}
