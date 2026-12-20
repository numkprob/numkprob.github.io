import { DrawingDraft, Round } from './round.js';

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
const laps = byId('laps');
const openButton = byId('open');
const send = byId('send');
const reveal = byId('reveal');
const undo = byId('undo');
const clear = byId('clear');
const restore = byId('restore');
const drawingStatus = byId('drawing-status');
const chain = byId('chain');
const swatches = [...document.querySelectorAll('#palette button')];

let round;
let lastPrompt;
let draft = new DrawingDraft();
let activePointer = null;
let ink;
let revealAfter = 0;
let handoffAfter = 0;
let lapsChosen = false;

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
  const inStroke = activePointer !== null;
  undo.disabled = clear.disabled = !draft.strokes.length || inStroke;
  restore.disabled = !draft.canRestore || inStroke;
  send.disabled = drawing ? !draft.strokes.length || inStroke : !guess.value.trim();
}

function resetTurn() {
  finishStroke(false);
  draft = new DrawingDraft();
  drawingStatus.textContent = '';
  activePointer = null;
  paint(pen, []);
  paint(sourcePen, []);
  byId('source-word').textContent = '';
  byId('source-label').textContent = '';
  guess.value = '';
  chooseInk(swatches[0]);
}

function turnProgress() {
  return `${round.lap} / ${round.laps} 周 · ${round.position} / ${round.people} 手`;
}

function handoff() {
  const ready = round.phase === 'ready';
  const context = round.kind === 'drawing' ? '絵を描く番' : '絵をことばにする番';
  byId('handoff-count').textContent = ready ? '伝言おしまい' : `${turnProgress()} · ${context}`;
  byId('handoff-title').textContent = ready ? 'みんなで画面を見よう' : `${round.recipient}番の人に端末を渡してね`;
  byId('handoff-help').textContent = ready ? '最初のお題から、ひとつずつ開いていきます。' : '受け取った人だけが画面を見て開いてください。';
  openButton.textContent = ready ? '答え合わせへ' : '自分の番を開く';
  // 送信ボタンを連打しても、次の人の伝言が開かないようにする。
  openButton.disabled = true;
  const availableAt = handoffAfter = performance.now() + 350;
  window.setTimeout(() => {
    if (round && handoffAfter === availableAt && !byId('handoff').hidden) openButton.disabled = false;
  }, 350);
  show('handoff', 'handoff-title');
}

function start() {
  const choices = prompts.filter(prompt => prompt !== lastPrompt);
  lastPrompt = choices[Math.floor(Math.random() * choices.length)];
  round = new Round(Number(people.value), lastPrompt, Number(laps.value));
  resetResults();
  resetTurn();
  handoff();
}

function openTurn() {
  const source = round.openTurn();
  if (!source) return;
  const drawing = round.kind === 'drawing';
  byId('turn-count').textContent = `${turnProgress()} · ${round.recipient}番の人`;
  byId('turn-title').textContent = drawing ? '絵で伝えよう' : '何に見える？';
  byId('turn-help').textContent = drawing ? 'ことばを、文字を使わずに描いてみよう。' : '絵が表していそうなものを、ひとことで。';
  byId('source-label').textContent = round.player === 1 ? '最初のお題' : (drawing ? '前の人の答え' : '前の人の絵');
  byId('source-word').hidden = !drawing;
  sourceArt.hidden = drawing;
  if (drawing) byId('source-word').textContent = source.value;
  else paint(sourcePen, source.value);
  byId('drawing').hidden = !drawing;
  byId('guess-label').hidden = guess.disabled = drawing;
  send.textContent = round.player === round.totalTurns ? '伝言をしめくくる' : '隠して次の人へ';
  refreshTools();
  show('turn', 'turn-title');
}

function pointAt(event) {
  const bounds = pad.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(pad.width, (event.clientX - bounds.left) / bounds.width * pad.width)),
    y: Math.max(0, Math.min(pad.height, (event.clientY - bounds.top) / bounds.height * pad.height)),
  };
}

pad.addEventListener('pointerdown', event => {
  if (round?.phase !== 'turn' || round.kind !== 'drawing' || !event.isPrimary || event.button !== 0 || activePointer !== null) return;
  activePointer = event.pointerId;
  pad.setPointerCapture(activePointer);
  const point = pointAt(event);
  draft.begin(ink, point);
  drawingStatus.textContent = '描画中…';
  drawSegment(pen, ink, null, point);
  refreshTools();
});

pad.addEventListener('pointermove', event => {
  if (event.pointerId !== activePointer) return;
  const { color, points } = draft.pending;
  const from = points.at(-1);
  const point = pointAt(event);
  if (Math.hypot(point.x - from.x, point.y - from.y) < 1) return;
  draft.extend(point);
  drawSegment(pen, color, from, point);
});

