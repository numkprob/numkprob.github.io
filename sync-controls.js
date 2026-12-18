import {titles} from './cloud-local.js';
import {syncApps,publicSite,bindingKey,readBinding} from './sync-policy.js';

export function mountSyncControls(root,user,active) {
  if (!publicSite(location) || !navigator.locks || !user) return;
  const section=document.createElement('details');
  section.className='sync-controls';
  const summary=document.createElement('summary');
  summary.textContent='この端末の自動同期';
  section.append(summary);
  const grid=document.createElement('div');
  grid.className='sync-options';
  section.append(grid);
  const inputs=syncApps.map(id=>{
    const label=document.createElement('label');
    const box=document.createElement('input');
    box.type='checkbox';
    box.checked=readBinding(id)?.uid===user.uid;
    label.append(box,titles[id]);
    grid.append(label);
    return {id,box};
  });
  const tower=document.createElement('a');
  tower.href='games/tongtian/';
  tower.textContent='通天塔の同期設定';
  const save=document.createElement('button');
  save.type='button';
  save.textContent='同期設定を保存';
  const status=document.createElement('small');
  status.setAttribute('role','status');
  section.append(tower,save,status);
  save.onclick=()=>{
    if (!active()) return;
    const enable=inputs.filter(({id,box})=>box.checked && readBinding(id)?.uid!==user.uid);
    if (enable.length) {
      const note=enable.some(({id})=>id==='kaggle' || id==='climbtrack')
        ? '\nFirst Voyageはノートや下書き、climbtrackは練習や体調の記録も対象です。' : '';
      if (!confirm(enable.map(({id})=>titles[id]).join('、')+'をこのアカウントで同期しますか？'+note) || !active()) return;
    }
    try {
      for (const {id,box} of inputs) {
        const binding=readBinding(id);
        if (box.checked && binding?.uid!==user.uid) {
          localStorage.setItem(bindingKey(id),JSON.stringify({uid:user.uid,base:null,token:crypto.randomUUID()}));
        } else if (!box.checked && binding?.uid===user.uid) {
          localStorage.setItem(bindingKey(id),'null');
        }
      }
      status.textContent='保存しました。対象の作品を開き直すと反映されます。';
    } catch {
      for (const {id,box} of inputs) box.checked=readBinding(id)?.uid===user.uid;
      status.textContent='一部の設定を保存できませんでした。';
    }
  };
  root.append(section);
}
