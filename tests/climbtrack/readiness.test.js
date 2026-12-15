import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readiness,breakdown,daysAgo,load} from '../../games/climbtrack/js/systems/readiness.js';
import {createMemoryDB,upgradeSteps} from '../../games/climbtrack/js/core/db.js';
import {exportBackup,parseBackup,applyBackup} from '../../games/climbtrack/js/core/backup.js';

const rules=JSON.parse(readFileSync(new URL('../../games/climbtrack/data/rules.json',import.meta.url)));
const on='2026-12-18';
const day=n=>daysAgo(on,n);
const check=(data={},date=on)=>readiness(date,{sessions:[],wellness:[],pain:[],...data},rules);
const pain=(id,score,kind)=>({id,items:[{site:'指',score,kind}]});

test('Python test_readiness の4例と前日の扱い',()=>{
  const data={pain:[pain(day(4),4,'鈍'),pain(day(2),1,'しびれ')],wellness:[{id:on,sleep:5,fatigue:8}]};
  assert.equal(check(data,day(7)).level,'緑');
  assert.equal(check(data,day(4)).level,'赤');
  assert.equal(check(data,day(3)).level,'赤');
  assert.equal(check(data,day(2)).medical,true);
  assert.equal(check(data).level,'黄');
});
test('体調は最新、痛みは両日。境界と赤の優先',()=>{
  const wellness=[{id:day(1),sleep:4},{id:on,sleep:6,fatigue:6}];
  assert.equal(check({wellness}).level,'緑');
  assert.equal(check({wellness:[{id:on,fatigue:7}]}).level,'黄');
  for(const score of [1,3]) assert.equal(check({pain:[pain(on,score,'鈍')]}).level,'黄');
  for(const kind of rules.medical)
    assert.equal(check({pain:[pain(on,1,'鈍'),pain(day(1),0,kind)]}).level,'赤');
});
test('前日までの連登・21日以降の負荷比・休みと重複',()=>{
  const sessions=[1,1,2,3].map(n=>({date:day(n),minutes:60,rpe:5}));
  assert.equal(load(sessions[0]),300);
  assert.equal(check({sessions}).streak,3);
  sessions[3].intensity='休';
  assert.equal(check({sessions}).level,'緑');
  sessions.push({date:day(20)});
  assert.equal(check({sessions}).ratio,null);
  sessions.push({date:day(21)},{date:on,rpe:10,minutes:90});
  assert.equal(check({sessions}).ratio,4);
  assert.equal(check({sessions}).level,'黄');
});
test('Python test_steep_share と同じ15/18、原因は選択ごと',()=>{
  const b=breakdown([{angle:'強傾斜',tries:9,causes:['足切れ']},{angle:'ルーフ',tries:6,causes:['足切れ','その他']},{angle:'垂壁',tries:3}]);
  assert.equal(b.steep/b.total,15/18);
  assert.deepEqual(b.causes,[['足切れ',2],['その他',1]]);
});
test('v1に2つの保存先を追加し、体調・痛みを復元',async()=>{
  assert.deepEqual(upgradeSteps(1,2).map(s=>s.name),['wellness','pain']);
  const db=createMemoryDB(), copy=createMemoryDB();
  const row=pain(on,3,'鈍');
  await db.saveRecords({wellness:{id:on,sleep:7},pain:row});
  await applyBackup(copy,parseBackup(await exportBackup(db,{})));
  assert.deepEqual(await copy.get('pain',on),row);
  assert.equal((await copy.get('wellness',on)).sleep,7);
});
