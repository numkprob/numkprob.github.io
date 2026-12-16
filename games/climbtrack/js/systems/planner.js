import {status,symmetry,median} from './metrics.js';
import {daysAgo,readiness} from './readiness.js';
import {grades} from './posts.js';

const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
const clip=x=>Math.min(1,Math.max(0,x));
const weeks=(a,b)=>Math.floor((Date.parse(a)-Date.parse(b))/604800000);
// Python round はちょうど半分を偶数に寄せる
const round=x=>x%1===.5 && Math.floor(x)%2===0?Math.floor(x):Math.round(x);
const monday=d=>daysAgo(d,(new Date(d).getUTCDay()+6)%7);

function rank(on,data,cfg,stats,pains) {
  const c=cfg.priority, problems=new Map(), failures=[];
  const dates=new Map(data.sessions.map(s=>[s.id,s.date]));
  for(const p of data.posts) {
    const date=dates.get(p.sessionId);
    if(!(date>=daysAgo(on,c.window_days)&&date<=on)) continue;
    failures.push(...(p.causes??[]));
    const grade=grades.indexOf(p.grade);
    if(grade<0) continue;
    const q=problems.get(p.problemId)??{grade,angle:p.angle,holds:[],tags:[],sent:false};
    q.sent ||= p.result!=='project';
    for(const key of ['holds','tags']) q[key].push(...(p[key]??[]));
    problems.set(p.problemId,q);
  }
  const all=[...problems.values()], floor=median(all.map(p=>p.grade))-1;
  const pool=all.filter(p=>p.grade>=floor);
  const rate=ps=>ps.length?mean(ps.map(p=>+p.sent)):0;
  const overall=rate(pool);
  const rows=cfg.area.map(a=>{
    const measured=stats.filter(s=>a.params.includes(s.id));
    const deficits=[];
    if(a.use_lsi) {
      for(const id of a.params) {
        const lsi=symmetry(data.measurements.filter(m=>m.param===id))?.lsi;
        if(lsi!=null) deficits.push(clip((100-lsi)/20));
      }
    } else for(const s of measured) {
      if(s.scale==='ordinal') deficits.push(1-s.latest/3);
      else if(s.progress!=null) deficits.push(1-clip(s.progress/100));
    }
    const source=deficits.length?'測定':!measured.length?'要測定':a.use_lsi?'同日の左右値が必要':'目標未設定';
    const deficit=deficits.length?mean(deficits):c.unknown_deficit;
    const hits=failures.filter(f=>a.causes.includes(f));
    const segment=pool.filter(p=>a.angles?.includes(p.angle)||
      ['tags','holds'].some(k=>a[k]?.some(t=>p[k].includes(t))));
    const gap=segment.length>=3&&overall?clip(1-rate(segment)/overall):0;
    const pain=['mid','high'].includes(a.load)&&pains.some(p=>p.date>=daysAgo(on,c.pain_lookback_days)
      &&p.score>=c.pain_threshold&&a.pain_regions.includes(p.region))?c.pain_factor:1;
    return {...a,source,deficit,hits,total:failures.length,gap,n:segment.length,overall,rate:rate(segment),pain};
  });
  const max=Math.max(1,...rows.map(a=>a.hits.length));
  for(const a of rows) a.score=a.importance*a.pain*(c.w_deficit*a.deficit+
    c.w_failures*a.hits.length/max+c.w_send_gap*a.gap);
  return rows.sort((a,b)=>b.score-a.score);
}

export function fingerDose(c,start,history,pains) {
  const {first,last,rpe}=history;
  const stage=c.stages.filter(s=>s.from_week<=(first?weeks(start,first):0)).at(-1);
  const {lo,hi}=stage;
  if(!last) return {...stage,pct:lo,why:'前回記録なし'};
  if(pains.some(p=>p.date>=last&&p.region==='finger'&&p.score>0)||rpe>=c.rpe_hard)
    return {...stage,pct:lo*.9,why:'前回以降の指の痛み、または強い負荷'};
  if(rpe!=null&&rpe<=c.rpe_easy) return {...stage,pct:hi,why:'前回の負荷が軽め'};
  return {...stage,pct:(lo+hi)/2,why:'前回の負荷が中程度または不明'};
}

