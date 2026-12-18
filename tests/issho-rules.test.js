import test from 'node:test'
import assert from 'node:assert/strict'

// Dedicated, local demo database only. No production credentials.
test('蓄積モードの招待・参加期間・本人回答を実ルールで検証', {skip:process.env.FRIENDS_EMULATOR!=='1'}, async () => {
  const base = 'projects/demo-portfolio/databases/(default)/documents'
  const suffix = crypto.randomUUID().replaceAll('-','').slice(0,19)
  const [a,b,c,d,id] = [...'abcdg'].map(x=>x+suffix)
  const group = '/isshoGroups/'+id
  const invite = u=>'/isshoInvites/'+id+'_'+u
  const round = group+'/rounds/one'
  const answer = u=>round+'/answers/'+u
  const encode = x=>Buffer.from(JSON.stringify(x)).toString('base64url')
  async function api(uid,path,body,status=200) {
    const token = uid==='owner' ? uid : encode({alg:'none'})+'.'+encode({
      sub:uid,user_id:uid,aud:'demo-portfolio',iat:1,exp:4102444800,
      email:uid+'@example.invalid',email_verified:true,iss:'https://securetoken.google.com/demo-portfolio',
      firebase:{sign_in_provider:'google.com'}
    })+'.'
    const res = await fetch('http://127.0.0.1:8198/v1/'+base+path,{
      method:body?'POST':'GET',body:JSON.stringify(body),
      headers:{...(uid?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'}
    })
    const result = await res.json()
    assert.equal(res.status,status,path+' '+JSON.stringify(result).slice(0,350))
    return result
  }
  const str = stringValue=>({stringValue})
  const num = integerValue=>({integerValue})
  const map = fields=>({mapValue:{fields}})
  const put = (path,fields,time=[],mask)=>({
    update:{name:base+path,fields},
    updateTransforms:time.map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'})),
    ...(mask?{updateMask:{fieldPaths:mask}}:{})
  })
  const del = path=>({delete:base+path})
  const commit = (uid,write,status)=>api(uid,':commit',{writes:[].concat(write)},status)
  const get = (uid,path,status)=>api(uid,path,undefined,status)
  const query = (uid,path,collectionId,fieldPath,value,op='EQUAL',status)=>api(uid,path+':runQuery',{
    structuredQuery:{from:[{collectionId}],where:{fieldFilter:{field:{fieldPath},op,value}},
      ...(collectionId==='rounds'?{orderBy:[{field:{fieldPath:'created'},direction:'DESCENDING'}],limit:10}:{})}
  },status)
  const link = u=>'/friendships/'+a+'_'+u
  await commit('owner',[
    ...[a,b,c,d].map((u,i)=>put('/members/'+u,{number:num(i+2)})),
    ...[b,c].map(u=>put(link(u),{sender:str(a),receiver:str(u),accepted:{booleanValue:true}}))
  ])
  const name = str('テスト'), kind = str('friends')
  const create = people=>put(group,{name,kind,people:map(people)},['joined.'+a])
  await commit(null,create({[a]:num(2)}),403)
  const guest = 'z'+suffix
  await commit(guest,put(group,{name,kind,people:map({[guest]:num(2)})},['joined.'+guest]),403)
  await commit(a,create({[a]:num(2),[b]:num(3)}),403)
  await commit(a,create({[a]:num(2)}))
  const roster = async()=> (await get(a,group)).fields
  const since = (await roster()).joined.mapValue.fields[a]
  const send = u=>put(invite(u),{group:str(id),name,kind,sender:str(a),receiver:str(u),number:num(2),since})
  const join = (u,n)=>[put(group,{people:map({[u]:num(n)})},['joined.'+u],['people.'+u]),del(invite(u))]
  const leave = u=>put(group,{},[],['people.'+u,'joined.'+u])
  await commit(a,send(d),403)
  await commit(b,join(b,3),403)
  await commit(a,send(b))
  await get(b,group,403)
  await get(c,invite(b),403)
  await query(b,'','isshoInvites','receiver',str(b))
  await commit(b,del(invite(b)))
  await commit(b,join(b,3),403)
  await commit(a,send(b))
  await commit(a,join(b,3),403)
  await commit(b,join(b,9),403)
  await commit(b,join(b,3)[0],403)
  await commit(b,join(b,3))
  await get(b,invite(b),403)
  await query(b,'','isshoGroups','people.'+b,num(3))
  await query(c,'','isshoGroups','people.'+b,num(3),'EQUAL',403)
  await commit(a,leave(b),403)
  const {people,joined} = await roster()
  const topic = {people,joined,host:str(a),question:num(0)}
  await commit(b,put(round,topic,['created']),403)
  await commit(a,put(round,{...topic,question:num(12)},['created']),403)
  await commit(a,put(round,{...topic,created:since}),403)
  await commit(a,put(round,topic,['created']))
  const save = (u,choice='A')=>put(answer(u),{choice:str(choice)},['saved'])
  await commit(a,save(b),403)
  await commit(b,save(b,'X'),403)
  await commit(b,put(answer(b),{choice:str('B'),saved:since}),403)
  await commit(b,save(b))
  await commit(b,save(b,'B'),403)
  await commit(a,del(answer(b)),403)
  await get(a,answer(b))
  await get(null,answer(b),403)
  await get(c,group,403)
  await get(c,answer(b),403)
  await api(c,round+':runQuery',{structuredQuery:{from:[{collectionId:'answers'}]}},403)
  const history = (u,time,status)=>query(u,group,'rounds','created',time,'GREATER_THAN',status)
  assert.ok((await history(b,joined.mapValue.fields[b]))[0].document)
  await api(a,round+':runQuery',{structuredQuery:{from:[{collectionId:'answers'}]}})
  const slot = group+'/live/current'
  const ballot = u=>group+'/isshoBallots/'+u
  const begin = put(slot,{joined,question:num(1),ready:map({}),shown:{nullValue:null}},['started'])
  await get(b,slot,404)
  await commit(a,begin)
  const {started} = (await get(b,slot)).fields
  const expires = {timestampValue:new Date(Date.parse(started.timestampValue)+3600000).toISOString()}
  const vote = (u,choice)=>[
    put(ballot(u),{started,expires,choice:str(choice)}),
    put(slot,{ready:map({[u]:started})},[],['ready.'+u])
  ]
  const reveal = put(slot,{},['shown'],['shown'])
  await commit(b,begin,403)
  await commit(b,vote(a,'B'),403)
  await commit(a,vote(a,'X'),403)
  await commit(a,vote(a,'A')[0],403)
  await commit(a,vote(a,'A')[1],403)
  await commit(a,vote(a,'A'))
  await commit(a,vote(a,'B'),403)
  await get(b,ballot(a),403)
  await get(c,slot,403)
  await commit(b,reveal,403)
  await commit(b,vote(b,'pass'))
  await get(b,ballot(a),403)
  await commit(b,reveal)
  assert.deepEqual((await get(b,ballot(a))).fields.choice,str('A'))
  assert.deepEqual((await get(a,ballot(b))).fields.choice,str('pass'))
  await commit(b,vote(b,'B'),403)
  // Shift the clock of a fresh fixture to exercise absent players and stale writes.
  const earlier = ms=>({timestampValue:new Date(Date.now()-ms).toISOString()})
  const reset = async stamp=>commit('owner',put(slot,{...begin.update.fields,started:stamp}))
  const delayed = earlier(65000)
  await reset(delayed)
  await commit(a,vote(a,'A'),403)
  await commit(b,reveal)
  await get(b,ballot(a),403)
  await reset(earlier(610000))
  await commit(a,reveal,403)
  await commit(b,begin)
  await commit(a,send(c))
  await commit(c,join(c,4))
  await get(c,slot,403)
  await get(a,ballot(b),403)
  const updated = (await roster()).joined
  await commit(c,put(slot,{...begin.update.fields,joined:updated},['started']))
  await get(b,slot)
  await get(c,round,403)
  await get(c,answer(b),403)
  await history(c,since,403)
  assert.ok(!(await history(c,(await roster()).joined.mapValue.fields[c]))[0].document)
  await commit(c,save(c),403)
  await commit(a,save(a),403)
  await commit(b,leave(b))
  await get(b,group,403)
  await get(b,answer(b),403)
  await commit(a,send(b))
  await commit(b,join(b,3))
  await get(b,answer(b),403)
  await get(b,slot,403)
  await get(b,ballot(a),403)
  await commit(b,del(answer(b)))
  await get(a,answer(b),404)
  await commit(b,leave(b))
  await commit(a,send(b))
  await commit('owner',del(link(b)))
  await commit(b,join(b,3),403)
})
