'use strict'
const $=s=>document.querySelector(s), main=$('main'),statusText=$('#status'),errorBox=$('#error')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const kinds=['日常の料理','スイーツ'],tags=[['和食','洋食','中華','肉','魚','野菜','ご飯','麺','汁物'],['和菓子','洋菓子','焼き菓子','生菓子','ケーキ','チョコ','果物']]
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
const uid=()=>Date.now()+'-'+Math.random().toString(36).slice(2)
const fields=['name','date','source','base','steps','actual','method','result','next']
let db,book=[],entry,media=[],urls=[],kind=-1,filters=[],diary=false,dirty=false,busy=false,version=0
function alertUser(s){errorBox.textContent=s;errorBox.hidden=false}
function ready(){return !dirty&&!busy}
function clearView(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[];main.innerHTML=''}
function url(b){const u=URL.createObjectURL(b);urls.push(u);return u}
function request(q){return new Promise((res,rej)=>{q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
function read(store,key){let t=db.transaction(store).objectStore(store);return request(key?t.get(key):t.getAll())}
function persist(record,files){
 return new Promise((ok,bad)=>{
 const tx=db.transaction(['book','media'],'readwrite')
 tx.oncomplete=ok;tx.onabort=()=>bad(tx.error)
 try{tx.objectStore('book').put(record,record.id)
 for(const f of files)tx.objectStore('media').put(f.blob,f.id)
 }catch(e){tx.abort();bad(e)}
 })
}
async function save(){
 entry.updated=Date.now();dirty=true;version++
 if(busy)return
 busy=true;statusText.textContent='保存中…'
 try{while(dirty){
 const v=version,record=structuredClone(entry),pending=media.filter(f=>!f.saved)
 await persist(record,pending)
 pending.forEach(f=>f.saved=true)
 book=[record,...book.filter(x=>x.id!==record.id)]
 dirty=version!==v
 }
 statusText.textContent='保存済み ✓';errorBox.hidden=true
 }catch(e){statusText.textContent='未保存';alertUser('保存できません。前の保存分は残っています。画面を閉じずに下の「書き出す」で退避し、空き容量を確保して再保存してください。')}
 finally{busy=false}
}
window.onbeforeunload=e=>{if(!ready()){e.preventDefault();e.returnValue=true}}
function home(reset=false){
 if(!db||!ready())return
 if(reset){kind=-1;filters=[]}
 clearView();entry=null;media=[];statusText.textContent='';errorBox.hidden=true
 let rows=book.filter(r=>(kind<0||r.kind===kind)&&filters.every(t=>r.tags.includes(t)))
 const draft=book.find(r=>!r.done)
 if(diary)rows.sort((a,b)=>b.date.localeCompare(a.date))
 main.innerHTML=(kind<0?`<h1>今日は何を作る？</h1><div class="grid">${kinds.map((k,i)=>`<button class="gate" data-kind="${i}"><img src="${i?'cake':'pot'}.svg" alt="">${k}<small>${i?'ケーキ・和菓子など':'肉・魚・野菜など'}</small></button>`).join('')}</div>
 ${draft?`<button class="line" data-id="${draft.id}">続きから　${esc(draft.name)||'名前のない記録'}　›</button>`:''}`:
 `<div class="row"><h1>${kinds[kind]}</h1><button class="hot" id="new">＋ 作る</button></div>
 ${kind===1?'<button id="cake" class="line">🍓 クリスマスケーキを記録する　›</button>':''}
 <div class="chips">${tags[kind].map(t=>`<button data-tag="${t}" aria-pressed="${filters.includes(t)}" class="${filters.includes(t)?'on':''}">${t}</button>`).join('')}</div>`)+
 `<div class="row"><h2>私の記録</h2><div><button id="grid" class="${diary?'':'on'}">図鑑</button> <button id="diary" class="${diary?'on':''}">日記</button></div></div>
 <div class="${diary?'':'grid collection'}">${rows.map(r=>`<button class="${diary?'line':'card'}" data-id="${r.id}">${diary?'':`<img alt="" src="${r.kind?'cake':'pot'}.svg">`}<small>${esc(r.date)}　${r.done?'完成':'調理中'}</small><b>${esc(r.name)||'名前のない記録'}</b><small>${esc(diary?r.result||r.next:r.tags.join(' · '))}</small></button>`).join('')}</div>
 ${rows.length?'':'<p>ここに作った料理が並びます。</p>'}
 <details class="box"><summary>別の端末から読み込む</summary>書き出した .dish ファイルを別の記録として追加します。<input type="file" id="restore" accept=".dish"></details>`
 if(!diary)for(const r of rows){
 const pic=[...r.pics].reverse().find(f=>f.type.startsWith('image/'))
 const img=main.querySelector('[data-id="'+r.id+'"] img')
 if(pic&&img)read('media',pic.id).then(b=>{if(img.isConnected&&b)img.src=url(b)}).catch(()=>{})
 }
 $('#restore').onchange=e=>restore(e.target.files[0])
 window.scrollTo(0,0)
}
$('#home').onclick=()=>home(true)
function create(cake,copy){
 if(!ready())return
 entry={...Object.fromEntries(fields.map(k=>[k,''])),kind,tags:[...filters],...copy,id:uid(),pics:[],date:today(),done:false,result:'',next:''}
 if(cake)Object.assign(entry,{name:'クリスマスケーキ',tags:['洋菓子','生菓子','ケーキ']})
 media=[];edit();save()
}
main.onclick=async e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.id==='retry')return save()
 if(b.id==='export')return backup()
 if(!ready())return
 const d=b.dataset
 if(d.kind!=null){kind=+d.kind;filters=[];home()}
 if(d.tag){filters=filters.includes(d.tag)?filters.filter(t=>t!==d.tag):[...filters,d.tag];home()}
 if(b.id==='grid'||b.id==='diary'){diary=b.id==='diary';home()}
 if(b.id==='new'||b.id==='cake')create(b.id==='cake')
 if(b.id==='back')home()
 if(b.id==='again')create(false,structuredClone(entry))
 if(b.id==='done'){entry.done=!entry.done;await save();edit()}
 if(b.id==='copy'){
 if((entry.actual||entry.method)&&!confirm('実際の材料と手順を参照レシピで置き換えますか？'))return
 entry.actual=entry.base;entry.method=entry.steps
 $('#actual').value=entry.actual;$('#method').value=entry.method;compare();save()
 }
 if(d.id){
 busy=true
 try{const r=structuredClone(book.find(x=>x.id===d.id))
 const files=await Promise.all(r.pics.map(async x=>({id:x.id,blob:await read('media',x.id),saved:true})))
 if(files.some(f=>!f.blob))throw Error()
 entry=r;media=files;edit()
 }catch{alertUser('記録を開けません。読み込み直してください。')}finally{busy=false}
 }
}
function input(k,label,placeholder='',type=''){
 return `<label>${label}${type?`<input type="${type}" id="${k}" value="${esc(entry[k])}">`:`<textarea id="${k}" placeholder="${placeholder}">${esc(entry[k])}</textarea>`}</label>`
}
function edit(){
 clearView()
 main.innerHTML=`<div class="row"><button id="back">‹ 一覧</button><span class="sub">${kinds[entry.kind]}　／　${entry.done?'完成':'調理中'}</span><button id="retry">再保存</button></div>
 ${input('name','料理名','','text')}${input('date','作った日','','date')}
 <details><summary>分類　<span id="tags"></span></summary><div class="chips">${tags[entry.kind].map(t=>`<label><input type="checkbox" value="${t}" ${entry.tags.includes(t)?'checked':''}> ${t}</label>`).join('')}</div></details>
 <div id="tray" class="pair grid">${['工程','完成'].map((t,i)=>`<label class="pick">${t}を撮る ＋<input aria-label="${t}の写真・動画を追加" type="file" multiple accept="image/*,video/*" data-index="${i}"></label>`).join('')}</div>
 <small>写真・動画を選択できます。動画は短く分けると保存しやすくなります。</small>
 <div id="photos" class="grid compare"></div>
 <section class="box"><h2>レシピを比べる</h2>
 ${input('source','参照元の本・ページ・URL','','text')}
 <div class="pair grid compare"><div><strong>参照レシピ</strong>${input('base','元の材料・分量','薄力粉 90g')}${input('steps','元の手順','温度や焼き時間など')}</div>
 <div><strong>今回の作り方</strong>${input('actual','使った材料・分量','薄力粉 85g')}${input('method','実際の手順','泡立て具合、焼き時間など')}</div></div>
 <button id="copy">元の分量と手順を今回にコピー</button><p class="diff" id="diff"></p></section>
 <section class="box">${input('result','仕上がり','味、食感、うまくいったこと')}${input('next','次回の工夫','次に一つ変えるなら？')}
 <div class="row"><button class="hot" id="done">${entry.done?'調理中に戻す':'完成にする'}</button><button id="again">同じレシピで新しく作る</button></div></section>
 <section class="box"><button id="export">この記録を書き出す</button><p id="size"></p><small>写真と動画を含むファイルです。移行先の「別の端末から読み込む」で開けます。自動同期はありません。</small></section>`
 photos();compare();window.scrollTo(0,0)
}
function compare(){
 $('#tags').textContent=entry.tags.join('・')
 const lines=[]
 for(const [a,b,k] of [['base','actual','分量'],['steps','method','手順']]){
 const x=entry[a].split('\n'),y=entry[b].split('\n')
 for(let i=0;i<Math.max(x.length,y.length);i++)if(x[i]!==y[i])lines.push(k+' '+(i+1)+'行目　'+(x[i]||'—')+' → '+(y[i]||'—'))
 }
 $('#diff').textContent=lines.join('\n')||'材料や手順を変えると、ここに違いが出ます。'
}
function photos(){
 $('#photos').innerHTML=entry.pics.map((p,i)=>{
 const u=media[i].url??=url(media[i].blob)
 return `<figure><b>${p.stage}</b>　<small>${esc(p.time)}</small>${p.type.startsWith('video/')?`<video controls playsinline preload="metadata" src="${u}"></video>`:`<img src="${u}" alt="${p.stage}の写真">`}<input aria-label="写真・動画のメモ" data-note="${i}" value="${esc(p.note)}" placeholder="この時の状態"></figure>`
 }).join('')
 $('#size').textContent=media.length+'点　'+(media.reduce((n,f)=>n+f.blob.size,0)/1048576).toFixed(1)+' MB'
}
main.oninput=e=>{
 const t=e.target
 if(!entry||t.type==='file')return
 if(t.type==='checkbox')entry.tags=[...main.querySelectorAll(':checked')].map(x=>x.value)
 else if(t.dataset.note!=null)entry.pics[t.dataset.note].note=t.value
 else if(fields.includes(t.id))entry[t.id]=t.value
 else return
 compare();save()
}
const validType=t=>/^(image|video)\/[a-z0-9.+-]+$/i.test(t)&&!t.includes('svg')
main.onchange=e=>{
 const t=e.target;if(t.dataset.index==null)return
 const files=[...t.files];t.value=''
 if(!files.length)return
 if(files.some(f=>!validType(f.type)||!f.size))return alertUser('追加できません。写真か動画を選び直してください。')
 for(const blob of files){
 const id=uid()
 media.push({id,blob})
 entry.pics.push({id,type:blob.type,size:blob.size,time:new Date().toLocaleTimeString('ja-JP'),stage:+t.dataset.index?'完成':'工程',note:''})
 }
 photos();save()
}
function backup(){
 try{
 const data=new TextEncoder().encode(JSON.stringify({format:'dish1',entry}))
 const a=document.createElement('a')
 a.href=url(new Blob([String(data.length).padStart(12,'0'),data,...media.map(f=>f.blob)],{type:'application/octet-stream'}))
 a.download=(entry.name||'料理').replace(/[^\p{L}\p{N}ー]/gu,'_').slice(0,40)+'-'+entry.date+'.dish';a.click()
 }catch{alertUser('書き出せません。元の画面を閉じず空き容量を確認してください。')}
}
async function restore(file){
 if(!file||!ready())return
 busy=true
 try{
 const n=Number(await file.slice(0,12).text());let i=12+n
 if(!Number.isSafeInteger(n)||n<=0||n>16000000||i>file.size)throw Error()
 const {format,entry:r}=JSON.parse(await file.slice(12,i).text())
 if(format!=='dish1'||![0,1].includes(r.kind)||typeof r.done!=='boolean'||!fields.every(k=>typeof r[k]==='string')||!Array.isArray(r.tags)||!r.tags.every(t=>tags[r.kind].includes(t)))throw Error()
 const files=r.pics.map(p=>{
 if(!validType(p.type)||typeof p.type!=='string'||!Number.isSafeInteger(p.size)||p.size<1||!['工程','完成'].includes(p.stage)||typeof p.note!=='string'||typeof p.time!=='string')throw Error()
 const blob=file.slice(i,i+p.size,p.type);i+=p.size
 p.id=uid();return {id:p.id,blob}
 })
 if(i!==file.size)throw Error()
 r.id=uid();media=files;entry=r;edit();busy=false;await save()
 }catch{busy=false;alertUser('読み込めません。料理カタログで書き出した .dish を選んでください。')}
}
async function init(){
 const q=indexedDB.open('numkprob-cookbook',1)
 q.onupgradeneeded=()=>{for(const k of ['book','media'])q.result.createObjectStore(k)}
 db=await request(q);book=await read('book');book.sort((a,b)=>(b.updated||0)-(a.updated||0));home()
}
init().catch(()=>alertUser('保存領域を開けません。通常のブラウザで開き直してください。'))

