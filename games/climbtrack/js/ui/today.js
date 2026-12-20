import {h,toast,todayStamp} from './dom.js';
import {readiness,breakdown,load} from '../systems/readiness.js';

export const localDate=()=>todayStamp().replace(/^(....)(..)/,'$1-$2-');
const card=(title,...body)=>h('section',{class:'sheet'},h('h2',{},title),body);
const field=(label,input)=>h('label',{class:'field'},label,input);
const button=(text,onclick)=>h('button',{type:'button',class:'btn btn--ghost',onclick},text);
const number=(value,max,step=1)=>h('input',{type:'number',inputmode:step===1?'numeric':'decimal',min:0,max,step,value});

export async function todayView(app,sessions) {
  const date=localDate();
  const [wellness,pain,response]=await Promise.all([
    app.db.getAll('wellness'),app.db.getAll('pain'),fetch('./data/rules.json')]);
  const rules=await response.json();
  const result=readiness(date,{sessions,wellness,pain},rules);
  const w=wellness.find(x=>x.id===date);
  const report=card(date+'　'+(!w&&!result.reasons.length?'未入力':result.level+'の目安'),
    result.reasons.map(reason=>h('div',{},reason)),
    !w?'今日の体調を入力してください。':!result.reasons.length?'入力した範囲で注意項目はありません。':null,
    h('small',{},'体調は今日か昨日の最新、痛みは両日、登った日数と負荷は昨日まで。医療上の判断には使えません。'));
  const fields=[
    ['sleep','睡眠（時間）',24,0.1],['fatigue','疲労（0〜10）',10],
    ['motivation','やる気（0〜10）',10],['soreness','筋肉痛（0〜10）',10],
    ['weight','体重（kg・任意）',500,0.1]
  ];
  const inputs={};
  const rows=h('div',{class:'journal'});
  function add(p={}) {
    const site=h('input',{required:true,placeholder:'例　右手の中指',value:p.site,pattern:'.*\\S.*'});
    const score=number(p.score,10);
    score.required=true;
    const kind=h('select',{},['鈍','鋭','しびれ','腫れ','その他'].map(k=>
      h('option',{value:k,selected:k===p.kind},({鈍:'鈍い痛み',鋭:'鋭い痛み'})[k]??k)));
    const row=h('div',{class:'journal'},field('部位',site),field('痛み（0〜10）',score),
      field('種類',kind),button('この欄を外す',()=>row.remove()));
    row.read=()=>({site:site.value.trim(),score:+score.value,kind:kind.value});
    rows.append(row);
  }
  pain.find(x=>x.id===date)?.items.forEach(add);
  const form=h('form',{class:'journal'},card('今日の体調',fields.map(([key,title,max,step])=>{
    const input=inputs[key]=number(w?.[key],max,step);
    input.required=key!=='weight';
    if(key==='weight') input.min='0.1';
    return field(title,input);
  })),card('痛み','痛みがある部位ごとに追加します。しびれ・腫れ・鋭い痛みは受診を優先してください。',rows,
    button('＋ 部位を追加',()=>add())),h('button',{class:'btn btn--primary'},'保存して判定'));
  form.onsubmit=async e=>{
    e.preventDefault();
    if(date!==localDate()) return toast('日付が変わりました。今日を開き直してください','error');
    const record={id:date};
    for(const [key,input] of Object.entries(inputs)) record[key]=input.value===''?null:+input.value;
    try {
      await app.db.saveRecords({wellness:record,pain:{id:date,items:[...rows.children].map(row=>row.read())}});
      if(form.isConnected) app.go('today');
      toast('体調と痛みを保存しました');
    } catch { toast('保存できませんでした。空き容量を確認してください','error'); }
  };
  report.classList.add('ct-report');
  const summary=h('div',{class:'ct-daily'},fields.slice(0,4).map(([key,label])=>
    h('div',{},h('small',{},label.split('（')[0]),h('b',{},w?.[key]??'—'),h('small',{},key==='sleep'?' 時間':' / 10'))));
  form.classList.add('ct-health');
  const latest=h('strong',{role:'status'},'');
  const save=form.querySelector('button.btn--primary');
  for (const input of Object.values(inputs)) input.addEventListener('input',()=>{
    const filled=Object.values(inputs).filter(el=>el.required&&el.value!==''&&el.validity.valid).length;
    latest.textContent='入力済み '+filled+' / 4';
  });
  save.before(latest);
  return [report,w&&summary,!app.demo&&h('small',{},'体調・痛みはクラウド保存や自動同期に含まれます。フレンドには表示されません。'),
    w?h('details',{class:'sheet ct-edit-health'},h('summary',{},'今日の体調・痛みを編集'),form):form,
    h('a',{class:'btn',href:'#post'},'登った一本を記録 →')];
}

export function moreCharts({sessions,posts}) {
  const {steep,total,causes}=breakdown(posts);
  const loads=sessions.filter(s=>s.date && load(s)!=null).sort((a,b)=>b.date.localeCompare(a.date));
  function bars(list,empty) {
    const max=list.reduce((m,[,v])=>Math.max(m,v),1);
    return list.length?list.map(([label,value])=>h('div',{},label+'　'+value,
      h('progress',{value,max,style:'display:block;width:100%;accent-color:var(--ai)'}))):empty;
  }
  return [card('強傾斜の割合','強傾斜とルーフのトライ数 ÷ 全トライ数',
    total?h('div',{},Math.round(100*steep/total)+'%　'+steep+' / '+total+'回',
      h('progress',{value:steep,max:total,style:'display:block;width:100%;accent-color:var(--ai)'})):'投稿はまだありません'),
    card('失敗原因','選ばれた回数（複数回答）',bars(causes,'未完の投稿で原因を選ぶと表示します')),
    card('セッション負荷','きつさ（RPE）× 分',bars(loads.map(s=>[s.date+' '+s.gym,load(s)]),'セッション終了時に時間ときつさを入力してください'))];
}
