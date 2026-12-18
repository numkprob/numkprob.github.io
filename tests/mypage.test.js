import {createNewSave} from '../games/tongtian/js/core/state.js';
import {words,islands} from '../games/tongtian/js/systems/cihai.js';
import {actTitle,loadFloor} from '../games/tongtian/js/core/data.js';
import {readFileSync} from 'node:fs';
import {towerProgress,sharedTowerCount} from '../tower-progress.js';
import {achievementTotal,progressLimit} from '../achievements.js';
import {accountCount,accountProgress,nextSave} from '../cloud.js';

test('幕ごとに章を数え、プレイヤーレベルに関係なく完了した章だけを復元', async t => {
  t.mock.method(globalThis,'fetch',async path=>({ok:true,json:()=>JSON.parse(readFileSync(new URL('../games/tongtian/'+path,import.meta.url),'utf8'))}));
  const floor=await loadFloor(1);
  assert.equal(floor.chapters.chapter1.title,'第1幕 第1章 はじめまして');
  assert.equal(actTitle(2,'第9章 出発',1),'第2幕 第1章 出発');
  const s=createNewSave();
  for(let i=0;i<=10;i++){
    s.story.chapter=i;
    assert.equal(towerProgress(s).count,i);
  }
  assert.equal(towerProgress({...s,version:3,cihai:undefined}).count,10);
  assert.equal(progressLimit.tongtian,37);
  assert.equal(achievementTotal,62);
});

test('词海は意味と読みの両方で判定。島別、全島、端末とアカウントの集計が一致',async()=>{
  const s=createNewSave();
  s.story.chapter=10;
  s.story.flags.taotieDefeated=true;
  const rec={stage:1,due:1,total:1,correct:1,hist:[1]};
  for(const w of words) s.cihai.records[w.id]={meaning:rec};
  assert.equal(towerProgress(s).count,10);
  for(const [limit,total] of [[5,19],[15,28],[Infinity,37]]){
    for(const island of islands){
      for(const w of words.filter(w=>w.island===island.id).slice(0,limit)) s.cihai.records[w.id].reading=rec;
    }
    const raw=JSON.stringify(s);
    const connect=async()=>({read:async()=>nextSave('tongtian',null,null,raw,{toMillis:()=>1})});
    const local=readCount('tongtian',{getItem:()=>raw},true);
    assert.equal(local.count,total);
    assert.deepEqual(await accountProgress(null,'a','tongtian',connect),local);
    assert.equal(sharedTowerCount(await accountCount(null,'a','tongtian',connect,true)),total);
  }
  assert.equal(sharedTowerCount(5),null);
  assert.equal(sharedTowerCount(0),0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readCount,sessionCount} from '../progress.js';

test('記録は集計だけ行い、保存しない', () => {
  const data = {
    'tongtian.save': {version:4,story:{chapter:2},srs:{word:Array(5).fill({stage:2})}},
    'branchline.save': {game:'branchline',version:1,chapters:{a:{cleared:true},b:{cleared:false}}},
    'shutterbiyori.save': {game:'shutterbiyori',version:1,themes:{a:{done:true,note:'private'}}},
    'firstvoyage.v1': {done:[1,1,2],notes:[],draft:[]},
    'issho.plays.v1': 5
  };
  const storage = {getItem:key=>JSON.stringify(data[key])};
  assert.deepEqual(['tongtian','branchline','shutterbiyori','kaggle','issho'].map(id=>readCount(id,storage)),[2,1,1,2,5]);
});
test('空・破損・未知の版を区別する', async () => {
  assert.equal(await sessionCount({databases:async()=>[]}),0);
  assert.equal(readCount('issho',{getItem:()=>null}),0);
  for(const raw of ['{','{"version":99,"srs":{}}']) {
    assert.throws(()=>readCount('tongtian',{getItem:()=>raw}));
    assert.throws(()=>readCount('issho',{getItem:()=>raw}));
  }
});
