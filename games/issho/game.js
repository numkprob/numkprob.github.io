import { cupAmounts, targetSide } from './drink.js'

const questions = [
  ['一生無料になるなら？','交通費','食費'],
  ['旅行の計画は？','分刻みで決める','現地で決める'],
  ['一つだけ使えるなら？','瞬間移動','時間停止'],
  ['無人島に建てるなら？','木の上の家','海辺の小屋'],
  ['最後の一口は？','好きなもの','残ったもの'],
  ['突然の連休、どっち？','知らない街へ','家でごろごろ'],
  ['動物と話せるなら？','空を飛ぶ動物','海に住む動物'],
  ['一緒に挑戦するなら？','脱出ゲーム','巨大パフェ'],
  ['毎朝届くなら？','焼きたてのパン','炊きたてのご飯'],
  ['映画を観るなら？','結末に驚きたい','最後は安心したい'],
  ['タイム旅行するなら？','百年前','百年後'],
  ['夏祭り、先に行くのは？','屋台','花火の場所取り'],
  ['一晩だけ泊まるなら？','閉館後の水族館','貸し切りの遊園地'],
  ['どっちの才能が欲しい？','楽器を弾きこなす','絵を自在に描く'],
  ['集合の10分前は？','もう着いている','まだ移動中'],
  ['魔法のポケットから出すなら？','なくした物','忘れた記憶']
]
const card = document.querySelector('#card')
const quit = document.querySelector('#quit')
const label = document.querySelector('#status')
let players = 4, rounds = 5, deck, round, score, votes, count, drink
let holdTimer

function screen(title, body, actions, art = '') {
  card.innerHTML = art + '<h1 tabindex="-1">' + title + '</h1>' + body
  for (const [text, act, style = ''] of actions) {
    const button = document.createElement('button')
    button.textContent = text
    button.className = style
    button.onclick = act
    card.append(button)
  }
  card.querySelector('h1').focus()
}

function field(id, name, options, value, format = String) {
  return '<label class="row">' + name + '<select id="' + id + '">' +
    options.map(n => '<option value="' + n + '"' + (n === value ? ' selected' : '') + '>' + format(n) + '</option>').join('') +
    '</select></label>'
}

function cancelHold() {
  clearTimeout(holdTimer)
  holdTimer = undefined
}

function bindTitleHold() {
  const button = card.querySelector('.title-button')
  function beginHold() {
    if (holdTimer === undefined) holdTimer = setTimeout(() => setup(true), 2000)
  }
  button.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) beginHold()
  })
  button.addEventListener('pointermove', event => {
    if (document.elementFromPoint(event.clientX, event.clientY) !== button) cancelHold()
  })
  button.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) beginHold()
  })
  button.addEventListener('contextmenu', event => event.preventDefault())
  for (const event of ['pointerleave', 'pointercancel', 'pointerup', 'keyup', 'blur']) {
    button.addEventListener(event, cancelHold)
  }
}

function home() {
  setup(false)
}

function setup(extra) {
  cancelHold()
  document.querySelector('main > small').textContent =
    (extra ? '飲みゲー' : '通常') + 'モードのプレイ記録は保存されません。'
  if (card.querySelector('#people')) {
    players = Number(card.querySelector('#people').value)
    rounds = Number(card.querySelector('#length').value)
  }
  deck = votes = undefined
  score = round = count = 0
  drink = null
  quit.hidden = true
  label.textContent = ''
  const explanation = extra
    ? '<p>杯数はゲーム上のカウントです。飲むかどうかは各自の自由で、ノンアルコールでも遊べます。</p>'
    : '<p>相談せずに、ひとりずつ二択に回答。<br>全員そろえばチームに1点！</p>'
  const drinkFields = extra
    ? field('cups', '1問あたりの杯数', cupAmounts, 0.5, n => n + '杯') +
      field('rule', '対象', ['majority', 'minority'], 'majority',
        rule => rule === 'majority' ? 'マジョリティ（多い方）' : 'マイノリティ（少ない方）')
    : ''
  const actions = [['ゲームを始める →', () => start(extra)]]
  if (extra) actions.push(['通常モードへ戻る', home, 'secondary'])
  else actions.push(['蓄積モード・グループで遊ぶ', () => location.assign('?groups'), 'secondary'])
  screen(extra ? '飲みゲーモード' :
    '<button class="title-button" type="button">せーので、どっち？</button>',
    explanation +
    field('people','遊ぶ人数',[2,3,4,5,6,7,8],players) +
    field('length','問題数',[3,5,10],rounds) + drinkFields, actions,
    `<svg viewBox="0 0 200 110" aria-hidden="true" stroke="#22223d" stroke-width="3">
    <circle cx="57" cy="59" r="46" fill="#ffab91"/>
    <rect x="101" y="14" width="87" height="87" rx="23" fill="#80e2d4" transform="rotate(8 145 57)"/>
    <path d="M50 43v12m24-12v12m52-12v12m24-12v12M50 65q12 20 24 0m52 0q12 20 24 0M99 4v12M88 8l5 9m17-9-5 9" stroke-linecap="round" fill="none"/></svg>`)
  if (!extra) bindTitleHold()
}

