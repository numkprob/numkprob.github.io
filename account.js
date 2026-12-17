// The provider owns the session. Game saves stay independent of authentication.
export function mount(panel, provider) {
  const title = panel.querySelector('h2');
  const hint = panel.querySelector('p');
  const button = panel.querySelector('button');
  let signedIn = false;
  hint.textContent = 'ログイン状態を確認中…';
  provider.subscribe(user => {
    signedIn = Boolean(user);
    title.textContent = signedIn ? (user.displayName || 'ログイン中') : 'ゲスト';
    hint.textContent = signedIn ? 'ログイン中です。このタブでのみ有効です。共有端末ではログアウトしてください。'
      : '初回はGoogleの名前とメールアドレスでアカウントを作成します。ゲストのままでも遊べます。';
    button.textContent = signedIn ? 'ログアウト' : 'Google でログイン';
    button.hidden = false;
  });
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    const exiting = signedIn;
    try {
      if (exiting) await provider.logout();
      else await provider.login();
    } catch (error) {
      if (!exiting && error?.code === 'auth/popup-blocked') {
        hint.textContent = 'このサイトのポップアップを許可して、もう一度お試しください。';
        return;
      }
      hint.textContent = exiting ? 'ログアウトできませんでした。もう一度お試しください。'
        : 'ログインを完了できませんでした。もう一度試すか、ゲストで続けてください。';
    } finally {
      button.disabled = false;
    }
  };
}

// Firebase Web app public configuration only. Never put service credentials here.
const config = {
  apiKey: 'AIzaSyAlXtKrHK11fhftCHNZ4ziAEUQ8iyuCuPk',
  authDomain: 'numkprob-portfolio.firebaseapp.com',
  projectId: 'numkprob-portfolio',
  appId: '1:674403190491:web:86b5287f7b3c202480eefe'
};

async function loadFirebase() {
  const [app, auth] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
  ]);
  return { ...app, ...auth };
}

export async function connect(panel, options, load = loadFirebase) {
  if (!options.projectId || !options.apiKey || !options.authDomain || !options.appId) return;
  const hint = panel.querySelector('p');
  hint.textContent = 'ログイン状態を確認中…';
  try {
    const sdk = await load();
    const app = sdk.initializeApp(options);
    const auth = sdk.getAuth(app);
    await sdk.setPersistence(auth, sdk.browserSessionPersistence);
    const google = new sdk.GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' });
    mount(panel, {
      subscribe: callback => sdk.onAuthStateChanged(auth, user => {
        callback(user);
        const box = panel.ownerDocument?.querySelector('#cloud');
        if (!box) return;
        box.replaceChildren();
        box.hidden = !user;
        if (!user) return;
        const active = () => auth.currentUser === user && box.firstChild === root;
        const root = box.ownerDocument.createElement('div');
        box.append(root);
        import('./cloud.js').then(({ mountCloud }) => {
          if (active()) mountCloud(root, app, user, active);
        }).catch(() => { root.textContent = '同期を読み込めません。端末の記録はそのまま使えます。'; });
      }),
      login: () => sdk.signInWithPopup(auth, google),
      logout: () => sdk.signOut(auth)
    });
  } catch {
    panel.querySelector('h2').textContent = 'ログイン状態を確認できません';
    hint.textContent = '作品はそのまま遊べます。通信環境を確認して再読み込みしてください。';
  }
}

if (typeof document !== 'undefined') connect(document.querySelector('aside'), config);
