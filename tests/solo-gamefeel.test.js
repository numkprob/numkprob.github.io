import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const html=name=>readFileSync(new URL('../games/solo/'+name+'.html',import.meta.url),'utf8').replaceAll('\r','')
function between(src,start,end){
 const i=src.indexOf(start),j=src.indexOf(end,i+1)
 assert.ok(i>=0&&j>i,start+' → '+end)
 return src.slice(i,j)+'\n'
}
const beam=html('beam'),hige=html('hige')
const run=Function('seed','mode','interval',`
let random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
let {sin,cos,abs}=Math,x,v,d,t,wind,target,flash,fall,press,age,next,side,page='play',JOINT=2,sound={thunder(){},footstep(){}},saveBest=()=>{},show=q=>page=q
`+between(beam,'let nextBolt,rainShift','function button(')+between(beam,'function tap(s)','canvas.onpointerdown')+between(beam,'const clamp=n=>','show(\'select\')\nfunction rect')+`
for(let i=0;i<120*40&&page==='play';i++){
 if(interval&&i%interval===0&&Math.abs(x+.3*v)>.18)tap(-Math.sign(x+.3*v))
 step(1/120)
}
return d`)

test('鉄骨の風予告は風向きと一致し、静穏時・停止時は隠れる',()=>{
 const cue=Function('mode','page','storm','side','next','t',between(beam,'function gustCue','function drawGust')+'return gustCue({storm})')
 for(const side of [-1,1]){
   assert.equal(cue(2,'play',1,side,.7,.1).push,-side)
   assert.equal(cue(2,'play',1,side,.7,0),null)
   assert.equal(cue(2,'pause',1,side,.7,.5),null)
   assert.equal(cue(3,'play',0,side,.7,.5),null)
   assert.equal(cue(3,'play',1,side,.7,.5).push,-side)
 }
})
test('鉄骨ハードは中盤まで操作を学べ、操作頻度によって踏破率が変わる',()=>{
 const counts=(mode,interval)=>{
   const distances=Array.from({length:100},(_,i)=>run(123+1024*i,mode,interval))
   return [5,15,30].map(m=>distances.filter(d=>d>=m).length)
 }
 const idle=counts(2,0), normal=counts(1,24), hard=counts(2,24), fast=counts(2,20)
 console.log({idle,normal,hard,fast})
 assert.equal(idle[2],0)
 assert.ok(hard[0]>=90&&hard[1]>=60)
 assert.ok(hard[2]>0&&hard[2]<fast[2]&&fast[2]<normal[2])
})

const rope=Function('taps','hz','pace','burstAt',`
let hunt={},pausedDuel=false,resetInput=()=>{},stretch,tug,release,pop=()=>{},navigator={},R=()=>0
`+between(hige,'function startRope','// 抜き始めに一度だけ')+`
startRope(hunt,{})
let r=hunt.rope
Object.assign(r,{pace,burstAt})
let pos=0
for(let i=0;i<6*hz&&!r.over;i++){
 while(pos<taps.length&&r.t>=taps[pos]){ropeTap();pos++}
 ropeStep(hunt,1/hz)
}
return r`)
test('同じ24打で合図を読んだ時だけ逆転。早押し・多重加点・長押し相当を抑止',()=>{
 const even=Array.from({length:24},(_,i)=>i/6)
 const timed=even.slice()
 timed.splice(13,3,2.12,2.22,2.32)
 for(const hz of [30,60,120]){
   const a=rope(even,hz,6.5,2.05),b=rope(timed,hz,6.5,2.05)
   assert.equal(a.taps,24);assert.equal(b.taps,24)
   assert.equal(a.won,false);assert.equal(b.won,true)
   assert.equal(b.counter,4);assert.equal(a.counter,0)
   assert.equal(rope(timed,hz,6.5,2.65).counter,0)
   // An early first tap must not mask the next three quick taps.
   assert.equal(rope([2.06,2.28,2.38,2.48],hz,3,2.05).counter,4)
   assert.equal(rope([0,0,0,0],hz,6,2).taps,1)
   assert.equal(rope(Array.from({length:40},(_,i)=>i/10),hz,9,2).counter,4)
 }
})
test('ヒゲの採取画面では下部の文字からも対応する5操作ができる',()=>{
 const actions=Function(`let hit=[],s={gear:0},g={},tree=[],gear=[['','','','']],ivory='',panel='',wide=false,selectedTool
 const plate=()=>{},circle=(x,y,key,fn)=>hit.push({x,y,fn}),duel=()=>panel='duel',paintDevice=()=>{},text=()=>{},oval=()=>{},zone=(x,y,w,height,fn)=>hit.push({x,y,w,height,fn})
 `+between(hige,'function lower(){','function menu(){')+`
 lower()
 return hit.filter(a=>a.y===690).map(a=>{panel='';wide=false;a.fn();return panel||wide})`)
 assert.deepEqual(actions(),['duel','gear',true,'ship','tree'])
})
