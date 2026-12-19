// ============================================================
// 声調ファームの画面（苏云の修行場。設計書 5.7 A）
// 畑：空いた畑に種をまく → 「育てる」で、植わった作物の問題に順に答える → 実ったら収穫
// 段階（四声・聞き分け・組み合わせ・変化）、強化（畑・水やり・肥料）、試練
// ============================================================

import { h, zh, ruby, toast } from './dom.js';
import { hasChineseVoice } from '../core/audio.js';
import { sfx } from '../core/sound.js';
import { TONE_LABELS } from '../core/pinyin.js';
import { faceIcon } from './portraits.js';
import { itemIcon } from './itemArt.js';
import { questionView } from './quizview.js';
import { learnedItems } from '../systems/learning.js';
import {
  farmOf, cropsOf, TIERS, TIER, GROW_STEPS, SEED_COST, UPGRADES, FERTILIZER_COST, FERTILIZER_MULT,
  isTierOpen, unlockText, availableCrops, isCropMastered, weakMult, priceOf, isFertilized,
  plant, suggestCrop, tickFarm, questionFor, answerPlot, harvest, upgradeCost, buyUpgrade, buyFertilizer, waterOf,
  TRIALS, trialStatus, trialQuestions, recordAnswer, finishTrial,
} from '../systems/toneFarm.js';
import { trialPanel } from './trial.js';

const toneSeq = (ts) => ts.map((t) => TONE_LABELS[t].name).join('＋');

const seedArt = tier => h('span', { class: 'seed-art seed-art--' + tier, 'aria-hidden': 'true' },
  h('span', { class: 'seed-art__kernel' }),
  tier === 'pairs' && h('span', { class: 'seed-art__kernel' }));

const tierLabel = { tones: '四声', sounds: '聞き分け', pairs: '組み合わせ', sandhi: '声調の変化' };
const FARM_TRIALS = {
  compact: true,
  trials: TRIALS,
  host: 'suyun',
  status: trialStatus,
  questions: (s, d, id, pool, opts) => trialQuestions(s, d, id, pool, opts).map(({ crop, q }) => ({ item: crop, q })),
  record: recordAnswer,
  finish: finishTrial,
  rewardText: (r) => [r.coins && `铜钱 ${r.coins}`, r.idleMult && `ファームの放置収益 ×${r.idleMult}`].filter(Boolean).join('・'),
};

