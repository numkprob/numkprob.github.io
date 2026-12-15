// ============================================================
// 自分の路線網：読み取りの道具（tools/git-map.py）の出力を読み込み、路線網にまとめて診断する（設計書 4.6・5章）
// 画面には触らない（npm test で試せる）。
//
// 決まり
//   - 読み込んだものは、このブラウザの中（セーブの netmap）にだけ置く。どこにも送らない。
//   - 鍵らしい文字列が入っていたら、読み込まずに止める（realcheck.js の detectSecrets）。
//   - 診断は「確かめるコマンド → 直すコマンド → 戻し方」の手順書を付ける。打つのは作者（ゲームは何も変えない）。
//
// セーブの形（state.netmap）
//   start：{ 計算機: 路線網 }  最初に読み込んだもの（出発点。終章で比べる）
//   latest：{ 計算機: 路線網 } 最後に読み込んだもの
//   owner：自分の GitHub の名前（null なら、読み込んだものから推し量る）
//   ignore：{ "計算機|置き場所": true }  対象外にしたもの
//   plan：{ プロジェクトの鍵: { canonical: "計算機|置き場所" か "hub" } }  正本の置き場所（6章の表）
//   roles：{ 計算機: [役割の ID …] }  計算機ごとの役割（6章の表）
// ============================================================

import { detectSecrets } from './realcheck.js';

export const NET_FORMAT = 1;

/** 計算機ごとの役割（6章の表で選ぶ） */
export const ROLES = [
  { id: 'compute', text: '計算（学習・シミュレーション）' },
  { id: 'write', text: '執筆・確認・発表の準備' },
  { id: 'dev', text: '作品づくり（個人開発）' },
  { id: 'store', text: '保管と共有（本社）' },
];

/** 診断の重さ */
export const LEVELS = {
  high: { text: '先に直す', order: 0 },
  mid: { text: '直すとよい', order: 1 },
  info: { text: '知っておく', order: 2 },
};

/** セーブの netmap をそろえる（古いセーブには start・latest しかない） */
export function ensureNet(state) {
  state.netmap ??= {};
  const n = state.netmap;
  n.start ??= {};
  n.latest ??= {};
  n.owner ??= null;
  n.ignore ??= {};
  n.plan ??= {};
  n.roles ??= {};
  return n;
}

// ------------------------------------------------------------
// 読み込み
// ------------------------------------------------------------

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v) => (typeof v === 'string' ? v : null);
const arr = (v) => (Array.isArray(v) ? v : []);

/**
 * 道具の出力（JSON の文字）を読む。
 * @returns {{ ok: true, map } | { ok: false, error: string, secrets?: string[] }}
 */
export function parseMap(text) {
  const raw = String(text ?? '');
  if (!raw.trim()) return { ok: false, error: '中身が空です。' };
  const secrets = detectSecrets(raw);
  if (secrets.length) return { ok: false, error: 'secrets', secrets };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON として読めませんでした。道具が書き出したファイルを、そのまま全部貼ってください。' };
  }
  if (!data || data.tool !== 'git-map' || !Array.isArray(data.repos)) {
    return { ok: false, error: 'git-map.py の出力ではないようです（"tool": "git-map" がありません）。' };
  }
  if (num(data.format) > NET_FORMAT) {
    return { ok: false, error: `この道具の出力は新しい形（${data.format}）です。ゲームを再読み込みしてください。` };
  }
  return { ok: true, map: normalizeMap(data) };
}

/** 計算機の呼び名（英数字と _ - . だけ、32文字まで） */
export function cleanMachine(name) {
  const s = String(name ?? '').replace(/[^\w.-]/g, '').slice(0, 32);
  return s || 'pc';
}

/** 足りない項目を補い、余計なものを落とす（セーブに入れるのはこの形だけ） */
export function normalizeMap(d) {
  const cfg = d.config ?? {};
  return {
    tool: 'git-map',
    format: num(d.format) || 1,
    machine: cleanMachine(d.machine),
    kind: d.kind === 'server' ? 'server' : 'pc',
    os: str(d.os) ?? '',
    scannedAt: str(d.scannedAt) ?? '',
    roots: arr(d.roots).map(String),
    git: str(d.git),
    options: { fast: !!d.options?.fast, bigMB: num(d.options?.bigMB) || 5 },
    config: {
      nameSet: !!cfg.nameSet,
      emailSet: cfg.emailSet ?? cfg.emailIsNoreply ?? false,
      emailIsNoreply: !!cfg.emailIsNoreply,
      defaultBranch: str(cfg.defaultBranch),
      defaultBranchFrom: str(cfg.defaultBranchFrom),
      editor: str(cfg.editor),
      autocrlf: str(cfg.autocrlf),
      credentialHelper: str(cfg.credentialHelper),
    },
    ssh: {
      hosts: arr(d.ssh?.hosts).map((h) => ({
        alias: String(h.alias ?? ''), hostName: str(h.hostName), keyFile: str(h.keyFile), github: !!h.github,
      })),
      keyFiles: arr(d.ssh?.keyFiles).map(String),
    },
    repos: arr(d.repos).map(normalizeRepo),
    untracked: arr(d.untracked).map((u) => (typeof u === 'string'
      ? { path: u, name: baseName(u), files: 0, sizeMB: 0, codeFiles: false, containsRepos: 0 }
      : {
        path: String(u.path), name: String(u.name ?? baseName(u.path)), files: num(u.files), filesCapped: !!u.filesCapped,
        sizeMB: num(u.sizeMB), codeFiles: !!u.codeFiles, containsRepos: num(u.containsRepos), modified: str(u.modified),
      })),
    brokenGit: arr(d.brokenGit).map((b) => ({ path: String(b.path ?? b), reason: str(b.reason) ?? 'empty' })),
  };
}

