import { start, submit, advance, rematch, register } from "./cpu.js";
import { initialCount, LIMIT } from "./candidates.js";

const $ = id => document.getElementById(id);
const form = document.querySelector("form");
const logo = $("logo");
const count = $("count");
const mode = $("mode");
const names = $("names");
const group = () => mode.value === "group";
let timer;

function cancelHold() {
  clearTimeout(timer);
  timer = undefined;
}
function show(id) {
  cancelHold();
  document.querySelectorAll("section").forEach(s => s.hidden = s.id !== id);
  window.scrollTo(0, 0);
  const title = $(id).querySelector("h2") || logo;
  title.tabIndex = title === logo ? 0 : -1;
  title.focus({preventScroll:true});
}
function hold() {
  if (timer === undefined) timer = setTimeout(() => show("extra"), 2000);
}
logo.onpointerdown = e => {
  if (e.isPrimary && e.button === 0) hold();
};
logo.onpointermove = e => {
  if (document.elementFromPoint(e.clientX,e.clientY) !== logo) cancelHold();
};
logo.oncontextmenu = e => e.preventDefault();
logo.onkeydown = e => {
  if (e.key === "Enter" && !e.repeat) hold();
};
for (const event of ["pointerleave","pointercancel","pointerup","keyup","blur"]) {
  logo.addEventListener(event,cancelHold);
}
window.addEventListener("blur",cancelHold);
document.addEventListener("visibilitychange",cancelHold);

for (let i=1; i<=10; i++) {
  count.add(new Option(i+"人",i));
  $("digits").add(new Option(i+"桁",i,i===4,i===4));
  const row = document.createElement("label");
  row.textContent = "P"+i;
  const input = document.createElement("input");
  input.defaultValue = "P"+i;
  input.maxLength = 16;
  row.append(input);
  names.append(row);
}
function update() {
  const n = Number(count.value);
  mode.disabled = n === 1;
  $("notice").hidden = !group();
  $("factorRow").hidden = !group();
  $("factor").disabled = !group();
  $("shuffleRow").hidden = n === 1;
  Array.from(names.children).forEach((row,i) => row.hidden = i >= n);
  $("error").textContent = "";
}
function setup(n, drink=false) {
  form.reset();
  $("drink").hidden = $("drink").disabled = !drink;
  count.options[0].disabled = n > 1 && !drink;
  count.disabled = n === 1;
  count.value = n;
  update();
  show("setup");
}
count.onchange = () => {
  if (count.value === "1") mode.value = "cpu";
  update();
};
mode.onchange = update;
$("solo").onclick = () => setup(1);
$("multi").onclick = () => setup(2);
$("enable").onclick = () => setup(2,true);
$("help").onclick = () => show("rules");
$("edit").onclick = () => show("setup");
document.querySelectorAll(".back").forEach(b => b.onclick = () => {
  form.reset();
  clearSession();
  show("home");
});

form.onsubmit = e => {
  e.preventDefault();
  const inputs = [...names.querySelectorAll("label:not([hidden]) input")];
  const players = inputs.map(el => el.value.trim());
  const invalid = players.findIndex((name,i) => !name || players.indexOf(name) !== i);
  if (invalid >= 0) {
    $("error").textContent = players[invalid] ? "同じ名前は使えません。" : "名前を入力してください。";
    inputs[invalid].focus();
    return;
  }
  const lines = [
    group() ? "お互いの番号" : "CPUの番号",
    count.value+"人 ・ "+$("digits").value+"桁",
    "重複"+($("repeat").checked ? "あり" : "なし"),
    !$("hints").checked ? "候補数オフ" : initialCount(Number($("digits").value), $("repeat").checked) > LIMIT
      ? "初期候補が20万件を超えるため集計なし" : "候補数オン",
    players.join("、")
  ];
  if (players.length > 1) lines.push($("shuffle").checked ? "順番は抽選" : "登録順");
  if (!$("drink").disabled) {
    lines.push("飲みゲーム ・ 基本量 "+$("rate").value+"杯");
    if (group()) lines.push("完全一致 "+$("factor").value+"倍");
  }
  $("summary").textContent = lines.join("\n");
  $("registration").hidden = !group();
  $("start").textContent = group() ? "秘密の番号を登録する" : "対戦を始める";
  config = { players, digits: Number($("digits").value), repeat: $("repeat").checked, hints: $("hints").checked,
    group: group(), factor: group() && !$("drink").disabled ? Math.round($("factor").valueAsNumber * 10) : 10,
    shuffle: $("shuffle").checked, rate: $("drink").disabled ? 0 : Math.round($("rate").valueAsNumber * 100) };
  show("review");
};

let config;
let game;
let worker;
let counts;
let countMessage;

function resetCounts() {
  worker?.terminate();
  worker = null;
  counts = null;
  countMessage = "";
  $("candidates").hidden = true;
  $("candidates").replaceChildren();
}

