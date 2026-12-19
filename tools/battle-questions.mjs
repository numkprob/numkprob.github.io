// 既習全件を固定し、出題の偏りを比較する。復習段階・期限の更新は含めない。
import { readFileSync } from 'node:fs';
import { buildItems, skillsOf } from '../games/tongtian/js/core/data.js';
import { createBattle, chooseAction, pickBattleItem } from '../games/tongtian/js/systems/battle.js';

const load = name => JSON.parse(readFileSync(new URL('../games/tongtian/data/floor1/' + name + '.json', import.meta.url)));
const items = buildItems(Object.fromEntries(['vocab', 'syllables', 'hanzi', 'grammar'].map(k => [k, load(k)])));
const enemies = load('enemies');
const mixed = chooseAction(createBattle(enemies[0], { companions: [] }), 'word').question;
let index = 0;
const srs = {};
for (const item of items.values()) {
  srs[item.id] = {};
  for (const skill of skillsOf(item)) {
    const n = ++index;
    srs[item.id][skill] = { stage: 2, hist: [n % 13 ? 1 : 0], due: n % 4 ? 2 : 0 };
  }
}

for (const audio of [true, false]) {
  let seed = 789;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const formats = {};
  let total = 0, same = 0, recent = 0, repeat = 0, consecutive = 0, weak = 0, due = 0;
  for (const enemy of enemies) {
    for (let i = 0; i < 50; i++) {
      const history = [];
      for (let j = 0; j < 12; j++) {
        const defense = j % 2 === 1;
        const { item, skill } = pickBattleItem(srs, items, defense ? enemy.question : mixed,
          { now: 1, rand, audio, previous: history.at(-1)?.id, history, defense });
        if (history.at(-1)?.hanzi === item.hanzi) same++;
        if (history.some(h => h.hanzi === item.hanzi)) recent++;
        if (history.at(-1)?.skill === skill) repeat++;
        if (!defense) {
          formats[skill] = (formats[skill] ?? 0) + 1;
          if (history.at(-2)?.skill === skill) consecutive++;
          if (!srs[item.id][skill].hist[0]) weak++;
          if (!srs[item.id][skill].due) due++;
        }
        history.push({ id: item.id, hanzi: item.hanzi, skill, defense });
        if (history.length > 3) history.shift();
        total++;
      }
    }
  }
  console.log({ audio, total, same, recent, repeat, consecutive, weak, due, formats });
}
