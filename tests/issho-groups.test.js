import test from 'node:test'
import assert from 'node:assert/strict'
import {mountGroups} from '../games/issho/groups.js'
import {sameMembers,topics} from '../games/issho/topics.js'

const time = {toDate:()=>new Date(2026,11,19),isEqual:other=>other===time}
const group = {name:'夜ふかし組',kind:'friends',people:{me:2,you:3},joined:{me:time,you:time},ref:'g'}
test('関係別のお題と再参加の識別',()=>{
  for (const deck of Object.values(topics)) {
    assert.equal(deck.length,12)
    assert.equal(new Set(deck.map(row=>row[0])).size,12)
    assert.ok(deck.every(row=>row.length===3 && row.every(Boolean) && row[1]!==row[2]))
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
  return {root,texts,click}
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
