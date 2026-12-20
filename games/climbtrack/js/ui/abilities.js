import {trend} from './overview.js';
import {guideIndex,guideNav,instructions} from './guide.js';
import {h,toast} from './dom.js';
import {localDate} from './today.js';
import {status,symmetry,median} from '../systems/metrics.js';

const fmt=x=>x==null?'—':String(+x.toFixed(1));
const pct=x=>x==null?'—':fmt(x)+'%';
const field=(name,input)=>h('label',{class:'field'},name,input);
const select=items=>h('select',{},items.map(([value,label])=>h('option',{value},label)));
const sides=p=>p.sides?['L','R']:['value'];

function radar(items,tech=false) {
  const values=items.map(x=>x[1]);
  const max=tech?3:Math.max(10,...values.map(x=>Math.ceil(Math.abs(x)/10)*10));
  const canvas=h('canvas',{width:640,height:640,'aria-hidden':true});
  const ctx=canvas.getContext('2d');
  ctx.translate(320,320);
  const point=(i,r)=>{
    const a=i*2*Math.PI/items.length;
    return [r*Math.sin(a),-r*Math.cos(a)];
  };
  function line(points,color,width=2,fill=false) {
    ctx.beginPath();
    points.forEach(([x,y])=>ctx.lineTo(x,y));
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    if(fill){ctx.fillStyle='#2d4a7c22';ctx.fill();}
    ctx.stroke();
  }
  const grid=tech?3:4;
  for(let j=1;j<=grid;j++) line([...values,0].map((_,i)=>point(i,245*j/grid)),!tech&&j===2?'#777':'#cfccc3');
  ctx.font='bold 31px sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  const points=values.map((v,i)=>{
    line([[0,0],point(i,245)],'#cfccc3');
    ctx.fillStyle='#2d4a7c';
    ctx.fillText(i+1,...point(i,286));
    return v==null?null:point(i,245*(tech?v/max:(1+v/max)/2));
  });
  if(points.every(Boolean)) line([...points,points[0]],'#2d4a7c',5,true);
  for(const pt of points) if(pt) {
    ctx.beginPath();ctx.arc(...pt,9,0,2*Math.PI);ctx.fill();
  }
  return h('section',{class:'sheet'},h('h2',{},tech?'登攀技術 · 最新点':'分野別の変化率 · 中央値'),
    h('small',{},tech?'中心 0点 → 外周 3点':'中心 −'+max+'% · 太線 0% · 外周 +'+max+'%'),
    canvas,items.map(([name,v],i)=>h('div',{class:'metric'},(i+1)+'　'+name,h('strong',{},tech?fmt(v):pct(v)))),
    h('small',{},tech?'評価点は変化率に含めません。':'小さいほど良い項目は減少をプラスで表示。初回が0の項目は除外します。'));
}

