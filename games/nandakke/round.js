export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;

export class Round {
  #entries;
  #phase = 'handoff';
  #revealed = 0;

  constructor(people, prompt) {
    if (!Number.isInteger(people) || people < MIN_PLAYERS || people > MAX_PLAYERS) {
      throw new RangeError('人数は3〜8人です');
    }
    this.people = people;
    this.#entries = [{ kind: 'word', value: prompt }];
  }

  get phase() { return this.#phase; }
  get player() { return this.#entries.length; }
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
    this.#phase = this.player > this.people ? 'ready' : 'handoff';
    return true;
  }

  revealNext() {
    if (this.#phase !== 'ready' && this.#phase !== 'reveal') return;
    const index = this.#revealed++;
    this.#phase = this.#revealed === this.#entries.length ? 'complete' : 'reveal';
    return { index, ...this.#entries[index] };
  }
}
