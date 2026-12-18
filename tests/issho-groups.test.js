import test from 'node:test'
import assert from 'node:assert/strict'
import {mountGroups} from '../games/issho/groups.js'
import {sameMembers,topicCategories,topics} from '../games/issho/topics.js'

const time = {toDate:()=>new Date(2026,11,19),isEqual:other=>other===time}
const group = {name:'夜ふかし組',kind:'friends',people:{me:2,you:3},joined:{me:time,you:time},ref:'g'}
test('関係別のお題と再参加の識別',()=>{
  for (const [kind,deck] of Object.entries(topics)) {
    assert.equal(deck.length,12)
    assert.equal(new Set(deck.map(row=>row[0])).size,12)
    assert.ok(deck.every(row=>row.length===3 && row.every(Boolean) && row[1]!==row[2]))
    assert.equal(topicCategories[kind].length,deck.length)
  }
  assert.equal(sameMembers(group,group),true)
  assert.equal(sameMembers(group,{joined:{me:time,you:{}}}),false)
  assert.equal(sameMembers(group,{joined:{me:time}}),false)
})

function screen(t) {
  function createElement(tag) {
    return {tag,children:[],focus(){},setAttribute(){},removeAttribute(){},
      replaceChildren(){this.children=[]},
      append(node){this.children.push(node)},
      all(){return [this,...this.children.flatMap(el=>el.all())]}}
  }
  globalThis.document = {createElement}
  globalThis.confirm = ()=>true
  t.after(()=>{delete globalThis.document; delete globalThis.confirm})
  const root = createElement('section')
  const texts = ()=>root.all().map(el=>el.textContent).join(' ')
  const click = async text=>{
    const el = root.all().find(el=>el.tag==='button' && el.textContent.includes(text))
    assert.ok(el,text+' がありません '+texts())
    await el.onclick()
  }
  const select = value=>{
    const el = root.all().find(el=>el.tag==='select')
    el.value = value
    el.onchange()
  }
  return {root,texts,click,select}
}

test('1台の匿名投票とパスは送信せず、お題公開後に本人が確認した回答のみ保存・再読込・削除',async t=>{
  const {root,texts,click} = screen(t)
  const calls = [], answers = []
  let round
  const store = {
    uid:'me',number:2,mine:()=>[group],inbox:()=>[],
    publish:(g,question)=>{
      calls.push(['publish',question])
      round = {...g,host:'me',question,created:time,ref:'r'}
      return 'r'
    },
    read:ref=>ref==='r'?round:group,history:()=>[round],answers:()=>answers,
    save:(r,choice)=>{calls.push(['save',choice]); answers.push({id:'me',choice,saved:time})},
    remove:()=>{calls.push(['delete']); answers.pop()}
  }
  await mountGroups(root,store,()=>true)
  await click(group.name)
  await click('1台を回して')
  await click('お題を見る')
  await click('A　')
  assert.doesNotMatch(texts(),/票|A　/)
  await click('お題を見る')
  await click('パス')
  await click('結果を見る')
  assert.match(texts(),/1票.*0票/)
  assert.deepEqual(calls,[])
  await click('お題だけ')
  await click('自分の回答')
  await click('保存せずパス')
  const title = topics.friends[round.question][0]
  await click(title)
  globalThis.confirm = ()=>false
  await click('B　')
  assert.deepEqual(calls,[['publish',round.question]])
  globalThis.confirm = ()=>true
  await click('B　')
  assert.match(texts(),/No.00002/)
  await mountGroups(root,store,()=>true)
  await click(group.name)
  await click('記録を見る')
  await click(title)
  assert.ok(texts().includes(topics.friends[round.question][2]))
  await click('自分の回答を削除')
  assert.match(texts(),/まだありません/)
  assert.deepEqual(calls,[['publish',round.question],['save','B'],['delete']])
})

test('グループ作成、フレンド招待、参加、辞退、退出とセッション失効',async t=>{
  const {root,click} = screen(t)
  const calls = []
  let active = true
  const store = {
    uid:'me',number:2,mine:()=>[group],inbox:()=>[{...group,number:3}],
    create:(name,kind)=>calls.push([name,kind]),read:()=>group,
    friends:()=>[{peer:'other',profile:{nickname:'仲間',number:4}}],
    invite:(g,peer)=>calls.push(peer),
    respond:(i,accept)=>calls.push(accept),leave:g=>calls.push(g.name)
  }
  await mountGroups(root,store,()=>active)
  await click('参加する')
  await click('辞退する')
  await click('グループを作る')
  root.all().find(el=>el.tag==='input').value=' 夜の会 '
  root.all().find(el=>el.tag==='select').value='pair'
  await click('作成する')
  await click('フレンドを招待')
  await click('仲間')
  await click('退出する')
  active = false
  await click('参加する')
  assert.deepEqual(calls,[true,false,['夜の会','pair'],'other',group.name])
})

