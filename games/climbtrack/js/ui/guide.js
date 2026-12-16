import {h} from './dom.js';
import {days,methods,scores,progress,clockState} from '../systems/guide.js';
import {illustration} from './poses.js';

const button=(label,onclick)=>h('button',{type:'button',class:'btn btn--ghost',onclick},label);
const route=id=>'#charts/guide/'+id;

export function guideIndex(params,rows){
  const {state,total,count}=progress(params,rows);
  const byId=new Map(params.map(p=>[p.id,p]));
  const first=days.flatMap(d=>d.ids).find(id=>byId.get(id).initial&&!state.get(id).done);
  const percent=Math.round(100*count/total);
  return h('div',{class:'journal guide'},
    h('header',{},h('a',{href:'#charts'},'← グラフ'),h('h1',{},'初回能力測定ガイド')),
    h('section',{class:'sheet'},
      h('div',{class:'guide-count'},h('strong',{},count+' / '+total+' 項目'),percent+'%'),
      h('progress',{value:count,max:total,'aria-label':'初回測定の進捗'}),
      h('small',{},'体重は任意。左右別の項目は両方の記録がそろうと測定済みになります。'),
      first?h('a',{class:'btn',href:route(first)},'次へ · '+byId.get(first).name):
        h('a',{class:'btn',href:'#charts/ability'},'測定結果を見る')),
    h('p',{},'痛みや違和感があれば中止してください。3日に分けるのが目安です。順番を変えても、器具がない項目を飛ばしても大丈夫です。未測定の欄は空けておきましょう。'),
    days.map((day,i)=>{
      const ids=day.ids.filter(id=>byId.get(id).initial);
      const n=ids.filter(id=>state.get(id).done).length;
      return h('details',{class:'sheet guide-day',open:day.ids.includes(first)},
        h('summary',{},h('strong',{},(i+1)+'日目　'+day.place),h('span',{},n+' / '+ids.length),h('h2',{},day.title)),
        h('p',{},day.note),
        day.ids.map(id=>{
          const {done,label}=state.get(id);
          return h('a',{class:'guide-item',href:route(id)},byId.get(id).name,
            h('small',{},done?'✓ 測定済':byId.get(id).initial?label:'任意'));
        }));
    }));
}

function timer(p,mode,inputs){
  const display=h('strong',{},'0.0 秒');
  const phase=h('span',{'role':'status'},'待機');
  const copy=h('div',{class:'row'});
  const start=button('開始',begin);
  const reset=button('リセット',clear);
  const sound=h('input',{type:'checkbox'});
  let audio,lastPhase;
  function cue(label){
    if(!audio || label===lastPhase)return;
    lastPhase=label;
    const oscillator=audio.createOscillator(),gain=audio.createGain();
    oscillator.frequency.value=label==='休み'||label==='終了'?440:880;
    gain.gain.value=0.08;
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime+0.16);
  }
  function release(){
    clearInterval(interval);
    interval=null;
    if(audio)audio.close().catch(()=>{});
    audio=null;
    lastPhase=null;
    sound.disabled=false;
  }
  const box=h('section',{class:'sheet guide-clock'},
    h('h2',{},mode==='repeat'?'7秒保持・3秒休み':mode?mode+'秒タイマー':'ストップウォッチ'),
    h('div',{class:'guide-count'},phase,display),
    h('div',{class:'measure'},start,reset),copy,
    h('label',{class:'row'},sound,'合図音を鳴らす（開始は高音、終了・休みは低音）'),
    h('small',{},'開始から3秒後に計測。画面を開いたまま使ってください。'+(mode==='repeat'?'記録するのは保持時間だけです。':'')));
  let interval=null,zero;
  function clear(){
    release();
    display.textContent='0.0 秒';
    phase.textContent='待機';
    start.textContent='開始';
    copy.replaceChildren();
  }
  function begin(){
    if(interval!==null) return tick(true);
    clear();
    if(sound.checked){
      try {
        audio=new AudioContext();
        audio.resume().catch(()=>{sound.checked=false;});
      } catch {sound.checked=false;}
    }
    sound.disabled=true;
    zero=performance.now()+3000;
    interval=setInterval(tick,100);
    start.textContent='停止';
    tick();
  }
  function tick(stop=false){
    if(!box.isConnected) return clear();
    const elapsed=performance.now()-zero;
    if(elapsed<0){
      if(stop) return clear();
      phase.textContent='準備';
      display.textContent=Math.ceil(-elapsed/1000)+' 秒';
      return;
    }
    const {phase:label,remaining,value}=clockState(elapsed,mode);
    const end=stop||label==='終了';
    cue(end?'終了':label);
    const rounded=Math.floor(value*10)/10;
    phase.textContent=end?'終了':label+(remaining==null?'':' · 残り'+remaining+'秒');
    display.textContent=rounded.toFixed(1)+' 秒';
    if(!end)return;
    clearInterval(interval);
    interval=null;
    const ended=audio;
    audio=null;
    if(ended)setTimeout(()=>ended.close().catch(()=>{}),250);
    sound.disabled=false;
    start.textContent='再計測';
    if(p.unit==='秒')for(const [side,input] of inputs){
      const dest=({L:'左',R:'右',value:'測定値'})[side];
      copy.append(button(dest+'に入力',()=>{
        input.value=rounded;
        input.scrollIntoView({block:'center'});
      }));
    }
  }
  return box;
}

export function instructions(p,inputs){
  const m=methods[p.id];
  const finger=p.cat==='A'||m.seconds==='repeat';
  return h('div',{class:'journal instructions'},
    h('section',{class:'sheet'},
      h('strong',{},'用意するもの　'+m.gear),
      finger?h('small',{},'指板に慣れていない場合は保留に。易しい登りを含む約20分の準備運動後、無理なく再現できる負荷で測ります。痛みや違和感が出たら中止してください。'):null,
      illustration(m.pose),
      h('ol',{},m.steps.map(step=>h('li',{},step))),
      p.scale==='ordinal'?h('div',{class:'scale-guide'},scores.map((text,i)=>h('p',{},h('strong',{},i+'点 '),text))):null,
      p.sides?h('small',{},'左右を別々に測ります。片側だけの保存もできます。'):null),
    (m.seconds||p.unit==='秒')?timer(p,m.seconds,inputs):null);
}

export function guideNav(p,params,rows){
  const {state}=progress(params,rows);
  const ids=days.flatMap(d=>d.ids);
  const i=ids.indexOf(p.id);
  const next=ids.slice(i+1).find(id=>!state.get(id).done);
  const day=days.findIndex(d=>d.ids.includes(p.id))+1;
  return h('div',{class:'journal'},
    h('div',{class:'guide-count'},h('a',{href:'#charts/guide'},'← 測定一覧'),day+'日目 · '+state.get(p.id).label),
    h('h1',{},p.name),
    next?h('a',{href:route(next)},'次の未測定へ → '+params.find(x=>x.id===next).name):null);
}
