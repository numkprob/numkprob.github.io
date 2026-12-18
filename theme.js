const themes=['paper','mist','linen','lavender','night'];

async function preference(app,uid) {
  const sdk=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
  const ref=sdk.doc(sdk.getFirestore(app),'preferences',uid);
  return {
    read:async()=> (await sdk.getDoc(ref)).data()?.theme,
    save:theme=>sdk.setDoc(ref,{theme})
  };
}

export async function applyTheme(body,user,app,active,open=preference) {
  body.dataset.theme='paper';
  if (!user) return;
  try {
    const selected=await (await open(app,user.uid)).read();
    if (active() && themes.includes(selected)) body.dataset.theme=selected;
  } catch {
    // Keep the default theme when the preference is unavailable.
  }
}

export async function editTheme(root,user,app,active,open=preference) {
  const body=root.ownerDocument.body;
  const select=root.querySelector('select');
  const save=root.querySelector('button');
  const status=root.querySelector('[role=status]');
  root.hidden=!user;
  body.dataset.theme=select.value='paper';
  select.disabled=save.disabled=true;
  select.onchange=save.onclick=null;
  status.textContent='';
  if (!user) return;
  let api;
  try {
    api=await open(app,user.uid);
    const selected=await api.read();
    if (!active()) return;
    if (themes.includes(selected)) body.dataset.theme=select.value=selected;
  } catch {
    if (active()) status.textContent='保存済みテーマを確認できません。';
    return;
  }
  select.disabled=save.disabled=false;
  select.onchange=()=>{
    if (!active() || !themes.includes(select.value)) return;
    body.dataset.theme=select.value;
    status.textContent='プレビュー中';
  };
  save.onclick=async()=>{
    if (!active() || save.disabled || !themes.includes(select.value)) return;
    select.disabled=save.disabled=true;
    try {
      await api.save(select.value);
      if (active()) status.textContent='テーマを保存しました。';
    } catch {
      if (active()) status.textContent='テーマを保存できませんでした。';
    } finally {
      if (active()) select.disabled=save.disabled=false;
    }
  };
}
