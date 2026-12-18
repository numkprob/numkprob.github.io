import { RelayRound, TAP_GUARD_MS, TARGET } from './round.js';

const byId = id => document.getElementById(id);
const setup = byId('setup');
const play = byId('play');
const results = byId('results');
const people = byId('people');
const action = byId('turn-action');
let round;
let shownAt = -Infinity;

function show(panel) {
  shownAt = performance.now();
  for (const section of [setup, play, results]) section.hidden = section !== panel;
  panel.querySelector('h2').focus();
}

const canAct = (panel, now = performance.now()) => !panel.hidden && now - shownAt >= TAP_GUARD_MS;

function renderTurn(interrupted = false) {
  const { phase, splits, people } = round;
  const next = splits.length + 1;
  play.dataset.phase = phase;
  byId('progress').textContent = `計測済み ${splits.length} / ${people}人`;
  byId('baton').style.setProperty('--progress', `${splits.length / people * 100}%`);

  const title = byId('turn-title');
  const help = byId('turn-help');
  if (phase === 'timing') {
    title.textContent = `${next}人目が計測中`;
    help.textContent = '7秒たったと思ったら、止めよう。';
    action.textContent = 'ここで止める';
  } else if (phase === 'complete') {
    title.textContent = '全員がゴール！';
    help.textContent = 'みんなで結果を開こう。';
    action.textContent = '結果を見る';
  } else {
    title.textContent = `${next}人目の番`;
    if (interrupted) {
      help.textContent = '計測が中断されました。この番を最初から計り直そう。';
    } else if (next === 1) {
      help.textContent = '1人目が端末を持ち、準備ができたらスタート。';
    } else {
      help.textContent = `${next}人目に端末を渡そう。準備ができたらスタート。`;
    }
    action.textContent = '計り始める';
  }
}

const seconds = time => `${(time / 100).toFixed(2)}秒`;
const delta = difference => {
  if (difference === 0) return 'ぴったり！';
  return `${seconds(Math.abs(difference))}${difference < 0 ? '早い' : '遅い'}`;
};

function reveal() {
  const result = round.result();
  byId('total').textContent = seconds(result.total);
  byId('target').textContent = `${result.target / 100}秒`;
  byId('difference').textContent = delta(result.difference);
  const offset = byId('offset');
  offset.hidden = result.offset === 0;
  offset.textContent = result.offset ? `早めと遅めが${seconds(result.offset)}ずつ打ち消し合いました。` : '';
  byId('splits').replaceChildren(...result.splits.map(({ time, difference }, index) => {
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = `${index + 1}人目`;
    row.append(name);
    row.insertCell().textContent = seconds(time);
    row.insertCell().textContent = delta(difference);
    return row;
  }));
  show(results);
}

function start() {
  round = new RelayRound(Number(people.value));
  // 完了したラウンドの数字が、次のラウンドの表示に残らないようにする。
  byId('total').textContent = '';
  byId('target').textContent = '';
  byId('difference').textContent = '';
  byId('offset').textContent = '';
  byId('splits').replaceChildren();
  renderTurn();
  show(play);
}

function updateGoal() {
  byId('setup-goal').value = `${Number(people.value) * TARGET / 100}秒`;
}
people.addEventListener('change', updateGoal);
window.addEventListener('pageshow', updateGoal);
byId('setup-form').addEventListener('submit', event => {
  event.preventDefault();
  if (canAct(setup)) start();
});
action.addEventListener('click', () => {
  const now = performance.now();
  if (!canAct(play, now) || document.hidden) return;
  if (round.phase === 'complete') {
    if (round.canTap(now)) reveal();
  } else if (round.tap(now)) {
    renderTurn();
  }
});
action.addEventListener('keydown', event => {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
});
byId('replay').addEventListener('click', () => {
  if (canAct(results)) start();
});
byId('edit-people').addEventListener('click', () => {
  if (canAct(results)) show(setup);
});

function interrupt() {
  if (!play.hidden && round.interrupt()) renderTurn(true);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interrupt();
});
window.addEventListener('pagehide', interrupt);
