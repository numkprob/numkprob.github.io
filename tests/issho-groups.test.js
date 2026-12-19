import test from 'node:test'
import assert from 'node:assert/strict'
import {mountGroups} from '../games/issho/groups.js'
import {qrMatrix} from '../games/issho/qr.js'
import {createHash} from 'node:crypto'
import {sameMembers,topicCategories,topics,questions,drawQuestion} from '../games/issho/topics.js'

const time = {toDate:()=>new Date(2026,11,19),isEqual:other=>other===time}
const nickname = id=>id==='me'?'ソラ':'ナギ'
test('全400問のタイトルと選択肢、各周で未出題を優先し周の境目でも連続しない',()=>{
  const all = [...questions,...topics.friends,...topics.pair]
  assert.equal(questions.length,100)
  assert.equal(new Set(all.map(q=>q[0])).size,400)
  assert.ok(all.every(row=>row.length===3 && row.every(x=>x.trim()) && row[1]!==row[2]))
  for (const size of [100,150]) {
    let history = [], last
    for (let cycle=0;cycle<3;cycle++) {
      const seen = new Set()
      for (let i=0;i<size;i++) {
        const draw = drawQuestion(size,history)
        assert.notEqual(draw.question,last)
        assert.ok(draw.question>=0 && draw.question<size)
        seen.add(draw.question)
        last = draw.question
        history = draw.seen
      }
      assert.equal(seen.size,size)
    }
  }
  const history = Array.from({length:149},(_,i)=>i)
  assert.equal(drawQuestion(150,history).question,149)
  const next = drawQuestion(100,Array.from({length:100},(_,i)=>i),history.slice(0,9))
  assert.ok(next.question>=9 && next.question!==99)
})
const group = {name:'夜ふかし組',kind:'friends',people:{me:2,you:3},joined:{me:time,you:time},ref:'g'}
test('関係別のお題と再参加の識別',()=>{
  for (const [kind,deck] of Object.entries(topics)) {
    assert.equal(deck.length,150)
    assert.equal(new Set(deck.map(row=>row[0])).size,150)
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

test('招待URLのQRは独立した実装の同じ形式・マスクと一致する',()=>{
  const url = 'https://numkprob.github.io/games/issho/?groups#join=abcdefghijklmnopqrst'
  // Reference generated with npm's qrcode-terminal, version 4-L, mask 0.
  assert.equal(createHash('sha256').update(JSON.stringify(qrMatrix(url))).digest('hex'),
    '2572ce4fbdde5a5cb7828c85e5b143fcf4000bf6a2a192c83bdacee3845c681f')
  assert.throws(()=>qrMatrix('a'.repeat(79)))
})

test('招待者がQRと同じリンクをコピーでき、終了すると最新のメンバーが表示される',async t=>{
  const {root,texts,click} = screen(t)
  const token = 'abcdefghijklmnopqrst'
  const url = 'https://numkprob.github.io/games/issho/?groups#join='+token
  const rects = []
  const original = document.createElement
  document.createElement = tag=>tag==='canvas'
    ? {...original(tag),getContext:()=>({fillRect:(...v)=>rects.push(v)})} : original(tag)
  globalThis.location = {href:'https://numkprob.github.io/games/issho/?groups'}
  let copied, closed
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:s=>{copied=s}}})
  t.mock.method(globalThis,'setTimeout',()=>0)
  t.after(()=>{delete navigator.clipboard; delete globalThis.location})
  const store = {uid:'me',nickname,mine:()=>[group],inbox:()=>[],read:()=>group,friends:()=>[],
    issueQr:(_,alias)=>alias==='ソラ'?token:null,
    closeQr:(_,key)=>{closed=key;return {...group,people:{...group.people,other:4},aliases:{other:'リン'}}}}
  await mountGroups(root,store,()=>true)
  await click(group.name)
  await click('フレンドを招待')
  await click('QRコードで招待')
  await click('QRコードを作る')
  await click('招待リンクをコピー')
  assert.equal(copied,url)
  assert.deepEqual(rects.slice(1),qrMatrix(url).flatMap((row,y)=>
    row.flatMap((dark,x)=>dark?[[40+x*10,40+y*10,10,10]]:[])))
  await click('招待を終了')
  assert.equal(closed,token)
  assert.match(texts(),/リン/)
})

