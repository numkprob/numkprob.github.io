// ============================================================
// 練習場の「画面の中の PC」：ファイル置き場・シェル（cd・ls・cat・echo…）・git
// 画面（terminal.js）からは exec(1行) だけを呼ぶ。結果は文字の行と「画面への頼みごと」で返す。
// 中身はすべて JSON にできるので、そのままセーブに入れられる（toJSON / new Sandbox(data)）。
// ============================================================

import { c, stripAnsi } from './ansi.js';
import {
  VirtualFS, HOME, resolvePath, displayPath, relativeTo, relativePath, dirname, basename,
} from './fs.js';
import {
  GitError, worktree, currentBranch, headCommit, short, branchNames, commitFiles, makeIgnore, worktreeHashes,
  subject, remoteRefs, remoteNames, remoteUrl, upstreamOf, aheadBehind,
} from './repo.js';
import { hubFor, hubView } from './hub.js';
import * as basic from './commands/basic.js';
import * as history from './commands/history.js';
import * as branching from './commands/branch.js';
import { merge } from './commands/merge.js';
import * as undo from './commands/undo.js';
import * as remoteCmds from './commands/remote.js';
import { gh } from './commands/gh.js';

export const PRACTICE_DIR = `${HOME}/practice`;
const SANDBOX_VERSION = 1;

const GIT_COMMANDS = {
  init: basic.init,
  config: basic.config,
  status: basic.status,
  add: basic.add,
  rm: basic.rm,
  commit: basic.commit,
  'hash-object': basic.hashObjectCmd,
  log: history.log,
  reflog: history.reflog,
  show: history.show,
  diff: history.diff,
  branch: branching.branch,
  switch: branching.switchCmd,
  checkout: branching.checkout,
  merge,
  restore: undo.restore,
  reset: undo.reset,
  revert: undo.revert,
  remote: remoteCmds.remote,
  clone: remoteCmds.clone,
  fetch: remoteCmds.fetch,
  pull: remoteCmds.pull,
  push: remoteCmds.push,
};

/** 設計書にあり、あとの段階で使えるようになるコマンド */
const LATER = {
  tag: 5, stash: 5, 'cherry-pick': 5, rebase: 5, 'cat-file': 5,
};

export class Sandbox {
  /**
   * @param {Object|null} data セーブから読んだ中身（null なら新しく作る）
   * @param {{ now?: () => number, tz?: number }} options 時計（テストで固定するため）と、タイムゾーン（分）
   */
  constructor(data = null, options = {}) {
    this.now = options.now ?? (() => Date.now());
    this.tz = options.tz ?? -new Date().getTimezoneOffset();
    if (data && data.v === SANDBOX_VERSION) {
      this.fs = new VirtualFS(data.fs);
      this.repos = data.repos ?? {};
      this.cwd = data.cwd ?? PRACTICE_DIR;
      this.oldpwd = data.oldpwd ?? null;
      this.config = data.config ?? defaultConfig();
      this.history = data.history ?? [];
      this.hub = data.hub ?? {};
      if (!this.fs.isDir(this.cwd)) this.cwd = HOME;
    } else {
      this.fs = new VirtualFS();
      this.fs.mkdirp(PRACTICE_DIR);
      this.repos = {};
      this.cwd = PRACTICE_DIR;
      this.oldpwd = null;
      this.config = defaultConfig();
      this.history = [];
      this.hub = {};       // 本社（GitHub）の模型（hub.js）
    }
  }

  toJSON() {
    return {
      v: SANDBOX_VERSION, fs: this.fs.toJSON(), repos: this.repos, cwd: this.cwd, oldpwd: this.oldpwd,
      config: this.config, history: this.history.slice(-100), hub: this.hub,
    };
  }

  /** cwd を含むリポジトリ（いちばん内側） */
  findRepo(dir = this.cwd) {
    let best = null;
    for (const root of Object.keys(this.repos)) {
      if (relativeTo(root, dir) !== null && (!best || root.length > best.length)) best = root;
    }
    return best ? this.repos[best] : null;
  }

