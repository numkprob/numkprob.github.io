// ============================================================
// 通天塔：戦闘と区域の数値を確かめるシミュレーション（段階3-8）
// 使い方：node tools/balance-sim.mjs [正答率] [Lv] [standard|none|strong] [熱茶の初期数]
// 初正解5件でLv2、20件でLv3。初正解中心の攻略と復習後の攻略を分けて比較する。
// 強装備は市場以降に松煙墨（木）、祭殿では会心印も加える。正答率はヒント込みの想定で、時間切れは別途模擬しない。
// ゲームの本物の戦闘の計算（js/systems/battle.js）で、区域ごとの敵と何度も戦わせ、
// かかるターン数・受けるダメージ・負ける割合を表にする。
// 区域を1周したときの体力の減り方（休める場所・热茶込み）も出す。
// ============================================================
import { readFileSync } from 'node:fs';
import {
  createBattle, actions, chooseAction, resolveAnswer, enemyTurn, resolveDefense, partyMaxHp, wantsWord,
} from '../games/tongtian/js/systems/battle.js';
import { rinneEnemy, rinneBattleOpts } from '../games/tongtian/js/systems/rinne.js';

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
const TEA = Number(process.argv[5] ?? 3);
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

// 区域ごとの想定（その区域に初めて来たときのプレイヤー）
// 親密度は、会話で自然な返事を選んだときの値（tools の計算と tests/chat.test.js の通しの値に合わせる）
const SETUP = {
  a1: { lv: LV, aff: { xiaoyang: 2 }, gear: [] },
  a2: { lv: LV, aff: { xiaoyang: 2, suyun: 1 }, gear: [] },
  a3: { lv: LV, aff: { xiaoyang: 3, suyun: 1 }, gear: [] },
  a4: { lv: LV, aff: { xiaoyang: 3, suyun: 1, gumo: 1 }, gear: ['zhubi'] },
  a5: { lv: LV, aff: { xiaoyang: 4, suyun: 3, gumo: 3 }, gear: ['qingtongbi', 'shiyan'] }, // 饕餮に挑む条件：3人とも親密度Lv3以上
};
// 鼎（a4）は第7章。装備は青铜笔の前
const ENEMY_SETUP = { taotiewending: { lv: LV, aff: { xiaoyang: 4, suyun: 2, gumo: 2 }, gear: ['zhubi', 'shiyan'] } };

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
  const companions = Object.entries(setup.aff).map(([id, level]) => ({
    id, name: id, level, element: ELEMENT_OF[id], skills: companionSkills(state, { skills, equipment }, id),
  }));
  return { lv: setup.lv, maxHp: partyMaxHp(setup.lv), companions, ...stats, atkBonus: stats.atk };
}

/** 1回戦う。hp：始めの体力。戻り値：{ won, turns, hp, tea } */
function fight(enemy, p, hp, tea, rand, extra = {}) {
  const b = createBattle(enemy, { ...p, hp, tea, ...extra });
  const answer = () => ({ correct: rand() < ACC, ms: 2500 + rand() * 5000, stage: rand() < 0.6 ? 2 : 4 });
  for (let guard = 0; guard < 200; guard++) {
    if (b.phase === 'won') return { won: true, turns: b.turn, hp: b.party.hp, tea: b.tea };
    const list = actions(b).filter((a) => !a.disabled);
    const has = (id) => list.some((a) => a.id === id);
    let act = 'word';
    const ward = b.enemy.ward && b.wardUp ? `skill:${b.enemy.ward.skill}` : null;
    if (b.party.hp < b.party.maxHp * 0.35 && has('tea')) act = 'tea';
    else if (ward && has(ward)) act = ward;
    else if (has('reclaim')) act = 'reclaim';
    else if (has('combo')) act = 'combo';
    else if (has('skill:dagi') && b.party.hp < b.party.maxHp * 0.7) act = 'skill:dagi';
    else if (has('skill:pozi')) act = 'skill:pozi';
    else if (has('skill:qingyin')) act = 'skill:qingyin';
    let r = chooseAction(b, act);
    while (r.question) r = resolveAnswer(b, answer());
    if (r.next === 'won' || b.phase === 'won') continue;
    // 饕餮の第1段階：語を食べる（語は数だけ数えればよいので、仮の ID）
    enemyTurn(b, { word: wantsWord(b) ? { id: `w${b.turn}`, hanzi: '字' } : null });
    let d;
    do d = resolveDefense(b, { correct: rand() < ACC }); while (d.next === 'defense');
    if (d.next === 'lost') return { won: false, turns: b.turn, hp: 0, tea: b.tea };
  }
  throw new Error('戦いが終わらない');
}

