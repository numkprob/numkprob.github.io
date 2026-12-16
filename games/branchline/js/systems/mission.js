// ============================================================
// 章と事故対応の「目標」の判定（設計書 4.2・4.5・6.3）
// 画面の中の PC（Sandbox）の様子を見て、目標を満たしているかを決める。画面には触らない（npm test で試せる）。
//
// 場面（scene）の準備：
//   setup：何もない PC から、その場面の始まりの様子を作る手順（コマンドの文字列か { write, text }）
//   carry：前の場面から続けて来たとき、プレイヤーの PC にそのまま足す手順（失敗したら setup で作り直す）
//   手順は、コマンドの文字列・{ write, text }・{ cd }・{ hub: … }（本社での出来事。hub.js の applyHubStep）
//   marks：場面の始まりに覚えておくコミット（{ 名前: "main" } など。目標の markReachable で使う）
//
// 目標（goal）の形：{ type: '…', label: '画面に出す文', …種類ごとの値 }
//   ran の目標は「一度でも打てば満たしたまま」（sticky）。ほかは今の様子で毎回判定する。
// ============================================================

import { Sandbox, PRACTICE_DIR } from '../git/shell.js';
import { resolvePath } from '../git/fs.js';
import {
  computeStatus, worktree, headCommit, currentBranch, resolveRev, ancestors, isAncestor, commitFiles,
  makeIgnore, subject, branchNames, remoteUrl, upstreamOf, remoteNames, tagList,
} from '../git/repo.js';
import {
  applyHubStep, hubFor, hubBranch, hubDefault, parseHubUrl, hubTags,
} from '../git/hub.js';
import { runModelTests } from '../git/ci.js';

// ------------------------------------------------------------
// 場面の準備
// ------------------------------------------------------------

/**
 * 手順を順に実行する。1つでも失敗したら止めて { ok: false, step } を返す。
 * 準備で打ったコマンドは、↑ キーの履歴に残さない。
 */
export async function applySteps(sb, steps = []) {
  const keep = sb.history.length;
  try {
    for (const step of steps) {
      if (typeof step === 'string') {
        const r = await sb.exec(step);
        // 合流・pull・付け替え・複写の衝突は、場面の始まりの様子として作ることがある
        if (r.code !== 0 && !/^git (merge|pull|rebase|cherry-pick)\b/.test(step)) return { ok: false, step, lines: r.lines };
      } else if (step.write !== undefined) {
        sb.fs.writeDeep(resolvePath(sb.cwd, step.write), step.text ?? '');
      } else if (step.cd !== undefined) {
        sb.cwd = resolvePath(sb.cwd, step.cd);
      } else if (step.hub !== undefined) {
        if (!(await applyHubStep(sb, step))) return { ok: false, step };
      }
    }
    return { ok: true };
  } finally {
    sb.history.length = keep;
  }
}

/**
 * 場面の始まりの Sandbox を作る。
 * prev：前の場面から続けて来たときのプレイヤーの Sandbox（なければ null）
 * @returns {Promise<{ sb: Sandbox, carried: boolean }>}
 */
export async function prepareScene(scene, prev = null, options = {}) {
  if (prev && (scene.carry || !scene.setup)) {
    const sb = new Sandbox(prev.toJSON(), options);
    const r = await applySteps(sb, scene.carry ?? []);
    if (r.ok) return { sb, carried: true };
  }
  const sb = new Sandbox(null, options);
  await applySteps(sb, scene.setup ?? []);
  return { sb, carried: false };
}

/** 場面の始まりに、目印のコミットを覚える（{ 名前: ハッシュ }） */
export function computeMarks(sb, spec = {}) {
  const repo = mainRepo(sb);
  const out = {};
  for (const [name, rev] of Object.entries(spec)) out[name] = repo ? resolveRev(repo, rev) : null;
  return out;
}

/** 判定に使うリポジトリ：練習場（~/practice）を先に、なければ今いる所 */
export function mainRepo(sb) {
  return sb.repos[PRACTICE_DIR] ?? sb.findRepo() ?? Object.values(sb.repos)[0] ?? null;
}

// ------------------------------------------------------------
// 打ったコマンドの記録（ran の目標）
// ------------------------------------------------------------

/**
 * 1行打ったあとに呼ぶ。満たした ran の目標の番号を sticky に入れる。
 * @returns {boolean} 新しく満たしたものがあったか
 */