export function farmScreen(game, { guided = false, returnTo } = {}) {
  const s = game.state;
  const data = game.data;
  const audio = hasChineseVoice();
  const root = h('section', { class: 'screen farm' });
  let view = 'field'; // field（畑）・pick（種一覧）・seed（種の詳細）・grow（育てる）・trial（試練）
  let pickPlot = null;
  let pickTier = null;
  let selectedSeed = null;

  const pool = () => ({ learned: learnedItems(s, data.items), all: [...data.items.values()] });
  const f = () => farmOf(s);
  const crops = cropsOf(data);
  const seeds = () => s.inventory.materials.yinZhong ?? 0;
  const isPlanted = crop => f().plots.some(p => p.crop === crop.id);
  const seedBlock = crop => isPlanted(crop) ? '植え付け済み' : seeds() < SEED_COST ? '音の種が不足' : '';

  const back = () => {
    if (view === 'field') return game.go('training');
    view = view === 'seed' ? 'pick' : 'field';
    draw();
  };

  const header = () => [
    h('div', { class: 'screen__top' },
      returnTo && h('button', { class: 'btn btn--ghost btn--small',
        onclick: () => game.go(returnTo, returnTo === 'craft' ? { door: true } : {}) },
        returnTo === 'craft' ? '← 作业台へ' : '← 冒険へ戻る'),
      h('button', { class: 'btn btn--ghost btn--small', onclick: back },
        view === 'field' ? '← 修行場へ' : view === 'seed' ? '← 種一覧へ' : '← 畑へ')),
    h('h1', { class: 'screen__title', tabindex: '-1' }, zh('声调农场'), ' ', h('small', {}, '声調ファーム')),
    h('div', { class: 'farm__bar' },
      h('span', {}, zh('铜钱'), ' ', h('strong', { class: 'farm__coins' }, s.inventory.coins.toLocaleString())),
      h('span', {}, '音の種 ', h('strong', {}, String(seeds()))),
      isFertilized(s, Date.now()) && h('span', { class: 'farm__fert' }, `肥料：今日の収穫 ×${FERTILIZER_MULT}`)),
  ];

  // ---------------- 畑 ----------------
  const plotView = (p, i) => {
    const crop = p.crop && crops.get(p.crop);
    if (!crop) {
      return h('button', { class: 'plot plot--empty', onclick: () => { pickPlot = i; pickTier = null; selectedSeed = null; view = 'pick'; draw(); } },
        h('span', { class: 'plot__soil' }), h('span', { class: 'plot__label' }, '種をまく'));
    }
    const ripe = p.growth >= GROW_STEPS;
    const auto = isCropMastered(s, crop);
    return h('button', {
      class: `plot plot--g${p.growth}${ripe ? ' plot--ripe' : ''}`,
      onclick: () => (ripe ? doHarvest(i) : startGrow(i)),
      'aria-label': ripe ? `${crop.hanzi}を収穫する` : `${TIER[crop.tier].name}の作物を育てる（${p.growth}/${GROW_STEPS}）`,
    },
      sprout(p.growth),
      ripe
        ? h('span', { class: 'plot__label' }, ruby(crop.hanzi, crop.pinyin, true), h('small', {}, `収穫 ${priceOf(s, crop, Date.now())}铜钱`))
        : h('span', { class: 'plot__label' }, tierLabel[crop.tier], h('small', {}, `${p.growth}/${GROW_STEPS}${auto ? '・自動で育つ' : ''}`)),
    );
  };

  const harvestPlots = (indices) => {
    const now = Date.now();
    const farm = f();
    const inventory = { ...s.inventory, materials: { ...s.inventory.materials } };
    const daily = { ...s.learning.daily };
    const achievements = { ...s.achievements };
    const before = { plots: [...farm.plots], harvests: farm.harvests };
    const collected = indices.map(i => harvest(s, data, i, now));
    if (!collected.some(r => r.ok)) return false;
    if (!game.save({ retry: true })) {
      Object.assign(farm, before);
      s.inventory = inventory;
      s.learning.daily = daily;
      s.achievements = achievements;
      return false;
    }
    sfx('coin');
    return true;
  };

  const doHarvest = (i, fromGuide = false) => {
    if (!harvestPlots([i])) return;
    if (fromGuide) guided = false;
    draw();
  };

  // 実際の畑を使う。再案内では今ある作物を優先し、種を勝手に消費しない。
  const lesson = () => {
    const plots = f().plots;
    const ripe = plots.findIndex(p => p.crop && p.growth >= GROW_STEPS);
    const growing = plots.findIndex(p => p.crop && p.growth < GROW_STEPS);
    const empty = plots.findIndex(p => !p.crop);
    const crop = seeds() && empty >= 0 && suggestCrop(s, data, Date.now());
    let text, label, run;
    if (ripe >= 0) {
      const ready = crops.get(plots[ripe].crop);
      text = '実ったよ！ 収穫すると銅銭と次の種が手に入るよ。次の目標は四声の試練だね。';
      label = ready.hanzi + 'を収穫する';
      run = () => doHarvest(ripe, true);
    } else if (growing >= 0) {
      const p = plots[growing];
      text = (audio ? '音を聞いてみよう。' : '字の読みを選ぼう。') + 'あと' + (GROW_STEPS - p.growth) + '回正解で収穫だよ。間違えても育った分は残るよ。';
      label = '畑' + (growing + 1) + 'を育てる';
      run = () => startGrow(growing);
    } else if (crop) {
      text = 'ぼくと一緒に「' + crop.hanzi + '」を育てよう。今の収穫見込みは' + priceOf(s, crop, Date.now()) + '銅銭だよ。';
      label = '種を1つ使ってまく';
      run = () => { pickPlot = empty; doPlant(crop.id); };
    } else {
      text = seeds() ? '竹简で音を学ぶと、ここで育てられるよ。' : '音の種がなくなったね。修行場の収穫箱を見てみよう。';
      label = seeds() ? '竹简へ' : '修行場へ';
      run = () => game.go(seeds() ? 'learn' : 'training');
    }
    return [
      h('div', { class: 'farm__host card-panel' }, faceIcon('suyun', { face: 'smile', cls: 'avatar--small' }),
        h('div', {}, h('strong', {}, '苏云と育てる'), h('p', { 'aria-live': 'polite' }, text))),
      h('button', { class: 'btn btn--primary guide-action', onclick: run }, label),
      h('button', { class: 'btn btn--ghost', onclick: () => { guided = false; draw(); } }, '自分で進める'),
    ];
  };

  const fieldView = () => {
    const now = Date.now();
    tickFarm(s, data, now);
    if (guided) return lesson();
    const growing = f().plots.filter((p) => p.crop && p.growth < GROW_STEPS).length;
    const empty = f().plots.filter((p) => !p.crop).length;
    const ripe = f().plots.filter((p) => p.crop && p.growth >= GROW_STEPS).length;
    let hint = '空いた畑に、音の種をまこう。苦手な音ほど高く売れるよ〜。';
    if (ripe) hint = '実った作物を収穫しよう！ 光っている畑を押してね。';
    else if (growing) hint = audio
      ? '音を聞いて答えてみよう。ひとつの畑で3回正解すると実るよ。'
      : '畑を選んで問題に答えよう。ひとつの畑で3回正解すると実るよ。';
    return [
      h('div', { class: 'farm__host card-panel' },
        faceIcon('suyun', { face: 'smile', cls: 'avatar--small' }),
        h('p', {}, hint)),
      !audio && h('p', { class: 'notice' }, '中国語の音声がないため、声調・聞き分けの代わりに読み（字→ピンイン）で育てます。Edge などで開くと、音で育てられます。'),
      h('div', { class: 'farm__field' }, f().plots.map(plotView)),
      h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--primary', disabled: !growing, onclick: () => startGrow(null) }, `育てる（${growing}）`),
        h('button', { class: 'btn', disabled: !empty || !seeds(), onclick: plantAll }, `おまかせでまく（${Math.min(empty, seeds())}）`),
        h('button', { class: 'btn', disabled: !ripe, onclick: harvestAll }, `まとめて収穫（${ripe}）`)),
      h('details', {}, h('summary', {}, '畑の段階と育て方'), tiersView()),
      upgradesView(),
      trialPanel(game, { adapter: FARM_TRIALS, onStart: (id) => { view = 'trial'; trialId = id; draw(); } }),
    ];
  };

  const plantAll = () => {
    const now = Date.now();
    let n = 0;
    f().plots.forEach((p, i) => {
      if (p.crop || seeds() < 1) return;
      const c = suggestCrop(s, data, now);
      if (c && plant(s, data, i, c.id, now).ok) n++;
    });
    game.save();
    if (n) { sfx('select'); toast(`${n}つの畑に種をまいた。`); } else toast('まける種がない。竹简で音や語を学ぶと増えるよ。');
    draw();
  };

  const harvestAll = () => {
    if (harvestPlots(f().plots.map((_, i) => i))) draw();
  };

  // ---------------- 段階 ----------------
  const tiersView = () => h('div', { class: 'card-panel farm__tiers' },
    h('h2', { class: 'farm__h2' }, '畑の段階'),
    h('ul', { class: 'tiers' }, TIERS.map((t) => {
      const open = isTierOpen(s, t.id);
      const all = [...crops.values()].filter((c) => c.tier === t.id);
      const avail = availableCrops(s, data, t.id);
      const mastered = avail.filter((c) => isCropMastered(s, c)).length;
      return h('li', { class: `tiers__item${open ? '' : ' tiers__item--locked'}` },
        h('strong', {}, seedArt(t.id), t.name),
        h('span', { class: 'tiers__count' }, open
          ? `まける ${avail.length} / ${all.length}・習熟 ${mastered}・基本 ${t.price}铜钱`
          : unlockText(t.id)),
        t.id === 'sandhi' && open && h('p', { class: 'tiers__rule' },
          '書き方は元の声調のまま、話すときに変わる：3声＋3声 → 前が2声（你好 ní hǎo）。不＋4声 → 不が2声（不去 bú qù）。一＋4声 → 2声（一个 yí gè）、一＋1・2・3声 → 4声（一天 yì tiān）。'));
    })),
    h('p', { class: 'farm__note' }, '作物は竹简で学んだ音・語から育つ。復習を重ねて習熟（段階4）した作物は、まいておけば自動で育ち、遊んでいない間の収穫も増える。'));

  // ---------------- 強化 ----------------
  const upgradesView = () => {
    const now = Date.now();
    const row = (key, current) => {
      const cost = upgradeCost(s, key);
      return h('li', { class: 'upg' },
        h('div', {}, h('strong', {}, UPGRADES[key].name), h('span', { class: 'upg__desc' }, `${UPGRADES[key].desc}（今：${current}）`)),
        cost === null
          ? h('span', { class: 'upg__max' }, '最大')
          : h('button', { class: 'btn btn--small', disabled: s.inventory.coins < cost, onclick: () => {
            const r = buyUpgrade(s, key);
            if (!r.ok) { toast(r.reason); return; }
            game.save(); sfx('coin'); toast(`${UPGRADES[key].name}：強化した。`); draw();
          } }, `${cost} 铜钱`));
    };
    const w = waterOf(s);
    return h('div', { class: 'card-panel' },
      h('h2', { class: 'farm__h2' }, '強化'),
      h('ul', { class: 'upgs' },
        row('plots', `畑 ${f().plots.length}枚`),
        row('water', `もう一度 ${Number.isFinite(w.replays) ? `${w.replays}回` : '何度でも'}${w.slow ? '・ゆっくり' : ''}`),
        h('li', { class: 'upg' },
          h('div', {}, h('strong', {}, '肥料'), h('span', { class: 'upg__desc' }, `その日の収穫の铜钱が ${FERTILIZER_MULT}倍`)),
          isFertilized(s, now)
            ? h('span', { class: 'upg__max' }, '今日はまいた')
            : h('button', { class: 'btn btn--small', disabled: s.inventory.coins < FERTILIZER_COST, onclick: () => {
              const r = buyFertilizer(s, Date.now());
              if (!r.ok) { toast(r.reason); return; }
              game.save(); sfx('coin'); toast('畑に肥料をまいた。今日の収穫が増える。'); draw();
            } }, `${FERTILIZER_COST} 铜钱`))));
  };

  // ---------------- 種を選ぶ ----------------
  const pickView = () => {
    const open = TIERS.filter((t) => isTierOpen(s, t.id));
    pickTier ??= open[0].id;
    const list = availableCrops(s, data, pickTier);
    const planted = new Set(f().plots.map((p) => p.crop));
    return [
      h('h2', { class: 'farm__h2' }, `畑${pickPlot + 1}にまく種`),
      h('div', { class: 'tabs seed-tabs', role: 'group', 'aria-label': '種の種類' }, open.map((t) => h('button', {
        class: `tab${t.id === pickTier ? ' tab--on' : ''}`, 'aria-pressed': String(t.id === pickTier),
        onclick: () => {
          pickTier = t.id;
          selectedSeed = null;
          draw();
          root.querySelector('.seed-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
        },
      }, seedArt(t.id), tierLabel[t.id]))),
      h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--small', disabled: seeds() < SEED_COST || !list.some(c => !planted.has(c.id)), onclick: () => {
          const c = suggestCrop(s, data, Date.now(), { tierId: pickTier });
          if (c) doPlant(c.id);
        } }, 'おまかせでまく')),
      seeds() < SEED_COST && h('p', { class: 'notice' }, '音の種がない。修行場の収穫箱を確認しよう。'),
      list.length === 0
        ? h('p', { class: 'notice' }, 'この段階でまける種がまだない。竹简で音や語を学ぶと増える。')
        : h('ul', { class: 'seeds' }, list.map(c => h('li', {}, h('button', {
          class: `seed${planted.has(c.id) ? ' seed--planted' : ''}`,
          'data-seed': c.id,
          onclick: () => { selectedSeed = c; view = 'seed'; draw(); },
        },
          seedArt(c.tier), zh(c.hanzi, 'seed__zh'),
          planted.has(c.id) && h('span', { class: 'seed__status' }, '植え付け済み'))))),
    ];
  };

  const seedView = crop => {
    const now = Date.now();
    const weak = weakMult(s, crop);
    const blocked = seedBlock(crop);
    const tier = TIER[crop.tier];
    return h('article', { class: 'seed-detail card-panel' },
      h('div', { class: 'seed-detail__head' },
        seedArt(crop.tier),
        h('div', {},
          h('h2', { class: 'seed-detail__title', tabindex: '-1' }, ruby(crop.hanzi, crop.pinyin, true)),
          h('p', {}, `${tier.name}の種`),
          h('p', {}, crop.meaning.join('、')),
          isCropMastered(s, crop) && h('p', {}, '習熟 · 自動で育つ'))),
      h('div', { class: 'seed-detail__yield' },
        h('span', {}, '収穫見込み'),
        h('strong', {}, itemIcon('coins'), priceOf(s, crop, now).toLocaleString(), ' ', zh('铜钱')),
        h('small', {}, `基本 ${tier.price}`,
          weak > 1 && ` · 苦手 ×${weak}`,
          isFertilized(s, now) && ` · 肥料 ×${FERTILIZER_MULT}`)),
      h('div', { class: 'seed-detail__actions' },
        h('span', {}, blocked || `音の種 ×${SEED_COST}`),
        h('button', { class: 'btn btn--primary', disabled: !!blocked, onclick: () => {
          if (view === 'seed' && selectedSeed === crop) doPlant(crop.id);
        } }, `畑${pickPlot + 1}にまく`)));
  };

  const doPlant = (cropId) => {
    const r = plant(s, data, pickPlot, cropId, Date.now());
    if (!r.ok) { toast(r.reason); return; }
    game.save();
    sfx('select');
    view = 'field';
    draw();
  };

  // ---------------- 育てる（問題） ----------------
  let growQueue = [];
  const startGrow = (only) => {
    growQueue = only !== null
      ? [only]
      : f().plots.map((p, i) => (p.crop && p.growth < GROW_STEPS ? i : -1)).filter((i) => i >= 0);
    if (!growQueue.length) return;
    view = 'grow';
    draw();
  };

  const growView = () => {
    const i = growQueue[0];
    const plot = f().plots[i];
    const crop = crops.get(plot.crop);
    const q = questionFor(crop, pool(), { audio });
    const w = waterOf(s);
    const left = growQueue.length;
    return [
      h('p', { class: 'farm__growing' }, `畑${i + 1}・${TIER[crop.tier].name}（${plot.growth}/${GROW_STEPS}）`, left > 1 ? `　あと${left}つ` : ''),
      questionView(q, crop, {
        replays: w.replays, slow: w.slow,
        onAnswer: (correct, ms) => {
          const r = answerPlot(s, data, i, { correct, ms, skill: q.skill, now: Date.now() });
          game.save();
          if (r.ripe) sfx('chest');
        },
        extra: (correct) => growExtra(crop, plot, correct),
        nextLabel: guided ? '苏云のところへ' : left > 1 ? '次の畑へ' : '畑に戻る',
        onNext: () => {
          growQueue.shift();
          if (!growQueue.length) view = 'field';
          draw();
        },
      }),
      h('div', { class: 'form__actions form__actions--start' },
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => { view = 'field'; draw(); } }, 'やめて畑に戻る')),
    ];
  };

  const growExtra = (crop, plot, correct) => {
    const parts = [];
    if (crop.tier === 'sandhi') {
      const changed = crop.actual.some((t, k) => t !== crop.tones[k]);
      parts.push(h('p', { class: 'q__note' }, changed
        ? `書き方 ${toneSeq(crop.tones)} → 話すと ${toneSeq(crop.actual)}`
        : `${toneSeq(crop.tones)}：この組み合わせは変わらない`));
    } else if (crop.tones) {
      parts.push(h('p', { class: 'q__note' }, `${crop.hanzi}：${toneSeq(crop.tones)}`));
    }
    parts.push(h('p', { class: 'q__note' }, correct
      ? (plot.growth >= GROW_STEPS ? '実った！ 収穫できる。' : `育った（${plot.growth}/${GROW_STEPS}）`)
      : '今回は育たなかった。苦手な音ほど、収穫のときに高く売れるよ。'));
    return h('div', {}, ...parts);
  };

  // ---------------- 試練 ----------------
  let trialId = null;

  const draw = () => {
    let body;
    if (view === 'pick') body = pickView();
    else if (view === 'seed') body = seedView(selectedSeed);
    else if (view === 'grow') body = growView();
    else if (view === 'trial') body = trialPanel(game, {
      adapter: FARM_TRIALS, run: trialId,
      onReward: () => { root.querySelector('.farm__coins').textContent = s.inventory.coins.toLocaleString(); },
      onDone: () => { view = 'field'; draw(); },
    });
    else body = fieldView();
    root.replaceChildren(...header(), ...[body].flat().filter(node => node !== false));
    const previousSeed = view === 'pick' && selectedSeed
      ? root.querySelector(`[data-seed="${CSS.escape(selectedSeed.id)}"]`) : null;
    const detailTitle = root.querySelector('.seed-detail__title');
    if (previousSeed || detailTitle) (previousSeed || detailTitle).focus();
    else root.querySelector('.guide-action, .q__choices button, .seeds button')?.focus({ preventScroll: true });
  };
  draw();
  if (returnTo === 'craft') queueMicrotask(() => root.querySelector('.trials')?.scrollIntoView({ block: 'start' }));
  return root;
}

