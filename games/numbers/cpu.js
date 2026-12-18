function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function start(config, random = Math.random) {
  const { players, digits, repeat, rate, group = false, factor = 10 } = config;
  // 倍率は10倍した整数で持つ（1.5倍なら15）。
  if (group && (players.length < 2 || !Number.isInteger(factor) || factor < 10 || factor > 100)) {
    throw new Error("人数か倍率を確認してください。");
  }
  if (!Number.isInteger(digits) || digits < 1 || digits > 10 ||
      !players.length || players.length > 10 || new Set(players).size !== players.length ||
      players.some(name => !name.trim()) ||
      !Number.isInteger(rate) || rate < 0 || rate > 1000 || rate % 10) {
    throw new Error("ゲーム設定を確認してください。");
  }
  const order = config.shuffle ? shuffle([...players], random) : [...players];
  return round({ order, digits, repeat, rate, group, factor, totals: rate ? order.map(() => 0) : null }, random);
}

function round({order, digits, repeat, rate, totals, group, factor}, random) {
  const base = { order, digits, repeat, rate, totals: totals?.slice() ?? null,
    group, factor, history: [], turn: 0 };
  if (group) return { ...base, secrets: [], phase: "pass" };
  const secret = repeat
    ? Array.from({length: digits}, () => Math.floor(random() * 10)).join("")
    : shuffle([..."0123456789"], random).slice(0, digits).join("");
  return { ...base, secret, phase: "input" };
}

export function rematch(game, random = Math.random) {
  if (game.phase !== "won") throw new Error("まだ対戦中です。");
  return round(game, random);
}

function validate(game, guess) {
  if (typeof guess !== "string" || !/^\d+$/.test(guess) || guess.length !== game.digits) {
    throw new Error(game.digits + "桁の数字を入力してください。");
  }
  if (!game.repeat && new Set(guess).size !== guess.length) {
    throw new Error("同じ数字は使えません。");
  }
}

export function register(game, number) {
  if (game.phase !== "register") return false;
  validate(game, number);
  game.secrets.push(number);
  game.phase = game.secrets.length === game.order.length ? "ready" : "pass";
  return true;
}

function amount(game, hits, i) {
  const self = i === game.turn;
  if (!game.group) return hits ? (self ? 0 : hits * game.rate) : (self ? game.rate : 0);
  if (!hits.some(Boolean)) return self ? game.rate : 0;
  return hits[i] * game.rate * (hits[i] === game.digits ? game.factor : 10) / 10;
}

export function submit(game, guess) {
  if (game.phase !== "input") return false;
  validate(game, guess);
  const count = secret => [...guess].filter((n,i) => n === secret[i]).length;
  const hits = game.group ? game.secrets.map(count) : count(game.secret);
  const move = { player: game.order[game.turn], guess, hits };
  // 1単位は0.01杯。累計が50の倍数を越えた分だけ今回確定する。
  if (game.totals) {
    move.changes = game.totals.map((before,i) => {
      const add = amount(game, hits, i);
      const total = before + add;
      game.totals[i] = total;
      return { add, confirmed: total - total % 50 - (before - before % 50) };
    });
  }
  game.history.push(move);
  if (game.group ? hits.includes(game.digits) : hits === game.digits) game.phase = "won";
  else if (game.order.length > 1) game.phase = "handoff";
  return true;
}

export function advance(game) {
  if (game.phase === "pass") { game.phase = "register"; return; }
  if (game.phase === "ready") { game.phase = "input"; return; }
  if (game.phase !== "handoff") return;
  game.turn = (game.turn + 1) % game.order.length;
  game.phase = "input";
}
