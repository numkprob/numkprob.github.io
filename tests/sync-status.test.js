import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {syncProblem,syncMessages} from '../app-sync.js';

test('同期失敗を端末への保存成功と誤認させない',()=>{
  for (const [err,key] of [[Error('size'),'size'],[Error('media'),'media'],[new SyntaxError(),'invalid'],
    [{name:'QuotaExceededError'},'quota'],[{name:'SecurityError'},'storage'],[{code:'permission-denied'},'access'],[Error(),'offline']]) {
    assert.equal(syncProblem(err),key);
    assert.doesNotMatch(syncMessages[key],/保存しました|保存しています|一致しました/);
  }
});

test('送信中に新規保存したら、古い応答で一致を表示せず再照合する',async()=>{
  const code=readFileSync(new URL('../app-sync.js',import.meta.url),'utf8')
    .replace(/^import .*$/gm,'').replaceAll('export ','');
  const events={}, summary={}, status=[], calls=[];
  const listen=(k,v)=>{events[k]=v};
  const env={
    location:{pathname:'/games/x/'},publicSite:()=>true,syncApps:['x'],
    navigator:{locks:{request:async(k,opt,cb)=>cb(true)}},appLock:()=>1,
    window:{addEventListener:listen},document:{addEventListener:listen,querySelectorAll:()=>[summary],
      createElement:()=>({append(){},setAttribute(){}}),body:{prepend:n=>status.push(n)}},
    setTimeout,clearTimeout,setInterval:()=>1,clearInterval(){},
    observeAccount:async cb=>cb({uid:'u'},{},()=>true),
    readBinding:()=>({uid:'u',base:'x',token:'a'}),syncEnabled:()=>true,
    openSyncPreferences:async()=>({read:async()=>({})}),openCloudSave:async()=>({}),restore(){},
    fingerprint:async raw=>raw,readLocal:async()=>'x'
  };
  vm.runInNewContext(code+'\nsyncSnapshot=()=>new Promise(r=>calls.push(r));',Object.assign(env,{calls}));
  const tick=()=>new Promise(r=>setImmediate(r));
  const ready={state:'ready',localHash:'x',base:'x'};
  const started=env.prepareAppSync('x');
  await tick();calls.shift()(ready);await started;
  assert.match(summary.textContent,/最終一致確認/);
  events.focus();await tick();events['portfolio-save']();
  assert.match(summary.textContent,/同期待ち/);
  calls.shift()(ready);await tick();
  assert.match(summary.textContent,/同期待ち/);
  assert.equal(calls.length,1);
  calls.shift()(ready);await tick();
  assert.match(summary.textContent,/一致しました/);
  events.focus();await tick();calls.shift()({state:'conflict'});await tick();
  assert.equal(status[0].hidden,false);
  assert.match(summary.textContent,/異なります/);
  events.pagehide();
});
