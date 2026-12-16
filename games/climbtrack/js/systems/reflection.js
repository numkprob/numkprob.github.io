import { breakdown } from './readiness.js';

export function reflection(posts) {
  const recent = posts.filter(p => p.result === 'project' && p.causes?.length)
    .sort((a,b) => String(b.date).localeCompare(String(a.date))).slice(0,10);
  const top = breakdown(recent).causes[0];
  if (!top) return null;
  const [cause,count] = top;
  let question = '止まった一手の直前に、何が変わったかをメモしよう。';
  if (/足切れ|足が滑った|ヒール|トゥ/.test(cause)) question = '手を出す直前、どちらの足に体重が残っていた？';
  else if (/柔軟性/.test(cause)) question = '足を上げる直前、腰は壁からどれくらい離れていた？';
  else if (/保持|ピンチ|指|スローパー/.test(cause)) question = '手が離れる直前の腰の位置を、安定した場面と比べよう。';
  else if (/重心|届かない|ロック|テンション/.test(cause)) question = '次のホールドに手を出す前、腰はどちらに動いた？';
  else if (/読み|ランジ|止め/.test(cause)) question = '想定した手順と実際の動きが最初に違ったのはどの一手？';
  return {cause,count,total:recent.length,question,post:recent.find(p=>p.causes.includes(cause))};
}
