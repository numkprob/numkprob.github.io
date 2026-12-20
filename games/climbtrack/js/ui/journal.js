import {overview,ribbon} from './overview.js';
import {wallEditor,wallView} from './wall.js';
import {plannerView} from './planner.js';
import {reflection} from '../systems/reflection.js';
import {gymPicker} from './gyms.js';
import {abilities} from './abilities.js';
import {todayView,moreCharts} from './today.js';
import {h,s,toast,todayStamp,confirmDialog} from './dom.js';
import {grades,angles,results,records,uid,metrics,historyOf} from '../systems/posts.js';
import {importVideo} from '../systems/video.js';

const box = (...items)=>h('section',{class:'sheet'},items);
const line = (...items)=>h('div',{class:'row'},items.map(item=>typeof item==='string'?h('span',{},item):item));
const button = (title,onclick,primary=false)=>h('button',{type:'button',class:'btn btn--'+(primary?'primary':'ghost'),onclick},title);
const heading = title=>h('h2',{},title);
const input = (name,value,attrs={})=>h('input',{name,value,...attrs});
const field = (title,control)=>h('label',{class:'field'},title,control);
const number = (name,value,min=0,max)=>input(name,value,{type:'number',inputmode:'numeric',min,max});
const option = (value,label)=>h('option',{value},label);
const today = ()=>todayStamp().replace(/^(....)(..)/,'$1-$2-');
const label = p=>[p.grade,p.angle,p.name].filter(Boolean).join(' · ');
const outcome = p=>results[p.result]+'  /  '+p.tries+'回';

function choices(title,name,list,value,multi=false) {
  return h('fieldset',{},h('legend',{},title),line(list.map(k=>h('label',{class:'chip'},
    input(name,k,{type:multi?'checkbox':'radio',required:!multi,checked:multi?value?.includes(k):value===k}),
    name==='result'?results[k]:k))));
}

