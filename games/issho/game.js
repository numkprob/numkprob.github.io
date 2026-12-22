import {cupAmounts,targetSide} from './drink.js'
import {questions,drawQuestion} from './topics.js'

import {recapMarkup} from './recap.js'
import {topicPacks} from './topic-pack.js'
import {choicesMarkup,escapeText,revealStyles,titleArt} from './reveal-art.js'

const historyKey = 'issho.questions.v1'
let seen = []
try {
  const saved = JSON.parse(localStorage.getItem(historyKey))
  if (Array.isArray(saved)) seen = saved
} catch { /* Private browsing can disable storage. */ }
const card = document.querySelector('#card')
const quit = document.querySelector('#quit')
const label = document.querySelector('#status')
let players = 4, rounds = 5, deck, round, votes, count, drink
let packId = 'auto'
let recap = []
let holdTimer

function screen(title, body, actions, art = '') {
  card.innerHTML = art + '<h1 tabindex="-1">' + title + '</h1>' + body
  for (const [text, act, style = ''] of actions) {
    const button = document.createElement('button')
    button.textContent = text
    button.className = style
    button.onclick = () => { if (card.contains(button)) act() }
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
    (extra ? '飲みゲー' : '通常') + 'モードの回答は保存されません。'
  if (card.querySelector('#people')) {
    players = Number(card.querySelector('#people').value)
    rounds = Number(card.querySelector('#length').value)
  }
  recap = []
  deck = votes = undefined
  round = count = 0
  drink = null
  quit.hidden = true
  label.textContent = ''
  const explanation = extra
    ? '<p>杯数はゲーム上のカウントです。飲むかどうかは各自の自由で、ノンアルコールでも遊べます。</p>'
    : '<p>ひとりずつ二択に回答。<br>答えを開いたら、選んだ理由を話してみよう。</p>'
  const themeFields = extra ? '' : field('topic-pack', 'お題のテーマ',
    ['auto', ...Object.keys(topicPacks)], packId, id => topicPacks[id]?.name ?? 'おまかせ') +
    '<p id="topic-mood" aria-live="polite"></p>'
  const drinkFields = extra
    ? field('cups', '1問あたりの杯数', cupAmounts, 0.5, n => n + '杯') +
      field('rule', '対象', ['majority', 'minority'], 'majority',
        rule => rule === 'majority' ? 'マジョリティ（多い方）' : 'マイノリティ（少ない方）')
    : ''
  const actions = [['ゲームを始める →', () => start(extra)]]
  if (!extra && !document.querySelector('#issho-reveal-style')) {
    const style = document.createElement('style')
    style.id = 'issho-reveal-style'
    style.textContent = revealStyles
    document.head.append(style)
  }
  if (extra) actions.push(['通常モードへ戻る', home, 'secondary'])
  else actions.push(['蓄積モード・グループで遊ぶ', () => location.assign('?groups'), 'secondary'])
  screen(extra ? '飲みゲーモード' :
    '<button class="title-button" type="button">せーので、どっち？</button>',
    explanation +
    field('people','遊ぶ人数',[2,3,4,5,6,7,8],players) +
    field('length','問題数',[3,5,10],rounds) + themeFields + drinkFields, actions,
    extra ? `<svg viewBox="0 0 200 110" aria-hidden="true" stroke="#22223d" stroke-width="3">
    <circle cx="57" cy="59" r="46" fill="#ffab91"/>
    <rect x="101" y="14" width="87" height="87" rx="23" fill="#80e2d4" transform="rotate(8 145 57)"/>
    <path d="M50 43v12m24-12v12m52-12v12m24-12v12M50 65q12 20 24 0m52 0q12 20 24 0M99 4v12M88 8l5 9m17-9-5 9" stroke-linecap="round" fill="none"/></svg>` : titleArt)
  if (!extra) {
    bindTitleHold()
    const select = card.querySelector('#topic-pack')
    const describe = () => {
      packId = select.value
      card.querySelector('#topic-mood').textContent = topicPacks[packId]?.mood ?? 'いろいろな雰囲気のお題を混ぜて遊ぶ。'
    }
    select.addEventListener('change', describe)
    describe()
  }
}

function start(extra) {
  cancelHold()
  players = Number(card.querySelector('#people').value)
  rounds = Number(card.querySelector('#length').value)
  if (extra) drink = {
    cups: Number(card.querySelector('#cups').value),
    rule: card.querySelector('#rule').value
  }
  deck = []
  quit.hidden = false
  round = 0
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
    const message = drink ? '<p>みんなに画面を見せてね。</p>' : '<p>画面を囲んで、せーので結果を開こう。</p>'
    screen('全員の回答が完了！', message, [['結果を見る', reveal]])
    return
  }
  screen((count + 1) + '人目の番', '<p>順番の人だけが画面を見てね。<br>選ぶとすぐに回答が隠れます。</p>',
    [['お題を見る', choose]])
}

