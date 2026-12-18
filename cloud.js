import { titles, check, describe, readLocal, restore, undoKey } from './cloud-local.js';
import { readCount } from './progress.js';
import {towerProgress,shareTower} from './tower-progress.js';
import {syncApps,appLock,publicSite,fingerprint} from './sync-policy.js';

export async function accountCount(app,uid,id,connect = remote,sharing = false, detailed = false) {
  const api = await connect(app,uid,id);
  const saved = await api.read();
  if (!saved) return detailed && id === 'tongtian' ? towerProgress(null) : 0;
  validate(id,saved);
  if (sharing && id === 'tongtian') {
    return shareTower(towerProgress(JSON.parse(saved.current)).count);
  }
  return id === 'climbtrack' ? JSON.parse(saved.current).stores.sessions.length
    : readCount(id,{getItem:() => saved.current},detailed);
}

export const accountProgress = (app,uid,id,connect = remote) => accountCount(app,uid,id,connect,false,true);
export const sharedCount = (app,uid,id) => accountCount(app,uid,id,remote,true);

export function validate(id, doc) {
  if (doc === null) return;
  check(Number.isSafeInteger(doc.version) && doc.version > 0 && doc.current !== null);
  check(Number.isFinite(doc.updated.toMillis()));
  describe(id, doc.current);
  if (doc.previous !== null) describe(id, doc.previous);
}

export function nextSave(id, seen, latest, raw, updated) {
  validate(id,latest);
  check((seen?.version ?? 0) === (latest?.version ?? 0) && raw !== null);
  describe(id,raw);
  if (new TextEncoder().encode(raw).length > 450000) throw Error('size');
  return {current:raw,previous:latest?.current ?? null,version:(latest?.version ?? 0)+1,updated};
}

async function remote(app,uid,id) {
  const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
  const db = sdk.getFirestore(app);
  const ref = sdk.doc(db,'users',uid,'saves',id);
  const unpack = snap => snap.exists() ? snap.data() : null;
  return {
    read: async () => unpack(await sdk.getDoc(ref)),
    write: (seen,raw,active) => sdk.runTransaction(db,async tx => {
      const latest = unpack(await tx.get(ref));
      check(active());
      tx.set(ref,nextSave(id,seen,latest,raw,sdk.serverTimestamp()));
    })
  };
}

export {remote as openCloudSave};

async function withClosedApp(id,task) {
  if (!syncApps.includes(id) || !publicSite(location) || !navigator.locks) return task();
  return navigator.locks.request(appLock(id),{ifAvailable:true},lock=>{
    if (!lock) throw Error('app-open');
    return task();
  });
}

export function mountCloud(root,app,user,active,connect = remote) {
  const account = user.email || user.displayName || user.uid;
  function add(parent,tag,text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  add(root,'h2','作品を選ぶ');
  add(root,'small','保存先　'+account);
  const select = add(root,'select','');
  select.setAttribute('aria-label','同期する作品');
  for (const [id,title] of Object.entries(titles)) add(select,'option',title).value = id;
  const compare = add(root,'button','記録を比較');
  const status = add(root,'p','');
  status.setAttribute('role','status');
  const actions = add(root,'div','');
  function reset() {
    actions.replaceChildren();
    status.textContent = '';
  }
  select.onchange = reset;
  reset();
  async function run(task) {
    if (!active() || compare.disabled) return;
    select.disabled = compare.disabled = true;
    actions.replaceChildren();
    status.textContent = '確認中…';
    try { await task(); }
    catch (e) {
      const errors = {
        'app-open':'この作品のタブを閉じてから操作してください。',
        media:'端末の写真・動画と結び付いた記録が復元先にないため中止しました。',
        size:'保存上限（450 KB）を超えています。端末の記録はそのままです。',
        'permission-denied':'保存先にアクセスできません。ログイン状態とサービスの設定を確認してください。'
      };
      status.textContent = errors[e?.code] || errors[e?.message] || '同期を確認できません。記録の変更・形式・空き容量・通信やサービス設定を確認し、再比較してください。';
    } finally { select.disabled = compare.disabled = false; }
  }
  compare.onclick = () => run(async () => {
    const id = select.value;
    const local = await readLocal(id);
    const label = describe(id,local);
    const note = ({
      climbtrack:'体調や痛みなどの記録を含みます。壁写真・動画・端末設定は対象外です。',
      kaggle:'ノート・コード・下書きも含みます。',
      shutterbiyori:'メモと撮影設定を含みます。',
      issho:'記録したプレイ回数を扱います。'
    })[id] ?? '作品内の名前・学習記録・設定などを含みます。';
    function action(text,warning,task) {
      add(actions,'button',text).onclick = () => {
        if (!active() || !confirm([account,titles[id],note,warning].join('\n'))) return;
        return run(()=>withClosedApp(id,task));
      };
    }
    const undo = localStorage.getItem(undoKey(user.uid,id));
    if (undo && undo !== local) {
      action('端末の退避分を復元（' + describe(id,undo) + '）','この端末の記録と退避分を入れ替えますか？ 復元後はゲストや他のアカウントにも見えます。',async () => {
        check(localStorage.getItem(undoKey(user.uid,id)) === undo);
        await restore(user.uid,id,local,undo,active);
        window.dispatchEvent(new Event('restored'));
        status.textContent = '退避分を端末に戻しました。';
      });
    }
    const api = await connect(app,user.uid,id);
    check(active());
    const doc = await api.read();
    check(active());
    validate(id,doc);
    const current = doc?.current ?? null;
    const when = doc ? '（第' + doc.version + '版・' + new Date(doc.updated.toMillis()).toLocaleString('ja-JP') + '）' : '';
    const same = local === current || (local && current && await fingerprint(local) === await fingerprint(current));
    status.textContent = '端末　' + label + ' ／ クラウド　' + describe(id,current) + when +
      (same ? '　同じ内容です。' : local && current ? '　内容が異なります。残す側を選んでください。' : '');
    if (local && !same) {
      action('端末 → クラウド','自分の端末記録であることを確認してください。クラウドに保存しますか？ 前の版は1つだけ残ります。',async () => {
        check(await readLocal(id) === local && active());
        await api.write(doc,local,active);
        status.textContent = '比較した端末の記録を保存しました。';
      });
    }
    function download(text,raw) {
      if (!raw || raw === local) return;
      action(text + '（' + describe(id,raw) + '）','端末の記録を置き換えますか？ 直前の記録を1つ退避します。復元後はゲストや他のアカウントにも見えます。',async () => {
        const latest = await api.read();
        check(latest?.version === doc?.version && active());
        await restore(user.uid,id,local,raw,active);
        window.dispatchEvent(new Event('restored'));
        status.textContent = '端末に復元しました。クラウドの内容は変わりません。';
      });
    }
    if (!same) download('クラウド → 端末',current);
    download('クラウドの前の版を復元',doc?.previous);
  });
}
