// ============================================================
// 本社（GitHub）の模型（設計書 2.2・4.3、段階3）
//
// 画面の中の PC（Sandbox）は sb.hub に本社の路線網を持つ。
//   sb.hub = { 'trainee/practice': { owner, name, visibility, repo, issues, pulls, next, protected } }
//   repo は作業フォルダのない台帳（bare リポジトリ）。refs と objects と HEAD だけを使う。
//   issues と pulls は GitHub の Issue とプルリクエスト（申請書）。番号は両方で通し番号（本物と同じ）。
//
// URL は https://github.com/持ち主/名前.git・git@github.com:持ち主/名前.git の形を、同じ本社とみなす。
// 本物の GitHub には一切つながない。
// ============================================================

import { putBlob, putCommit, writeTreeFromIndex } from './objects.js';
import { createRepo, commitFiles, mergeBase, isAncestor, ancestors, subject } from './repo.js';
import { merge3 } from './textdiff.js';
import { readWorkflows, runModelTests } from './ci.js';

/** 模型の中の GitHub のユーザー名（プレイヤー） */
export const HUB_USER = 'trainee';
export const HUB_HOST = 'github.com';

/** 模型の中の人（本社で駅を建てる同僚など）。メールは例に使うための宛先 */
export const PEOPLE = {
  trainee: { name: 'Trainee', email: 'trainee@example.com' },
  chief: { name: '指令長', email: 'chief@example.com', login: 'chief' },
  colleague: { name: '同僚', email: 'colleague@example.com', login: 'colleague' },
  github: { name: 'GitHub', email: 'noreply@github.com' },
};

/**
 * URL を読んで本社の鍵（'持ち主/名前' の小文字）にする。github.com でなければ null
 * @returns {{ key: string, owner: string, name: string } | null}
 */
