export const LIMIT = 200_000;

export function initialCount(digits, repeat) {
  let total = 1;
  for (let i = 0; i < digits; i++) total *= repeat ? 10 : 10 - i;
  return total;
}

// 同じ履歴を持つ人は同じ候補集合を参照する。別の結果が出た手でだけ分割する。
export function createFilter(digits, repeat, players) {
  const total = initialCount(digits, repeat);
  if (total > LIMIT) return null;
  const pool = [];
  function generate(prefix, used) {
    if (prefix.length === digits) {
      pool.push(prefix);
      return;
    }
    for (let n = 0; n < 10; n++) {
      const bit = 1 << n;
      if (repeat || !(used & bit)) generate(prefix + n, used | bit);
    }
  }
  generate("", 0);
  let remaining = Array(players).fill(pool);
  return (guess, hits) => {
    const partitions = new Map();
    remaining = remaining.map((options, player) => {
      if (!partitions.has(options)) {
        const buckets = Array.from({length: digits + 1}, () => []);
        for (const option of options) {
          let matches = 0;
          for (let i = 0; i < digits; i++) if (option[i] === guess[i]) matches++;
          buckets[matches].push(option);
        }
        partitions.set(options, buckets);
      }
      return partitions.get(options)[hits[player]];
    });
    return remaining.map(options => options.length);
  };
}
