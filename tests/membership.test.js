import test from 'node:test';
import assert from 'node:assert/strict';
import {allocate,serial,showBadge,showProfile} from '../membership.js';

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
});
