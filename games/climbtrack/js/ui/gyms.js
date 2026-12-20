import {h,toast} from './dom.js';
import {directory,candidates,validFavorite} from '../systems/gyms.js';

const action=(text,onclick,cls='btn btn--ghost')=>h('button',{type:'button',class:cls,onclick},text);
const distanceLabel=m=>m<1000?Math.round(m)+' m':(m/1000).toFixed(1)+' km';

export function gymPicker(app,gym,sessions) {
  let gyms=[],favorites=[],nearby=null,limit=5,seq=0;
  const notice=h('small',{role:'status'});
  const results=h('div',{class:'gym-list'});
  const query=h('input',{type:'search',placeholder:'例　新宿、荻窪、PUMP','aria-label':'ジム名・地域で検索'});
  const search=h('details',{},h('summary',{},'名前・地域で探す'),query);
  const locate=action('近くのジムを探す',requestPosition,'btn btn--primary');
  const clear=action('履歴・お気に入りに戻る',reset);
  const star=action('☆',toggle,'btn btn--ghost gym-star');
  star.disabled=true;
  const coordinate=label=>h('input',{type:'number',step:'any',inputmode:'decimal',placeholder:label,'aria-label':label});
  const lat=coordinate('緯度'),lon=coordinate('経度');
  const manual=h('details',{},h('summary',{},'未掲載ジムに座標を付ける（任意）'),
    h('small',{},'施設の緯度・経度を手入力して☆を押すと、距離順にも表示されます。お気に入りはバックアップに含まれます。'),
    h('div',{class:'measure'},lat,lon));
  const credits=h('small',{},h('a',{href:'data/gyms.json',target:'_blank',rel:'noopener'},'施設一覧'),
    ' © ',h('a',{href:'https://www.openstreetmap.org/copyright',target:'_blank',rel:'noopener'},'OpenStreetMap contributors'),
    '（ODbL）・所在地は行政区域から推定。未掲載や閉店の場合があります。');
  const root=h('div',{class:'gym-picker'},h('strong',{},'今日のジム'),
    h('div',{class:'gym-current'},gym,star),h('small',{},'手入力も可能です。☆でお気に入りに追加。'),
    h('details',{class:'ct-gym-tools'},h('summary',{},'履歴・お気に入り・現在地から選ぶ'),
      locate,h('small',{},'現在地は検索時だけ使用します。お気に入りに手入力した施設の座標はクラウド保存・同期に含まれます。'),
      search,notice,results,clear,manual,credits));
  gym.setAttribute('aria-label','今日のジム');
  gym.addEventListener('input',()=>{
    lat.value=lon.value='';
    manual.open=false;
    updateStar();
  });
  function updateStar(){
    const name=gym.value.trim();
    const on=favorites.some(f=>f.id===name);
    star.textContent=on?'★':'☆';
    star.setAttribute('aria-pressed',String(on));
    star.setAttribute('aria-label',on?'お気に入りから外す':'お気に入りに追加');
    manual.hidden=!name||on||gyms.some(g=>g.name===name);
    if(manual.hidden) lat.disabled=lon.disabled=true;
    else lat.disabled=lon.disabled=false;
  }
  async function toggle(){
    const id=gym.value.trim();
    if(!id) return gym.focus();
    const on=favorites.some(f=>f.id===id);
    const row={id};
    if(!manual.hidden&&manual.open&&(lat.value||lon.value||lat.validity.badInput||lon.validity.badInput)){
      row.lat=lat.valueAsNumber;
      row.lon=lon.valueAsNumber;
      if(!validFavorite(row)) return toast('施設の緯度と経度を両方確認してください');
    }
    star.disabled=true;
    try {
      if(on) await app.db.delete('favorites',id);
      else await app.db.put('favorites',row);
      favorites=await app.db.getAll('favorites');
      lat.value=lon.value='';
      manual.open=false;
      draw();
      toast(on?'お気に入りから外しました':'お気に入りに追加しました');
    } catch {toast('お気に入りを保存できませんでした','error');}
    finally {star.disabled=false;}
  }
  function reset(){
    seq++;
    locate.disabled=false;
    query.value='';
    search.open=false;
    nearby=null;
    limit=5;
    draw();
  }
  function choose(g){
    gym.value=g.name;
    gym.dispatchEvent(new Event('input'));
    reset();
    notice.textContent=g.name+' を選択しました';
  }
  function draw(){
    updateStar();
    const matches=nearby??candidates(directory(gyms,sessions,favorites),query.value);
    clear.hidden=!nearby&&!query.value;
    notice.textContent=nearby?'現在地から近い順（直線距離）':query.value?
      (matches.length?matches.length+'件':'該当なし。上の欄にジム名を直接入力できます。'):
      matches.length?'お気に入り・過去のジム':'';
    results.replaceChildren(...matches.slice(0,limit).map(g=>{
      const btn=action('',()=>choose(g),'gym-option');
      const details=[g.address,g.visits?g.visits+'日訪問':''].filter(Boolean);
      btn.append(h('span',{},(favorites.some(f=>f.id===g.name)?'★ ':'')+g.name,
        details.length?h('small',{},details.join(' · ')):null));
      if(g.meters!=null)btn.append(h('strong',{},distanceLabel(g.meters)));
      return btn;
    }));
    if(matches.length>limit)results.append(action('さらに表示',()=>{limit+=10;draw();}));
  }
  function requestPosition(){
    reset();
    const token=seq;
    const fail=err=>{
      if(token!==seq)return;
      locate.disabled=false;
      notice.textContent=(err?.code===1?'位置情報が許可されていません。':'現在地を取得できませんでした。')+'名前・地域で検索できます。';
    };
    if(!navigator.geolocation)return fail();
    locate.disabled=true;
    notice.textContent='現在地を確認中…';
    try {
      navigator.geolocation.getCurrentPosition(({coords})=>{
        if(token!==seq||!root.isConnected)return;
        locate.disabled=false;
        nearby=candidates(directory(gyms,sessions,favorites),'',{lat:coords.latitude,lon:coords.longitude});
        draw();
        if(!nearby.length) notice.textContent='位置の登録された施設がありません。手入力してください。';
        else if(coords.accuracy>500) notice.textContent+=' · 測位の誤差が大きいため場所を確認してください。';
      },fail,{timeout:10000,maximumAge:60000,enableHighAccuracy:true});
    } catch {fail();}
  }
  query.oninput=()=>{seq++;locate.disabled=false;nearby=null;limit=5;draw();};
  query.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  locate.disabled=true;
  draw();
  Promise.all([fetch('data/gyms.json').then(r=>r.json()),app.db.getAll('favorites')])
    .then(([catalog,stored])=>{
      gyms=catalog.gyms;
      favorites=stored;
      star.disabled=locate.disabled=false;
      draw();
    }).catch(()=>{notice.textContent='一覧を読み込めません。ジム名を直接入力してください。';});
  return root;
}