function normalizeRepo(r) {
  const branches = arr(r.branches).map((b) => (typeof b === 'string'
    ? { name: b, upstream: null, ahead: 0, behind: 0, gone: false, unpushed: null }
    : {
      name: String(b.name), upstream: str(b.upstream), ahead: num(b.ahead), behind: num(b.behind),
      gone: !!b.gone, unpushed: b.unpushed === null || b.unpushed === undefined ? null : num(b.unpushed),
    }));
  const remotes = arr(r.remotes).map((x) => (typeof x === 'string'
    ? { name: 'origin', ...parseRemoteUrl(x) }
    : { name: String(x.name ?? 'origin'), url: String(x.url ?? ''), host: str(x.host), repo: str(x.repo), protocol: str(x.protocol) ?? 'other', alias: str(x.alias) }));
  return {
    path: String(r.path),
    name: String(r.name ?? baseName(r.path)),
    branch: str(r.branch),
    detached: !!r.detached,
    branches,
    branchCount: num(r.branchCount) || branches.length,
    remotes,
    remoteDefault: str(r.remoteDefault),
    ahead: num(r.ahead),
    behind: num(r.behind),
    dirty: num(r.dirty),
    untrackedFiles: num(r.untrackedFiles),
    stashes: num(r.stashes),
    commits: num(r.commits),
    lastCommit: str(r.lastCommit),
    lastFetch: str(r.lastFetch),
    gitSizeMB: num(r.gitSizeMB),
    bigFiles: arr(r.bigFiles).map((f) => ({ path: String(f.path), sizeMB: num(f.sizeMB), inHead: !!f.inHead })),
    bigFileCount: num(r.bigFileCount) || arr(r.bigFiles).length,
    riskyFiles: arr(r.riskyFiles).map((f) => ({ path: String(f.path), kind: String(f.kind), inHead: !!f.inHead })),
    riskyFileCount: num(r.riskyFileCount) || arr(r.riskyFiles).length,
    historyScanned: !!r.historyScanned,
    authorEmails: r.authorEmails ? {
      noreply: num(r.authorEmails.noreply), placeholder: num(r.authorEmails.placeholder),
      other: num(r.authorEmails.other), otherKinds: num(r.authorEmails.otherKinds),
    } : null,
    localEmail: r.localEmail ? { isNoreply: !!r.localEmail.isNoreply } : null,
    nestedIn: str(r.nestedIn),
    error: str(r.error),
  };
}

/** URL だけが書かれているときの読み方（道具の出力では使わない。手で書いた例のため） */
export function parseRemoteUrl(url) {
  const u = String(url).trim();
  let m = u.match(/^https?:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)\/?$/);
  if (m) return { url: u, host: m[1].toLowerCase(), repo: m[2].replace(/\.git$/, '').split('/').slice(-2).join('/'), protocol: 'https' };
  m = u.match(/^(?:ssh:\/\/)?(?:[^@/]+@)?([^/:]+):(?:\d+\/)?(.+?)\/?$/);
  if (m) return { url: u, host: m[1].toLowerCase(), repo: m[2].replace(/\.git$/, '').split('/').slice(-2).join('/'), protocol: 'ssh' };
  return { url: u, host: 'local', repo: null, protocol: 'local' };
}

const baseName = (p) => String(p ?? '').replace(/\/+$/, '').split('/').pop() || String(p ?? '');

/**
 * 読み込んだ路線網を入れる。その計算機の最初のものなら出発点にもする。
 * @returns {{ first: boolean, replaced: boolean }}
 */
export function loadMap(net, map) {
  const first = !net.start[map.machine];
  const replaced = !!net.latest[map.machine];
  if (first) net.start[map.machine] = map;
  net.latest[map.machine] = map;
  return { first, replaced };
}

/** 計算機を消す（出発点も消える） */
export function removeMachine(net, machine) {
  delete net.start[machine];
  delete net.latest[machine];
  delete net.roles[machine];
  for (const k of Object.keys(net.ignore)) if (k.startsWith(`${machine}|`)) delete net.ignore[k];
}

/** 今の読み込みを、その計算機の出発点にし直す */
export function resetStart(net, machine) {
  if (net.latest[machine]) net.start[machine] = net.latest[machine];
}

// ------------------------------------------------------------
// 路線網にまとめる
// ------------------------------------------------------------

/** GitHub の本社の写し（host が github.com のリモート）。origin を先に */
export function githubRemote(repo) {
  const gh = repo.remotes.filter((r) => r.host === 'github.com' && r.repo);
  return gh.find((r) => r.name === 'origin') ?? gh[0] ?? null;
}

/** 名前を比べやすい形に（大文字小文字・-・_・空白を無視） */
export const nameKey = (name) => String(name ?? '').toLowerCase().replace(/[-_\s.]+/g, '');

/** 自分の GitHub の名前を推し量る（いちばん多い持ち主） */
export function guessOwner(maps) {
  const count = {};
  for (const m of maps) {
    for (const r of m.repos) {
      const gh = githubRemote(r);
      if (!gh) continue;
      const owner = gh.repo.split('/')[0].toLowerCase();
      count[owner] = (count[owner] ?? 0) + 1;
    }
  }
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}

/** 借りた路線（ほかの人の GitHub の写し）か */
export function isBorrowed(repo, owner) {
  const gh = githubRemote(repo);
  if (!gh || !owner) return false;
  return gh.repo.split('/')[0].toLowerCase() !== owner.toLowerCase();
}

/**
 * 計算機ごとの「街」と、本社（GitHub）の路線、写しどうしのつながりを作る。
 * @param {Object[]} maps 読み込んだ路線網（計算機ごと）
 * @returns {{ owner, towns, hub, loose }}
 *   towns：[{ machine, kind, map, repos: [{ repo, hubKey, borrowed, ignored }], untracked: [{ …, ignored }] }]
 *   hub：[{ key, repo: 'owner/name', borrowed, copies: [{ machine, path, ahead, behind, unpushed, branch }] }]
 *   loose：同じ名前なのに本社でつながっていない写しの組 [{ name, items: [{ machine, path, type, hubKey }] }]
 */
export function buildNetwork(maps, { owner = null, ignore = {} } = {}) {
  const me = owner ?? guessOwner(maps);
  const hub = new Map();
  const byName = new Map();
  const towns = maps.map((m) => {
    const repos = m.repos.map((r) => {
      const gh = githubRemote(r);
      const hubKey = gh ? gh.repo.toLowerCase() : null;
      const borrowed = isBorrowed(r, me);
      const ignored = !!ignore[`${m.machine}|${r.path}`];
      if (hubKey) {
        if (!hub.has(hubKey)) hub.set(hubKey, { key: hubKey, repo: gh.repo, borrowed, copies: [] });
        hub.get(hubKey).copies.push({
          machine: m.machine, path: r.path, branch: r.branch, ahead: r.ahead, behind: r.behind,
          unpushed: r.branches.reduce((n, b) => n + (b.unpushed ?? b.ahead ?? 0), 0),
        });
      }
      if (!borrowed && !ignored) addName(byName, r.name, { machine: m.machine, path: r.path, type: 'repo', hubKey });
      return { repo: r, hubKey, borrowed, ignored };
    });
    const untracked = m.untracked.map((u) => {
      const ignored = !!ignore[`${m.machine}|${u.path}`];
      if (!ignored) addName(byName, u.name, { machine: m.machine, path: u.path, type: 'folder', hubKey: null });
      return { ...u, ignored };
    });
    return { machine: m.machine, kind: m.kind, os: m.os, map: m, repos, untracked };
  });
  const loose = [];
  for (const [, g] of byName) {
    if (g.items.length < 2) continue;
    const keys = new Set(g.items.map((i) => i.hubKey));
    // 全部が同じ本社につながっていれば、ふつうの写し（問題なし）
    if (keys.size === 1 && !keys.has(null)) continue;
    loose.push(g);
  }
  return { owner: me, towns, hub: [...hub.values()], loose };
}

