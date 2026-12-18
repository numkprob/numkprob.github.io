import {generalExtra,friendsExtra,pairExtra} from './extra-topics.js'

export const questions = [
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
].concat(generalExtra)

// IDs are positions in each deck. Append only so saved questions keep their meaning.
export const kinds = {friends:'友だち・シェア暮らし', pair:'ふたり・恋人'}
export const topics = {
  friends: [
    ['リビングに置くなら？','巨大なソファ','卓球台'],
    ['深夜に全員集合。何作る？','山盛り焼きそば','特大ホットケーキ'],
    ['掃除当番を決めるなら？','真剣じゃんけん','曜日で固定'],
    ['家のテーマ曲は？','入場用のロック','閉店前のジャズ'],
    ['冷蔵庫に常備するなら？','ご当地アイス','変わり種の調味料'],
    ['みんなで飼えるなら？','しゃべるインコ','寝てばかりの猫'],
    ['朝の洗面台、先に使うのは？','早起きした人','出発が早い人'],
    ['久しぶりに集まるなら？','いつもの店','行き先はくじ引き'],
    ['一日だけ学生に戻るなら？','文化祭の準備','放課後の寄り道'],
    ['宅配が一箱届いた！ 中身は？','全国の餃子','懐かしの駄菓子'],
    ['家のルールを一つ作るなら？','金曜は映画の日','日曜は鍋の日'],
    ['おそろいにするなら？','部屋着','マグカップ']
  ],
  pair: [
    ['雨の日のデートは？','水族館でゆっくり','家で映画をはしご'],
    ['ふたりで半分こするなら？','違う味を交換','同じ味をきっちり'],
    ['旅先の朝は？','市場で食べ歩き','チェックアウトぎりぎりまで寝る'],
    ['記念に残すなら？','同じ場所で毎年写真','一行ずつ交換日記'],
    ['待ち合わせに早く着いたら？','飲み物を買って待つ','近くのお店を探検'],
    ['夜の散歩のお供は？','ひとつのプレイリスト','コンビニのアイス'],
    ['ふたりで習うなら？','陶芸','ダンス'],
    ['次の休日、行き先を決めるのは？','交代でサプライズ','地図を見ながら一緒に'],
    ['一緒に作るなら？','包むところから餃子','飾り付けからケーキ'],
    ['部屋の明かりを変えるなら？','星空の投影','小さなランプをたくさん'],
    ['一枚だけ飾る写真は？','とびきりの笑顔','変顔の傑作'],
    ['帰り道、あと10分あるなら？','遠回りして歩く','ベンチでひと休み']
  ]
}

// Categories are display metadata, keyed by the same stable deck positions.
export const topicCategories = {
  friends: ['暮らし','食事','暮らし','趣味','食事','暮らし','暮らし','おでかけ','思い出','食事','暮らし','暮らし'],
  pair: ['おでかけ','食事','おでかけ','思い出','おでかけ','おでかけ','趣味','おでかけ','食事','暮らし','思い出','おでかけ']
}

for (const [kind,extra] of Object.entries({friends:friendsExtra,pair:pairExtra})) {
  for (const [category,...question] of extra) {
    topics[kind].push(question)
    topicCategories[kind].push(category)
  }
}

// One cycle per group, independent of the people who happen to be playing.
export function drawQuestion(size,history=[],inGame=[]) {
  const used = [...new Set(history.filter(i=>Number.isInteger(i) && i>=0 && i<size))]
  const seen = used.length===size ? [] : used
  const blocked = new Set([...seen,...inGame,used.at(-1)])
  const choices = Array.from({length:size},(_,i)=>i).filter(i=>!blocked.has(i))
  const question = choices[Math.floor(Math.random()*choices.length)]
  return {question,seen:[...seen,question]}
}

export function participants(round) {
  return round.players ?? Object.keys(round.joined)
}

export function tally(counts, choice) {
  if (choice === 'A' || choice === 'B') counts[choice]++
}

export function sameMembers(group, round) {
  return Object.keys(group.joined).length === Object.keys(round.joined).length &&
    Object.entries(group.joined).every(([uid,time])=>time.isEqual(round.joined[uid]))
}
