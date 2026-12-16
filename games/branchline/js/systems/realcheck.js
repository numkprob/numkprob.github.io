// ============================================================
// 実地ミッションの判定：自分の PC で打ったコマンドの出力を貼ってもらい、読み取って判定する（設計書 4.4）
// 画面には触らない（npm test で試せる）。
//
// 安全の決まり（設計書 4.8）：
//   - 鍵・トークンらしい文字列が入っていたら、判定もせず、保存もせずに警告する。
//   - 貼った文字そのものはセーブしない。残すのは判定の結果（合格したか・点検の結果の要点）だけ。
//     （git config の出力にはメールアドレスが入るため）
// ============================================================

/** 鍵・トークンらしい文字列の見分け方 */
const SECRET_PATTERNS = [
  { re: /\bgh[pousr]_[A-Za-z0-9]{20,}/, name: 'GitHub のトークン（ghp_・gho_ など）' },
  { re: /\bgithub_pat_[A-Za-z0-9_]{20,}/, name: 'GitHub のトークン（github_pat_）' },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, name: '秘密鍵（-----BEGIN … PRIVATE KEY-----）' },
  { re: /-----BEGIN [A-Z ]+-----/, name: '鍵や証明書（-----BEGIN …-----）' },
  { re: /\bglpat-[A-Za-z0-9_-]{20,}/, name: 'GitLab のトークン' },
  { re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/, name: 'Slack のトークン' },
  { re: /\bAKIA[0-9A-Z]{16}\b/, name: 'AWS の鍵' },
  { re: /\bsk-[A-Za-z0-9_-]{20,}/, name: 'API の鍵（sk-）' },
  { re: /\b(?:password|passwd|token|secret)\s*[=:]\s*\S{6,}/i, name: 'パスワードや合言葉らしい行' },
  { re: /https?:\/\/[^/\s:@]+:[^/\s@]+@/, name: 'URL に埋め込まれたパスワード' },
];

/**
 * 鍵らしい文字列を探す。見つかった種類の名前の一覧を返す（中身は返さない）
 * @returns {string[]}
 */
export function detectSecrets(text) {
  const found = [];
  for (const p of SECRET_PATTERNS) {
    if (p.re.test(text) && !found.includes(p.name)) found.push(p.name);
  }
  // 「鍵や証明書」は「秘密鍵」と重なるので、秘密鍵があれば片方だけにする
  if (found.includes(SECRET_PATTERNS[2].name)) return found.filter((n) => n !== SECRET_PATTERNS[3].name);
  return found;
}

/** 貼った文字を行に分ける（Windows の改行・色の印・前後の空白を取る） */
export function cleanLines(text) {
  return String(text ?? '')
    .replace(/\x1b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim());
}

