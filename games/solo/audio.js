// Artmasterrich, Action SFX Vocal Kit, CC0 1.0
// slow.mp3 https://freesound.org/people/Artmasterrich/sounds/345459/
// fast.mp3 https://freesound.org/people/Artmasterrich/sounds/345435/
// fall.mp3 https://freesound.org/people/Artmasterrich/sounds/345455/
const sound=(()=>{
 let ctx,bus,noise,enabled=true,birdAt=0,previous='',channel={}
 const samples={}
 try{enabled=localStorage.getItem('beam.mute')!=='1'}catch{}
 function gain(dest=bus){
   const node=ctx.createGain()
   node.gain.value=0;node.connect(dest);return node
 }
 function noiseSource(freq,q,out){
   const node=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
   node.buffer=noise;node.loop=true
   filter.type='bandpass';filter.frequency.value=freq;filter.Q.value=q
   node.connect(filter).connect(out);node.start(0,Math.random()*2)
   return node
 }
 function voice(name,loop){
   if(!samples[name])return
   const node=ctx.createBufferSource()
   node.buffer=samples[name];node.loop=loop;node.connect(channel[name])
   node.start()
   return node
 }
 function unlock(){
   if(!enabled)return
   if(!ctx){
     const Audio=window.AudioContext||window.webkitAudioContext
     if(!Audio)return
     ctx=new Audio()
     bus=gain(ctx.destination)
     for(const name of ['rain','wind','slow','fast','fall'])channel[name]=gain()
     noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate)
     const a=noise.getChannelData(0)
     for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
     noiseSource(2700,.48,channel.rain);noiseSource(340,.64,channel.rain)
     noiseSource(185,.7,channel.wind);noiseSource(520,3,channel.wind)
     for(const name of ['slow','fast','fall']){
       fetch(name+'.mp3').then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).then(b=>{
         samples[name]=b
         if(name!=='fall')voice(name,true)
       }).catch(()=>{})
     }
   }
   ctx.resume().catch(()=>{})
 }
 function toggle(){
   enabled=!enabled
   try{localStorage.setItem('beam.mute',enabled?'0':'1')}catch{}
   if(enabled)unlock()
   else ctx?.suspend()
 }
 function bird(){
   for(let i=0;i<3;i++){
     const at=ctx.currentTime+.18*i,o=ctx.createOscillator(),amp=gain()
     o.frequency.setValueAtTime(2400+i*270,at)
     o.frequency.exponentialRampToValueAtTime(4000+Math.random()*600,at+.05)
     o.frequency.exponentialRampToValueAtTime(2650,at+.136)
     amp.gain.setValueAtTime(0,at);amp.gain.linearRampToValueAtTime(.026,at+.024)
     amp.gain.exponentialRampToValueAtTime(.0001,at+.14)
     o.connect(amp);o.start(at);o.stop(at+.15)
   }
 }
 function thunder(power){
   if(!enabled||!ctx)return
   const at=ctx.currentTime+.18,amp=gain()
   amp.gain.setValueAtTime(0,at)
   amp.gain.linearRampToValueAtTime(.6+power*.25,at+.02)
   amp.gain.exponentialRampToValueAtTime(.19,at+.22)
   amp.gain.linearRampToValueAtTime(.39,at+.42)
   amp.gain.exponentialRampToValueAtTime(.0001,at+2.6)
   for(const freq of [85,175,380])noiseSource(freq,.7,amp).stop(at+2.7)
 }
 // A short sole impact followed by inharmonic steel resonances.
 function footstep(index){
   if(!enabled||!ctx||document.hidden)return
   const at=ctx.currentTime, joint=index%3===0
   const hit=gain()
   hit.gain.setValueAtTime(0,at)
   hit.gain.linearRampToValueAtTime(.34,at+.004)
   hit.gain.exponentialRampToValueAtTime(.0001,at+.075)
   noiseSource(joint?1750:920,.82,hit).stop(at+.08)
   const pitch=index%2?1.015:.987
   for(const [hz,level,tail] of [[108,.245,.21],[288,.115,.36],[671,.077,.46],
     [1127,.042,.32],[1847,joint ? .077:.018,joint ? .57:.25]]){
     const tone=ctx.createOscillator(),amp=gain()
     tone.frequency.value=hz*pitch
     amp.gain.setValueAtTime(0,at)
     amp.gain.linearRampToValueAtTime(level,at+.005)
     amp.gain.exponentialRampToValueAtTime(.0001,at+tail)
     tone.connect(amp);tone.start(at);tone.stop(at+tail+.01)
   }
 }
 function mix(state,rain,wind,lean,time,drop){
   if(!ctx||!enabled)return
   const now=ctx.currentTime
   const falling=state==='fall',live=state==='play'||state==='ready'||falling
   if(!live&&state===previous)return
   bus.gain.setTargetAtTime(live&&!document.hidden ? .68:0,now,.035)
   if(falling&&previous!=='fall'){
     const cry=voice('fall',false)
     if(cry)cry.playbackRate.setValueAtTime(.96,now)
   }
   if(state==='ready'&&previous!=='ready')birdAt=time+1.1
   previous=state
   if(!live)return
   if(state==='play'&&time>birdAt&&rain<.18){
     bird();birdAt=time+4+Math.random()*6
   }
   const stress=Math.min(1,Math.max(0,(Math.abs(lean)-.27)*2.6))
   const values={slow:falling?0:.64*(1-stress),fast:falling?0:stress*1.13,
     rain:rain*.077,wind:.036+Math.min(.53,Math.abs(wind)*.045+drop*.14),fall:falling ? .56:0}
   for(const k in values)channel[k].gain.setTargetAtTime(values[k],now,k==='fall'?.012:.09)
 }
 return {unlock,toggle,mix,footstep,thunder,get label(){return enabled?'音あり':'消音'}}
})()