export function noteCommand(goals, line, code, sticky) {
  let changed = false;
  const parts = line.split(/&&|;|\|\|/).map((x) => x.trim()).filter(Boolean);
  goals.forEach((g, k) => {
    if (g.type !== 'ran' || sticky[k]) return;
    if (code !== 0 && !g.anyCode) return;
    const re = new RegExp(g.re);
    if (parts.some((p) => re.test(p))) { sticky[k] = true; changed = true; }
  });
  return changed;
}

// ------------------------------------------------------------
// 判定
// ------------------------------------------------------------

/**
 * 目標ごとに満たしているかを返す。
 * @param {Sandbox} sb
 * @param {Object[]} goals
 * @param {{ sticky?: Object, marks?: Object }} o
 * @returns {Promise<boolean[]>}
 */
export async function checkGoals(sb, goals = [], { sticky = {}, marks = {} } = {}) {
  const envs = new Map();
  const out = [];
  for (let k = 0; k < goals.length; k++) {
    const g = goals[k];
    if (g.type === 'ran') { out.push(!!sticky[k]); continue; }
    const fn = CHECKS[g.type];
    if (!fn) throw new Error(`目標の種類 ${g.type} がありません`);
    // at：判定するリポジトリ（~/lab など）。なければ練習場
    const at = g.at ?? '';
    if (!envs.has(at)) envs.set(at, makeEnv(sb, marks, at));
    const env = envs.get(at);
    try {
      out.push(!!(await fn(env, g)));
    } catch {
      out.push(false);
    }
  }
  return out;
}

export const allMet = (results) => results.length > 0 && results.every(Boolean);

const home = (p) => resolvePath('/', p.replace(/^~/, '/home/trainee'));

function makeEnv(sb, marks, at = '') {
  const repo = at ? sb.repos[home(at)] ?? null : mainRepo(sb);
  let status = null;
  return {
    sb,
    repo,
    marks,
    /** 判定に使う本社：goal.hub（'trainee/practice'）か、リポジトリの origin か、ただ1つの本社 */
    hub(g = {}) {
      if (g.hub) return sb.hub[g.hub.toLowerCase()] ?? null;
      if (repo) {
        const names = remoteNames(repo);
        const name = names.includes('origin') ? 'origin' : names[0];
        const h = name ? hubFor(sb, remoteUrl(repo, name)) : null;
        if (h) return h;
      }
      const all = Object.values(sb.hub ?? {});
      return all.length === 1 ? all[0] : null;
    },
    async status() {
      if (!repo) return null;
      if (!status) status = await computeStatus(repo, worktree(sb.fs, repo, Object.keys(sb.repos)));
      return status;
    },
    files() { return repo ? worktree(sb.fs, repo, Object.keys(sb.repos)) : {}; },
    rev(spec) { return repo ? resolveRev(repo, spec) : null; },
  };
}

/** 札（と HEAD）からたどれる駅。branch を指定すればその札からだけ */
function reachable(repo, branch = null) {
  if (branch) return ancestors(repo, resolveRev(repo, branch));
  const set = new Set();
  for (const name of branchNames(repo)) for (const h of ancestors(repo, repo.refs[`refs/heads/${name}`])) set.add(h);
  for (const h of ancestors(repo, headCommit(repo))) set.add(h);
  return set;
}

const subjects = (repo, hashes) => [...hashes].map((h) => subject(repo.objects[h].message));
const text = (repo, files, path) => (files[path] ? repo.objects[files[path]].content : null);