/** 育ち具合の絵（0＝芽、1＝葉、2＝つぼみ、3＝実り） */
function sprout(g) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('class', 'plot__art');
  svg.setAttribute('aria-hidden', 'true');
  const parts = [
    '<ellipse cx="20" cy="34" rx="15" ry="4" fill="#4a3a26"/>',
    '<path d="M20 34 V24" stroke="#7fb069" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
    '<path d="M20 27 q-6 -1 -8 -6 q6 0 8 6 M20 25 q6 -1 8 -6 q-6 0 -8 6" fill="#7fb069"/>',
  ];
  if (g >= 1) parts.push('<path d="M20 24 V15" stroke="#7fb069" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M20 19 q-7 -1 -9 -7 q7 0 9 7 M20 17 q7 -1 9 -7 q-7 0 -9 7" fill="#8cc275"/>');
  if (g >= 2) parts.push('<circle cx="20" cy="12" r="3.5" fill="#c29a5b"/>');
  if (g >= 3) parts.push('<circle cx="20" cy="11" r="6" fill="#e0b25b"/><circle cx="13" cy="15" r="3.5" fill="#e0b25b"/><circle cx="27" cy="15" r="3.5" fill="#e0b25b"/>');
  svg.innerHTML = parts.join('');
  return svg;
}
