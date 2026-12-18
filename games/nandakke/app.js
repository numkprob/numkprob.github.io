import { Round } from './round.js';

const prompts = [
  '傘をさす猫', '月でおもちを焼くうさぎ', 'タコの指揮者', '自転車に乗るペンギン',
  '空を飛ぶ食パン', '釣りをするサンタ', 'サングラスをかけたカエル', 'お風呂に入るロボット',
  'おにぎりを運ぶアリ', '帽子を拾うキリン', 'スケートをする雪だるま', 'くしゃみをするドラゴン',
  '気球に乗る忍者', 'すいか割りをする宇宙人', 'ソファで寝るライオン', 'ピアノを弾く犬',
  '虹を掃除する人', '富士山のてっぺんのプリン', 'ビーチで日焼けする雪だるま', '買い物をする恐竜',
  '駆け足でピザを届ける亀', 'シャボン玉を吹くゾウ', '月までのびるはしご', 'ジェットコースターに乗る寿司',
  'マフラーを巻いたヘビ', 'ドーナツを釣り上げる猫', 'バナナのボート', 'ラーメンを食べる王様',
];

const byId = id => document.getElementById(id);
const panels = ['setup', 'handoff', 'turn', 'results'].map(byId);
const pad = byId('pad');
const pen = pad.getContext('2d');
const sourceArt = byId('source-art');
const sourcePen = sourceArt.getContext('2d');
const guess = byId('guess');
const people = byId('people');
const openButton = byId('open');
const send = byId('send');
const reveal = byId('reveal');
const undo = byId('undo');
const clear = byId('clear');
const chain = byId('chain');
const swatches = [...document.querySelectorAll('#palette button')];

let round;
let lastPrompt;
let strokes = [];
let activePointer = null;
let ink;
let revealAfter = 0;

function show(panel, title) {
  for (const node of panels) node.hidden = node.id !== panel;
  window.scrollTo(0, 0);
  byId(title).focus({ preventScroll: true });
}

function drawSegment(context, color, from, to) {
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = 7;
  context.lineCap = 'round';
  context.beginPath();
  if (from) {
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  } else {
    context.arc(to.x, to.y, 3.5, 0, 2 * Math.PI);
    context.fill();
  }
}

function paint(context, drawing) {
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  for (const { color, points } of drawing) {
    points.forEach((point, index) => drawSegment(context, color, points[index - 1], point));
  }
}

function chooseInk(button) {
  ink = button.dataset.ink;
  for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch === button));
}

function refreshTools() {
  const drawing = round.kind === 'drawing';
  undo.disabled = clear.disabled = !strokes.length || activePointer !== null;
  send.disabled = drawing ? undo.disabled : !guess.value.trim();
}

function resetTurn() {
  strokes = [];
  activePointer = null;
  paint(pen, []);
  paint(sourcePen, []);
  byId('source-word').textContent = '';
  guess.value = '';
  chooseInk(swatches[0]);
}

function handoff() {
  const ready = round.phase === 'ready';
  const context = round.kind === 'drawing' ? '絵を描く番' : '絵をことばにする番';
  byId('handoff-count').textContent = ready ? '伝言おしまい' : `${round.player} / ${round.people} 人目 · ${context}`;
  byId('handoff-title').textContent = ready ? 'みんなで画面を見よう' : `${round.player}人目に端末を渡してね`;
  byId('handoff-help').textContent = ready ? '最初のお題から、ひとつずつ開いていきます。' : '受け取った人だけが画面を見て開いてください。';
  openButton.textContent = ready ? '答え合わせへ' : '自分の番を開く';
  // 送信ボタンを連打しても、次の人の伝言が開かないようにする。
  openButton.disabled = true;
  window.setTimeout(() => { openButton.disabled = false; }, 350);
  show('handoff', 'handoff-title');
}

function start() {
  const choices = prompts.filter(prompt => prompt !== lastPrompt);
  lastPrompt = choices[Math.floor(Math.random() * choices.length)];
  round = new Round(Number(people.value), lastPrompt);
  chain.replaceChildren();
  resetTurn();
  handoff();
}

