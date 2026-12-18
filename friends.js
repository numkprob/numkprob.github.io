import {observeAccount} from './account.js';
import {sharedCount} from './cloud.js';
import {titles,check} from './cloud-local.js';
import {profileStore,showAvatar} from './profiles.js';
import {serial} from './membership.js';
import {sharedTowerCount,towerLimit} from './tower-progress.js';
import {works,progressBar} from './achievements.js';
import {applyTheme} from './theme.js';

const units = {
  tongtian:'実績',branchline:'章クリア',shutterbiyori:'題達成',
  climbtrack:'回の練習記録',kaggle:'ステップ完了',issho:'回プレイ'
};
const progressLabel = (id,n) => id==='tongtian'
  ? (sharedTowerCount(n) === null ? '旧記録・更新待ち' : '実績 '+sharedTowerCount(n)+' / '+towerLimit)
  : n+units[id];
const label = (id,n) => titles[id] + '　' + progressLabel(id,n);
export function invitation(uid,peer,created) {
  check(uid!==peer && [uid,peer].every(s=>/^[a-zA-Z0-9]{20,64}$/.test(s)));
  return {id:[uid,peer].sort().join('_'),
    data:{sender:uid,receiver:peer,created,accepted:false,sent:{},received:{}}};
}

export function change(row,uid,action,id,n) {
  const outgoing = row.sender===uid;
  check(outgoing || row.receiver===uid);
  if (action==='remove') return null;
  if (action==='accept') {
    check(!outgoing && !row.accepted);
    return {accepted:true};
  }
  check(row.accepted);
  const key = outgoing ? 'sent' : 'received';
  const privacy = key+'Hidden';
  const hidden = new Set(row[privacy] ?? []);
  const summary = {...row[key]};
  if (action==='sync') {
    for (const [work,value] of Object.entries(n)) {
      check(Object.hasOwn(units,work) && Number.isSafeInteger(value) && value>=0 && value<=9999999);
      if (hidden.has(work) || value===0) delete summary[work];
      else summary[work]=value;
    }
    const previous=row[key];
    if (Object.keys(summary).length===Object.keys(previous).length
      && Object.entries(summary).every(([work,value])=>previous[work]===value)) return {};
    return {[key]:summary};
  }
  check(Object.hasOwn(units,id) && ['hide','enable'].includes(action));
  if (action==='hide') {
    hidden.add(id);
    delete summary[id];
  } else hidden.delete(id);
  return {[key]:summary,[privacy]:[...hidden]};
}

async function store(app,uid,active) {
  const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
  const db = sdk.getFirestore(app);
  const pairs = sdk.collection(db,'friendships');
  let profiles;
  return {
    async profile(peer) {
      profiles ??= await profileStore(app);
      return profiles.read(peer);
    },
    async list() {
      const pages = await Promise.all(['sender','receiver'].map(field =>
        sdk.getDocs(sdk.query(pairs,sdk.where(field,'==',uid)))));
      return pages.flatMap(page=>page.docs.map(doc=>({...doc.data(),ref:doc.ref})));
    },
    send(peer) {
      const {id,data} = invitation(uid,peer,sdk.serverTimestamp());
      check(active());
      return sdk.setDoc(sdk.doc(pairs,id),data);
    },
    edit(row,action,id,n) {
      return sdk.runTransaction(db,async tx=>{
        const latest = (await tx.get(row.ref)).data();
        check(active() && latest?.created.isEqual(row.created) && latest.accepted===row.accepted);
        const patch = change(latest,uid,action,id,n);
        if (!patch) tx.delete(row.ref);
        else if (Object.keys(patch).length) tx.update(row.ref,patch);
        return patch;
      });
    }
  };
}

function add(parent,tag,text,style='') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = style;
  parent.append(node);
  return node;
}

