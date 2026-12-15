import test from 'node:test';
import assert from 'node:assert/strict';
import {records,metrics,monday,historyOf} from '../../games/climbtrack/js/systems/posts.js';
import {createMemoryDB} from '../../games/climbtrack/js/core/db.js';

const session={id:'s',gym:'A',date:'2026-12-13'};
const values={name:'青',grade:'3級',angle:'垂壁',tries:3,result:'project',causes:['足切れ']};
const video={id:'v',blob:new Blob(['sample'])};
const initial=records(session,[],values,undefined,video);
const again=(changes={})=>records(session,[initial.problems],{...values,...changes});

test('投稿・動画・編集を保存し直しても対応関係を維持',async()=>{
  const db=createMemoryDB();
  await db.saveRecords(initial);
  const old=await db.get('posts',initial.posts.id);
  const edit=records(session,[initial.problems],{...values,result:'flash'},old);
  await db.saveRecords(edit);
  const post=await db.get('posts',old.id);
  assert.equal(post.gradeN,8);
  assert.equal(post.tries,1);
  assert.deepEqual(post.causes,[]);
  assert.equal(await (await db.get('videos',post.videoId)).blob.text(),'sample');
  assert.equal(await db.count('posts'),1);
});
test('保存失敗時は一部だけ残さない',async()=>{
  const db=createMemoryDB();
  await assert.rejects(db.saveRecords({...initial,videos:{id:'bad',blob:()=>{}}}));
  assert.equal(await db.count('posts'),0);
});
test('課題の区別と無記名',()=>{
  assert.equal(again().posts.problemId,initial.posts.problemId);
  assert.notEqual(again({angle:'ルーフ'}).posts.problemId,initial.posts.problemId);
  assert.notEqual(again({name:''}).posts.problemId,again({name:''}).posts.problemId);
  assert.throws(()=>again({tries:0}));
});
test('日曜から月曜、年越し',()=>{
  assert.equal(monday('2027-01-03'),'2026-12-28');
  assert.equal(monday('2027-01-04'),'2027-01-04');
});
test('完登率は課題単位、週の本数は完登投稿単位、履歴はセッション単位',()=>{
  const a={...initial.posts,date:session.date,createdAt:'1'};
  const b={...a,date:'2026-12-14',createdAt:'2',sessionId:'t',result:'flash'};
  const posts=[b,a,a,b,{...a,problemId:'other'}];
  const {weeks,rates}=metrics(posts);
  assert.equal(weeks.get(b.date).get(a.grade),2);
  assert.equal(rates.get(a.grade).sent.size,1);
  assert.equal(rates.get(a.grade).all.size,2);
  assert.equal(historyOf(posts,a.problemId).first,2);
});

test('セッションなし・不正日付の投稿は週別だけ除外し、正常な週と完登率を残す', () => {
  const p = {...initial.posts, result:'send'};
  const {weeks,rates} = metrics([p, {...p,date:'2026-02-30'},
    {...p,problemId:'b',date:'2026-12-15',result:'project'}]);
  assert.deepEqual([...weeks.keys()], ['2026-12-14']);
  assert.equal(weeks.get('2026-12-14').size, 0);
  assert.equal(rates.get(p.grade).all.size, 2);
  assert.equal(rates.get(p.grade).sent.size, 1);
  assert.equal(metrics([p]).weeks.size, 0);
});

test('作成時刻が欠けた投稿も詳細から削除できるよう履歴を返す',()=>{
  const rows=historyOf([{problemId:'q',createdAt:'2026-12-02'},{problemId:'q',date:'2026-12-01'}],'q').rows;
  assert.equal(rows[0].date,'2026-12-01');
});
