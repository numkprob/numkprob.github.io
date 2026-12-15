// Python 版 metrics.py に合わせ、左右の系列は独立に扱う。
export function status(p, rows, goal={}, side='value') {
  const series=rows.filter(r=>r.param===p.id && Number.isFinite(r[side]))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  if(!series.length) return null;
  const first=series[0], last=series.at(-1);
  const base=first[side], latest=last[side], sign=p.better==='lower'?-1:1;
  const change=p.scale==='ratio' && p.cat!=='Z' && base!==0 ? sign*(latest-base)/Math.abs(base)*100:null;
  const target=p.cat==='Z'?null:goal.target??(goal.target_pct!=null && p.scale==='ratio'
    ?base*(1+sign*goal.target_pct/100):null);
  const progress=target==null||target===base?null:Math.max(-1,Math.min(1.5,(latest-base)/(target-base)))*100;
  return {base,latest,change,target,progress,start:first.date,end:last.date};
}

export function symmetry(rows) {
  const days=new Map();
  for(const r of rows) {
    const pair=days.get(r.date)??{};
    for(const side of ['L','R']) if(Number.isFinite(r[side])) pair[side]=Math.max(pair[side]??-Infinity,r[side]);
    days.set(r.date,pair);
  }
  for(const date of [...days.keys()].sort().reverse()) {
    const {L,R}=days.get(date);
    if(L!=null && R!=null) return {date,lsi:R===0?null:L/R*100};
  }
  return null;
}

export function median(values) {
  const a=values.filter(Number.isFinite).sort((a,b)=>a-b);
  const i=Math.floor(a.length/2);
  return !a.length?null:a.length%2?a[i]:(a[i-1]+a[i])/2;
}

export function validRecord(store,r) {
  const valid=x=>Number.isFinite(x)&&x>=0;
  if(!r || typeof r.id!=='string') return false;
  if(store==='goals') return r.id!=='bodyweight_kg' &&
    ((valid(r.target)&&r.target_pct===undefined)||(valid(r.target_pct)&&r.target===undefined));
  return typeof r.param==='string' && typeof r.date==='string' && /^\d{4}-\d\d-\d\d$/.test(r.date)
    && (r.value!==undefined ? valid(r.value)&&r.L===undefined&&r.R===undefined :
      [r.L,r.R].some(valid)&&[r.L,r.R].every(x=>x===undefined||valid(x)));
}
