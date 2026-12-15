// 日付は端末の暦日。夏時間の影響を避け、日付同士の差だけをUTCで求める。
export const daysAgo = (date,n)=>new Date(Date.parse(date)-86400000*n).toISOString().slice(0,10);
export const load = s=>s.rpe==null || s.minutes==null ? null : s.rpe*s.minutes;

export function readiness(on,{sessions,wellness,pain},r) {
  const yesterday=daysAgo(on,1);
  const recent=x=>x.id===on || x.id===yesterday;
  const w=wellness.find(x=>x.id===on) ?? wellness.find(recent);
  const reasons=[];
  let red=false, medical=false;
  if(w?.sleep!=null && w.sleep<r.sleep) reasons.push(w.id+' 睡眠 '+w.sleep+'時間');
  if(w?.fatigue>=r.fatigue) reasons.push(w.id+' 疲労 '+w.fatigue+'/10');
  for(const day of pain.filter(recent)) {
    for(const p of day.items) {
      const urgent=r.medical.includes(p.kind);
      if(!urgent && p.score<r.caution) continue;
      medical ||= urgent;
      red ||= urgent || p.score>=r.stop;
      reasons.push(day.id+' '+p.site+' · '+p.kind+' '+p.score+'/10'+
        (urgent?'　受診を優先':p.score>=r.stop?'　この部位の負荷を避ける':'　高強度を控える'));
    }
  }
  const dates=new Set(sessions.filter(s=>s.intensity!=='休').map(s=>s.date));
  let streak=0;
  while(dates.has(daysAgo(on,streak+1))) streak++;
  if(streak>=r.days) reasons.push('昨日まで連続'+streak+'日');
  const enough=[...sessions.map(s=>s.date),...wellness.map(w=>w.id),...pain.map(p=>p.id)]
    .some(d=>d && d<=daysAgo(on,r.minDays));
  function sum(n) {
    const start=daysAgo(on,n);
    return sessions.reduce((a,s)=>a+(s.date>=start && s.date<on ? load(s)||0 : 0),0);
  }
  const weekly=sum(28)/4;
  const ratio=enough && weekly ? sum(7)/weekly : null;
  if(ratio>r.ratio) reasons.push('直近7日の負荷が4週平均の'+ratio.toFixed(2)+'倍');
  return {level:red?'赤':reasons.length?'黄':'緑',medical,reasons,streak,ratio};
}

export function breakdown(posts) {
  let steep=0,total=0;
  const causes=new Map();
  for(const p of posts) {
    total+=p.tries;
    if(['強傾斜','ルーフ'].includes(p.angle)) steep+=p.tries;
    for(const c of p.causes??[]) causes.set(c,(causes.get(c)||0)+1);
  }
  return {steep,total,causes:[...causes].sort((a,b)=>b[1]-a[1])};
}
