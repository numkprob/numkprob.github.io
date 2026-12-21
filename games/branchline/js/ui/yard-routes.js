import { Sandbox } from '../git/shell.js';
import { headCommit } from '../git/repo.js';

const start = ['git init','echo "始発駅" > README.md','git add README.md','git commit -m "始発駅"'];
const change = ['echo "新しい時刻表" > README.md','git add README.md','git commit -m "時刻表を更新"'];
const branch = ['git switch -c feature',...change];
const remote = ['gh repo create practice --public','git remote add origin https://github.com/trainee/practice.git','git push -u origin main'];
const save = change.slice(1);
const row = (name,why,cmd) => ({name,why,cmd});
export const routes = [
 {title:'最初の駅を建てる',chapter:'1',seed:[],steps:[
 row('台帳を作る','このフォルダで変更を記録できるようにしよう。',start[0]),
 row('案内板を書く','駅名を記したファイルをひとつ作ろう。',start[1]),
 row('ホームに載せる','駅に残したい変更だけを選ぼう。',start[2]),
 row('駅を建てる','選んだ変更に名前をつけ、履歴に残そう。',start[3])],end:'最初のコミットが路線図の駅になりました。'},
 {title:'時刻表の変更を調べる',chapter:'1',seed:start,steps:[
 row('駅の一覧を見る','最初の駅の番号を確かめよう。','git log --oneline'),
 row('案内板を書き換える','エディタで駅名を変えて保存しよう。','edit README.md'),
 row('変更場所を探す','変更したファイルがどこにあるか確かめよう。','git status'),
 row('変更前と見比べる','追加と削除の行を見分けよう。','git diff')],end:'変更した行が見つかりました。履歴は元のままです。'},
 {title:'変更を取り下げる',chapter:'2',seed:[...start,...change.slice(0,2)],steps:[
 row('ホームから降ろす','変更した内容を残したまま、ステージから外そう。','git restore --staged README.md'),
 row('手元の変更を確認','まだ新しい時刻表が残っていることを確かめよう。','git diff'),
 row('元の案内板に戻す','この模型の書き換えを捨てて、最後の駅とそろえよう。','git restore README.md')],end:'駅を消さず、作業中の変更だけを戻せました。'},
 {title:'駅を残して打ち消す',chapter:'2',seed:[...start,...change],steps:[
 row('逆向きの駅を作る','履歴を消さず、直近の変更を打ち消そう。','git revert HEAD'),
 row('履歴を確かめる','元の駅と打ち消しの駅を探そう。','git log --oneline')],end:'打ち消す前の履歴もたどれるようになりました。'},
 {title:'迷子の駅を救う',chapter:'2',seed:[...start,...change,...change.map(s=>s.replace('新しい時刻表','臨時ダイヤ'))],steps:[
 row('札を一駅戻す','ホームの荷物を残したまま札だけを戻そう。','git reset --soft HEAD~1'),
 row('もう一駅戻す','模型の手元とホームの変更も消えます。全体を一駅戻そう。','git reset --hard HEAD~1'),
 row('運行記録を探す','ひとつ前の札の位置を見つけよう。','git reflog'),
 row('直前の駅を救う','手元を置き換え、直前の札の位置まで戻そう。','git reset --hard HEAD@{1}')],end:'運行記録を使って一駅分を救い出しました。'},
 {title:'支線を本線に合流',chapter:'3',seed:start,steps:[
 row('支線に乗り換える','feature という札を作って移動しよう。',branch[0]),
 row('支線に変更を作る','支線だけの時刻表を書こう。',change[0]),
 row('ホームに載せる','変更を駅に残す準備をしよう。',save[0]),
 row('支線の駅を作る','本線とは別に変更を記録しよう。',save[1]),
 row('本線に戻る','取り込み先の main に乗り換えよう。','git switch main'),
 row('支線をつなぐ','feature の変更を本線に取り込もう。','git merge feature'),
 row('路線を確かめる','両方の札が指す駅を見てみよう。','git log --oneline --graph --all'),
 row('支線の札を外す','合流した駅は残したまま、不要な札を外そう。','git branch -d feature')],end:'本線に支線の変更が残りました。'},
 {title:'合流の衝突を解く',chapter:'3',seed:[...start,...branch,'git switch main','echo "本線" > README.md',...save],steps:[
 row('衝突を起こす','同じ行を変えた支線を合流させよう。ここでは衝突が成功です。','git merge feature'),
 row('合流を中止する','両方の駅を残して、合流前の状態に戻ろう。','git merge --abort')],end:'合流を取り消して本線を元に戻しました。'},
 {title:'本社に路線を届ける',chapter:'4',seed:start,steps:[
 row('本社に路線網を作る','練習用の模型の中で作ります。外部にはつながりません。',remote[0]),
 row('本社の宛先を登録','本社を origin と呼べるようにしよう。',remote[1]),
 row('本線を送る','本線の駅を模型の本社に届けよう。',remote[2]),
 row('別の支社を開く','本社の路線を別のフォルダに複製しよう。','git clone https://github.com/trainee/practice.git ~/lab'),
 row('本社の情報を取得','作業中の路線はそのまま、本社の様子を見よう。','git fetch'),
 row('本線を最新にする','本社の履歴を取り込もう。','git pull'),
 row('本社との差を調べる','遅れや進みがないことを確かめよう。','git status -sb')],end:'手元と模型の本社がつながりました。'},
 {title:'申請書を届ける',chapter:'5',seed:[...start,...remote,...branch,'git push -u origin feature'],steps:[
 row('困りごとを登録','時刻表の修正を本社に依頼しよう。','gh issue create --title "時刻表" --body "更新が必要"'),
 row('支線の変更を申請','困りごとと支線の修正を結びつけよう。','gh pr create --title "時刻表を更新" --body "Closes #1"'),
 row('申請を取り込む','本社で合流し、使用済みの支線の札を外そう。','gh pr merge --merge --delete-branch')],end:'本社の本線に修正が届きました。'}
];
