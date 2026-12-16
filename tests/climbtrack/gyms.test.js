import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {distance,directory,candidates} from '../../games/climbtrack/js/systems/gyms.js';
import {createMemoryDB,upgradeSteps} from '../../games/climbtrack/js/core/db.js';
import {parseBackup,exportBackup,applyBackup} from '../../games/climbtrack/js/core/backup.js';

const {gyms}=JSON.parse(readFileSync(new URL('../../games/climbtrack/data/gyms.json',import.meta.url)));
const position={lat:35.6998,lon:139.768};
test('東村山店を略称で検索でき、店舗付近では最初に出る',()=>{
  const name='Boulder Park Base Camp 東村山';
  for(const query of ['basecamp東村山','ベースキャンプ東村山','ベーキャン東村山','東村山市']){
    assert.equal(candidates(gyms,query)[0]?.name,name);
  }
  const [first]=candidates(gyms,'',{lat:35.7625,lon:139.4666});
  assert.equal(first.name,name);
  assert.ok(first.meters<10);
});
test('緯度と経度から距離を計算し、登録施設の近い5件を返す',()=>{
  assert.equal(distance(position,position),0);
  assert.ok(Math.abs(distance({lat:0,lon:140},{lat:0,lon:141})-111195)<1);
  assert.equal(new Set(gyms.map(g=>g.name)).size,gyms.length);
  assert.ok(gyms.every(g=>g.address&&Number.isFinite(distance(position,g))));
  const near=candidates(gyms,'',position);
  assert.equal(near.length,5);
  assert.equal(near[0].name,'B-PUMP TOKYO');
  assert.ok(near[0].meters<15);
  assert.ok(near.every((g,i)=>!i||near[i-1].meters<=g.meters));
});
test('地域、全角、旧名、過去の略称、訪問日数、お気に入り',()=>{
  const list=directory(gyms,['01','01','02'].map(date=>({date,gym:'略称'})),[{id:'新規'}]);
  assert.equal(candidates(list,'ＢＰＵＭＰ').length,2);
  assert.ok(candidates(list,'新宿区').length);
  assert.ok(candidates(list,'twall').some(g=>g.name.includes('江戸川橋')));
  assert.deepEqual(candidates(list).map(g=>[g.name,g.visits]),[['新規',0],['略称',2]]);
  assert.equal(candidates(list,'略称',position).length,0);
});
test('手入力の施設だけ座標を保存し、旧版のバックアップも読み込める',async()=>{
  assert.deepEqual(upgradeSteps(3).map(s=>s.name),['favorites']);
  const db=createMemoryDB(),copy=createMemoryDB();
  const custom={id:'架空',lat:35.7,lon:139.768};
  await db.put('favorites',custom);
  const text=await exportBackup(db,{});
  await applyBackup(copy,parseBackup(text));
  const favorites=await copy.getAll('favorites');
  assert.deepEqual(favorites,[custom]);
  assert.equal(candidates(directory([],[],favorites),'',position)[0].name,custom.id);
  const old=JSON.parse(text);
  old.stores.favorites[0].lat=91;
  assert.throws(()=>parseBackup(JSON.stringify(old)));
  old.format=old.dbVersion=3;
  delete old.stores.favorites;
  assert.deepEqual(parseBackup(JSON.stringify(old)).stores.favorites,[]);
});