function editor(app,{sessions,problems,posts},old) {
  const p = old ?? {};
  const date = today();
  const active = sessions.find(r=>old?r.id===p.sessionId:r.date===date&&!r.closed);
  const gym = input('gym',active?.gym??posts[0]?.gym,{required:true,placeholder:'ジム名または略称',autocomplete:'off',readonly:!!active});
  const name = input('name',p.name,{placeholder:'例　青の三角'});
  const past = h('select',{'aria-label':'過去の課題'},option('','過去の課題から選ぶ'));
  const tries = number('tries',p.tries??1,1);
  tries.setAttribute('aria-label','トライ数');
  tries.required = true;
  const failure = choices('失敗原因','causes','左手で保持できない 足切れ 腰・重心の位置 ピンチが持てない スローパーが持てない 指で保持できない 足が滑った・乗れない ボディテンション不足 柔軟性（足が上がらない） ヒールが外れる・効かない トゥが外れる・効かない 引きつけ・ロックが足りない 取りにいって止められない ランジ・コーディネーション 届かない パンプ・持久 ムーブの読み違い 怖さ・思い切れない マントルで返せない その他'.split(' '),p.causes,true);
  const file = input('video',null,{type:'file',accept:'video/*'});
  const warning = h('small');
  file.onchange = ()=>warning.textContent=file.files[0]?.size>200000000?'200 MBを超えています。空き容量を確認してください。':'';
  const save = h('button',{class:'btn btn--primary'},old?'変更を保存':'記録を保存');
  const wall=wallEditor();
  const form = h('form',{class:'journal ct-editor'},
    h('small',{},app.demo?'デモ用の記録です。再読み込みでリセットします。':'自分用の記録です。フレンドへの練習回数の公開は設定から確認できます。'),
    active?h('small',{},active.date+'　'+active.gym+'　'+active.intensity+'強度'):
      box(gymPicker(app,gym,sessions),choices('強度','intensity',['低','中','高'],'中')),
    box(past,field('課題名・色',name),
      choices('グレード','grade',grades,p.grade??posts[0]?.grade),
      choices('傾斜','angle',angles,p.angle??posts[0]?.angle),
      wall.node,
      choices('結果','result',Object.keys(results),p.result),
      line('トライ数',button('−',()=>tries.stepDown()),tries,button('＋',()=>tries.stepUp())),
      failure,h('details',{open:!!p.videoId},h('summary',{},'動画を添付（任意）'),field(p.videoId?'動画を差し替える':'動画を撮影・選択',file),warning,
      h('small',{},'1080p推奨。動画は書き出し対象外です。元の動画も端末に残してください。')),
      h('details',{},h('summary',{},'到達・ホールド・技術・メモ'),
        field('到達（手目）',number('highpoint',p.highpoint)),
        choices('ホールド','holds','カチ ピンチ スローパー ポケット ガバ アンダー サイド ガストン ハリボテ カンテ 粒足 薄足'.split(' '),p.holds,true),
        choices('技術','tags','ヒール トゥ キョン ランジ デッド コーディネーション マントル フラッグ コンプレッション ハイステップ スメア'.split(' '),p.tags,true),
        field('メモ',h('textarea',{name:'note'},p.note))),save));
  function refresh() {
    past.replaceChildren(option('','過去の課題から選ぶ'),...problems.filter(r=>r.gym===gym.value.trim()&&r.name).map(r=>option(r.id,label(r))));
  }
  gym.oninput = refresh;
  refresh();
  past.onchange = ()=>{
    const r = problems.find(r=>r.id===past.value);
    if (r) { name.value=r.name; form.elements.grade.value=r.grade; form.elements.angle.value=r.angle; }
  };
  function selectWall(){
    wall.select(problems.find(r=>r.gym===gym.value.trim()&&r.name===name.value.trim()&&
      (r.name||r.id===p.problemId)&&r.grade===form.elements.grade.value&&r.angle===form.elements.angle.value));
  }
  form.oninput=selectWall;
  function sync() {
    selectWall();
    const result = form.elements.result.value;
    failure.hidden = result!=='project';
    tries.disabled = result==='flash';
    if (tries.disabled) tries.value=1;
    for (const btn of tries.parentElement.querySelectorAll('button')) btn.disabled=tries.disabled;
  }
  form.onchange=sync;
  sync();
  form.onsubmit=async e=>{
    e.preventDefault();
    if (save.disabled) return;
    if(!active&&!gym.value.trim()) {gym.focus();return toast('ジム名を入力してください');}
    save.disabled=true;
    save.textContent='保存中…';
    const data = new FormData(form);
    try {
      const session = active??{id:uid(),date,gym:gym.value.trim(),intensity:data.get('intensity')};
      const values = {name:name.value.trim(),grade:data.get('grade'),angle:data.get('angle'),
        result:data.get('result'),tries:+tries.value,highpoint:data.get('highpoint')?+data.get('highpoint'):null,
        holds:data.getAll('holds'),tags:data.getAll('tags'),causes:data.getAll('causes'),note:data.get('note')};
      const rows = records(session,problems,values,old);
      if(!await wall.apply(rows)){
        save.disabled=false;
        save.textContent=old?'変更を保存':'記録を保存';
        return;
      }
      const video = file.files[0]?await importVideo(file.files[0],p.videoId??undefined):null;
      if(video){ rows.videos=video; rows.posts.videoId=video.id; }
      if (active) delete rows.sessions;
      await app.db.saveRecords(rows);
      if(form.isConnected) app.go(old?'timeline/'+p.id:'timeline');
      toast(video&&!video.thumb?'保存しました。動画の再生を確認してください。':'保存しました');
    } catch(error) {
      toast('保存できません。入力と空き容量を確認してください。'+(error?.message??''),'error');
      save.disabled=false;
      save.textContent='もう一度保存';
    }
  };
  return form;
}

function finish(app,r) {
  const minutes=number('minutes',r.minutes);
  const rpe=number('rpe',r.rpe,0,10);
  const form=h('form',{class:'sheet'},field('時間（分）',minutes),field('きつさ（RPE 0〜10）',rpe),
    h('button',{class:'btn btn--primary'},'セッションを終了'));
  form.onsubmit=async e=>{
    e.preventDefault();
    try {
      await app.db.put('sessions',{...r,closed:true,minutes:minutes.valueAsNumber||null,rpe:rpe.value===''?null:+rpe.value});
      app.go('timeline');
    } catch { toast('終了を保存できませんでした','error'); }
  };
  return h('details',{},h('summary',{},r.gym+'　セッションを終了する'),form);
}

