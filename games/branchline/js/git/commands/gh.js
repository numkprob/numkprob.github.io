// ============================================================
// gh（GitHub の公式のコマンド。GitHub CLI）の模型（5章）
//
// 模型では、GitHub の画面でボタンを押す操作（リポジトリを作る・Issue を出す・プルリクエストを作る・マージする）を
// gh コマンドで表す。章の説明に、本物の GitHub の画面ではどのボタンかを並べる。
// 本物の gh と細かいところが違うときは「（模型）」と断る。
// ============================================================

import { c } from '../ansi.js';
import { GitError, currentBranch, branchHash, remoteUrl, remoteNames, isAncestor, short, subject } from '../repo.js';
import {
  HUB_USER, PEOPLE, parseHubUrl, hubFor, createHubRepo, hubUrl, hubBranch, hubDefault, findPull, findIssue,
  closingRefs, pullCommits, mergePull, triggerRuns, latestCheck, hubTags, pagesUrl, copyTag,
} from '../hub.js';
import { parseArgs } from './common.js';
import { push } from './remote.js';

const REVIEW_WORD = { APPROVED: '承認（Approved）', CHANGES_REQUESTED: '直してほしい（Changes requested）', COMMENTED: 'コメント' };

/** 今いるリポジトリの本社（origin）。なければ本物の gh に近い言葉で断る */
function currentHub(ctx) {
  const repo = ctx.repo;
  if (!repo) throw new GitError('failed to run git: fatal: not a git repository (or any of the parent directories): .git', 1);
  const names = remoteNames(repo);
  const name = names.includes('origin') ? 'origin' : names[0];
  const url = name ? remoteUrl(repo, name) : null;
  if (!url || !parseHubUrl(url)) throw new GitError('none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`', 1);
  const h = hubFor(ctx.sb, url);
  if (!h) throw new GitError(`GraphQL: Could not resolve to a Repository with the name '${parseHubUrl(url).owner}/${parseHubUrl(url).name}'. (repository)`, 1);
  return h;
}

const who = (login) => PEOPLE[login]?.login ?? login;

export async function gh(ctx, args) {
  const [area, sub, ...rest] = args;
  if (!area || area === 'help' || area === '--help') {
    helpLines().forEach((l) => ctx.out(l));
    return 0;
  }
  if (area === 'repo') return repoCmd(ctx, sub, rest);
  if (area === 'issue') return issueCmd(ctx, sub, rest);
  if (area === 'pr') return prCmd(ctx, sub, rest);
  if (area === 'run') return runCmd(ctx, sub, rest);
  if (area === 'workflow') return workflowCmd(ctx, sub, rest);
  if (area === 'release') return releaseCmd(ctx, sub, rest);
  if (area === 'api') return apiCmd(ctx, [sub, ...rest].filter((x) => x !== undefined));
  if (area === 'auth') {
    ctx.out('github.com');
    ctx.out(`  ✓ Logged in to github.com account ${HUB_USER}（模型。本物のログインはしていません）`);
    return 0;
  }
  throw new GitError(`unknown command "${area}" for "gh"`, 1);
}