test('アルバムの共有回答、カテゴリ別ガイドと10件をまたいだ同じお題の比較',async t=>{
  const {root,texts,click,select} = screen(t)
  const stamp = day=>({toDate:()=>new Date(2026,11,day),isEqual:other=>other===time})
  const recent = {...group,created:stamp(19),host:'me',question:0,ref:'recent'}
  const meal = {...recent,question:1,ref:'meal'}
  const older = {...recent,created:stamp(6),ref:'older'}
  const blank = {...recent,question:3,ref:'blank'}
  const unshared = Array.from({length:8},(_,index)=>({...blank,ref:'blank'+index}))
  const pages = [[recent,meal,...unshared],[older]]
  const answers = {
    recent:[{id:'me',choice:'B',saved:time},{id:'you',choice:'A',saved:time}],
    meal:[{id:'me',choice:'A',saved:time}],
    older:[{id:'me',choice:'A',saved:time}]
  }
  const read = []
  let pagesRead = 0
  const store = {
    uid:'me',number:2,mine:()=>[group],inbox:()=>[],
    read:()=>group,history:(g,last)=>{
      assert.equal(g,group)
      if (last) assert.equal(last,unshared.at(-1))
      pagesRead++
      return pages[last?1:0]
    },
    answers:r=>{read.push(r.ref);return answers[r.ref] ?? []},
    remove:r=>{answers[r.ref] = answers[r.ref].filter(a=>a.id!=='me')}
  }
  await mountGroups(root,store,()=>true)
  await click(group.name)
  assert.deepEqual(read,[])
  await click('価値観アルバム')
  assert.equal(read.length,10)
  assert.match(texts(),/巨大なソファ/)
  assert.match(texts(),/卓球台/)
  assert.doesNotMatch(texts(),/家のテーマ曲/)
  await click('取扱説明書')
  assert.match(texts(),/暮らし.*卓球台.*食事.*山盛り焼きそば/)
  assert.doesNotMatch(texts(),/巨大なソファ/)
  select('you')
  assert.match(texts(),/巨大なソファ/)
  assert.doesNotMatch(texts(),/卓球台|山盛り焼きそば/)
  await click('前と今')
  assert.match(texts(),/まだ2回ありません/)
  assert.equal(pagesRead,1)
  assert.equal(read.length,10)
  await click('さらに前のお題')
  assert.equal(read.length,11)
  assert.match(texts(),/前 ｜ 2026\/12\/6.*巨大なソファ.*今 ｜ 2026\/12\/19.*卓球台/)
  assert.doesNotMatch(texts(),/No\.00003/)
  await click('アルバム')
  await click('このお題を開く')
  await click('自分の回答を削除')
  await click('グループへ戻る')
  await click('価値観アルバム')
  assert.doesNotMatch(texts(),/卓球台/)
})

test('初回・別グループ・招待後と再参加後の境界を引き継いでアルバムを読む',async t=>{
  const {root,texts,click} = screen(t)
  const first = {...group,id:'first'}
  const other = {...group,id:'other',name:'ふたり組',kind:'pair',ref:'other'}
  const returned = {toDate:time.toDate,isEqual:x=>x===returned}
  const rejoined = {...first,joined:{...first.joined,me:returned}}
  const peerReturned = {...first,joined:{...first.joined,you:returned}}
  const round = {...first,question:0,created:time,host:'you',ref:'r'}
  const secondRound = {...round,ref:'r2'}
  const oldRounds = [round,secondRound,...Array.from({length:8},(_,i)=>({...round,ref:'extra'+i}))]
  let current = first
  const history = [], answerReads = []
  const store = {
    uid:'me',number:2,mine:()=>[current,other],inbox:()=>[],
    read:ref=>ref==='other'?other:current,
    history:(g,last)=>{
      history.push([g.id,g.joined.me,last])
      return g===other || g===rejoined ? [] : oldRounds
    },
    answers:r=>{
      answerReads.push(r.ref)
      return r===round || r===secondRound ? [{id:'you',choice:'A',saved:time}] : []
    }
  }
  await mountGroups(root,store,()=>true)
  await click('ふたり組')
  await click('価値観アルバム')
  assert.match(texts(),/共有回答はありません/)
  assert.deepEqual(answerReads,[])
  await click('お題一覧を開く')
  assert.match(texts(),/表示できるお題はありません/)
  await click('グループへ戻る')
  await click('グループ一覧へ')
  await click(first.name)
  current = peerReturned
  await click('価値観アルバム')
  assert.match(texts(),/巨大なソファ/)
  await click('前と今')
  assert.match(texts(),/まだ2回ありません/)
  current = rejoined
  await click('さらに前のお題')
  assert.deepEqual(history.at(-1),['first',returned,undefined])
  assert.equal(answerReads.length,10)
  assert.doesNotMatch(texts(),/巨大なソファ/)
  assert.match(texts(),/0件のお題を確認済み/)
})

