// ============================================================
// 章と事故対応の「目標」の判定（設計書 4.2・4.5・6.3）
// 画面の中の PC（Sandbox）の様子を見て、目標を満たしているかを決める。画面には触らない（npm test で試せる）。
//
// 場面（scene）の準備：
//   setup：何もない PC から、その場面の始まりの様子を作る手順（コマンドの文字列か { write, text }）
//   carry：前の場面から続けて来たとき、プレイヤーの PC にそのまま足す手順（失敗したら setup で作り直す）
//   marks：場面の始まりに覚えておくコミット（{ 名前: "main" } など。目標の markReachable で使う）
//
// 目標（goal）の形：{ type: '…', label: '画面に出す文', …種類ごとの値 }
//   ran の目標は「一度でも打てば満たしたまま」（sticky）。ほかは今の様子で毎回判定する。
// ============================================================

import { Sandbox, PRACTICE_DIR } from '../git/shell.js';
import { resolvePath } from '../git/fs.js';
import {
  computeStatus, worktree, headCommit, currentBranch, resolveRev, ancestors, isAncestor, commitFiles,
  makeIgnore, subject, branchNames,
} from '../git/repo.js';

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
        if (r.code !== 0 && !step.startsWith('git merge')) return { ok: false, step, lines: r.lines };
      } else if (step.write !== undefined) {
        sb.fs.writeDeep(resolvePath(sb.cwd, step.write), step.text ?? '');
      } else if (step.cd !== undefined) {
        sb.cwd = resolvePath(sb.cwd, step.cd);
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
  const env = makeEnv(sb, marks);
  const out = [];
  for (let k = 0; k < goals.length; k++) {
    const g = goals[k];
    if (g.type === 'ran') { out.push(!!sticky[k]); continue; }
    const fn = CHECKS[g.type];
    if (!fn) throw new Error(`目標の種類 ${g.type} がありません`);
    try {
      out.push(!!(await fn(env, g)));
    } catch {
      out.push(false);
    }
  }
  return out;
}

export const allMet = (results) => results.length > 0 && results.every(Boolean);

function makeEnv(sb, marks) {
  const repo = mainRepo(sb);
  let status = null;
  return {
    sb,
    repo,
    marks,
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
};

export const GOAL_TYPES = ['ran', ...Object.keys(CHECKS)];
