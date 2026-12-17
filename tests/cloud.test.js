import test from 'node:test';
import assert from 'node:assert/strict';
import {nextSave,validate,accountCount} from '../cloud.js';
import {describe,portable,withMedia,restore,undoKey} from '../cloud-local.js';
import {createNewSave as tower} from '../games/tongtian/js/core/state.js';
import {createNewSave as branch} from '../games/branchline/js/core/state.js';
import {createNewSave as shutter} from '../games/shutterbiyori/js/core/state.js';
import {BACKUP_STORES} from '../games/climbtrack/js/core/backup.js';

const time = {toMillis:()=>123};
const stores = Object.fromEntries(BACKUP_STORES.map(name=>[name,[]]));
stores.sessions.push({id:'s1',date:'2026-01-01'});
stores.posts.push({id:'p',videoId:'private'});
stores.problems.push({id:'q',wall:{photo:'private'}});
const examples = {
  tongtian:tower(), branchline:branch(), shutterbiyori:shutter(),
  kaggle:{done:[1],notes:[['test']],draft:[]}, issho:4,
  climbtrack:JSON.parse(portable(stores))
};
test('6作品の現行セーブ・シャッター旧版を読み、破損や異なる作品を拒否',()=>{
  for(const [id,data] of Object.entries(examples)){
    const raw=JSON.stringify(data);
    const doc=nextSave(id,null,null,raw,time);
    validate(id,doc);
    assert.equal(doc.current,raw);
    assert.throws(()=>describe(id,'{'));
    assert.throws(()=>describe(id,'{}'));
  }
  assert.throws(()=>describe('branchline',JSON.stringify(examples.shutterbiyori)));
  assert.throws(()=>describe('shutterbiyori',JSON.stringify({...examples.shutterbiyori,version:3})));
  describe('shutterbiyori',JSON.stringify({...examples.shutterbiyori,version:1}));
});
test('アカウント実績は本人のクラウドだけを集計し、未保存と通信失敗を区別する',async()=>{
  const connect=async (_,uid,id)=>({
    read:async()=>uid==='a'?nextSave(id,null,null,JSON.stringify(examples[id]),time):null
  });
  for (const id of Object.keys(examples)) {
    assert.ok(Number.isFinite(await accountCount(null,'a',id,connect)));
    assert.equal(await accountCount(null,'b',id,connect),0);
  }
  assert.equal(await accountCount(null,'a','issho',connect),4);
  assert.equal(await accountCount(null,'a','climbtrack',connect),1);
  await assert.rejects(accountCount(null,'a','issho',async()=>{throw Error('offline')}),/offline/);
});
test('初回の同時作成・別端末更新を拒否し、直前の版を保持',()=>{
  const one=nextSave('issho',null,null,'4',time);
  assert.throws(()=>nextSave('issho',null,one,'5',time));
  const two=nextSave('issho',one,one,'6',time);
  assert.equal(two.previous,'4');
  assert.equal(two.version,2);
  assert.throws(()=>nextSave('issho',one,two,'7',time));
  assert.throws(()=>nextSave('kaggle',null,null,JSON.stringify({...examples.kaggle,draft:['あ'.repeat(150000)]}),time),/size/);
});
test('写真・動画リンクを送らず、孤立時は復元しない',()=>{
  const raw=portable(stores);
  assert.doesNotMatch(raw,/private|wall|videoId/);
  assert.deepEqual(withMedia(stores,raw),stores);
  assert.throws(()=>withMedia(stores,portable({...stores,posts:[]})),/media/);
  assert.throws(()=>describe('climbtrack',JSON.stringify({...examples.climbtrack,stores})));
  assert.throws(()=>describe('shutterbiyori',JSON.stringify({...examples.shutterbiyori,image:'data:image/jpeg;base64,aaa'})));
});
test('アカウント変更・端末更新・退避失敗時は置換せず、退避分から戻せる',async ()=>{
  const records=new Map([['issho.plays.v1','4']]);
  const storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
  Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});
  const apply=(expected,raw,active=true)=>restore('a','issho',expected,raw,()=>active);
  await assert.rejects(apply('4','6',false));
  await assert.rejects(apply('3','6'));
  assert.equal(records.size,1);
  await apply('4','6');
  assert.equal(records.get(undoKey('a','issho')),'4');
  assert.equal(records.get(undoKey('b','issho')),undefined);
  await apply('6',records.get(undoKey('a','issho')));
  storage.setItem=(k,v)=>{
    if(k==='issho.plays.v1') throw Error('quota');
    records.set(k,v);
  };
  await assert.rejects(apply('4','8'),/quota/);
  assert.equal(records.get(undoKey('a','issho')),'6');
  storage.setItem=()=>{throw Error('quota')};
  await assert.rejects(apply('4','8'),/quota/);
  assert.equal(records.get('issho.plays.v1'),'4');
});