export async function abilities(app,guideId=null) {
  const load=async file=>(await fetch('data/'+file+'.json')).json();
  const [{params,categories},{modes},rows,goals,wellness]=await Promise.all([
    load('parameters'),load('goals'),...['measurements','goals','wellness'].map(k=>app.db.getAll(k))]);
  const chosen=params.find(p=>p.id===guideId);
  if(guideId&&!chosen)return guideIndex(params,rows);
  const cat=select([...'ABCDEFZ'].map(k=>[k,categories[k]]));
  const item=select([]),panel=h('div',{class:'journal'}),graphs=h('div',{class:'journal'});
  function render() {
    const p=chosen??params.find(p=>p.id===item.value);
    const goal=goals.find(x=>x.id===p.id);
    const ordinal=p.scale==='ordinal';
    const history=rows.filter(r=>r.param===p.id);
    const stats=sides(p).map(side=>{
      const s=status(p,history,goal,side);
      const title=({L:'左',R:'右',value:p.name})[side];
      if(!s) return h('p',{},title+' · 未測定');
      const weight=[...wellness.map(w=>({date:w.id,value:w.weight})),...rows.filter(r=>r.param==='bodyweight_kg')]
        .filter(w=>w.value>0&&w.date<=s.end).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
      return h('div',{class:'series'},h('strong',{},title+'　'+fmt(s.latest)+p.unit),
        trend(history,side),
        h('p',{},'初回 '+s.start+'　'+fmt(s.base)+p.unit+'\n最新 '+s.end+(s.change==null?'':'　変化 '+pct(s.change))),
        p.bw&&weight?h('p',{},'体重比 '+pct(s.latest/weight.value*100)):null,
        goal?h('p',{},'目標 '+fmt(s.target)+p.unit+'　達成度 '+pct(s.progress)):null);
    });
    const pair=p.sides&&symmetry(history);
    const date=h('input',{type:'date',value:localDate(),max:localDate(),required:true});
    const number=(score=false)=>h('input',{type:'number',min:0,max:score?3:null,step:score?1:'any',inputmode:score?'numeric':'decimal'});
    const inputs=sides(p).map(side=>[side,number(ordinal)]);
    const mode=select(Object.entries(modes).filter(([key])=>!ordinal||key==='target'));
    const target=number(ordinal);
    if(goal){
      mode.value=goal.target!=null?'target':'target_pct';
      target.value=goal[mode.value];
    }
    mode.onchange=()=>{target.value='';target.max=mode.value==='target_pct'&&p.better==='lower'?'100':ordinal?'3':'';};
    const form=h('form',{class:'sheet'},h('h2',{},'測定を追加'),field('測定日',date),
      h('div',{class:'measure'},inputs.map(([side,input])=>field(({L:'左',R:'右',value:'測定値'})[side]+'（'+(ordinal?'0〜3':'')+p.unit+'）',input))),
      p.cat!=='Z'?h('div',{},field('目標の指定方法',mode),field('目標（任意・'+(p.sides?'左右共通・':'')+(p.better==='lower'?'小さいほど良い':'大きいほど良い')+'）',target)):null,
      h('button',{class:'btn'},'保存する'));
    form.onsubmit=async e=>{
      e.preventDefault();
      const data={};
      const values=Object.fromEntries(inputs.filter(([,el])=>el.value!=='').map(([k,el])=>[k,+el.value]));
      if(p.id==='bodyweight_kg'&&values.value===0) return toast('体重は0より大きい値を入力してください');
      if(Object.keys(values).length) data.measurements={id:Date.now()+'-'+Math.random(),param:p.id,date:date.value,...values};
      if(target.value!=='' && goal?.[mode.value]!==+target.value) data.goals={id:p.id,[mode.value]:+target.value};
      if(!Object.keys(data).length) return toast('測定値を入力するか目標を変更してください');
      form.querySelector('button').disabled=true;
      try {await app.db.saveRecords(data);}
      catch {form.querySelector('button').disabled=false;return toast('保存できません。空き容量を確認してください');}
      if(data.measurements) rows.push(data.measurements);
      if(data.goals) goals.splice(goal?goals.indexOf(goal):goals.length,goal?1:0,data.goals);
      render();
      panel.scrollIntoView();
      toast('保存しました');
    };
    const statsBox=h('section',{class:'sheet'},h('h2',{},'初回と最新'),stats,
      pair?h('strong',{},'左右比 LSI（左 ÷ 右） '+pct(pair.lsi),h('br'),pair.date):null,
      h('small',{},'最初の測定日を基準にします。— は算出できない値です。'));
    if(chosen){
      panel.replaceChildren(guideNav(p,params,rows),instructions(p,inputs),form,statsBox,
        h('a',{class:'btn',href:'#charts/guide'},'測定一覧に戻る'));
      return;
    }
    panel.replaceChildren(h('a',{href:'#charts/guide/'+p.id},'この項目の測り方・記録 →'),statsBox,form);
    const ratio=params.filter(x=>x.scale==='ratio');
    const changes=[...'ABCDEF'].map(c=>[c==='E'?'登攀技術（回数・頻度）':categories[c],median(ratio.filter(x=>x.cat===c)
      .flatMap(x=>sides(x).map(k=>status(x,rows,{},k)?.change)))]);
    const tech=params.filter(x=>x.scale==='ordinal').map(x=>[x.name,status(x,rows)?.latest]);
    const fields=changes.filter(([,v])=>Number.isFinite(v));
    graphs.replaceChildren(
      fields.length?radar(changes):h('p',{},'同じ項目を2回測ると、初回からの変化を比較できます。'),
      tech.some(([,v])=>Number.isFinite(v))?radar(tech,true):h('p',{},'登攀技術を測ると、分野ごとの点数が表示されます。'));
    overview.replaceChildren(
      h('div',{},h('small',{},'測定した項目'),h('b',{},new Set(rows.map(r=>r.param)).size)),
      h('div',{},h('small',{},'目標設定'),h('b',{},goals.length)),
      h('div',{},h('small',{},'比較できる分野'),h('b',{},fields.length+' / 6')));
  }
  if(chosen){render();panel.classList.add('guide');return panel;}
  const overview=h('div',{class:'ct-daily ct-ability'});
  cat.onchange=()=>{
    item.replaceChildren(...params.filter(p=>p.cat===cat.value).map(p=>h('option',{value:p.id},p.name)));
    render();
  };
  item.onchange=render;
  cat.onchange();
  return h('div',{class:'journal ability'},h('header',{},h('a',{href:'#charts'},'← グラフ'),h('h1',{},'能力と目標')),
    overview,h('a',{href:'#charts/guide'},'初回能力測定ガイド →'),
    h('button',{class:'btn',onclick:()=>graphs.scrollIntoView()},'レーダーを見る ↓'),
    field('分野',cat),field('測定項目',item),panel,graphs);
}
