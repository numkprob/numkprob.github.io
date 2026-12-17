import { readPhotos } from '../../games/shutterbiyori/js/ui/log.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readExif } from '../../games/shutterbiyori/js/systems/exif.js';
import { judge, rules } from '../../games/shutterbiyori/js/systems/judge.js';
import { unlockCards, dueCards, choices, answerCard } from '../../games/shutterbiyori/js/systems/cards.js';
import { setDone, setNote } from '../../games/shutterbiyori/js/systems/records.js';
import { createNewSave, store } from '../../games/shutterbiyori/js/core/state.js';

const read = name => JSON.parse(readFileSync(new URL('../../games/shutterbiyori/data/' + name + '.json', import.meta.url)));
const { cards } = read('glossary');
const { themes } = read('themes');
const { features } = read('features');

// APP0、別のAPP1、EXIF。GPSと日時には範囲外の参照を置き、追跡しないことを調べる。
function sample(le) {
  const b = new Uint8Array(220);
  b.set([255,216,255,224,0,2,255,225,0,4,0,0,255,225,0,204,69,120,105,102,0,0]);
  const v = new DataView(b.buffer, 22);
  const short = (p,n) => v.setUint16(p,n,le);
  const long = (p,n) => v.setUint32(p,n,le);
  function entry(p,tag,type,n) {
    short(p,tag); short(p+2,type); long(p+4,1);
    if (type === 3) short(p+8,n);
    else long(p+8,n);
  }
  short(0,le ? 0x4949 : 0x4d4d); short(2,42); long(4,8);
  short(8,2); entry(10,0x8825,4,0xffffffff); entry(22,0x8769,4,38);
  short(38,7);
  entry(40,0x829a,5,130); entry(52,0x829d,5,138); entry(64,0x8822,3,3);
  entry(76,0x8827,3,400); entry(88,0x9204,10,146); entry(100,0x920a,5,154);
  entry(112,0x9003,2,0xffffffff);
  [1,1000,63,10,-1,1,50,1].forEach((n,i) => long(130+i*4,n));
  b.set([255,217],218);
  return b;
}

test('JPEGの両バイト順で撮影設定だけを取得し、切れた画像は安全に扱う', () => {
  for (const le of [false,true]) {
    const b = sample(le);
    assert.deepEqual(readExif(b.buffer), { seconds:0.001, aperture:6.3, program:3, iso:400, ev:-1, mm:50 });
    for (let i=0; i<218; i++) assert.deepEqual(readExif(b.slice(0,i).buffer), {});
    b.fill(0,156,160);
    assert.equal(readExif(b.buffer).seconds, undefined);
    b.fill(255,26,30);
    assert.deepEqual(readExif(b.buffer), {});
  }
  assert.deepEqual(readExif(Uint8Array.of(255,216,255,217).buffer), {});
});

test('全お題に判定方針があり、違い・不明・目視を区別する', () => {
  assert.deepEqual(Object.keys(rules), themes.map(t => t.id));
  const values = readExif(sample(true).buffer);
  for (const id of ['t01','t02','t04','t05','t10','t13','t14']) assert.equal(judge(id,values).status,'設定が一致');
  assert.equal(judge('t03',values).status,'設定に違いあり');
  assert.equal(judge('t08',{program:4,seconds:1/1000}).status,'設定が一致');
  assert.equal(judge('t08',{program:4,seconds:1/500}).status,'設定に違いあり');
  assert.equal(judge('t09',{program:4,seconds:1/15}).status,'設定が一致');
  assert.equal(judge('t01',{mm:50}).status,'情報不足');
  for (const id of ['t06','t07','t11','t12']) assert.equal(judge(id,values).status,'目で確認');
});

test('全用語の参照先・選択肢・全お題との対応', () => {
  assert.equal(new Set(cards.map(c => c.id)).size, cards.length);
  for (const card of cards) {
    assert.ok(features.some(f => f.id === card.feature));
    assert.ok(card.themes.every(id => themes.some(t => t.id === id)));
    const options = choices(card,cards);
    assert.equal(new Set(options.map(c => c.answer)).size,4);
    assert.ok(options.includes(card));
  }
  assert.ok(themes.every(t => cards.some(c => c.themes.includes(t.id))));
});

test('旧記録から復習を開始し、再読込・印の変更後も回答履歴と判定を保つ', () => {
  const state = createNewSave();
  setDone(state,'t08',true);
  setNote(state,'t08','練習');
  state.lessons[2] = {done:true,at:1};
  unlockCards(state,cards,100);
  const [card] = dueCards(state,cards,100);
  answerCard(state,card.id,true,4000,101);
  const due = state.glossary[card.id].due;
  assert.ok(due > 101);
  assert.ok(!dueCards(state,cards,102).includes(card));
  state.themes.t08.photos = [{values:{seconds:0.001, program:4},status:'設定が一致'}];
  setDone(state,'t08',false);
  unlockCards(state,cards,200);
  const saved = store.importText(store.exportText(state));
  assert.deepEqual(saved.themes,state.themes);
  assert.deepEqual(saved.lessons,state.lessons);
  assert.deepEqual(saved.glossary,state.glossary);
  assert.ok(dueCards(saved,cards,due).includes(card));
});

test('応用の固定感度・夜景・動きと春の補正を1枚ずつ確認する', () => {
  assert.equal(judge('t17', {program:1, aperture:8, iso:400}).status, '設定が一致');
  assert.equal(judge('t18', {program:1, aperture:8, seconds:1/60}).status, '設定に違いあり');
  assert.equal(judge('t19', {program:4, seconds:1/125}).status, '設定が一致');
  assert.equal(judge('t25', {program:3, mm:50}).status, '情報不足');
});

test('比較用の3枚を順に判定し、設定と判定だけを復元する', async () => {
  const files = [63, 110, 220].map(n => {
    const bytes = sample(true);
    new DataView(bytes.buffer).setUint32(160, n, true);
    return new File([bytes], 'private.jpg');
  });
  const photos = await readPhotos('t02', files);
  assert.deepEqual(photos.map(p => p.values.aperture), [6.3, 11, 22]);
  assert.ok(photos.every(p => p.status === '設定が一致'));
  assert.ok(!JSON.stringify(photos).includes('private'));
  const state = createNewSave();
  state.themes.t02 = { photos };
  setNote(state, 't02', '比較');
  setDone(state, 't02', true);
  assert.deepEqual(store.importText(store.exportText(state)).themes, state.themes);
  await assert.rejects(readPhotos('t02', [files[0], new Blob([])]), /2枚目/);
});