function addName(byName, name, item) {
  const k = nameKey(name);
  if (!k) return;
  if (!byName.has(k)) byName.set(k, { name, key: `name:${k}`, items: [] });
  byName.get(k).items.push(item);
}

// ------------------------------------------------------------
// 手順書の部品
// ------------------------------------------------------------

/** cd のコマンド（PowerShell でも bash でも通る書き方） */
export function cdCmd(path) {
  if (/^[~\w/.\-぀-ヿ㐀-鿿０-ｚ]+$/.test(path)) return `cd ${path}`;
  if (path.startsWith('~/')) return `cd ~/'${path.slice(2).replace(/'/g, "''")}'`;
  return `cd '${path.replace(/'/g, "''")}'`;
}

const step = (text, cmd = null) => ({ text, cmd });
const isWin = (map) => map.os === 'windows';
const quotePath = (p) => (/^[\w./\-぀-ヿ㐀-鿿]+$/.test(p) ? p : `"${p}"`);

const KIND_TEXT = { key: '鍵らしいもの', model: '学習済みモデル', data: 'データ', document: '論文・文書（PDF・Word など）', archive: '圧縮ファイル' };

// ------------------------------------------------------------
// 診断
// ------------------------------------------------------------

/**
 * 診断する。
 * @param {Object[]} maps
 * @param {{ owner?, ignore?, plan?, login?: 'https'|'ssh'|null }} opts
 * @returns {Object[]} [{ key, id, level, machine, path, title, detail, chapters, incident?, check, fix, undo, note? }]
 */
export function diagnose(maps, { owner = null, ignore = {}, plan = {}, login = 'https' } = {}) {
  const net = buildNetwork(maps, { owner, ignore });
  const out = [];
  const add = (d) => {
    if (d.path && ignore[`${d.machine}|${d.path}`]) return;
    out.push({ ...d, key: [d.id, d.machine ?? '', d.path ?? '', d.sub ?? ''].join('|') });
  };

  // 全体で使っている本線の名前（main が1つでもあるか）
  const usesMain = maps.some((m) => m.repos.some((r) => r.branches.some((b) => b.name === 'main')));

  for (const town of net.towns) {
    const m = town.map;
    machineDiag(m, add, { login });
    for (const { repo: r, borrowed, ignored } of town.repos) {
      if (ignored) continue;
      if (r.error) {
        add({ id: 'error', level: 'info', machine: m.machine, path: r.path, title: `${r.name}：リポジトリとして読めなかった`, detail: r.error, chapters: [], check: [step('ここで状態を見る。持ち主が違うと言われたら、その計算機の持ち主のアカウントで開く。', `${cdCmd(r.path)}`), step('', 'git status')], fix: [], undo: [] });
        continue;
      }
      if (borrowed) borrowedDiag(m, r, add);
      else repoDiag(m, r, add, { usesMain });
    }
    for (const u of town.untracked) {
      if (u.ignored) continue;
      untrackedDiag(m, u, add);
    }
    for (const b of m.brokenGit) brokenDiag(m, b, add);
  }

  // 同じ本社の写しが、同じ計算機に2つ以上
  for (const h of net.hub) {
    const per = {};
    for (const c of h.copies) (per[c.machine] ??= []).push(c);
    for (const [machine, copies] of Object.entries(per)) {
      if (copies.length < 2 || h.borrowed) continue;
      add({
        id: 'double-clone', level: 'mid', machine, path: copies[0].path, sub: h.key,
        title: `${h.repo}：同じ本社の写しが ${machine} に ${copies.length} つある`,
        detail: `置き場所：${copies.map((c) => c.path).join('、')}。どちらで作業したか分からなくなる。1つに寄せる。`,
        chapters: ['ch6'],
        check: copies.flatMap((c) => [step(`${c.path} の様子を見る（変更・push していない駅がないか）。`, cdCmd(c.path)), step('', 'git status -sb')]),
        fix: [step('残す方を1つ決める（6章の「正本と役割」の表）。もう片方に残った変更は、push してから残す方で pull する。'),
          step('要らない方は、すぐに消さず名前を変えて退避する（1か月ほど様子を見てから消す）。', `${cdCmd(parentOf(copies[1].path))}`),
          step('', `${isWinMachine(maps, machine) ? 'Rename-Item' : 'mv'} ${quotePath(baseName(copies[1].path))} ${quotePath(`${baseName(copies[1].path)}.old`)}`)],
        undo: [step('退避した名前を元に戻せば、そのまま使える。', `${isWinMachine(maps, machine) ? 'Rename-Item' : 'mv'} ${quotePath(`${baseName(copies[1].path)}.old`)} ${quotePath(baseName(copies[1].path))}`)],
      });
    }
  }

  // 同じ名前なのに、本社でつながっていない写し（正本が分からない）
  for (const g of net.loose) {
    const decided = plan[g.key]?.canonical;
    const where = g.items.map((i) => `${i.machine}：${i.path}${i.type === 'folder' ? '（Git なし）' : i.hubKey ? `（本社 ${i.hubKey}）` : '（本社なし）'}`);
    const first = g.items[0];
    add({
      id: 'unknown-canonical', level: decided ? 'info' : 'high', machine: first.machine, path: first.path, sub: g.key,
      title: decided ? `${g.name}：写しが ${g.items.length} か所（正本は決めた）` : `${g.name}：写しが ${g.items.length} か所あり、どれが正本か分からない`,
      detail: `${where.join('／')}。写しどうしが本社（GitHub）を通してつながっていないので、どれが新しいか Git では比べられない。${decided ? `正本：${decided === 'hub' ? '本社（GitHub）' : decided.replace('|', ' の ')}。` : ''}`,
      chapters: ['ch6', 'ch4'],
      check: g.items.flatMap((i) => [step(`${i.machine} の ${i.path}：最後に変えた日と、Git かどうかを見る。`, cdCmd(i.path)), step('', i.type === 'repo' ? 'git log -3 --format="%h %cd %s" --date=short' : (isWinMachine(maps, i.machine) ? 'Get-ChildItem | Sort-Object LastWriteTime -Descending | Select-Object -First 5' : 'ls -lt | head'))]),
      fix: [
        step('正本（正しい置き場所）を1つ決め、6章の「正本と役割」の表に書く。たいていは「計算している所」か「いちばん新しい所」。'),
        step('正本で Git に入れて（まだなら）、本社に非公開で上げる。大きいデータは .gitignore で外してから。', 'gh repo create 名前 --private --source . --push'),
        step('ほかの所では、古い写しを名前を変えて退避し、本社から clone し直す。', 'git clone https://github.com/自分の名前/名前.git'),
        step('退避した写しにしかない変更がないか、新しい写しと見比べてから消す（ファイルの比較は VS Code の「比較」が楽）。'),
      ],
      undo: [step('退避した写しの名前を戻せば、元の状態に戻る。本社のリポジトリは GitHub の Settings → Delete this repository で消せる。')],
      note: '計算を動かしている計算機のフォルダは、動いている計算を確かめてから（ジョブの一覧：qstat・ps など）名前を変える。',
    });
  }

  return out.sort((a, b) => LEVELS[a.level].order - LEVELS[b.level].order);
}