  /** プロンプトに出す情報：~/practice (main) */
  prompt() {
    const repo = this.findRepo();
    let branch = null;
    if (repo) {
      const b = currentBranch(repo);
      branch = b ?? `(${short(headCommit(repo))}...)`;
      if (repo.mergeHead) branch += '|MERGING';
    }
    return { path: displayPath(this.cwd), branch };
  }

  // ----------------------------------------------------------
  // 1行を実行する
  // ----------------------------------------------------------

  /**
   * @returns {Promise<{ lines: { text: string, err: boolean }[], code: number, effects: Object[] }>}
   */
  async exec(line) {
    const result = { lines: [], code: 0, effects: [] };
    const trimmed = line.trim();
    if (!trimmed) return result;
    this.history.push(trimmed);
    if (this.history.length > 100) this.history.shift();

    let tokens;
    try {
      tokens = tokenize(trimmed);
    } catch (e) {
      result.lines.push({ text: e.message, err: true });
      result.code = 2;
      return result;
    }
    // ; と && と || で区切って、順に動かす
    let list = [];
    const groups = [];
    for (const t of tokens) {
      if (t.op === ';' || t.op === '&&' || t.op === '||') { groups.push({ words: list, next: t.op }); list = []; }
      else list.push(t);
    }
    groups.push({ words: list, next: null });

    let prev = null;
    for (const g of groups) {
      if (prev === '&&' && result.code !== 0) break;
      if (prev === '||' && result.code === 0) break;
      if (g.words.length) result.code = await this.runSimple(g.words, result);
      prev = g.next;
    }
    return result;
  }

  async runSimple(tokens, result) {
    // 書き出し先（> と >>）を取り出す
    let redirect = null;
    const words = [];
    for (let k = 0; k < tokens.length; k++) {
      const t = tokens[k];
      if (t.op === '>' || t.op === '>>') {
        const target = tokens[k + 1];
        if (!target || target.op) {
          result.lines.push({ text: "bash: syntax error near unexpected token `newline'", err: true });
          return 2;
        }
        redirect = { append: t.op === '>>', path: resolvePath(this.cwd, target.word) };
        k++;
      } else if (t.op === '|') {
        result.lines.push({ text: '（模型）| （パイプ）はまだ使えません。コマンドを1つずつ打ってください。', err: true });
        return 2;
      } else {
        words.push(...this.expand(t));
      }
    }
    if (!words.length) return 0;

    const captured = [];
    let trailing = true;
    const io = {
      noNewline: () => { trailing = false; },
      out: (text) => (redirect ? captured.push(stripAnsi(text)) : result.lines.push({ text, err: false })),
      err: (text) => result.lines.push({ text, err: true }),
      effect: (e) => result.effects.push(e),
    };
    const [cmd, ...args] = words;
    let code;
    try {
      code = await this.runCommand(cmd, args, io);
    } catch (e) {
      if (e instanceof GitError) {
        e.lines.forEach((l) => io.err(l));
        code = e.code;
      } else {
        io.err(`（模型の不具合）${e.message}`);
        console.error(e); // eslint-disable-line no-console
        code = 1;
      }
    }
    if (redirect) {
      const fs = this.fs;
      if (fs.isDir(redirect.path)) { io.err(`bash: ${basename(redirect.path)}: Is a directory`); return 1; }
      if (!fs.isDir(dirname(redirect.path))) { io.err(`bash: ${displayPath(redirect.path)}: No such file or directory`); return 1; }
      const text = captured.length ? `${captured.join('\n')}${trailing ? '\n' : ''}` : '';
      const before = redirect.append && fs.isFile(redirect.path) ? fs.read(redirect.path) : '';
      fs.write(redirect.path, before + text);
    }
    return code ?? 0;
  }

