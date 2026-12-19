import { observeAccount } from '../../account.js';

// Local content preview only. This does not grant access to shared data.
export function observePlaytestAccount(onChange) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;
  observeAccount(async (user, app, active) => {
    onChange(null);
    if (!user?.emailVerified) return;
    try {
      const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
      if (!active()) return;
      const record = (await sdk.getDoc(sdk.doc(sdk.getFirestore(app), 'members', user.uid))).data();
      if (active() && record?.number === 99999) onChange(user.uid, () => user.getIdToken());
    } catch {
      // The regular game remains available when the account cannot be verified.
    }
  }).catch(() => {});
}