// ------------------------------------------------------------
// gh repo create / view
// ------------------------------------------------------------
async function repoCmd(ctx, sub, args) {
  const { opts, rest } = parseArgs(args, {
    public: 'flag', private: 'flag', d: 'value', description: 'value',
    s: 'value', source: 'value', r: 'value', remote: 'value', push: 'flag', 'default-branch': 'value',
  });
  if (sub === 'create') {
    const name = rest[0];
    if (!name) throw new GitError('（模型）gh repo create のあとに名前を書いてください。例：gh repo create practice --public', 1);
    if (!opts.public && !opts.private) throw new GitError('（模型）公開か非公開かを決めてください：--public（誰でも見られる）か --private（自分だけ）。本物の gh は、ここで質問してきます。', 1);
    const [owner, repoName] = name.includes('/') ? name.split('/') : [HUB_USER, name];
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(repoName ?? '')) throw new GitError(`（模型）リポジトリの名前に使えるのは、英数字と . _ - だけです：${name}`, 1);
    if (owner.toLowerCase() !== HUB_USER) throw new GitError(`GraphQL: ${HUB_USER} cannot create a repository for ${owner}. (createRepository)`, 1);
    const source = opts.s ?? opts.source;
    const remoteName = opts.r ?? opts.remote ?? 'origin';
    let repo = null;
    if (source !== undefined) {
      // 今あるリポジトリから作る（--source .）。手元に origin を登録し、--push なら届ける
      if (source !== '.') throw new GitError('（模型）--source には . （今いるリポジトリ）だけが使えます。', 1);
      repo = ctx.repo;
      if (!repo) throw new GitError(`current directory is not a git repository. Run \`git -C "." init\` to initialize it`, 1);
      if (repo.config[`remote.${remoteName}.url`]) throw new GitError(`Unable to add remote "${remoteName}"`, 1);
    } else if (opts.push) {
      throw new GitError('`--push` enabled but no `--source` specified', 1);
    }
    const h = createHubRepo(ctx.sb, repoName, { visibility: opts.private ? 'private' : 'public' });
    if (!h) throw new GitError(`GraphQL: Name already exists on this account (createRepository)`, 1);
    ctx.out(`${c.green('✓')} Created repository ${HUB_USER}/${repoName} on GitHub`);
    ctx.out(`  ${hubUrl(h)}`);
    if (repo) {
      repo.config[`remote.${remoteName}.url`] = `${hubUrl(h)}.git`;
      repo.config[`remote.${remoteName}.fetch`] = `+refs/heads/*:refs/remotes/${remoteName}/*`;
      ctx.out(`${c.green('✓')} Added remote ${hubUrl(h)}.git`);
      if (opts.push) {
        const branch = currentBranch(repo);
        if (!branch) throw new GitError('（模型）札に乗ってから --push してください（git switch main）。', 1);
        const code = await push(ctx, ['-u', remoteName, branch]);
        if (code !== 0) return code;
        ctx.out(`${c.green('✓')} Pushed commits to ${hubUrl(h)}.git`);
      }
    }
    return 0;
  }
  if (sub === 'edit') {
    // GitHub の画面の Settings → Default branch
    const h = currentHub(ctx);
    const def = opts['default-branch'];
    if (!def) throw new GitError('（模型）gh repo edit は --default-branch 札の名前 だけが使えます（Settings → Default branch）。', 1);
    if (!hubBranch(h, def)) throw new GitError(`GraphQL: Could not set default branch: ${def} does not exist. Push it first (git push -u origin ${def}).`, 1);
    h.repo.head = `ref: refs/heads/${def}`;
    ctx.out(`${c.green('✓')} Edited repository ${h.owner}/${h.name}（既定のブランチ：${def}）`);
    return 0;
  }
  if (sub === 'view' || !sub) {
    const h = currentHub(ctx);
    ctx.out(c.bold(`${h.owner}/${h.name}`));
    ctx.out(`公開：${h.visibility === 'public' ? 'Public（誰でも見られる）' : 'Private（自分と招いた人だけ）'}`);
    ctx.out(`既定のブランチ：${hubDefault(h)}${h.protected.length ? `（保護：${h.protected.join('、')}）` : ''}`);
    ctx.out(`Issue：開いている ${h.issues.filter((i) => i.state === 'open').length} 件／プルリクエスト：開いている ${h.pulls.filter((p) => p.state === 'open').length} 件`);
    if (h.pages) ctx.out(`Pages：${pagesUrl(h)}（${h.pages.status === 'built' ? '公開中' : '準備中'}）`);
    if (h.releases?.length) ctx.out(`リリース：${h.releases.map((r) => r.tag).join('、')}`);
    ctx.out(c.dim(hubUrl(h)));
    return 0;
  }
  throw new GitError(`unknown command "${sub}" for "gh repo"`, 1);
}