  /** ~ と * を展開する（引用符で囲んだものはそのまま） */
  expand(t) {
    let w = t.word;
    if (!t.quoted && (w === '~' || w.startsWith('~/'))) w = HOME + w.slice(1);
    if (!t.quoted && /[*?]/.test(w)) {
      const abs = resolvePath(this.cwd, w);
      const dir = dirname(abs);
      const re = new RegExp(`^${basename(abs).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
      const hits = this.fs.list(dir).filter((e) => re.test(e.name) && !e.name.startsWith('.')).map((e) => e.name);
      if (hits.length) {
        const prefix = w.includes('/') ? w.slice(0, w.lastIndexOf('/') + 1) : '';
        return hits.map((n) => prefix + n);
      }
    }
    return [w];
  }

  async runCommand(cmd, args, io) {
    const fs = this.fs;
    const p = (x) => resolvePath(this.cwd, x);
    switch (cmd) {
      case 'git': return this.runGit(args, io);
      case 'gh': return gh(this.makeCtx(io), args);
      case 'pwd': io.out(this.cwd); return 0;
      case 'cd': {
        let target = args[0] ?? '~';
        if (target === '-') {
          if (!this.oldpwd) { io.err('bash: cd: OLDPWD not set'); return 1; }
          target = this.oldpwd;
          io.out(this.oldpwd);
        }
        const abs = p(target);
        if (fs.isFile(abs)) { io.err(`bash: cd: ${args[0]}: Not a directory`); return 1; }
        if (!fs.isDir(abs)) { io.err(`bash: cd: ${args[0]}: No such file or directory`); return 1; }
        this.oldpwd = this.cwd;
        this.cwd = abs;
        return 0;
      }
      case 'ls': {
        const all = args.some((a) => /^-[a-zA-Z]*a/.test(a));
        const targets = args.filter((a) => !a.startsWith('-'));
        let code = 0;
        const show = (dir) => {
          const names = [];
          if (all && this.repos[dir]) names.push(c.boldBlue('.git/'));
          for (const e of fs.list(dir)) {
            if (e.name.startsWith('.') && !all) continue;
            names.push(e.dir ? c.boldBlue(`${e.name}/`) : e.name);
          }
          if (names.length) io.out(names.join('  '));
        };
        if (!targets.length) show(this.cwd);
        for (const t of targets) {
          const abs = p(t);
          if (fs.isDir(abs)) {
            if (targets.length > 1) io.out(`${t}:`);
            show(abs);
          } else if (fs.isFile(abs)) io.out(t);
          else { io.err(`ls: cannot access '${t}': No such file or directory`); code = 2; }
        }
        return code;
      }
      case 'cat': {
        if (!args.length) { io.err('（模型）cat のあとにファイルの名前を書いてください。例：cat README.md'); return 1; }
        let code = 0;
        for (const a of args) {
          const abs = p(a);
          const peek = this.peekGitDir(abs);
          if (peek !== null) { io.out(peek); continue; }
          if (fs.isDir(abs)) { io.err(`cat: ${a}: Is a directory`); code = 1; continue; }
          if (!fs.isFile(abs)) { io.err(`cat: ${a}: No such file or directory`); code = 1; continue; }
          const text = fs.read(abs);
          if (text === '') continue;
          for (const l of (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n')) io.out(l);
        }
        return code;
      }
      case 'echo': {
        let rest = [...args];
        let newline = true;
        let escapes = false;
        while (rest.length && /^-[ne]+$/.test(rest[0])) {
          if (rest[0].includes('n')) newline = false;
          if (rest[0].includes('e')) escapes = true;
          rest = rest.slice(1);
        }
        let text = rest.join(' ');
        if (escapes) text = text.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
        // 改行なし（-n）は、書き出すときだけ意味がある。画面にはそのまま出す
        if (!newline) { io.out(text); io.noNewline(); return 0; }
        for (const l of text.split('\n')) io.out(l);
        return 0;
      }
      case 'touch': {
        for (const a of args) {
          const abs = p(a);
          if (fs.exists(abs)) continue;
          if (!fs.write(abs, '')) { io.err(`touch: cannot touch '${a}': No such file or directory`); return 1; }
        }
        return 0;
      }
      case 'mkdir': {
        const deep = args.includes('-p');
        for (const a of args.filter((x) => !x.startsWith('-'))) {
          const abs = p(a);
          if (fs.exists(abs)) { if (!deep) { io.err(`mkdir: cannot create directory '${a}': File exists`); return 1; } continue; }
          if (!deep && !fs.isDir(dirname(abs))) { io.err(`mkdir: cannot create directory '${a}': No such file or directory`); return 1; }
          fs.mkdirp(abs);
        }
        return 0;
      }
      case 'rm': {
        const flags = args.filter((a) => a.startsWith('-')).join('');
        const recursive = /[rR]/.test(flags);
        const force = flags.includes('f');
        let code = 0;
        for (const a of args.filter((x) => !x.startsWith('-'))) {
          const abs = p(a);
          if (basename(abs) === '.git' && this.repos[dirname(abs)]) {
            if (!recursive) { io.err(`rm: cannot remove '${a}': Is a directory`); code = 1; continue; }
            delete this.repos[dirname(abs)]; // 台帳ごと消す（リポジトリでなくなる）
            continue;
          }
          if (fs.isDir(abs)) {
            if (!recursive) { io.err(`rm: cannot remove '${a}': Is a directory`); code = 1; continue; }
            if (relativeTo(abs, this.cwd) !== null) { io.err(`rm: refusing to remove '${a}'（今いるフォルダは消せません）`); code = 1; continue; }
            fs.removeDir(abs);
            for (const root of Object.keys(this.repos)) if (relativeTo(abs, root) !== null) delete this.repos[root];
          } else if (fs.isFile(abs)) fs.removeFile(abs);
          else if (!force) { io.err(`rm: cannot remove '${a}': No such file or directory`); code = 1; }
        }
        return code;
      }
      case 'mv': {
        const [from, to] = args;
        if (!from || !to) { io.err('mv: missing file operand'); return 1; }
        const src = p(from);
        let dst = p(to);
        if (!fs.isFile(src)) { io.err(`mv: cannot stat '${from}': No such file or directory`); return 1; }
        if (fs.isDir(dst)) dst = `${dst}/${basename(src)}`;
        if (!fs.write(dst, fs.read(src))) { io.err(`mv: cannot move '${from}' to '${to}': No such file or directory`); return 1; }
        fs.removeFile(src);
        return 0;
      }
      case 'edit': case 'code': case 'nano': case 'vim': case 'vi': case 'notepad': {
        if (!args[0]) { io.err(`（模型）${cmd} のあとにファイルの名前を書いてください。例：${cmd} README.md`); return 1; }
        const abs = p(args[0]);
        if (fs.isDir(abs)) { io.err(`（模型）${args[0]} はフォルダです。ファイルの名前を指定してください。`); return 1; }
        if (!fs.isDir(dirname(abs))) { io.err(`（模型）${args[0]} を置くフォルダがありません。先に mkdir で作ってください。`); return 1; }
        io.effect({ open: abs });
        return 0;
      }
      case 'clear': io.effect({ clear: true }); return 0;
      case 'help': helpLines().forEach((l) => io.out(l)); return 0;
      default:
        io.err(`bash: ${cmd}: command not found`);
        io.err('（模型）使えるコマンドは help で見られます。');
        return 127;
    }
  }

  /** cat .git/HEAD や cat .git/refs/heads/main で、台帳の中を少しのぞける */
  peekGitDir(abs) {
    for (const [root, repo] of Object.entries(this.repos)) {
      const rel = relativeTo(`${root}/.git`, abs);
      if (rel === null) continue;
      if (rel === 'HEAD') return repo.head.startsWith('ref: ') ? repo.head : repo.head;
      if (rel.startsWith('refs/heads/') && repo.refs[rel]) return repo.refs[rel];
      if (rel === 'ORIG_HEAD' && repo.origHead) return repo.origHead;
      if (rel === 'MERGE_HEAD' && repo.mergeHead) return repo.mergeHead;
    }
    return null;
  }

  // ----------------------------------------------------------
  // git
  // ----------------------------------------------------------
  async runGit(args, io) {
    const [sub, ...rest] = args;
    if (!sub || sub === '--help' || sub === 'help' || sub === '-h') {
      gitHelpLines().forEach((l) => io.out(l));
      return sub ? 0 : 1;
    }
    if (sub === '--version' || sub === 'version') { io.out('git version 2.47.0 (Branch Line の模型)'); return 0; }
    const fn = GIT_COMMANDS[sub];
    if (!fn) {
      if (LATER[sub]) {
        io.err(`（模型）git ${sub} はまだ使えません。段階${LATER[sub]}で使えるようになります。`);
        return 1;
      }
      io.err(`git: '${sub}' is not a git command. See 'git --help'.`);
      return 1;
    }
    return fn(this.makeCtx(io), rest);
  }

  makeCtx(io) {
    const sb = this;
    const cwd = this.cwd;
    const repo = this.findRepo();
    const cwdRel = repo ? relativeTo(repo.root, cwd) : '';
    const resolve = (x) => resolvePath(cwd, x);
    return {
      sb, cwd, repo, cwdRel,
      out: io.out,
      err: io.err,
      resolve,
      needRepo() {
        if (!repo) throw new GitError('fatal: not a git repository (or any of the parent directories): .git', 128);
        return repo;
      },
      /** 打った名前を、リポジトリの一番上から見たパスにする */
      repoPath(s) {
        const rel = relativeTo(repo.root, resolve(s));
        if (rel === null) throw new GitError(`fatal: ${s}: '${s}' is outside repository at '${repo.root}'`, 128);
        return rel;
      },
      rel: (p) => relativePath(cwdRel, p),
      pathExists: (s) => sb.fs.exists(resolve(s)),
      files: (r) => worktree(sb.fs, r, Object.keys(sb.repos)),
      writeFile: (r, rel, content) => sb.fs.writeDeep(`${r.root}/${rel}`, content),
      removeFile: (r, rel) => {
        const abs = `${r.root}/${rel}`;
        sb.fs.removeFile(abs);
        sb.fs.pruneEmpty(dirname(abs), r.root);
      },
      config: (key) => repo?.config[key] ?? sb.config[key],
      sig() {
        const get = (k) => repo?.config[k] ?? sb.config[k];
        return { name: get('user.name'), email: get('user.email'), time: Math.floor(sb.now() / 1000), tz: sb.tz };
      },
      git: (a) => sb.runGit(a, io),
    };
  }

  // ----------------------------------------------------------
  // エディタから
  // ----------------------------------------------------------

  readFile(abs) { return this.fs.isFile(abs) ? this.fs.read(abs) : null; }

  /** エディタで保存（フォルダがなければ false） */
  writeFile(abs, content) { return this.fs.write(abs, content); }

  // ----------------------------------------------------------
  // 図のための情報（路線図と3つの場所）
  // ----------------------------------------------------------
  async view() {
    const repo = this.findRepo() ?? Object.values(this.repos)[0] ?? null;
    const base = { cwd: this.cwd, prompt: this.prompt(), repo: null };
    if (!repo) return base;

    const head = headCommit(repo);
    const branches = branchNames(repo).map((name) => ({ name, hash: repo.refs[`refs/heads/${name}`] }));

    // 生きている駅（札か HEAD からたどれる）と、運行記録からしかたどれない駅
    const live = new Set();
    const walk = (h, set) => {
      const stack = [h];
      while (stack.length) {
        const x = stack.pop();
        if (!x || set.has(x) || !repo.objects[x]) continue;
        set.add(x);
        stack.push(...repo.objects[x].parents);
      }
    };
    for (const b of branches) walk(b.hash, live);
    const remotes = remoteRefs(repo).map((r) => ({ name: r.name, hash: r.hash }));
    for (const r of remotes) walk(r.hash, live);
    if (head) walk(head, live);
    if (repo.mergeHead) walk(repo.mergeHead, live);
    const lost = new Set();
    for (const e of repo.reflog) if (!live.has(e.to)) walk(e.to, lost);
    if (repo.origHead && !live.has(repo.origHead)) walk(repo.origHead, lost);
    for (const h of live) lost.delete(h);

    const commits = [...live, ...lost].map((hash) => {
      const cm = repo.objects[hash];
      return {
        hash, parents: cm.parents, subject: subject(cm.message), message: cm.message,
        time: cm.author.time, order: repo.order[hash], lost: lost.has(hash),
      };
    }).sort((x, y) => x.order - y.order);

    // 3つの場所
    const filesMap = worktree(this.fs, repo, Object.keys(this.repos));
    const wt = await worktreeHashes(filesMap);
    const headFiles = commitFiles(repo, head);
    const ignore = makeIgnore(filesMap['.gitignore']);
    const paths = [...new Set([...Object.keys(wt), ...Object.keys(repo.index), ...Object.keys(headFiles), ...Object.keys(repo.conflicts)])].sort();
    const files = paths.map((path) => {
      const w = wt[path] ?? null;
      const i = repo.index[path] ?? null;
      const hd = headFiles[path] ?? null;
      const conflict = !!repo.conflicts[path];
      let wtState = 'same';
      if (conflict) wtState = w ? 'conflict' : 'deleted';
      else if (!i && w) wtState = ignore(path) ? 'ignored' : 'untracked';
      else if (i && !w) wtState = 'deleted';
      else if (i && w !== i) wtState = 'modified';
      let idxState = 'same';
      if (conflict) idxState = 'conflict';
      else if (i !== hd) idxState = i ? 'staged' : 'staged-delete';
      return { path, wt: w, idx: i, head: hd, conflict, wtState, idxState };
    });

    return {
      ...base,
      repo: {
        root: repo.root,
        rootDisplay: displayPath(repo.root),
        head: { branch: currentBranch(repo), hash: head, detached: !repo.head.startsWith('ref: ') },
        branches,
        commits,
        mergeHead: repo.mergeHead,
        origHead: repo.origHead,
        files,
        // ステージに載せた変更がある（次の git commit で駅が建つ）か、合流の途中
        pending: files.some((f) => f.idxState !== 'same') || !!repo.mergeHead,
        reflog: repo.reflog.slice(-5).reverse(),
        remotes,
        upstream: this.upstreamInfo(repo),
        hub: this.hubOf(repo),
      },
    };
  }
}

/** 図のための補い（Sandbox のメソッドにする） */
Sandbox.prototype.hubOf = function hubOf(repo) {
  const names = remoteNames(repo);
  const name = names.includes('origin') ? 'origin' : names[0];
  const h = name ? hubFor(this, remoteUrl(repo, name)) : null;
  if (h) return { remote: name, ...hubView(h) };
  // まだ登録していないが、本社に路線網が1つだけある（gh repo create の直後）
  const all = Object.values(this.hub ?? {});
  return !name && all.length === 1 ? { remote: null, ...hubView(all[0]) } : null;
};

/** 今のブランチの上流と、進み・遅れ（追跡ブランチと比べる。fetch しないと新しくならない） */
Sandbox.prototype.upstreamInfo = function upstreamInfo(repo) {
  const up = upstreamOf(repo, currentBranch(repo));
  if (!up) return null;
  const theirs = repo.refs[up.ref];
  const ours = headCommit(repo);
  if (!theirs || !ours) return { name: up.name, gone: !theirs, ahead: 0, behind: 0 };
  return { name: up.name, gone: false, ...aheadBehind(repo, ours, theirs) };
};

function defaultConfig() {
  // 練習場の名前とメール。メールは example.com（例に使うための、実在しない宛先）
  return { 'user.name': 'Trainee', 'user.email': 'trainee@example.com', 'init.defaultbranch': 'main' };
}

// ------------------------------------------------------------
// 1行を言葉に分ける（引用符・\・演算子 > >> && || ; |）
// ------------------------------------------------------------
export function tokenize(line) {
  const tokens = [];
  let word = null;
  let quoted = false;
  const push = () => {
    if (word !== null) tokens.push({ word, quoted });
    word = null;
    quoted = false;
  };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' || ch === "'") {
      const close = line.indexOf(ch, i + 1);
      let end = close;
      if (ch === '"') {
        // \" は閉じる引用符とみなさない
        end = i + 1;
        while (end < line.length && line[end] !== '"') end += line[end] === '\\' ? 2 : 1;
        if (end >= line.length) end = -1;
      }
      if (end < 0) throw new Error(`（模型）引用符 ${ch} が閉じていません。最後に ${ch} を付けてください。`);
      let inner = line.slice(i + 1, end);
      if (ch === '"') inner = inner.replace(/\\(["\\$`])/g, '$1');
      word = (word ?? '') + inner;
      quoted = true;
      i = end;
    } else if (/\s/.test(ch)) {
      push();
    } else if (ch === '\\' && i + 1 < line.length) {
      word = (word ?? '') + line[++i];
      quoted = true;
    } else if ('&|;>'.includes(ch)) {
      push();
      const two = line.slice(i, i + 2);
      if (two === '&&' || two === '||' || two === '>>') { tokens.push({ op: two }); i++; }
      else if (ch === '&') throw new Error('（模型）& だけの書き方（裏で動かす）は使えません。&& なら使えます。');
      else tokens.push({ op: ch });
    } else {
      word = (word ?? '') + ch;
    }
  }
  push();
  return tokens;
}

