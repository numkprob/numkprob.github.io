import {h,toast,confirmDialog} from './dom.js';
import {candidates} from '../systems/holds.js';

const symbols = {スタート:'S',ゴール:'G',手:'手',足:'足'};

export function wallView(card, tap) {
  const image=h('img',{src:card.photo,alt:'課題の壁',draggable:'false'});
  if(tap) image.onclick=e=>{
    const rect=image.getBoundingClientRect();
    tap((e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height);
  };
  return h('div',{class:'wall'},image,card.marks.map(({x,y,kind})=>
    h('span',{class:'wall-pin',style:`left:${x*100}%;top:${y*100}%`,'aria-label':kind},symbols[kind])));
}

async function resize(file) {
  const img=new Image();
  const url=URL.createObjectURL(file);
  try {
    img.src=url;
    await img.decode();
    const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    const photo=canvas.toDataURL('image/jpeg',0.82);
    if(!photo.startsWith('data:image/jpeg;base64,')) throw new Error();
    return photo;
  } finally { URL.revokeObjectURL(url); }
}

export function wallEditor() {
  let selected='', color='', corner=null, hints=[], activeCard;
  let card, source, dirty=false, busy=false, kind='スタート';
  const host=h('div',{class:'journal'});
  const picker=h('input',{type:'file',hidden:true,accept:'image/*','aria-label':'壁の写真を撮影・選択'});
  const status=h('small',{role:'status'});
  const button=(text,onclick)=>h('button',{type:'button',class:'btn btn--ghost',onclick},text);
  const choose=button('写真を撮影・選択',()=>picker.click());
  picker.onchange=async()=>{
    const file=picker.files[0];
    if(!file) return;
    picker.value='';
    busy=picker.disabled=true;
    status.textContent='写真を準備中…';
    try {
      if(card&&!await confirmDialog({title:'写真を差し替えますか？',body:'今の印はリセットされます。投稿の保存で同じ課題全体に反映します。'})) return;
      card={photo:await resize(file),marks:[]};
      dirty=true;
      draw();
    } catch { toast('写真を開けません。JPEGやPNGで試してください。','error'); }
    finally { busy=picker.disabled=false; status.textContent=''; }
  };
  function draw(){
    if(card!==activeCard){
      activeCard=card; selected=''; color=''; corner=null; hints=[];
    }
    choose.textContent=card?'写真を差し替える':'写真を撮影・選択';
    host.replaceChildren();
    if(!card) return;
    const tools=Object.keys(symbols).map(key=>{
      const btn=button(key,()=>{
        kind=key;
        tools.forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
      });
      btn.setAttribute('aria-pressed',String(kind===key));
      return btn;
    });
    const undo=button('ひとつ戻す',()=>{card.marks.pop();dirty=true;draw();});
    undo.disabled=!card.marks.length;
    const view=wallView(card,(x,y)=>{
      if(color && !corner){
        corner={x,y};draw();return;
      }
      if(corner){
        const image=view.querySelector('img');
        if(!image.naturalWidth) return;
        try {
          hints=candidates(image,color,{x,y},corner);
          if(!hints.length) toast('候補なし。手動で印を付けられます。');
        } catch { toast('解析できません。手動で印を付けてください。','error'); }
        corner=null;color='';draw();return;
      }
      const {width,height}=view.getBoundingClientRect();
      let distance=15,target;
      for(const p of visible){
        const d=Math.hypot((p.x-x)*width,(p.y-y)*height);
        if(d<distance){distance=d;target=p;}
      }
      card.marks.push({kind,x:target?.x??x,y:target?.y??y});
      dirty=true;draw();
    });

    const visible=hints.filter(p=>!card.marks.some(m=>m.x===p.x&&m.y===p.y));
    for(const p of corner?[corner]:visible){
      view.append(h('span',{class:'wall-pin wall-hint',style:`left:${p.x*100}%;top:${p.y*100}%`}));
    }
    const colors=['赤','青','黄','手動'].map(label=>{
      const btn=button(label,()=>{
        selected=color=label==='手動'?'':label;corner=null;hints=[];draw();
      });
      btn.setAttribute('aria-pressed',String(label===(color||selected)&&!!(color||hints.length)||(!color&&!hints.length&&label==='手動')));
      return btn;
    });
    host.append(h('small',{},'印を選び、写真のホールドをタップ。S はスタート、G はゴールです。'),
      h('div',{class:'wall-tools'},tools),
      h('small',{},'色の候補を探す（実験・端末内のみ）'),
      h('div',{class:'wall-tools'},colors),
      h('small',{role:'status'},color?(corner?'範囲の反対側の角をタップ。':'探す範囲の左上、右下を順にタップ。'):
        hints.length?`残り${visible.length}件。白い輪をタップすると印になります。誤検出は無視し、微調整は「手動」で。`:'色を選ぶと範囲を指定できます。'),
      view,
      h('div',{class:'row'},card.marks.length+'か所',undo,button('写真を外す',async()=>{
        if(await confirmDialog({title:'写真と印を外しますか？',body:'保存すると同じ課題の全投稿から外れます。'})){
          card=null; dirty=true; draw();
        }
      })));
  }
  return {
    node:h('details',{class:'wall-editor'},h('summary',{},'課題カード · 壁の写真を撮影・選択'),
      h('div',{class:'journal'},picker,choose,status,host,h('small',{},'傾斜と下のホールド・技術も一緒に保存します。写真と印は同じ課題の投稿で共有し、控えにも入ります。'))),
    select(problem){
      if(dirty||busy||problem===source) return;
      source=problem;
      card=problem?.wall?structuredClone(problem.wall):null;
      draw();
      host.closest('details').open=!!card;
    },
    async apply(rows){
      if(busy) throw new Error('写真の準備中です');
      if(!dirty) return true;
      if(card&&rows.problems.wall&&source?.id!==rows.problems.id &&
        !await confirmDialog({title:'既存の課題カードを更新しますか？',body:'同じ課題の写真と印が置き換わります。'})) return false;
      if(card) rows.problems={...rows.problems,wall:card};
      else if(source?.id===rows.problems.id) { rows.problems={...rows.problems}; delete rows.problems.wall; }
      return true;
    }
  };
}