/** プロンプトの行（$ git log … や PS C:\…> git log …）かどうか */
const isPromptLine = (l) => /^\s*(\$|PS [^>]*>|[^\s]*[>$#]\s*git\s)/.test(l);

// ------------------------------------------------------------
// git config --global --list（0章）
// ------------------------------------------------------------

/** "user.name=…" の行を読んで { キー: 値 } にする（--show-origin の "file:…<TAB>" にも対応） */
export function parseConfigList(text) {
  const out = {};
  for (let line of cleanLines(text)) {
    if (isPromptLine(line)) continue;
    line = line.replace(/^(file|command line|blob|standard input):[^\t]*\t/, '');
    const m = line.match(/^\s*([A-Za-z][A-Za-z0-9-]*(?:\.[^=\s]+)*\.[A-Za-z][A-Za-z0-9-]*)=(.*)$/);
    if (!m) continue;
    out[normalizeKey(m[1])] = m[2].trim();
  }
  return out;
}

function normalizeKey(key) {
  const parts = key.split('.');
  return [parts[0].toLowerCase(), ...parts.slice(1, -1), parts[parts.length - 1].toLowerCase()].join('.');
}

/** GitHub の公開用メール（ID+名前@users.noreply.github.com か 名前@users.noreply.github.com） */
export const isNoreplyEmail = (email) => /^[^@\s]+@users\.noreply\.github\.com$/i.test(email ?? '');

/**
 * 0章：設定の点検。
 * 合格：名前・メール・既定のブランチ名が設定されている（点検できる状態になっている）。
 * 公開用メールでない・既定のブランチ名が main でない、は「直すとよいこと」として出す（不合格にはしない）。
 */
export function checkConfig(text) {
  const cfg = parseConfigList(text);
  const items = [];
  const name = cfg['user.name'];
  const email = cfg['user.email'];
  const branch = cfg['init.defaultbranch'];
  items.push(name
    ? { level: 'ok', text: '名前（user.name）が設定されています。' }
    : { level: 'ng', text: '名前（user.name）がありません。', fix: 'git config --global user.name "あなたの名前（ローマ字でもよい）"' });
  if (!email) {
    items.push({ level: 'ng', text: 'メール（user.email）がありません。', fix: 'git config --global user.email "ID+ユーザー名@users.noreply.github.com"' });
  } else if (isNoreplyEmail(email)) {
    items.push({ level: 'ok', text: 'メールは GitHub の公開用メール（users.noreply.github.com）です。公開リポジトリに載っても大丈夫です。' });
  } else {
    items.push({
      level: 'warn',
      text: 'メールは公開用ではありません。コミットに刻まれ、公開リポジトリでは誰でも読めます。公開するリポジトリでは、GitHub の公開用メールに替えるのがおすすめです（GitHub の Settings → Emails に書いてあります）。',
      fix: 'git config --global user.email "ID+ユーザー名@users.noreply.github.com"',
    });
  }
  if (!branch) {
    items.push({ level: 'ng', text: '既定のブランチ名（init.defaultBranch）が決まっていません。git init のたびに master になることがあります。', fix: 'git config --global init.defaultBranch main' });
  } else if (branch !== 'main') {
    items.push({ level: 'warn', text: `既定のブランチ名が ${branch} です。GitHub の既定（main）にそろえると混ざりません。`, fix: 'git config --global init.defaultBranch main' });
  } else {
    items.push({ level: 'ok', text: '既定のブランチ名は main です。' });
  }
  const recognized = Object.keys(cfg).length;
  const pass = !!(name && email && branch);
  return {
    pass,
    recognized,
    items,
    // セーブに残すのは、この要点だけ（名前やメールそのものは残さない）
    facts: { emailPublic: isNoreplyEmail(email), defaultBranch: branch ?? null, hasName: !!name, hasEmail: !!email },
  };
}

// ------------------------------------------------------------
// git log --oneline（--graph 付きも）
// ------------------------------------------------------------

/**
 * 1行1駅の出力を読む。--graph の記号（* | / \）は飛ばす。
 * @returns {{ hash, refs: string[], subject, graph: string }[]}
 */
export function parseOneline(text) {
  const out = [];
  for (const line of cleanLines(text)) {
    if (isPromptLine(line)) continue;
    const m = line.match(/^([\s*|/\\_.-]*?)\b([0-9a-f]{7,40})\b(?:\s+\(([^)]*)\))?\s*(.*)$/);
    if (!m) continue;
    if (m[1].trim() && !m[1].includes('*')) continue; // 記号だけの行の続きなど
    out.push({
      hash: m[2],
      refs: m[3] ? m[3].split(',').map((r) => r.trim()).filter(Boolean) : [],
      subject: m[4],
      graph: m[1],
    });
  }
  return out;
}

/** 1章：駅が5つ以上ある */
export function checkFiveCommits(text) {
  const commits = parseOneline(text);
  const items = [];
  const n = commits.length;
  const head = commits.find((c) => c.refs.some((r) => r.startsWith('HEAD')));
  if (n >= 5) items.push({ level: 'ok', text: `駅（コミット）が ${n} 個あります。` });
  else if (n > 0) items.push({ level: 'ng', text: `駅（コミット）は ${n} 個でした。あと ${5 - n} 個建ててから、もう一度貼ってください。` });
  else items.push({ level: 'ng', text: 'コミットの行が見つかりませんでした。git log --oneline の出力をそのまま貼ってください。' });
  if (head) items.push({ level: 'ok', text: `列車（HEAD）は ${head.refs[0].replace(/^HEAD -> /, '')} に乗っています。` });
  const vague = commits.filter((c) => /^(update|fix|修正|更新|変更|wip|test|aaa+|\.)$/i.test(c.subject.trim()));
  if (vague.length) {
    items.push({ level: 'warn', text: `「${vague[0].subject}」のような短いメッセージが ${vague.length} 個あります。あとで読む自分のために、何をしたかが分かる言葉にするとよいです。` });
  }
  return { pass: n >= 5, recognized: n, items, facts: { commits: n } };
}

// ------------------------------------------------------------
// git reflog（2章）
// ------------------------------------------------------------

/**
 * reflog の行を読む（新しい順）。
 * 例：a1b2c3d (HEAD -> main) HEAD@{0}: reset: moving to HEAD@{1}
 * @returns {{ hash, index, action, message }[]}
 */
export function parseReflog(text) {
  const out = [];
  for (const line of cleanLines(text)) {
    if (isPromptLine(line)) continue;
    const m = line.match(/^\s*([0-9a-f]{7,40})\b(?:\s+\([^)]*\))?\s+\S*@\{(\d+)\}:\s*([^:]+?)(?:\s*\([^)]*\))?:\s*(.*)$/);
    if (!m) continue;
    out.push({ hash: m[1], index: Number(m[2]), action: m[3].trim(), message: m[4] });
  }
  return out;
}