function finishStroke(commit) {
  if (activePointer === null) return;
  const pointer = activePointer;
  activePointer = null;
  draft.finish(commit);
  if (!commit && pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
  if (!commit) paint(pen, draft.strokes);
  drawingStatus.textContent = commit ? 'ひと筆を確定' : '途中の一筆を取り消しました';
  if (round) refreshTools();
}

pad.addEventListener('pointerup', event => {
  if (event.pointerId !== activePointer) return;
  const { color, points } = draft.pending;
  const from = points.at(-1);
  const point = pointAt(event);
  if (Math.hypot(point.x - from.x, point.y - from.y) >= 1) {
    draft.extend(point);
    drawSegment(pen, color, from, point);
  }
  finishStroke(true);
});
for (const name of ['pointercancel', 'lostpointercapture']) {
  pad.addEventListener(name, event => {
    if (event.pointerId === activePointer) finishStroke(false);
  });
}
window.addEventListener('blur', () => finishStroke(false));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) finishStroke(false);
});

for (const swatch of swatches) swatch.addEventListener('click', () => chooseInk(swatch));
undo.addEventListener('click', () => {
  if (undo.disabled) return;
  draft.undo();
  paint(pen, draft.strokes);
  drawingStatus.textContent = 'ひと筆を戻しました';
  refreshTools();
});
clear.addEventListener('click', () => {
  if (clear.disabled) return;
  draft.clear();
  paint(pen, draft.strokes);
  drawingStatus.textContent = '消した絵は「消去を戻す」で復元できます';
  refreshTools();
});
restore.addEventListener('click', () => {
  if (restore.disabled) return;
  if (draft.strokes.length && !window.confirm('描き直した絵を、消す前の絵に戻しますか？')) return;
  draft.restore();
  paint(pen, draft.strokes);
  drawingStatus.textContent = '消す前の絵を復元しました';
  refreshTools();
});
guess.addEventListener('input', refreshTools);

function resetResults() {
  chain.replaceChildren();
  byId('comparison').replaceChildren();
  byId('comparison').hidden = true;
  byId('result-progress').textContent = '';
}

function showResults() {
  byId('result-progress').textContent = `0 / ${round.totalTurns + 1} 件を公開`;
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
  label.textContent = entry.index === 0 ? '最初のお題' : `${entry.lap}周目 · ${entry.recipient}番の人の${drawing ? '絵' : '答え'}`;
  label.tabIndex = -1;
  item.append(label, resultContent(entry, label.textContent));
  chain.append(item);
  const complete = round.phase === 'complete';
  byId('result-progress').textContent = complete ? 'すべての伝言を公開' : `${entry.index + 1} / ${round.totalTurns + 1} 件を公開`;
  reveal.textContent = '次の伝言を見る';
  reveal.hidden = complete;
  byId('restart').hidden = !complete;
  if (complete) showComparison();
  label.focus();
  (complete ? byId('restart') : reveal).scrollIntoView({ block: 'nearest' });
});

function resultContent(entry, label) {
  if (entry.kind === 'drawing') {
    const canvas = document.createElement('canvas');
    canvas.width = pad.width;
    canvas.height = pad.height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    paint(canvas.getContext('2d'), entry.value);
    return canvas;
  }
  const word = document.createElement('p');
  word.textContent = entry.value;
  return word;
}

function showComparison() {
  const comparison = byId('comparison');
  for (const [title, item] of [['最初のお題', chain.firstElementChild], ['最後の伝言', chain.lastElementChild]]) {
    const card = document.createElement('div');
    const heading = document.createElement('h2');
    const content = item.lastElementChild;
    const copy = content.cloneNode(true);
    heading.textContent = title;
    if (copy instanceof HTMLCanvasElement) copy.getContext('2d').drawImage(content, 0, 0);
    card.append(heading, copy);
    comparison.append(card);
  }
  comparison.hidden = false;
}

byId('setup-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!byId('setup').hidden) start();
});
openButton.addEventListener('click', () => {
  if (byId('handoff').hidden || openButton.disabled || performance.now() < handoffAfter) return;
  if (round.phase === 'ready') showResults();
  else openTurn();
});
byId('turn-form').addEventListener('submit', event => {
  event.preventDefault();
  if (byId('turn').hidden || send.disabled) return;
  if (round.submit(round.kind === 'drawing' ? draft.strokes : guess.value)) {
    resetTurn();
    handoff();
  }
});
laps.addEventListener('change', () => { lapsChosen = true; });
people.addEventListener('change', () => {
  if (!lapsChosen) laps.value = people.value === '4' ? '2' : '1';
});
byId('replay').addEventListener('click', () => {
  if (!byId('results').hidden && round.phase === 'complete') start();
});
byId('review').addEventListener('click', () => {
  if (round?.phase === 'complete') byId('results-title').focus();
});
byId('change-people').addEventListener('click', () => {
  round = undefined;
  resetResults();
  show('setup', 'setup-title');
});

window.addEventListener('pagehide', () => {
  if (!round) return;
  round = undefined;
  resetResults();
  resetTurn();
  for (const node of panels) node.hidden = node.id !== 'setup';
});