const pct = (x) => Number.isNaN(x) ? '—' : `${(x * 100).toFixed(1)}%`;
const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;

console.log(`正答率 ${pct(ACC)}・プレイヤー Lv${LV}・装備 ${mode}・各 ${RUNS} 回\n`);
console.log(`敵ごと（満タンの体力・热茶${TEA}杯から）`);
console.log('区域 敵            体力 攻 防  ターン  勝利時HP減  負け  热茶');
for (const area of map.areas) {
  const ids = [...new Set(area.objects.filter((o) => o.type === 'battle').map((o) => o.enemy))];
  for (const id of ids) {
    const e = enemies.get(id);
    const p = party(ENEMY_SETUP[id] ?? SETUP[area.id]);
    const rs = Array.from({ length: RUNS }, (_, i) => fight(e, p, p.maxHp, TEA, randomFor(i)));
    const won = rs.filter((r) => r.won);
    console.log(
      `${area.id}  ${(e.name + (e.boss ? '★' : '')).padEnd(8, '　')} ${String(e.hp).padStart(4)} ${String(e.atk).padStart(2)} ${String(e.def).padStart(2)}  `
      + `${avg(rs.map((r) => r.turns)).toFixed(1).padStart(5)}  ${pct(1 - avg(won.map((r) => r.hp)) / p.maxHp).padStart(8)}  `
      + `${pct(1 - won.length / RUNS).padStart(4)}  ${avg(rs.map((r) => TEA - r.tea)).toFixed(1)}`,
    );
  }
}

// 区域を1周：入口から地図の上の戦闘を順に（y の大きい順＝入口側から）。休める場所で全回復
console.log(`\n区域を1周（体力は持ち越し、休める場所を通るかボスの前で全回復、热茶${TEA}杯から）`);
for (const area of map.areas) {
  const p = party(SETUP[area.id]);
  const stops = area.objects.filter((o) => o.type === 'battle' || o.type === 'rest')
    .sort((a, b) => (b.y - a.y) || (a.x - b.x));
  let lost = 0; let lowest = []; let teaUsed = [];
  for (let i = 0; i < RUNS; i++) {
    let hp = p.maxHp; let tea = TEA; const rand = randomFor(i); let low = 1;
    let dead = false;
    for (const o of stops) {
      if (o.type === 'rest') { hp = p.maxHp; continue; }
      const e = enemies.get(o.enemy);
      // ボスの前は、休める場所へ戻って体力を戻す（ヒントでもそう案内する）
      if (e.boss && stops.some((x) => x.type === 'rest')) hp = p.maxHp;
      const pe = ENEMY_SETUP[o.enemy] ? party(ENEMY_SETUP[o.enemy]) : p;
      const r = fight(e, pe, Math.min(hp, pe.maxHp), tea, rand);
      if (!r.won) { dead = true; break; }
      hp = r.hp; tea = r.tea; low = Math.min(low, hp / p.maxHp);
    }
    if (dead) lost++; else { lowest.push(low); teaUsed.push(TEA - tea); }
  }
  console.log(`${area.id} ${area.name.padEnd(7, '　')} 戦闘 ${stops.filter((o) => o.type === 'battle').length}・休み ${stops.filter((o) => o.type === 'rest').length}  途中で負ける ${pct(lost / RUNS).padStart(4)}  いちばん減ったとき 残り${pct(avg(lowest))}  热茶 ${teaUsed.length ? avg(teaUsed).toFixed(1) : '—'}杯`);
}

// 輪回（段階5-5）：饕餮を輪ごとに。縛りなし（答えの速さは同じとして、時間の短さは数えない）
console.log(`\n輪回（饕餮・縛りなし。a5 の仲間と装備、満タン・热茶${TEA}杯から）`);
for (const round of [1, 2, 3, 5, 8]) {
  const e = rinneEnemy(enemies.get('taotie'), round);
  const p = party(SETUP.a5);
  const o = rinneBattleOpts(round);
  const rs = Array.from({ length: RUNS }, (_, i) => fight(e, p, p.maxHp, TEA, randomFor(i), { timeScale: o.timeScale }));
  console.log(`第${round}輪  体力 ${e.hp}・攻 ${e.atk}  ターン ${avg(rs.map((r) => r.turns)).toFixed(1)}  負け ${pct(1 - rs.filter((r) => r.won).length / RUNS)}`);
}