export function parseHubUrl(url) {
  if (!url) return null;
  const m = String(url).trim().match(
    /^(?:https?:\/\/(?:[^@/\s]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/,
  );
  if (!m) return null;
  return { key: `${m[1]}/${m[2]}`.toLowerCase(), owner: m[1], name: m[2] };
}

export const hubUrl = (h) => `https://${HUB_HOST}/${h.owner}/${h.name}`;
export const hubGitUrl = (h) => `${hubUrl(h)}.git`;

/** URL の本社（なければ null） */
export function hubFor(sb, url) {
  const p = parseHubUrl(url);
  return p ? sb.hub[p.key] ?? null : null;
}

/** 本社の路線網を新しく作る（GitHub の New repository） */
export function createHubRepo(sb, name, { owner = HUB_USER, visibility = 'public', defaultBranch = 'main' } = {}) {
  const key = `${owner}/${name}`.toLowerCase();
  if (sb.hub[key]) return null;
  const h = {
    owner, name, visibility,
    repo: createRepo(`${HUB_HOST}/${owner}/${name}`, defaultBranch),
    issues: [], pulls: [], next: 1, protected: [],
    runs: [], nextRun: 1, releases: [], pages: null,   // Actions の記録・リリース・Pages（段階5）
  };
  sb.hub[key] = h;
  return h;
}

/** 本社の札の一覧 [{ name, hash }] */
export function hubBranches(h) {
  return Object.keys(h.repo.refs).filter((r) => r.startsWith('refs/heads/')).sort().map((r) => ({ name: r.slice(11), hash: h.repo.refs[r] }));
}

export const hubBranch = (h, name) => h.repo.refs[`refs/heads/${name}`] ?? null;

/** 本社のタグ（記念の銘板）[{ name, object, hash: 指している駅 }] */
export function hubTags(h) {
  return Object.keys(h.repo.refs).filter((r) => r.startsWith('refs/tags/')).sort().map((r) => {
    const object = h.repo.refs[r];
    let hash = object;
    while (h.repo.objects[hash]?.type === 'tag') hash = h.repo.objects[hash].object;
    return { name: r.slice(10), object, hash };
  });
}

/** タグのオブジェクト（注釈付きタグ）と、その先の駅を写す */
export function copyTag(from, to, object) {
  let x = object;
  while (from.objects[x]?.type === 'tag') {
    if (!to.objects[x]) to.objects[x] = from.objects[x];
    x = from.objects[x].object;
  }
  return copyObjects(from, to, [x]);
}

/** Pages の URL（持ち主.github.io という名前のリポジトリは、その名前の一番上） */
export function pagesUrl(h) {
  const host = `${h.owner.toLowerCase()}.github.io`;
  return h.name.toLowerCase() === host ? `https://${host}/` : `https://${host}/${h.name}/`;
}

// ------------------------------------------------------------
// 本社の自動の仕事（GitHub Actions）と Pages（段階5）
// ------------------------------------------------------------

/** 駅の中身を { path: 中身 } にする */
function treeText(repo, hash) {
  const out = {};
  for (const [p, b] of Object.entries(commitFiles(repo, hash))) out[p] = repo.objects[b].content;
  return out;
}

/**
 * 駅 sha について、ワークフローを走らせる（模型では、その場で終わる）。
 * event：'push' か 'pull_request'。
 * @returns {Object[]} 新しく走った記録
 */
export function triggerRuns(sb, h, { event, branch, sha, title, pr = null }) {
  h.runs ??= [];
  h.nextRun ??= 1;
  const files = treeText(h.repo, sha);
  const made = [];
  for (const wf of readWorkflows(files)) {
    if (event === 'push' && !wf.push) continue;
    if (event === 'pull_request' && !wf.pullRequest) continue;
    const target = event === 'pull_request' ? pr.base : branch;
    if (wf.branches && !wf.branches.includes(target)) continue;
    const tests = wf.test ? runModelTests(files) : null;
    const ok = !tests || tests.ok;
    const run = {
      id: h.nextRun++, workflow: wf.name, file: wf.file, event, branch, sha, title, pr: pr?.number ?? null,
      conclusion: ok ? 'success' : 'failure',
      tests: tests ? { pass: tests.pass, fail: tests.fail, error: tests.error, failed: tests.results.filter((r) => !r.pass).map((r) => r.name) } : null,
      pages: wf.pages, time: Math.floor(sb.now() / 1000),
    };
    // Actions で公開する Pages：テストが通った本線の駅を載せる
    if (wf.pages && ok && h.pages?.source === 'actions' && event === 'push') {
      h.pages.builtSha = sha;
      h.pages.status = 'built';
    }
    h.runs.push(run);
    made.push(run);
  }
  return made;
}

/** 本社の札が新しい駅に進んだあと（push・マージ・画面での書き換え）：Actions と Pages を動かす */
export function afterHubPush(sb, h, branch, sha) {
  const subj = subject(h.repo.objects[sha]?.message ?? '');
  const runs = triggerRuns(sb, h, { event: 'push', branch, sha, title: subj });
  // ブランチから公開する Pages：その札が進んだら、作り直す
  if (h.pages?.source === 'branch' && h.pages.branch === branch) {
    h.pages.builtSha = sha;
    h.pages.status = 'built';
  }
  // 開いている申請書の札が進んだら、申請書の確認（checks）も走る
  for (const pr of h.pulls ?? []) {
    if (pr.state === 'open' && pr.head === branch) runs.push(...triggerRuns(sb, h, { event: 'pull_request', branch, sha, title: pr.title, pr }));
  }
  return runs;
}

/** 申請書の札の先頭の駅の、いちばん新しい確認（なければ null） */
export function latestCheck(h, pr) {
  const sha = pr.state === 'merged' ? pr.headSha : hubBranch(h, pr.head);
  const runs = (h.runs ?? []).filter((r) => r.sha === sha && (r.pr === pr.number || r.event === 'push'));
  if (!runs.length) return null;
  return runs.some((r) => r.conclusion === 'failure') ? 'failure' : 'success';
}
export const hubDefault = (h) => h.repo.head.replace(/^ref: refs\/heads\//, '');

// ------------------------------------------------------------
// オブジェクトを写す（push・fetch・clone）
// ------------------------------------------------------------

/**
 * from の台帳から to の台帳へ、tips からたどれるオブジェクト（駅・tree・blob）を写す。
 * @returns {number} 写したオブジェクトの数
 */
export function copyObjects(from, to, tips) {
  const commits = [];
  const seen = new Set();
  const stack = tips.filter(Boolean);
  while (stack.length) {
    const h = stack.pop();
    if (seen.has(h) || to.objects[h] || !from.objects[h]) continue;
    seen.add(h);
    commits.push(h);
    stack.push(...from.objects[h].parents);
  }
  let count = 0;
  const copyTree = (t) => {
    if (to.objects[t] || !from.objects[t]) return;
    to.objects[t] = from.objects[t];
    count++;
    for (const e of from.objects[t].entries) {
      if (e.mode === '40000') copyTree(e.hash);
      else if (!to.objects[e.hash] && from.objects[e.hash]) { to.objects[e.hash] = from.objects[e.hash]; count++; }
    }
  };
  // 古い順に入れて、図の並び（order）をそろえる
  commits.sort((a, b) => (from.order[a] ?? 0) - (from.order[b] ?? 0));
  for (const h of commits) {
    to.objects[h] = from.objects[h];
    to.order[h] = to.nextOrder++;
    count++;
    copyTree(from.objects[h].tree);
  }
  return count;
}

// ------------------------------------------------------------
// 本社の中での合流（プルリクエストのマージ。作業フォルダがないので tree だけで合わせる）
// ------------------------------------------------------------

/**
 * base（共通の祖先）・ours・theirs の3つの駅を合わせた中身を作る。
 * @returns {Promise<{ files: Object<string,string>, conflicts: string[] }>}
 */
export async function mergeTrees(repo, ours, theirs) {
  const base = mergeBase(repo, ours, theirs);
  const B = commitFiles(repo, base);
  const O = commitFiles(repo, ours);
  const T = commitFiles(repo, theirs);
  const files = { ...O };
  const conflicts = [];
  const text = (x) => (x ? repo.objects[x].content : '');
  for (const p of new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])) {
    const b = B[p]; const o = O[p]; const t = T[p];
    if (o === t || b === t) continue;
    if (b === o) { if (t) files[p] = t; else delete files[p]; continue; }
    if (o && t) {
      const m = merge3(text(b), text(o), text(t), { ours: 'ours', theirs: 'theirs' });
      if (m.conflicts) conflicts.push(p);
      else files[p] = await putBlob(repo, m.text);
    } else conflicts.push(p);
  }
  return { files, conflicts: conflicts.sort() };
}

/** 本社の札 branch の上に駅を建てる（files：{ path: 中身 }、null なら消す）。GitHub の画面で直接書き換えるのと同じ */
export async function hubCommit(sb, h, { branch, files = {}, message, by = 'colleague' }) {
  const repo = h.repo;
  const parent = hubBranch(h, branch);
  const index = { ...commitFiles(repo, parent) };
  for (const [p, content] of Object.entries(files)) {
    if (content === null) delete index[p];
    else index[p] = await putBlob(repo, content);
  }
  const tree = await writeTreeFromIndex(repo, index);
  const sig = { ...PEOPLE[by] ?? PEOPLE.colleague, time: Math.floor(sb.now() / 1000), tz: sb.tz };
  const hash = await putCommit(repo, { tree, parents: parent ? [parent] : [], author: sig, committer: sig, message: `${message}\n` });
  repo.refs[`refs/heads/${branch}`] = hash;
  afterHubPush(sb, h, branch, hash);
  return hash;
}

// ------------------------------------------------------------
// Issue とプルリクエスト
// ------------------------------------------------------------

export function findPull(h, num) {
  return h.pulls.find((p) => p.number === Number(num)) ?? null;
}

export function findIssue(h, num) {
  return h.issues.find((i) => i.number === Number(num)) ?? null;
}

/** プルリクエストの説明の「Closes #1」などで閉じる Issue の番号 */
export function closingRefs(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)/gi)) out.push(Number(m[1]));
  return [...new Set(out)];
}

