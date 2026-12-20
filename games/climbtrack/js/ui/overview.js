import {h,s} from './dom.js';
import {daysAgo} from '../systems/readiness.js';

// A climbing day can include several gyms. Count the dates, but keep every attempt.
export function snapshot(posts,date){
  const week=Array.from({length:7},(_,i)=>({date:daysAgo(date,6-i),tries:0}));
  const byDate=new Map(week.map(d=>[d.date,d]));
  const problems=new Set(),sent=new Set();
  for(const p of posts){
    const day=byDate.get(p.date);
    if(!day) continue;
    day.tries+=p.tries;
    problems.add(p.problemId);
    if(p.result==='send'||p.result==='flash') sent.add(p.problemId);
  }
  return {week,days:week.filter(d=>d.tries).length,tries:week.reduce((sum,d)=>sum+d.tries,0),
    projects:problems.size,sent:sent.size};
}

export function ribbon(posts,date){
  const {week,days,tries,sent,projects}=snapshot(posts,date);
  const peak=Math.max(1,...week.map(d=>d.tries));
  return h('section',{class:'ct-week','aria-label':'直近7日間の記録'},
    h('div',{class:'ct-week-title'},h('h2',{},'直近7日間'),h('span',{},days+'日登った')),
    h('div',{class:'ct-week-bars'},week.map((d,i)=>h('div',{'aria-label':d.date+' '+d.tries+'トライ'},
      h('b',{},d.tries||'–'),h('i',{style:'height:'+Math.max(2,34*d.tries/peak)+'px'}),
      h('span',{},i===6?'今日':Number(d.date.slice(-2))+'日')))),
    h('div',{class:'ct-week-title'},h('span',{},h('b',{},tries),' トライ'),
      h('span',{},'完登 ',h('b',{},sent+' / '+projects),' 課題')));
}

export function overview(app,posts,sessions,date){
  const active=sessions.find(r=>!r.closed&&r.date===date);
  const recent=posts.filter(p=>p.date===date);
  const title=!posts.length?'最初の一本。':active?'セッション中':recent.length?'今日の登り':'前回の登り';
  const last=recent.length?recent:posts.filter(p=>p.date===posts[0]?.date);
  const details=posts.length?last.length+' 本の記録　'+last.reduce((n,p)=>n+p.tries,0)+' トライ':'課題と結果を記録。';
  const link=(href,text)=>h('a',{href},text);
  return [h('section',{class:'ct-cover'},
    h('div',{class:'ct-copy'},
      h('small',{},active||recent.length?date:posts[0]?.date||'BOULDERING LOG'),
      h('h2',{},title),h('p',{},details),
      h('a',{class:'ct-start',href:'#post'},posts.length?'＋ もう一本記録':'＋ 記録を始める'))),
    !posts.length&&!app.demo&&h('a',{href:'?demo',class:'ct-trial'},h('b',{},'架空の記録で試す'),h('span',{},'履歴・分析を体験 →')),
    h('nav',{class:'ct-shortcuts','aria-label':'記録の近道'},
      link('#today','今日の体調'),link('#charts/ability','能力・目標'),link('#charts/plan','練習計画')),
    app.demo&&h('p',{class:'ct-caption'},'デモでは記録を自由に変更できます。再読み込みで元に戻り、実際の記録には影響しません。'),
    posts.length?ribbon(posts,date):h('section',{class:'sheet ct-first'},h('h2',{},'ジムですぐに記録'),
      h('p',{},'ジム名、グレード、傾斜と結果を入力。未完なら止まった理由を残せます。'),
      !app.demo&&h('small',{},'記録の詳細は自分用。フレンドに練習回数を公開するかは、相手ごとに選べます。',link('#settings','公開範囲を確認')),
      link('#charts/guide','初回の能力測定から始める →'))];
}

export function trend(history,key){
  const rows=history.filter(row=>Number.isFinite(row[key]))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).slice(-12);
  if(rows.length<2) return null;
  const values=rows.map(row=>row[key]);
  const lo=Math.min(...values),hi=Math.max(...values);
  const points=values.map((value,i)=>[6+288*i/(values.length-1),lo===hi?30:52-44*(value-lo)/(hi-lo)]);
  return h('div',{class:'ct-trend'},s('svg',{viewBox:'0 0 300 60',width:'100%',role:'img',
    'aria-label':rows.map(row=>row.date+' '+row[key]).join('、')},
    s('path',{d:'M6 8H294M6 30H294M6 52H294',stroke:'var(--line)','stroke-dasharray':'3 4'}),
    s('polyline',{points:points.join(' '),fill:'none',stroke:'currentColor','stroke-width':2.5}),
    points.map(([cx,cy],i)=>s('circle',{cx,cy,r:i===points.length-1?4.5:3,fill:'currentColor'}))),
    h('small',{},'直近'+rows.length+'回・測定順　'+values.join(' → ')));
}
