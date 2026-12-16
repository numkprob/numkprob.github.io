import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {plan} from '../../games/climbtrack/js/systems/planner.js';
const load=name=>JSON.parse(readFileSync(new URL('../../games/climbtrack/data/'+name+'.json',import.meta.url)));
const options={params:load('parameters').params,cfg:load('planner'),rules:load('rules')};
const date='2030-01-06';
const data={sessions:[{date,id:1}],wellness:[{id:date,sleep:8}],pain:[],goals:[],
  measurements:[{date,id:'a',param:'finger_half',L:41},{date,id:'b',param:'pullup_max',value:10}],
  posts:Array.from({length:6},(_,i)=>({sessionId:1,problemId:i,grade:'4級',angle:i<3?'強傾斜':'垂壁',
    result:i<2?'project':'send',causes:i<2?['足切れ']:[]}))};
const run=(changes={},history)=>plan(date,{...data,...changes},options,history);
test('Python 参照例と11領域、指負荷、懸垂の偶数丸めが一致',()=>{
  const p=run({pain:[{id:date,items:[{site:'指',score:1}]}]},{first:date,last:date,rpe:7});
  assert.deepEqual(p.rows.map(a=>+a.score.toFixed(4)),[2.1,.6,.4,.4,.4,.4,.4,.3,.3,.2,.2]);
  assert.equal(p.rows[0].id,'steep_technique');
  assert.equal(p.dose.pct,.54);
  assert.equal(p.loads[0].kg.toFixed(1),'22.1');
  assert.match(p.pull,/6回 × 4/);
  assert.equal(p.frequency,0);
});
test('月曜開始、4週目と疲労・負荷急増で回復週',()=>{
  const p=run();
  assert.equal(p.start,'2030-01-07');
  assert.equal(p.days.length,7);
  assert.equal(p.frequency,1);
  assert.deepEqual(p.days.map(d=>d.minutes),[120,60,90,0,120,90,15]);
  assert.equal(run({sessions:[...data.sessions,{date:'2029-12-17'}]}).days[4].level,'中');
  assert.ok(run({wellness:[{id:date,fatigue:8}]}).recovery.length);
  assert.ok(run({sessions:[{date:'2029-12-01'},{date:'2030-01-05',minutes:60,rpe:5}]}).recovery.includes('負荷の急増'));
});
test('痛み係数・赤判定・未記録・同一課題を重複集計しない',()=>{
  const p=run({pain:[{id:date,items:[{site:'肩',score:5}]}]});
  assert.ok(p.days.every(d=>d.level==='休'));
  assert.equal(p.rows.find(a=>a.id==='pulling').pain,.3);
  assert.equal(run({posts:[],measurements:[],wellness:[]}).evidence,false);
  assert.equal(run({posts:[...data.posts,data.posts[0]]}).rows[0].n,3);
});
