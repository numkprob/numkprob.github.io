const rad=x=>x*Math.PI/180;

// 球面上の直線距離（m）。位置はこの計算だけに使用する。
export function distance(a,b) {
  const h=Math.sin(rad(b.lat-a.lat)/2)**2+
    Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.lon)/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}

export function directory(gyms,sessions,favorites) {
  const index=new Map(gyms.map(g=>[g.name,g]));
  const visits=new Map();
  for(const s of sessions) {
    if(!s.gym || !s.date) continue;
    if(!visits.has(s.gym)) visits.set(s.gym,new Set());
    visits.get(s.gym).add(s.date);
  }
  const stars=new Set(favorites.map(f=>f.id));
  for(const name of visits.keys()) if(!index.has(name)) index.set(name,{name});
  for(const {id,lat,lon} of favorites) if(!Number.isFinite(index.get(id)?.lat)) index.set(id,{name:id,lat,lon});
  return [...index.values()].map(g=>({...g,visits:visits.get(g.name)?.size??0,favorite:stars.has(g.name)}));
}

const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\sー‐-]/g,'');
export function candidates(list,query='',position=null) {
  const q=normalize(query);
  const matches=list.filter(g=>normalize(g.name+(g.address??'')+(g.alias??'')).includes(q));
  if(position) return matches.filter(g=>Number.isFinite(g.lat)&&Number.isFinite(g.lon))
    .map(g=>({...g,meters:distance(position,g)})).sort((a,b)=>a.meters-b.meters).slice(0,5);
  return matches.filter(g=>q||g.favorite||g.visits)
    .sort((a,b)=>b.favorite-a.favorite||b.visits-a.visits||a.name.localeCompare(b.name,'ja'));
}

export function validFavorite(row) {
  return typeof row?.id==='string' && !!row.id.trim() &&
    ((row.lat===undefined && row.lon===undefined) ||
     (Number.isFinite(row.lat)&&Math.abs(row.lat)<=90&&Number.isFinite(row.lon)&&Math.abs(row.lon)<=180));
}
