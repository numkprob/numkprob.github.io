import {h} from './dom.js';
import {localDate} from './today.js';
import {plan} from '../systems/planner.js';

const card=(title,...items)=>h('section',{class:'sheet'},h('h2',{},title),items);
const note=text=>h('small',{},text);
const fold=(title,open,...items)=>h('details',{open},h('summary',{},title),items);
const link=(href,label)=>h('a',{href,class:'btn btn--ghost'},label);
const pct=x=>Math.round(x*100)+'%';

export async function plannerView(app,data) {
  const load=async key=>(await fetch('data/'+key+'.json')).json();
  const [{params},rules,cfg,measurements,goals,wellness,pain]=await Promise.all([
    load('parameters'),load('rules'),load('planner'),
    ...['measurements','goals','wellness','pain'].map(k=>app.db.getAll(k))]);
  const on=localDate(),input={...data,measurements,goals,wellness,pain};
  let rested=false;
  const view=h('div',{class:'journal week-plan'});
  const first=h('input',{type:'date',max:on,required:true});
  const last=h('input',{type:'date',max:on,required:true});
  const rpe=h('input',{type:'number',min:1,max:10,inputmode:'numeric'});
  first.onchange=()=>{last.min=first.value;};
  const form=h('form',{class:'journal',onsubmit:e=>{
    e.preventDefault();
    render({first:first.value,last:last.value,rpe:rpe.value?+rpe.value:null});
  }},...[['指トレ開始日',first],['前回の日付',last],['前回のきつさ（RPE 1〜10・任意）',rpe]]
    .map(([label,el])=>h('label',{class:'field'},label,el)),h('button',{class:'btn'},'再計算'));
  function render(history) {
    const {rows,start,ready,missing,recovery,days,loads,dose,frequency,pull,caution,evidence}
      =plan(on,rested?{...input,wellness:[{id:on,sleep:8,fatigue:2}],pain:[]}:input,{params,rules,cfg},history);
    const hold=ready.level==='赤';
    const top=rows[0];
    const summary=a=>[...new Set(a.hits)].join('・')+' '+a.hits.length+'件 / 原因全'+a.total+'件';
    view.replaceChildren(link('#charts','← グラフ'),
      card(start.slice(5).replace('-','/')+' からの7日間',
        h('strong',{},hold?'練習を保留':recovery.length?'回復週 · 時間を約35%短縮':'通常週',
          '　体調 '+(missing&&ready.level==='緑'?'未記録':ready.level)),
        ...[...recovery,...ready.reasons].map(note),
        missing&&note('今日・昨日の体調が未記録です。'),
        ready.ratio==null&&note('負荷比は記録不足で未判定'),
        hold?'痛む部位を休め、しびれ・腫れ・鋭い痛みは受診を優先してください。':
          caution?'強度を一段下げ、指トレと懸垂を保留。痛む動作は中止してください。':'当日の体調と痛みを確認してから開始してください。',
        link('#today','今日の体調を確認'),
        rested&&note('比較用 · 睡眠8時間、疲労2、痛みなし'),
        app.demo&&h('button',{class:'btn',onclick:()=>{rested=!rested;render();}},rested?'睡眠不足の例に戻す':'休養後の例を試す')),
      card('弱点の優先度【仮説】',
        evidence?[h('strong',{},'1　'+top.label),top.hits.length>0&&note(summary(top)),
          !hold&&!caution&&top.pain===1&&top.bucket==='technique'&&top.drill,
          fold('11領域の順位と理由',false,
            note('重要度 ×（不足度40% ＋ 失敗40% ＋ 完登率の差20%）× 痛み係数。過去28日前からの原因件数を最多領域で割ります。未測定・目標なしは不足度0.5の仮置きです。'),
            rows.map((a,i)=>h('div',{class:'rank-item'},
              h('b',{},(i+1)+'　'+a.label+'　'+a.score.toFixed(2)),
              h('progress',{max:3,value:a.score,'aria-label':a.label}),
              note('重要度 '+a.importance+' · 不足度 '+a.deficit.toFixed(2)+'（'+a.source+'）'),
              note(summary(a)+' · '+(a.total?pct(a.hits.length/a.total):'記録なし')),(a.holds||a.tags||a.angles)&&note(a.n<3?'該当 '+a.n+'課題 · 3課題未満のため差を除外':
                '完登 '+pct(a.rate)+' / 全体 '+pct(a.overall)+' · 相対差 '+pct(a.gap)),
              a.pain<1&&note('関係部位の痛みで × '+a.pain))))]:
          'まだ弱点を絞れません。未完の原因か能力測定を記録してください。',
        link('#charts/guide','初回能力測定ガイド'),link('#charts/ability','測定・目標を更新')),
      (evidence||hold)?card('翌週の計画案',note('練習時間は経験則です。4週ごとに回復週を設けます。'),
        days.map((d,i)=>fold(d.date.slice(5).replace('-','/')+' '+ '月火水木金土日'[i]+'　'+
          (d.level==='休'?'休養':d.level+'強度')+'　'+d.minutes+'分',i===0,
          d.blocks.length?d.blocks.map(b=>h('p',{},h('b',{},b.label+' · '+b.minutes+'分'),b.detail&&note(b.detail))):'完全休養'))):'',
      card('指トレ・懸垂【経験則】',
        h('b',{},'指トレ'),
        !loads.length?'最大保持力が未測定です。測定までは保留。':!frequency||!evidence?'今回の判定では保留。':[
          '週'+frequency+'回 · 最大の'+pct(dose.pct)+'（'+dose.why+'）',
          note(dose.dose+' / 休み'+dose.rest_s+'秒'),
          loads.map(s=>note(s.name+' '+({L:'左',R:'右',value:'両手'})[s.side]+' '+s.kg.toFixed(1)+' kg'+
            (s.weight?'（'+(s.kg>=s.weight?'加重':'補助')+Math.abs(s.kg-s.weight).toFixed(1)+' kg）':''))),
          note('痛みが出た握りは中止。器具の刻みに合わせて切り下げてください。'),
          fold('前回の指トレを反映（保存なし）',false,form)],
        h('b',{},'懸垂'),!pull?'最大回数を測定してください。':caution||!evidence?'保留':pull),
      app.demo?'':link('?demo#charts/plan','架空データで試す'));
  }
  render();
  return view;
}
