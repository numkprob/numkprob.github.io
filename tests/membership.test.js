import test from 'node:test';
import assert from 'node:assert/strict';
import {allocate,serial,showBadge,showProfile} from '../membership.js';
import {editProfile} from '../profiles.js';
import {applyTheme,editTheme} from '../theme.js';

test('テーマはアカウント別に読み込み、プレビューして保存する',async()=>{
  const nodes={};
  const doc={body:{dataset:{}}};
  const root={ownerDocument:doc,querySelector:key=>nodes[key]??={}};
  const saved=[];
  const open=async (_,uid)=>({
    read:async()=>uid==='a'?'night':'linen',
    save:async theme=>saved.push([uid,theme])
  });
  await editTheme(root,{uid:'a'},null,()=>true,open);
  assert.equal(doc.body.dataset.theme,'night');
  nodes.select.value='mist';
  nodes.select.onchange();
  assert.equal(doc.body.dataset.theme,'mist');
  assert.deepEqual(saved,[]);
  await nodes.button.onclick();
  assert.deepEqual(saved,[['a','mist']]);
  await applyTheme(doc.body,{uid:'a'},null,()=>true,async()=>({read:async()=>saved[0][1]}));
  assert.equal(doc.body.dataset.theme,'mist');
  await editTheme(root,{uid:'b'},null,()=>true,open);
  assert.equal(doc.body.dataset.theme,'linen');
  await editTheme(root,null);
  assert.equal(doc.body.dataset.theme,'paper');
});

test('本人用と公開用のプロフィール内容が一致し、設定はボタンで開く',async()=>{
  const nodes={};
  const node=key=>nodes[key]??={setAttribute(){},focus(){}};
  const root={querySelector:node,ownerDocument:{querySelector:node},reset(){}};
  const existing={number:1,nickname:'テストの名前',bio:'テストの紹介',avatar:'data:image/jpeg;base64,AA=='};
  const api={read:async()=>existing,save:async(_,next)=>Object.assign(existing,next)};
  await editProfile(root,{uid:'demo'},null,()=>true,async()=>api,async()=>({number:1}));
  assert.equal(root.hidden,true);
  assert.equal(nodes['#identity-name'].textContent,existing.nickname);
  assert.equal(nodes['#identity-bio'].textContent,existing.bio);
  assert.equal(nodes['#identity-avatar'].src,existing.avatar);
  nodes['#edit-profile'].onclick();
  assert.equal(root.hidden,false);
  nodes['[name=nickname]'].value='変更後';
  await root.onsubmit({preventDefault(){}});
  assert.equal(nodes['#identity-name'].textContent,'変更後');
  nodes['#edit-profile'].onclick();
  assert.equal(root.hidden,true);
});

test('プロフィール取得が拒否されても入力でき、既存プロフィールを上書きしない',async()=>{
  const nodes={};
  const root={querySelector:key=>nodes[key]??={},reset(){}};
  const api={
    async read(){throw Error('unavailable');},
    async save(uid,data,requireAbsent){
      assert.equal(uid,'profile-owner');
      assert.equal(data.nickname,'入力した名前');
      assert.equal(requireAbsent,true);
      throw Error('existing-profile');
    }
  };
  await editProfile(root,{uid:'profile-owner'},null,()=>true,async()=>api,async()=>({number:1}));
  assert.equal(nodes.fieldset.disabled,false);
  nodes['[name=nickname]'].value='入力した名前';
  await root.onsubmit({preventDefault(){}});
  assert.equal(nodes.fieldset.disabled,false);
  assert.equal(nodes['[name=nickname]'].value,'入力した名前');
  assert.match(nodes['[role=status]'].textContent,/保存済みのプロフィールがあります/);
});

test('予約2件・一般連番・上限',()=>{
  assert.equal(serial(allocate({last:1},{number:1}).number),'No.00001');
  assert.equal(serial(allocate({last:1},{number:99999}).number),'No.99999');
  assert.equal(serial(allocate({last:1}).number),'No.00002');
  assert.throws(()=>allocate({last:99998}));
  assert.throws(()=>allocate({admin:true},{number:99999}));
  assert.throws(()=>allocate({},{number:99}));
});

test('ヘッダーとプロフィールの表示、ログアウト後の遅延応答',async()=>{
  const nodes={};
  const root={querySelector:key=>nodes[key]??={},classList:{toggle(){}},setAttribute(){}};
  let signed=true;
  const args=[root,{},null,()=>signed,async()=>({number:99999,registered:{toDate:()=>new Date()}})];
  await showBadge(...args);
  assert.equal(nodes.span.textContent,'No.99999');
  assert.equal(nodes.img.hidden,false);
  await showProfile(...args,async()=>'3 / 12');
  assert.match(nodes['#number'].textContent,/管理・テスト用/);
  assert.equal(nodes['#earned'].textContent,'3 / 12');
  const old=showBadge(...args);
  signed=false;
  await showBadge(root,null);
  await showProfile(root,null);
  await old;
  assert.equal(nodes.span.textContent,'マイページ');
  assert.equal(nodes.img.hidden,true);
  assert.equal(nodes['#number'].textContent,'');
  assert.equal(nodes['#earned'].textContent,'');
});

