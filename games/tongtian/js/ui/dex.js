import { showFloorGuide } from './floorGuide.js';
// ============================================================
// 図鑑の画面（設計書 4.10・5.8）
// 欄：単語・漢字・音と文法・敵・装備・仲間・実績。まだ載っていないものは「？」で数だけ見せる。
// 計算は systems/dex.js。
// ============================================================

import { itemIcon } from './itemArt.js';
import { h, zh, ruby, playButton } from './dom.js';
import { islands } from '../systems/cihai.js';
import { speak, NO_VOICE_MESSAGE } from '../core/audio.js';
import { SKILLS, MASTERED_STAGE } from '../core/srs.js';
import { meaningLabel } from '../core/data.js';
import { summarize, DEX_TABS, dexItems, dexEnemies, dexProgress, equipmentSource } from '../systems/dex.js';
import { ELEMENTS } from '../systems/battle.js';
import { SLOTS } from '../systems/equipment.js';
import { CHARACTERS, ELEMENT_OF, isJoined, toNextLevel } from '../systems/companions.js';
import { monster } from './monsters.js';
import { faceIcon } from './portraits.js';
import { effectText } from './items.js';
import { progressOf } from '../systems/achievements.js';
import { formatTime } from './dom.js';
import { memories } from '../systems/archive.js';
import { memoryView } from './archive.js';

const TABS = [...DEX_TABS, { id: 'badges', label: '実績' }, { id: 'memories', label: '回想' }];
const GROUPS = { story: '物語', learn: '学び', battle: '戦い', explore: '探索', friends: '仲間', training: '修行場', gear: '装備・お金', rinne: '輪回' };

// 初回・反復・制覇の目安。獲得条件やセーブには含めない。
const bronze = new Set('story-0 story-1 lesson-1 word-10 level-2 win-1 combo-full combo-skill defeat-1 puzzle-1 forge-1 gear-1 gear-craft'.split(' '));
const gold = new Set('story-7 story-taotie story-end lesson-all word-all hanzi-all master-100 level-10 correct-1000 win-200 foes-all chest-all aff-all-5 aff-all-10 harvest-100 trial-allGlyphs forge-20 market-8 rinne-3 rinne-5 rinne-listen rinne-half rinne-type rinne-wu-10'.split(' '));
export const medal = id => gold.has(id) ? '金' : bronze.has(id) ? '銅' : '銀';
export function ribbon(id) {
  const grade = medal(id);
  return h('span', { class: 'ribbon grade-' + grade, role: 'img', 'aria-label': grade + 'メダル' }, grade);
}

