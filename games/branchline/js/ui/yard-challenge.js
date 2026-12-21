import { h, toast } from './dom.js';
import { routes } from './yard-routes.js';
import { Sandbox } from '../git/shell.js';
import { commitFiles, headCommit, worktree } from '../git/repo.js';

const sessions = new WeakMap();
export function yardChallengeStage(sandbox) {
 const repo=sandbox.findRepo();
 if(!repo) return 0;
 if(Object.keys(commitFiles(repo,headCommit(repo))).length) return 4;
 if(Object.keys(repo.index).length) return 3;
 return Object.keys(worktree(sandbox.fs,repo,Object.keys(sandbox.repos))).length ? 2 : 1;
}
function picture(index,step,total) {
 const x=24+220*step/total;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 268 94');
 svg.setAttribute('aria-hidden','true');
 const landmark=[
 '<path d="M34 44v-17h16l-5 5 5 5H34" fill="#ff8869" stroke="#ffe7bc"/>',
 '<circle cx="49" cy="29" r="12" fill="#ffe6ab" stroke="#314f66" stroke-width="3"/><path d="M49 21v8l6 4" stroke="#213c53" stroke-width="2" fill="none"/>',
 '<path d="M43 48V23m0 12 12-12" fill="none" stroke="#fff1ca" stroke-width="3"/><circle cx="43" cy="22" r="5" fill="#62f4cd"/><circle cx="56" cy="22" r="5" fill="#ffac56"/>',
 '<path d="M33 43V20h17v23m2-1V29h9v14" fill="#b8f0ed"/><path d="M36 26h10m-10 6h10" stroke="#21415c" stroke-width="3"/>',
 '<rect x="25" y="17" width="32" height="21" rx="4" fill="#ffdb8d"/><path d="M26 20l15 10 15-10" stroke="#be6440" stroke-width="2" fill="none"/>'
 ][+routes[index].chapter-1];
 const sky=['#14516a','#244269','#473568','#964839','#33416b'][+routes[index].chapter-1];
 svg.innerHTML=`<rect width="268" height="94" rx="12" fill="${sky}"/>
 <circle cx="204" cy="26" r="15" fill="#ffdb8d"/>
 <path fill="#89cfcd" opacity=".44" d="M0 53L28 31 44 39 78 12 106 39 130 29 147 47 168 33 202 53 235 37 268 48V69H0Z"/>
 <path d="M62 25L78 12 94 27 79 22 73 26 69 23Z" fill="#d4f5f5"/>
 <path fill="#143844" d="M0 49Q43 36 112 52T268 43V78H0Z"/>
 <path fill="#ffe5ad" d="M163 45h36v19h-36z"/><path fill="#ee7955" d="M156 46l9-10h31l10 10z"/><path fill="#24415a" d="M168 50h8v14h-8zM181 50h13v7h-13z"/>
 <g fill="#54bc99">${[13,28,121,134,217,257].map((t,i)=>`<path d="M${t} ${i%2?39:31}l-8 22h16Z"/>`).join('')}</g>
 ${landmark}
 <path d="M0 65H268" stroke="#bde1df" stroke-width="2"/>
 <g transform="translate(${x-20} 43)"><rect width="40" height="18" rx="5" fill="#fff5dd"/><path d="M0 11H40v4H0z" fill="#fb784e"/>
 <path d="M4 3h7v6H4zm10 0h7v6h-7zm13 0h10v6H27z" fill="#143448"/>
 <path d="M10 0l5-5h9l-4 5" stroke="#d1eced" fill="none" stroke-width="2"/>
 <circle cx="8" cy="19" r="3" fill="#101b2a"/><circle cx="32" cy="19" r="3" fill="#101b2a"/></g>
 <path d="M0 68H268v14q0 12-12 12H12Q0 94 0 82Z" fill="#0a2031"/>
 <path d="M24 80H244" stroke="#547388" stroke-width="3"/><path d="M24 80H${x}" stroke="#59dfc0" stroke-width="3"/>
 ${Array.from({length:total+1},(_,k)=>`<circle cx="${24+220*k/total}" cy="80" r="${k===step?6:3.5}" stroke="${k<=step?'#68e7cd':'#8aa8b4'}" stroke-width="2" fill="${k===step?'#ffdf89':k<step?'#68e7cd':'#102638'}"/>`).join('')}`;
 return svg;
}

