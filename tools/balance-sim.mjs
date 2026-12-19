// 第1層の比較用。node tools/balance-sim.mjs [正答率] [Lv] [standard|none|strong] [初期茶] [通常|技多用|回復技なし|単独|相性|晓阳抜き|苏云抜き|顾墨抜き] [習熟済み出題率]
// 正答率はヒント込み・時間切れ判定前。回答時間は攻守とも一様に2.5〜7.5秒。
// 竹简・封印・試練は通過済みとし、Lvと習熟済み出題率は独立に固定。個別の語の復習期限は追わない。
import { readFileSync } from 'node:fs';
import {
  createBattle, actions, chooseAction, resolveAnswer, enemyTurn, resolveDefense, partyMaxHp, wantsWord, answerLimit, matchup, companionAtk,
} from '../games/tongtian/js/systems/battle.js';
import { rinneEnemy, rinneBattleOpts } from '../games/tongtian/js/systems/rinne.js';

import { createNewSave } from '../games/tongtian/js/core/state.js';
import { MASTERED_STAGE } from '../games/tongtian/js/core/srs.js';
import { teaRefill } from '../games/tongtian/js/systems/rewards.js';
import { equipStats } from '../games/tongtian/js/systems/equipment.js';
import { companionSkills } from '../games/tongtian/js/systems/training.js';
import { ELEMENT_OF } from '../games/tongtian/js/systems/companions.js';
const root = new URL('../games/tongtian/data/', import.meta.url);
const load = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const enemies = new Map((process.env.ENEMIES_JSON ? JSON.parse(readFileSync(process.env.ENEMIES_JSON, 'utf8')) : load('floor1/enemies.json')).map((e) => [e.id, e]));
const skills = load('common/skills.json');
const equipment = new Map(load('common/equipment.json').map((e) => [e.id, e]));
const map = load('floor1/map.json');

const ACC = Number(process.argv[2] ?? 0.8); // 正答率
const RUNS = 2000;
const LV = Number(process.argv[3] ?? 3);
const mode = process.argv[4] ?? 'standard';
const TEA = Number(process.argv[5] ?? createNewSave().inventory.items.tea);
const policy = process.argv[6] ?? '通常';
const mastered = Number(process.argv[7] ?? 0);
const omit = { '晓阳抜き': 'xiaoyang', '苏云抜き': 'suyun', '顾墨抜き': 'gumo' };
if (!['通常', '技多用', '回復技なし', '単独', '相性', ...Object.keys(omit)].includes(policy) || !(mastered >= 0 && mastered <= 1))
  throw Error('戦い方・習熟済み出題率の指定を確認してください');
if (!(ACC >= 0 && ACC <= 1 && Number.isInteger(LV) && LV > 0 && Number.isInteger(TEA) && TEA >= 0)
    || !['standard', 'none', 'strong'].includes(mode)) throw Error('正答率・Lv・装備・熱茶の指定を確認してください');