test('Firestore 登録番号の予約・同時更新・改ざん拒否',{skip:process.env.FRIENDS_EMULATOR!=='1'},async()=>{
  const base='projects/demo-portfolio/databases/(default)/documents';
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const names=['personal','admin','other','another'];
  const tag=crypto.randomUUID();
  const uid=i=>tag+i;
  const email=i=>names[i]+'@example.invalid';
  const int=integerValue=>({integerValue});
  const flag={booleanValue:true};
  async function api(i,path,body,status=200,verified=true,provider='google.com') {
    const token=i===null?'owner':encode({alg:'none'})+'.'+encode({
      sub:uid(i),user_id:uid(i),aud:'demo-portfolio',iat:1,exp:4102444800,
      email:email(i),email_verified:verified,iss:'https://securetoken.google.com/demo-portfolio',
      firebase:{sign_in_provider:provider}
    })+'.';
    const res=await fetch('http://127.0.0.1:8198/v1/'+base+path,{
      method:body?'POST':'GET',body:body ? JSON.stringify(body) : undefined,
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}
    });
    assert.equal(res.status,status,(await res.text()).slice(0,450));
  }
  const write=(path,fields)=>({update:{name:base+'/'+path,fields}});
  const counter=fields=>write('registry/counter',fields);
  const member=(i,n)=>({...write('members/'+uid(i),{number:int(n)}),
    updateTransforms:[{fieldPath:'registered',setToServerValue:'REQUEST_TIME'}]});
  const commit=(i,writes,...rest)=>api(i,':commit',{writes},...rest);
  const seed=names.slice(0,2).map((_,i)=>write('reservations/'+email(i),{number:int(i?99999:1)}));
  await commit(null,[counter({last:int(1)}),...seed]);
  await api(0,'/members/'+uid(0),null,404);
  await api(0,'/reservations/'+email(0),null,403,true,'google');
  await api(0,'/reservations/'+email(0),null,403,true,'password');
  await api(0,'/reservations/'+email(0));
  await api(2,'/reservations/'+email(0),null,403);
  await api(2,'/reservations/'+email(2),null,404);
  await commit(2,seed,403);
  const personal=counter({last:int(1),personal:flag});
  const both={last:int(1),personal:flag,admin:flag};
  await commit(0,[personal,member(0,1)],403,false);
  await commit(2,[personal,member(2,1)],403);
  await commit(0,[member(0,1)],403);
  await commit(0,[personal,member(0,1)]);
  await commit(2,[counter(both),member(2,99999)],403);
  await commit(1,[counter(both),member(1,99999)]);
  await api(0,'/members/'+uid(0));
  await api(1,'/members/'+uid(0),null,403);
  await commit(1,[member(1,1)],403);
  const next=n=>counter({...both,last:int(n)});
  await commit(2,[next(2)],403);
  await commit(2,[next(3),member(2,3)],403);
  await commit(2,[next(2),member(2,2)]);
  await commit(3,[next(2),member(3,2)],403);
  await commit(3,[next(3),member(3,3)]);

  const profilePath='profiles/'+uid(0);
  const str=stringValue=>({stringValue});
  const preferencePath='preferences/'+uid(0);
  await commit(1,[write(preferencePath,{theme:str('night')})],403);
  await commit(0,[write(preferencePath,{theme:str('custom')})],403);
  await commit(0,[write(preferencePath,{theme:str('night'),nickname:str('test')})],403);
  await commit(0,[write(preferencePath,{theme:str('night')})]);
  await api(0,'/'+preferencePath);
  await api(1,'/'+preferencePath,null,403);
  const fields={number:int(1),nickname:str('試験用'),bio:str('紹介'),avatar:str('data:image/jpeg;base64,AA==')};
  const profile=extra=>write(profilePath,{...fields,...extra});
  await commit(0,[profile({number:int(99999)})],403);
  await commit(0,[profile({email:str(email(0))})],403);
  await commit(0,[profile({avatar:str('https://example.invalid/avatar.jpg')})],403);
  await commit(1,[profile()],403);
  await commit(0,[profile()]);
  await api(0,'/'+profilePath);
  await api(1,'/'+profilePath,null,403);
  const pair='friendships/'+[uid(0),uid(1)].sort().join('_');
  for(const accepted of [false,true]) {
    await commit(null,[write(pair,{sender:str(uid(1)),receiver:str(uid(0)),accepted:{booleanValue:accepted}})]);
    await api(1,'/'+profilePath,null,accepted?200:403);
    await api(2,'/'+profilePath,null,403);
  }
  await commit(null,[{delete:base+'/'+pair}]);
  await api(1,'/'+profilePath,null,403);
  await commit(1,[{delete:base+'/'+profilePath}],403);
  await commit(0,[{delete:base+'/'+profilePath}]);
  await api(0,'/'+profilePath,null,404);
});
