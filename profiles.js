import {member, serial} from './membership.js';

export async function profileStore(app) {
  const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
  const db = sdk.getFirestore(app);
  const ref = uid => sdk.doc(db,'profiles',uid);
  const face = number => sdk.doc(db,'beamFaces',String(number));
  return {
    async sharing(number) { return (await sdk.getDoc(face(number))).exists(); },
    async read(uid) { return (await sdk.getDoc(ref(uid))).data(); },
    save(uid,data,requireEmpty,share=false,previous=false) {
      return sdk.runTransaction(db,async tx => {
        if (requireEmpty && (await tx.get(ref(uid))).exists()) throw Error('existing-profile');
        const target = face(data.number);
        if ((await tx.get(target)).exists() !== previous) throw Error('sharing-changed');
        tx.set(ref(uid),data);
        if (share) tx.set(target,{nickname:data.nickname,avatar:data.avatar});
        else if (previous) tx.delete(target);
      });
    },
    remove(uid) {
      return sdk.runTransaction(db,async tx=>{
        const current=(await tx.get(ref(uid))).data();
        if (current) tx.delete(face(current.number));
        tx.delete(ref(uid));
      });
    }
  };
}

export function showAvatar(img, avatar) {
  img.src = typeof avatar === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(avatar)
    ? avatar : 'css/member.svg';
}

async function resizeAvatar(file) {
  if (!['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(file.type)
      || file.size > 20*1024*1024) throw Error('image');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    const side = Math.min(bitmap.width,bitmap.height);
    canvas.getContext('2d').drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,160,160);
    const avatar = canvas.toDataURL('image/jpeg',0.82);
    if (avatar.length > 80000 || !avatar.startsWith('data:image/jpeg;base64,')) throw Error('image');
    return avatar;
  } finally {
    bitmap.close();
  }
}

export async function editProfile(root,user,app,active,open=profileStore,getMember=member) {
  const controls = root.querySelector('fieldset');
  const nickname = root.querySelector('[name=nickname]');
  const sharing = root.querySelector('[name=beamFace]');
  let shared = false;
  const bio = root.querySelector('[name=bio]');
  const file = root.querySelector('[name=avatar]');
  const preview = root.querySelector('img');
  const doc = root.ownerDocument;
  const identity = doc?.querySelector('#identity-avatar');
  const displayName = doc?.querySelector('#identity-name');
  const introduction = doc?.querySelector('#identity-bio');
  const toggle = doc?.querySelector('#edit-profile');
  const updateIdentity = profile => {
    if (identity) showAvatar(identity,profile?.avatar);
    if (displayName && user) displayName.textContent=profile?.nickname || user.displayName || 'ログイン中';
    if (introduction) {
      introduction.textContent=profile?.bio || '';
      introduction.hidden=!profile?.bio;
    }
  };
  const reset = root.querySelector('[data-remove-avatar]');
  const unpublish = root.querySelector('[data-unpublish]');
  const status = root.querySelector('[role=status]');
  root.hidden = !user || Boolean(toggle);
  if (toggle) {
    toggle.hidden=!user;
    toggle.setAttribute('aria-expanded','false');
    toggle.textContent='設定を変更する';
    toggle.onclick=()=>{
      root.hidden=!root.hidden;
      toggle.setAttribute('aria-expanded',String(!root.hidden));
      toggle.textContent=root.hidden?'設定を変更する':'設定を閉じる';
      if (!root.hidden && !controls.disabled) nickname.focus();
    };
  }
  root.onsubmit = file.onchange = reset.onclick = unpublish.onclick = null;
  root.reset();
  controls.disabled = true;
  showAvatar(preview,'');
  updateIdentity();
  status.textContent = '';
  if (!user) return;
  status.textContent = 'プロフィールを読み込み中…';
  let api, saved, loaded=false;
  try {
    api = await open(app);
    saved = await api.read(user.uid);
    if (saved && api.sharing) shared = await api.sharing(saved.number);
    loaded = true;
  } catch {
    // Keep the editor usable even if the backend cannot read the profile.
  }
  if (!active()) return;
  if (sharing) sharing.checked = shared;
  let avatar = saved?.avatar ?? '';
  nickname.value = saved?.nickname ?? '';
  bio.value = saved?.bio ?? '';
  showAvatar(preview,avatar);
  updateIdentity(saved);
  status.textContent = loaded ? '' : '保存済みのプロフィールを読み込めません。入力はできます。保存時に登録済みか確認します。';
  controls.disabled = false;
  if (toggle && globalThis.location?.hash === '#edit-profile' && root.hidden) toggle.onclick();
  unpublish.hidden = !saved;
  async function run(task) {
    if (!active() || controls.disabled) return;
    controls.disabled = true;
    try {
      await task();
    } finally {
      if (active()) controls.disabled = false;
    }
  }
  file.onchange = () => run(async () => {
    if (!file.files[0]) return;
    try {
      const next = await resizeAvatar(file.files[0]);
      if (!active()) return;
      avatar = next;
      showAvatar(preview,avatar);
      status.textContent = 'プレビューを更新しました。保存すると反映されます。';
    } catch {
      if (active()) status.textContent = '画像を読み込めません。対応形式と容量を確認してください。';
    }
    if (active()) file.value = '';
  });
  reset.onclick = () => {
    avatar = '';
    showAvatar(preview,avatar);
    status.textContent = '保存すると標準のアイコンに戻ります。';
  };
  root.onsubmit = event => {
    event.preventDefault();
    return run(async () => {
      const name = nickname.value.trim();
      if (!name) { status.textContent = 'ニックネームを入力してください。'; return; }
      try {
        api ??= await open(app);
        const record = await getMember(user,app,active);
        if (!active()) return;
        serial(record.number);
        const next={number:record.number,nickname:name,bio:bio.value.trim(),avatar};
        const publish = sharing?.checked === true;
        await api.save(user.uid,next,!loaded,publish,shared);
        shared = publish;
        if (active()) {
          saved = next;
          loaded = true;
          updateIdentity(next);
          status.textContent = 'プロフィールを保存しました。';
          unpublish.hidden = false;
        }
      } catch (error) {
        if (active() && error.message === "sharing-changed") { status.textContent = "公開設定が変わりました。再読み込みしてください。"; return; }
        if (!active()) return;
        status.textContent = error.message === 'existing-profile'
          ? '保存済みのプロフィールがあります。入力を控えてから、再読み込みして編集してください。'
          : error.code === 'permission-denied'
            ? '保存先の設定により保存できません。入力はこの画面に残っています。'
            : '保存できませんでした。入力はこの画面に残っています。もう一度お試しください。';
      }
    });
  };
  unpublish.onclick = () => run(async () => {
    if (!confirm('保存したプロフィールを取り下げますか？')) return;
    try {
      await api.remove(user.uid);
      if (active()) {
        shared = false;
        root.reset();
        avatar = '';
        showAvatar(preview,avatar);
        updateIdentity();
        unpublish.hidden = true;
        status.textContent = 'プロフィールを取り下げました。';
      }
    } catch {
      if (active()) status.textContent = '取り下げられませんでした。もう一度お試しください。';
    }
  });
}