// 各試行の開始時に同じ乱数列に戻す。敵の強さを変えたときに、前の試行の長さで次の試行がずれない。
function randomFor(index) {
  let x = Math.imul(index + 1, 2654435761) >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

// tests/fullgame.test.js の自然な返事での到達例。買い物後は筆と硯を付け替える。
// 「単独」「none」は仲間や装備の寄与を見るため、物語の条件を無視する対照実験。
const a1 = { aff: { xiaoyang: 3 }, gear: [] };
const a2 = { aff: { ...a1.aff, suyun: 1 }, gear: [] };
const joined = { aff: { ...a2.aff, gumo: 1 }, gear: [] };
const market = { aff: { xiaoyang: 4, suyun: 2, gumo: 2 }, gear: ['zhubi', 'shiyan'] };
const altar = { aff: market.aff, gear: ['qingtongbi', 'shiyan'] };
const boss = { aff: { xiaoyang: 4, suyun: 3, gumo: 3 }, gear: altar.gear };
function setupFor(room) {
  if (room.enemy === 'taotie') return boss;
  if (room.enemy === 'kui' || room.id === 'a4-r03') return joined;
  return { a1, a2, a3: a2, a4: market, a5: altar }[enemies.get(room.enemy).area];
}

function party(setup) {
  const equipped = {};
  let gear = setup.gear;
  if (mode === 'none') gear = [];
  if (mode === 'strong' && gear.length) {
    gear = gear.includes('qingtongbi')
      ? ['qingtongbi', 'shiyan', 'songyanmo', 'huixinyin']
      : ['langhaobi', 'shiyan', 'songyanmo'];
  }
  for (const id of gear) equipped[equipment.get(id).slot] = id;
  const state = { inventory: { equipped }, minigames: { glyphForge: {} } };
  const stats = equipStats(state, equipment);
  const companions = Object.entries(policy === '単独' ? {} : setup.aff).filter(([id]) => id !== omit[policy]).map(([id, level]) => ({
    id, name: id, level, element: ELEMENT_OF[id], skills: companionSkills(state, { skills, equipment }, id),
  }));
  return { lv: LV, maxHp: partyMaxHp(LV), companions, ...stats, atkBonus: stats.atk };
}

/** 1回戦う。敗北時は resolveDefense が増やした次の手番を数えない。 */
function fight(enemy, p, hp, tea, rand, extra = {}) {
  const b = createBattle(enemy, { ...p, hp, tea, ...extra });
  let questions = 0, timeouts = 0;
  const answer = (kind) => {
    const limit = answerLimit(b, kind);
    const ms = 2500 + rand() * 5000;
    const correct = rand() < ACC;
    const stage = rand() < mastered ? MASTERED_STAGE : 0;
    questions++;
    if (ms >= limit) timeouts++;
    return { correct: correct && ms < limit, ms: Math.min(ms, limit), stage };
  };
  for (let guard = 0; guard < 200; guard++) {
    if (b.phase === 'won') return { won: true, turns: b.turn, questions, timeouts, hp: b.party.hp, tea: b.tea };
    const list = actions(b).filter((a) => !a.disabled);
    const has = (id) => list.some((a) => a.id === id);
    let act = 'word';
    const ward = b.enemy.ward && b.wardUp ? `skill:${b.enemy.ward.skill}` : null;
    if (b.party.hp < b.party.maxHp * 0.35 && has('tea')) act = 'tea';
    else if (ward && has(ward)) act = ward;
    else if (has('reclaim')) act = 'reclaim';
    else if (has('combo')) act = 'combo';
    else if (policy !== '回復技なし' && has('skill:dagi') && b.party.hp < b.party.maxHp * 0.7) act = 'skill:dagi';
    else if (policy === '技多用' && has('skill:pozi')) act = 'skill:pozi';
    else if (policy === '技多用' && has('skill:qingyin')) act = 'skill:qingyin';
    // 通常は従来通り先頭。相性・仲間抜きでは属性優先、等倍なら親密度の高い順。
    const partner = act === 'combo' && (policy === '相性' || omit[policy])
      ? [...b.companions].sort((a, c) => matchup(b.enemy, c.element) - matchup(b.enemy, a.element)
        || companionAtk(c.level) - companionAtk(a.level))[0] : null;
    let r = chooseAction(b, act, partner?.id);
    if (r.ignored) throw new Error('選択できない行動 ' + act);
    while (r.question) r = resolveAnswer(b, answer());
    if (r.next === 'won' || b.phase === 'won') continue;
    // 饕餮の第1段階：語を食べる（語は数だけ数えればよいので、仮の ID）
    enemyTurn(b, { word: wantsWord(b) ? { id: `w${b.turn}`, hanzi: '字' } : null });
    let d;
    do d = resolveDefense(b, answer('defense')); while (d.next === 'defense');
    if (d.next === 'lost') return { won: false, turns: b.turn - 1, questions, timeouts, hp: 0, tea: b.tea };
  }
  throw new Error(`戦いが終わらない：${enemy.name}`);
}

const pct = (x) => Number.isNaN(x) ? '—' : `${(x * 100).toFixed(1)}%`;
const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;

const mean = (rs, field) => avg(rs.map(r => r[field])).toFixed(2);
const loss = rs => pct(rs.filter(r => !r.won).length / rs.length);
console.log(`正答率 ${pct(ACC)}・Lv${LV}・装備 ${mode}・${policy}・習熟済み出題 ${pct(mastered)}・各 ${RUNS} 回`);
console.log(`単戦（満タン・热茶${TEA}杯） 区域 敵 部屋 体力 攻 防 ターン 問数 時間切れ数 敗北率 茶消費 勝利時HP減`);
for (const area of map.areas) {
  const seen = new Set();
  for (const room of area.objects.filter(o => o.type === 'battle')) {
    const e = enemies.get(room.enemy);
    const setup = setupFor(room);
    const key = JSON.stringify([e.id, setup]);
    if (seen.has(key)) continue;
    seen.add(key);
    const p = party(setup);
    const rs = Array.from({ length: RUNS }, (_, i) => fight(e, p, p.maxHp, TEA, randomFor(i)));
    const won = rs.filter(r => r.won);
    console.log(area.id, e.name, room.id, e.hp, e.atk, e.def, mean(rs, 'turns'), mean(rs, 'questions'),
      mean(rs, 'timeouts'), loss(rs), avg(rs.map(r => TEA - r.tea)).toFixed(2), pct(1 - avg(won.map(r => r.hp)) / p.maxHp));
  }
}

// 全戦・全回収の一例。入口側からの概算順。休憩点・ボス前で全快、階段ではHPも茶も持ち越す。
// 戦闘ごとに乱数列を固定し、全滅時は茶を戻さず全快して再戦。購入・再出現は含めない。
const stops = map.areas.flatMap(a => a.objects.filter(o => ['battle', 'rest', 'puzzle', 'chest'].includes(o.type))
  .sort((a, b) => b.y - a.y || a.x - b.x));
const route = stops.map(o => ({ o, p: o.type === 'battle' ? party(setupFor(o)) : null }));

const areas = new Map(map.areas.map(a => [a.id, { name: a.name, entered: 0, lost: 0, used: 0 }]));
const runs = [];
for (let i = 0; i < RUNS; i++) {
  let tea = TEA, supplied = 0, hp = partyMaxHp(LV), losses = 0, questions = 0, cleared = true;
  const visited = new Set(), lostIn = new Set();
  for (const [j, { o, p }] of route.entries()) {
    const add = teaRefill(tea, o.reward?.items?.tea ?? 0);
    tea += add;
    supplied += add;
    if (o.type === 'rest') hp = partyMaxHp(LV);
    if (!p) continue;
    const e = enemies.get(o.enemy);
    const area = areas.get(e.area);
    if (!visited.has(e.area)) { visited.add(e.area); area.entered++; }
    if (e.boss) hp = p.maxHp;
    const rand = randomFor(i + j * RUNS);
    for (let attempt = 1; attempt <= 10; attempt++) {
      const r = fight(e, p, hp, tea, rand);
      area.used += tea - r.tea;
      tea = r.tea;
      questions += r.questions;
      if (r.won) { hp = r.hp; break; }
      hp = p.maxHp;
      losses++;
      if (!lostIn.has(e.area)) { lostIn.add(e.area); area.lost++; }
      if (attempt === 10) cleared = false;
    }
    if (!cleared) break;
  }
  if (cleared) runs.push({ losses, questions, tea, supplied, used: TEA + supplied - tea });
}
console.log('全回収（階段で持ち越し） 区域 到達回数 区域内で1回以上敗北 到達時平均茶消費');
for (const a of areas.values()) {
  console.log(a.name, a.entered, pct(a.lost / a.entered), a.entered ? (a.used / a.entered).toFixed(2) : '—');
}
console.log(`全回収 初期${TEA} 各戦10回以内に完走 ${pct(runs.length / RUNS)} 無敗 ${pct(runs.filter(r => !r.losses).length / RUNS)}`);
console.log(`完走時平均 敗北${mean(runs, 'losses')} 問数${mean(runs, 'questions')} 茶補充${mean(runs, 'supplied')} 茶消費${mean(runs, 'used')} 残り${mean(runs, 'tea')}`);

console.log('輪回（縛りなし・満タン） 輪 体力 攻 ターン 問数 時間切れ数 敗北率');
for (const round of [1, 2, 3, 5, 8]) {
  const e = rinneEnemy(enemies.get('taotie'), round);
  const p = party(boss);
  const { timeScale } = rinneBattleOpts(round);
  const rs = Array.from({ length: RUNS }, (_, i) => fight(e, p, p.maxHp, TEA, randomFor(i), { timeScale }));
  console.log(`第${round}輪`, e.hp, e.atk, mean(rs, 'turns'), mean(rs, 'questions'), mean(rs, 'timeouts'), loss(rs));
}
