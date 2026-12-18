import test from 'node:test';
import assert from 'node:assert/strict';
import {invitation,change,render} from '../friends.js';

const suffix=crypto.randomUUID().replaceAll('-','').slice(0,27);
const a='a'+suffix, b='b'+suffix, c='c'+suffix;
const {id,data}=invitation(a,b,null);

test('申請・承認・相手別の集計',()=>{
  assert.equal(id,invitation(b,a,null).id);
  for (const peer of [a,'', 'name@example.org','../other']) assert.throws(()=>invitation(a,peer,null));
  assert.throws(()=>change(data,a,'accept'));
  assert.throws(()=>change(data,b,'sync',null,{issho:1}));
  const row={...data,...change(data,b,'accept')};
  assert.deepEqual(change(row,a,'sync',null,{climbtrack:2,issho:0}),{sent:{climbtrack:2}});
  assert.deepEqual(change(row,b,'hide','issho'),{received:{},receivedHidden:['issho']});
  assert.deepEqual(change({...row,receivedHidden:['issho']},b,'sync',null,{issho:3}),{});
  assert.deepEqual(change({...row,receivedHidden:['issho']},b,'enable','issho'),{received:{},receivedHidden:[]});
  assert.throws(()=>change(row,c,'remove'));
  assert.throws(()=>change(row,b,'sync',null,{memo:2}));
  for(const n of [-1,1.2,NaN,{},'1']) assert.throws(()=>change(row,a,'sync',null,{issho:n}));
});

test('画面で相手と数値を確認し、自動共有・非公開・再開・ログアウト',async t=>{
  function element(tag) {
    return {tag,children:[],style:{},attributes:{},
      setAttribute(name,value){this.attributes[name]=value;},
      focus(){this.focused=true;},
      append(node){this.children.push(node);},
      replaceChildren(){this.children=[];},
      get childElementCount(){return this.children.length;},
      all(){return [this,...this.children.flatMap(item=>item.all())];}};
  }
  globalThis.document={createElement:element};
  t.after(()=>{delete globalThis.document; delete globalThis.confirm;});
  const root=element('div'), status={};
  const row={...data,accepted:true,received:{issho:8}};
  const writes=[];
  const api={list:async()=>[row],
    profile:async()=>({number:99999,nickname:'テスト',bio:'自己紹介',avatar:'data:image/jpeg;base64,AA=='}),
    edit:async(_,action,key,n)=>{
    writes.push(action);
    const patch=change(row,a,action,key,n);
    Object.assign(row,patch);
    return patch;
  }};
  const click=text=>root.all().find(el=>el.tag==='button' && el.textContent===text).onclick();
  const towerSwitch=()=>root.all().find(el=>el.attributes.role==='switch' && el.attributes['aria-label']==='通天塔の進捗を公開');
  await render(root,status,{uid:a,email:'private'},null,()=>true,async()=>api,async(_,__,id)=>id==='tongtian'?3:0);
  assert.ok(root.all().some(el=>el.textContent?.includes('8回プレイ')));
  assert.ok(root.all().some(el=>el.textContent==='テスト　No.99999'));
  assert.ok(root.all().some(el=>el.textContent==='自己紹介'));
  assert.ok(root.all().some(el=>el.tag==='img' && el.src==='data:image/jpeg;base64,AA=='));
  assert.ok(root.all().some(el=>el.textContent?.includes('実績 3 / 5')));
  assert.ok(root.all().some(el=>el.textContent?.includes('◆ 自分 0')));
  assert.ok(root.all().some(el=>el.className==='progress-ratio' && el.textContent==='8 / 20'));
  assert.equal(root.all().find(el=>el.className==='friend-card').open,false);
  assert.equal(root.all().find(el=>el.className==='friend-invite').open,false);
  assert.ok(root.all().some(el=>el.className==='progress-marker' && el.style.left==='0%'));
  assert.ok(!root.all().some(el=>el.textContent?.includes('private')));
  assert.deepEqual(writes,['sync']);
  assert.deepEqual(row.sent,{tongtian:3});
  assert.equal(towerSwitch().attributes['aria-checked'],'true');
  await towerSwitch().onclick();
  assert.deepEqual(row.sentHidden,['tongtian']);
  assert.equal(towerSwitch().attributes['aria-checked'],'false');
  assert.equal(towerSwitch().focused,true);
  await click('一覧を更新');
  assert.deepEqual(row.sent,{});
  await towerSwitch().onclick();
  assert.equal(towerSwitch().attributes['aria-checked'],'true');
  assert.deepEqual(row.sent,{tongtian:3});
  await render(root,status,null);
  assert.equal(root.childElementCount,0);
});