function replay(app,p,rows) {
  const others=rows.filter(row=>row.id!==p.id && row.videoId && row.videoId!==p.videoId);
  const title=row=>[row.date,outcome(row)].join(' · ');
  const panel=row=>h('div',{},h('small',{},title(row)),media(app,row,true));
  const pair=h('div',{class:'replays'},panel(p));
  const select=h('select',{},option('','1本で見る'),
    others.map((row,i)=>option(row.id,(i+1)+' · '+title(row))));
  const speed=h('select',{},[1,0.5,0.25].map(n=>option(n,n+'倍速')));
  const videos=()=>Array.from(pair.querySelectorAll('video'));
  const pause=()=>videos().forEach(v=>v.pause());
  const status=h('small',{role:'status'});
  const controls=line(button('一緒に再生',async()=>{
    const clips=videos();
    if(clips.length!==2) {status.textContent='2本の読み込みを確認してください。';return;}
    status.textContent='';
    try {await Promise.all(clips.map(v=>v.play()));}
    catch {clips.forEach(v=>v.pause());status.textContent='各動画の再生ボタンをお試しください。';}
  }),button('両方停止',pause));
  controls.hidden=true;
  select.onchange=()=>{
    pause();
    status.textContent='';
    pair.children[1]?.remove();
    const other=others.find(row=>row.id===select.value);
    if(other) pair.append(panel(other));
    controls.hidden=!other;
  };
  speed.onchange=()=>videos().forEach(v=>v.playbackRate=+speed.value);
  pair.addEventListener('loadedmetadata',event=>{
    event.target.playbackRate=+speed.value;
  },true);
  return h('div',{class:'journal'},others.length>0&&field('同じ課題の動画と比較',select),
    pair,field('再生速度',speed),controls,status);
}

function fineControls(video) {
  function step(delta) {
    video.pause();
    if(video.readyState>0)
      video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+delta));
  }
  return h('div',{class:'fine-steps'},button('−0.05秒',()=>step(-0.05)),button('＋0.05秒',()=>step(0.05)));
}

function media(app,p,full) {
  const el=h('div',{class:'film'},'▶ 動画');
  const observer=new IntersectionObserver(async entries=>{
    if(!entries.some(e=>e.isIntersecting)) return;
    observer.disconnect();
    try {
      const v=await app.db.get('videos',p.videoId);
      const blob=full?v?.blob:v?.thumb;
      if (!v?.blob) { el.textContent='端末に動画がありません'; return; }
      if (!blob||!el.isConnected) return;
      const url=URL.createObjectURL(blob);
      const node=full?h('video',{controls:true,playsinline:true,src:url,onerror:()=>el.replaceChildren('この形式は再生できません')}):h('img',{src:url,alt:''});
      el.replaceChildren(node,full?fineControls(node):h('span',{},'▶'));
      const cleanup=new MutationObserver(()=>{
        if(!node.isConnected) {
          if(full) node.pause();
          URL.revokeObjectURL(url);
          cleanup.disconnect();
        }
      });
      cleanup.observe(document.getElementById('app'),{childList:true,subtree:true});
    } catch { el.textContent='動画を読み込めません'; }
  });
  observer.observe(el);
  return el;
}