function drawCounts() {
  const box = $("candidates");
  box.hidden = !config.hints || ["pass","register","ready"].includes(game.phase);
  if (box.hidden) return;
  const format = n => n.toLocaleString("ja-JP") + "通り";
  if (countMessage) box.textContent = countMessage;
  else if (!game.history.length) {
    box.textContent = (game.group ? "各自の候補 " : "残り候補 ") + format(initialCount(game.digits, game.repeat));
  } else if (game.group) {
    box.hidden = true;
    $("last").textContent = describe(game.history.at(-1), counts);
  } else box.textContent = "残り候補 " + format(counts[0]);
}

function prepareCounts() {
  resetCounts();
  if (!config.hints) return;
  if (initialCount(game.digits, game.repeat) > LIMIT) {
    countMessage = "候補が多いため集計なし（初期候補が20万件超）";
    return;
  }
  const current = game;
  function unavailable() {
    if (game !== current) return;
    resetCounts();
    countMessage = "候補数を計算できません。対戦は続けられます。";
    drawCounts();
  }
  try {
    worker = new Worker(new URL("./candidate-worker.js", import.meta.url), {type:"module"});
    worker.onerror = unavailable;
    worker.onmessage = ({data}) => {
      if (game !== current || data.step !== game.history.length) return;
      counts = data.counts;
      countMessage = "";
      drawCounts();
    };
  } catch {
    unavailable();
  }
}
let draft = "";
const pad = $("pad");
const cups = value => value / 100 + "杯";

function clearSession() {
  resetCounts();
  clearTimeout(privacyTimer);
  game = config = null;
  draft = "";
  for (const id of ["summary","turn","info","last","guess","ledger","moves","next","cover","warning"]) {
    $(id).replaceChildren();
  }
}

function drawEntry() {
  const secret = game.phase === "register";
  $("peek").hidden = !secret;
  $("guess").setAttribute("aria-label", secret ? "秘密の番号" : "予想");
  $("guess").textContent = (secret ? "●".repeat(draft.length) : draft).padEnd(game.digits, "·");
  pad.lastElementChild.textContent = secret ? "隠して登録" : "決定";
  for (const button of pad.children) {
    const key = button.value;
    if (key === "決定") button.disabled = draft.length !== game.digits;
    else if (key === "戻す") button.disabled = !draft;
    else button.disabled = draft.length === game.digits || (!secret && !game.repeat && draft.includes(key));
  }
}

function drawLedger(move) {
  const ledger = $("ledger");
  ledger.hidden = !game.totals;
  if (!game.totals) return;
  ledger.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = "飲みゲーム ・ 基本量 " + cups(game.rate) +
    (game.group ? " ／ 完全一致 " + game.factor / 10 + "倍" : "");
  ledger.append(title);
  game.totals.forEach((total,i) => {
    const change = move?.changes[i];
    const row = document.createElement("div");
    row.textContent = game.order[i] + "　累計 " + cups(total) + " ／ 残り " + cups(total % 50);
    if (change?.add) row.textContent += "\n今回 ＋" + cups(change.add) + "　確定 " + cups(change.confirmed);
    ledger.append(row);
  });
}

function describe(move, remaining) {
  const prefix = move.player + "　" + move.guess;
  if (!game.group) return prefix + " → " + move.hits + "ヒット";
  return prefix + "\n" + game.order.map((name,i) => {
    const suffix = remaining ? " ・ 残り" + remaining[i].toLocaleString("ja-JP") + "通り" : "";
    return name + "　" + move.hits[i] + "ヒット" + suffix;
  }).join("\n");
}

function drawGame() {
  const { order, phase, turn, history, digits, repeat, rate } = game;
  const won = phase === "won";
  const solo = order.length === 1;
  const last = history.at(-1);
  $("info").textContent = (rate ? "飲みゲーム ・ " : "") + (game.group ? "グループ" : "CPU出題") + " ／ " + digits + "桁 ・ 重複" + (repeat ? "あり" : "なし");
  $("warning").textContent = "";
  const registering = phase === "register";
  const preparing = registering || phase === "pass" || phase === "ready";
  $("cover").hidden = !preparing;
  $("entry").hidden = phase !== "input" && !registering;
  $("next").hidden = !["handoff","pass","ready"].includes(phase);
  $("again").hidden = $("change").hidden = !won;
  $("past").hidden = $("last").hidden = !last;
  drawEntry();
  if (preparing) {
    drawCounts();
    const ready = phase === "ready";
    const index = game.secrets.length;
    const name = ready ? order[0] : order[index];
    $("turn").textContent = name + (registering ? " さんの秘密の番号" : " さんに渡してください");
    $("cover").textContent = ready ? "全員の登録が完了しました。ここからの予想は公開されます。"
      : registering ? "登録後は変更できません。30秒操作がないと入力中の番号を消します。"
      : "秘密の番号の登録　" + (index + 1) + " / " + order.length + "人目";
    $("next").textContent = ready ? "予想を始める" : "入力する";
    $("ledger").hidden = true;
    return;
  }
  $("turn").textContent = won
    ? (solo ? history.length + "手で正解！" : order[turn] + " の勝ち！")
    : (solo ? history.length + 1 + "手目" : order[turn] + (phase === "input" ? " の番" : " の結果"));
  if (game.group && won) {
    const matched = order.filter((_,i) => last.hits[i] === digits);
    $("turn").textContent = matched.join("・") + " に完全一致！";
  }
  $("last").textContent = last ? describe(last) : "";
  drawCounts();
  $("next").textContent = "次は " + order[(turn+1) % order.length] + " さん";
  $("past").querySelector("summary").textContent = "予想の履歴（" + history.length + "手）";
  drawLedger(last);
}

