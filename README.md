# Portfolio

モノクロのポートフォリオサイトと、そこから遊べる作品を置くリポジトリです。

公開版：https://numkprob.github.io/ （GitHub Pages）

## 作品

トップページの作品紹介は、何ができるかを伝える一文の体言止めにそろえます。制作経過や段階数、ゲーム集の収録タイトルはカードの紹介文から省きます。開発予定の機能は提供済みの機能として書かず、ゲーム集では各作品を選びながら見つけられるようにします。

### 通天塔（Tōngtiān Tǎ）— 中国語を学ぶ塔のRPG

中国語を学ぶ日本語話者のためのブラウザゲームです。
仲間とのチャットで親しくなり、中国語クイズで戦い、修行場（ミニゲーム）で装備を集めて、10層の塔を登ります。
現在は第1層（入門）を序章から饕餮との戦い・後日談まで遊べます。第2層以降は制作中です。

- 遊ぶ：https://numkprob.github.io/games/tongtian/

- 中国語は標準語・簡体字
- 静的サイト（HTML・CSS・素の JavaScript）。ビルド作業やフレームワークは使いません
- セーブはブラウザの localStorage に保存されます（設定画面から書き出し・読み込みができます）

設計は [docs/design.md](docs/design.md) にあります。

### Branch Line（分岐線）— Git と GitHub を学ぶ路線図のゲーム

コミットの図を路線図（コミット＝駅、ブランチ＝路線名の札、HEAD＝乗っている列車）にして、Git と GitHub を入門から実践まで学ぶブラウザゲームです。
画面の中のターミナルで Git を動かして図で確かめ、章の終わりには自分の PC と GitHub で同じことを本当にやります。
現在は骨組み（タイトル・指令室・設定・セーブ）ができたところで、章の中身は制作中です。

- 静的サイト（HTML・CSS・素の JavaScript）。ビルド作業やフレームワークは使いません
- セーブはブラウザの localStorage に保存されます（設定画面から書き出し・読み込みができます）
- 鍵・トークン・パスワードは受け取りません

設計は [docs/branchline-design.md](docs/branchline-design.md) にあります。

### シャッター日和（Shutter Days）— 写真を学ぶアプリ

お題とカメラの使い方、写真の仕上げ方を学ぶアプリです（制作中）。作者の写真は [gallery/](gallery/) に並べます。設計は [docs/photo-design.md](docs/photo-design.md) にあります。

### climbtrack — クライミングの記録

登った1本を投稿として残し、記録と動画から弱点と次の練習を見つける、スマホ向けのアプリです。v1.0では課題写真への印付け、動画比較、能力測定、翌週の練習案まで使えます。記録は端末の中（IndexedDB）にだけ保存します。

[アプリを開く](https://numkprob.github.io/games/climbtrack/) · [架空の記録で試す](https://numkprob.github.io/games/climbtrack/?demo) · [弱点分析のデモ](https://numkprob.github.io/games/climbtrack/?demo#charts/plan)

履歴の「climbtrack について・分析のしくみ」で計算例を確認できます。設計は [docs/climbtrack-design.md](docs/climbtrack-design.md) にあります。

## ローカルで開く

ES モジュールを使っているため、HTML ファイルをダブルクリックで直接開くと動きません。
このフォルダで簡易サーバーを起動してから、ブラウザで開いてください。

```sh
python tools/serve.py
```

（`python -m http.server 8000` でも開けますが、ブラウザが古いファイルを覚えていて、直した内容が出ないことがあります。`tools/serve.py` はそれを防ぎます。）

- ポートフォリオ：http://localhost:8000/
- 通天塔：http://localhost:8000/games/tongtian/
- Branch Line：http://localhost:8000/games/branchline/

## テストとデータの検証

開発用の道具（Node.js が必要）。ゲームを遊ぶだけなら不要です。

```sh
npm install        # 最初に1回（ピンイン照合用の pinyin-pro を入れる）
npm test           # 間隔反復・ピンイン・出題・チャット進行・戦闘・封印・マップ、Branch Line のセーブのテスト
npm run validate   # 語彙・竹简・台本・敵・地図の検証（ID・参照切れ・ピンイン・簡体字・表情・地図の通り道）
```

## フォルダ構成

```
index.html            ポートフォリオ（入口）
css/                  ポートフォリオの見た目
games/tongtian/       通天塔
  index.html          ゲームの入口
  css/                ゲームの見た目
  js/main.js          画面の切り替え
  js/core/            状態とセーブ・間隔反復・声の読み上げ・効果音と音楽・ピンイン
  js/systems/         出題・学習の記録・チャットの進行・仲間・戦闘・マップ・封印
  js/ui/              画面ごとの部品（場面・立ち絵・背景・2D の地図など）
  data/common/        仲間の技など、層に共通のデータ
  data/floor1/        第1層の語彙・音節・竹简の束・チャット台本・敵・地図・道具
games/branchline/     Branch Line
  index.html          ゲームの入口
  css/                ゲームの見た目
  js/main.js          画面の切り替え
  js/core/            セーブの中身・効果音・指令室に並べるもの
  js/ui/              画面ごとの部品（タイトル・指令室・設定など）
games/_shared/        ゲームどうしで共有する部品（セーブ・効果音）
tests/                計算部分のテスト（tests/branchline/ は Branch Line）
tools/validate-data.mjs  データの検証
tools/serve.py        開発用の簡易サーバー
docs/                 設計書（design.md＝通天塔、branchline-design.md＝Branch Line）
```

## ライセンス

- プログラム（HTML・CSS・JavaScript・Python・テスト）：MIT（[LICENSE](LICENSE)）
- 作品のデータ・台本・絵・写真・設計書などの中身：CC BY-NC 4.0（[LICENSE-CONTENT.md](LICENSE-CONTENT.md)。名前を示せば使えますが、営利目的には使えません）
- フォントは Google Fonts から読み込んでいます（SIL Open Font License）
