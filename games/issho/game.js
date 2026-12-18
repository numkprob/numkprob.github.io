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
let players = 4, rounds = 5, deck, round, score, votes, count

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

function field(id, name, options, value) {
  return '<label class="row">' + name + '<select id="' + id + '">' +
    options.map(n => '<option' + (n === value ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select></label>'
}

function home() {
  quit.hidden = true
  label.textContent = 'PARTY GAME'
  screen('せーので、どっち？',
    '<p>相談せずに、ひとりずつ二択に回答。<br>全員そろえばチームに1点！</p>' +
    field('people','遊ぶ人数',[2,3,4,5,6,7,8],players) +
    field('length','問題数',[3,5,10],rounds), [['ゲームを始める →', start]],
    `<svg viewBox="0 0 200 110" aria-hidden="true" stroke="#22223d" stroke-width="3">
    <circle cx="57" cy="59" r="46" fill="#ffab91"/>
    <rect x="101" y="14" width="87" height="87" rx="23" fill="#80e2d4" transform="rotate(8 145 57)"/>
    <path d="M50 43v12m24-12v12m52-12v12m24-12v12M50 65q12 20 24 0m52 0q12 20 24 0M99 4v12M88 8l5 9m17-9-5 9" stroke-linecap="round" fill="none"/></svg>`)
}

function start() {
  players = Number(card.querySelector('#people').value)
  rounds = Number(card.querySelector('#length').value)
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
  label.textContent = ++round + ' / ' + rounds + ' 問'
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
  screen(match ? '全員一致！ ＋1点' : '意見が分かれた！',
    '<p>' + title + '</p><div class="row">A　' + a + '<b>' + votes[0] +
    '票</b></div><div class="row">B　' + b + '<b>' + votes[1] +
    '票</b></div><p>チーム合計　' + score + '点</p>',
    round < rounds ? [['次のお題へ', next]] : [['最終結果へ', finish]])
}

function finish() {
  quit.hidden = true
  label.textContent = 'FINISH'
  screen(score === rounds ? '全問一致！' : 'チームの結果',
    '<strong>' + score + ' / ' + rounds + ' 点</strong><p>いちばん迷ったお題はどれ？</p>',
    [['もう一度遊ぶ', home], ['プレイを1回記録', recordPlay]])
}

function recordPlay({ currentTarget: button }) {
  button.disabled = true
  try {
    const key = 'issho.plays.v1'
    const raw = localStorage.getItem(key) ?? '0'
    const next = Number(raw) + 1
    if (!/^(0|[1-9]\d*)$/.test(raw) || !Number.isSafeInteger(next)) throw Error()
    localStorage.setItem(key, String(next))
    window.dispatchEvent(new Event('portfolio-save'))
    button.textContent = '1回分を記録しました'
  } catch {
    button.textContent = '記録できませんでした'
  }
}

quit.onclick = () => {
  if (confirm('今回の回答と得点を破棄して終了しますか？')) home()
}
home()
