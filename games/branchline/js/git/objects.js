// ============================================================
// Git のオブジェクト（blob・tree・commit）とハッシュ（設計書 4.3）
//
// 本物の Git と同じ形で中身を並べ、「<種類> <長さ>\0<中身>」の SHA-1 をハッシュにする。
// - blob（ファイルの中身）と tree（フォルダの一覧）のハッシュは、本物の Git と同じ値になる。
// - commit のハッシュは、時刻や名前が入るので本物とは一致しない（形は同じ）。
// ハッシュの計算はブラウザの SubtleCrypto を使う（Node 19 以降にも同じものがある）。
// ============================================================

const enc = new TextEncoder();

/** 文字列を UTF-8 のバイト列にする */
export function utf8(text) {
  return enc.encode(text);
}

function concat(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** バイト列の SHA-1 を16進数40文字で返す */
export async function sha1Hex(bytes) {
  const buf = await globalThis.crypto.subtle.digest('SHA-1', bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 「<種類> <長さ>\0<中身>」のハッシュ（git hash-object と同じ計算） */
export async function hashObject(type, body) {
  const header = utf8(`${type} ${body.length}\0`);
  return sha1Hex(concat([header, body]));
}

// ------------------------------------------------------------
// blob
// ------------------------------------------------------------

/** ファイルの中身（文字列）の blob のハッシュ */
export function hashBlob(content) {
  return hashObject('blob', utf8(content));
}

// ------------------------------------------------------------
// tree
// ------------------------------------------------------------

export const MODE_FILE = '100644';
export const MODE_TREE = '40000';

/** tree の並び順（本物と同じ。フォルダは名前の後ろに / があるものとして比べる） */
function treeSortKey(entry) {
  return entry.mode === MODE_TREE ? `${entry.name}/` : entry.name;
}

function compareBytes(a, b) {
  const x = utf8(a);
  const y = utf8(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

export function sortTreeEntries(entries) {
  return [...entries].sort((a, b) => compareBytes(treeSortKey(a), treeSortKey(b)));
}

/** tree の中身のバイト列：「<モード> <名前>\0<20バイトのハッシュ>」を並べる */
export function treeBody(entries) {
  return concat(sortTreeEntries(entries).flatMap((e) => [utf8(`${e.mode} ${e.name}\0`), hexToBytes(e.hash)]));
}

// ------------------------------------------------------------
// commit
// ------------------------------------------------------------

/** "+0900" の形のタイムゾーン（分のずれから） */
export function formatTz(offsetMin) {
  const sign = offsetMin < 0 ? '-' : '+';
  const a = Math.abs(offsetMin);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}${String(a % 60).padStart(2, '0')}`;
}

/** commit の中身（本物と同じ形の文字列） */
export function commitText(cm) {
  const who = (p) => `${p.name} <${p.email}> ${p.time} ${formatTz(p.tz)}`;
  const lines = [`tree ${cm.tree}`];
  for (const p of cm.parents) lines.push(`parent ${p}`);
  lines.push(`author ${who(cm.author)}`, `committer ${who(cm.committer)}`, '', cm.message);
  let text = lines.join('\n');
  if (!text.endsWith('\n')) text += '\n';
  return text;
}

// ------------------------------------------------------------
// オブジェクトの保存（repo.objects に、ハッシュをキーにして入れる）
// ------------------------------------------------------------

export async function putBlob(repo, content) {
  const hash = await hashBlob(content);
  if (!repo.objects[hash]) repo.objects[hash] = { type: 'blob', content };
  return hash;
}

export async function putTree(repo, entries) {
  const hash = await hashObject('tree', treeBody(entries));
  if (!repo.objects[hash]) repo.objects[hash] = { type: 'tree', entries: sortTreeEntries(entries) };
  return hash;
}

export async function putCommit(repo, cm) {
  const hash = await hashObject('commit', utf8(commitText(cm)));
  if (!repo.objects[hash]) {
    repo.objects[hash] = { type: 'commit', ...cm };
    repo.order[hash] = repo.nextOrder++;
  }
  return hash;
}

/**
 * インデックス（{ 'dir/a.txt': blobのハッシュ }）から tree を作り、一番上の tree のハッシュを返す
 */
export async function writeTreeFromIndex(repo, index) {
  // パスを「フォルダ → 中身」の入れ子にする
  const root = new Map();
  for (const [path, hash] of Object.entries(index)) {
    const parts = path.split('/');
    let node = root;
    for (const dir of parts.slice(0, -1)) {
      if (!node.has(dir) || !(node.get(dir) instanceof Map)) node.set(dir, new Map());
      node = node.get(dir);
    }
    node.set(parts[parts.length - 1], hash);
  }
  const write = async (node) => {
    const entries = [];
    for (const [name, v] of node) {
      if (v instanceof Map) entries.push({ mode: MODE_TREE, name, hash: await write(v) });
      else entries.push({ mode: MODE_FILE, name, hash: v });
    }
    return putTree(repo, entries);
  };
  return write(root);
}

/** tree を平らにする：{ 'dir/a.txt': blobのハッシュ } */
export function flattenTree(repo, treeHash, prefix = '', out = {}) {
  const tree = repo.objects[treeHash];
  if (!tree) return out;
  for (const e of tree.entries) {
    const path = prefix + e.name;
    if (e.mode === MODE_TREE) flattenTree(repo, e.hash, `${path}/`, out);
    else out[path] = e.hash;
  }
  return out;
}