function helpLines() {
  return [
    c.bold('練習場で使えるコマンド（模型）'),
    '',
    c.bold('Git'),
    '  git init / status / add / rm / commit / log / diff / show',
    '  git branch / switch / checkout / merge / restore / reset / revert / reflog',
    '  git remote / clone / fetch / pull / push',
    '  git config / hash-object      （git help でくわしく）',
    '  gh repo / issue / pr          GitHub の画面の操作の代わり（gh でくわしく）',
    '',
    c.bold('ファイルとフォルダ'),
    '  pwd              今いるフォルダを表示',
    '  ls [-a]          フォルダの中を表示（-a で .git なども）',
    '  cd <フォルダ>     フォルダを移る（cd .. で1つ上、cd ~ でホーム）',
    '  cat <ファイル>    中身を表示',
    '  echo 文字 > a.txt   ファイルに書く（>> なら最後に足す）',
    '  edit <ファイル>    エディタで開く（code・nano・vim でも同じ）',
    '  touch / mkdir / rm / mv / clear',
    '',
    '↑↓ で前に打ったコマンドを呼び出せます。',
  ];
}

function gitHelpLines() {
  return [
    'usage: git <command> [<args>]',
    '',
    c.bold('始める'),
    '   init       台帳（.git）を作る',
    '   config     名前・メールなどの設定',
    c.bold('記録する（1章）'),
    '   status     3つの場所の状態',
    '   add        ステージ（発車を待つホーム）に載せる',
    '   commit     駅を建てる（-m "メッセージ"、-a、--amend）',
    '   log        駅の一覧（--oneline --graph --all）',
    '   diff       違いを見る（--staged でステージと HEAD）',
    '   show       1つの駅の中身',
    c.bold('戻す（2章）'),
    '   restore    ファイルを戻す（--staged で add の取り消し）',
    '   revert     打ち消しの駅を建てる（履歴は消さない）',
    '   reset      札を動かす（--soft / --mixed / --hard）',
    '   reflog     運行記録（HEAD が通った駅）',
    c.bold('分ける・合わせる（3章）'),
    '   branch     札の一覧・作る・消す（-d）',
    '   switch     乗り換える（-c で札を作って乗る）',
    '   checkout   昔からある乗り換えのコマンド',
    '   merge      合流（--abort で取りやめ）',
    c.bold('本社とやりとりする（4章）'),
    '   remote     本社の登録（-v で一覧、add origin URL で登録）',
    '   clone      本社の路線網を丸ごと写して、支社を開く',
    '   fetch      本社の様子を取り寄せる（origin/main が新しくなる。手元の札は動かない）',
    '   pull       取り寄せて、今の札に合わせる（fetch ＋ merge）',
    '   push       手元の駅を本社に届ける（-u で上流を覚える）',
  ];
}
