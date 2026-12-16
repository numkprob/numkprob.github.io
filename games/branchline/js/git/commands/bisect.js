// ============================================================
// 壊れた駅を二分探索で探す：git bisect（8章、段階5）
//
// 「この駅は壊れている（bad）」「この駅は大丈夫（good）」を教えると、その間の真ん中の駅に札なしで乗る。
// 確かめては good・bad と答えるのをくり返すと、壊れた最初の駅が見つかる。
// git bisect run <コマンド> なら、コマンドの終わり方（0 なら good、それ以外なら bad、125 なら skip）で自動で進む。
//   repo.bisect = { startHead: 始めたときの HEAD（ref: … か ハッシュ）, startName, bad, good: [], skip: [], found }
//   repo.lastBisect = { found }（reset のあとも、見つけた駅を目標の判定に使う）
// ============================================================

import { c } from '../ansi.js';
import {
  GitError, headCommit, currentBranch, resolveRev, ancestors, commitFiles, short, subject, logHead,
} from '../repo.js';
import {
  parseArgs, switchTree, changedPaths, formatStat, blobReader, formatGitDate,
} from './common.js';

const word = (repo, h) => `${short(h)} ${subject(repo.objects[h].message)}`;

/** 残りの候補（bad からたどれて、どの good からもたどれない駅） */
function candidates(repo, b) {
  if (!b.bad || !b.good.length) return null;
  const goodSet = new Set();
  for (const g of b.good) for (const x of ancestors(repo, g)) goodSet.add(x);
  return [...ancestors(repo, b.bad)].filter((x) => !goodSet.has(x));
}

/** 次に確かめる駅に乗る。見つかったら報告して true */
async function step(ctx, repo) {
  const b = repo.bisect;
  const cand = candidates(repo, b);
  if (!cand) {
    if (!b.bad) ctx.out('status: waiting for both good and bad commits');
    else ctx.out('status: waiting for good commit(s), bad commit known');
    return false;
  }
  const left = cand.filter((x) => !b.skip.includes(x) || x === b.bad);
  if (left.length === 1 || cand.length === 1) {
    const h = b.bad;
    b.found = h;
    repo.lastBisect = { found: h };
    const cm = repo.objects[h];
    ctx.out(`${h} is the first bad commit`);
    ctx.out(c.yellow(`commit ${h}`));
    ctx.out(`Author: ${cm.author.name} <${cm.author.email}>`);
    ctx.out(`Date:   ${formatGitDate(cm.author)}`);
    ctx.out('');
    for (const l of cm.message.replace(/\n$/, '').split('\n')) ctx.out(l ? `    ${l}` : '');
    ctx.out('');
    formatStat(changedPaths(commitFiles(repo, cm.parents[0] ?? null), commitFiles(repo, h)), blobReader(repo)).forEach((l) => ctx.out(l));
    return true;
  }
  // 候補を半分に分ける駅を選ぶ（その駅からたどれる候補の数が、半分にいちばん近いもの）
  const set = new Set(cand);
  const half = cand.length / 2;
  let best = null;
  let bestScore = Infinity;
  for (const x of cand) {
    if (x === b.bad || b.skip.includes(x)) continue;
    const n = [...ancestors(repo, x)].filter((y) => set.has(y)).length;
    const score = Math.abs(n - half);
    if (score < bestScore || (score === bestScore && repo.order[x] < repo.order[best])) { best = x; bestScore = score; }
  }
  if (!best) {
    ctx.out('There are only \'skip\'ped commits left to test.');
    ctx.out(`The first bad commit could be any of: ${cand.map(short).join(' ')}`);
    return true;
  }
  const remain = Math.floor((cand.length - 1) / 2);
  const steps = Math.max(0, Math.ceil(Math.log2(remain + 1)));
  await switchTree(ctx, repo, best, { action: 'checkout' });
  const from = headCommit(repo);
  repo.head = best;
  logHead(repo, from, best, `checkout: moving from ${short(from)} to ${short(best)}`, ctx.sig().time);
  ctx.out(`Bisecting: ${remain} revision${remain === 1 ? '' : 's'} left to test after this (roughly ${steps} step${steps === 1 ? '' : 's'})`);
  ctx.out(`[${best}] ${subject(repo.objects[best].message)}`);
  return false;
}

