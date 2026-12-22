import { h } from './dom.js';
import { developSample } from './develop-sample.js';

const control = (name, onclick) => h('button', { type:'button', class:'btn btn--ghost', onclick }, name);
function markSelected(buttons, selected) {
  buttons.forEach((button,index) => {
    button.setAttribute('aria-pressed', String(index === selected));
    button.classList.toggle('btn--primary', index === selected);
    button.classList.toggle('btn--ghost', index !== selected);
  });
}

const topics = [
  { title:'空の白', x:72, y:15, answer:'雲の境目が見える',
    choices:['雲の境目が見える','空が一面同じ白になる'],
    detail:'加工後は明るい部分を抑え、雲の境目が見えるようにしています。すでに白飛びしたJPEGから細部を戻せるわけではありません。' },
  { title:'手前の影', x:13, y:73, answer:'木や草の形が見える',
    choices:['影が一面同じ黒になる','木や草の形が見える'],
    detail:'加工後は暗い部分を少し持ち上げ、木や草の形を見やすくしています。明るくしすぎると、夜や影の雰囲気が薄れることもあります。' },
];

export function compare() {
  const samples = developSample().map((src,index) => h('img', { src, alt:index ? '加工後の湖と山' : '加工前の湖と山' }));
  const own = [null,null];
  const generation = [0,0];
  const frame = h('div', { class:'split' });
  const marker = h('span', { style:'position:absolute;z-index:1;transform:translate(-50%,-50%);pointer-events:none;border:2px solid #fff;border-radius:50%;width:32px;height:32px;box-shadow:0 0 0 2px #151b19,0 0 18px #0b181b;display:grid;place-items:center;background:#20312c;color:white;font-weight:bold' });
  const line = h('i', { 'aria-hidden':'true' });
  const slider = h('input', { type:'range', min:0,max:100,value:50,'aria-label':'加工前の表示割合',
    oninput:() => renderFrame('split') });
  const rangeLabel = h('label', {}, '境界を動かす（左：加工前／右：加工後）', slider);
  const answer = h('select', { 'aria-label':'加工後に見える違い', class:'field__text' });
  const explanation = h('p', { role:'status', hidden:true });
  const question = h('p');
  const reveal = control('理由を読む', () => {
    explanation.hidden = false;
    explanation.textContent = (answer.value === topics[spot].answer ? 'その見方で合っています。' : '注目点をもう一度見比べてみましょう。') + topics[spot].detail;
  });
  const hotspot = topics.map(({ title }, index) => control((index+1)+' '+title, () => chooseSpot(index)));
  const exercise = h('div', {},
    h('div', { class:'tcard__actions', 'aria-label':'見本の注目点' }, hotspot),
    question, h('label', {}, '見え方を選ぶ', answer), reveal, explanation);
  const status = h('p', { role:'status' });
  const view = h('div', {});
  let spot = 0;
  let mode = 'sample';
  const modeButtons = ['境界で比較','加工前','加工後'].map((label,index) =>
    control(label, () => renderFrame(['split','before','after'][index])));
  const tabs = ['見本','自分のJPEG'].map((label,index) =>
    control(label, () => setMode(index ? 'own' : 'sample')));
  const inputs = ['加工前','加工後'].map((label,index) => h('label', {}, label,
    h('input', { type:'file', accept:'.jpg,.jpeg,image/jpeg', onchange:event => load(index, event.target) })));
  const files = h('div', { hidden:true }, inputs);
  const active = h('p', { class:'field__hint', 'aria-live':'polite' });
  view.append(h('div', { class:'tcard__actions' }, modeButtons), frame, rangeLabel, active);

  function renderFrame(kind = 'split') {
    const images = mode === 'sample' ? samples : own;
    if (!images.every(Boolean)) return;
    const cut = kind === 'before' ? 100 : kind === 'after' ? 0 : slider.value;
    frame.style.setProperty('--cut', cut + '%');
    line.hidden = kind !== 'split';
    const isSample = mode === 'sample';
    frame.replaceChildren(images[1], images[0], line, ...(isSample ? [marker] : []));
    markSelected(modeButtons, ['split','before','after'].indexOf(kind));
    active.textContent = kind === 'split' ? '境界で比較中（左：加工前／右：加工後）'
      : kind === 'before' ? '加工前を表示中' : '加工後を表示中';
  }

  function chooseSpot(index) {
    spot = index;
    const { title,x,y,choices } = topics[index];
    marker.style.left = x+'%';
    marker.style.top = y+'%';
    marker.textContent = String(index+1);
    markSelected(hotspot, index);
    question.textContent = title + 'を見比べると、加工後にはどんな変化がありますか？';
    answer.replaceChildren(h('option', { value:'' }, '違いを選ぶ'),
      ...choices.map(value => h('option', { value }, value)));
    reveal.disabled = true;
    explanation.hidden = true;
  }
  answer.onchange = () => { reveal.disabled = !answer.value; explanation.hidden = true; };

  function setMode(next) {
    mode = next;
    const isSample = mode === 'sample';
    markSelected(tabs, isSample ? 0 : 1);
    files.hidden = isSample;
    exercise.hidden = !isSample;
    view.hidden = !isSample && !own.every(Boolean);
    frame.replaceChildren();
    status.textContent = isSample ? '見本の風景。空と手前の影に注目してみましょう。'
      : own.every(Boolean)
        ? '写真全体を表示します。縦横比が違う場合は、境界と切替で余白や写る範囲も確認できます。'
        : '加工前と加工後のJPEGを1枚ずつ選んでください。';
    if (!view.hidden) renderFrame();
  }

  async function load(index, input) {
    const file = input.files[0];
    if (!file) return;
    const ticket = ++generation[index];
    const label = index ? '加工後' : '加工前';
    own[index] = null;
    setMode('own');
    status.textContent = label + 'を読み取り中です。';
    let url;
    try {
      const bytes = new Uint8Array(await file.slice(0,3).arrayBuffer());
      if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw Error('JPEG');
      if (ticket !== generation[index]) return;
      const img = h('img', { alt:label });
      url = URL.createObjectURL(file);
      img.src = url;
      await img.decode();
      if (ticket !== generation[index]) return;
      own[index] = img;
      if (mode === 'own') setMode('own');
    } catch {
      if (ticket === generation[index] && mode === 'own') status.textContent = label + 'を開けません。別のJPEGを選んでください。';
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (ticket === generation[index]) input.value = '';
    }
  }

  chooseSpot(0);
  setMode('sample');
  return h('section', { class:'group compare' },
    h('h2', {}, '加工前と加工後'),
    h('div', { class:'tcard__actions', 'aria-label':'比較する写真' }, tabs),
    status, files, view, exercise,
    h('p', { class:'field__hint' }, '写真とレシピの入力内容は画面内だけで使います。'),
    h('table', {}, h('caption', {}, '今回のレシピ'),
      h('tbody', {}, ['露出補正','ハイライト','シャドー','ホワイトバランス','ピクチャーコントロール','傾き・切り抜き'].map(name =>
        h('tr', {}, h('th', { scope:'row' }, name), h('td', {}, h('input', { 'aria-label':name, placeholder:'値・設定名' })))))));
}

