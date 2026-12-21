import { h } from './dom.js';
import { format, labels, rules } from '../systems/judge.js';

const adjustments = [
  ['aperture', '絞り（F値）', '距離と構図をそろえて撮り、背景の輪郭がどれだけくっきりするか見比べます。'],
  ['seconds', 'シャッター速度', '同じ動きを同じ位置から撮り、動きが止まるか流れるかを見比べます。'],
  ['iso', 'ISO感度', '同じ場面の暗い部分を拡大し、暗い部分のざらつきや細部を見比べます。'],
  ['ev', '露出補正', '光と構図をそろえて撮り、白や影の細部がどこまで残るか見比べます。'],
  ['mm', '焦点距離', '同じ立ち位置でズームを変え、背景の写り込む範囲を見比べます。'],
  ['light', '光の向き', '被写体とカメラを置いたまま光を横から当てるなどして、影の向きと長さを見比べます。'],
  ['framing', '構図', '被写体を中央と端寄りに置いて、余白と背景の入り方を見比べます。'],
];

export function fieldGuide(themeId, record) {
  const note = record.note?.trim();
  const photos = record.photos ?? [];
  if (!note && !photos.length) return null;

  const recorded = key => photos.some(photo => Number.isFinite(photo.values?.[key]));
  const preferred = adjustments.find(([key]) => Object.hasOwn(rules[themeId] ?? {}, key) && recorded(key))
    ?? adjustments.find(([key]) => recorded(key));
  const choice = h('select', { class: 'field__text' },
    h('option', { value: '' }, '変える項目を選ぶ'),
    adjustments.map(([key, label]) => h('option', { value: key }, label)));
  choice.value = preferred?.[0] ?? '';
  const result = h('div')
  const instruction = h('p', { class: 'field__hint', role: 'status' });

  function showChoice() {
    const key = choice.value;
    const hint = adjustments.find(([value]) => value === key)?.[2];
    const values = key in labels && photos.length > 0
      ? h('ol', { class: 'steps' }, photos.map((photo, index) =>
        h('li', {}, '前回の' + (index + 1) + '枚目 ・ ' + format(key, photo.values?.[key]))))
      : null;
    result.textContent = '';
    if (values) result.append(values);
    instruction.textContent = hint ?? '前回のメモを手がかりに、次の1枚で変える項目を選びます。';
  }

  choice.addEventListener('change', showChoice);
  showChoice();

  return h('details', { class: 'fold group' },
    h('summary', {}, '前回の記録を見て、次の1枚へ'),
    note && h('p', { class: 'log-note' }, h('strong', {}, '前回のメモ'), '　', note),
    h('label', { class: 'field field__label' }, '次に変える1点', choice),
    result, instruction);
}
