import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {snapshot} from '../../games/climbtrack/js/ui/overview.js';

test('7日間の境界・再挑戦・同日複数ジム・フラッシュを区別',()=>{
 const date='2027-01-03';
 const attempt=(date,problemId,result,tries)=>({date,problemId,result,tries});
 const log=snapshot([
  attempt('2026-12-27','old','flash',1),
  attempt('2026-12-28','a','project',3),
  attempt(date,'a','send',2),attempt(date,'b','flash',1),
  attempt(date,'a','send',1),attempt(date,'c','project',4),
  attempt('2027-01-04','future','send',2)
 ],date);
 assert.deepEqual(log.week.map(d=>d.tries),[3,0,0,0,0,0,8]);
 assert.equal(log.days,2);
 assert.equal(log.sent,2);
 assert.equal(log.projects,3);
 assert.equal(log.tries,11);
 assert.equal(snapshot([],date).tries,0);
});
test('新しい表示部品をオフライン用ファイルに含める',()=>{
 const folder=new URL('../../games/climbtrack/',import.meta.url);
 const sw=readFileSync(new URL('sw.js',folder),'utf8');
 for(const name of ['icons/ascent.svg','css/training.css','js/ui/overview.js']){
   assert.ok(sw.includes("'"+name+"'"));
   assert.ok(existsSync(new URL(name,folder)));
 }
});
