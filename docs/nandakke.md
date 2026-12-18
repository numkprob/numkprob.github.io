# え、なんだっけ？

YORIAIの4作目。3〜8人で端末を1台回し、ひとり一手ずつ絵とことばを交互に伝える。人数の初期値は4人で、絵→答え→絵→答えと進む。最初の人だけがお題を見て、以降は前の人の一手だけを見られる。受け渡し画面で内容を伏せ、最後はお題から順に開く。再戦では別のお題が出る。お題・絵・回答はプレイ中のページ内だけで扱い、ログイン、通信、永続保存を使わない。

## ローカルで確かめる

1. 開発サーバーで [YORIAIの作品選択](http://localhost:8000/games/yoriai/#nandakke) を開く。4人で開始し、絵→答え→絵→答えを順番に確定する。受け渡し時は伝言が消え、次の番では直前の一手だけが見えることを確かめる。
2. マウスとタッチ入力で、点・線・色変更・ひと筆戻す・描き直すを試す。途中で画面幅を変えても絵の内容が保たれることを確かめる。
3. 空欄や空の絵で進めないこと、送信や答え合わせの連打で手順が飛ばないことを確かめる。最後の答えまで開き、同じ人数で再戦するか人数を変える。
4. ゲームからYORIAIに戻ると本作が選ばれる。Worksの「すべて」ではYORIAI、「パーティゲーム」では個別の4作が出る。
5. 状態のテストは `node --test tests/nandakke.test.js`。全体テストは `npm test`。

## 公開承認後

承認を受けてから、対象の差分だけを公開用の最新 main に適用する。作品ID `nandakke` を `tools/check-public.mjs` の承認済み一覧に加え、公開候補のコミットを指定して検査する。候補の履歴と配信ファイルを点検し、別作業の変更や非公開作品の混入を防ぐ。Firebase側の変更は不要。

## 表紙

組み込みの画像生成を使い、[cover.webp](../games/nandakke/cover.webp) に収録。生成時の指示文は以下のとおり。

> Wide landscape 2:1 crop-safe cover illustration for an original Japanese tabletop party game about passing a sketch and guessing it from friend to friend. Editorial cut-paper and crayon print, warm dark plum ink background #332238, crisp peach, cream and lilac stationery. Two overlapping large paper slips with crooked edges, one featuring a charming sketch of an orange cat holding an umbrella, the other bearing a big hand-scribbled question mark in deep plum. One hand is passing a slip toward the other hand, playful hand-drawn swoosh connecting them. Keep the cards and recognizable cat centered in middle 60%, leave broad dark plum negative space at left and right. Rich matte risograph texture, bold shapes, active diagonals, compact coherent silhouette. No typography, words, logos, UI, or border. Full bleed.
