// ============================================================
// 指令室に並べるもの（設計書 3章・4.1）
// 章の中身は data/chapters/ に置く（段階5で 0〜終章）。
// ============================================================

/** 章（路線の駅として指令室の路線図に並べる） */
export const CHAPTERS = [
  { id: 'ch0', no: '0', name: '入社', learn: 'Git と GitHub の違い・ターミナルの基本・git config' },
  { id: 'ch1', no: '1', name: '最初の駅', learn: 'init・status・add・commit・log・diff、3つの場所' },
  { id: 'ch2', no: '2', name: '時刻表を戻す', learn: 'restore・revert・reset・reflog' },
  { id: 'ch3', no: '3', name: '分岐と合流', learn: 'branch・switch・merge・コンフリクト' },
  { id: 'ch4', no: '4', name: '本社へ', learn: 'remote・clone・push・fetch・pull' },
  { id: 'ch5', no: '5', name: '申請書の作法', learn: 'Issue・プルリクエスト・レビュー' },
  { id: 'ch6', no: '6', name: '自分の路線網', learn: '環境づくり：置き場所・計算機の役割・SSH・同期' },
  { id: 'ch7', no: '7', name: '研究所の依頼', learn: '研究での運用：同期・タグ・大きなデータ' },
  { id: 'ch8', no: '8', name: '工房の依頼', learn: 'stash・rebase・Actions・Pages' },
  { id: 'ch9', no: '9', name: '台帳を開ける', learn: '.git の中身とハッシュ' },
  { id: 'final', no: '終', name: '開業', learn: '総合。ポートフォリオを公開する' },
];

/**
 * 指令室のメニュー。
 * color は路線の色（CSS の変数名）、shape は色に頼らず見分けるための形。
 * stage は開業（使えるようになる）予定の段階（設計書 8章）。ready が true なら開ける。
 */
export const MENU = [
  {
    id: 'chapters', name: '章を選ぶ', en: 'Lines', color: 'main', shape: 'circle', stage: 2, ready: true,
    desc: '0章「入社」から終章「開業」まで。画面の中のターミナルで Git を動かし、路線図で確かめる。',
    plans: [
      '左に依頼と説明、中央にターミナル、右に路線図（スマホではタブで切り替え）',
      '目標を満たすと次へ。詰まったら段階的なヒント（考え方 → コマンド → 答え）',
      '章の最後は、自分の PC と GitHub で同じことをやる「実地ミッション」',
    ],
  },
  {
    id: 'practice', name: '練習場', en: 'Practice Yard', color: 'feature', shape: 'track', stage: 1, ready: true,
    desc: '画面の中のターミナルで自由に Git を動かし、路線図と3つの場所がどう変わるかを確かめる。',
    plans: [],
  },
  {
    id: 'incidents', name: '事故対応', en: 'Incidents', color: 'hotfix', shape: 'triangle', stage: 2, ready: true,
    desc: '事故が起きた状態から抜け出す問題。どの章からでも挑める。',
    plans: [
      '例：札なし運行（detached HEAD）、main に直接コミットした、pull したら衝突した',
      '抜け出せたら合格。あとで「ほかのやり方」と「どれが安全か」を見せる',
      '本物で同じことが起きたときの手順は、運用ルール帳に集まる',
    ],
  },
  {
    id: 'glossary', name: '用語カード', en: 'Glossary', color: 'feature', shape: 'square', stage: 2, ready: true,
    desc: '用語とコマンドを、間隔反復（忘れかけたころに出し直す復習のしかた）で覚える。',
    plans: [
      '用語は「路線図の中の何を指すか」と一緒に覚える',
      '正解するほど次に出るまでの間が延びる',
    ],
  },
  {
    id: 'netmap', name: '自分の路線網', en: 'Network', color: 'remote', shape: 'diamond', stage: 4, ready: true,
    desc: '自分の PC・研究室の計算機・GitHub にあるリポジトリを1枚の路線網にして、問題を診断する。',
    plans: [
      '読み取りの道具（tools/git-map.py）の出力を読み込む。読むだけで、何も書き換えない',
      'リモートがない・push していない・置き場所が重複している、などに印を付ける',
      '読み込んだ路線網はこのブラウザの中だけに保存する（どこにも送らない）',
    ],
  },
  {
    id: 'rulebook', name: '運用ルール帳', en: 'Rulebook', color: 'docs', shape: 'hexagon', stage: 2, ready: true,
    desc: '研究用と個人開発用の2冊。章を進めると、自分の Git の運用ルールが埋まっていく。',
    plans: [
      'ブランチ名の付け方・コミットの単位・同期の手順・データや鍵の置き場所',
      'Markdown で書き出して、自分のリポジトリや研究ノートに置ける',
    ],
  },
  {
    id: 'settings', name: '設定', en: 'Settings', color: 'muted', shape: 'gear', stage: 0, ready: true,
    desc: '音量・動きを減らす・セーブの書き出しと読み込み・初期化。',
    plans: [],
  },
];
