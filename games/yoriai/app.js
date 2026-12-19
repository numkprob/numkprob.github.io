import { observePlaytestAccount } from '../_shared/playtest-account.js'

observePlaytestAccount(uid=>{
  document.querySelector('#playtest-link').hidden = !uid
})

const games = [
  {
    id: 'issho', name: 'せーので、どっち？', art: 'choices',
    description: '二択の答えをみんなでそろえるパーティゲーム',
    people: '2〜8人', time: '5〜15分',
  },
  {
    id: 'numbers', name: 'Numbers', art: 'digits',
    description: '数字と位置の一致を手がかりに秘密の番号を当てる推理ゲーム',
    people: '1〜10人', time: '5〜20分',
  },
  {
    id: 'pittari', name: 'ぴったりリレー', art: 'relay',
    description: '体感で計った秒数を足し合わせて目標タイムを狙う協力ゲーム',
    people: '2〜8人', time: '1〜2分',
  },
  {
    id: 'nandakke', name: 'え、なんだっけ？', art: 'sketch',
    description: '絵とことばを交互に渡していくお絵描き伝言ゲーム',
    people: '3〜8人', time: '5〜10分',
  },
];

const selector = document.querySelector('.selector');
const swipeArea = document.body;
const layout = document.querySelector('main');
const phoneLayout = window.matchMedia('(max-width: 600px)');
const position = document.querySelector('.position');
const [previous, next] = document.querySelectorAll('.arrow');
let selected = 0;
let drag;
let suppressClick = false;

function select(index) {
  selected = Math.max(0, Math.min(index, games.length - 1));
  const game = games[selected];
  const hash = '#' + game.id;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  selector.dataset.game = game.id;
  document.querySelector('#game-name').textContent = game.name;
  document.querySelector('#game-description').textContent = game.description;
  document.querySelector('#people').textContent = game.people;
  document.querySelector('#time').textContent = game.time;
  document.querySelector('.play').href = `../${game.id}/`;
  position.textContent = (selected + 1) + ' / ' + games.length;
  previous.disabled = selected === 0;
  next.disabled = selected === games.length - 1;
  games.forEach(({ art }, i) => {
    document.querySelector('.' + art).hidden = i !== selected;
  });
}

function selectFromHash() {
  const index = games.findIndex(game => '#' + game.id === location.hash);
  select(Math.max(index, 0));
}

previous.addEventListener('click', () => select(selected - 1));
next.addEventListener('click', () => select(selected + 1));
window.addEventListener('hashchange', selectFromHash);
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  select(selected + (event.key === 'ArrowLeft' ? -1 : 1));
});

swipeArea.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  suppressClick = false;
  const touch = event.pointerType === 'touch';
  if (!touch && (!event.target.closest('.art, .wheel') || event.target.closest('button'))) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  if (!touch) swipeArea.setPointerCapture(drag.id);
  selector.classList.add('dragging');
});
swipeArea.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  const dragAngle = Math.abs(dx) > Math.abs(dy) ? -dx / 3 : 0;
  const angle = Math.max(previous.disabled ? 0 : -36, Math.min(next.disabled ? 0 : 36, dragAngle));
  selector.style.setProperty('--drag', angle + 'deg');
});
function endDrag(event) {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  drag = undefined;
  selector.classList.remove('dragging');
  selector.style.removeProperty('--drag');
  if (event.type !== 'pointerup') return;
  const touch = event.pointerType === 'touch';
  if (touch) suppressClick = Math.hypot(dx, dy) >= 24;
  if (Math.abs(dx) >= (touch ? 24 : 36) && Math.abs(dx) > Math.abs(dy)) {
    select(selected + (dx < 0 ? 1 : -1));
  }
}
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  swipeArea.addEventListener(event, endDrag);
}
swipeArea.addEventListener('click', event => {
  if (!suppressClick || event.detail === 0) return;
  suppressClick = false;
  event.preventDefault();
  event.stopPropagation();
}, { capture: true });

function updateScrollLock() {
  const unzoomed = (window.visualViewport?.scale ?? 1) === 1;
  document.documentElement.classList.toggle('swipe-locked',
    phoneLayout.matches && unzoomed && layout.offsetHeight <= window.innerHeight);
}

new ResizeObserver(updateScrollLock).observe(layout);
window.addEventListener('resize', updateScrollLock);
window.visualViewport?.addEventListener('resize', updateScrollLock);
selectFromHash();
updateScrollLock();
