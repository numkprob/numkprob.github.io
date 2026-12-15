// ============================================================
// 通天塔：戦闘と区域の数値を確かめるシミュレーション（段階3-8）
// 使い方：node tools/balance-sim.mjs [正答率 0〜1] [プレイヤーLv（省略で1）]
// Lv は習熟（何日もかけた復習）で上がるので、一気に進めた人は Lv1 のまま。Lv1 で勝てることを目安にする。
// ゲームの本物の戦闘の計算（js/systems/battle.js）で、区域ごとの敵と何度も戦わせ、
// かかるターン数・受けるダメージ・負ける割合を表にする。
// 区域を1周したときの体力の減り方（休める場所・热茶込み）も出す。
// ============================================================
import { readFileSync } from 'node:fs';
import {
  createBattle, actions, chooseAction, resolveAnswer, enemyTurn, resolveDefense, partyMaxHp, wantsWord,
} from '../games/tongtian/js/systems/battle.js';
import { rinneEnemy, rinneBattleOpts } from '../games/tongtian/js/systems/rinne.js';

const root = new URL('../games/tongtian/data/', import.meta.url);
const load = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const enemies = new Map((process.env.ENEMIES_JSON ? JSON.parse(readFileSync(process.env.ENEMIES_JSON, 'utf8')) : load('floor1/enemies.json')).map((e) => [e.id, e]));
const skills = load('common/skills.json');
const equipment = new Map(load('common/equipment.json').map((e) => [e.id, e]));
const map = load('floor1/map.json');

const ACC = Number(process.argv[2] ?? 0.8); // 正答率
const RUNS = 2000;
const LV = Number(process.argv[3] ?? 1);

// 区域ごとの想定（その区域に初めて来たときのプレイヤー）
// lv：習熟20語ごとに1上がる。affinity：仲間の親密度 Lv。gear：装備
const ELEMENT_OF = { xiaoyang: 'fire', suyun: 'water', gumo: 'wood' };
// 親密度は、会話で自然な返事を選んだときの値（tools の計算と tests/chat.test.js の通しの値に合わせる）
const SETUP = {
  a1: { lv: LV, aff: { xiaoyang: 2 }, gear: [] },
  a2: { lv: LV, aff: { xiaoyang: 2, suyun: 1 }, gear: [] },
  a3: { lv: LV, aff: { xiaoyang: 3, suyun: 1 }, gear: [] },
  a4: { lv: LV, aff: { xiaoyang: 3, suyun: 1, gumo: 1 }, gear: ['zhubi'] },
  a5: { lv: LV, aff: { xiaoyang: 4, suyun: 3, gumo: 3 }, gear: ['zhubi', 'shiyan', 'qingtongbi'] }, // 饕餮に挑む条件：3人とも親密度Lv3以上
};
// 鼎（a4）は第7章。装備は青铜笔の前
const ENEMY_SETUP = { taotiewending: { lv: LV, aff: { xiaoyang: 4, suyun: 2, gumo: 2 }, gear: ['zhubi', 'shiyan'] } };

function party(setup) {
  const gear = { atk: 0, timeMs: 0, guard: 0 };
  const slots = {};
  for (const id of setup.gear) slots[equipment.get(id).slot] = equipment.get(id);
  for (const g of Object.values(slots)) {
    gear.atk += g.effect.atk ?? 0; gear.timeMs += g.effect.timeMs ?? 0; gear.guard += g.effect.guard ?? 0;
  }
  const companions = Object.entries(setup.aff).map(([id, level]) => ({
    id, name: id, level, element: ELEMENT_OF[id], skills: skills.filter((s) => s.owner === id),
  }));
  return { lv: setup.lv, maxHp: partyMaxHp(setup.lv), companions, atkBonus: gear.atk, timeMs: gear.timeMs, guard: gear.guard };
}