/**
 * 2章：わざと reset で駅を消し、運行記録（reflog）から救った跡がある。
 * 判定：reset の行があり、その前の位置（reset する前に乗っていた駅）に、そのあとで戻っている。
 */
export function checkRescue(text) {
  const entries = parseReflog(text);
  const items = [];
  if (!entries.length) {
    return { pass: false, recognized: 0, items: [{ level: 'ng', text: 'reflog の行が見つかりませんでした。git reflog の出力をそのまま貼ってください。' }], facts: {} };
  }
  const same = (a, b) => a.startsWith(b) || b.startsWith(a);
  let rescued = null;
  let sawReset = false;
  entries.forEach((e, k) => {
    if (rescued || !/^reset$/.test(e.action)) return;
    const before = entries[k + 1];
    if (!before || same(before.hash, e.hash)) return;
    sawReset = true;
    // reset より新しい行（k より前）で、reset する前の駅に戻っているか
    const back = entries.slice(0, k).find((x) => same(x.hash, before.hash));
    if (back) rescued = { lost: before.hash, by: back };
  });
  if (rescued) {
    items.push({ level: 'ok', text: `reset で ${rescued.lost.slice(0, 7)} から離れ、そのあと「${rescued.by.action}: ${rescued.by.message}」で同じ駅に戻っています。救出成功です。` });
  } else if (sawReset) {
    items.push({ level: 'ng', text: 'reset で駅から離れた跡はありますが、元の駅に戻った跡が見つかりません。git reflog で元の番号を探し、git reset --hard HEAD@{1} などで戻ってから、もう一度貼ってください。' });
  } else {
    items.push({ level: 'ng', text: 'reset の行が見つかりません。練習用のリポジトリで git reset --hard HEAD~1 を打ってから救い、git reflog を貼ってください。' });
  }
  return { pass: !!rescued, recognized: entries.length, items, facts: { rescued: !!rescued } };
}

// ------------------------------------------------------------
// git log --oneline --graph --all（3章）
// ------------------------------------------------------------

