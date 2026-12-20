import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync(new URL('../games/solo/marunomi-slime.html',import.meta.url),'utf8');
function section(a,b){
  const start=src.indexOf(a),end=src.indexOf(b,start);
  assert.ok(start>=0&&end>start);
  return src.slice(start,end);
}
function setup(){
  const ctx=vm.createContext({state:{mass:48,coins:0,treats:0,counts:Array(18).fill(2)},x:1,y:2,r:1,W:390,topY:50,unit:50,
    food:null,reduce:true,level:()=>5,unlockedRoom:()=>2,has:()=>false,foods:Array.from({length:18},(_,i)=>({growth:i+1})),
    growth:f=>f.growth,reward:()=>1,pullPeriod:()=>1});
  for(const name of ['burst','floatText','record','scatter','sound','say','discovery','save','hud'])ctx[name]=()=>{};
  vm.runInContext(section('function craving(','function hud(')+section('function finish(){','function updateFood('),ctx);
  return ctx;
}
test('温室から好物が出現。選択可能な5種類と3道具を巡り、未解放品を要求しない',()=>{
  const c=setup();
  assert.equal(c.craving(4,0),null);
  for(let top=5;top<=17;top++){
    const choices=Array.from({length:15},(_,i)=>c.craving(top,i));
    assert.equal(new Set(choices.map(v=>v.index)).size,5);
    assert.ok(choices.every(v=>v.index>=0&&v.index<top));
    assert.equal(new Set(choices.map(v=>v.toy)).size,3);
  }
});
test('道具の一致は食事ごとに一度。復帰後も有効、3回目に追加報酬、通常食は変えない',()=>{
  const c=setup(),s=c.state;
  for(let i=0;i<3;i++){
    s.meal={index:c.treatTarget().index};
    assert.equal(c.petMeal((i+1)%3),false);
    assert.equal(c.petMeal(i),true);
    s.meal=JSON.parse(JSON.stringify(s.meal));
    assert.equal(c.petMeal(i),false);
    c.finish();
  }
  assert.equal(s.mass,72); assert.equal(s.treats,3); assert.equal(s.coins,24);
  s.meal={index:5};assert.equal(c.petMeal(0),false);c.finish();
  assert.equal(s.mass,78);assert.equal(s.treats,3);
});