export function createYardChallenge(game,sandbox,index,useCommand) {
 const key=game.state;
 if(!sessions.has(key))sessions.set(key,new Map());
 const book=sessions.get(key);
 const route=routes[index];
 const state=book.get(index)||{pos:0};
 const el=h('section',{class:'ticket','aria-label':'小課題'});
 const live=h('div',{'aria-live':'polite'});
 const title=h('h2',{tabindex:'-1'},route.title);
 const progress=h('span',{class:'yardProgress','aria-live':'polite'});
 const count=h('b',{});
 const menu=h('details',{class:'departures'},h('summary',{},'小課題を選ぶ  ·  全9本'));
 const btn=(label,fn,cls='')=>h('button',{type:'button',class:cls,onclick:fn},label);
 const go=async(i,reset=false)=>{
   if(i===index&&!reset){menu.open=false;return}
   let model;
   if(i){
     if(!reset&&book.has(i))model=book.get(i).sandbox;
     else{
       model=new Sandbox();
       for(const cmd of routes[i].seed){
         const r=await model.execQuiet(cmd);
         if(r.code){toast('模型を準備できませんでした');return}
       }
       if(!el.isConnected)return;
       book.set(i,{pos:0,sandbox:model});
     }
   }
   if(el.isConnected)game.go('practice',{mission:i,model,show:true},{keepPrevious:true});
 };
 const items=routes.map((r,i)=>btn('',()=>go(i)));
 menu.append(...items);
 el.append(menu,h('div',{class:'ticketTop'},h('span',{},route.chapter+'章　/　'+(index?'課題専用の模型':'自由練習')),count),title,live);
 let last=-1;
 function refresh(info={}){
   const step=route.steps[state.pos];
   if(!index)state.pos=yardChallengeStage(sandbox);
   else if(step){
     const line=info.line?.trim().replace(/\s+/g,' ');
     const conflict=index===6&&state.pos===0;
     const ok=step.cmd.startsWith('edit ') ? info.saved?.endsWith('/README.md')&&sandbox.fs.read(info.saved).trim()!=='始発駅'
       : (line===step.cmd || (step.cmd.startsWith('git commit -m') && /^git commit -m\s+.+/.test(line)))&&(conflict?!!sandbox.findRepo()?.mergeHead:info.result?.code===0);
     if(ok)state.pos++;
   }
   const n=state.pos,total=route.steps.length;
   if(n===last)return;

   last=n;
   count.textContent=n===total?'✓ 到着':n+' / '+total+' 駅';
   items.forEach((b,i)=>{
     const done=(i?book.get(i)?.pos:yardChallengeStage(new Sandbox(key.practice??null)))===routes[i].steps.length;
     b.textContent=(done?'✓ ':i===index?'▸ ':'')+routes[i].chapter+'章　'+routes[i].title;
     b.setAttribute('aria-current',String(i===index));
   });
   live.replaceChildren(picture(index,n,total));
   if(n===total){
     live.append(h('strong',{},'✓  到着！'),h('p',{},route.end),btn(index===routes.length-1?'ほかの課題を見る':'次へ  ›  '+routes[index+1].title,()=>{if(index===routes.length-1){menu.open=true;menu.scrollIntoView({block:'nearest'})}else go(index+1)},'nextStop'));
   }else{
     const task=route.steps[n];
     const file=!index&&n===2?Object.keys(worktree(sandbox.fs,sandbox.findRepo(),Object.keys(sandbox.repos)))[0]:null;
     const cmd=file&&file!=='README.md'?'git add .':task.cmd;
     const hint=h('details',{class:'signal'},h('summary',{},'ヒントを見る'),
       h('p',{},'押すと入力欄に入ります。Enter で実行。'),
       btn(cmd,()=>useCommand(cmd),'sampleCmd'));
     live.append(h('strong',{},'次の駅  ›  '+task.name),h('p',{},task.why),hint);
   }
   progress.textContent=n===total?'✓ 到着':(n?'✓ '+n+'　':'')+'› '+route.steps[n].name;
 }
 el.append(h('small',{},index?'例のコマンドを順に実行。自由練習には影響しません。課題の進み具合は再読込まで。':'自由に入力しても進めます。練習場の状態は保存されます。'));
 if(index)el.append(btn('自由練習に戻る',()=>go(0),'backYard'));
 refresh();
 return {el,refresh,title,progress,restart:()=>go(index,true)};
}