/** 3章：合流駅（親が2つの駅）がある */
export function checkMerge(text) {
  const lines = cleanLines(text).filter((l) => !isPromptLine(l));
  const commits = parseOneline(text);
  const items = [];
  // --graph で合流駅のすぐ下に出る「|\」や、「Merge branch …」のメッセージで見分ける
  let merges = 0;
  lines.forEach((l, k) => {
    if (!/[0-9a-f]{7,40}/.test(l) || !l.includes('*')) return;
    const next = lines[k + 1] ?? '';
    const star = l.indexOf('*');
    if (/^[\s|/\\]*$/.test(next) && next.slice(star, star + 3).includes('\\')) merges++;
  });
  const byMessage = commits.filter((c) => /^Merge (branch|remote-tracking branch|commit)/.test(c.subject)).length;
  merges = Math.max(merges, byMessage);
  const hasGraph = lines.some((l) => /^[\s]*[*|]/.test(l));
  if (merges) items.push({ level: 'ok', text: `合流駅が ${merges} 個あります。` });
  else items.push({ level: 'ng', text: '合流駅が見つかりません。ブランチを作って両方の線で駅を建て、git merge してから、もう一度貼ってください。' });
  if (!hasGraph && commits.length) items.push({ level: 'warn', text: '--graph の記号（* や |）がありません。git log --oneline --graph --all の出力を貼ってください。' });
  const branches = new Set(commits.flatMap((c) => c.refs).map((r) => r.replace(/^HEAD -> /, '')).filter((r) => r !== 'HEAD' && !r.startsWith('tag:')));
  if (branches.size) items.push({ level: 'ok', text: `札：${[...branches].join('、')}` });
  return { pass: merges > 0, recognized: commits.length, items, facts: { merges } };
}

// ------------------------------------------------------------
// git remote -v（4章）
// ------------------------------------------------------------

/**
 * remote -v の行を読む：origin<TAB>https://github.com/x/y.git (fetch)
 * @returns {{ name, url, kind: 'fetch'|'push' }[]}
 */
export function parseRemotes(text) {
  const out = [];
  for (const line of cleanLines(text)) {
    if (isPromptLine(line)) continue;
    const m = line.match(/^\s*([A-Za-z0-9._-]+)\s+(\S+)\s+\((fetch|push)\)\s*$/);
    if (m) out.push({ name: m[1], url: m[2], kind: m[3] });
  }
  return out;
}

