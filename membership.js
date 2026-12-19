import {works,achievementTotal} from './achievements.js';

export function serial(n) {
  if (!Number.isInteger(n) || n<1 || n>99999) throw Error('Invalid member number');
  return 'No.' + String(n).padStart(5,'0');
}

export function allocate(counter,reserved) {
  if (reserved) {
    const key = reserved.number===1 ? 'personal' : reserved.number===99999 ? 'admin' : null;
    if (!key || Object.hasOwn(counter,key)) throw Error('Reservation unavailable');
    return {number:reserved.number, update:{[key]:true}};
  }
  if (!Number.isInteger(counter.last) || counter.last<1 || counter.last>=99998) throw Error('Unavailable');
  const number = counter.last+1;
  return {number, update:{last:number}};
}

export function issuedMemberCounts(counter) {
  if (!Number.isInteger(counter?.last) || counter.last < 1 || counter.last > 99998) {
    throw Error('Invalid membership counter');
  }
  const general = counter.last - 1;
  const reserved = Number(counter.personal === true) + Number(counter.admin === true);
  return { total: general + reserved, general };
}

async function readIssuedMemberCounts(app) {
  const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
  const snapshot = await sdk.getDoc(sdk.doc(sdk.getFirestore(app),'registry','counter'));
  return issuedMemberCounts(snapshot.data());
}

export async function showIssuedMemberCounts(section,app,active,read=readIssuedMemberCounts) {
  if (!active()) return;
  const status = section.querySelector('[role=status]');
  section.hidden = false;
  status.textContent = '登録者数を確認中…';
  try {
    const { total, general } = await read(app);
    if (!active()) return;
    const format = number => number.toLocaleString('ja-JP') + '人';
    const counts = section.querySelector('dl');
    counts.querySelector('[data-total]').textContent = format(total);
    counts.querySelector('[data-general]').textContent = format(general);
    counts.hidden = false;
    status.textContent = '';
  } catch {
    if (active()) status.textContent = '登録者数を読み込めません。再読み込みしてください。';
  }
}

export async function member(user,app,active) {
  const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js');
  const db = sdk.getFirestore(app);
  const ref = sdk.doc(db,'members',user.uid);
  const counter = sdk.doc(db,'registry','counter');
  const reservation = sdk.doc(db,'reservations',user.email);
  if (!active() || !user.emailVerified) throw Error('Session changed');
  const existing = await sdk.getDoc(ref);
  if (existing.exists()) return existing.data();
  await sdk.runTransaction(db,async tx=>{
    if (!active()) throw Error('Session changed');
    if ((await tx.get(ref)).exists()) return;
    const reserved = (await tx.get(reservation)).data();
    const {number,update} = allocate((await tx.get(counter)).data(),reserved);
    if (!active()) throw Error('Session changed');
    tx.update(counter,update);
    tx.set(ref,{number,registered:sdk.serverTimestamp()});
  });
  if (!active()) throw Error('Session changed');
  return (await sdk.getDoc(ref)).data();
}

export async function showBadge(link,user,app,active,load=member) {
  const text = link.querySelector('span');
  link.querySelector('img').hidden = !user;
  link.classList.toggle('signed-in',!!user);
  function display(value) {
    text.textContent = value;
    link.setAttribute('aria-label',user ? 'マイページ '+value : value);
  }
  display(user ? '確認中' : 'マイページ');
  if (!user) return;
  try {
    const record = await load(user,app,active);
    if (active()) display(serial(record.number));
  } catch {
    if (active()) display('ログイン中');
  }
}

async function milestones(user,app,active) {
  const {accountCount} = await import('./cloud.js');
  if (!active()) return '';
  const totals = await Promise.all(works.map(async ([id,,, ...goals])=>{
    const count = await accountCount(app,user.uid,id);
    if (id === 'tongtian') return count;
    return goals.filter(([target])=>count>=target).length;
  }));
  return '実績　'+totals.reduce((a,b)=>a+b,0)+' / '+achievementTotal;
}

export async function showProfile(doc,user,app,active,load=member,summary=milestones) {
  const number = doc.querySelector('#number');
  const date = doc.querySelector('#registered');
  const earned = doc.querySelector('#earned');
  doc.querySelector('#identity').hidden = earned.hidden = !user;
  date.textContent = '';
  number.textContent = user ? '登録番号を確認中…' : '';
  earned.textContent = user ? '実績を確認中…' : '';
  if (!user) return;
  await Promise.all([
    load(user,app,active).then(record=>{
      if (!active()) return;
      const kind = record.number===99999 ? '　管理・テスト用' : '';
      number.textContent = serial(record.number)+kind;
      date.textContent = '番号登録日　'+record.registered.toDate().toLocaleDateString('ja-JP');
    }).catch(()=>{
      if (active()) number.textContent = '登録番号を確認できません。再読み込みしてください。';
    }),
    summary(user,app,active).then(value=>{
      if (active()) earned.textContent = value;
    }).catch(()=>{
      if (active()) earned.textContent = '実績の集計を保留中';
    })
  ]);
}
