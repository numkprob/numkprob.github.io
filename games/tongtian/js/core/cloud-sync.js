import {observeAccount} from '../../../../account.js';
import {openCloudSave,validate} from '../../../../cloud.js';
import {readLocal,restore} from '../../../../cloud-local.js';
import {h} from '../ui/dom.js';
import {fingerprint,syncDirection,publicSite,bindingKey,readBinding,openSyncPreferences,syncEnabled} from '../../../../sync-policy.js';

export {fingerprint,syncDirection};

const id='tongtian';
const key=bindingKey(id);

export function supportsSync(url) {
  return publicSite(url) && url.pathname.startsWith('/games/tongtian/');
}

export async function reconcile({api,uid,base,active,canRestore,read=()=>readLocal(id),apply=restore,allowInitialUpload=true}) {
  const local=read();
  const cloud=await api.read();
  validate(id,cloud);
  const localHash=await fingerprint(local);
  const cloudHash=await fingerprint(cloud?.current ?? null);
  if (!active() || read()!==local) return {status:'retry'};
  const direction=syncDirection(base,localHash,cloudHash,allowInitialUpload);
  if (direction==='conflict') return {status:'conflict'};
  if (direction==='download') {
    if (!canRestore()) return {status:'waiting'};
    await apply(uid,id,local,cloud.current,()=>active() && canRestore());
    return {status:'download',base:cloudHash};
  }
  if (direction==='upload') await api.write(cloud,local,()=>active() && read()===local);
  return {status:direction,base:localHash};
}

export function mountSync({canRestore,reload,onExternalSave}) {
  const status=h('p',{class:'title__save',role:'status'});
  const login=h('a',{class:'back-link',href:'../../account.html',hidden:true},'マイページでログイン');
  const compare=h('a',{class:'back-link',href:'../../transfer.html',hidden:true},'データ移行で比較');
  const settings=h('a',{class:'back-link',href:'../../account.html#sync-settings',hidden:true},'自動同期の設定');
  const panel=h('div',{class:'title__menu'},settings,login,status,compare);
  let session, pending, timer, generation=0;
  const setStatus=(message='',conflict=false)=>{
    status.textContent=message;
    status.hidden=!message;
    compare.hidden=!conflict;
  };
  function schedule(delay=1600) {
    if (!session?.active() || timer) return;
    timer=setTimeout(()=>{
      timer=null;
      sync();
    },delay);
  }
  function sync() {
    if (!session?.active()) return Promise.resolve();
    if (pending) return pending;
    const current=session;
    const attempt=generation;
    const active=()=>current===session && attempt===generation && current.active();
    pending=(async()=>{
      try {
        const binding=readBinding(id);
        const trusted=binding?.uid===current.uid;
        current.preferences ??= await openSyncPreferences(current.app,current.uid);
        const preference=await current.preferences.read();
        if (!active()) return;
        current.enabled=syncEnabled(preference,id,current.uid,binding);
        if (!current.enabled) {
          if (trusted) localStorage.setItem(key,'null');
          setStatus();
          return;
        }
        current.api ??= await openCloudSave(current.app,current.uid,id);
        if (!active()) return;
        const result=await reconcile({
          api:current.api,uid:current.uid,base:trusted ? binding.base ?? null : null,
          active,canRestore,allowInitialUpload:trusted
        });
        if (!active()) return;
        if (Object.hasOwn(result,'base')) {
          if (!trusted || binding.base!==result.base) {
            localStorage.setItem(key,JSON.stringify({uid:current.uid,base:result.base}));
          }
        }
        if (result.status==='download') reload();
        if (result.status==='retry') schedule();
        if (result.status==='conflict') setStatus('端末とクラウドの記録が異なります。',true);
        else if (result.status==='waiting') setStatus('クラウドに新しい記録があります。タイトルで同期します。');
        else setStatus('自動同期オン');
      } catch {
        if (active()) setStatus('同期できませんでした。端末の記録は保持しています。');
      }
    })().finally(()=>{ pending=null; });
    return pending;
  }
  observeAccount((user,app,active)=>{
    generation++;
    session=user ? {uid:user.uid,app,active} : null;
    const binding=readBinding(id);
    if (binding?.uid && binding.uid!==user?.uid) {
      try { localStorage.setItem(key,'null'); } catch { /* storage unavailable */ }
    }
    settings.hidden=!user;
    login.hidden=!!user;
    setStatus(user?'同期を確認中…':'');
    if (user) schedule(0);
  }).catch(()=>setStatus('ログイン状態を確認できませんでした。'));
  window.addEventListener('focus',()=>schedule(0));
  document.addEventListener('visibilitychange',()=>{
    if (document.visibilityState==='visible') schedule(0);
  });
  window.addEventListener('storage',event=>{
    if (event.key===key) {
      generation++;
      schedule(0);
    }
    if (event.key==='tongtian.save' && session?.enabled) onExternalSave();
  });
  return {
    panel,
    title(){ schedule(0); },
    saved(){ schedule(); },
    async beforePlay(){
      if (!session?.active()) return;
      let timeout;
      try {
        await Promise.race([sync(),new Promise(resolve=>{ timeout=setTimeout(resolve,4000); })]);
      } finally { clearTimeout(timeout); }
    },
    external(){
      generation++;
      setStatus('別のタブで記録が更新されました。再読み込みしてください。');
    }
  };
}
