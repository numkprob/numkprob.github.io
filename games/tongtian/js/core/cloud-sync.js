import {observeAccount} from '../../../../account.js';
import {openCloudSave,validate} from '../../../../cloud.js';
import {readLocal,restore} from '../../../../cloud-local.js';
import {h,confirmDialog} from '../ui/dom.js';

const id='tongtian';
const bindingKey='tongtian.cloud-sync.v1';

export function supportsSync(url) {
  return url.origin==='https://numkprob.github.io' && url.pathname.startsWith('/games/tongtian/');
}

export async function fingerprint(raw) {
  if (raw===null) return null;
  const {lastSaved,...save}=JSON.parse(raw);
  const bytes=new TextEncoder().encode(JSON.stringify(save));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
}

export function syncDirection(base,local,cloud) {
  if (local===cloud) return 'same';
  if (base===null) {
    if (local===null) return 'download';
    if (cloud===null) return 'upload';
    return 'conflict';
  }
  if (local===null || cloud===null) return 'conflict';
  if (local===base) return 'download';
  if (cloud===base) return 'upload';
  return 'conflict';
}

export async function reconcile({api,uid,base,active,canRestore,read=()=>readLocal(id),apply=restore}) {
  const local=read();
  const cloud=await api.read();
  validate(id,cloud);
  const localHash=await fingerprint(local);
  const cloudHash=await fingerprint(cloud?.current ?? null);
  if (!active() || read()!==local) return {status:'retry'};
  const direction=syncDirection(base,localHash,cloudHash);
  if (direction==='conflict') return {status:'conflict'};
  if (direction==='download') {
    if (!canRestore()) return {status:'waiting'};
    await apply(uid,id,local,cloud.current,()=>active() && canRestore());
    return {status:'download',base:cloudHash};
  }
  if (direction==='upload') await api.write(cloud,local,()=>active() && read()===local);
  return {status:direction,base:localHash};
}

function getBinding() {
  try { return JSON.parse(localStorage.getItem(bindingKey)); }
  catch { return null; }
}

export function mountSync({canRestore,reload,onExternalSave}) {
  const status=h('p',{class:'title__save',role:'status'});
  const login=h('a',{class:'back-link',href:'../../account.html',hidden:true},'マイページでログイン');
  const compare=h('a',{class:'back-link',href:'../../transfer.html',hidden:true},'データ移行で比較');
  const toggle=h('button',{class:'btn btn--ghost',hidden:true},'自動同期を有効にする');
  const panel=h('div',{class:'title__menu'},toggle,login,status,compare);
  let session, pending, timer, generation=0;
  const enabled=()=>session?.active() && getBinding()?.uid===session.uid;
  const setStatus=(message='',conflict=false)=>{
    status.textContent=message;
    status.hidden=!message;
    compare.hidden=!conflict;
  };
  function updateButton(){
    toggle.textContent=enabled()?'自動同期を停止':'自動同期を有効にする';
  }
  function schedule(delay=1600) {
    if (!enabled() || timer) return;
    timer=setTimeout(()=>{
      timer=null;
      sync();
    },delay);
  }
  function sync() {
    if (!enabled()) return Promise.resolve();
    if (pending) return pending;
    const current=session;
    const attempt=generation;
    const active=()=>current===session && attempt===generation && enabled();
    pending=(async()=>{
      try {
        current.api ??= await openCloudSave(current.app,current.uid,id);
        if (!active()) return;
        const result=await reconcile({
          api:current.api,uid:current.uid,base:getBinding()?.base ?? null,active,canRestore
        });
        if (!active()) return;
        if (Object.hasOwn(result,'base')) {
          localStorage.setItem(bindingKey,JSON.stringify({uid:current.uid,base:result.base}));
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
  toggle.onclick=async ()=>{
    if (!session?.active()) return;
    try {
      if (enabled()) {
        generation++;
        localStorage.setItem(bindingKey,'null');
        setStatus();
      } else {
        const current=session;
        const ok=await confirmDialog('この端末の通天塔を '+current.address+' と自動同期しますか？');
        if (!ok || current!==session || !current.active()) return;
        localStorage.setItem(bindingKey,JSON.stringify({uid:current.uid,base:null}));
        setStatus('同期を確認中…');
        sync();
      }
      updateButton();
    } catch {
      setStatus('この端末では同期の設定を保存できません。');
    }
  };
  observeAccount((user,app,active)=>{
    generation++;
    session=user ? {uid:user.uid,address:user.email || user.displayName || 'ログイン中のアカウント',app,active} : null;
    toggle.hidden=!user;
    login.hidden=!!user;
    updateButton();
    setStatus(enabled()?'同期を確認中…':'');
    if (enabled()) schedule(0);
  }).catch(()=>setStatus('ログイン状態を確認できませんでした。'));
  window.addEventListener('focus',()=>schedule(0));
  document.addEventListener('visibilitychange',()=>{
    if (document.visibilityState==='visible') schedule(0);
  });
  window.addEventListener('storage',event=>{
    if (event.key===bindingKey) {
      generation++;
      updateButton();
      setStatus(enabled()?'自動同期オン':'');
    }
    if (event.key==='tongtian.save' && enabled()) onExternalSave();
  });
  return {
    panel,
    title(){ schedule(0); },
    saved(){
      if (enabled()) schedule();
      else if (getBinding()?.uid) {
        try { localStorage.setItem(bindingKey,'null'); } catch { /* storage unavailable */ }
      }
    },
    async beforePlay(){
      if (!enabled()) return;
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