function currentTopics() {
  return (!drink && topicPacks[packId]?.rows) || questions
}

function choose() {
  if (deck.length<round) {
    const pack = currentTopics()
    const legacy = pack === questions
    const draw = drawQuestion(pack.length,legacy ? seen : [],deck)
    deck.push(draw.question)
    if (legacy) {
      seen = draw.seen
      try { localStorage.setItem(historyKey,JSON.stringify(seen)) } catch { /* Keep session history. */ }
    }
  }
  const [title, a, b] = currentTopics()[deck[round - 1]]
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
  const [title, a, b] = currentTopics()[deck[round - 1]]
  const match = votes.includes(players)
  if (!drink) {
    recap[round-1] = {question:deck[round-1], unanimous:match}
    const body = choicesMarkup([a, b], votes)
    votes = undefined
    screen(escapeText(title), body + '<p>どこで迷った？ 選んだ理由を話してみよう。</p>',
      round < rounds ? [['次のお題へ', next]] : [['最終結果へ', finish]])
    return
  }
  let result = ''
  if (drink) {
    const side = targetSide(votes, drink.rule)
    const target = { a: 'A「' + a + '」を選んだ人', b: 'B「' + b + '」を選んだ人', all: '全員' }
    result = '<p class="result">' + (side === 'none' ? '対象者なし' : target[side] + 'に ' + drink.cups + '杯分') + '</p>'
  }
  const heading = match ? '全員一致！' : (votes[0] === votes[1] ? '同票！' : '意見が分かれた！')
  screen(heading,
    '<p>' + title + '</p><div class="row">A　' + a + '<b>' + votes[0] +
    '票</b></div><div class="row">B　' + b + '<b>' + votes[1] +
    '票</b></div>' + result,
    round < rounds ? [['次のお題へ', next]] : [['最終結果へ', finish]])
}

function finish() {
  quit.hidden = true
  label.textContent = ''
  const actions = [[drink ? 'もう一度遊ぶ' : '次のテーマを選ぶ', () => setup(Boolean(drink))]]
  if (drink) actions.push(['通常モードへ戻る', home, 'secondary'])
  screen(drink ? 'ゲーム終了！' : 'お題の振り返り',
    '<p>いちばん迷ったお題はどれ？</p>' + (drink ? '' : recapMarkup(recap, currentTopics())), actions)
  if (!drink) {
    for (const button of card.querySelectorAll('[data-recap-index]')) {
      button.onclick = () => {
        if (card.contains(button)) revisit(Number(button.dataset.recapIndex))
      }
    }
  }
}

function revisit(index) {
  const [title, a, b] = currentTopics()[recap[index].question]
  const groups = [...card.querySelectorAll('.recap details')].map(details => details.open)
  const scroll = window.scrollY
  screen(escapeText(title), choicesMarkup([a, b]) + '<p>どうしてそっちを選んだ？ 思いついた理由から話してみよう。</p>',
    [['振り返り一覧へ', () => {
      finish()
      card.querySelectorAll('.recap details').forEach((details, group) => { details.open = groups[group] })
      card.querySelector('[data-recap-index="' + index + '"]').focus({preventScroll:true})
      window.scrollTo(0, scroll)
    }]])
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