// Fixed loopback and demo project only. Run against a fresh emulator with firestore.rules.
test('Firestore 権限と再申請',{skip:process.env.FRIENDS_EMULATOR!=='1'},async()=>{
  const base='projects/demo-portfolio/databases/(default)/documents';
  const pair='/friendships/'+id;
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  async function request(uid,path,body,expected=200,method=body?'POST':'GET') {
    const headers={'Content-Type':'application/json'};
    if(uid) headers.Authorization='Bearer '+encode({alg:'none'})+'.'+encode({
      sub:uid,user_id:uid,aud:'demo-portfolio',iat:1,exp:4102444800,
      iss:'https://securetoken.google.com/demo-portfolio',firebase:{sign_in_provider:'google.com'}
    })+'.';
    const res=await fetch('http://127.0.0.1:8198/v1/'+base+path,{method,headers,body:JSON.stringify(body)});
    const text=await res.text();
    assert.equal(res.status,expected,method+' '+path+' '+text.slice(0,450));
    return JSON.parse(text);
  }
  const write=(uid,fields,status=200,create=false,path=pair)=>request(uid,':commit',{writes:[{
    update:{name:base+path,fields},
    ...(create?{updateTransforms:[{fieldPath:'created',setToServerValue:'REQUEST_TIME'}]}
      :{updateMask:{fieldPaths:Object.keys(fields)}})
  }]},status);
  const map=fields=>({mapValue:{fields}});
  const str=stringValue=>({stringValue});
  const num=integerValue=>({integerValue});
  const accepted={accepted:{booleanValue:true}};
  const invite={sender:str(a),receiver:str(b),accepted:{booleanValue:false},sent:map({}),received:map({})};
  const share={sent:map({issho:num(3)})};
  const remove=(uid,status)=>request(uid,pair,undefined,status,'DELETE');
  await write(c,invite,403,true);
  await write(a,{...invite,...accepted},403,true);
  await write(a,{...invite,...share},403,true);
  await write(a,invite,403,true,pair+'x');
  await write(a,invite,200,true);
  await request(b,pair);
  await request(c,pair,undefined,403);
  await request(null,pair,undefined,403);
  await request(a,':runQuery',{structuredQuery:{from:[{collectionId:'friendships'}]}},403);
  for(const [uid,key] of [[a,'sender'],[b,'receiver']]) {
    const result=await request(uid,':runQuery',{structuredQuery:{from:[{collectionId:'friendships'}],
      where:{fieldFilter:{field:{fieldPath:key},op:'EQUAL',value:str(uid)}}}});
    assert.equal(result[0].document.name,base+pair);
  }
  await write(a,accepted,403);
  await write(c,accepted,403);
  await write(a,share,403);
  await write(b,{...accepted,...share},403);
  await remove(c,403);
  await remove(b);
  await write(a,invite,200,true);
  await remove(a);
  await write(a,invite,200,true);
  await write(b,accepted);
  await write(a,share);
  await write(b,{received:map({climbtrack:num(4)})});
  await write(b,{sent:map({})},403);
  await write(c,{sent:map({})},403);
  await write(a,{receiver:str(c)},403);
  for(const bad of [{memo:str('test')},{photo:str('test')},{email:str('test')},{issho:str('test')},{issho:num(-1)}])
    await write(a,{sent:map(bad)},403);
  assert.equal((await request(b,pair)).fields.sent.mapValue.fields.issho.integerValue,'3');
  const hidden=arrayValue=>({arrayValue:{values:arrayValue.map(str)}});
  await write(b,{sentHidden:hidden(['issho'])},403);
  await write(a,{sentHidden:hidden(['memo'])},403);
  await write(a,{sentHidden:hidden(['issho'])},403);
  await write(a,{sentHidden:hidden(['issho']),sent:map({})});
  await write(a,share,403);
  await write(a,{sentHidden:hidden([]),...share});
  await request(b,'/users/'+a+'/saves/issho',undefined,403);
  await write(a,{sent:map({})});
  await write(a,share);
  await remove(a);
  await request(b,pair,undefined,403);
  await write(a,invite,200,true);
  await write(b,accepted);
  const fresh=(await request(a,pair)).fields;
  for(const key of ['sent','received']) assert.deepEqual(fresh[key].mapValue.fields??{},{});
  await remove(b);
  await write(b,{...invite,sender:str(b),receiver:str(a)},200,true);
  await write(a,accepted);
  await write(b,{sent:map({tongtian:num(2),branchline:num(3),shutterbiyori:num(4),
    climbtrack:num(5),kaggle:num(6),issho:num(7)})});
  await remove(b);
});