export async function bisect(ctx, args) {
  const repo = ctx.needRepo();
  const [sub, ...rest] = args;
  const need = () => {
    if (!repo.bisect) throw new GitError(['You need to start by "git bisect start"', '', 'Do you want me to do it for you [Y/n]? （模型）先に git bisect start と打ってください。'], 1);
    return repo.bisect;
  };
  const rev = (spec) => {
    const h = resolveRev(repo, spec ?? 'HEAD');
    if (!h) throw new GitError(`fatal: Needed a single revision\nBad rev input: ${spec}`, 128);
    return h;
  };

  switch (sub) {
    case 'start': {
      if (repo.bisect) {
        ctx.err('（模型）もう bisect の途中です。最初からやり直すときは git bisect reset してください。');
        return 1;
      }
      if (!headCommit(repo)) throw new GitError("fatal: bad revision 'HEAD'", 128);
      if (repo.mergeHead || repo.sequencer) throw new GitError('（模型）合流や rebase の途中では bisect を始められません。', 1);
      repo.bisect = { startHead: repo.head, startName: currentBranch(repo), bad: null, good: [], skip: [], found: null, log: [] };
      repo.lastBisect = null;
      const [bad, ...goods] = rest.filter((a) => !a.startsWith('-'));
      if (bad) repo.bisect.bad = rev(bad);
      for (const g of goods) repo.bisect.good.push(rev(g));
      if (bad) await step(ctx, repo);
      else ctx.out('status: waiting for both good and bad commits');
      return 0;
    }
    case 'bad': case 'new': case 'good': case 'old': case 'skip': {
      const b = need();
      if (b.found && sub !== 'skip') {
        ctx.out(`（模型）もう見つかっています：${word(repo, b.found)}。git bisect reset で元の札に戻ります。`);
        return 0;
      }
      const hashes = (rest.length ? rest : ['HEAD']).map(rev);
      for (const h of hashes) {
        if (sub === 'bad' || sub === 'new') b.bad = h;
        else if (sub === 'skip') b.skip.push(h);
        else b.good.push(h);
        b.log.push(`git bisect ${sub} ${h}`);
      }
      await step(ctx, repo);
      return 0;
    }
    case 'reset': {
      const b = repo.bisect;
      if (!b) { ctx.out('We are not bisecting.'); return 0; }
      const target = rest[0] ? rev(rest[0]) : null;
      const from = headCommit(repo);
      if (target) {
        await switchTree(ctx, repo, target, { action: 'checkout', force: true });
        repo.head = target;
      } else {
        repo.head = b.startHead;
        await switchTreeTo(ctx, repo, from);
      }
      const to = headCommit(repo);
      if (from !== to) ctx.out(`Previous HEAD position was ${short(from)} ${subject(repo.objects[from].message)}`);
      if (b.startName && !target) ctx.out(`Switched to branch '${b.startName}'`);
      else ctx.out(`HEAD is now at ${word(repo, to)}`);
      logHead(repo, from, to, `checkout: moving from ${short(from)} to ${b.startName ?? short(to)}`, ctx.sig().time);
      repo.bisect = null;
      return 0;
    }
    case 'log': {
      const b = need();
      ctx.out('git bisect start');
      b.log.forEach((l) => ctx.out(l));
      return 0;
    }
    case 'run': {
      const b = need();
      if (!b.bad || !b.good.length) {
        throw new GitError("（模型）先に bad と good の駅を1つずつ教えてください（git bisect bad、git bisect good 駅番号）。", 1);
      }
      if (!rest.length) throw new GitError('usage: git bisect run <cmd> [<arg>...]', 1);
      const line = rest.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
      for (let guard = 0; guard < 40 && !b.found; guard++) {
        ctx.out(`running '${line}'`);
        const r = await ctx.sb.execQuiet(line);
        r.lines.forEach((l) => (l.err ? ctx.err(l.text) : ctx.out(l.text)));
        if (r.code === 125) b.skip.push(headCommit(repo));
        else if (r.code === 0) b.good.push(headCommit(repo));
        else if (r.code < 128) b.bad = headCommit(repo);
        else throw new GitError(`bisect run failed:\nexit code ${r.code} from '${line}' is < 0 or >= 128`, 1);
        if (await step(ctx, repo)) break;
      }
      if (b.found) ctx.out('bisect found first bad commit');
      return 0;
    }
    case 'visualize': case 'view': case 'terms': case 'replay':
      throw new GitError(`（模型）git bisect ${sub} は扱いません。今の様子は git bisect log と路線図で見られます。`, 1);
    default:
      throw new GitError('usage: git bisect [start|bad|good|skip|reset|log|run]', 1);
  }
}

/** reset で元の札に戻るとき：今の駅（from）から札の先頭へ乗り換える */
async function switchTreeTo(ctx, repo, from) {
  const to = headCommit(repo);
  // HEAD を一時的に from に戻して、ファイルを to の形にする
  const saved = repo.head;
  repo.head = from;
  await switchTree(ctx, repo, to, { action: 'checkout', force: true });
  repo.head = saved;
}

export { parseArgs };
