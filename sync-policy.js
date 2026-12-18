export const syncApps=['branchline','kaggle','shutterbiyori','climbtrack','issho'];
export const accountSyncApps=['tongtian',...syncApps];

export function publicSite(url) {
  return url.origin==='https://numkprob.github.io';
}

export function appLock(id) {
  return 'numkprob.save.'+id;
}

export function bindingKey(id) {
  if (id==='tongtian') return 'tongtian.cloud-sync.v1';
  return 'save.auto.v1.'+id;
}

export function readBinding(id,storage=globalThis.localStorage) {
  try { return JSON.parse(storage.getItem(bindingKey(id))); }
  catch { return null; }
}

export async function openSyncPreferences(app,uid) {
  const sdk=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
  const ref=sdk.doc(sdk.getFirestore(app),'syncPreferences',uid);
  return {
    read:async()=> (await sdk.getDoc(ref)).data() ?? null,
    save:settings=>sdk.setDoc(ref,settings)
  };
}

export function syncEnabled(settings,id,uid,binding=readBinding(id)) {
  // Accounts without a saved preference keep their previous device opt-ins.
  if (settings===null) return binding?.uid===uid;
  return settings.enabled===true && !settings.excluded?.includes(id);
}

export async function fingerprint(raw) {
  if (raw===null) return null;
  const data=JSON.parse(raw);
  if (data && typeof data==='object' && !Array.isArray(data)) delete data.lastSaved;
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
}

export function syncDirection(base,local,cloud,allowInitialUpload=true) {
  if (local===cloud) return 'same';
  if (base===null) {
    if (local===null) return 'download';
    if (cloud===null && allowInitialUpload) return 'upload';
    return 'conflict';
  }
  if (local===null || cloud===null) return 'conflict';
  if (local===base) return 'download';
  if (cloud===base) return 'upload';
  return 'conflict';
}