test('QR参加は名前とグループ確認後のみ。辞退・失効・参加後に招待URLを外す',async t=>{
  const {root,texts,click} = screen(t)
  let cleared = 0, joins = 0, expired = false
  globalThis.history = {replaceState:(_,__,url)=>{assert.equal(url,'/games/issho/?groups'); cleared++}}
  globalThis.location = {pathname:'/games/issho/'}
  t.after(()=>{delete globalThis.history; delete globalThis.location})
  const token = 'abcdefghijklmnopqrst'
  const store = {uid:'me',nickname:()=>null,mine:()=>[],inbox:()=>[],
    previewQr:key=>{
      assert.equal(key,token)
      if (expired) throw Object.assign(Error(),{code:'permission-denied'})
      return {name:group.name,group:'g',id:key}
    },
    joinQr:(i,alias)=>{
      assert.equal(i.id,token)
      assert.equal(alias,'リン')
      joins++
      return {...group,aliases:{me:alias,you:'ソラ'}}
    }}
  const open = ()=>mountGroups(root,store,()=>true,'#join='+token)
  await open()
  assert.match(texts(),/夜ふかし組/)
  await click('参加しない')
  assert.equal(joins,0)
  await open()
  await click('参加する')
  assert.equal(joins,0)
  root.all().find(el=>el.tag==='input').value=' リン '
  await click('参加する')
  assert.equal(joins,1)
  assert.match(texts(),/リン ・ ソラ/)
  expired = true
  await open()
  assert.match(texts(),/招待は使えません/)
  assert.doesNotMatch(texts(),/参加する/)
  assert.equal(cleared,3)
})