export function dexScreen(game, params = {}) {
  const s = game.state;
  const data = game.data;
  let filter = 'all';
  let tab = params.tab ?? 'words';
  let memoryParams = params;
  const root = h('section', { class: 'screen dex' });

  const elem = (id) => id && h('span', { class: 'elem', style: `--elem:${ELEMENTS[id].color}`, title: `属性：${ELEMENTS[id].name}` }, zh(ELEMENTS[id].zh));
  const unknown = (text) => h('li', { class: 'dex__card dex__card--unknown' }, h('span', { class: 'dex__q' }, '？'), h('span', { class: 'dex__hint' }, text));

  // 覚え具合：段階0〜6を点で、習熟（段階4以上）は印
  const stageDots = (st) => h('span', { class: 'dex__stage', title: st.skills.map((x) => `${SKILLS[x.skill]?.name ?? x.skill} 段階${x.stage}`).join('・') },
    Array.from({ length: 6 }, (_, i) => h('i', { class: i < st.stage ? 'on' : '' })),
    st.mastered && h('span', { class: 'dex__mastered' }, '習熟'));

  const wordsView = list => {
    const options = [['all', 'すべて'], ['story', '本編'], ['sea', '词海'], ...islands.map(i => [i.id, i.name])];
    const select = h('select', { class: 'field__input', 'aria-label': '語の出典', onchange: () => {
      filter = select.value;
      draw();
      root.querySelector('select').focus({ preventScroll: true });
    } }, options.map(([value, label]) => h('option', { value, selected: value === filter }, label)));
    const rows = list.filter(({ item: i }) => filter === 'all' || (filter === 'story' ? !i.island :
      filter === 'sea' ? i.island : i.island === filter));
    rows.sort((a, b) => Number(b.learned) - Number(a.learned));
    const p = summarize(rows);
    const story = list.filter(x => !x.item.island).length;
    const source = item => item.island ? '词海・' + islands.find(i => i.id === item.island).name : '本編・第1層';
    return h('div', {},
      h('div', { class: 'lex-filter' }, select, h('small', {}, '既習 ' + p.have + ' / ' + p.total + '　習熟 ' + p.mastered)),
      h('p', { class: 'dex__hint' }, '本編 ' + story + '語 ＋ 词海 ' + (list.length - story) + '語 ｜ 目盛りは習熟の4'),
      h('ul', { class: 'dex__grid lex' }, rows.map(({ item, learned, mastered, skills, stage }) => {
        if (!learned) return unknown(source(item));
        const message = h('small', { role: 'status' });
        const audio = text => playButton(async () => {
          message.textContent = await speak(text) ? '' : NO_VOICE_MESSAGE;
        }, text + 'を読み上げる');
        return h('li', { class: 'dex__card' }, h('details', { name: 'word' },
          h('summary', {}, zh(item.hanzi, 'dex__zh'), h('small', {}, mastered ? '習熟 ' + stage : '段階 ' + stage),
            h('span', { class: 'lex-meter' }, h('i', { style: 'width:' + stage / 6 * 100 + '%' }))),
          h('small', {}, source(item)), h('div', {}, item.pinyin, audio(item.hanzi)), item.meaning.join('、'),
          item.examples.map(ex => h('p', {}, zh(ex.zh), audio(ex.zh), h('br'), ex.ja)), message,
          skills.map(x => h('div', { class: 'lex-skill' }, SKILLS[x.skill].name, h('b', {}, x.stage + ' / 6')))));
      })));
  };

  const itemsView = (kinds) => {
    const list = dexItems(s, data, kinds);
    if (tab === 'words') return wordsView(list);
    return h('ul', { class: 'dex__grid' }, list.map((x) => {
      if (!x.learned) return unknown('竹简で学ぶと載る');
      const it = x.item;
      const zhText = it.kind === 'grammar' ? it.pattern ?? it.hanzi : it.hanzi;
      return h('li', { class: `dex__card${x.mastered ? ' is-mastered' : ''}` },
        h('div', { class: 'dex__head' },
          it.kind === 'grammar' ? zh(zhText, 'dex__zh dex__zh--small') : ruby(it.hanzi, it.pinyin, true, 'dex__zh'),
          it.kind !== 'grammar' && playButton(() => speak(it.hanzi))),
        h('p', { class: 'dex__ja' }, it.kind === 'grammar' ? it.title : meaningLabel(it)),
        it.kind === 'grammar' && h('p', { class: 'dex__ex', lang: 'zh-CN' }, it.hanzi),
        stageDots(x));
    }));
  };

  const enemiesView = () => h('ul', { class: 'dex__grid dex__grid--wide' }, dexEnemies(s, data).map(({ enemy: e, wins }) => {
    const area = data.areas.get(e.area);
    if (!wins) return unknown(`${area?.name ?? ''}にいる。倒すと載る`);
    return h('li', { class: 'dex__card dex__card--foe' },
      monster(e.id, { name: e.name, cls: 'dex__mon' }),
      h('div', {},
        h('div', { class: 'dex__head' }, ruby(e.name, e.pinyin, true, 'dex__zh'), elem(e.element), e.boss && h('span', { class: 'dex__boss' }, 'ボス')),
        h('p', { class: 'dex__ja' }, e.ja),
        h('p', { class: 'dex__desc' }, e.desc ?? ''),
        h('p', { class: 'dex__meta' }, `${area?.name ?? ''}・出題：${e.question.label}・体力 ${e.hp}・倒した回数 ${wins}`)));
  }));

  const equipmentView = () => h('ul', { class: 'dex__grid dex__grid--wide' }, [...data.equipment.values()].map((d) => {
    if (!s.inventory.equipment.includes(d.id)) return unknown(`${SLOTS[d.slot]}・${equipmentSource(data, d)}で手に入る`);
    return h('li', { class: 'dex__card' },
      h('div', { class: 'dex__head' }, itemIcon(d.id), ruby(d.name, d.pinyin ?? '', true, 'dex__zh'), h('span', { class: 'dex__slot' }, SLOTS[d.slot])),
      h('p', { class: 'dex__desc' }, d.desc ?? ''),
      h('p', { class: 'bag__effect' }, effectText(d.effect, data.skills)));
  }));

  const companionsView = () => h('ul', { class: 'dex__grid dex__grid--wide' }, (data.companions ?? []).map((p) => {
    if (!isJoined(s, p.id)) return unknown('物語で出会うと載る');
    const c = CHARACTERS[p.id];
    const aff = s.companions[p.id] ?? { affinity: 0, level: 1 };
    const rest = toNextLevel(aff.affinity);
    const skills = Object.values(data.skills).filter((sk) => sk.owner === p.id);
    return h('li', { class: 'dex__card dex__card--friend' },
      faceIcon(p.id, { face: 'smile', cls: 'dex__face' }),
      h('div', {},
        h('div', { class: 'dex__head' }, ruby(c.name, c.pinyin, true, 'dex__zh'), elem(ELEMENT_OF[p.id])),
        h('p', { class: 'dex__meta' }, `${p.age}歳・`, zh(p.from), `出身・担当：${p.role}`),
        h('p', { class: 'dex__desc' }, p.profile),
        h('p', { class: 'dex__desc' }, '好きなもの：', ...p.likes.flatMap((l, i) => [i ? '、' : '', zh(l)])),
        h('p', { class: 'dex__desc' }, `传音の癖：${p.chatStyle}`),
        h('p', { class: 'dex__meta' }, `親密度 Lv${aff.level}${rest === null ? '（最高）' : `・次の Lv まで ${rest}`}`),
        h('p', { class: 'dex__meta' }, '技：', ...skills.flatMap((sk, i) => [i ? '・' : '', zh(sk.name), `（${sk.desc}）`]))));
  }));

  const badgesView = () => {
    const groups = {};
    for (const a of data.achievements ?? []) (groups[a.group] ??= []).push(a);
    return h('div', { class: 'dex__badges' }, Object.entries(groups).map(([g, list]) => [
      h('h2', { class: 'bag__h' }, GROUPS[g] ?? g),
      h('ul', { class: 'dex__grid dex__grid--wide' }, list.map((a) => {
        const at = s.achievements?.[a.id];
        if (!at && a.hidden) return h('li', { class: 'dex__card dex__card--unknown' }, h('span', { class: 'dex__q' }, '？'), h('span', { class: 'dex__hint' }, '隠し実績。条件はひみつ'));
        const p = progressOf(s, data, a);
        return h('li', { class: `dex__card badge${at ? ' is-got' : ''}` },
          h('div', { class: 'dex__head' }, ribbon(a.id), h('strong', {}, a.name)),
          h('p', { class: 'dex__desc' }, a.id === 'word-all' ? '第1層の本編の語をすべて学ぶ' : a.desc),
          at ? h('p', { class: 'dex__meta' }, `取った日 ${formatTime(at)}`)
            : h('div', { class: 'badge__bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(p.need), 'aria-valuenow': String(p.have) },
              h('span', { style: `width:${p.progress * 100}%` }), h('small', {}, `${p.have} / ${p.need}`)));
      })),
    ]).flat());
  };

  const draw = () => {
    const prog = dexProgress(s, data);
    const all = data.achievements ?? [];
    prog.badges = { have: all.filter((a) => s.achievements?.[a.id]).length, total: all.length };
    const current = TABS.find((t) => t.id === tab);
    const body = tab === 'memories' ? memoryView(game, memories(s, data), memoryParams)
      : current.kinds ? itemsView(current.kinds)
      : tab === 'enemies' ? enemiesView() : tab === 'equipment' ? equipmentView() : tab === 'badges' ? badgesView() : companionsView();
    const p = prog[tab];
    root.replaceChildren(...[
      h('div', { class: 'screen__top' },
        h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go('base') }, '← 野営地へ'),
        h('button', { class: 'btn btn--small guide-open', 'aria-haspopup': 'dialog', onclick: () => showFloorGuide(game) }, '各層の目標・HSK')),
      h('h1', { class: 'screen__title', tabindex: '-1' }, zh('图鉴'), ' ', h('small', {}, '図鑑')),
      h('button', { class: 'btn btn--small', onclick: () => game.go('learn', { returnTo: 'dex' }) }, '竹简一覧　›'),
      h('div', { class: 'dex__tabs', role: 'tablist' }, TABS.map((t) => h('button', {
        class: `dex__tab${t.id === tab ? ' is-on' : ''}`, role: 'tab', 'aria-selected': String(t.id === tab),
        onclick: () => {
          tab = t.id;
          memoryParams = {};
          draw();
          root.querySelector('.dex__tab.is-on')?.focus();
        },
      }, t.label, prog[t.id] && h('small', {}, `${prog[t.id].have}/${prog[t.id].total}`)))),
      tab === 'words' ? h('small', {}, '一番低い段階を表示。全技能が4以上で習熟。') :
      p && h('p', { class: 'dex__sum' }, `${tab === 'badges' ? '取った' : '載った'} ${p.have} / ${p.total}`,
        p.mastered !== undefined ? `・習熟（すべての力が段階${MASTERED_STAGE}以上） ${p.mastered}` : ''),
      body,
    ].filter(Boolean));
  };
  draw();
  return root;
}
