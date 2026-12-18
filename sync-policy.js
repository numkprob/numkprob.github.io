export const syncApps=['branchline','kaggle','shutterbiyori','climbtrack','issho'];

export function publicSite(url) {
  return url.origin==='https://numkprob.github.io';
}

export function appLock(id) {
  return 'numkprob.save.'+id;
}

export function bindingKey(id) {
  return 'save.auto.v1.'+id;
}

export function readBinding(id,storage=globalThis.localStorage) {
  try { return JSON.parse(storage.getItem(bindingKey(id))); }
  catch { return null; }
}

export async function fingerprint(raw) {
  if (raw===null) return null;
  const data=JSON.parse(raw);
  if (data && typeof data==='object' && !Array.isArray(data)) delete data.lastSaved;
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
}

export function syncDirection(base,local,cloud) {
  if (local===cloud) return 'same';
  if (base===null) {
    if (local===null) return 'download';
    if (cloud===null) return 'upload';
    return 'conflict';
  }
  if (local===null || cloud===null) return 'conflict';
  if (local===base) return 'download';
  if (cloud===base) return 'upload';
  return 'conflict';
}