test('予想は他人の現参加期間だけ。削除・再参加を答え合わせでも再確認',async t=>{
  const {root,texts,click} = screen(t)
  let current = group
  const r = {...group,question:0,created:time}
  const mine = {id:'me',choice:'A',saved:time}
  const peer = {id:'you',choice:'B',saved:time}
  let answers = [mine,peer,{id:'left',choice:'B',saved:time}]
  const store = {uid:'me',number:2,mine:()=>[group],inbox:()=>[],read:()=>current,
    history:()=>[r],answers:()=>answers}
  await mountGroups(root,store,()=>true)
  await click(group.name)
  await click('あの人なら')
  assert.match(texts(),/No.00003/)
  await click('B　')
  assert.match(texts(),/正解！.*卓球台/)
  await click('グループへ戻る')
  await click('あの人なら')
  answers = [mine]
  await click('A　')
  assert.match(texts(),/変わりました/)
  assert.doesNotMatch(texts(),/卓球台/)
  answers = [peer]
  await click('あの人なら')
  current = {...group,joined:{me:time,you:{isEqual:()=>false}}}
  await click('B　')
  assert.match(texts(),/変わりました/)
  await click('あの人なら')
  assert.match(texts(),/問題はありません/)
})

for (const n of [2,4]) test(n+'端末の合流・パス・再接続・別の人の発表と同期',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const users = ['me','you','three','four'].slice(0,n)
  const g = {...group,kind:n===2?'pair':'friends',
    people:Object.fromEntries(users.map((u,i)=>[u,i+2])),
    joined:Object.fromEntries(users.map(u=>[u,time]))}
  const started = {seconds:1,nanoseconds:0,toDate:()=>new Date()}
  const rows = []
  let s, reads = 0, fail = false
  async function open(uid) {
    const page = screen(t)
    const store = {uid,number:g.people[uid],mine:()=>[g],inbox:()=>[],read:()=>g,
      session:()=>{reads++; if (fail) throw Error('offline'); return s},
      begin:(_,question)=>{ s={question,started,joined:g.joined,ready:{}} },
      vote:(_,session,choice)=>{
        assert.equal(session,s)
        assert.ok(!(uid in s.ready))
        rows.push({id:uid,choice})
        s.ready[uid]=started
      },
      reveal:()=>{s.shown=started},
      results:()=>{assert.ok(s.shown);return rows}
    }
    await mountGroups(page.root,store,()=>true)
    await page.click(group.name)
    await page.click('各自のスマホ')
    return page
  }
  const tick = async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve))}
  const pages = await Promise.all(users.map(open))
  await pages[0].click('お題を出す')
  fail = true
  await tick(5000)
  assert.match(pages[1].texts(),/通信を再確認/)
  fail = false
  await tick(5000)
  for (const [i,p] of pages.entries()) {
    assert.ok(p.texts().includes(topics[g.kind][s.question][0]))
    await p.click(i?'A　':'パス')
    assert.doesNotMatch(p.texts(),/票/)
  }
  await pages[0].click('グループへ戻る')
  pages[0] = await open(users[0])
  assert.match(pages[0].texts(),/送信しました/)
  await pages.at(-1).click('結果を発表')
  await tick(3000)
  for (const p of pages) {
    assert.ok(p.texts().includes((n-1)+'票'))
    assert.match(p.texts(),/パス 1人/)
    await p.click('グループへ戻る')
  }
  const before = reads
  await tick(60000)
  assert.equal(reads,before)
})
