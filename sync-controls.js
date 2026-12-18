import {titles} from './cloud-local.js';
import {accountSyncApps,publicSite,readBinding,openSyncPreferences} from './sync-policy.js';

export async function editSyncPreferences(root,user,app,active,open=openSyncPreferences) {
  root.hidden=!user || !publicSite(location);
  const fieldset=root.querySelector('fieldset');
  const master=root.querySelector('[name=enabled]');
  const selectAll=root.querySelector('[data-select-all]');
  const status=root.querySelector('[role=status]');
  const choices=root.querySelector('.sync-options');
  root.onsubmit=master.onchange=selectAll.onclick=null;
  fieldset.disabled=true;
  choices.replaceChildren();
  status.textContent='';
  if (root.hidden) return;

  const inputs=accountSyncApps.map(id=>{
    const label=document.createElement('label');
    const box=document.createElement('input');
    box.type='checkbox';
    label.append(box,titles[id]);
    choices.append(label);
    return {id,box};
  });
  let api, saved;
  try {
    api=await open(app,user.uid);
    saved=await api.read();
  } catch {
    if (active()) status.textContent='同期設定を読み込めませんでした。';
    return;
  }
  if (!active()) return;

  const previous=accountSyncApps.filter(id=>readBinding(id)?.uid===user.uid);
  master.checked=saved?.enabled ?? previous.length>0;
  for (const {id,box} of inputs) {
    box.checked=saved ? !saved.excluded.includes(id) : !previous.length || previous.includes(id);
  }
  const updateChoices=()=>{
    for (const {box} of inputs) box.disabled=!master.checked;
  };
  master.onchange=updateChoices;
  selectAll.onclick=()=>{
    if (!active() || fieldset.disabled) return;
    master.checked=true;
    for (const {box} of inputs) box.checked=true;
    updateChoices();
    status.textContent='';
  };
  updateChoices();
  fieldset.disabled=false;
  root.onsubmit=async event=>{
    event.preventDefault();
    if (!active() || fieldset.disabled) return;
    const settings={enabled:master.checked,excluded:inputs.filter(({box})=>!box.checked).map(({id})=>id)};
    const newSensitive=inputs.filter(({id,box})=>box.checked && settings.enabled
      && ['kaggle','climbtrack'].includes(id)
      && !(saved?.enabled && !saved.excluded.includes(id)));
    if (newSensitive.length) {
      const notes={kaggle:'First Voyageのノートや下書き',climbtrack:'climbtrackの練習や体調の記録'};
      if (!confirm(newSensitive.map(({id})=>notes[id]).join('、')+'も自動同期しますか？') || !active()) return;
    }
    fieldset.disabled=true;
    try {
      await api.save(settings);
      saved=settings;
      if (active()) status.textContent='同期設定を保存しました。';
    } catch {
      if (active()) status.textContent='同期設定を保存できませんでした。';
    } finally {
      if (active()) fieldset.disabled=false;
    }
  };
}
