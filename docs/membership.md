# アカウント登録番号

トップまたはマイページでGoogleログインを確認すると初回だけ番号を発行する。登録日は番号を発行した日。既存利用者も初回発行順で、アカウント作成日とは異なる。作業版と公開版は同じFirebaseを使い、同じアカウントなら端末に関係なく同じ番号を表示する。

- No.00001 は個人利用、No.99999 は管理・テスト用。番号は画面の識別用で、管理権限やフレンドコードとして使わない。
- 既存のセーブやフレンドの識別には引き続きFirebaseのUIDを使う。プロフィールには本人のGoogle表示名・メール・番号・番号登録日、実績欄には6作品のクラウド保存分の達成数を表示する。未保存の進捗は実績ページで「この端末」を選ぶ。
- 番号確認に失敗した場合もマイページを開ける。ログアウトで表示を消し、別ユーザーに切り替わった後の古い応答を破棄する。

## 運用

予約は非公開のFirestoreにのみ設定する。メールを公開コードやテストに記載しない。本番は初期設定済み。既存のカウンターは初期化しない。

1. 新しい検証環境では reservations/{Googleの確認済みメール} に number を整数 1 または 99999 で登録する。本人のみ自分の予約を取得でき、アプリからは編集できない。
2. registry/counter の last を初回のみ整数 1 とする。通常の利用者には 2〜99998 を連番で発行する。予約枠は personal / admin フラグで二重使用を防ぐ。確認済みGoogle利用者はカウンターを読めるが、ここに個人情報やUIDは置かない。
3. members/{uid} の number・registered とカウンターの更新を一括確定する。番号は発行後に利用者から変更・削除できない。アカウント削除や再作成時の予約枠の再利用は自動では行わない。

[フレンドの検証手順](friends.md)のローカル専用エミュレーターで、環境変数 FRIENDS_EMULATOR を 1 にして `node --test tests/membership.test.js tests/friends.test.js` を実行する。テストは検証用カウンターを作り直すので専用の空環境を使う。

## 作業版の会員一覧

作業PCの localhost で開いたマイページから、No.99999 の本人確認後に一覧を取得する。
一覧は30人ずつ読み、会員番号・サイト内のニックネーム・サイト内のアイコンを返す。

ローカルサーバーの起動時に、Firestore の読み取り権限を持つ Google Cloud OAuth アクセストークンを環境変数
PORTFOLIO_MEMBER_DIRECTORY_TOKEN に設定する。既存の Google Cloud CLI と Application Default Credentials
が利用できる場合は、PowerShell で次のように起動できる。

```powershell
$env:PORTFOLIO_MEMBER_DIRECTORY_TOKEN = gcloud auth application-default print-access-token
python -B tools/serve.py 8000
```

トークンはローカルサーバーのプロセス内で使用する。失効した場合は新しいトークンで起動し直す。
Firebase Authentication のログインと Firestore Security Rules は既存の構成を使う。