const parentOf = (p) => p.replace(/\/[^/]+\/?$/, '') || '~';
const isWinMachine = (maps, machine) => maps.find((m) => m.machine === machine)?.os === 'windows';

/** 計算機の設定の診断 */
function machineDiag(m, add, { login }) {
  const c = m.config;
  const M = m.machine;
  if (c.defaultBranch !== 'main') {
    add({
      id: 'default-branch', level: 'mid', machine: M, path: null,
      title: c.defaultBranch ? `${M}：新しいリポジトリの本線が ${c.defaultBranch} になる` : `${M}：新しいリポジトリの本線の名前が決まっていない（master になる）`,
      detail: `git init の既定のブランチ名が main ではない${c.defaultBranchFrom === 'system' ? '（Git を入れたときの初期設定 system のまま）' : ''}。GitHub は main なので、新しく作るたびに master と main が混ざる。`,
      chapters: ['ch0'],
      check: [step('今の値を見る（何も出なければ決まっていない）。', 'git config --global init.defaultBranch')],
      fix: [step('自分の設定（global）で main にする。今あるリポジトリは変わらない。', 'git config --global init.defaultBranch main')],
      undo: [step('自分の設定を消せば、元の値に戻る。', 'git config --global --unset init.defaultBranch')],
    });
  }
  if (!c.emailSet) {
    add({
      id: 'email-config', level: 'mid', machine: M, path: null,
      title: `${M}：コミットに刻むメールが決まっていない`,
      detail: 'git commit で止まるか、計算機の名前から作った仮のメールが刻まれる。',
      chapters: ['ch0'],
      check: [step('今の値を見る。', 'git config --global user.email')],
      fix: [step('GitHub の Settings → Emails にある公開用のメール（…@users.noreply.github.com）にする。', 'git config --global user.email "ID+ユーザー名@users.noreply.github.com"')],
      undo: [step('消せば、決めていない状態に戻る。', 'git config --global --unset user.email')],
    });
  } else if (!c.emailIsNoreply) {
    add({
      id: 'email-config', level: 'mid', machine: M, path: null,
      title: `${M}：コミットに刻むメールが公開用ではない`,
      detail: 'この計算機で建てる駅には、公開用でないメール（大学や個人のメールなど）が刻まれる。リポジトリを公開すると誰でも読める。',
      chapters: ['ch0'],
      check: [step('今の値を見る（画面にだけ出る。ゲームには貼らない）。', 'git config --global user.email')],
      fix: [step('GitHub の Settings → Emails にある公開用のメールにそろえる。', 'git config --global user.email "ID+ユーザー名@users.noreply.github.com"'),
        step('名前もほかの計算機とそろえる（実名を出したくなければ GitHub のユーザー名）。', 'git config --global user.name "ユーザー名"')],
      undo: [step('確かめるコマンドで見た元の値を、同じコマンドで入れ直す。', 'git config --global user.email "元のメール"')],
    });
  }
  if (!c.nameSet) {
    add({
      id: 'name-config', level: 'mid', machine: M, path: null,
      title: `${M}：コミットに刻む名前が決まっていない`, detail: '名前がないと、git commit が止まる。',
      chapters: ['ch0'],
      check: [step('今の値を見る。', 'git config --global user.name')],
      fix: [step('ほかの計算機と同じ名前にする。', 'git config --global user.name "ユーザー名"')],
      undo: [step('消す。', 'git config --global --unset user.name')],
    });
  }
  if (!c.editor) {
    add({
      id: 'editor', level: 'info', machine: M, path: null,
      title: `${M}：Git が開くエディタが決まっていない`,
      detail: 'merge や commit（-m なし）で、慣れないエディタ（vim）が開くことがある。抜けるには Esc → :q! → Enter。',
      chapters: ['ch0'],
      check: [step('今の値を見る（何も出なければ決まっていない）。', 'git config --global core.editor')],
      fix: [m.kind === 'pc'
        ? step('VS Code にする（閉じるまで待つ --wait を付ける）。', 'git config --global core.editor "code --wait"')
        : step('計算機では、操作の簡単な nano にする。', 'git config --global core.editor nano')],
      undo: [step('消す。', 'git config --global --unset core.editor')],
    });
  }
  // ログインの方式：決めた方式と違うリモート
  const other = login === 'ssh' ? 'https' : 'ssh';
  const mixed = m.repos.filter((r) => r.remotes.some((x) => x.host === 'github.com' && x.protocol === other));
  if (login && mixed.length) {
    const r = mixed[0];
    const gh = r.remotes.find((x) => x.host === 'github.com' && x.protocol === other);
    const httpsUrl = `https://github.com/${gh.repo}.git`;
    const sshUrl = `git@github.com:${gh.repo}.git`;
    add({
      id: 'login-mix', level: 'info', machine: M, path: null,
      title: `${M}：決めたログイン方式（${login.toUpperCase()}）と違うリポジトリが ${mixed.length} つ`,
      detail: `${mixed.map((x) => x.name).join('・')} は ${other.toUpperCase()} で本社につないでいる。方式は運用ルール帳の「ログインの方式」で決める。そろえると、鍵やトークンの置き場所が1つになる。`,
      chapters: ['ch4', 'ch6'],
      check: [step(`${r.name} の本社の URL を見る。`, cdCmd(r.path)), step('', 'git remote -v')],
      fix: login === 'https'
        ? [step('URL を HTTPS に付け替える（中の駅は変わらない）。', `git remote set-url origin ${httpsUrl}`),
          ...(m.kind === 'server' ? [step('計算機で HTTPS のログインを gh に任せる（gh auth login 済みなら）。', 'gh auth setup-git')] : []),
          step('つながるか確かめる。', 'git fetch')]
        : [step('URL を SSH に付け替える。', `git remote set-url origin ${sshUrl}`), step('つながるか確かめる。', 'ssh -T git@github.com')],
      undo: [step('元の URL に戻す。', `git remote set-url origin ${gh.url}`)],
      note: '研究ログのように、そのリポジトリ専用の鍵（ホストの別名）で入っているものは、付け替える前に、その鍵を GitHub から外すかどうかも決める。',
    });
  }
}

