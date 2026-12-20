import {observeAccount} from './account.js';
import {openCloudSave,validate} from './cloud.js';
import {readLocal,restore} from './cloud-local.js';
import {syncApps,publicSite,appLock,bindingKey,readBinding,fingerprint,syncDirection,openSyncPreferences,syncEnabled} from './sync-policy.js';

export async function syncSnapshot({id,uid,base,api,active,startup,read,apply,allowInitialUpload=true}) {
  const local=await read();
  const remote=await api.read();
  validate(id,remote);
  const [localHash,cloudHash]=await Promise.all([fingerprint(local),fingerprint(remote?.current ?? null)]);
  if (!active() || await read()!==local || !active()) return {state:'retry'};
  const direction=syncDirection(base,localHash,cloudHash,allowInitialUpload);
  if (direction==='conflict') return {state:'conflict',localHash};
  if (direction==='download') {
    if (!startup()) return {state:'reload',localHash};
    await apply(uid,id,local,remote.current,()=>active() && startup());
    return {state:'ready',base:cloudHash,uploaded:false,localHash:cloudHash};
  }
  if (direction==='upload') await api.write(remote,local,active);
  return {state:'ready',base:localHash,uploaded:direction==='upload',localHash};
}

export function syncProblem(error) {
  if (error?.message==='size') return 'size';
  if (error?.message==='media') return 'media';
  if (error?.name==='QuotaExceededError') return 'quota';
  if (error?.name==='SecurityError') return 'storage';
  if (error?.name==='SyntaxError' || error?.message==='invalid or changed save') return 'invalid';
  if (['permission-denied','unauthenticated'].includes(error?.code)) return 'access';
  return 'offline';
}

export const syncMessages={
  checking:'同期設定を確認中です。',
  disabled:'自動同期はオフです。端末の記録を使います。',
  waiting:'変更の同期待ちです。別端末へ移る前に一致を確認してください。',
  ready:'同期対象の記録が一致しました。',
  conflict:'端末とクラウドの記録が異なります。上書き前に比較してください。',
  reload:'クラウドに新しい記録があります。再読み込みで受信できます。',
  size:'記録が同期できる容量を超えました。端末の記録を書き出してください。',
  media:'写真・動画を保持できないため復元を中止しました。元の端末の記録を確認してください。',
  quota:'端末の保存容量が不足しています。空き容量を確認してください。',
  storage:'端末の保存領域を利用できません。ブラウザの設定を確認してください。',
  invalid:'記録の形式または更新状況を確認できません。上書きせずデータ移行で確認してください。',
  access:'同期権限を確認できません。ログイン状態を確認してください。',
  offline:'同期を確認できません。接続と端末の記録を確認してください。',
  busy:'この作品を別のタブで開いています。そちらを閉じてから再読み込みしてください。'
};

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
  let summary='',confirmed='';
  const tag='portfolio-sync-summary';
  if (window.customElements && !customElements.get(tag)) {
    customElements.define(tag,class extends HTMLElement {
      connectedCallback(){ this.textContent=summary; }
    });
  }
  return (state,reset=false)=>{
    if (reset || state==='disabled') confirmed='';
    if (state==='ready') confirmed=new Date().toLocaleTimeString('ja-JP');
    const message=syncMessages[state];
    summary=message+(confirmed?' 最終一致確認 '+confirmed:'');
    for (const node of document.querySelectorAll(tag)) node.textContent=summary;
    status.hidden=['checking','ready','waiting','disabled'].includes(state);
    text.textContent=message;
    link.hidden=!['conflict','invalid'].includes(state);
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
  const read=()=>readLocal(id);
  let startup=true, pending=false, session, left=false, lastSeen, lastRead=0;
  let readAgain=true, revision=0, queued=false, enabled=false;
  show("checking");
  const stop=()=>{ left=true; };
  window.addEventListener('pagehide',stop,{once:true});
  async function run(force=false) {
    const bound=readBinding(id);
    if (!session || left) return;
    if (pending) { queued=true; return; }
    const started=revision;
    const current=session;
    const trusted=bound?.uid===current.uid;
    const active=()=>{
      const now=readBinding(id);
      return !left && current===session && current.active() && now?.uid===bound?.uid && now?.token===bound?.token;
    };
    pending=true;
    try {
      if (!force && !readAgain && Date.now()-lastRead<45000 && await fingerprint(await read())===lastSeen) return;
      current.preferences ??= await openSyncPreferences(current.app,current.uid);
      const settings=await current.preferences.read();
      if (!active()) return;
      if (!syncEnabled(settings,id,current.uid,bound)) {
        if (trusted) localStorage.setItem(bindingKey(id),'null');
        lastRead=Date.now();
        readAgain=false;
        lastSeen=await fingerprint(await read());
        enabled=false;
        show('disabled');
        return;
      }
      enabled=true;
      current.api ??= await openCloudSave(current.app,current.uid,id);
      if (!active()) return;
      const result=await syncSnapshot({
        id,uid:current.uid,base:trusted ? bound.base ?? null : null,api:current.api,active,
        allowInitialUpload:trusted,
        startup:()=>startup,read,apply:restore
      });
      if (!active()) return;
      lastRead=Date.now();
      readAgain=result.state==='retry';
      if (result.state==='ready') {
        if (!trusted || bound.base!==result.base) {
          localStorage.setItem(bindingKey(id),JSON.stringify({
            uid:current.uid,base:result.base,token:trusted ? bound.token : crypto.randomUUID()
          }));
        }
      }
      if (Object.hasOwn(result,'localHash')) lastSeen=result.localHash;
      // An earlier upload can finish after a newer local save.
      if (started!==revision || result.state==='retry') {
        readAgain=true;
        show('waiting');
      } else show(result.state);
    } catch (error) {
      if (active()) {
        lastRead=Date.now();
        readAgain=false;
        try { lastSeen=await fingerprint(await read()); } catch { /* ignore unreadable save */ }
        if (active()) show(syncProblem(error));
      }
    } finally {
      pending=false;
      if (queued) { queued=false; void run(true); }
    }
  }
  let finish;
  let deadline;
  const first=new Promise(resolve=>{finish=resolve;});
  observeAccount(async (user,app,active)=>{
    session=null;
    enabled=false;
    show('checking',true);
    const binding=readBinding(id);
    if (binding?.uid && binding.uid!==user?.uid) {
      try { localStorage.setItem(bindingKey(id),'null'); } catch { /* storage unavailable */ }
    }
    if (user) {
      session={uid:user.uid,app,active};
      await run(true);
    } else show('disabled');
    finish();
  }).catch(error=>{show(syncProblem(error));finish();});
  await Promise.race([first,new Promise(resolve=>{deadline=setTimeout(resolve,4500);})]);
  clearTimeout(deadline);
  startup=false;
  const timer=setInterval(()=>{if(document.visibilityState==='visible') run();},4500);
  let afterSave;
  window.addEventListener('portfolio-save',()=>{
    revision++;
    if (session && enabled) {
      show('waiting');
      readAgain=true;
      if (pending) queued=true;
    }
    if (!afterSave) afterSave=setTimeout(()=>{afterSave=null;run();},900);
  });
  window.addEventListener('pagehide',()=>{clearInterval(timer);clearTimeout(afterSave);},{once:true});
  window.addEventListener('focus',()=>run(true));
  window.addEventListener('online',()=>run(true));
  document.addEventListener('visibilitychange',()=>run(true));
  return true;
}
