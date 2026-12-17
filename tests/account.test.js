import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, connect } from '../account.js';

test('ログイン、失敗時の再試行、ログアウトを確認する', async () => {
  const nodes = { h2: {}, p: {}, button: { hidden: true } };
  let notify;
  let attempts = 0;
  mount({ querySelector: tag => nodes[tag] }, {
    subscribe(fn) { notify = fn; fn(null); },
    async login() {
      if (++attempts === 1) throw Error('private error');
      notify({ displayName: '<img>' });
    },
    async logout() { notify(null); }
  });
  const { h2, p, button } = nodes;
  assert.equal(h2.textContent, 'ゲスト');
  assert.equal(button.hidden, false);
  await button.onclick();
  assert.equal(button.disabled, false);
  assert.doesNotMatch(p.textContent, /private error/);
  await button.onclick();
  assert.equal(h2.textContent, '<img>');
  assert.equal(button.textContent, 'ログアウト');
  await button.onclick();
  assert.equal(h2.textContent, 'ゲスト');
});

const config = { apiKey: 'test', authDomain: 'test.invalid', projectId: 'demo', appId: 'test' };

test('未設定時は通信せず、SDK読込失敗時も秘密情報を表示しない', async () => {
  const nodes = { h2: {}, p: {}, button: {hidden:true} };
  const panel = { querySelector: tag => nodes[tag] };
  let calls = 0;
  const fail = async () => { calls++; throw Error('private'); };
  await connect(panel, {}, fail);
  assert.equal(calls, 0);
  await connect(panel, config, fail);
  assert.equal(calls, 1);
  assert.match(nodes.p.textContent, /再読み込み/);
  assert.doesNotMatch(nodes.p.textContent, /private/);
  assert.equal(nodes.button.hidden, true);
});

test('Firebaseでタブ内の認証を復元し、ログアウト後はGoogleを再選択できる', async () => {
  const nodes = { h2: {}, p: {}, button: {hidden:true} };
  let notify, persistence, params, attempts = 0;
  const sdk = {
    initializeApp: options => options,
    getAuth: app => app,
    browserSessionPersistence: 'session',
    setPersistence: (_, mode) => { persistence = mode; },
    GoogleAuthProvider: class { setCustomParameters(value) { params = value; } },
    onAuthStateChanged(_, cb) { notify = cb; cb({displayName:'テスト'}); },
    signOut() { notify(null); },
    signInWithPopup() {
      if (++attempts === 1) throw { code: 'auth/popup-blocked' };
      notify({displayName:'別の利用者'});
    }
  };
  await connect({querySelector: tag => nodes[tag]}, config, async () => sdk);
  assert.equal(persistence, 'session');
  assert.equal(params.prompt, 'select_account');
  assert.equal(nodes.h2.textContent, 'テスト');
  await nodes.button.onclick();
  assert.equal(nodes.h2.textContent, 'ゲスト');
  await nodes.button.onclick();
  assert.match(nodes.p.textContent, /ポップアップ/);
  await nodes.button.onclick();
  assert.equal(nodes.h2.textContent, '別の利用者');
});
