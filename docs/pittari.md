# ぴったりリレー

YORIAIの協力ゲーム。2〜8人で端末を1台回し、1人7秒を体感で計る。目標は人数×7秒。各自が開始と停止を押すので、端末を渡す間は合計に含まれない。最後に全員の計測と目標との差を同時に開き、早めと遅めが相殺した秒数も表示する。ログインや記録保存は使わない。

## ローカルで確かめる

1. リポジトリのルートで `python tools/serve.py` を起動し、`http://localhost:8000/games/yoriai/#pittari` から遊ぶ。
2. 2人で始め、1人目の停止から2人目の開始まで間を空ける。計測中は経過時間が見えず、結果画面で個別の秒数の合計がチーム合計と一致することを確認する。再戦または人数変更から新しいラウンドを始める。
3. 開始・停止を連打し、一操作分だけ進むことを確認する。2人目の計測中に別タブや別アプリに切り替える。復帰時に2人目からやり直せて、1人目の計測が残ることを確認する。
4. 作品一覧の「すべて」ではYORIAI、「パーティゲーム」では個別の3作が出ることを確認する。各ゲームからYORIAIに戻り、元の作品が選ばれていることを確認する。
5. `node --test tests/pittari.test.js tests/numbers.test.js tests/issho.test.js tests/issho-groups.test.js tests/issho-rules.test.js` を実行する。

## 公開承認後

承認後に対象ファイルだけをコミットし、公開用の最新 main に今回の差分だけを適用する。公開承認が出た作品ID `pittari` を `tools/check-public.mjs` の承認済み一覧に追加し、候補コミットを指定して検査する。公開候補の履歴と配信対象を確認し、非公開作品の混入を防ぐ。Firebase側の変更は不要。

## 表紙

組み込みの画像生成で作成し、[cover.webp](../games/pittari/cover.webp) に収録した。使用した指示文は以下のとおり。

> Create a WIDE landscape (2:1 preferred) game cover illustration for a tiny cooperative pass-and-play game. Close-up side view of two runners' hands passing ONE pale mint relay baton diagonally in the center, coral sleeve from left and ivory sleeve from right. Deep midnight indigo field with a few sweeping coral and pale lavender running-lane stripes in perspective, large rich negative space, subtle print grain. Warm sophisticated Japanese editorial risograph poster, simplified silhouettes with believable human hands, crisp chunky forms, energetic but restrained. Keep the exchange and both hands within the central 60% so the composition survives wider banner cropping. Full bleed. Illustration only, no typography, clocks, numbers, symbols, logos, borders, or UI.