// ------------------------------------------------------------
// gh issue create / list / view / close
// ------------------------------------------------------------
async function issueCmd(ctx, sub, args) {
  const h = currentHub(ctx);
  const { opts, rest } = parseArgs(args, { t: 'value', title: 'value', b: 'value', body: 'value', s: 'value', state: 'value' });
  if (sub === 'create') {
    const title = opts.t ?? opts.title;
    if (!title) throw new GitError('（模型）--title "題名" を付けてください。本物の gh は、ここで質問してきます。', 1);
    const issue = { number: h.next++, title, body: opts.b ?? opts.body ?? '', state: 'open', author: HUB_USER };
    h.issues.push(issue);
    ctx.out('');
    ctx.out(`Creating issue in ${h.owner}/${h.name}`);
    ctx.out('');
    ctx.out(`${hubUrl(h)}/issues/${issue.number}`);
    return 0;
  }
  if (sub === 'list' || !sub) {
    const state = opts.s ?? opts.state ?? 'open';
    const list = h.issues.filter((i) => state === 'all' || i.state === state).sort((a, b) => b.number - a.number);
    if (!list.length) { ctx.out(`no ${state === 'all' ? '' : `${state} `}issues match your search in ${h.owner}/${h.name}`); return 0; }
    ctx.out('');
    ctx.out(`Showing ${list.length} of ${list.length} ${state === 'all' ? '' : `${state} `}issue${list.length > 1 ? 's' : ''} in ${h.owner}/${h.name}`);
    ctx.out('');
    for (const i of list) ctx.out(`${c.green(`#${i.number}`)}  ${i.state === 'open' ? 'OPEN  ' : 'CLOSED'}  ${i.title}`);
    return 0;
  }
  const issue = findIssue(h, String(rest[0] ?? '').replace(/^#/, ''));
  if (!issue) throw new GitError(`GraphQL: Could not resolve to an issue or pull request with the number of ${rest[0]}. (repository.issue)`, 1);
  if (sub === 'view') {
    ctx.out(c.bold(`${issue.title} ${h.owner}/${h.name}#${issue.number}`));
    ctx.out(`${issue.state === 'open' ? c.green('Open') : c.dim('Closed')} • ${issue.author} opened${issue.closedBy ? ` • #${issue.closedBy} のマージで閉じた` : ''}`);
    ctx.out('');
    ctx.out(issue.body || c.dim('（説明なし）'));
    return 0;
  }
  if (sub === 'close') {
    if (issue.state === 'closed') { ctx.out(`! Issue ${h.owner}/${h.name}#${issue.number} (${issue.title}) is already closed`); return 0; }
    issue.state = 'closed';
    ctx.out(`${c.green('✓')} Closed issue ${h.owner}/${h.name}#${issue.number} (${issue.title})`);
    return 0;
  }
  if (sub === 'reopen') {
    issue.state = 'open';
    ctx.out(`${c.green('✓')} Reopened issue ${h.owner}/${h.name}#${issue.number} (${issue.title})`);
    return 0;
  }
  throw new GitError(`unknown command "${sub}" for "gh issue"`, 1);
}

// ------------------------------------------------------------
// gh pr create / list / view / review / merge / close
// ------------------------------------------------------------
async function prCmd(ctx, sub, args) {
  const h = currentHub(ctx);
  const { opts, rest } = parseArgs(args, {
    t: 'value', title: 'value', b: 'value', body: 'value', B: 'value', base: 'value', H: 'value', head: 'value',
    s: 'value', state: 'value',
    approve: 'flag', a: 'flag', 'request-changes': 'flag', r: 'flag', comment: 'flag', c: 'flag',
    merge: 'flag', m: 'flag', squash: 'flag', rebase: 'flag', 'delete-branch': 'flag', d: 'flag',
  });

  if (sub === 'create') {
    const repo = ctx.repo;
    const head = opts.H ?? opts.head ?? currentBranch(repo);
    const base = opts.B ?? opts.base ?? hubDefault(h);
    const title = opts.t ?? opts.title;
    if (!head) throw new GitError('could not determine the current branch: not on any branch', 1);
    if (!title) throw new GitError('（模型）--title "題名" と --body "説明" を付けてください。本物の gh は、ここで質問してきます。', 1);
    const remoteHead = hubBranch(h, head);
    if (!remoteHead) {
      throw new GitError([
        'aborted: you must first push the current branch to a remote, or use the --head flag',
        `（模型）先に git push -u origin ${head} で、札を本社に届けてください。`,
      ], 1);
    }
    const local = branchHash(repo, head);
    if (local && local !== remoteHead && !isAncestor(repo, local, remoteHead)) {
      ctx.err(`Warning: ${head} の手元の駅がまだ本社に届いていません（git push で届けると、申請書にも入ります）`);
    }
    if (!hubBranch(h, base)) throw new GitError(`GraphQL: Base ref must be a branch (createPullRequest)`, 1);
    if (isAncestor(h.repo, remoteHead, hubBranch(h, base))) {
      throw new GitError(`pull request create failed: GraphQL: No commits between ${base} and ${head} (createPullRequest)`, 1);
    }
    const dup = h.pulls.find((p) => p.state === 'open' && p.head === head && p.base === base);
    if (dup) throw new GitError([`a pull request for branch "${head}" into branch "${base}" already exists:`, `${hubUrl(h)}/pull/${dup.number}`], 1);
    const pr = { number: h.next++, title, body: opts.b ?? opts.body ?? '', head, base, state: 'open', author: HUB_USER, reviews: [] };
    h.pulls.push(pr);
    ctx.out('');
    ctx.out(`Creating pull request for ${head} into ${base} in ${h.owner}/${h.name}`);
    ctx.out('');
    ctx.out(`${hubUrl(h)}/pull/${pr.number}`);
    const runs = triggerRuns(ctx.sb, h, { event: 'pull_request', branch: head, sha: remoteHead, title, pr });
    for (const r of runs) ctx.err(`（模型）申請書の確認（Actions）が走りました：${r.conclusion === 'success' ? '✓' : 'X'} ${r.workflow} → gh pr checks で見られます`);
    return 0;
  }

  if (sub === 'list' || !sub) {
    const state = opts.s ?? opts.state ?? 'open';
    const list = h.pulls.filter((p) => state === 'all' || p.state === state).sort((a, b) => b.number - a.number);
    if (!list.length) { ctx.out(`no ${state === 'all' ? '' : `${state} `}pull requests match your search in ${h.owner}/${h.name}`); return 0; }
    ctx.out('');
    ctx.out(`Showing ${list.length} of ${list.length} ${state === 'all' ? '' : `${state} `}pull request${list.length > 1 ? 's' : ''} in ${h.owner}/${h.name}`);
    ctx.out('');
    for (const p of list) ctx.out(`${c.green(`#${p.number}`)}  ${p.title}  ${c.cyan(p.head)}  ${p.state.toUpperCase()}`);
    return 0;
  }

  const pr = findPull(h, String(rest[0] ?? '').replace(/^#/, ''))
    ?? (rest[0] ? null : h.pulls.find((p) => p.state === 'open' && p.head === currentBranch(ctx.repo)));
  if (!pr) {
    if (!rest[0]) throw new GitError(`no pull requests found for branch "${currentBranch(ctx.repo)}"`, 1);
    throw new GitError(`GraphQL: Could not resolve to a PullRequest with the number of ${rest[0]}. (repository.pullRequest)`, 1);
  }

  if (sub === 'view') {
    const commits = pullCommits(h, pr);
    const state = { open: c.green('Open'), merged: c.magenta('Merged'), closed: c.red('Closed') }[pr.state];
    ctx.out(c.bold(`${pr.title} #${pr.number}`));
    ctx.out(`${state} • ${pr.author} wants to merge ${commits.length} commit${commits.length === 1 ? '' : 's'} into ${pr.base} from ${pr.head}`);
    ctx.out('');
    ctx.out(pr.body || c.dim('（説明なし）'));
    const refs = closingRefs(`${pr.title}\n${pr.body}`);
    if (refs.length) ctx.out(c.dim(`マージすると閉じる Issue：${refs.map((n) => `#${n}`).join('、')}`));
    ctx.out('');
    for (const x of commits) ctx.out(`  ${c.yellow(short(x))} ${subject(h.repo.objects[x].message)}`);
    const check = latestCheck(h, pr);
    if (check) ctx.out(check === 'success' ? c.green('✓ 確認（Actions）：すべて通った') : c.red('X 確認（Actions）：失敗がある（gh pr checks）'));
    if (pr.reviews.length) {
      ctx.out('');
      ctx.out(c.bold('レビュー'));
      for (const r of pr.reviews) ctx.out(`  ${who(r.by)}：${REVIEW_WORD[r.state]}${r.body ? `「${r.body}」` : ''}`);
    }
    if (pr.state === 'open') {
      ctx.out('');
      ctx.out(c.dim(`${hubUrl(h)}/pull/${pr.number}`));
    }
    return 0;
  }

  if (sub === 'checks') {
    const sha = pr.state === 'merged' ? pr.headSha : hubBranch(h, pr.head);
    const runs = (h.runs ?? []).filter((r) => r.sha === sha && (r.pr === pr.number || r.event === 'push'));
    if (!runs.length) {
      ctx.out(`no checks reported on the '${pr.head}' branch`);
      ctx.out(c.dim('（模型）.github/workflows/ にワークフローがないと、確認は走りません。'));
      return 1;
    }
    const fail = runs.filter((r) => r.conclusion === 'failure').length;
    ctx.out(fail ? 'Some checks were not successful' : 'All checks were successful');
    ctx.out(`${fail} failing, ${runs.length - fail} successful, 0 skipped, and 0 pending checks`);
    ctx.out('');
    for (const r of runs) ctx.out(`${r.conclusion === 'success' ? c.green('✓') : c.red('X')}  ${r.workflow} (${r.event})  ${hubUrl(h)}/actions/runs/${r.id}`);
    return fail ? 1 : 0;
  }

  if (sub === 'review') {
    const body = opts.b ?? opts.body ?? '';
    let state = 'COMMENTED';
    if (opts.approve || opts.a) state = 'APPROVED';
    else if (opts['request-changes'] || opts.r) state = 'CHANGES_REQUESTED';
    else if (!(opts.comment || opts.c)) throw new GitError('（模型）--approve・--request-changes・--comment のどれかを付けてください。', 1);
    if (pr.author === HUB_USER && state !== 'COMMENTED') {
      const word = state === 'APPROVED' ? 'approve' : 'request changes on';
      throw new GitError([
        `failed to create review: GraphQL: Review Can not ${word} your own pull request (addPullRequestReview)`,
        '（模型）自分の申請書は、自分では承認できません。承認するのは、ほかの人（レビューする人）です。',
      ], 1);
    }
    if (state === 'COMMENTED' && !body) throw new GitError('（模型）--comment には --body "コメント" も付けてください。', 1);
    pr.reviews.push({ by: HUB_USER, state, body });
    ctx.out(`${c.green('✓')} Reviewed pull request ${h.owner}/${h.name}#${pr.number}`);
    return 0;
  }

  if (sub === 'merge') {
    if (pr.state !== 'open') throw new GitError(`! Pull request ${h.owner}/${h.name}#${pr.number} (${pr.title}) was already ${pr.state}`, 1);
    let method = null;
    if (opts.merge || opts.m) method = 'merge';
    else if (opts.squash) method = 'squash';
    else if (opts.rebase) throw new GitError('（模型）申請書の --rebase（Rebase and merge）は扱いません。--merge か --squash を使ってください。', 1);
    if (!method) throw new GitError('（模型）マージのしかたを決めてください：--merge（合流駅を建てる）か --squash（1つの駅にまとめる）。本物の gh は、ここで質問してきます。', 1);
    const changes = pr.reviews.filter((r) => r.state === 'CHANGES_REQUESTED');
    const lastBy = {};
    for (const r of pr.reviews) lastBy[r.by] = r.state;
    if (Object.values(lastBy).includes('CHANGES_REQUESTED') && changes.length) {
      ctx.err('（模型）注意：「直してほしい」のレビューが残っています。直して push し、もう一度見てもらってからマージするのが作法です。');
    }
    if (h.protected.includes(pr.base) && latestCheck(h, pr) === 'failure') {
      throw new GitError([
        `X Pull request ${h.owner}/${h.name}#${pr.number} is not mergeable: the base branch policy prohibits the merge.`,
        '（模型）保護された本線には、確認（Actions）が失敗している申請書はつなげません。直して push し、gh pr checks で ✓ を確かめてから。',
      ], 1);
    }
    const r = await mergePull(ctx.sb, h, pr, { method });
    if (!r.ok) {
      if (r.reason === 'conflict') {
        throw new GitError([
          `X Pull request ${h.owner}/${h.name}#${pr.number} is not mergeable: the merge commit cannot be cleanly created.`,
          `  衝突しているファイル：${r.conflicts.join('、')}`,
          '（模型）手元で main を取り込んで衝突を解き、push してからマージします：',
          `  git switch ${pr.head}  →  git pull origin ${pr.base}  →  （衝突を解いて）git add・git commit  →  git push`,
        ], 1);
      }
      if (r.reason === 'no-commits') throw new GitError(`X Pull request ${h.owner}/${h.name}#${pr.number} has no commits to merge`, 1);
      throw new GitError(`X Pull request ${h.owner}/${h.name}#${pr.number} could not be merged (${r.reason})`, 1);
    }
    ctx.out(`${c.green('✓')} ${method === 'squash' ? 'Squashed and merged' : 'Merged'} pull request ${h.owner}/${h.name}#${pr.number} (${pr.title})`);
    for (const n of r.closed) ctx.out(`${c.green('✓')} Closed issue ${h.owner}/${h.name}#${n}（説明の「Closes #${n}」で閉じた）`);
    if (opts['delete-branch'] || opts.d) {
      delete h.repo.refs[`refs/heads/${pr.head}`];
      ctx.out(`${c.green('✓')} Deleted remote branch ${pr.head}`);
      ctx.out(c.dim(`（模型）本社の札だけを消しました（GitHub の画面の「Delete branch」と同じ）。本物の gh は手元の札も片付けます。手元では git switch ${pr.base} → git pull → git branch -d ${pr.head}。`));
    }
    return 0;
  }

  if (sub === 'close') {
    if (pr.state !== 'open') throw new GitError(`! Pull request ${h.owner}/${h.name}#${pr.number} (${pr.title}) is already ${pr.state}`, 1);
    pr.state = 'closed';
    ctx.out(`${c.red('✓')} Closed pull request ${h.owner}/${h.name}#${pr.number} (${pr.title})`);
    return 0;
  }

  throw new GitError(`unknown command "${sub}" for "gh pr"`, 1);
}

function helpLines() {
  return [
    c.bold('gh（GitHub の公式のコマンド）の模型'),
    '模型では、GitHub の画面のボタンの代わりに使います。',
    '',
    '  gh repo create 名前 --public       本社に新しい路線網を作る（New repository）',
    '  gh repo create 名前 --private --source . --push   今のリポジトリから本社を作って届ける',
    '  gh repo edit --default-branch main 本社の既定のブランチを変える（Settings → Default branch）',
    '  gh repo view                       本社の様子',
    '  gh issue create --title "…" --body "…"   Issue（困りごと・やること）を出す',
    '  gh issue list / view 番号 / close 番号',
    '  gh pr create --title "…" --body "…"      申請書（プルリクエスト）を出す',
    '  gh pr list / view 番号',
    '  gh pr review 番号 --approve / --request-changes / --comment --body "…"',
    '  gh pr merge 番号 --merge [--delete-branch]   申請書をマージする（Merge pull request）',
    '  gh pr checks [番号]                申請書の自動の確認（Actions）の結果',
    '  gh run list / view 番号            自動の仕事（Actions）の記録',
    '  gh release create v1.0 --notes "…"  リリースを作る（Releases → Draft a new release）',
    '  gh api -X POST repos/{owner}/{repo}/pages -f "source[branch]=main" -f "source[path]=/"',
    '                                     Pages を始める（Settings → Pages → Branch: main → Save）',
    '  gh api repos/{owner}/{repo}/pages  Pages の様子',
  ];
}

// ------------------------------------------------------------
// gh run / gh workflow：自動の仕事（GitHub Actions）の記録（8章、段階5）
// 模型では、push や申請書のたびにその場で走り、すぐ終わる。
// ------------------------------------------------------------
const MARK = { success: () => c.green('✓'), failure: () => c.red('X') };

async function runCmd(ctx, sub, args) {
  const h = currentHub(ctx);
  const { opts, rest } = parseArgs(args, { L: 'value', limit: 'value', b: 'value', branch: 'value', w: 'value', workflow: 'value', 'log-failed': 'flag', log: 'flag' });
  const runs = [...(h.runs ?? [])].reverse();
  if (sub === 'list' || !sub) {
    const limit = Number(opts.L ?? opts.limit ?? 20);
    const branch = opts.b ?? opts.branch;
    const wf = opts.w ?? opts.workflow;
    const list = runs.filter((r) => (!branch || r.branch === branch) && (!wf || r.workflow === wf || r.file.endsWith(wf))).slice(0, limit);
    if (!list.length) {
      ctx.out('no runs found');
      ctx.out(c.dim('（模型）.github/workflows/ にワークフロー（.yml）を置いて push すると、走ります。'));
      return 0;
    }
    ctx.out(['STATUS', 'TITLE', 'WORKFLOW', 'BRANCH', 'EVENT', 'ID'].join('  '));
    for (const r of list) ctx.out(`${MARK[r.conclusion]()}       ${r.title}  ${r.workflow}  ${r.branch}  ${r.event}  ${r.id}`);
    return 0;
  }
  if (sub === 'view' || sub === 'watch') {
    const r = rest[0] ? (h.runs ?? []).find((x) => String(x.id) === String(rest[0])) : runs[0];
    if (!r) throw new GitError(rest[0] ? `could not find any workflow run with ID ${rest[0]}` : 'no runs found', 1);
    ctx.out(`${MARK[r.conclusion]()} ${r.branch} ${r.workflow} · ${r.id}`);
    ctx.out(`Triggered via ${r.event}（駅 ${short(r.sha)}「${r.title}」）`);
    ctx.out('');
    ctx.out(c.bold('JOBS'));
    if (r.tests) {
      ctx.out(`${MARK[r.conclusion]()} test（npm test：通った ${r.tests.pass}・失敗 ${r.tests.fail}）`);
      if (r.tests.error === 'no-package') ctx.out(c.red('  npm error Could not read package.json'));
      if (r.tests.error === 'no-script') ctx.out(c.red('  npm error Missing script: "test"'));
      for (const f of r.tests.failed) ctx.out(c.red(`  ✖ ${f}`));
    } else ctx.out(`${MARK[r.conclusion]()} build`);
    if (r.pages) ctx.out(`${MARK[r.conclusion]()} deploy（Pages に載せる）`);
    if (r.conclusion === 'failure') {
      ctx.out('');
      ctx.out(c.dim('（模型）手元で npm test を走らせ、同じ失敗が出るか確かめてから直します。'));
    }
    ctx.out('');
    ctx.out(c.dim(`${hubUrl(h)}/actions/runs/${r.id}`));
    return r.conclusion === 'success' ? 0 : 1;
  }
  throw new GitError(`unknown command "${sub}" for "gh run"`, 1);
}

async function workflowCmd(ctx, sub) {
  const h = currentHub(ctx);
  if (sub && sub !== 'list') throw new GitError(`（模型）gh workflow は list だけを扱います。`, 1);
  const names = [...new Map((h.runs ?? []).map((r) => [r.file, r.workflow])).entries()];
  if (!names.length) { ctx.out('no workflows found'); return 0; }
  for (const [file, name] of names) ctx.out(`${name}  active  ${file}`);
  return 0;
}

// ------------------------------------------------------------
// gh release：リリース（公開した版。タグに説明と配るファイルを付けたもの）
// ------------------------------------------------------------
async function releaseCmd(ctx, sub, args) {
  const h = currentHub(ctx);
  h.releases ??= [];
  const { opts, rest } = parseArgs(args, { t: 'value', title: 'value', n: 'value', notes: 'value', target: 'value', 'generate-notes': 'flag', draft: 'flag', d: 'flag', latest: 'flag' });
  if (sub === 'create') {
    const tagName = rest[0];
    if (!tagName) throw new GitError('（模型）gh release create のあとにタグの名前を書いてください。例：gh release create v1.0 --notes "最初の公開"', 1);
    if (h.releases.some((r) => r.tag === tagName)) throw new GitError(`a release with the same tag name already exists: ${tagName}`, 1);
    let tagged = hubTags(h).find((t) => t.name === tagName);
    if (!tagged) {
      // タグが本社になければ、手元の同じ名前のタグを届けるか、target（既定のブランチ）の先頭に作る
      const local = ctx.repo?.refs[`refs/tags/${tagName}`];
      if (local) {
        ctx.err(`（模型）手元のタグ ${tagName} が本社にありません。先に git push origin ${tagName} で届けます。`);
        throw new GitError(`tag ${tagName} exists locally but has not been pushed to ${h.owner}/${h.name}, please push it before continuing`, 1);
      }
      const branch = opts.target ?? hubDefault(h);
      const sha = hubBranch(h, branch);
      if (!sha) throw new GitError(`（模型）本社に ${branch} の札がありません。`, 1);
      h.repo.refs[`refs/tags/${tagName}`] = sha;
      tagged = { name: tagName, hash: sha };
    }
    const notes = opts.n ?? opts.notes ?? (opts['generate-notes'] ? `## What's Changed\n${subject(h.repo.objects[tagged.hash].message)}` : '');
    if (!notes && !opts['generate-notes']) throw new GitError('（模型）--notes "説明" か --generate-notes を付けてください。本物の gh は、ここで質問してきます。', 1);
    h.releases.push({ tag: tagName, title: opts.t ?? opts.title ?? tagName, notes, sha: tagged.hash, draft: !!(opts.draft || opts.d) });
    ctx.out(`${hubUrl(h)}/releases/tag/${tagName}`);
    return 0;
  }
  if (sub === 'list' || !sub) {
    if (!h.releases.length) { ctx.out('no releases found'); return 0; }
    const latest = h.releases.filter((r) => !r.draft).at(-1);
    for (const r of [...h.releases].reverse()) ctx.out(`${r.title}  ${r === latest ? 'Latest' : r.draft ? 'Draft' : ''}  ${r.tag}`);
    return 0;
  }
  if (sub === 'view') {
    const r = rest[0] ? h.releases.find((x) => x.tag === rest[0]) : h.releases.filter((x) => !x.draft).at(-1);
    if (!r) throw new GitError('release not found', 1);
    ctx.out(c.bold(r.title));
    ctx.out(`${r.tag}（駅 ${short(r.sha)}）`);
    ctx.out('');
    ctx.out(r.notes);
    ctx.out('');
    ctx.out(c.dim(`${hubUrl(h)}/releases/tag/${r.tag}`));
    return 0;
  }
  throw new GitError(`unknown command "${sub}" for "gh release"`, 1);
}

// ------------------------------------------------------------
// gh api：GitHub の窓口（API）を直接呼ぶ。模型では Pages とリポジトリの情報だけを扱う
//   gh api repos/{owner}/{repo}/pages                                    … Pages の様子
//   gh api -X POST repos/{owner}/{repo}/pages -f "source[branch]=main" -f "source[path]=/"   … ブランチから公開
//   gh api -X POST repos/{owner}/{repo}/pages -f build_type=workflow     … Actions で公開
//   gh api -X DELETE repos/{owner}/{repo}/pages                          … 公開をやめる
// ------------------------------------------------------------
async function apiCmd(ctx, args) {
  const { opts, rest } = parseArgs(args, { X: 'value', method: 'value', f: 'list', F: 'list', field: 'list', 'raw-field': 'list', jq: 'value', q: 'value' });
  const method = (opts.X ?? opts.method ?? ((opts.f || opts.F) ? 'POST' : 'GET')).toUpperCase();
  const h = currentHub(ctx);
  const path = (rest[0] ?? '').replace(/^\//, '').replace('{owner}', h.owner).replace('{repo}', h.name);
  const fields = {};
  for (const kv of [...(opts.f ?? []), ...(opts.F ?? []), ...(opts.field ?? []), ...(opts['raw-field'] ?? [])]) {
    const i = kv.indexOf('=');
    if (i > 0) fields[kv.slice(0, i)] = kv.slice(i + 1);
  }
  const base = `repos/${h.owner}/${h.name}`;
  const json = (o) => JSON.stringify(o, null, 2).split('\n').forEach((l) => ctx.out(l));
  if (path.toLowerCase() === base.toLowerCase() && method === 'GET') {
    json({ full_name: `${h.owner}/${h.name}`, private: h.visibility !== 'public', visibility: h.visibility, default_branch: hubDefault(h), has_pages: !!h.pages, html_url: hubUrl(h) });
    return 0;
  }
  if (path.toLowerCase() !== `${base}/pages`.toLowerCase()) {
    throw new GitError(['（模型）gh api は、Pages（repos/{owner}/{repo}/pages）とリポジトリの情報（repos/{owner}/{repo}）だけを扱います。'], 1);
  }
  const pagesJson = () => ({
    url: `https://api.github.com/${base}/pages`,
    status: h.pages.status,
    html_url: pagesUrl(h),
    build_type: h.pages.source === 'actions' ? 'workflow' : 'legacy',
    source: h.pages.source === 'branch' ? { branch: h.pages.branch, path: h.pages.path } : undefined,
    https_enforced: true,
  });
  if (method === 'GET') {
    if (!h.pages) throw new GitError(['{"message":"Not Found","documentation_url":"https://docs.github.com/rest/pages/pages#get-a-apiname-pages-site","status":"404"}', 'gh: Not Found (HTTP 404)'], 1);
    json(pagesJson());
    return 0;
  }
  if (method === 'DELETE') {
    if (!h.pages) throw new GitError('gh: Not Found (HTTP 404)', 1);
    h.pages = null;
    return 0;
  }
  if (method === 'POST' || method === 'PUT') {
    if (h.visibility !== 'public') {
      throw new GitError([
        '{"message":"Your current plan does not support GitHub Pages for this repository.","status":"422"}',
        'gh: Your current plan does not support GitHub Pages for this repository. (HTTP 422)',
        '（模型）無料の GitHub では、Pages は公開（public）のリポジトリだけで使えます。',
      ], 1);
    }
    if (method === 'POST' && h.pages) throw new GitError(['{"message":"GitHub Pages is already enabled.","status":"409"}', 'gh: GitHub Pages is already enabled. (HTTP 409)'], 1);
    if (fields.build_type === 'workflow') {
      h.pages = { source: 'actions', branch: null, path: null, status: null, builtSha: null };
    } else {
      const branch = fields['source[branch]'] ?? hubDefault(h);
      const p = fields['source[path]'] ?? '/';
      if (!hubBranch(h, branch)) throw new GitError(`gh: The ${branch} branch must exist before GitHub Pages can be built. (HTTP 422)`, 1);
      if (p !== '/' && p !== '/docs') throw new GitError('gh: Invalid request. source.path must be "/" or "/docs". (HTTP 422)', 1);
      h.pages = { source: 'branch', branch, path: p, status: 'built', builtSha: hubBranch(h, branch) };
    }
    json(pagesJson());
    return 0;
  }
  throw new GitError(`gh: Not Found (HTTP 404)`, 1);
}

export { copyTag };
