import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {days,methods,progress,scores,clockState} from '../../games/climbtrack/js/systems/guide.js';

const {params}=JSON.parse(readFileSync(new URL('../../games/climbtrack/data/parameters.json',import.meta.url)));
test('3日分のチェックリストと測定方法が全項目に過不足なく対応する',()=>{
  const ids=params.map(p=>p.id).sort();
  assert.equal(ids.length,45);
  assert.deepEqual(days.flatMap(day=>day.ids).sort(),ids);
  assert.deepEqual(Object.keys(methods).sort(),ids);
  for(const p of params){
    const m=methods[p.id];
    assert.ok(m.gear&&m.steps.length===2&&m.steps.every(Boolean));
    if(p.scale==='ordinal')assert.equal(m.gear,'登攀動画');
  }
  assert.equal(scores.length,4);
});
test('任意項目・片側・ゼロ・重複を区別し、旧記録だけから進捗を計算',()=>{
  const rows=[{param:'bodyweight_kg',value:55},{param:'side_plank_s',L:33},
    {param:'tech_edging',value:0},{param:'tech_edging',value:2},{param:'pullup_max',value:null}];
  const {state,total,count}=progress(params,rows);
  assert.equal(total,44);
  assert.equal(count,1);
  assert.equal(state.get('side_plank_s').label,'右が未測定');
  assert.equal(state.get('bodyweight_kg').done,true);
  assert.equal(progress(params,[...rows,{param:'side_plank_s',R:0}]).count,2);
  assert.equal(progress(params,params.map(p=>({param:p.id,L:1,R:1,value:1}))).count,44);
});
test('タイマーの上限、経過時間、休憩を除いた合計保持秒',()=>{
  assert.equal(clockState(95000,90).value,90);
  assert.equal(clockState(15000,15).phase,'終了');
  assert.equal(clockState(12300).value,12.3);
  assert.deepEqual(clockState(7000,'repeat'),{phase:'休み',remaining:3,value:7});
  assert.equal(clockState(9999,'repeat').value,7);
  assert.deepEqual(clockState(10000,'repeat'),{phase:'保持',remaining:7,value:7});
  assert.equal(clockState(23500,'repeat').value,17.5);
});
