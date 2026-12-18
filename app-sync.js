import {observeAccount} from './account.js';
import {openCloudSave,validate} from './cloud.js';
import {readLocal,restore} from './cloud-local.js';
import {syncApps,publicSite,appLock,bindingKey,readBinding,fingerprint,syncDirection} from './sync-policy.js';

export async function syncSnapshot({id,uid,base,api,active,startup,read,apply}) {
  const local=await read();
  const remote=await api.read();
  validate(id,remote);
  const [localHash,cloudHash]=await Promise.all([fingerprint(local),fingerprint(remote?.current ?? null)]);
  if (!active() || await read()!==local || !active()) return {state:'retry'};
  const direction=syncDirection(base,localHash,cloudHash);
  if (direction==='conflict') return {state:'conflict',localHash};
  if (direction==='download') {
    if (!startup()) return {state:'reload',localHash};
    await apply(uid,id,local,remote.current,()=>active() && startup());
    return {state:'ready',base:cloudHash,uploaded:false,localHash:cloudHash};
  }
  if (direction==='upload') await api.write(remote,local,active);
  return {state:'ready',base:localHash,uploaded:direction==='upload',localHash};
}

function indicator() {
  const status=document.createElement('div');
  status.className='auto-sync-status';
  status.setAttribute('role','status');
  status.hidden=true;
  const text=document.createElement('span');
  const link=document.createElement('a');
  link.href='../../transfer.html';
  link.textContent='データ移行';
  status.append(text,link);
  document.body.prepend(status);
  const messages={
    conflict:'端末とクラウドの記録が異なります。',
    reload:'クラウドに新しい記録があります。再読み込みで受信できます。',
    offline:'同期できませんでした。端末に保存しています。',
    busy:'この作品を別のタブで開いています。そちらを閉じてから再読み込みしてください。',
    account:'同期を再開するには、データ移行でこの端末の同期を設定してください。'
  };
  return state=>{
    status.hidden=!Object.hasOwn(messages,state);
    text.textContent=messages[state] ?? '';
    link.hidden=!['conflict','account'].includes(state);
  };
}

async function ownTab(id) {
  const hold=new Promise(resolve=>window.addEventListener('pagehide',resolve,{once:true}));
  return new Promise(resolve=>{
    navigator.locks.request(appLock(id),{ifAvailable:true},lock=>{
      resolve(Boolean(lock));
      return lock ? hold : undefined;
    }).catch(()=>resolve(false));
  });
}

// All five initializers call this before they load their own storage.
export async function prepareAppSync(id) {
  if (!publicSite(location) || !syncApps.includes(id)
      || !location.pathname.startsWith('/games/'+id+'/') || !navigator.locks) return true;
  const show=indicator();
  if (!await ownTab(id)) { show('busy'); return false; }
  window.addEventListener('pageshow',event=>{ if (event.persisted) location.reload(); });
  const binding=readBinding(id);
  if (!binding?.uid) return true;
  const read=()=>readLocal(id);
  let startup=true, pending=false, session, left=false, lastSeen, lastRead=0;
  let readAgain=true;
  const stop=()=>{ left=true; };
  window.addEventListener('pagehide',stop,{once:true});
  async function run(force=false) {
    const bound=readBinding(id);
    if (!session || pending || left || bound?.token!==binding.token || bound?.uid!==binding.uid) return;
    const current=session;
    const active=()=>{
      const now=readBinding(id);
      return !left && current===session && current.active() && now?.uid===binding.uid && now.token===binding.token;
    };
    pending=true;
    try {
      if (!force && !readAgain && Date.now()-lastRead<45000 && await fingerprint(await read())===lastSeen) return;
      current.api ??= await openCloudSave(current.app,binding.uid,id);
      if (!active()) return;
      const result=await syncSnapshot({
        id,uid:binding.uid,base:bound.base ?? null,api:current.api,active,
        startup:()=>startup,read,apply:restore
      });
      if (!active()) return;
      lastRead=Date.now();
      readAgain=result.state==='retry';
      if (result.state==='ready') {
        if (bound.base!==result.base) {
          localStorage.setItem(bindingKey(id),JSON.stringify({...bound,base:result.base}));
        }
      }
      if (Object.hasOwn(result,'localHash')) lastSeen=result.localHash;
      if (result.state!=='retry') show(result.state);
    } catch {
      if (active()) {
        lastRead=Date.now();
        readAgain=false;
        try { lastSeen=await fingerprint(await read()); } catch { /* ignore unreadable save */ }
        show('offline');
      }
    } finally { pending=false; }
  }
  let finish;
  let deadline;
  const first=new Promise(resolve=>{finish=resolve;});
  observeAccount(async (user,app,active)=>{
    session=null;
    if (user?.uid===binding.uid) {
      session={app,active};
      await run(true);
    } else {
      // The local save is shared by guests on this browser. Require explicit setup for a changed login.
      const current=readBinding(id);
      if (current?.uid===binding.uid && current.token===binding.token) {
        try { localStorage.setItem(bindingKey(id),'null'); } catch { /* storage unavailable */ }
      }
      show('account');
    }
    finish();
  }).catch(()=>{show('offline');finish();});
  await Promise.race([first,new Promise(resolve=>{deadline=setTimeout(resolve,4500);})]);
  clearTimeout(deadline);
  startup=false;
  const timer=setInterval(()=>{if(document.visibilityState==='visible') run();},4500);
  let afterSave;
  window.addEventListener('portfolio-save',()=>{
    if (!afterSave) afterSave=setTimeout(()=>{afterSave=null;run();},900);
  });
  window.addEventListener('pagehide',()=>{clearInterval(timer);clearTimeout(afterSave);},{once:true});
  window.addEventListener('focus',()=>run(true));
  window.addEventListener('online',()=>run(true));
  document.addEventListener('visibilitychange',()=>run(true));
  return true;
}
