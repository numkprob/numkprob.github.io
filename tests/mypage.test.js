import test from 'node:test';
import assert from 'node:assert/strict';
import {readCount,sessionCount} from '../progress.js';

test('記録は集計だけ行い、保存しない', () => {
  const data = {
    'tongtian.save': {version:4,srs:{word:Array(5).fill({stage:2})}},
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