/** 1回戦う。hp：始めの体力。戻り値：{ won, turns, hp, tea } */
function fight(enemy, p, hp, tea, rand = Math.random, extra = {}) {
  const b = createBattle(enemy, { ...p, hp, tea, ...extra });
  const answer = () => ({ correct: rand() < ACC, ms: 2500 + rand() * 5000, stage: rand() < 0.6 ? 2 : 4 });
  for (let guard = 0; guard < 200; guard++) {
    if (b.phase === 'won') return { won: true, turns: b.turn, hp: b.party.hp, tea: b.tea };
    const list = actions(b).filter((a) => !a.disabled);
    const has = (id) => list.some((a) => a.id === id);
    let act = 'word';
    const ward = enemy.ward && b.wardUp ? `skill:${enemy.ward.skill}` : null;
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

const pct = (x) => `${Math.round(x * 100)}%`;
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;

console.log(`正答率 ${pct(ACC)}・プレイヤー Lv${LV}・各 ${RUNS} 回\n`);
console.log('敵ごと（満タンの体力・热茶3杯から）');
console.log('区域 敵            体力 攻 防  ターン  受けた体力  負け  热茶');
for (const area of map.areas) {
  const ids = [...new Set(area.objects.filter((o) => o.type === 'battle').map((o) => o.enemy))];
  for (const id of ids) {
    const e = enemies.get(id);
    const p = party(ENEMY_SETUP[id] ?? SETUP[area.id]);
    const rs = Array.from({ length: RUNS }, () => fight(e, p, p.maxHp, 3));
    const won = rs.filter((r) => r.won);
    console.log(
      `${area.id}  ${(e.name + (e.boss ? '★' : '')).padEnd(8, '　')} ${String(e.hp).padStart(4)} ${String(e.atk).padStart(2)} ${String(e.def).padStart(2)}  `
      + `${avg(rs.map((r) => r.turns)).toFixed(1).padStart(5)}  ${pct(1 - avg(won.map((r) => r.hp)) / p.maxHp).padStart(8)}  `
      + `${pct(1 - won.length / RUNS).padStart(4)}  ${avg(won.map((r) => 3 - r.tea)).toFixed(1)}`,
    );
  }
}

// 区域を1周：入口から地図の上の戦闘を順に（y の大きい順＝入口側から）。休める場所で全回復
console.log('\n区域を1周（体力は持ち越し、休める場所を通るかボスの前で全回復、热茶3杯から）');
for (const area of map.areas) {
  const p = party(SETUP[area.id]);
  const stops = area.objects.filter((o) => o.type === 'battle' || o.type === 'rest')
    .sort((a, b) => (b.y - a.y) || (a.x - b.x));
  let lost = 0; let lowest = []; let teaUsed = [];
  for (let i = 0; i < RUNS; i++) {
    let hp = p.maxHp; let tea = 3; let low = 1;
    let dead = false;
    for (const o of stops) {
      if (o.type === 'rest') { hp = p.maxHp; continue; }
      const e = enemies.get(o.enemy);
      // ボスの前は、休める場所へ戻って体力を戻す（ヒントでもそう案内する）
      if (e.boss && stops.some((x) => x.type === 'rest')) hp = p.maxHp;
      const pe = ENEMY_SETUP[o.enemy] ? party(ENEMY_SETUP[o.enemy]) : p;
      const r = fight(e, pe, Math.min(hp, pe.maxHp), tea);
      if (!r.won) { dead = true; break; }
      hp = r.hp; tea = r.tea; low = Math.min(low, hp / p.maxHp);
    }
    if (dead) lost++; else { lowest.push(low); teaUsed.push(3 - tea); }
  }
  console.log(`${area.id} ${area.name.padEnd(7, '　')} 戦闘 ${stops.filter((o) => o.type === 'battle').length}・休み ${stops.filter((o) => o.type === 'rest').length}  途中で負ける ${pct(lost / RUNS).padStart(4)}  いちばん減ったとき 残り${pct(avg(lowest))}  热茶 ${avg(teaUsed).toFixed(1)}杯`);
}

// 輪回（段階5-5）：饕餮を輪ごとに。縛りなし（答えの速さは同じとして、時間の短さは数えない）
console.log('\n輪回（饕餮・縛りなし。a5 の仲間と装備、満タン・热茶3杯から）');
for (const round of [1, 2, 3, 5, 8]) {
  const e = rinneEnemy(enemies.get('taotie'), round);
  const p = party(SETUP.a5);
  const o = rinneBattleOpts(round);
  const rs = Array.from({ length: RUNS }, () => fight(e, p, p.maxHp, 3, Math.random, { timeScale: o.timeScale }));
  console.log(`第${round}輪  体力 ${e.hp}・攻 ${e.atk}  ターン ${avg(rs.map((r) => r.turns)).toFixed(1)}  負け ${pct(1 - rs.filter((r) => r.won).length / RUNS)}`);
}
