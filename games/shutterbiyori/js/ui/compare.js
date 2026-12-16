import { h } from './dom.js';

export function compare() {
  const images = ['加工前', '加工後'].map(alt => h('img', { alt }));
  const frame = h('div', { class: 'split' }, images[1], images[0], h('i'));
  const slider = h('input', { type: 'range', min: 0, max: 100, value: 50,
    'aria-label': '加工前の表示割合', oninput: () => frame.style.setProperty('--cut', slider.value + '%') });
  const view = h('div', { hidden: true }, frame, slider);
  const status = h('p', { role: 'status' });
  const ready = [false, false];
  function refresh() {
    view.hidden = !ready.every(Boolean);
    status.textContent = view.hidden ? '前後の JPEG を1枚ずつ選んでください。' :
      '左が加工前、右が加工後。下のつまみで境目を動かせます。';
  }
  refresh();
  const inputs = images.map((img, index) => h('label', {}, img.alt,
    h('input', { type: 'file', accept: 'image/jpeg', onchange: async event => {
      const file = event.target.files[0];
      ready[index] = false;
      refresh();
      if (!file) return;
      const url = URL.createObjectURL(file);
      img.src = url;
      try {
        await img.decode();
        if (img.src === url) {
          ready[index] = true;
          refresh();
        }
      } catch {
        if (img.src === url) status.textContent = img.alt + 'を開けません。別の JPEG を選んでください。';
      } finally {
        URL.revokeObjectURL(url);
      }
    } })));
  return h('section', { class: 'group compare' },
    h('h2', {}, '加工前と加工後'), '写真と下の記入内容は送信・保存されません。画面を離れると消えます。',
    inputs, status, view,
    h('table', {}, h('caption', {}, '今回のレシピ'),
      h('tbody', {}, ['露出補正','ハイライト','シャドー','ホワイトバランス','ピクチャーコントロール','傾き・切り抜き'].map(name =>
        h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, h('input', { 'aria-label': name, placeholder: '値・設定名' })))))));
}
