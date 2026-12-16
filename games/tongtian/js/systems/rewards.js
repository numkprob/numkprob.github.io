// 表示専用の所持数。元のセーブと参照を共有しない。
export function inventoryCounts(inventory) {
  const counts = new Map([['coins', inventory.coins]]);
  for (const group of [inventory.items, inventory.materials]) {
    for (const [id, n] of Object.entries(group)) counts.set(id, n);
  }
  for (const id of inventory.equipment) counts.set(id, 1);
  return counts;
}

export function gains(before, after) {
  const result = [];
  if (!before) return result;
  for (const [id, n] of after) {
    const amount = n - (before.get(id) ?? 0);
    if (amount > 0) result.push({ id, amount });
  }
  return result;
}
