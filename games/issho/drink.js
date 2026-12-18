export const cupAmounts = Array.from({ length: 10 }, (_, index) => (index + 1) / 2)

export function targetSide([a, b], rule) {
  if (a === b) return 'all'
  if (a === 0 || b === 0) return rule === 'majority' ? 'all' : 'none'
  const aIsMajority = a > b
  return aIsMajority === (rule === 'majority') ? 'a' : 'b'
}
