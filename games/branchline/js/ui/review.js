import { h } from './dom.js';

// 既存の場面番号やセーブを変えず、実地の直前に任意で試せる短問。
export const reviews = {
  ch0: ['ネットのない車内で変更を記録したい。どこでできる？', '手元の Git', 'GitHub への接続が必要', 'commit は手元に駅を作る。共有するときに push で送る。'],
  ch1: ['まだ何もステージしていない。編集した2ファイルのうち README.md だけを次の駅に入れるには？', 'git add README.md', 'もう一方を .gitignore に書く', 'add で今回の記録を選び、git diff --cached で確認してから commit。.gitignore は未追跡ファイルを無視する規則で、追跡中の変更は消えない。'],
  ch2: ['仲間がすでに取得したコミットを、履歴を残して取り消すには？', 'git revert で打ち消す駅を作る', 'git restore で駅を作る', 'restore はファイルやステージを戻し、駅は作らない。revert は逆の変更を記録する。reset は枝の先端を動かせるので、履歴を戻す練習は未共有の枝で。'],
  ch3: ['合流で衝突した。両方の変更を残すには？', '内容を整えてから git add', '直す前にそのまま git add', '目印を取り除いて必要な行を残す。add は解決した内容を登録する操作。'],
  ch4: ['今の枝に混ぜずに本社の更新を調べるには？', 'git fetch', 'git pull', 'fetch で手元の参照を更新し、差を確認する。pull は取り込みまで進む。'],
  ch5: ['仲間に差分を見てもらってから合流したい。', 'プルリクエストを開く', '先に本線へ直接 push', '目的と確認方法を書き、差分をレビューしてもらう。'],
  ch6: ['送信先が正しいか、送る前に確認したい。', 'git remote -v', 'git push', 'remote -v で取得先と送信先を読める。URL に秘密があれば共有しない。'],
  ch7: ['実験に使った版を後日特定するには？', 'コミット番号を実験記録に残す', '枝名だけを残す', '枝の先端は動く。記録済みのコードの番号と、入力・条件も残そう。'],
  ch8: ['作業途中で別件が来た。追跡中の編集を一時的にしまうには？', 'git stash push', 'git restore .', 'stash は後で取り出せる。restore . は作業中の変更を失うことがある。'],
  ch9: ['駅が指すファイル一覧の種類を調べたい。どれが一覧？', 'tree', 'blob', 'tree は名前と中身の対応表。blob は個々のファイルの中身。'],
  final: ['公開前に、次のコミットに含まれる変更を点検するには？', 'git diff --cached', 'git diff だけ', '引数なしの diff は通常、まだステージしていない変更を示す。公開前には過去の履歴も確認しよう。'],
};

export function review(id) {
  const [question, right, wrong, why] = reviews[id];
  const feedback = h('p', { 'aria-live': 'polite' });
  const choices = Math.random() < .5 ? [right, wrong] : [wrong, right];
  return h('section', { class: 'group quiz' },
    h('h2', { class: 'group__title' }, '実地の前に一問（任意）'),
    h('p', {}, question),
    h('div', { class: 'quiz__choices' }, choices.map(choice => h('button', {
      type: 'button', class: 'quiz__choice', onclick: () => {
        feedback.className = 'quiz__why ' + (choice === right ? 'is-right' : 'is-wrong');
        feedback.textContent = (choice === right ? '正解！ ' : 'もう一度試そう。') + why;
      },
    }, choice))),
    feedback);
}