export async function render(root,status,user,app,active,open=store,count=sharedCount) {
  root.replaceChildren();
  if (!user) {
    status.textContent='マイページでログインすると利用できます。';
    return;
  }
  const uid=user.uid;
  const expandedFriends=new Set();
  const expandedProgress=new Set();
  const expandedSettings=new Set();
  let inviteOpen=false;
  let api;
  function button(parent,title,fn,secondary=false) {
    const b=add(parent,'button',title,secondary?'secondary':'');
    b.onclick=()=>run(fn);
  }
  async function run(fn,focusId) {
    if (!active() || root.inert) return;
    root.inert=true;
    status.textContent='確認中…';
    let focus;
    try {
      const result=await fn();
      if (!active()) return;
      if (result===false) { status.textContent='操作を中止しました。'; return; }
      api ??= await open(app,uid,active);
      const rows=await api.list();
      if (!active()) return;
      const accepted=rows.filter(row=>row.accepted);
      let values={};
      let warning='';
      if (accepted.length) {
        const readings=await Promise.allSettled(Object.keys(units).map(async id=>[id,await count(app,uid,id)]));
        if (!active()) return;
        values=Object.fromEntries(readings.filter(reading=>reading.status==='fulfilled').map(reading=>reading.value));
        const updates=await Promise.allSettled(accepted.map(async row=>{
          const patch=change(row,uid,'sync',null,values);
          if (Object.keys(patch).length) {
            const applied=await api.edit(row,'sync',null,values);
            Object.assign(row,applied);
          }
        }));
        if (readings.some(r=>r.status==='rejected') || updates.some(r=>r.status==='rejected'))
          warning=' 一部の進捗を更新できませんでした。';
      }
      if (!active()) return;
      focus=draw(rows,values,focusId);
      status.textContent=(typeof result==='string' ? result : '')+warning;
    } catch {
      if (!active()) return;
      root.replaceChildren();
      status.textContent='状態を確認できません。通信・利用設定を確認して、一覧を再取得してください。';
      button(root,'再取得',()=>{});
    } finally {
      if (active()) {
        root.inert=false;
        focus?.focus({preventScroll:true});
      }
    }
  }
  function draw(rows,ownProgress,focusId) {
    let focus;
    root.replaceChildren();
    const toolbar=add(root,'div','','friend-toolbar');
    button(toolbar,'一覧を更新',()=>{},true);
    const box=add(root,'details','','friend-invite');
    box.open=inviteOpen;
    box.ontoggle=()=>{inviteOpen=box.open;};
    add(box,'summary','フレンドを追加');
    const codeRow=add(box,'div','','friend-code-row');
    add(codeRow,'small','自分のコード');
    add(codeRow,'code',uid);
    const copy=add(codeRow,'button','コピー','secondary');
    copy.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(uid);
        if (active()) copy.textContent='コピー済み';
      } catch {
        if (active()) status.textContent='コードを選択してコピーしてください。';
      }
    };
    const field=add(box,'label','相手のコード');
    const input=add(field,'input','');
    input.autocomplete='off';
    input.spellcheck=false;
    button(box,'申請する',async()=>{
      const peer=input.value.trim();
      try { invitation(uid,peer,null); }
      catch { alert('自分以外の正しいコードを入力してください。'); return false; }
      if (rows.some(r=>[r.sender,r.receiver].includes(peer))) {
        alert('すでに一覧にある相手です。'); return false;
      }
      if (!confirm(peer+' に自分のコードを送って申請しますか？')) return false;
      await api.send(peer);
      return '申請を送信しました。';
    });
    for (const [title,items] of [
      ['届いた申請',rows.filter(r=>!r.accepted && r.receiver===uid)],
      ['申請中',rows.filter(r=>!r.accepted && r.sender===uid)],
      ['フレンド',rows.filter(r=>r.accepted)]
    ]) {
      if (!items.length && title!=='フレンド') continue;
      add(root,'h2',title+'　'+items.length);
      for (const row of items) {
        const card=add(root,'article','');
        const outgoing=row.sender===uid;
        const peer=outgoing ? row.receiver : row.sender;
        const edit=(action,id,n)=>api.edit(row,action,id,n);
        if (row.accepted) {
          const friend=add(card,'details','','friend-card');
          friend.open=expandedFriends.has(peer);
          friend.ontoggle=()=>{if(friend.open) expandedFriends.add(peer); else expandedFriends.delete(peer);};
          const header=add(friend,'summary','','friend-identity');
          const avatar=add(header,'img','');
          avatar.alt='';
          avatar.width=avatar.height=44;
          showAvatar(avatar,'');
          const name=add(header,'strong','フレンド');
          const sections=add(friend,'div','','friend-sections');
          const details=add(sections,'details','');
          add(details,'summary','プロフィール');
          const bio=add(details,'p','プロフィールを確認中…','friend-bio');
          add(details,'small','フレンドコード '+peer,'profile-code');
          Promise.resolve(api.profile?.(peer)).then(profile=>{
            if (!active()) return;
            if (!profile) { bio.textContent='プロフィールは未設定です。'; return; }
            name.textContent=profile.nickname+'　'+serial(profile.number);
            showAvatar(avatar,profile.avatar);
            bio.textContent=profile.bio || '自己紹介は未設定です。';
          }).catch(()=>{
            if (active()) bio.textContent='プロフィールを読み込めません。';
          });
          const mine=outgoing ? row.sent : row.received;
          const hidden=outgoing ? row.sentHidden : row.receivedHidden;
          const theirs=outgoing ? row.received : row.sent;
          const progress=add(sections,'details','');
          progress.open=expandedProgress.has(peer);
          progress.ontoggle=()=>{if(progress.open) expandedProgress.add(peer); else expandedProgress.delete(peer);};
          add(progress,'summary','進捗');
          const list=add(progress,'ul','','friend-progress');
          for (const [id,n] of Object.entries(theirs)) {
            const goals=works.find(work=>work[0]===id)?.slice(3) ?? [];
            const achieved=goals.filter(([target])=>n>=target);
            const item=add(list,'li',label(id,n));
            if (id === 'tongtian') {
              const value = sharedTowerCount(n);
              if (value !== null) progressBar(item,id,value,sharedTowerCount(ownProgress[id]) ?? undefined);
              continue;
            }
            progressBar(item,id,n,ownProgress[id]);
            if (goals.length) add(item,'small','実績 '+achieved.length+' / '+goals.length+
              (achieved.length ? ' ・ '+achieved.map(([,title])=>title).join('、') : ''));
          }
          if (!list.childElementCount) add(progress,'p','共有された進捗はありません。');
          const settings=add(sections,'details','');
          settings.open=expandedSettings.has(peer);
          settings.ontoggle=()=>{
            if (settings.open) expandedSettings.add(peer);
            else expandedSettings.delete(peer);
          };
          add(settings,'summary','自動共有の設定');
          const options=add(settings,'ul','','friend-sharing');
          for (const id of Object.keys(units)) {
            const privateWork=hidden?.includes(id);
            const line=add(options,'li','','friend-sharing-row');
            const work=add(line,'div','');
            add(work,'strong',titles[id]);
            if (!privateWork) {
              const state=Object.hasOwn(mine,id) ? progressLabel(id,mine[id]) : '共有対象の記録なし';
              add(work,'small',state);
            }
            const toggle=add(line,'button','','friend-switch');
            toggle.type='button';
            toggle.setAttribute('role','switch');
            toggle.setAttribute('aria-checked',String(!privateWork));
            toggle.setAttribute('aria-label',titles[id]+'の進捗を公開');
            add(toggle,'span',privateWork?'非公開':'公開').setAttribute('aria-hidden','true');
            add(toggle,'span','','friend-switch-track').setAttribute('aria-hidden','true');
            const switchId=peer+':'+id;
            if (switchId===focusId) focus=toggle;
            toggle.onclick=()=>run(()=>edit(privateWork?'enable':'hide',id),switchId);
          }
          const actions=add(settings,'div','','friend-card-actions');
          button(actions,'フレンド解除',()=>confirm('このフレンドを解除しますか？') && edit('remove'),true);
        } else {
          add(card,'small',peer,'profile-code');
          if (!outgoing) button(card,'承認',()=>confirm(peer+' の申請を承認しますか？') && edit('accept'));
          const remove=outgoing?'申請を取り消す':'拒否';
          button(card,remove,()=>confirm(peer+'\n「'+remove+'」を実行しますか？') && edit('remove'),true);
        }
      }
    }
    return focus;
  }
  root.inert=false;
  await run(()=>{});
}

if (typeof document!=='undefined') {
  const root=document.querySelector('#friends');
  const status=document.querySelector('#status');
  observeAccount((user,app,active)=>{
    applyTheme(document.body,user,app,active);
    return render(root,status,user,app,active);
  }).catch(()=>{
    status.textContent='ログイン状態を確認できません。再読み込みしてください。';
  });
}