/** 借りた路線（ほかの人のリポジトリの写し）：手直しがあれば記録を勧めるだけ */
function borrowedDiag(m, r, add) {
  if (!r.dirty) return;
  add({
    id: 'borrowed-edits', level: 'info', machine: m.machine, path: r.path,
    title: `${r.name}：借りた路線（${githubRemote(r).repo}）に手直しが ${r.dirty} 件`,
    detail: `ほかの人のリポジトリの写しを手で直している。${r.detached ? 'detached HEAD（特定の版に固定）なのは、借りた路線ならふつう。' : ''}直した中身を差分ファイルにして、自分のリポジトリに残しておくと、別の計算機でも同じ手直しを当てられる。`,
    chapters: ['ch6', 'ch7'],
    check: [step('何を直したかを見る。', cdCmd(r.path)), step('', 'git diff --stat'), step('どの版を使っているかを控える。', 'git rev-parse HEAD')],
    fix: [step('差分ファイルにして、自分の研究のリポジトリ（patches フォルダなど）に置く。この写しは変わらない。', `git diff > ../${r.name}.patch`),
      step('別の写しに当てるときは、その写しで。', `git apply ../${r.name}.patch`)],
    undo: [step('差分ファイルを消せば元どおり（写しの中は変えていない）。')],
  });
}

