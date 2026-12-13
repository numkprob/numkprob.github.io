// ============================================================
// 画面の中のファイル置き場（作業フォルダ）
// 本物の PC には触らない。ファイルは { 絶対パス: 中身 } の形で持つ。
// ============================================================

export const HOME = '/home/trainee';

/** パスを正規化する（. と .. を解き、重なった / をまとめる） */
export function normalize(path) {
  const parts = [];
  for (const p of path.split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') parts.pop();
    else parts.push(p);
  }
  return `/${parts.join('/')}`;
}

/** 今いるフォルダ cwd から見た path を絶対パスにする（~ はホーム） */
export function resolvePath(cwd, path) {
  if (path === '~' || path.startsWith('~/')) return normalize(HOME + path.slice(1));
  if (path.startsWith('/')) return normalize(path);
  return normalize(`${cwd}/${path}`);
}

/** 表示用：ホームを ~ にする */
export function displayPath(abs) {
  if (abs === HOME) return '~';
  if (abs.startsWith(`${HOME}/`)) return `~${abs.slice(HOME.length)}`;
  return abs;
}

export function dirname(abs) {
  const i = abs.lastIndexOf('/');
  return i <= 0 ? '/' : abs.slice(0, i);
}

export function basename(abs) {
  return abs.slice(abs.lastIndexOf('/') + 1);
}

/** base の中にある path なら、base から見た相対パス（base そのものなら ''）。外なら null */
export function relativeTo(base, path) {
  if (path === base) return '';
  const prefix = base === '/' ? '/' : `${base}/`;
  return path.startsWith(prefix) ? path.slice(prefix.length) : null;
}

/** from フォルダ（相対）から to（相対）への相対パス（git status の表示に使う） */
export function relativePath(fromDir, to) {
  const f = fromDir ? fromDir.split('/') : [];
  const t = to.split('/');
  let k = 0;
  while (k < f.length && k < t.length - 1 && f[k] === t[k]) k++;
  return [...Array(f.length - k).fill('..'), ...t.slice(k)].join('/');
}

export class VirtualFS {
  /** @param {{ files?: Object<string,string>, dirs?: string[] }} data */
  constructor(data = {}) {
    this.files = new Map(Object.entries(data.files ?? {}));
    this.dirs = new Set(data.dirs ?? ['/', '/home', HOME]);
  }

  toJSON() {
    return { files: Object.fromEntries(this.files), dirs: [...this.dirs] };
  }

  isFile(p) { return this.files.has(p); }
  isDir(p) { return this.dirs.has(p); }
  exists(p) { return this.isFile(p) || this.isDir(p); }
  read(p) { return this.files.get(p); }

  /** ファイルを書く。親のフォルダがなければ false */
  write(p, content) {
    if (!this.isDir(dirname(p)) || this.isDir(p)) return false;
    this.files.set(p, content);
    return true;
  }

  /** 親のフォルダも作ってから書く（Git がファイルを戻すときに使う） */
  writeDeep(p, content) {
    this.mkdirp(dirname(p));
    this.files.set(p, content);
  }

  mkdirp(p) {
    const parts = p.split('/').filter(Boolean);
    let cur = '';
    for (const part of parts) {
      cur += `/${part}`;
      this.dirs.add(cur);
    }
    this.dirs.add('/');
  }

  removeFile(p) { return this.files.delete(p); }

  /** p から上に向かって、空のフォルダを消す（stopAt は消さない） */
  pruneEmpty(p, stopAt) {
    let d = p;
    while (d !== stopAt && d !== '/' && d.startsWith(`${stopAt}/`) && this.list(d).length === 0) {
      this.dirs.delete(d);
      d = dirname(d);
    }
  }

  /** フォルダごと消す */
  removeDir(p) {
    for (const f of [...this.files.keys()]) if (f.startsWith(`${p}/`)) this.files.delete(f);
    for (const d of [...this.dirs]) if (d === p || d.startsWith(`${p}/`)) this.dirs.delete(d);
  }

  /** フォルダの直下の名前（並べ替え済み）。{ name, dir } */
  list(dir) {
    const out = new Map();
    const prefix = dir === '/' ? '/' : `${dir}/`;
    for (const f of this.files.keys()) {
      if (f.startsWith(prefix) && !f.slice(prefix.length).includes('/')) out.set(f.slice(prefix.length), false);
    }
    for (const d of this.dirs) {
      if (d !== dir && d.startsWith(prefix) && !d.slice(prefix.length).includes('/')) out.set(d.slice(prefix.length), true);
    }
    return [...out].map(([name, isDir]) => ({ name, dir: isDir })).sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  }

  /** フォルダの下の全部のファイル（絶対パス） */
  walk(dir) {
    const prefix = dir === '/' ? '/' : `${dir}/`;
    return [...this.files.keys()].filter((f) => f.startsWith(prefix)).sort();
  }
}
