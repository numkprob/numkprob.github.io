// 記録と集計は百分の一秒単位にそろえ、表示した各人の記録と合計を一致させる。
export const TARGET = 700;
export const TAP_GUARD_MS = 400;

export class RelayRound {
  constructor(people) {
    if (!Number.isInteger(people) || people < 2 || people > 8) {
      throw new RangeError('人数は2〜8人');
    }
    this.people = people;
    this.splits = [];
    this.startedAt = null;
    this.lastTap = -Infinity;
  }

  get phase() {
    if (this.splits.length === this.people) return 'complete';
    return this.startedAt === null ? 'ready' : 'timing';
  }

  canTap(now) {
    return now - this.lastTap >= TAP_GUARD_MS;
  }

  tap(now) {
    if (this.phase === 'complete' || !this.canTap(now)) return false;
    this.lastTap = now;
    if (this.startedAt === null) {
      this.startedAt = now;
    } else {
      this.splits.push(Math.round((now - this.startedAt) / 10));
      this.startedAt = null;
    }
    return true;
  }

  interrupt() {
    if (this.startedAt === null) return false;
    this.startedAt = null;
    return true;
  }

  result() {
    if (this.phase !== 'complete') return null;
    let early = 0;
    let late = 0;
    const splits = this.splits.map(time => {
      const difference = time - TARGET;
      early += Math.max(0, -difference);
      late += Math.max(0, difference);
      return { time, difference };
    });
    const target = this.people * TARGET;
    const difference = late - early;
    return { splits, target, total: target + difference, difference, offset: Math.min(early, late) };
  }
}