/** 自分のリポジトリの診断 */
function repoDiag(m, r, add, { usesMain }) {
  const M = m.machine;
  const P = r.path;
  const cd = step(`${M} の ${P} に入る。`, cdCmd(P));
  const gh = githubRemote(r);
  const hasRemote = r.remotes.length > 0;
  const bigMB = m.options.bigMB;

  if (!hasRemote) {
    add({
      id: 'no-remote', level: 'high', machine: M, path: P,
      title: `${r.name}：本社（GitHub）に写しがない`,
      detail: `駅 ${r.commits}・.git ${r.gitSizeMB} MB。この計算機が壊れたら、履歴ごと消える。${r.bigFileCount || r.riskyFileCount ? '先に「大きいファイル」「入れるべきでないもの」の診断を見てから上げる。' : ''}`,
      chapters: ['ch4'],
      check: [cd, step('本社が登録されていないことを確かめる（何も出なければ、ない）。', 'git remote -v'), step('上げてよい中身か、入っているファイルを見る。', 'git ls-files')],
      fix: [step('GitHub に非公開（private）のリポジトリを作り、そのまま上げる（gh がなければ、画面の New repository で作ってから git remote add origin … と git push -u origin 本線の名前）。', `gh repo create ${r.name.replace(/[^\w.-]/g, '-')} --private --source . --push`),
        step('届いたか確かめる。', 'git status -sb')],
      undo: [step('手元から本社の登録を外す（手元の駅はそのまま）。', 'git remote remove origin'),
        step('本社のリポジトリそのものは、GitHub の Settings → Danger Zone → Delete this repository で消せる。')],
      note: r.gitSizeMB > 100 ? `.git が ${r.gitSizeMB} MB ある。100 MB を超えるファイルが1つでも履歴にあると、GitHub は push を断る。` : null,
    });
  }

  // push していない駅
  if (hasRemote) {
    for (const b of r.branches) {
      const n = b.unpushed ?? (b.upstream ? b.ahead : null);
      if (b.upstream && b.ahead > 0) {
        add({
          id: 'unpushed', level: 'high', machine: M, path: P, sub: b.name,
          title: `${r.name}：${b.name} の駅 ${b.ahead} つを本社に届けていない`,
          detail: `${b.upstream} より ${b.ahead} 駅進んでいる（${r.lastFetch ?? '不明'} に最後に取り寄せた時点）。ほかの計算機からは見えない。`,
          chapters: ['ch4'],
          check: [cd, step('届けていない駅を見る。', `git log --oneline ${b.upstream}..${b.name}`)],
          fix: [step('その札に乗って届ける。', `git switch ${b.name}`), step('', 'git push')],
          undo: [step('届けた駅は本社から消さない（ほかの写しと食い違う）。間違いなら、打ち消す駅を建てて push する。', 'git revert HEAD'), step('', 'git push')],
        });
      } else if (!b.upstream && !b.gone && n !== 0) {
        add({
          id: 'local-branch', level: n ? 'high' : 'mid', machine: M, path: P, sub: b.name,
          title: n ? `${r.name}：札 ${b.name} は手元だけ（本社にない駅 ${n}）` : `${r.name}：札 ${b.name} は手元だけ`,
          detail: n ? `この札にしかない駅が ${n} つある。この計算機が壊れたら消える。` : 'この札は本社につながっていない（上流がない）。',
          chapters: ['ch4', 'ch3'],
          check: [cd, step('札の一覧と上流を見る。', 'git branch -vv'), step('本社にない駅を見る。', `git log --oneline ${b.name} --not --remotes`)],
          fix: [step('残すなら、札ごと本社へ届ける。', `git push -u origin ${b.name}`),
            step('要らない札なら消す（合流していない駅があると -d は断る。それでも消すなら -D。消した駅は git reflog で探せる）。', `git branch -d ${b.name}`)],
          undo: [step('届けた札を本社から消す。', `git push origin --delete ${b.name}`), step('消した札は、reflog で駅を探して作り直す。', `git branch ${b.name} 駅番号`)],
        });
      } else if (!b.upstream && n === 0 && b.name !== r.branch) {
        add({
          id: 'merged-branch', level: 'info', machine: M, path: P, sub: b.name,
          title: `${r.name}：札 ${b.name} の駅は全部本社にある（片付けてよい）`,
          detail: 'この札の駅は、本社のどこかの札からたどれる。用が済んでいれば消してよい。',
          chapters: ['ch3', 'ch5'],
          check: [cd, step('', 'git branch -vv')],
          fix: [step('消す。', `git branch -d ${b.name}`)],
          undo: [step('消した札は作り直せる（駅は本社にある）。', `git branch ${b.name} 駅番号`)],
        });
      }
      if (b.behind > 0) {
        add({
          id: 'behind', level: 'mid', machine: M, path: P, sub: b.name,
          title: `${r.name}：${b.name} が本社より ${b.behind} 駅遅れている`,
          detail: `${r.lastFetch ?? '不明'} に最後に取り寄せた時点。${b.ahead ? `手元も ${b.ahead} 駅進んでいるので、分かれている（pull で合流させる）。` : '作業を始める前に pull する。'}`,
          chapters: b.ahead ? ['ch4', 'ch3'] : ['ch4'],
          check: [cd, step('本社の最新を取り寄せて、差を見る。', 'git fetch'), step('', 'git status -sb')],
          fix: [step('その札に乗って取り込む。', `git switch ${b.name}`), step('', b.ahead ? 'git pull --no-rebase' : 'git pull')],
          undo: [step('pull した直後なら、取り込む前の駅に戻せる（変更がないことを確かめてから）。', 'git reset --hard ORIG_HEAD')],
        });
      }
      if (b.gone) {
        add({
          id: 'gone', level: 'info', machine: M, path: P, sub: b.name,
          title: `${r.name}：札 ${b.name} の本社の札が消えている`,
          detail: '本社で消した（申請書をマージして Delete branch した、など）札の写しが残っている。',
          chapters: ['ch5'], incident: 'stale-branches',
          check: [cd, step('', 'git branch -vv')],
          fix: [step('本社にない札の写しを片付け、手元の札も消す。', 'git fetch --prune'), step('', `git branch -d ${b.name}`)],
          undo: [step('消した札は reflog で駅を探して作り直せる。', 'git reflog')],
        });
      }
    }
  }

  if (r.dirty || r.untrackedFiles) {
    add({
      id: 'dirty', level: 'mid', machine: M, path: P,
      title: `${r.name}：まだ駅にしていない${[r.dirty ? `変更 ${r.dirty} 件` : '', r.untrackedFiles ? `新しいファイル ${r.untrackedFiles} 件` : ''].filter(Boolean).join('・')}`,
      detail: 'このまま別の計算機で作業すると食い違う。区切りでコミットする。入れないファイルなら .gitignore に書く。',
      chapters: ['ch1'],
      check: [cd, step('何が変わっているか見る。', 'git status'), step('', 'git diff --stat')],
      fix: [step('入れるファイルをホームに載せて駅を建てる（入れないものは .gitignore に書く）。', 'git add ファイル名'), step('', 'git commit -m "何をしたか"'),
        ...(hasRemote ? [step('本社に届ける。', 'git push')] : [])],
      undo: [step('建てた駅を取り消す（変更はファイルに残る）。push する前なら。', 'git reset --soft HEAD~1')],
    });
  }
  if (r.stashes) {
    add({
      id: 'stash', level: 'info', machine: M, path: P,
      title: `${r.name}：車庫に一時退避したもの（stash）が ${r.stashes} つ`,
      detail: '退避したまま忘れやすい。本社には届かない。',
      chapters: ['ch8'],
      check: [cd, step('', 'git stash list'), step('中身を見る。', 'git stash show -p stash@{0}')],
      fix: [step('要るなら戻す。', 'git stash pop'), step('要らないなら捨てる。', 'git stash drop stash@{0}')],
      undo: [step('捨てた直後なら、出てきた番号で取り戻せる。', 'git stash apply 番号')],
    });
  }

  // 本線の名前
  const hasMaster = r.branches.some((b) => b.name === 'master');
  const hasMain = r.branches.some((b) => b.name === 'main');
  if (hasMaster && !hasMain && usesMain) {
    add({
      id: 'master-branch', level: 'mid', machine: M, path: P,
      title: `${r.name}：本線の名前が master（ほかは main）`,
      detail: '同じ「本線」が名前違いで混ざると、push・pull の先を間違えやすい。',
      chapters: ['ch0', 'ch4'],
      check: [cd, step('', 'git branch -vv')],
      fix: [step('手元の札の名前を変える（駅は変わらない）。', 'git branch -m master main'),
        ...(hasRemote ? [step('本社にも main を届ける。', 'git push -u origin main'),
          step('GitHub の Settings → Default branch を main にしてから、本社の master を消す。', 'git push origin --delete master'),
          step('ほかの計算機の写しでは、名前を変えて上流を付け直す。', 'git branch -m master main && git fetch && git branch -u origin/main main')] : [])],
      undo: [step('名前を戻す。', 'git branch -m main master')],
    });
  }

  // 作者のメール
  const e = r.authorEmails;
  if (e && (e.other || e.placeholder)) {
    add({
      id: 'email-history', level: 'mid', machine: M, path: P,
      title: `${r.name}：履歴に${[e.other ? `公開用でないメール（${e.other} 駅）` : '', e.placeholder ? `仮のメール（${e.placeholder} 駅）` : ''].filter(Boolean).join('と')}`,
      detail: `${e.otherKinds > 1 ? `公開用でないメールが ${e.otherKinds} 種類混ざっている。` : ''}非公開のままならそのままでよい。公開する前に、これからの駅のメールを直す。すでに刻まれたものを消すには履歴の書き換えが要る（8章）。`,
      chapters: ['ch0', 'ch8'],
      check: [cd, step('駅に刻まれた名前とメールの一覧（画面にだけ出る。ゲームには貼らない）。', 'git shortlog -sne --all')],
      fix: [step('このリポジトリのこれからの駅を、公開用のメールにする（計算機全体なら --global）。', 'git config user.email "ID+ユーザー名@users.noreply.github.com"'),
        step('公開するなら、その前に「履歴の書き換え」（8章）で直すか、新しいリポジトリに今の中身だけを入れ直すかを決める。')],
      undo: [step('このリポジトリだけの設定を消す。', 'git config --unset user.email')],
    });
  }
  if (r.localEmail && !r.localEmail.isNoreply) {
    add({
      id: 'local-email', level: 'info', machine: M, path: P,
      title: `${r.name}：このリポジトリだけ、公開用でないメールに上書きしている`,
      detail: 'リポジトリの設定（--local）が、計算機全体の設定より優先される。',
      chapters: ['ch0'],
      check: [cd, step('', 'git config --local user.email')],
      fix: [step('上書きを消して、計算機全体の設定に任せる。', 'git config --local --unset user.email')],
      undo: [step('もう一度上書きする。', 'git config --local user.email "メール"')],
    });
  }

  // 大きいファイル
  if (r.bigFileCount) {
    const max = Math.max(...r.bigFiles.map((f) => f.sizeMB));
    const inHead = r.bigFiles.filter((f) => f.inHead);
    const f0 = inHead[0] ?? r.bigFiles[0];
    add({
      id: 'big-files', level: max >= 50 ? 'high' : 'mid', machine: M, path: P,
      title: `${r.name}：大きいファイルが ${r.bigFileCount} 個（最大 ${max} MB）`,
      detail: `${r.bigFiles.slice(0, 5).map((f) => `${f.path}（${f.sizeMB} MB${f.inHead ? '' : '・履歴だけ'}）`).join('、')}${r.bigFileCount > 5 ? ' ほか' : ''}。GitHub は 50 MB で警告し、100 MB を超えるファイルが履歴に1つでもあると push を断る。データ・モデルは Git の外に置き、置き場所を README に書く。`,
      chapters: ['ch7', 'ch6'],
      check: [cd, step('.git の大きさを見る。', 'git count-objects -vH'), step('今の版に入っているかを見る。', `git ls-files ${quotePath(f0.path)}`)],
      fix: inHead.length
        ? [step('Git の管理から外す（ファイルそのものは消えない）。', `git rm --cached ${quotePath(f0.path)}`),
          step('.gitignore に書いて、二度と入らないようにする（フォルダごとなら data/ のように）。'),
          step('', 'git commit -m "大きいファイルを Git の外へ"'),
          step('履歴には残る。本社に上げる前に履歴から消すなら、8章の履歴の書き換え（git filter-repo）。')]
        : [step('今の版には入っていない（履歴にだけある）。本社に上げる前に履歴から消すなら、8章の履歴の書き換え。上げたあとなら、そのままにして .gitignore を確かめる。')],
      undo: inHead.length ? [step('もう一度 Git に入れる。', `git add -f ${quotePath(f0.path)}`)] : [],
      note: gh ? null : (max >= 100 ? 'このまま本社に上げようとすると断られる。' : null),
    });
  }

  // 入れるべきでないもの
  if (r.riskyFileCount) {
    const kinds = {};
    for (const f of r.riskyFiles) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
    const key = r.riskyFiles.find((f) => f.kind === 'key');
    const f0 = key ?? r.riskyFiles.find((f) => f.inHead) ?? r.riskyFiles[0];
    add({
      id: key ? 'secret-files' : 'risky-files', level: key ? 'high' : 'mid', machine: M, path: P,
      title: `${r.name}：入れるべきでないもの（${Object.entries(kinds).map(([k, n]) => `${KIND_TEXT[k] ?? k} ${n}`).join('・')}）`,
      detail: `${r.riskyFiles.slice(0, 5).map((f) => `${f.path}${f.inHead ? '' : '（履歴だけ）'}`).join('、')}${r.riskyFileCount > 5 ? ' ほか' : ''}。${key ? '鍵は、見られたら終わり。履歴から消すより先に、鍵そのものを無効にして作り直す。' : '論文の PDF は他人の著作物で、公開リポジトリに置けない。データ・モデルは大きくなりやすい。'}`,
      chapters: key ? ['ch8'] : ['ch7'],
      incident: key ? 'secret-committed' : undefined,
      check: [cd, step('今の版に入っているかを見る。', `git ls-files ${quotePath(f0.path)}`)],
      fix: [
        ...(key ? [step('まず、その鍵・トークンを発行元で無効にして作り直す（GitHub なら Settings → Developer settings など）。')] : []),
        step('Git の管理から外す（ファイルそのものは消えない）。', `git rm --cached ${quotePath(f0.path)}`),
        step(`.gitignore に書く（例：${f0.kind === 'document' ? '*.pdf' : f0.kind === 'key' ? '.env' : f0.kind === 'model' ? '*.ckpt' : 'data/'}）。`),
        step('', 'git commit -m "入れるべきでないものを外す"'),
      ],
      undo: [step('もう一度入れる。', `git add -f ${quotePath(f0.path)}`)],
    });
  }

  if (r.detached) {
    add({
      id: 'detached', level: 'info', machine: M, path: P,
      title: `${r.name}：札から外れて駅に乗っている（detached HEAD）`,
      detail: 'このまま駅を建てると、札がないので見失いやすい。',
      chapters: ['ch3'], incident: 'detached-commit',
      check: [cd, step('', 'git status')],
      fix: [step('本線に戻る。', `git switch ${r.remoteDefault ?? 'main'}`)],
      undo: [step('元の駅に戻る。', 'git switch --detach 駅番号')],
    });
  }

  if (hasRemote && r.commits && (!r.lastFetch || daysBetween(r.lastFetch, m.scannedAt) > 30)) {
    add({
      id: 'stale-fetch', level: 'info', machine: M, path: P,
      title: `${r.name}：本社の様子を ${r.lastFetch ? `${daysBetween(r.lastFetch, m.scannedAt)} 日` : '一度も'}取り寄せていない`,
      detail: '進み・遅れの数は、最後に fetch した時点の本社と比べたもの。古いと当てにならない。',
      chapters: ['ch4'],
      check: [cd, step('本社の最新を取り寄せる（手元の札は動かない）。', 'git fetch')],
      fix: [step('取り寄せたあと、もう一度道具で読み込む。')],
      undo: [],
    });
  }

  if (r.nestedIn) {
    add({
      id: 'nested', level: 'info', machine: M, path: P,
      title: `${r.name}：別のフォルダ（${r.nestedIn}）の中にあるリポジトリ`,
      detail: '外側も Git なら、外側の .gitignore に入れるか、submodule にするかを決める。外側が Git でなければ問題ない。',
      chapters: ['ch6'],
      check: [step('外側で見る。', cdCmd(r.nestedIn)), step('', 'git status')],
      fix: [step('外側が Git なら、.gitignore にこのフォルダを書く。')],
      undo: [],
    });
  }
}