test('1台の匿名投票とパスは送信せず、お題公開後に本人が確認した回答のみ保存・再読込・削除',async t=>{
  const {root,texts,click} = screen(t)
  const calls = [], answers = []
  let round
  const store = {
    uid:'me',number:2,nickname,mine:()=>[group],inbox:()=>[],
    draw:()=>1,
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
  await click('このお題に答える')
  globalThis.confirm = ()=>false
  await click('B　')
  assert.deepEqual(calls,[['publish',round.question]])
  globalThis.confirm = ()=>true
  await click('B　')
  assert.match(texts(),/ソラ/)
  await mountGroups(root,store,()=>true)
  await click(group.name)
  await click('価値観アルバム')
  await click('このお題を開く')
  assert.ok(texts().includes(topics.friends[round.question][2]))
  await click('自分の回答を削除')
  assert.match(texts(),/まだありません/)
  assert.deepEqual(calls,[['publish',round.question],['save','B'],['delete']])
})

test('全員が退出しても同じグループから再開し、追加メンバーだけを招待できる',async t=>{
  const everyone = {...group,people:{...group.people,peer:4},joined:{...group.joined,peer:time}}
  const round = {...group,started:time,created:time,question:0,host:'me'}
  let current = group, leaves = 0
  const invited = []
  async function open(uid) {
    const page = screen(t)
    const store = {uid,nickname:id=>id==='peer'?'ユウ':nickname(id),
      mine:()=>[current],inbox:()=>[],read:()=>current,leave:()=>{leaves++},
      friends:()=>['you','peer'].map(peer=>({peer,profile:{nickname:store.nickname(peer)}})),
      invite:(g,id)=>invited.push([g.ref,id]),
      history:g=>{assert.equal(g.ref,group.ref); return [round]},
      answers:()=>[{id:'me',choice:'B',saved:time},{id:'you',choice:'A',saved:time}]}
    await mountGroups(page.root,store,()=>true)
    assert.ok(page.texts().indexOf(group.name)<page.texts().indexOf('＋ グループを作る'))
    await page.click(group.name)
    return page
  }
  for (const uid of ['me','you']) {
    const page = await open(uid)
    await page.click('退出する')
    assert.ok(page.texts().includes(group.name))
  }
  assert.equal(leaves,0)
  const {root,texts,click} = await open('me')
  const style = title=>root.all().find(el=>el.tag==='button' && el.textContent===title).className
  assert.equal(style('あの人ならどっち？'),'predict-game')
  assert.equal(style('価値観アルバム'),'open-album')
  assert.equal(style('退出する'),'')
  assert.equal(style('↻'),'group-refresh')
  assert.doesNotMatch(texts(),/記録を見る|自動保存|回答を当てる|メンバーを更新/)
  await click('フレンドを招待')
  assert.doesNotMatch(texts(),/ナギ/)
  await click('ユウ')
  assert.deepEqual(invited,[['g','peer']])
  current = everyone
  await click('↻')
  assert.match(texts(),/3人.*ユウ/)
  await click('価値観アルバム')
  assert.match(texts(),/ソラ.*ナギ/)
  assert.doesNotMatch(texts(),/ユウ/)
})

test('グループ作成、フレンド招待、参加、辞退、脱退とセッション失効',async t=>{
  const {root,click} = screen(t)
  const calls = []
  let active = true
  const store = {
    uid:'me',number:2,nickname,mine:()=>[group],inbox:()=>[{...group,number:3}],
    create:(name,kind)=>calls.push([name,kind]),read:()=>group,
    friends:()=>[{peer:'you',profile:{nickname:'参加済み'}},{peer:'other',profile:{nickname:'仲間',number:4}}],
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
  assert.ok(!root.all().some(el=>el.textContent==='参加済み'))
  await click('仲間')
  await click('グループを脱退する')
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
    uid:'me',number:2,nickname,mine:()=>[group],inbox:()=>[],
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
  assert.match(texts(),/ソラ/)
  assert.match(texts(),/巨大なソファ/)
  assert.match(texts(),/卓球台/)
  assert.match(texts(),/1台で遊んだお題（8件）/)
  assert.equal(root.all().find(el=>el.tag==='details').open,false)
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
  assert.ok(!root.all().some(el=>el.tag==='h3' && el.textContent==='ナギ'))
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
    uid:'me',number:2,nickname,mine:()=>[current,other],inbox:()=>[],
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
  await click('グループへ戻る')
  await click('退出する')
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
  const store = {uid:'me',number:2,nickname,mine:()=>[group],inbox:()=>[],read:()=>current,
    history:()=>[r],answers:()=>answers}
  await mountGroups(root,store,()=>true)
  await click(group.name)
  await click('あの人なら')
  assert.match(texts(),/ナギ/)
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

for (const saved of [true,false]) test('投票中の切断後に再送せず確認する・保存'+(saved?'済み':'前'),async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const page = screen(t)
  const started = {seconds:1,nanoseconds:0,toDate:()=>new Date()}
  const session = {question:0,started,joined:group.joined,ready:{}}
  let writes = 0, offline = false
  const store = {uid:'me',number:2,nickname,mine:()=>[group],inbox:()=>[],read:()=>group,
    session:()=>{if (offline) throw Error('offline'); return session},
    vote:()=>{
      writes++
      if (saved) session.ready.me = started
      offline = true
      throw Error('offline')
    }}
  await mountGroups(page.root,store,()=>true)
  await page.click(group.name)
  await page.click('各自のスマホ')
  await page.click('A　')
  assert.doesNotMatch(page.texts(),/A　|送信しました/)
  await page.click('送信状況を確認')
  offline = false
  await page.click('送信状況を確認')
  assert.equal(writes,1)
  assert.match(page.texts(),saved?/送信しました/:/A　/)
  if (saved) assert.doesNotMatch(page.texts(),/A　/)
})

test('同名とプロフィール非公開のメンバーを会員番号なしで見分ける',async t=>{
  const page = screen(t)
  const g = {...group,people:{me:25,you:90,other:91}}
  const store = {uid:'me',mine:()=>[g],inbox:()=>[],nickname:id=>{
    if (id==='other') throw Error('permission-denied')
    return 'なぎ'
  }}
  await mountGroups(page.root,store,()=>true)
  await page.click(g.name)
  assert.match(page.texts(),/なぎ（1） ・ なぎ（2） ・ プレイヤー3/)
  assert.doesNotMatch(page.texts(),/No\.|00025|00090|00091/)
})

test('発表から1分を過ぎても他の端末が出した次のお題に自動で移る',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:100000})
  const page = screen(t)
  const stamp = seconds=>({seconds,nanoseconds:0,toDate:()=>new Date(seconds*1000)})
  let session = {question:0,started:stamp(90),shown:stamp(99),joined:group.joined,ready:{}}
  const store = {uid:'me',nickname,mine:()=>[group],inbox:()=>[],read:()=>group,
    session:()=>session,results:()=>[]}
  await mountGroups(page.root,store,()=>true)
  await page.click(group.name)
  await page.click('各自のスマホ')
  assert.doesNotMatch(page.texts(),/次のお題を確認/)
  t.mock.timers.tick(65000)
  await new Promise(resolve=>setImmediate(resolve))
  session = {question:1,started:stamp(165),joined:group.joined,ready:{}}
  t.mock.timers.tick(5000)
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(page.texts().includes(topics.friends[1][0]))
  assert.match(page.texts(),/A　/)
})