function openTurn() {
  const source = round.openTurn();
  if (!source) return;
  const drawing = round.kind === 'drawing';
  byId('turn-count').textContent = `${round.player} / ${round.people} 人目`;
  byId('turn-title').textContent = drawing ? '絵で伝えよう' : '何に見える？';
  byId('turn-help').textContent = drawing ? 'ことばを、文字を使わずに描いてみよう。' : '絵が表していそうなものを、ひとことで。';
  byId('source-label').textContent = round.player === 1 ? '最初のお題' : (drawing ? '前の人の答え' : '前の人の絵');
  byId('source-word').hidden = !drawing;
  sourceArt.hidden = drawing;
  if (drawing) byId('source-word').textContent = source.value;
  else paint(sourcePen, source.value);
  byId('drawing').hidden = !drawing;
  byId('guess-label').hidden = guess.disabled = drawing;
  send.textContent = round.player === round.people ? '伝言をしめくくる' : '隠して次の人へ';
  refreshTools();
  show('turn', 'turn-title');
}

function pointAt(event) {
  const bounds = pad.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) / bounds.width * pad.width,
    y: (event.clientY - bounds.top) / bounds.height * pad.height,
  };
}

pad.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || activePointer !== null) return;
  activePointer = event.pointerId;
  pad.setPointerCapture(activePointer);
  const point = pointAt(event);
  strokes.push({ color: ink, points: [point] });
  drawSegment(pen, ink, null, point);
  refreshTools();
});

pad.addEventListener('pointermove', event => {
  if (event.pointerId !== activePointer) return;
  const { color, points } = strokes.at(-1);
  const from = points.at(-1);
  const point = pointAt(event);
  if (Math.hypot(point.x - from.x, point.y - from.y) < 1) return;
  points.push(point);
  drawSegment(pen, color, from, point);
});

for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  pad.addEventListener(name, event => {
    if (event.pointerId !== activePointer) return;
    activePointer = null;
    refreshTools();
  });
}

for (const swatch of swatches) swatch.addEventListener('click', () => chooseInk(swatch));
undo.addEventListener('click', () => {
  strokes.pop();
  paint(pen, strokes);
  refreshTools();
});
clear.addEventListener('click', () => {
  strokes = [];
  paint(pen, strokes);
  refreshTools();
});
guess.addEventListener('input', refreshTools);

function showResults() {
  reveal.textContent = '最初のお題を見る';
  revealAfter = performance.now() + 350;
  reveal.hidden = false;
  byId('restart').hidden = true;
  show('results', 'results-title');
}

reveal.addEventListener('click', () => {
  if (performance.now() < revealAfter) return;
  const entry = round.revealNext();
  if (!entry) return;
  revealAfter = performance.now() + 350;
  const item = document.createElement('li');
  const label = document.createElement('h2');
  const drawing = entry.kind === 'drawing';
  label.textContent = entry.index === 0 ? '最初のお題' : `${entry.index}人目の${drawing ? '絵' : '答え'}`;
  label.tabIndex = -1;
  item.append(label);
  if (drawing) {
    const canvas = document.createElement('canvas');
    canvas.width = pad.width;
    canvas.height = pad.height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label.textContent);
    paint(canvas.getContext('2d'), entry.value);
    item.append(canvas);
  } else {
    const word = document.createElement('p');
    word.textContent = entry.value;
    item.append(word);
  }
  chain.append(item);
  const complete = round.phase === 'complete';
  reveal.textContent = '次の伝言を見る';
  reveal.hidden = complete;
  byId('restart').hidden = !complete;
  label.focus({ preventScroll: true });
  (complete ? byId('restart') : reveal).scrollIntoView({ block: 'nearest' });
});

byId('setup-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!byId('setup').hidden) start();
});
openButton.addEventListener('click', () => {
  if (byId('handoff').hidden) return;
  if (round.phase === 'ready') showResults();
  else openTurn();
});
byId('turn-form').addEventListener('submit', event => {
  event.preventDefault();
  if (byId('turn').hidden || send.disabled) return;
  if (round.submit(round.kind === 'drawing' ? strokes : guess.value)) {
    resetTurn();
    handoff();
  }
});
byId('replay').addEventListener('click', () => {
  if (!byId('results').hidden && round.phase === 'complete') start();
});
byId('change-people').addEventListener('click', () => {
  round = undefined;
  chain.replaceChildren();
  show('setup', 'setup-title');
});

window.addEventListener('pagehide', () => {
  if (!round) return;
  round = undefined;
  chain.replaceChildren();
  resetTurn();
  for (const node of panels) node.hidden = node.id !== 'setup';
});