/** 目標の種類ごとの判定 */
const CHECKS = {
  // 今いるフォルダ
  cwd: ({ sb }, g) => sb.cwd === resolvePath('/', g.path.replace(/^~/, '/home/trainee')),
  // リポジトリがある（台帳ができている）
  repo: ({ sb }, g) => !!sb.repos[resolvePath('/', (g.path ?? '~/practice').replace(/^~/, '/home/trainee'))],
  // 全体の設定（git config --global）
  config: ({ sb }, g) => {
    const v = sb.config[g.key.toLowerCase()];
    if (g.re) return v !== undefined && new RegExp(g.re).test(v);
    if (g.value !== undefined) return v === g.value;
    return v !== undefined && v !== '';
  },
  // HEAD からたどれる駅の数（branch を指定すればその札から）
  commits: ({ repo }, g) => !!repo && ancestors(repo, resolveRev(repo, g.branch ?? 'HEAD')).size >= g.min,
  // 作業フォルダもステージもきれい（無視しているファイルは除く）
  clean: async (env) => {
    const st = await env.status();
    return !!st && !st.staged.length && !st.unstaged.length && !st.untracked.length && !st.unmerged.length;
  },
  // ステージに載っている（HEAD と違う中身で）
  staged: async (env, g) => {
    const st = await env.status();
    return !!st && st.staged.some((x) => x.path === g.path);
  },
  // まだ追跡していない
  untracked: async (env, g) => {
    const st = await env.status();
    return !!st && st.untracked.includes(g.path);
  },
  // 作業フォルダにある
  exists: ({ repo, sb }, g) => !!repo && sb.fs.isFile(`${repo.root}/${g.path}`),
  // 最新の駅（HEAD）に入っている／入っていない
  tracked: ({ repo }, g) => !!repo && g.path in commitFiles(repo, headCommit(repo)),
  notTracked: ({ repo }, g) => !!repo && !(g.path in commitFiles(repo, headCommit(repo))) && !(g.path in repo.index),
  // .gitignore で無視されている（ファイルはあるが、ステージにも駅にもない）
  ignored: (env, g) => {
    const { repo } = env;
    if (!repo) return false;
    const files = env.files();
    return g.path in files && !(g.path in repo.index) && makeIgnore(files['.gitignore'])(g.path);
  },
  // HEAD の駅のファイルの中身
  headHas: ({ repo }, g) => !!repo && (text(repo, commitFiles(repo, headCommit(repo)), g.path) ?? '').includes(g.text),
  headLacks: ({ repo }, g) => !!repo && !(text(repo, commitFiles(repo, headCommit(repo)), g.path) ?? '').includes(g.text),
  // 作業フォルダのファイルの中身
  fileHas: (env, g) => (env.files()[g.path] ?? '').includes(g.text),
  fileLacks: (env, g) => g.path in env.files() && !env.files()[g.path].includes(g.text),
  // 今乗っている札
  onBranch: ({ repo }, g) => !!repo && currentBranch(repo) === g.name,
  // 札に乗っている（札なし運行でない）
  attached: ({ repo }) => !!repo && repo.head.startsWith('ref: '),
  // 札がある／ない
  branch: ({ repo }, g) => !!repo && (g.exists === false ? !repo.refs[`refs/heads/${g.name}`] : !!repo.refs[`refs/heads/${g.name}`]),
  // 札はこれだけ
  onlyBranches: ({ repo }, g) => !!repo && JSON.stringify(branchNames(repo)) === JSON.stringify([...g.names].sort()),
  // 札が今いる札のほかに1つ以上ある
  otherBranch: ({ repo }) => !!repo && branchNames(repo).length >= 2,
  // branch にあって base にない駅が min 個以上
  ahead: ({ repo }, g) => {
    if (!repo) return false;
    const base = ancestors(repo, resolveRev(repo, g.base));
    return [...ancestors(repo, resolveRev(repo, g.branch))].filter((h) => !base.has(h)).length >= (g.min ?? 1);
  },
  // 2つが同じ駅
  same: (env, g) => !!env.rev(g.a) && env.rev(g.a) === env.rev(g.b),
  // a が b の祖先（b に a が合流済み）
  ancestor: ({ repo }, g) => {
    if (!repo) return false;
    const a = resolveRev(repo, g.a);
    const b = resolveRev(repo, g.b);
    return !!a && !!b && isAncestor(repo, a, b);
  },
  // HEAD の駅の親の数（2なら合流駅）
  headParents: ({ repo }, g) => !!repo && !!headCommit(repo) && repo.objects[headCommit(repo)].parents.length === g.count,
  // 合流の途中でない
  noMerge: ({ repo }) => !!repo && !repo.mergeHead && !Object.keys(repo.conflicts).length,
  // HEAD の駅のメッセージ
  headSubject: ({ repo }, g) => !!repo && !!headCommit(repo) && new RegExp(g.re).test(subject(repo.objects[headCommit(repo)].message)),
  // 札（branch を指定すればその札）からたどれる駅に、そのメッセージの駅がある／ない
  hasSubject: ({ repo }, g) => !!repo && subjects(repo, reachable(repo, g.branch)).some((s) => new RegExp(g.re).test(s)),
  noSubject: ({ repo }, g) => !!repo && !subjects(repo, reachable(repo, g.branch)).some((s) => new RegExp(g.re).test(s)),
  // 札の先頭の駅のメッセージ
  tipSubject: ({ repo }, g) => {
    const h = repo ? resolveRev(repo, g.branch) : null;
    return !!h && new RegExp(g.re).test(subject(repo.objects[h].message));
  },
  // 札からたどれるどの駅にも、そのファイルが入っていない（鍵のファイルを履歴から外した）
  neverTracked: ({ repo }, g) => !!repo && ![...reachable(repo)].some((h) => g.path in commitFiles(repo, h)) && !(g.path in repo.index),
  // 場面の始まりに覚えた駅が、branch からたどれる
  markReachable: ({ repo, marks }, g) => !!repo && !!marks[g.mark] && reachable(repo, g.branch).has(marks[g.mark]),
  // 場面の始まりに覚えた駅から、branch が動いた
  markMoved: ({ repo, marks }, g) => !!repo && resolveRev(repo, g.branch) !== marks[g.mark],

  // ---------- 本社（4〜5章） ----------
  // 本社が登録されている（url を書けば、その本社を指している）
  remote: ({ repo }, g) => {
    const url = repo ? remoteUrl(repo, g.name ?? 'origin') : null;
    if (!url) return false;
    if (!g.url) return true;
    const a = parseHubUrl(url);
    const b = parseHubUrl(g.url);
    return !!a && !!b && a.key === b.key;
  },
  // 本社の URL の書き方（re に合う。HTTPS か SSH かを見る。6章）
  remoteUrl: ({ repo }, g) => {
    const url = repo ? remoteUrl(repo, g.name ?? 'origin') : null;
    return !!url && new RegExp(g.re).test(url);
  },
  // 本社の既定のブランチ（GitHub の Settings → Default branch。6章）
  hubDefault: (env, g) => {
    const h = env.hub(g);
    return !!h && hubDefault(h) === g.name;
  },
  // 本社に路線網がある（gh repo create したか）
  hubRepo: ({ sb }, g) => !!sb.hub?.[g.hub.toLowerCase()],
  // 札の上流が決まっている（branch.main.remote と merge）
  upstream: ({ repo }, g) => !!repo && upstreamOf(repo, g.branch)?.name === g.value,
  // 本社の札がある／ない
  hubBranch: (env, g) => {
    const h = env.hub(g);
    return !!h && (g.exists === false ? !hubBranch(h, g.name) : !!hubBranch(h, g.name));
  },
  // 手元の札と本社の札が同じ駅（push も pull も済んでいる）
  hubSame: (env, g) => {
    const h = env.hub(g);
    const { repo } = env;
    const local = repo ? resolveRev(repo, g.local ?? g.branch) : null;
    return !!h && !!local && hubBranch(h, g.branch) === local;
  },
  // 本社の札からたどれる駅に、そのメッセージの駅がある
  hubSubject: (env, g) => {
    const h = env.hub(g);
    const tip = h ? hubBranch(h, g.branch) : null;
    return !!tip && [...ancestors(h.repo, tip)].some((x) => new RegExp(g.re).test(subject(h.repo.objects[x].message)));
  },
  // 本社の札の先頭の駅のファイルに、その文字がある
  hubFileHas: (env, g) => {
    const h = env.hub(g);
    const tip = h ? hubBranch(h, g.branch) : null;
    return !!tip && (text(h.repo, commitFiles(h.repo, tip), g.path) ?? '').includes(g.text);
  },
  // 追跡ブランチ（origin/main）がある／ない。same：本社の札と同じ駅（fetch 済み）
  tracking: (env, g) => {
    const { repo } = env;
    if (!repo) return false;
    const hash = repo.refs[`refs/remotes/${g.ref}`];
    if (g.exists === false) return !hash;
    if (!hash) return false;
    if (!g.same) return true;
    const h = env.hub(g);
    return !!h && hubBranch(h, g.ref.slice(g.ref.indexOf('/') + 1)) === hash;
  },
  // Issue（state：open・closed）が min 件以上
  hubIssue: (env, g) => {
    const h = env.hub(g);
    return !!h && h.issues.filter((i) => (!g.state || i.state === g.state) && (!g.re || new RegExp(g.re).test(i.title))).length >= (g.min ?? 1);
  },
  // プルリクエスト（state：open・merged・closed。head で札を指定。closes：説明で閉じる Issue を書いた）
  hubPull: (env, g) => {
    const h = env.hub(g);
    return !!h && h.pulls.some((p) => (!g.state || p.state === g.state) && (!g.head || p.head === g.head)
      && (!g.closes || /\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\s*:?\s+#\d+/i.test(`${p.title}\n${p.body}`))
      && (!g.method || p.method === g.method));
  },

  // ---------- 7〜9章・終章（段階5） ----------
  // タグ（記念の銘板）がある。re：名前の形、annotated：注釈付き、subject：指している駅のメッセージ、exists: false でない
  tag: ({ repo }, g) => {
    if (!repo) return false;
    const hits = tagList(repo).filter((t) => (g.name ? t.name === g.name : !g.re || new RegExp(g.re).test(t.name))
      && (!g.annotated || t.annotated)
      && (!g.subject || new RegExp(g.subject).test(subject(repo.objects[t.hash].message))));
    return g.exists === false ? !hits.length : hits.length >= (g.min ?? 1);
  },
  // 本社にタグがある
  hubTag: (env, g) => {
    const h = env.hub(g);
    return !!h && hubTags(h).some((t) => (g.name ? t.name === g.name : new RegExp(g.re ?? '.').test(t.name)));
  },
  // 車庫（stash）の数：count（ちょうど）・min・max
  stash: ({ repo }, g) => {
    const n = repo?.stash?.length ?? 0;
    if (!repo) return false;
    if (g.count !== undefined) return n === g.count;
    if (g.max !== undefined) return n <= g.max;
    return n >= (g.min ?? 1);
  },
  // 途中の作業がない（合流・rebase・cherry-pick・bisect のどれの途中でもなく、衝突も残っていない）
  idle: ({ repo }) => !!repo && !repo.mergeHead && !repo.sequencer && !repo.bisect && !Object.keys(repo.conflicts).length,
  // 札からたどれる駅に、合流駅（親が2つ）がない（まっすぐな路線）
  linear: ({ repo }, g) => !!repo && ![...reachable(repo, g.branch)].some((h) => repo.objects[h].parents.length > 1),
  // bisect で見つけた「壊れた最初の駅」のメッセージ
  bisectFound: ({ repo }, g) => {
    const h = repo ? repo.bisect?.found ?? repo.lastBisect?.found : null;
    return !!h && new RegExp(g.re).test(subject(repo.objects[h].message));
  },
  // 追加の作業フォルダ（worktree）がある／ない。branch：そこで乗っている札
  worktree: ({ sb }, g) => {
    const r = sb.repos[home(g.path)];
    if (g.exists === false) return !r;
    return !!r?.linkedTo && (!g.branch || currentBranch(r) === g.branch);
  },
  // 本社の自動の仕事（Actions）：条件に合う記録の、いちばん新しいものの結果
  hubRun: (env, g) => {
    const h = env.hub(g);
    const runs = (h?.runs ?? []).filter((r) => (!g.branch || r.branch === g.branch) && (!g.event || r.event === g.event));
    const last = runs.at(-1);
    return !!last && last.conclusion === (g.conclusion ?? 'success');
  },
  // 本社の Pages が公開されている（branch：そのブランチから。sameAs：公開しているのがその札の先頭）
  hubPages: (env, g) => {
    const h = env.hub(g);
    const p = h?.pages;
    if (g.exists === false) return !!h && !p;
    if (!p || p.status !== 'built') return false;
    if (g.source && p.source !== g.source) return false;
    if (g.branch && p.branch !== g.branch) return false;
    if (g.latest) return p.builtSha === hubBranch(h, g.latest);
    return true;
  },
  // 本社のリリース
  hubRelease: (env, g) => {
    const h = env.hub(g);
    return !!h && (h.releases ?? []).some((r) => (!g.tag || r.tag === g.tag) && !r.draft);
  },
  // 本社の札からたどれるどの駅にも、そのファイルが入っていない（大きなファイルを届けていない）
  hubNeverFile: (env, g) => {
    const h = env.hub(g);
    const tip = h ? hubBranch(h, g.branch ?? hubDefault(h)) : null;
    return !!tip && ![...ancestors(h.repo, tip)].some((x) => g.path in commitFiles(h.repo, x));
  },
  // 模型のテスト（npm test）が、HEAD の駅の中身で通る
  testsPass: ({ repo }) => {
    if (!repo) return false;
    const files = {};
    for (const [p, b] of Object.entries(commitFiles(repo, headCommit(repo)))) files[p] = repo.objects[b].content;
    const r = runModelTests(files);
    return r.ok && r.results.length > 0;
  },
};

export const GOAL_TYPES = ['ran', ...Object.keys(CHECKS)];