test('3人のうち2人で遊び、欠席者を待たずに発表。顔ぶれを変えてもグループの出題履歴は共通',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:100000})
  const g = {...group,people:{me:2,you:3,third:4},joined:{...group.joined,third:time}}
  const stamp = ()=>{const ms=Date.now();return {seconds:ms/1000,nanoseconds:0,toDate:()=>new Date(ms)}}
  const history = []
  let seen = Array.from({length:149},(_,i)=>i), session
  const open = async uid=>{
    const page = screen(t)
    const store = {uid,nickname:id=>id==='third'?'リン':nickname(id),mine:()=>[g],inbox:()=>[],read:()=>g,
      session:()=>session,
      begin:(group,players)=>{
        const draw = drawQuestion(topics[group.kind].length,seen)
        seen = draw.seen
        session = {...g,question:draw.question,players,started:stamp(),ready:{},rows:[],record:'current'}
      },
      vote:(_,s,choice)=>{s.ready[uid]=s.started;s.rows.push({id:uid,choice,saved:stamp()})},
      reveal:(_,s)=>{s.shown=s.created=stamp();history.unshift(s)},
      results:(_,s)=>s.rows,history:()=>history,answers:r=>r.rows.filter(row=>row.choice!=='pass')}
    await mountGroups(page.root,store,()=>true)
    await page.click(group.name)
    await page.click('各自のスマホ')
    return page
  }
  const host = await open('me')
  function select(index,checked) {
    const node = host.root.all().filter(el=>el.type==='checkbox')[index]
    node.checked = checked
    node.onchange()
  }
  select(2,false)
  select(1,false)
  await host.click('お題を出す')
  assert.equal(session,undefined)
  select(1,true)
  await host.click('お題を出す')
  assert.deepEqual(session.players,['me','you'])
  assert.equal(session.question,149)
  const absent = await open('third')
  assert.doesNotMatch(absent.texts(),/A　|パス|結果を発表/)
  await host.click('A　')
  const second = await open('you')
  await second.click('パス')
  assert.match(second.texts(),/2 \/ 2/)
  await second.click('結果を発表')
  assert.match(second.texts(),/パス 1人 ｜ 未回答 0人/)
  const tick = async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve))}
  await tick(3000)
  await tick(10000)
  assert.deepEqual(host.root.all().filter(el=>el.type==='checkbox').map(el=>el.checked),[true,true,false])
  select(1,false)
  select(2,true)
  await host.click('次のお題を出す')
  assert.deepEqual(session.players,['me','third'])
  assert.notEqual(session.question,149)
  await host.click('B　')
  const third = await open('third')
  await third.click('A　')
  await third.click('結果を発表')
  await third.click('価値観アルバムを見る')
  assert.deepEqual(third.root.all().filter(el=>el.className==='lineup').map(el=>el.textContent),
    ['参加者　ソラ ・ リン','参加者　ソラ ・ ナギ'])
})