function daysBetween(a, b) {
  const t1 = Date.parse(a);
  const t2 = Date.parse(b);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

/** Git で管理していないフォルダ */
function untrackedDiag(m, u, add) {
  const win = isWin(m);
  const big = u.sizeMB > 100 || u.filesCapped;
  add({
    id: 'untracked', level: u.codeFiles ? 'mid' : 'info', machine: m.machine, path: u.path,
    title: `${u.name}：Git で管理していない${u.codeFiles ? '（コードがある）' : ''}`,
    detail: `${u.filesCapped ? `ファイル ${u.files} 個以上` : `ファイル ${u.files} 個`}・${u.sizeMB} MB${u.filesCapped ? ' 以上' : ''}${u.containsRepos ? `・中にリポジトリが ${u.containsRepos} つ` : ''}。${u.codeFiles ? '変更の記録もバックアップもない。' : '文書や資料の置き場なら Git でなくてもよい（それなら「対象外にする」）。'}`,
    chapters: ['ch6', 'ch1'],
    check: [step(`${m.machine} の ${u.path} に入る。`, cdCmd(u.path)), step('中身と大きさを見る。', win ? 'Get-ChildItem' : 'du -sh * | sort -h | tail')],
    fix: [
      step('Git に入れるもの（コード・設定・文書）と、入れないもの（データ・モデル・ログ・論文の PDF）を決める。'),
      step('入れないものを .gitignore に書く（例：data/・checkpoints/・logs/・*.pdf）。'),
      step('Git を始める（ファイルは動かない。.git が増えるだけ）。', 'git init'),
      step('入るものを確かめる（大きいものが出たら .gitignore を直す）。', 'git status'),
      step('', 'git add .'),
      step('', 'git commit -m "最初の駅"'),
      step('本社に非公開で上げる。', `gh repo create ${u.name.replace(/[^\w.-]/g, '-')} --private --source . --push`),
    ],
    undo: [step('.git フォルダを消せば、ただのフォルダに戻る（ファイルは消えない。中を確かめてから）。', win ? 'Remove-Item -Recurse -Force .git' : 'rm -rf .git')],
    note: [
      big ? '大きいフォルダ。git add . の前に、必ず git status で入るものを確かめる。' : null,
      u.containsRepos ? '中にあるリポジトリ（借りたものなど）は、.gitignore で外すか submodule にする。' : null,
      m.kind === 'server' ? '計算に使っているフォルダなら、動いている計算を確かめてから（ジョブの一覧：qstat・ps など）。git init はファイルを動かさないが、名前や置き場所を変えると計算が止まる。' : null,
    ].filter(Boolean).join(' ') || null,
  });
}

/** 中身のない .git */
function brokenDiag(m, b, add) {
  const win = isWin(m);
  const target = b.path === '~' ? '~/.git' : `${b.path}/.git`;
  add({
    id: 'broken-git', level: 'info', machine: m.machine, path: b.path,
    title: `${b.path}：中身のない .git フォルダがある`,
    detail: 'git init しかけた跡など。Git は「リポジトリではない」とみなす。紛らわしいので、空なら消す。',
    chapters: ['ch1'],
    check: [step('中身が空かを見る。', win ? `Get-ChildItem -Force ${target}` : `ls -la ${target}`)],
    fix: [step('空のフォルダだけを消す（中身があると断られるので安全）。', win ? `Remove-Item ${target}` : `rmdir ${target}`)],
    undo: [step('空のフォルダなので、戻す必要はない。')],
  });
}

// ------------------------------------------------------------
// 出発点との比べ・実地ミッションの判定
// ------------------------------------------------------------

/** 今の設定で、出発点と今の診断を比べる */
export function compareStart(net, opts = {}) {
  const o = { owner: net.owner, ignore: net.ignore, plan: net.plan, ...opts };
  const machines = Object.keys(net.latest);
  const now = diagnose(Object.values(net.latest), o);
  const start = diagnose(machines.map((k) => net.start[k] ?? net.latest[k]), o);
  const nowKeys = new Set(now.map((d) => d.key));
  const startKeys = new Set(start.map((d) => d.key));
  // 読み直した計算機の分だけ比べる（出発点と同じ読み込みなら比べようがない）
  const rescanned = new Set(machines.filter((k) => net.start[k] && net.start[k].scannedAt !== net.latest[k].scannedAt));
  const fixed = start.filter((d) => !nowKeys.has(d.key) && (rescanned.has(d.machine) || !d.machine));
  const added = now.filter((d) => !startKeys.has(d.key));
  const serious = (list) => list.filter((d) => d.level !== 'info').length;
  return { start, now, fixed, added, rescanned: [...rescanned], startCount: serious(start), nowCount: serious(now) };
}

/**
 * 6章の実地ミッション：路線網を読み込み、診断を1つ以上直して読み込み直したら合格。
 * @returns {{ pass, items: [{ level, text }], facts }}
 */
export function judgeNetmap(net, opts = {}) {
  const machines = Object.keys(net.latest ?? {});
  const items = [];
  if (!machines.length) {
    items.push({ level: 'ng', text: 'まだ路線網を読み込んでいません。道具（git-map.py）の出力を「自分の路線網」で読み込んでください。' });
    return { pass: false, items, facts: { machines: 0 } };
  }
  items.push({ level: 'ok', text: `路線網を ${machines.length} 台ぶん読み込みました（出発点として残してあります）。` });
  if (machines.length < 2) items.push({ level: 'warn', text: '研究室の計算機など、ほかの計算機も読み込むと、写しどうしのつながりが見えます。' });
  else items.push({ level: 'ok', text: `計算機 ${machines.length} 台の写しどうしをつなげて見られます。` });
  const c = compareStart(net, opts);
  const fixedSerious = c.fixed.filter((d) => d.level !== 'info');
  if (!c.rescanned.length) {
    items.push({ level: 'ng', text: '診断を1つ直したら、道具をもう一度動かして読み込み直してください（出発点と比べます）。' });
  } else if (c.fixed.length) {
    items.push({ level: 'ok', text: `直した診断：${c.fixed.length} 件（「先に直す」「直すとよい」のうち ${fixedSerious.length} 件）。` });
  } else {
    items.push({ level: 'ng', text: '読み込み直しましたが、出発点から減った診断がまだありません。手順書のどれか1つを直してから、もう一度。' });
  }
  if (c.added.length) items.push({ level: 'warn', text: `出発点にはなかった診断が ${c.added.length} 件増えています（新しく作ったリポジトリなど）。` });
  const pass = c.rescanned.length > 0 && (c.fixed.length > 0 || c.nowCount === 0);
  return {
    pass,
    items,
    facts: { machines: machines.length, startCount: c.startCount, nowCount: c.nowCount, fixed: c.fixed.length },
  };
}
