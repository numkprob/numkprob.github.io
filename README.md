# Portfolio

モノクロのポートフォリオサイトと、そこから遊べる作品を置くリポジトリです。

## 作品

### 通天塔（Tōngtiān Tǎ）— 中国語を学ぶ塔のRPG

中国語を学ぶ日本語話者のためのブラウザゲームです。
仲間とのチャットで親しくなり、中国語クイズで戦い、修行場（ミニゲーム）で装備を集めて、10層の塔を登ります。
現在は第1層（入門）を制作中です。

- 中国語は標準語・簡体字
- 静的サイト（HTML・CSS・素の JavaScript）。ビルド作業やフレームワークは使いません
- セーブはブラウザの localStorage に保存されます（設定画面から書き出し・読み込みができます）

設計は [docs/design.md](docs/design.md) にあります。

## ローカルで開く

ES モジュールを使っているため、HTML ファイルをダブルクリックで直接開くと動きません。
このフォルダで簡易サーバーを起動してから、ブラウザで開いてください。

```sh
python tools/serve.py
```

（`python -m http.server 8000` でも開けますが、ブラウザが古いファイルを覚えていて、直した内容が出ないことがあります。`tools/serve.py` はそれを防ぎます。）

- ポートフォリオ：http://localhost:8000/
- 通天塔：http://localhost:8000/games/tongtian/

## テストとデータの検証

開発用の道具（Node.js が必要）。ゲームを遊ぶだけなら不要です。

```sh
npm install        # 最初に1回（ピンイン照合用の pinyin-pro を入れる）
npm test           # 間隔反復・ピンイン・出題・チャット進行のテスト
npm run validate   # 語彙・竹简・台本の検証（ID・参照切れ・ピンイン・簡体字）
```

## フォルダ構成

```
index.html            ポートフォリオ（入口）
css/                  ポートフォリオの見た目
games/tongtian/       通天塔
  index.html          ゲームの入口
  css/                ゲームの見た目
  js/main.js          画面の切り替え
  js/core/            状態とセーブ・間隔反復・音声・ピンイン
  js/systems/         出題・学習の記録・チャットの進行・仲間
  js/ui/              画面ごとの部品
  data/floor1/        第1層の語彙・音節・竹简の束・チャット台本
tests/                計算部分のテスト
tools/validate-data.mjs  データの検証
tools/serve.py        開発用の簡易サーバー
docs/                 設計書
```
