export const grades = [...Array.from({length:10}, (_, i) => (10-i)+'級'), '初段','二段','三段','四段以上'];
export const angles = ['スラブ','垂壁','緩傾斜','強傾斜','ルーフ'];
export const results = {send:'完登', flash:'フラッシュ', project:'未完'};

export const uid = () => crypto.randomUUID();

export function records(session, problems, values, old = {}, video) {
  const {name, grade, angle, result} = values;
  if (!session.gym || !grades.includes(grade) || !angles.includes(angle) ||
      !Object.hasOwn(results,result) || !Number.isInteger(values.tries) || values.tries < 1)
    throw new Error('ジム・グレード・傾斜・結果・回数を確認してください');
  const problem = problems.find(p => p.gym === session.gym && p.grade === grade &&
    p.angle === angle && p.name === name && (name || p.id === old.problemId))
    ?? {id:uid(), gym:session.gym, name, grade, angle};
  const post = {id:uid(), createdAt:new Date().toISOString(), ...old, ...values,
    problemId:problem.id, sessionId:session.id, gradeN:grades.indexOf(grade)+1,
    tries:result === 'flash' ? 1 : values.tries,
    causes:result === 'project' ? values.causes : [],
    videoId:video?.id ?? old.videoId ?? null};
  return {sessions:session, problems:problem, posts:post, ...(video ? {videos:video} : {})};
}

export function historyOf(posts, id) {
  const rows = posts.filter(p => p.problemId === id).sort((a,b)=>String(a.createdAt??a.date??'').localeCompare(String(b.createdAt??b.date??'')));
  const sessions = new Set();
  let first = 0;
  for (const p of rows) {
    sessions.add(p.sessionId);
    if (!first && p.result !== 'project') first = sessions.size;
  }
  return {rows, first};
}

// 月曜日始まり。端末の日付を UTC の暦で計算して夏時間の影響を避ける。
export function monday(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(date+'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || !d.toISOString().startsWith(date)) return null;
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay()+6)%7);
  return d.toISOString().slice(0,10);
}

export function metrics(posts) {
  const weeks = new Map();
  const rates = new Map();
  for (const p of posts) {
    const week = monday(p.date);
    // セッションが欠けていても課題単位の完登率には含める。
    if (week && !weeks.has(week)) weeks.set(week,new Map());
    if (!rates.has(p.grade)) rates.set(p.grade,{all:new Set(), sent:new Set()});
    const rate = rates.get(p.grade);
    rate.all.add(p.problemId);
    if (p.result === 'project') continue;
    rate.sent.add(p.problemId);
    if (!week) continue;
    const counts = weeks.get(week);
    counts.set(p.grade,(counts.get(p.grade) ?? 0)+1);
  }
  return {weeks,rates};
}