export function plan(on,input,{params,rules,cfg},history={}) {
  const start=daysAgo(monday(on),-7);
  const data={...input,measurements:input.measurements.filter(m=>m.date<=on)};
  const ready=readiness(on,data,rules);
  const pains=data.pain.filter(d=>d.id<=on).flatMap(d=>d.items.map(p=>({...p,date:d.id,
    region:Object.keys(cfg.regions).find(k=>cfg.regions[k].some(w=>p.site.includes(w)))})));
  const stats=[];
  for(const p of params) for(const side of ['value','L','R']) {
    const s=status(p,data.measurements,data.goals.find(g=>g.id===p.id),side);
    if(s) stats.push({...p,...s,side});
  }
  const rows=rank(on,data,cfg,stats,pains);
  const first=data.sessions.filter(s=>s.date<=on&&s.intensity!=='休').map(s=>s.date).sort()[0];
  const week=first?weeks(start,monday(first))+1:1;
  const recovery=[];
  if(week%4===0) recovery.push('記録開始から第'+week+'週');
  const recent=data.wellness.filter(w=>w.id>=daysAgo(on,6)&&w.id<=on);
  const avg=k=>mean(recent.map(w=>w[k]).filter(Number.isFinite));
  if(avg('sleep')<rules.sleep) recovery.push('7日間の平均睡眠 '+avg('sleep').toFixed(1)+'時間');
  if(avg('fatigue')>=rules.fatigue) recovery.push('7日間の平均疲労 '+avg('fatigue').toFixed(1));
  if(ready.ratio>rules.ratio) recovery.push('負荷の急増');
  const missing=!recent.some(w=>w.id>=daysAgo(on,1));
  const caution=ready.level!=='緑'||missing;
  const dose=fingerDose(cfg.finger,start,history,pains);
  const weight=[...data.wellness,...data.measurements.filter(m=>m.param==='bodyweight_kg').map(m=>({id:m.date,weight:m.value}))]
    .filter(w=>w.id<=on&&w.weight).sort((a,b)=>a.id.localeCompare(b.id)).at(-1)?.weight;
  const loads=stats.filter(s=>['finger_half','finger_open','finger_2h_half_hang'].includes(s.id)&&s.latest>0)
    .map(s=>({...s,kg:s.latest*dose.pct,weight:s.id==='finger_2h_half_hang'?weight:null}));
  const mx=stats.find(s=>s.id==='pullup_max')?.latest;
  const pull=mx>0?Math.max(1,round(mx*.65))+'回 × '+(mx>=8?4:3)+'セット、休み150秒':null;
  const levels=[...cfg.week_template.days];
  if(recovery.length) levels[levels.lastIndexOf('高')]='中';
  // 黄・記録不足は一段軽く、赤は練習を保留する
  if(caution) levels.forEach((l,i)=>levels[i]=ready.level==='赤'?'休':({高:'中',中:'低',低:'低',休:'休'})[l]);
  const count=l=>levels.filter(x=>x===l).length;
  const warm=cfg.week_template.warmup_min;
  const budgets=levels.map(l=>round(({高:120,中:90,低:60,休:0})[l]*(recovery.length ? .65 : 1)));
  const flex=budgets.reduce((n,t)=>n+Math.max(0,t-warm),0);
  const mix={limit:.3,finger:.1,technique:.35,strength:.15,flexibility:.1};
  if(!loads.length||!count('高')) {mix.limit+=mix.finger;mix.finger=0;}
  const bucket=k=>rows.filter(a=>a.bucket===k&&a.pain===1);
  let mid=0,fingers=Math.min(count('高'),dose.per_week);
  const frequency=loads.length?fingers:0;
  const days=levels.map((level,i)=>{
    const minutes=budgets[i],blocks=[];
    const add=(label,share,detail)=>blocks.push({label,minutes:round(flex*share),detail});
    if(level==='高'){
      const a=bucket('limit')[0];
      add(a?.label??'軽い復習',mix.limit/count(level),a?.drill??'無理のない範囲で動きを確認');
      if(loads.length&&fingers>0) {
        fingers--;
        add('指トレ',mix.finger/dose.per_week,'下の指トレ欄を確認');
      }
    } else if(level==='中'){
      const tech=bucket('technique'),a=tech[mid++%tech.length];
      add(a.label,mix.technique*.7/count(level),a.drill);
      add('筋力・体幹',mix.strength/count(level),pull&&!caution?'懸垂 '+pull:'無理のない体幹練習');
    } else if(level==='低'){
      const a=rows.find(x=>['footwork','body_position'].includes(x.id)&&x.pain===1);
      add(a.label,mix.technique*.3/count(level),a.drill);
      add('柔軟性',mix.flexibility/count(level),'無理のない範囲で動きを確認');
    }
    const body=blocks.reduce((n,b)=>n+b.minutes,0);
    for(const b of blocks) b.minutes=round(b.minutes*(minutes-warm)/body);
    if(minutes) blocks.unshift({label:'準備・整理運動',minutes:warm});
    if(i===6) blocks.push({label:'週の振り返り',minutes:15});
    return {date:daysAgo(start,-i),level,blocks,minutes:blocks.reduce((n,b)=>n+b.minutes,0)};
  });
  return {start,rows,ready,missing,recovery,days,dose,frequency,loads,pull,caution,
    evidence:rows.some(a=>a.hits.length||a.source==='測定'||a.gap)};
}