function start(extra) {
  cancelHold()
  players = Number(card.querySelector('#people').value)
  rounds = Number(card.querySelector('#length').value)
  if (extra) drink = {
    cups: Number(card.querySelector('#cups').value),
    rule: card.querySelector('#rule').value
  }
  deck = questions.slice()
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  quit.hidden = false
  round = score = 0
  next()
}

function next() {
  label.textContent = (drink ? '飲みゲーモード　' : '') + ++round + ' / ' + rounds + ' 問'
  votes = [0, 0]
  count = 0
  pass()
}

function pass() {
  if (count === players) {
    screen('全員の回答が完了！','<p>みんなに画面を見せてね。</p>',[['結果を見る', reveal]])
    return
  }
  screen((count + 1) + '人目の番', '<p>順番の人だけが画面を見てね。<br>選ぶとすぐに回答が隠れます。</p>',
    [['お題を見る', choose]])
}

function choose() {
  const [title, a, b] = deck[round - 1]
  screen(title, '<p>直感でひとつ選んでね。</p>', [
    ['A　' + a, () => vote(0), 'a'], ['B　' + b, () => vote(1), 'b']
  ])
}

function vote(index) {
  votes[index]++
  count++
  pass()
}

function reveal() {
  const [title, a, b] = deck[round - 1]
  const match = votes.includes(players)
  if (match) score++
  let result = '<p>チーム合計　' + score + '点</p>'
  if (drink) {
    const side = targetSide(votes, drink.rule)
    const target = { a: 'A「' + a + '」を選んだ人', b: 'B「' + b + '」を選んだ人', all: '全員' }
    result = '<p class="result">' + (side === 'none' ? '対象者なし' : target[side] + 'に ' + drink.cups + '杯分') + '</p>'
  }
  const heading = match ? (drink ? '全員一致！' : '全員一致！ ＋1点') : (votes[0] === votes[1] ? '同票！' : '意見が分かれた！')
  screen(heading,
    '<p>' + title + '</p><div class="row">A　' + a + '<b>' + votes[0] +
    '票</b></div><div class="row">B　' + b + '<b>' + votes[1] +
    '票</b></div>' + result,
    round < rounds ? [['次のお題へ', next]] : [['最終結果へ', finish]])
}

function finish() {
  quit.hidden = true
  label.textContent = ''
  const actions = [['もう一度遊ぶ', () => setup(Boolean(drink))]]
  if (drink) actions.push(['通常モードへ戻る', home, 'secondary'])
  screen(drink ? 'ゲーム終了！' : (score === rounds ? '全問一致！' : 'チームの結果'),
    (drink ? '' : '<strong>' + score + ' / ' + rounds + ' 点</strong>') +
    '<p>いちばん迷ったお題はどれ？</p>', actions)
}

quit.onclick = () => {
  if (confirm('今回のゲームを終了しますか？')) home()
}
window.addEventListener('blur', cancelHold)
document.addEventListener('visibilitychange', cancelHold)
if (new URLSearchParams(location.search).has('groups')) {
  document.querySelector('main > small').hidden = true
  label.textContent = '蓄積モード'
  card.textContent = 'アカウントを確認中…'
  import('./groups.js').then(module=>module.start(card)).catch(()=>{
    card.textContent = '接続できません。通信環境を確認して再読み込みしてください。'
  })
} else {
  window.addEventListener('pageshow', event => {
    if (event.persisted) home()
  })
  home()
}