test('発表からグループのアルバムへ進み、自分の回答を削除しても再保存されない',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:time.toDate().getTime()+15000})
  const page = screen(t)
  const round = {...group,question:0,created:time,started:time,host:'me',ref:'r'}
  const session = {...round,record:'r',shown:time,ready:{me:time,you:time}}
  const votes = [{id:'me',choice:'B',saved:time},{id:'you',choice:'A',saved:time}]
  let answers = votes.slice()
  const store = {uid:'me',nickname,mine:()=>[group],inbox:()=>[],read:()=>group,
    session:()=>session,results:()=>votes,history:g=>{assert.equal(g,group);return [round]},
    answers:r=>{assert.equal(r,round);return answers},
    remove:r=>{assert.equal(r,round);answers=answers.filter(row=>row.id!=='me')}}
  await mountGroups(page.root,store,()=>true)
  await page.click(group.name)
  await page.click('各自のスマホで遊ぶ')
  await page.click('価値観アルバムを見る')
  assert.match(page.texts(),/ソラ.*ナギ/)
  await page.click('このお題を開く')
  await page.click('自分の回答を削除')
  assert.doesNotMatch(page.texts(),/自分の回答を削除|A　|B　|保存せずパス/)
  assert.match(page.texts(),/ナギ/)
  await page.click('グループへ戻る')
  await page.click('各自のスマホ')
  await page.click('価値観アルバムを見る')
  assert.ok(!page.root.all().some(el=>el.tag==='small' && el.textContent==='ソラ'))
  assert.match(page.texts(),/ナギ/)
})

test('出題者が閉じても残った端末で1分後に発表し、未回答とパスを区別する',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:100000})
  const started = {seconds:100,nanoseconds:0,toDate:()=>new Date(100000)}
  const s = {question:0,started,joined:group.joined,ready:{}}
  const page = screen(t)
  const store = {uid:'you',number:3,mine:()=>[group],inbox:()=>[],read:()=>group,
    session:()=>s,vote:()=>{s.ready.you=started},reveal:()=>{s.shown=started},
    results:()=>[{id:'you',choice:'A'}]}
  await mountGroups(page.root,store,()=>true)
  await page.click(group.name)
  await page.click('各自のスマホ')
  await page.click('A　')
  const reveal = page.root.all().find(el=>el.textContent?.includes('全員送信'))
  t.mock.timers.tick(59999)
  assert.equal(reveal.disabled,true)
  t.mock.timers.tick(1)
  assert.equal(reveal.disabled,false)
  await page.click('結果を発表')
  assert.match(page.texts(),/パス 0人 ｜ 未回答 1人/)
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
    const store = {uid,nickname,number:g.people[uid],mine:()=>[g],inbox:()=>[],read:()=>g,
      session:()=>{reads++; if (fail) throw Error('offline'); return s},
      begin:(_,players)=>{ s={question:1,players,started,joined:g.joined,ready:{}} },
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
    assert.doesNotMatch(p.texts(),/会員番号|サーバー|閲覧終了|No\.|アルバムには/)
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
    assert.match(p.texts(),/ナギ/)
    assert.doesNotMatch(p.texts(),/次のお題を確認|No\./)
    await p.click('グループへ戻る')
  }
  const before = reads
  await tick(60000)
  assert.equal(reads,before)
})
