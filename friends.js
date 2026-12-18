import {observeAccount} from './account.js';
import {accountCount} from './cloud.js';
import {titles,check} from './cloud-local.js';
import {profileStore,showAvatar} from './profiles.js';
import {serial} from './membership.js';
import {works} from './achievements.js';

const units = {
  tongtian:'レベル',branchline:'章クリア',shutterbiyori:'題達成',
  climbtrack:'回の練習記録',kaggle:'ステップ完了',issho:'回プレイ'
};
const label = (id,n) => titles[id] + '　' + (id==='tongtian' ? 'レベル '+n : n+units[id]);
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
  check(row.accepted && Object.hasOwn(units,id));
  const key = outgoing ? 'sent' : 'received';
  if (action==='hide') return {[key+'.'+id]:null};
  check(action==='share' && Number.isSafeInteger(n) && n>=0 && n<=9999999);
  return {[key+'.'+id]:n};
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
        else {
          if (action==='hide') patch[Object.keys(patch)[0]]=sdk.deleteField();
          tx.update(row.ref,patch);
        }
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

export async function render(root,status,user,app,active,open=store,count=accountCount) {
  root.replaceChildren();
  if (!user) {
    status.textContent='マイページでログインすると利用できます。';
    return;
  }
  const uid=user.uid;
  let api;
  function button(parent,title,fn,secondary=false) {
    const b=add(parent,'button',title,secondary?'secondary':'');
    b.onclick=()=>run(fn);
  }
  async function run(fn) {
    if (!active() || root.inert) return;
    root.inert=true;
    status.textContent='確認中…';
    try {
      const result=await fn();
      if (!active()) return;
      if (result===false) { status.textContent='操作を中止しました。'; return; }
      api ??= await open(app,uid,active);
      const rows=await api.list();
      if (!active()) return;
      draw(rows);
      status.textContent=result || '最新の一覧を表示しています。';
    } catch {
      if (!active()) return;
      root.replaceChildren();
      status.textContent='状態を確認できません。通信・利用設定を確認して、一覧を再取得してください。';
      button(root,'再取得',()=>{});
    } finally {
      if (active()) root.inert=false;
    }
  }
  function draw(rows) {
    root.replaceChildren();
    const box=add(root,'section','');
    add(box,'h2','あなたのフレンドコード');
    add(box,'p','アカウント固有のIDです。知り合い同士で交換し、承認前に照合してください。');
    add(box,'code',uid);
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
    button(box,'一覧を更新',()=>{},true);
    for (const [title,items] of [
      ['届いた申請',rows.filter(r=>!r.accepted && r.receiver===uid)],
      ['申請中',rows.filter(r=>!r.accepted && r.sender===uid)],
      ['フレンド',rows.filter(r=>r.accepted)]
    ]) {
      add(root,'h2',title+'　'+items.length);
      for (const row of items) {
        const card=add(root,'article','');
        const outgoing=row.sender===uid;
        const peer=outgoing ? row.receiver : row.sender;
        const edit=(action,id,n)=>api.edit(row,action,id,n);
        if (row.accepted) {
          const header=add(card,'div','','friend-identity');
          const avatar=add(header,'img','');
          avatar.alt='';
          avatar.width=avatar.height=44;
          showAvatar(avatar,'');
          const name=add(header,'strong','フレンド');
          const details=add(card,'details','');
          add(details,'summary','プロフィール');
          add(details,'code',peer);
          const bio=add(details,'p','プロフィールを確認中…','friend-bio');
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
          const theirs=outgoing ? row.received : row.sent;
          add(card,'h3','相手の進捗');
          const list=add(card,'ul','');
          for (const [id,n] of Object.entries(theirs)) {
            const goals=works.find(work=>work[0]===id)?.slice(3) ?? [];
            const achieved=goals.filter(([target])=>n>=target);
            const item=add(list,'li',label(id,n));
            if (goals.length) add(item,'small','実績 '+achieved.length+' / '+goals.length+
              (achieved.length ? ' ・ '+achieved.map(([,title])=>title).join('、') : ''));
          }
          if (!list.childElementCount) add(card,'p','共有された進捗はありません。');
          add(card,'h3','この相手に共有中');
          if (!Object.keys(mine).length) add(card,'p','全作品が非公開です。');
          for (const [id,n] of Object.entries(mine)) {
            const line=add(card,'div',label(id,n)+'　');
            button(line,'非公開に戻す',()=>edit('hide',id),true);
          }
          const select=add(card,'select','');
          select.setAttribute('aria-label','共有する作品');
          for (const id of Object.keys(units)) add(select,'option',titles[id]).value=id;
          button(card,'共有内容を確認',async()=>{
            const id=select.value;
            const n=await count(app,uid,id);
            if (!active() || !confirm(peer+' に次の数値を共有・更新しますか？\n'+label(id,n)+'\n未保存の場合は 0 です。')) return false;
            await edit('share',id,n);
            return '選んだ作品の数値を共有しました。';
          });
        } else {
          add(card,'code',peer);
          if (!outgoing) button(card,'承認',()=>confirm(peer+' の申請を承認しますか？') && edit('accept'));
        }
        const remove=row.accepted?'解除':outgoing?'申請を取り消す':'拒否';
        button(card,remove,()=>confirm(peer+'\n「'+remove+'」を実行しますか？'+
          (row.accepted?' 双方の共有数値も消えます。':'')) && edit('remove'),true);
      }
    }
  }
  root.inert=false;
  await run(()=>{});
}

if (typeof document!=='undefined') {
  const root=document.querySelector('#friends');
  const status=document.querySelector('#status');
  observeAccount((...args)=>render(root,status,...args)).catch(()=>{
    status.textContent='ログイン状態を確認できません。再読み込みしてください。';
  });
}