/** プルリクエストの駅（base にない、head の駅）の数 */
export function pullCommits(h, pr) {
  const head = pr.state === 'merged' ? pr.headSha : hubBranch(h, pr.head);
  const base = pr.state === 'merged' ? pr.baseSha : hubBranch(h, pr.base);
  if (!head) return [];
  const B = ancestors(h.repo, base);
  return [...ancestors(h.repo, head)].filter((x) => !B.has(x)).sort((a, b) => h.repo.order[a] - h.repo.order[b]);
}

/**
 * プルリクエストをマージする（GitHub の「Merge pull request」ボタン）。
 * method：'merge'（合流駅を建てる）か 'squash'（1つの駅にまとめる）
 * @returns {Promise<{ ok: true, hash, closed: number[] } | { ok: false, reason: string, conflicts?: string[] }>}
 */
export async function mergePull(sb, h, pr, { method = 'merge', by = 'trainee' } = {}) {
  if (pr.state !== 'open') return { ok: false, reason: pr.state };
  const repo = h.repo;
  const head = hubBranch(h, pr.head);
  const base = hubBranch(h, pr.base);
  if (!head) return { ok: false, reason: 'no-head' };
  if (isAncestor(repo, head, base)) return { ok: false, reason: 'no-commits' };
  const { files, conflicts } = await mergeTrees(repo, base, head);
  if (conflicts.length) return { ok: false, reason: 'conflict', conflicts };
  const tree = await writeTreeFromIndex(repo, files);
  const time = Math.floor(sb.now() / 1000);
  const author = { ...PEOPLE[by] ?? PEOPLE.trainee, time, tz: sb.tz };
  const committer = { ...PEOPLE.github, time, tz: sb.tz };
  let message;
  let parents;
  if (method === 'squash') {
    const lines = pullCommits(h, pr).map((x) => `* ${subject(repo.objects[x].message)}`);
    message = `${pr.title} (#${pr.number})\n\n${lines.join('\n')}\n`;
    parents = [base];
  } else {
    message = `Merge pull request #${pr.number} from ${h.owner}/${pr.head}\n\n${pr.title}\n`;
    parents = [base, head];
  }
  const hash = await putCommit(repo, { tree, parents, author, committer, message });
  repo.refs[`refs/heads/${pr.base}`] = hash;
  afterHubPush(sb, h, pr.base, hash);
  pr.state = 'merged';
  pr.method = method;
  pr.headSha = head;
  pr.baseSha = base;
  pr.mergedSha = hash;
  const closed = [];
  for (const n of closingRefs(`${pr.title}\n${pr.body}`)) {
    const issue = findIssue(h, n);
    if (issue && issue.state === 'open') { issue.state = 'closed'; issue.closedBy = pr.number; closed.push(n); }
  }
  return { ok: true, hash, closed };
}

