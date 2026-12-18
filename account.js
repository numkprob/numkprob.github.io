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
    hint.textContent = signedIn
      ? [user.email, '通常はこのブラウザでログインを維持します。共有端末ではログアウトしてください。'].filter(Boolean).join('　')
      : '初回はGoogleの名前とメールアドレスでアカウントを作成します。ログインだけで端末の記録が送信されることはありません。';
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

async function session(options, load) {
  const sdk = await load();
  const app = sdk.initializeApp(options);
  // Pick one persistence hierarchy on startup. Moving a live session between
  // IndexedDB and localStorage can notify another open tab of a sign-out.
  const auth = sdk.initializeAuth(app,{
    persistence: [sdk.browserLocalPersistence, sdk.browserSessionPersistence],
    popupRedirectResolver: sdk.browserPopupRedirectResolver
  });
  return {sdk,app,auth};
}

export async function observeAccount(callback) {
  const {sdk,app,auth} = await session(config,loadFirebase);
  return sdk.onAuthStateChanged(auth,user => callback(user,app,() => auth.currentUser === user));
}

export async function connect(panel, options = config, load = loadFirebase, onSession = () => {}) {
  if (!options.projectId || !options.apiKey || !options.authDomain || !options.appId) return;
  const hint = panel.querySelector('p');
  hint.textContent = 'ログイン状態を確認中…';
  try {
    const {sdk,auth,app} = await session(options,load);
    const google = new sdk.GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' });
    mount(panel, {
      subscribe: callback => sdk.onAuthStateChanged(auth, user => {
        callback(user);
        onSession(user,app,() => auth.currentUser === user);
        const note = panel.ownerDocument?.querySelector('#summary');
        if (note) note.textContent = user
          ? '実績にはこのアカウントに保存した記録が表示されます。新しく遊んだ分は「データ移行」から保存してください。'
          : 'ゲストでもこの端末の実績を確認できます。別の端末で続きを遊ぶにはログインしてください。';
      }),
      login: () => sdk.signInWithPopup(auth, google),
      logout: () => sdk.signOut(auth)
    });
  } catch {
    panel.querySelector('h2').textContent = 'ログイン状態を確認できません';
    hint.textContent = '作品はそのまま遊べます。通信環境を確認して再読み込みしてください。';
  }
}
