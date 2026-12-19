import { judge, rules } from './judge.js';
import { recordOf } from './records.js';

const base = { program: 3, aperture: 8, seconds: 1 / 125, iso: 400, mm: 35, ev: 0 };
const comparison = { program: [1, 4], aperture: [5.6, 11], seconds: [1 / 30, 1 / 250],
  iso: [800, 3200], mm: [35, 50], ev: [-1, 1] };

export function samplePhotos(id) {
  const targets = Object.entries(rules[id]);
  const count = Math.max(2, ...targets.map(([, choices]) => choices.length));
  return Array.from({ length: count }, (_, index) => {
    const values = { ...base, seconds: index ? 1 / 250 : base.seconds };
    for (const [key, choices] of targets) values[key] = choices[Math.min(index, choices.length - 1)];
    // For a single-setting exercise, include one intentional mismatch.
    if (index === 1 && count === 2 && targets.length && targets.every(([, choices]) => choices.length === 1)) {
      const [key, [target]] = targets.at(-1);
      values[key] = comparison[key].find(value => value !== target);
    }
    return { values, status: judge(id, values).status };
  });
}

export function seedTheme(state, id) {
  const record = recordOf(state, id);
  if (record.photos?.length) return false;
  state.themes[id] = { ...record, photos: samplePhotos(id) };
  return true;
}