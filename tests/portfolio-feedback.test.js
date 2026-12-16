import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quickReadings } from '../games/tongtian/js/systems/quick.js';
import { makeQuestion } from '../games/tongtian/js/systems/quiz.js';
import { checks } from '../games/branchline/js/ui/incidents.js';
import { reflection } from '../games/climbtrack/js/systems/reflection.js';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const data = path => JSON.parse(read('games/'+path));

test('4作品の入口と各作品のソースへのリンクが対になり、お題の件数が一致する',()=>{
  const html=read('index.html');
  for (const id of ['tongtian','branchline','shutterbiyori','climbtrack']) {
    assert.ok(html.includes('href="games/'+id+'/"'));
    assert.ok(html.includes('href="https://github.com/numkprob/numkprob.github.io/tree/main/games/'+id+'"'));
  }
  assert.ok(html.includes('お題'+data('shutterbiyori/data/themes.json').themes.length+'題'));
});

test('ピンイン自主練習は既習の読みから重複なく最大3問。記録は変更しない',()=>{
  const words=data('tongtian/data/floor1/vocab.json').slice(0,8);
  const items=new Map(words.map(w=>[w.id,w]));
  const state={srs:{missing:{reading:{}},[words[7].id]:{meaning:{}}}};
  assert.deepEqual(quickReadings(state,items),[]);
  for (let i=0;i<5;i++) {
    state.srs[words[i].id]={reading:{stage:1}};
    const before=structuredClone(state);
    const queue=quickReadings(state,items,()=>0.25);
    assert.equal(new Set(queue.map(q=>q.itemId)).size,Math.min(i+1,3));
    for (const {itemId,skill} of queue) {
      assert.equal(skill,'reading');
      assert.ok(state.srs[itemId].reading);
      assert.ok(makeQuestion(items.get(itemId),skill,{learned:words,all:words}).choices.length>1);
    }
    assert.deepEqual(state,before);
  }
});

test('事故対応の全問に、変更を加えない確認コマンドがある',()=>{
  const incidents=data('branchline/data/incidents.json').incidents;
  assert.deepEqual(Object.keys(checks).sort(),incidents.map(i=>i.id).sort());
  for (const cmd of Object.values(checks))
    assert.match(cmd,/^(git (log|status|reflog|diff|ls-files|branch)|gh pr checks)( [-.a-zA-Z0-9=]+)*$/);
});

test('次回の着眼点は直近10件の未完だけを集計し、原因が同数なら最新を優先',()=>{
  const posts=Array.from({length:11},(_,i)=>({date:'2026-11-'+String(i+1).padStart(2,'0'),
    result:'project',tries:1,causes:[i%2?'指で保持できない':'足切れ']}));
  const send={...posts[10],date:'2026-12-01',result:'send'};
  assert.equal(reflection([send,{result:'project',causes:[]}]),null);
  const result=reflection([...posts,send]);
  assert.equal(result.total,10);
  assert.equal(result.count,5);
  assert.equal(result.post,posts[10]);
  assert.match(result.question,/足/);
  assert.match(reflection([{...posts[0],causes:['ボディテンション不足']}]).question,/腰/);
});
