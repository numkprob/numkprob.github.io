import test from 'node:test';
import assert from 'node:assert/strict';
import {syncSnapshot} from '../app-sync.js';
import {syncApps,accountSyncApps,fingerprint,publicSite,syncEnabled,bindingKey} from '../sync-policy.js';
import {nextSave} from '../cloud.js';
import {portable,withMedia} from '../cloud-local.js';
import {BACKUP_STORES} from '../games/climbtrack/js/core/backup.js';
import {createNewSave as branch} from '../games/branchline/js/core/state.js';
import {createNewSave as shutter} from '../games/shutterbiyori/js/core/state.js';

const time={toMillis:()=>1};
const stores=Object.fromEntries(BACKUP_STORES.map(key=>[key,[]]));
const raw={
  branchline:()=>JSON.stringify({...branch(),lastSaved:9}),
  shutterbiyori:()=>JSON.stringify({...shutter(),lastSaved:9}),
  kaggle:()=>JSON.stringify({done:[0],notes:[['検証']],draft:[]}),
  issho:()=>'2',
  climbtrack:()=>portable({...stores,sessions:[{id:'sample',date:'2026-01-01'}]})
};

for (const id of syncApps) {
  test(id+'の記録を送受信し、起動済みのアプリには書き戻さない',async()=>{
    const snapshot=raw[id]();
    let cloud=null,device=snapshot,running=false;
    const api={
      read:async()=>cloud,
      write:async(seen,value,active)=>{
        assert.equal(active(),true);
        cloud=nextSave(id,seen,cloud,value,time);
      }
    };
    const sync=base=>syncSnapshot({
      id,uid:'fixture',base,api,active:()=>true,startup:()=>!running,read:async()=>device,
      apply:async(uid,game,expected,value,active)=>{
        assert.equal(uid,'fixture');
        assert.equal(game,id);
        assert.equal(active(),true);
        assert.equal(device,expected);
        device=value;
      }
    });
    assert.equal((await sync(null)).uploaded,true);
    device=null;
    running=true;
    assert.equal((await sync(null)).state,'reload');
    assert.equal(device,null);
    running=false;
    assert.equal((await sync(null)).state,'ready');
    assert.equal(device,snapshot);
    assert.equal(cloud.version,1);
  });
}

test('両側が進んだ場合とログイン変更中は更新しない',async()=>{
  const api={
    read:async()=>nextSave('issho',null,null,'3',time),
    write:async()=>assert.fail('unexpected upload')
  };
  const input={id:'issho',uid:'a',base:await fingerprint('1'),api,
    active:()=>true,startup:()=>true,read:async()=>'2',apply:async()=>assert.fail('unexpected restore')};
  assert.equal((await syncSnapshot(input)).state,'conflict');
  assert.equal((await syncSnapshot({...input,active:()=>false})).state,'retry');
});

test('アカウント設定が端末をまたいで同じ作品を有効にし、旧設定は未移行時だけ使う',()=>{
  const legacy={uid:'personal',base:'old'};
  assert.equal(bindingKey('tongtian'),'tongtian.cloud-sync.v1');
  assert.equal(syncEnabled(null,'tongtian','personal',legacy),true);
  assert.equal(syncEnabled(null,'tongtian','admin',legacy),false);
  const settings={enabled:true,excluded:['kaggle']};
  for (const id of accountSyncApps) {
    assert.equal(syncEnabled(settings,id,'personal',null),id!=='kaggle');
    assert.equal(syncEnabled(settings,id,'personal',legacy),id!=='kaggle');
    assert.equal(syncEnabled({...settings,enabled:false},id,'personal',legacy),false);
  }
});

test('新しい端末でアカウント設定を受け取っても未確認の端末記録は自動送信しない',async()=>{
  const result=await syncSnapshot({
    id:'issho',uid:'personal',base:null,allowInitialUpload:false,
    api:{read:async()=>null,write:async()=>assert.fail('unconfirmed upload')},
    active:()=>true,startup:()=>true,read:async()=>'2'
  });
  assert.equal(result.state,'conflict');
});

test('作業版は対象外で、時刻だけの違いとclimbtrack端末メディアを適切に扱う',async()=>{
  assert.equal(publicSite(new URL('http://localhost:8000/games/branchline/')),false);
  const save=JSON.parse(raw.branchline());
  assert.equal(await fingerprint(raw.branchline()),await fingerprint(JSON.stringify({...save,lastSaved:456})));
  const local={...stores,problems:[{id:'p',wall:{private:true}}],posts:[{id:'p',videoId:'local-video'}]};
  const projected=portable(local);
  assert.ok(!projected.includes('local-video'));
  assert.equal(withMedia(local,projected).posts[0].videoId,'local-video');
});
