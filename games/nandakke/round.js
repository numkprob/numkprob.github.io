export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;

// A turn keeps only its committed strokes and the most recent cleared drawing.
export class DrawingDraft {
  strokes = [];
  pending = null;
  #cleared = null;

  get canRestore() { return this.#cleared !== null; }

  begin(color, point) {
    this.pending = { color, points: [point] };
  }

  extend(point) {
    this.pending.points.push(point);
  }

  finish(commit) {
    if (commit && this.pending) this.strokes.push(this.pending);
    this.pending = null;
  }

  undo() {
    this.strokes.pop();
  }

  clear() {
    if (!this.strokes.length) return;
    this.#cleared = this.strokes;
    this.strokes = [];
  }

  restore() {
    if (!this.canRestore) return;
    this.strokes = this.#cleared;
    this.#cleared = null;
  }
}

function shuffle(values) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

function avoidFirst(order, previous) {
  if (order[0] !== previous) return;
  const i = 1 + Math.floor(Math.random() * (order.length - 1));
  [order[0], order[i]] = [order[i], order[0]];
}

function turnOrder(people, laps) {
  const first = shuffle(Array.from({ length: people }, (_, i) => i + 1));
  if (laps === 1) return first;
  // Alternate input globally. In lap two each person gets the opposite parity.
  const groups = [0, 1].map(parity => shuffle(first.filter((_, i) => i % 2 === parity)));
  const startingGroup = (people + 1) % 2;
  avoidFirst(groups[startingGroup], first.at(-1));
  const second = Array.from({ length: people }, (_, i) => groups[(startingGroup + i) % 2].shift());
  if (laps === 2) return [...first, ...second];
  const third = shuffle([...first]);
  avoidFirst(third, second.at(-1));
  return [...first, ...second, ...third];
}

export class Round {
  #entries;
  #phase = 'handoff';
  #revealed = 0;
  #order;

  constructor(people, prompt, laps = 1) {
    if (!Number.isInteger(people) || people < MIN_PLAYERS || people > MAX_PLAYERS) {
      throw new RangeError('人数は3〜8人です');
    }
    if (!Number.isInteger(laps) || laps < 1 || laps > 3) {
      throw new RangeError('周回数は1〜3周です');
    }
    this.people = people;
    this.laps = laps;
    this.#order = turnOrder(people, laps);
    this.#entries = [{ kind: 'word', value: prompt }];
  }

  get phase() { return this.#phase; }
  get player() { return this.#entries.length; }
  get totalTurns() { return this.#order.length; }
  get recipient() { return this.#order[this.player - 1]; }
  get lap() { return Math.floor((this.player - 1) / this.people) + 1; }
  get position() { return (this.player - 1) % this.people + 1; }
  get kind() { return this.player % 2 === 1 ? 'drawing' : 'word'; }

  openTurn() {
    if (this.#phase !== 'handoff') return;
    this.#phase = 'turn';
    return this.#entries.at(-1);
  }

  submit(value) {
    if (this.#phase !== 'turn') return false;
    const kind = this.kind;
    if (kind === 'word') {
      if (typeof value !== 'string' || !(value = value.trim())) return false;
    } else if (!Array.isArray(value) || !value.length) {
      return false;
    }
    this.#entries.push({ kind, value });
    this.#phase = this.player > this.totalTurns ? 'ready' : 'handoff';
    return true;
  }

  revealNext() {
    if (this.#phase !== 'ready' && this.#phase !== 'reveal') return;
    const index = this.#revealed++;
    this.#phase = this.#revealed === this.#entries.length ? 'complete' : 'reveal';
    if (index === 0) return { index, ...this.#entries[index] };
    return {
      index,
      recipient: this.#order[index - 1],
      lap: Math.floor((index - 1) / this.people) + 1,
      ...this.#entries[index],
    };
  }
}