/** GitHub の URL から { owner, repo, protocol }（github.com でなければ null） */
export function parseGithubUrl(url) {
  const m = String(url ?? '').trim().match(
    /^(?:(https?):\/\/(?:[^@/\s]+@)?github\.com\/|(git)@github\.com:|(ssh):\/\/git@github\.com\/)([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/,
  );
  if (!m) return null;
  return { owner: m[4], repo: m[5], protocol: m[1] ? 'https' : 'ssh' };
}

/**
 * 4章：本社に上げて、別のフォルダとの往復ができた。
 * 貼るもの：git remote -v と git log --oneline -5 の出力（続けて）
 * 合格：origin が github.com を指している・「支社2から」の駅が手元にある。
 */
export function checkRoundTrip(text) {
  const remotes = parseRemotes(text);
  const commits = parseOneline(text);
  const items = [];
  const origin = remotes.find((r) => r.name === 'origin') ?? remotes[0];
  const gh = origin ? parseGithubUrl(origin.url) : null;
  if (!remotes.length) {
    items.push({ level: 'ng', text: '本社の登録（origin … (fetch)・(push) の行）が見つかりません。git remote -v の出力も貼ってください。' });
  } else if (!gh) {
    items.push({ level: 'ng', text: `本社 ${origin.name} が GitHub（github.com）を指していません。`, fix: 'git remote set-url origin https://github.com/あなたのユーザー名/branchline-practice.git' });
  } else {
    items.push({ level: 'ok', text: `本社 ${origin.name} は GitHub を ${gh.protocol === 'https' ? 'HTTPS' : 'SSH'} で指しています。` });
    if (!/^branchline-practice$/i.test(gh.repo)) items.push({ level: 'warn', text: 'リポジトリの名前が branchline-practice ではありません。練習用のリポジトリか、もう一度確かめてください。' });
  }
  const trip = commits.find((c) => /支社2から/.test(c.subject));
  if (trip) items.push({ level: 'ok', text: '別のフォルダで建てた「支社2から」の駅が、元のフォルダまで届いています。往復成功です。' });
  else if (commits.length) items.push({ level: 'ng', text: '「支社2から：往復の確認」の駅が見つかりません。clone したフォルダで駅を建てて push し、元のフォルダで git pull してから貼ってください。' });
  else items.push({ level: 'ng', text: 'コミットの行が見つかりません。git log --oneline -5 の出力も続けて貼ってください。' });
  const head = commits.find((c) => c.refs.some((r) => r.startsWith('HEAD')));
  if (head) {
    const synced = head.refs.some((r) => /^origin\/(main|master)$/.test(r));
    items.push(synced
      ? { level: 'ok', text: '手元の main と本社の写し origin/main が同じ駅です。' }
      : { level: 'warn', text: '手元の駅と origin/main がずれています。git push か git pull がまだかもしれません。git status で確かめてみよう。' });
  }
  return {
    pass: !!gh && !!trip,
    recognized: remotes.length + commits.length,
    items,
    facts: { protocol: gh?.protocol ?? null, roundTrip: !!trip },
    // 公開 API で確かめるときの入力の補い（画面の中だけで使い、保存しない）
    repoRef: gh ? `${gh.owner}/${gh.repo}` : null,
  };
}

// ------------------------------------------------------------
// git log --oneline --graph -5（5章）
// ------------------------------------------------------------

/** 5章：申請書（プルリクエスト）をマージした駅が、手元の main に来ている */
export function checkPullRequest(text) {
  const commits = parseOneline(text);
  const items = [];
  const merged = commits.find((c) => /^Merge pull request #\d+ from /.test(c.subject));
  const squashed = commits.find((c) => /\(#\d+\)$/.test(c.subject));
  const hit = merged ?? squashed;
  if (hit) {
    const num = hit.subject.match(/#(\d+)/)[1];
    items.push({ level: 'ok', text: `申請書 #${num} を${merged ? 'マージした合流駅' : 'まとめて（Squash）マージした駅'}が、手元にあります。` });
  } else if (commits.length) {
    items.push({ level: 'ng', text: '申請書をマージした駅（「Merge pull request #…」）が見つかりません。GitHub でマージしたあと、手元で git switch main と git pull をしてから貼ってください。' });
  } else {
    items.push({ level: 'ng', text: 'コミットの行が見つかりません。git log --oneline --graph -5 の出力をそのまま貼ってください。' });
  }
  const head = commits.find((c) => c.refs.some((r) => r.startsWith('HEAD')));
  if (head) {
    const on = head.refs[0].replace(/^HEAD -> /, '');
    if (on !== 'main' && on !== 'master') items.push({ level: 'warn', text: `列車（HEAD）が ${on} に乗っています。片付けのときは git switch main に戻ろう。` });
    if (hit && !head.refs.some((r) => /^origin\/(main|master)$/.test(r))) items.push({ level: 'warn', text: '手元の main と origin/main がずれています。git pull がまだかもしれません。' });
  }
  const stale = commits.flatMap((c) => c.refs).filter((r) => /^origin\/(?!main$|master$|HEAD$)/.test(r));
  if (stale.length) items.push({ level: 'warn', text: `本社の札の写し（${stale.join('、')}）が残っています。本社で消したなら git fetch --prune で掃除しよう。` });
  return { pass: !!hit, recognized: commits.length, items, facts: { mergedPr: !!hit, squash: !merged && !!squashed } };
}

// 実地の出力には研究のファイル名や URL がある。保存用には真偽だけを作る。
function report(checks) {
  const facts = {};
  const items = checks.map(([key, ok, yes, no]) => {
    facts[key] = !!ok;
    return { level: ok ? 'ok' : 'ng', text: ok ? yes : no };
  });
  return { pass: items.every(i => i.level === 'ok'), recognized: items.filter(i => i.level === 'ok').length, items, facts };
}

function researchRepo(text) {
  const lines = cleanLines(text).filter(l => !isPromptLine(l));
  const heads = lines.filter(l => l.startsWith('## '));
  const log = /^[a-f\d]{4,64}\s+/i;
  return report([
    ['synced', heads.length === 1 && /^## \S+\.\.\.\S+$/.test(heads[0]), '上流の写しと同じ位置です。', 'git status -sb で上流と進み・遅れを確認しましょう。'],
    ['clean', heads.length === 1 && lines[0] === heads[0] && lines.slice(1).every(l => log.test(l)), '未コミットの変更は見当たりません。', '変更と未追跡ファイルを確認し、出力だけを貼りましょう。'],
    ['tagged', lines.some(l => /^[a-f\d]{4,64}\s+\((?:[^)]*, )?tag: [^, )]+(?:,|\))/i.test(l)), '結果の目印になるタグがあります。', 'タグが見える範囲まで log を延ばしましょう。'],
  ]);
}

function readJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function actionsRun(text) {
  const runs = readJson(text);
  const run = Array.isArray(runs) && runs.length === 1 ? runs[0] : null;
  return report([
    ['main', run?.headBranch === 'main' && run.event === 'push', 'main への push の記録です。', '指定の gh run list の JSON を貼ってください。'],
    ['passed', run?.conclusion === 'success', '自動テストに成功しました。', '実行中なら完了を待ち、失敗なら Actions でログを確認しましょう。'],
  ]);
}

function objects(text) {
  const lines = cleanLines(text).filter(l => !isPromptLine(l));
  return report([
    ['types', lines.slice(0, 3).join(' ') === 'commit tree blob', '駅から一覧をたどって中身に着きました。', 'cat-file -t の結果を3つ順に貼りましょう。'],
    ['sameBlob', lines[3] === 'ce013625030ba8dba906f756967f9e9ca394464a', '模型の hello と同じ番号です。', 'Git Bash で hello の末尾を改行1個にして確認しましょう。'],
  ]);
}

function pages(text) {
  const site = readJson(text);
  return report([
    ['built', site?.status === 'built', 'Pages のビルドが完了しています。', 'Pages の状態を確認し、完了したら出力を貼り直してください。'],
    ['url', typeof site?.html_url === 'string' && /^https:\/\/[^\s/]+(?:\/\S*)?$/.test(site.html_url), '公開先があります。表示は自分のブラウザでも確認しましょう。', 'HTTPS の公開先が含まれていません。'],
  ]);
}

/** 判定の名前 → 関数（章のデータの real.check で指定する） */
export const REAL_CHECKS = {
  researchRepo, actionsRun, objects, pages,
  config: checkConfig,
  fiveCommits: checkFiveCommits,
  rescue: checkRescue,
  merge: checkMerge,
  roundTrip: checkRoundTrip,
  pullRequest: checkPullRequest,
};

/**
 * 貼った文字を判定する入口。鍵らしい文字列があれば、判定せずに止める。
 * @returns {{ blocked: true, secrets: string[] } | { blocked: false, pass, items, facts, recognized }}
 */
export function judgePaste(kind, text) {
  const secrets = detectSecrets(text);
  if (secrets.length) return { blocked: true, secrets };
  const fn = REAL_CHECKS[kind];
  if (!fn) throw new Error(`判定 ${kind} がありません`);
  return { blocked: false, ...fn(text) };
}