function begin(round) {
  game = round;
  prepareCounts();
  draft = "";
  $("moves").replaceChildren();
  $("last").replaceChildren();
  $("ledger").replaceChildren();
  $("past").open = false;
  drawGame();
  show("play");
}
$("start").onclick = () => begin(start(config));
$("again").onclick = () => begin(rematch(game));
$("next").onclick = () => {
  advance(game);
  drawGame();
  show("play");
};

function enter(key) {
  if (!game || !["input","register"].includes(game.phase)) return;
  $("warning").textContent = "";
  if (key === "戻す") draft = draft.slice(0,-1);
  else if (key === "決定") {
    if (draft.length !== game.digits) return;
    if (game.phase === "register") {
      register(game,draft);
      draft = "";
      drawGame();
      show("play");
      return;
    }
    if (!submit(game, draft)) return;
    const move = game.history.at(-1);
    if (worker) {
      countMessage = "候補を計算中…";
      worker.postMessage({digits: game.digits, repeat: game.repeat, guess: move.guess,
        hits: game.group ? move.hits : [move.hits], step: game.history.length});
    }
    const item = document.createElement("li");
    item.textContent = game.history.length + ". " + describe(move);
    $("moves").prepend(item);
    draft = "";
    drawGame();
    return;
  } else if (draft.length < game.digits) {
    if (!game.repeat && draft.includes(key)) $("warning").textContent = "同じ数字は使えません。";
    else draft += key;
  }
  drawEntry();
}
for (const key of [..."123456789", "戻す", "0", "決定"]) {
  const button = document.createElement("button");
  button.value = key;
  button.textContent = key;
  button.onclick = () => enter(key);
  pad.append(button);
}
document.addEventListener("keydown", e => {
  if (!game || e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
  const key = /^\d$/.test(e.key) ? e.key : { Backspace: "戻す", Enter: "決定" }[e.key];
  if (!key || (key === "決定" && e.target.closest("button,summary"))) return;
  e.preventDefault();
  enter(key);
});

function leave(home) {
  if ((game.phase !== "won" || game.totals) &&
      !confirm(game.totals ? "対戦と集計を終了しますか？ 記録は消えます。" : "対戦を終了しますか？")) return;
  const reset = !!game.totals;
  clearSession();
  if (home) {
    form.reset();
    show("home");
  } else if (reset) setup(Number(count.value));
  else show("setup");
}
$("quit").onclick = () => leave(true);
$("change").onclick = () => leave(false);

const peek = $("peek");
let privacyTimer;
function resetPrivacyTimer() {
  clearTimeout(privacyTimer);
  if (game?.phase === "register") privacyTimer = setTimeout(coverRegistration, 30000);
}
$("play").addEventListener("click",resetPrivacyTimer);
document.addEventListener("keydown",resetPrivacyTimer);
function reveal() {
  resetPrivacyTimer();
  if (game?.phase === "register") $("guess").textContent = draft.padEnd(game.digits, "·");
}
function conceal() {
  if (game?.phase === "register") drawEntry();
}
peek.onpointerdown = e => {
  if (e.isPrimary && e.button === 0) reveal();
};
peek.onpointermove = e => {
  if (document.elementFromPoint(e.clientX,e.clientY) !== peek) conceal();
};
peek.oncontextmenu = e => e.preventDefault();
peek.onkeydown = e => {
  if (!e.repeat && ["Enter"," "].includes(e.key)) reveal();
};
for (const event of ["pointerup","pointercancel","pointerleave","keyup","blur"]) {
  peek.addEventListener(event,conceal);
}
function coverRegistration() {
  clearTimeout(privacyTimer);
  if (game?.phase !== "register") return;
  draft = "";
  game.phase = "pass";
  drawGame();
  show("play");
}
window.addEventListener("blur",coverRegistration);
window.addEventListener("pagehide",coverRegistration);
window.addEventListener("pageshow",coverRegistration);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) coverRegistration();
});
