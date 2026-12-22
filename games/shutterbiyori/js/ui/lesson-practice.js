import { h } from './dom.js';
import { developSample } from './develop-sample.js';

export const focus = [
  '同じ番号の原版とJPEGをそろえる',
  '原版を残し、練習用コピーを開く',
  '雲と日陰の模様を残す',
  '白い部分と風景の色を見比べる',
  '水平を直し、主役の余白を残す',
  '同じ位置で加工前後を比べる',
];

const pick = (text, onclick) => h('button', {type:'button',class:'btn btn--ghost btn--small practice-choice',onclick}, text);

let example;
function landscape() {
  example ??= developSample();
  return example[1];
}

function fileCard(title, detail) {
  return h('div', {class:'edit-file'}, h('strong',{},title), h('span',{},detail));
}

function filesExercise(id) {
  const isCopy = id === '0';
  const photo = h('img', {class:'edit-practice__image', src:landscape(), alt:'コピー練習用の山と湖の風景'});
  const source = h('div', {class:'edit-files'},
    fileCard('DSC_0142.NEF', isCopy ? 'SDカードの原版' : '撮影フォルダーの原版'),
    fileCard('DSC_0142.JPG', '同じ番号のJPEG'));
  const status = h('p', {role:'status', class:'edit-result'}, '操作を選ぶと、原版と保存先を確認できます。');
  const outcome = h('div', {class:'edit-files'});
  const buttons = h('div', {class:'tcard__actions'},
    pick(isCopy ? 'NEFとJPEGをコピー' : '練習用コピーを開く', event => {
      selectChoice(buttons,event.currentTarget);
      outcome.replaceChildren(fileCard(isCopy ? 'PCの撮影フォルダー' : '練習 / DSC_0142.NEF',
        isCopy ? '2ファイルを照合' : 'NX Studioの［調整］で開く'));
      status.textContent = isCopy
        ? 'コピー先でNEFとJPEGが同じ番号か、件数とサイズがそろうか確認します。SDの原版はそのままです。'
        : '練習用コピーを開きました。加工の前に、比較用の「前.jpg」を別名で残します。';
    }),
    pick(isCopy ? 'JPEGだけコピー' : '撮影フォルダーの原版を開く', event => {
      selectChoice(buttons,event.currentTarget);
      outcome.replaceChildren(fileCard(isCopy ? 'PCの撮影フォルダー' : '撮影フォルダー / DSC_0142.NEF',
        isCopy ? 'JPEG 1ファイルのみ' : '練習用に分けていない'));
      status.textContent = isCopy
        ? '閲覧用JPEGはありますが、色や明るさを調整する原版NEFが不足しています。'
        : '練習は別フォルダーのコピーから始めると、元のファイルと書き出した画像を区別しやすくなります。';
    }));
  return [photo, source, buttons, outcome, status];
}

function selectChoice(group, selected) {
  for (const button of group.querySelectorAll('button')) {
    const active = button === selected;
    button.classList.toggle('btn--primary', active);
    button.classList.toggle('btn--ghost', !active);
    button.setAttribute('aria-pressed', String(active));
  }
}

const editorControls = {
  '2': [
    ['元の写り','', '空と手前の影の模様を見ます。'],
    ['全体を明るく','brightness(1.34)', '影は見やすくなりますが、明るい雲の境目は薄くなります。'],
    ['雲と影を整える','', '空の白さを抑え、暗い岸辺の木や草の形を残しました。'],
  ],
  '3': [
    ['撮影時の色','sepia(.42) saturate(1.15)', '白い雪が暖かく見えます。夕方らしさを残したいときの候補です。'],
    ['白を基準に','none', '雪の白を基準にし、空や湖の色が自然に見えるか確かめます。'],
    ['色を鮮やかに','saturate(1.65)', '湖の青緑が強くなります。白の見え方や影も見比べます。'],
  ],
  '4': [
    ['傾いた状態','rotate(5deg) scale(1.13)', '対岸の水際を目印に、左右の高さを見ます。'],
    ['水平を取る','none', '水際の傾きを整えました。主役が端で切れていないか確認します。'],
    ['余白を切る','scale(1.24) translateX(-3%)', '手前の余白を減らしました。山や水面を窮屈にしない範囲を探します。'],
  ],
};

function imageExercise(id) {
  const image = h('img', {class:'edit-practice__image', alt:'雪山と湖の比較見本'});
  const status = h('p', {role:'status', class:'edit-result'});
  const buttons = h('div', {class:'tcard__actions'});
  function apply(index) {
    const [,effect,observation] = editorControls[id][index];
    landscape();
    image.src = id === '2' ? example[index === 2 ? 1 : 0] : example[1];
    image.style.filter = id === '4' ? '' : effect;
    image.style.transform = id === '4' ? effect : '';
    selectChoice(buttons, buttons.children[index]);
    status.textContent = observation;
  }
  buttons.append(...editorControls[id].map(([label], index) => pick(label, () => apply(index))));
  apply(0);
  return [h('div', {class:'edit-viewport'}, image, id === '4' && h('span',{class:'edit-level','aria-hidden':'true'})), buttons, status];
}

export function lessonPractice(id) {
  return h('section', {class:'group edit-practice'},
    h('h2', {}, '見本で試す'),
    Number(id) < 2 ? filesExercise(id) : imageExercise(id));
}

export function lessonCover() {
  return h('img', {class:'edit-practice__image', src:landscape(), alt:'加工の講座で使う雪山と湖の見本'});
}
