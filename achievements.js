export const works = [
  ['tongtian','通天塔','レベル',[1,'入塔'],[2,'塔への第一歩'],[3,'学びの達人'],[4,'レベル4到達'],[5,'レベル5到達']],
  ['branchline','Branch Line','章クリア',[1,'初運行'],[2,'2章クリア'],[3,'路線拡大'],[4,'4章クリア'],[5,'5章クリア']],
  ['shutterbiyori','シャッター日和','題達成',[1,'最初の一枚'],[2,'2題達成'],[3,'3題達成'],[5,'五つの視点'],[8,'8題達成']],
  ['climbtrack','climbtrack','回の練習記録',[1,'初登録'],[3,'練習を3回記録'],[5,'練習を5回記録'],[10,'壁に通う日々'],[25,'練習を25回記録']],
  ['kaggle','First Voyage','ステップ完了',[1,'出航'],[2,'2ステップ完了'],[4,'折り返し'],[6,'6ステップ完了'],[8,'初航海を完了']],
  ['issho','せーので、どっち？','回のプレイ記録',[1,'初パーティー'],[3,'3回プレイ'],[5,'いつもの仲間'],[10,'10回プレイ'],[20,'20回プレイ']]
];
export const achievementTotal = works.reduce((total, work) => total + work.length - 3, 0);

// 有限の教材は全件、レベルや回数に固定上限がない作品は最後の目標まで。
export const progressLimit = {
  tongtian: 5, branchline: 11, shutterbiyori: 42, climbtrack: 25, kaggle: 8, issho: 20
};

export function progressBar(parent,id,value,ownValue) {
  const limit=progressLimit[id];
  const bar=document.createElement('progress');
  bar.className='progress-bar';
  bar.max=limit;
  bar.value=Math.min(value,limit);
  bar.setAttribute('aria-label',`${value} / ${limit}（${['tongtian','climbtrack','issho'].includes(id) ? '最終実績の目標' : '全体'}）`);
  const track=document.createElement('div');
  track.className='progress-track';
  const ratio=document.createElement('small');
  ratio.className='progress-ratio';
  ratio.textContent=`${value} / ${limit}`;
  parent.append(ratio);
  track.append(bar);
  parent.append(track);
  if (ownValue !== undefined) {
    const mark=document.createElement('span');
    mark.className='progress-marker';
    mark.setAttribute('aria-hidden','true');
    mark.style.left=Math.min(100,ownValue/limit*100)+'%';
    track.append(mark);
  }
  if (ownValue !== undefined) {
    const caption=document.createElement('small');
    caption.className='progress-caption';
    caption.textContent=`◆ 自分 ${ownValue}`;
    parent.append(caption);
  }
}
