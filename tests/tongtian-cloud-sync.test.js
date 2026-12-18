import test from 'node:test';
import assert from 'node:assert/strict';
import {createNewSave} from '../games/tongtian/js/core/state.js';
import {fingerprint,reconcile,supportsSync} from '../games/tongtian/js/core/cloud-sync.js';
import {nextSave} from '../cloud.js';

const time={toMillis:()=>1};
function saved(name,lastSaved=1) {
  const state=createNewSave();
  state.player.name=name;
  return JSON.stringify({...state,lastSaved});
}

function twoDevices(initial=null) {
  let cloud=initial===null ? null : nextSave('tongtian',null,null,initial,time);
  const api={
    read:async()=>cloud,
    write:async(seen,raw,allowed)=>{
      assert.ok(allowed());
      cloud=nextSave('tongtian',seen,cloud,raw,time);
    }
  };
  function device(raw) {
    let base=null;
    return {
      get raw(){return raw;},
      set raw(value){raw=value;},
      async sync(canRestore=true) {
        const result=await reconcile({
          api,uid:'test',base,active:()=>true,canRestore:()=>canRestore,read:()=>raw,
          apply:async(uid,id,expected,value,allowed)=>{
            assert.equal(uid,'test');
            assert.equal(id,'tongtian');
            assert.equal(raw,expected);
            assert.ok(allowed());
            raw=value;
          }
        });
        if (Object.hasOwn(result,'base')) base=result.base;
        return result.status;
      }
    };
  }
  return {device,cloud:()=>cloud};
}

test('通天塔の公式公開版だけが自動同期対象',()=>{
  const enabled=url=>supportsSync(new URL(url));
  assert.equal(enabled('https://numkprob.github.io/games/tongtian/'),true);
  assert.equal(enabled('http://localhost:8000/games/tongtian/'),false);
  assert.equal(enabled('https://numkprob.github.io/games/branchline/'),false);
  assert.equal(enabled('https://example.com/games/tongtian/'),false);
});

test('PCからスマホへ初回同期し、スマホの進捗をPCのタイトルで読み込む',async()=>{
  const initial=saved('初回');
  const app=twoDevices(), pc=app.device(initial), phone=app.device(null);
  assert.equal(await pc.sync(),'upload');
  assert.equal(await phone.sync(),'download');
  assert.equal(phone.raw,pc.raw);
  const newer=saved('スマホの進捗');
  phone.raw=newer;
  assert.equal(await phone.sync(),'upload');
  assert.equal(await pc.sync(false),'waiting');
  assert.equal(pc.raw,initial);
  assert.equal(await pc.sync(),'download');
  assert.equal(pc.raw,newer);
  assert.equal(app.cloud().previous,initial);
});

test('初回の異なる記録と同期後に両端末が進んだ記録を上書きしない',async()=>{
  const original=saved('共通');
  const app=twoDevices(original);
  const divergent=app.device(saved('異なる既存記録'));
  assert.equal(await divergent.sync(),'conflict');
  assert.equal(app.cloud().current,original);
  const pc=app.device(original), phone=app.device(original);
  assert.equal(await pc.sync(),'same');
  assert.equal(await phone.sync(),'same');
  pc.raw=saved('PC側の進捗');
  phone.raw=saved('スマホ側の進捗');
  assert.equal(await pc.sync(),'upload');
  assert.equal(await phone.sync(),'conflict');
  assert.equal(app.cloud().current,pc.raw);
  assert.notEqual(phone.raw,pc.raw);
  phone.raw=null;
  assert.equal(await phone.sync(),'conflict');
});

test('保存時刻だけの差では同じ進捗とみなし、切替と読み取り中の変更を検出する',async()=>{
  const raw=saved('確認');
  assert.equal(await fingerprint(raw),await fingerprint(raw.replace('"lastSaved":1','"lastSaved":2')));
  let changes=0;
  const options={
    api:{read:async()=>null,write:async()=>{assert.fail('write');}},
    uid:'test',base:null,active:()=>true,canRestore:()=>true,
    read:()=>changes++===0?raw:saved('操作中')
  };
  assert.deepEqual(await reconcile(options),{status:'retry'});
  assert.deepEqual(await reconcile({...options,active:()=>false}),{status:'retry'});
});