function timeline(app,{posts,sessions,problems}) {
  const cards=new Set(problems.filter(r=>r.wall).map(r=>r.id));
  const select=(title,items)=>h('select',{'aria-label':title},option('',title),items.map(k=>option(k,results[k]??k)));
  const grade=select('級・段',grades), angle=select('傾斜',angles), result=select('結果',Object.keys(results));
  const video=input('only',null,{type:'checkbox'});
  const count=h('small',{role:'status'});
  const clear=button('解除',()=>{grade.value=angle.value=result.value='';video.checked=false;filters.onchange();});
  const filters=line(grade,angle,result,h('label',{},video,' 動画あり'),clear);
  filters.classList.add('ct-filters');
  const list=h('div',{class:'journal'});
  filters.onchange=()=>{
    const rows=posts.filter(p=>(!grade.value||grade.value===p.grade)&&(!angle.value||p.angle===angle.value)&&
      (!result.value||result.value===p.result)&&(!video.checked||p.videoId));
    clear.disabled=!(grade.value||angle.value||result.value||video.checked);
    count.textContent=rows.length+' / '+posts.length+'件';
    list.replaceChildren(...rows.map(p=>h('a',{class:'sheet entry',href:'#timeline/'+p.id},
      h('div',{class:'ct-meta'},h('small',{},p.date+'　'+p.gym),h('b',{'data-result':p.result},results[p.result])),
      p.videoId&&media(app,p,false),
      h('div',{class:'ct-detail'},h('strong',{},p.grade),h('div',{},heading(p.name||p.angle),
        h('small',{},[p.name&&p.angle,p.tries+'トライ',cards.has(p.problemId)&&'課題カードあり'].filter(Boolean).join(' · '))),h('span',{'aria-hidden':true},'→')),
      p.causes?.length>0&&h('small',{},p.causes.join(' ・ ')),
      p.note&&h('small',{},p.note))));
    if(posts.length&&!rows.length) list.append(box('一致する記録はありません。絞り込みを解除してください。'));
  };
  filters.onchange();
  const focus=reflection(posts);
  const about=h('details',{class:'sheet ct-about'},
      h('summary',{},'climbtrack について・分析のしくみ'),
      h('p',{},'登れなかった一本を、次の練習に生かすための記録帳です。投稿に失敗の原因を残し、同じ課題の動画を並べて動きの違いを見返せます。'),
      h('p',{},'端末を変えるときは、壁の写真を含む記録を設定からファイルに書き出してください。動画は移せないので原本を別に残してください。デモは架空の記録だけを使い、再読み込みで元に戻ります。'),
      !app.demo&&posts.length>0&&h('a',{href:'?demo'},'架空のデータで試す →'),
      heading('完登率と負荷'),
      h('p',{},'グレード別完登率 ＝ 完登した課題数 ÷ 挑戦した課題数 × 100。例えば同じ課題に3回挑んで完登し、もう1課題が未完なら、1 ÷ 2 で50%です。週別の棒は完登した投稿を毎回数えます。'),
      h('p',{},'負荷 ＝ 時間（分）× 自分で感じたきつさ（RPE）。どちらかが未入力なら計算しません。'),
      heading('能力の変化'),
      h('p',{},'改善率 ＝（最新値 − 初回値）÷ 初回値の絶対値 × 100。小さいほどよい項目は符号を反転します。初回が0なら計算できません。'),
      h('p',{},'達成率 ＝（最新値 − 初回値）÷（目標値 − 初回値）× 100。範囲は−100〜150%。左右比は両側を測った最新日の左の最大値 ÷ 右の最大値 × 100です。'),
      heading('翌週の練習を選ぶ目安'),
      h('p',{},'優先度 ＝ 重要度 × 痛みによる係数 ×（不足度 × 0.4 ＋ 失敗原因の相対頻度 × 0.4 ＋ 完登率の落差 × 0.2）。重みは仮説です。'),
      h('p',{},'不足度は目標までの残りや左右差から求めます。失敗原因は最も多い分野を1とし、完登率は似た難度の課題全体と分野別で比べます。'),
      h('a',{href:'#charts/plan'},'弱点分析・翌週の計画を見る →'));
  return [overview(app,posts,sessions,today()),
    sessions.filter(r=>!r.closed&&r.date===today()).map(r=>finish(app,r)),
    focus&&box(heading('次回の着眼点 · '+focus.cause),
      h('small',{},'原因を記録した直近の未完 '+focus.total+'件のうち'+focus.count+'件'),
      h('p',{},focus.question),h('a',{href:'#timeline/'+focus.post.id},'この記録を見返す →')),
    posts.length>0&&h('details',{class:'sheet ct-about'},h('summary',{},'履歴を絞り込む　',count),filters),
    list,about];
}

function detail(app,{posts,sessions,problems},p) {
  const wall=problems.find(r=>r.id===p.problemId)?.wall;
  async function removePost() {
    const ok=await confirmDialog({
      title:'この記録を削除しますか？',
      body:[p.date,label(p)].filter(Boolean).join('　')+'。'+
        (p.videoId?'この投稿だけで使っている動画も削除します。':'')+
        '課題（写真と印を含む）とセッション、他の投稿は残ります。削除は取り消せません。',
      ok:'削除する',danger:true,
    });
    if(!ok) return;
    try { await app.db.deletePost(p.id); }
    catch { return toast('削除できませんでした。再読み込みして確認してください。','error'); }
    app.go('timeline');
    toast('記録を削除しました');
  }
  const {rows,first}=historyOf(posts,p.problemId);
  const r=sessions.find(r=>r.id===p.sessionId);
  return [h('a',{href:'#timeline'},'← 登攀履歴'),box(line(p.date,p.gym,r?.intensity,r?.minutes&&r.minutes+'分',r?.rpe!=null&&'RPE '+r.rpe),
    heading(label(p)),wall&&[wallView(wall),h('small',{},'課題カード　S スタート · G ゴール · 手 · 足')],p.videoId&&replay(app,p,rows),line(outcome(p),p.highpoint!=null&&p.highpoint+'手目まで'),
    [p.holds,p.tags,p.causes].flat().filter(Boolean).join(' ・ '),h('p',{},p.note),
    button('編集',()=>app.go('post/'+p.id)),
      h('button',{type:'button',class:'btn btn--danger',onclick:removePost},'この記録を削除')),box(heading('同じ課題の履歴'),
      first?first+'回目のセッションで完登':'挑戦中',
      rows.map(row=>h('a',{href:'#timeline/'+row.id},row.date+'　'+outcome(row)+(row.id===p.id?' ←':''))))];
}

