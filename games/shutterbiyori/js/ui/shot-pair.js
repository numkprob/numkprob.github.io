import { h } from './dom.js';
import { format, labels } from '../systems/judge.js';

export async function decodeShots(files) {
  const shots = [];
  for (const [index, file] of files.entries()) {
    const url = URL.createObjectURL(file);
    try {
      const img = h('img', {
        alt: (index + 1) + '枚目の写真',
        style: 'display:block;width:100%;height:100%;object-fit:contain',
      });
      img.src = url;
      await img.decode();
      shots.push(img);
    } catch {
      throw new Error((index + 1) + '枚目のJPEGを表示できません。');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return shots;
}

const button = (text, onclick) => h('button', {
  type: 'button', class: 'btn btn--ghost btn--small', onclick,
}, text);

export function shotPair(shots, photos, openMemo) {
  if (shots.length < 2) return h('p', { class: 'field__hint' }, '写りを比べるときは、JPEGを2枚以上まとめて選んでください。');

  const choices = shots.map((_, index) => (index + 1) + '枚目');
  const pick = label => h('select', { 'aria-label': label, class: 'field__text' },
    choices.map((text, index) => h('option', { value: String(index) }, text)));
  const a = pick('写真A');
  const b = pick('写真B');
  a.value = '0';
  b.value = '1';
  const frame = h('div');
  const settings = h('div');
  let pair = [0, 1];
  let switched = false;
  let shown = 0;

  const side = button('横並び', () => { switched = false; render(); });
  const single = button('同じ位置で切替', () => { switched = true; render(); });
  const flip = button('表示を切替', () => { shown = 1 - shown; render(); });
  const announcement = h('p', { class: 'field__hint', 'aria-live': 'polite' });

  function render() {
    side.setAttribute('aria-pressed', String(!switched));
    single.setAttribute('aria-pressed', String(switched));
    flip.hidden = !switched;
    frame.style.display = 'grid';
    frame.style.gap = '8px';
    frame.style.gridTemplateColumns = switched ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))';
    frame.replaceChildren(...(switched ? [shown] : [0, 1]).map(position => {
      const index = pair[position];
      return h('div', {},
        h('strong', {}, (position === 0 ? 'A · ' : 'B · ') + choices[index]),
        h('div', { style: 'height:clamp(96px, 35vw, 260px);background:#242321' }, shots[index]));
    }));
    announcement.textContent = switched
      ? (shown === 0 ? 'A · ' : 'B · ') + choices[pair[shown]] + 'を表示中'
      : '';
    const [first, second] = pair.map(index => photos[index].values);
    const rows = Object.entries(labels).flatMap(([key, name]) => {
      const x = first[key], y = second[key];
      if (!Number.isFinite(x) && !Number.isFinite(y)) return [];
      const difference = !Number.isFinite(x) || !Number.isFinite(y) ? '差は不明' : x === y ? '同じ' : '異なる';
      return [h('tr', {class:difference === '異なる' ? 'changed' : ''},
        h('th', {scope:'row'}, name),
        h('td', {}, format(key, x)), h('td', {}, format(key, y)))];
    });
    settings.replaceChildren(h('table', {class:'pair-values','aria-label':'選んだ写真の設定比較'},
      h('thead', {}, h('tr', {}, h('th', {scope:'col'}, '撮影設定'),
        ...pair.map((v,i)=>h('th', {scope:'col'}, (i?'B · ':'A · ')+choices[v])))),
      h('tbody', {}, rows)));
  }

  function select(position) {
    const next = Number(position ? b.value : a.value);
    const other = 1 - position;
    if (next === pair[other]) pair[other] = pair[position];
    pair[position] = next;
    a.value = String(pair[0]);
    b.value = String(pair[1]);
    render();
  }

  a.addEventListener('change', () => select(0));
  b.addEventListener('change', () => select(1));
  render();

  return h('section', { class: 'group', 'aria-label': '撮影した2枚の比較' },
    h('h3', { class: 'sub' }, '2枚の写りと設定を比べる'),
    h('p', { class: 'field__hint' }, '撮影時に選んだ順の番号です。構図やブレの違いを見比べ、気づきをメモに残せます。'),
    h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px' },
      h('label', {}, '写真A', a), h('label', {}, '写真B', b)),
    h('div', { class: 'tcard__actions' }, side, single, flip),
    announcement, frame, settings, button('撮影メモの入力欄へ ↓', openMemo));
}