// ------------------------------------------------------------
// 場面の準備で使う、本社での出来事（設計書 6.3 の setup に { "hub": … } で書く）
//   { hub: 'edit', repo, branch, files, message, by }   本社で駅が建つ（同僚の push や、GitHub の画面での書き換え）
//   { hub: 'review', repo, pr, state, body, by }        レビューが付く（APPROVED・CHANGES_REQUESTED・COMMENTED）
//   { hub: 'protect', repo, branch }                    札を保護する（直接の push を断る）
//   { hub: 'delete-branch', repo, branch }              本社の札を消す
//   { hub: 'merge', repo, pr, method }                  プルリクエストをマージする
// ============================================================

export async function applyHubStep(sb, step) {
  const h = sb.hub[(step.repo ?? `${HUB_USER}/practice`).toLowerCase()];
  if (!h) return false;
  switch (step.hub) {
    case 'edit':
      await hubCommit(sb, h, { branch: step.branch ?? hubDefault(h), files: step.files, message: step.message, by: step.by });
      return true;
    case 'review': {
      const pr = findPull(h, step.pr);
      if (!pr) return false;
      pr.reviews.push({ by: step.by ?? 'chief', state: step.state ?? 'COMMENTED', body: step.body ?? '' });
      return true;
    }
    case 'protect':
      if (!h.protected.includes(step.branch)) h.protected.push(step.branch);
      return true;
    case 'delete-branch':
      delete h.repo.refs[`refs/heads/${step.branch}`];
      return true;
    case 'merge': {
      const pr = findPull(h, step.pr);
      return !!pr && (await mergePull(sb, h, pr, { method: step.method ?? 'merge', by: step.by ?? 'chief' })).ok;
    }
    default:
      return false;
  }
}

// ------------------------------------------------------------
// 図のための情報（本社の路線図）
// ------------------------------------------------------------

/** Sandbox.view().repo と同じ形にする（作業フォルダ・HEAD の列車はない） */
export function hubView(h) {
  const repo = h.repo;
  const branches = hubBranches(h);
  const live = new Set();
  for (const b of branches) for (const x of ancestors(repo, b.hash)) live.add(x);
  for (const t of hubTags(h)) for (const x of ancestors(repo, t.hash)) live.add(x);
  const commits = [...live].map((hash) => {
    const cm = repo.objects[hash];
    return {
      hash, parents: cm.parents, subject: subject(cm.message), message: cm.message,
      time: cm.author.time, order: repo.order[hash], lost: false, author: cm.author.name,
    };
  }).sort((x, y) => x.order - y.order);
  const def = hubDefault(h);
  return {
    key: `${h.owner}/${h.name}`,
    url: hubUrl(h),
    visibility: h.visibility,
    root: repo.root,
    rootDisplay: `${HUB_HOST}/${h.owner}/${h.name}`,
    head: { branch: def, hash: null, detached: false },
    branches,
    remotes: [],
    commits,
    mergeHead: null,
    files: [],
    pending: false,
    protected: [...h.protected],
    issues: h.issues.map((i) => ({ ...i })),
    pulls: h.pulls.map((p) => ({ ...p, commits: pullCommits(h, p).length, check: latestCheck(h, p) })),
    tags: hubTags(h).map((t) => ({ name: t.name, hash: t.hash })),
    runs: (h.runs ?? []).slice(-5).reverse().map((r) => ({ ...r })),
    releases: (h.releases ?? []).map((r) => ({ ...r })),
    pages: h.pages ? { ...h.pages, url: pagesUrl(h) } : null,
    hub: true,
  };
}
