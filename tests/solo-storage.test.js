import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const read=name=>fs.readFileSync(new URL('../games/solo/'+name+'.html',import.meta.url),'utf8').replaceAll('\r','')
const section=(file,start,end)=>{
  const html=read(file), i=html.indexOf(start), j=html.indexOf(end,i+1)
  assert.ok(i>=0 && j>i,start+' → '+end)
  return html.slice(i,j)
}
function storage(){
  const data=new Map()
  return {data,getItem:k=>data.get(k)??null,setItem(k,v){
    if(this.full)throw Error('quota')
    data.set(k,String(v))
  }}
}
function env(localStorage){
  const alerts=new Map()
  return vm.createContext({localStorage, alerts,document:{
    getElementById:id=>alerts.get(id),
    createElement:()=>({setAttribute(){},style:{},remove(){alerts.delete(this.id)}}),
    body:{append:b=>alerts.set(b.id,b)}
  }})
}
const run=(ctx,script)=>vm.runInContext(script,ctx)
test('4作品のインラインスクリプトが構文解析できる',()=>{
  for(const file of ['beam','hige','marunomi-slime','kesaretakunai']){
    const scripts=[...read(file).matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    assert.ok(scripts.length)
    for(const [,script] of scripts)new vm.Script(script.replace(/^import .* from .*$/gm,''))
  }
})
function hige(db){
  const ctx=env(db)
  run(ctx,"const key='hige-v3',batch=false;"+section('hige','let s={gold:','function note(')+section('hige','function save(){','\n}\n')+'\n}')
  return ctx
}
test('ヒゲの民で不正JSON・異常な所持品・記録の変更時に上書きしない',()=>{
  const db=storage()
  for(const raw of ['{','null','{"gold":0,"bag":[null],"book":{}}']){
    db.setItem('hige-v3',raw)
    const ctx=hige(db);run(ctx,'save()')
    assert.equal(db.getItem('hige-v3'),raw)
    assert.ok(ctx.alerts.size)
  }
  const fresh=storage(),a=hige(fresh),b=hige(fresh)
  run(a,'s.gold=100;save();s.gold=20;save()')
  run(b,'save()')
  assert.equal(run(hige(fresh),'s.gold'),20)
  assert.ok(b.alerts.size)
})
function slime(db){
  const ctx=env(db)
  run(ctx,"const foods=[1],rooms=[1],skills=[],gates=[0],ready=true,storePiles=()=>{},notice={textContent:''},el=()=>notice;"+
    section('marunomi-slime',"const key='marunomi-slime.v3';",'const state=load();')+'const state=load();'+section('marunomi-slime','function save(){','let audio;'))
  return ctx
}
test('スライムは旧版を移行し古いタブ・破損時に書き戻さない',()=>{
  const db=storage()
  db.setItem('marunomi-slime.v2',JSON.stringify({version:2,mass:20,coins:5,tree:[],meal:null}))
  const a=slime(db),b=slime(db)
  run(a,'state.mass=100;save();state.mass=200;save()')
  run(b,'save()')
  assert.equal(run(b,'writable'),false)
  assert.equal(run(slime(db),'state.mass'),200)
  db.setItem('marunomi-slime.v3','{')
  run(slime(db),'save()')
  assert.equal(db.getItem('marunomi-slime.v3'),'{')
})
function escapeGame(db){
  const ctx=env(db)
  run(ctx,section('kesaretakunai','let best=0, strokes=[]','const clamp='))
  return ctx
}
test('消されたくない！は壊れた絵を保持し最高記録を独立更新する',()=>{
  const db=storage()
  for(const bad of ['{}','null','[[[0,0],[2,null]]]','[[[1,1],[201,2]]]']){
    db.setItem('escapeArt',bad)
    const ctx=escapeGame(db)
    run(ctx,'saveArt();best=5;saveLocalBest()')
    assert.equal(db.getItem('escapeArt'),bad)
    assert.equal(run(ctx,'strokes.length'),0)
    assert.equal(db.getItem('escapeBest'),'5')
  }
})
test('消されたくない！で別タブの絵と上位記録、容量不足からの復帰を確認',()=>{
  const db=storage(),a=escapeGame(db),b=escapeGame(db)
  db.full=true
  run(a,'strokes=[[[1,2],[5,6]]];best=7;saveArt();saveLocalBest()')
  assert.equal(a.alerts.size,2)
  db.full=false
  run(a,'saveArt();saveLocalBest()')
  assert.equal(a.alerts.size,0)
  run(b,'saveArt();best=6;saveLocalBest()')
  assert.equal(run(escapeGame(db),'best'),7)
  assert.equal(run(escapeGame(db),'strokes.length'),1)
})
test('鉄骨渡りで通信不能時も停止せず、前走の遅延応答が次走に混ざらない',async()=>{
  const ctx=vm.createContext({player:false,saveGeneration:0,page:'fall'})
  run(ctx,section('beam','function saveBest(dm)','async function mountSharing')+'saveBest(3)')
  run(ctx,"player={active:()=>true,submit:()=>new Promise(resolve=>done=resolve)};saveBest(50);saveGeneration++;status='';done(50)")
  await ctx.pending
  assert.equal(ctx.status,'')
  run(ctx,"saveBest(80);done(80)")
  await ctx.pending
  assert.equal(ctx.status,'BEST 8.0 m')
})