function charts({posts}) {
  const {weeks,rates}=metrics(posts);
  const used=grades.filter(g=>rates.has(g));
  const colors=['#162d51','#497bb0','#9b673c','#498272','#845787','#657240','#ad4853','#467283','#746044','#585999','#356044','#87456b','#504e48','#274470'];
  const color=g=>colors[used.indexOf(g)];
  const total=m=>[...m.values()].reduce((a,b)=>a+b,0);
  const max=Math.max(1,...Array.from(weeks.values(),total));
  function bar(counts,limit) {
    let x=0;
    return s('svg',{viewBox:'0 0 300 18',width:'100%','aria-hidden':true},
      s('rect',{width:300,height:18,fill:'var(--paper-2)'}),
      used.map(g=>{
        const width=300*(counts.get(g)||0)/limit;
        const rect=s('rect',{x,width,height:18,fill:color(g)});
        x+=width;
        return rect;
      }));
  }
  return [box(heading('週ごとの完登数'),h('small',{},'月曜始まり · 投稿のある週のみ。フラッシュを含む'),
    line(used.map(g=>h('strong',{style:'color:'+color(g)},'■ '+g))),
    [...weeks.keys()].sort().reverse().map(w=>{
      const counts=weeks.get(w);
      return h('div',{},line(w+'〜',total(counts)+'本'),bar(counts,max),
        h('small',{},[...counts].map(([g,n])=>g+' '+n+'本').join('　')));
    })),
    box(heading('グレード別の完登率'),'完登した課題 ÷ 触った課題',
      used.map(g=>{
        const {sent,all}=rates.get(g);
        return h('div',{},line(g,Math.round(100*sent.size/all.size)+'%　'+sent.size+' / '+all.size+'課題'),
          bar(new Map([[g,sent.size]]),all.size));
      })),!posts.length&&'一本記録するとグラフが表示されます。'];
}

export function journal(app,name) {
  const [page,id,measurement]=name.split('/');
  const root=h('div',{class:'journal'},'読み込み中…');
  if(page==='charts' && (id==='guide'||id==='ability')){
    abilities(app,id==='guide'?(measurement||'list'):null)
      .then(view=>root.replaceChildren(view))
      .catch(error=>{console.error(error);root.replaceChildren('測定を読み込めません。再読み込みしてください。');});
    return root;
  }
  Promise.all(['sessions','problems','posts'].map(k=>app.db.getAll(k))).then(async ([sessions,problems,raw])=>{
    const index=new Map(sessions.map(r=>[r.id,r]));
    const posts=raw.map(p=>({...p,date:index.get(p.sessionId)?.date,gym:index.get(p.sessionId)?.gym}))
      .sort((a,b)=>String(b.createdAt).localeCompare(a.createdAt));
    const data={sessions,problems,posts};
    if(page==='charts'&&id==='plan') return root.replaceChildren(await plannerView(app,data));
    const post=posts.find(p=>p.id===id);
    if(id&&!post) return root.replaceChildren('記録が見つかりません');
    const [title,content]=page==='post'?[id?'記録を編集':'一本を記録',editor(app,data,post)]:
      page==='today'?['今日',await todayView(app,sessions)]:
      page==='charts'?['グラフ',[posts.length>0&&ribbon(posts,today()),h('a',{class:'btn btn--primary',href:'#charts/plan'},'弱点分析・翌週の計画 →'),h('a',{class:'btn',href:'#charts/guide'},'初回能力測定ガイド →'),h('a',{class:'btn',href:'#charts/ability'},'能力測定・目標・レーダー →'),charts(data),moreCharts(data)]]:id?['記録の詳細',detail(app,data,post)]:['登攀履歴',timeline(app,data)];
    root.replaceChildren(h('header',{class:'ct-mast'},h('strong',{},'climbtrack'),h('h1',{},title)),h('div',{class:'journal'},content));
  }).catch(error=>{
    console.error(error);
    root.replaceChildren('記録を読み込めません。データを消さずに再読み込みしてください。');
  });
  return root;
}
