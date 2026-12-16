// ============================================================
// 記念の銘板：git tag・git describe（7章、段階5）
//
// タグは「動かない札」。結果を出した駅や、公開した版の駅に付ける。
//   軽いタグ（git tag 名前）       … refs/tags/名前 に駅番号を書くだけ
//   注釈付きタグ（git tag -a -m）  … tag オブジェクト（付けた人・日時・説明）を作り、refs/tags/名前 はそれを指す
// 本社には git push origin 名前（または --tags）で届ける。札（ブランチ）と違い、push しないと本社に行かない。
// ============================================================

import { c } from '../ansi.js';
import { hashObject, utf8, formatTz } from '../objects.js';
import {
  GitError, resolveRev, short, subject, tagList, ancestors, headCommit, commitFiles, worktreeHashes,
} from '../repo.js';
import { parseArgs } from './common.js';

/** タグの名前として使えるか（札と同じ決まり） */
function validTagName(name) {
  if (!name || name.startsWith('-') || name.endsWith('/') || name.endsWith('.') || name.endsWith('.lock')) return false;
  if (/[\s~^:?*[\\\x00-\x1f\x7f]/.test(name) || name.includes('..') || name.includes('@{')) return false;
  return true;
}

/** tag オブジェクトの中身（本物と同じ形） */
export function tagText(t) {
  const who = `${t.tagger.name} <${t.tagger.email}> ${t.tagger.time} ${formatTz(t.tagger.tz)}`;
  let text = `object ${t.object}\ntype ${t.objtype}\ntag ${t.tag}\ntagger ${who}\n\n${t.message}`;
  if (!text.endsWith('\n')) text += '\n';
  return text;
}

export async function tag(ctx, args) {
  const repo = ctx.needRepo();
  const fixed = args.flatMap((a) => (/^-n\d+$/.test(a) ? ['-n', a.slice(2)] : a === '-n' ? ['-n', '1'] : [a]));
  const { opts, rest } = parseArgs(fixed, {
    a: 'flag', annotate: 'flag', m: 'list', message: 'list', d: 'flag', delete: 'flag', l: 'flag', list: 'flag',
    f: 'flag', force: 'flag', n: 'value', 'points-at': 'value',
  });
  const messages = [...(opts.m ?? []), ...(opts.message ?? [])];

  if (opts.d || opts.delete) {
    if (!rest.length) throw new GitError('usage: git tag -d <tagname>...', 129);
    let code = 0;
    for (const name of rest) {
      const ref = `refs/tags/${name}`;
      if (!repo.refs[ref]) { ctx.err(`error: tag '${name}' not found.`); code = 1; continue; }
      const was = repo.refs[ref];
      delete repo.refs[ref];
      ctx.out(`Deleted tag '${name}' (was ${short(was)})`);
    }
    return code;
  }

  // 一覧
  if (!rest.length && (messages.length || opts.a || opts.annotate)) throw new GitError('（模型）タグの名前を書いてください。例：git tag -a v1.0 -m "最初の結果"', 129);
  if (opts.l || opts.list || opts.n || !rest.length) {
    const pattern = rest[0] ? new RegExp(`^${rest[0].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`) : null;
    const at = opts['points-at'] ? resolveRev(repo, opts['points-at']) : null;
    for (const t of tagList(repo)) {
      if (pattern && !pattern.test(t.name)) continue;
      if (at && t.hash !== at) continue;
      if (opts.n) {
        const text = t.annotated ? repo.objects[t.object].message : repo.objects[t.hash].message;
        ctx.out(`${t.name.padEnd(15)} ${subject(text)}`);
      } else ctx.out(t.name);
    }
    return 0;
  }

  const [name, target = 'HEAD'] = rest;
  if (!validTagName(name)) throw new GitError(`fatal: '${name}' is not a valid tag name.`, 128);
  const ref = `refs/tags/${name}`;
  if (repo.refs[ref] && !(opts.f || opts.force)) throw new GitError(`fatal: tag '${name}' already exists`, 128);
  const hash = resolveRev(repo, target);
  if (!hash) throw new GitError(`fatal: Failed to resolve '${target}' as a valid ref.`, 128);
  const annotated = opts.a || opts.annotate || messages.length;
  const old = repo.refs[ref];
  if (!annotated) {
    repo.refs[ref] = hash;
  } else {
    if (!messages.length) {
      ctx.err('（模型）この練習場ではエディタが開かないので、-m "説明" を付けてください。例：git tag -a v1.0 -m "最初の結果"');
      return 1;
    }
    const sig = ctx.sig();
    const t = { object: hash, objtype: 'commit', tag: name, tagger: { name: sig.name, email: sig.email, time: sig.time, tz: sig.tz }, message: `${messages.join('\n\n').replace(/\s+$/, '')}\n` };
    const h = await hashObject('tag', utf8(tagText(t)));
    repo.objects[h] = { type: 'tag', ...t };
    repo.refs[ref] = h;
  }
  if (old && old !== repo.refs[ref]) ctx.out(`Updated tag '${name}' (was ${short(old)})`);
  return 0;
}

// ------------------------------------------------------------
// git describe：今の駅に、いちばん近いタグからの道のりで名前を付ける（v1.0-3-g1a2b3c4）
// 研究の結果のファイルに書いておくと、どの版のコードで出した結果かが分かる
// ------------------------------------------------------------
export async function describe(ctx, args) {
  const repo = ctx.needRepo();
  const { opts, rest } = parseArgs(args, { tags: 'flag', always: 'flag', dirty: 'flag', long: 'flag', abbrev: 'value' });
  const spec = rest[0] ?? 'HEAD';
  const target = resolveRev(repo, spec);
  if (!target) throw new GitError(`fatal: Not a valid object name ${spec}`, 128);
  const mine = ancestors(repo, target);
  let best = null;
  const tags = tagList(repo);
  for (const t of tags) {
    if (!opts.tags && !t.annotated) continue;
    if (!mine.has(t.hash)) continue;
    const depth = [...mine].filter((x) => !ancestors(repo, t.hash).has(x)).length;
    if (!best || depth < best.depth || (depth === best.depth && repo.order[t.hash] > repo.order[best.hash])) best = { ...t, depth };
  }
  let dirty = '';
  if (opts.dirty && !rest.length) {
    const head = commitFiles(repo, headCommit(repo));
    const wt = await worktreeHashes(ctx.files(repo));
    const keys = new Set([...Object.keys(head), ...Object.keys(repo.index)]);
    const changed = [...keys].some((p) => head[p] !== repo.index[p]) || Object.keys(repo.index).some((p) => wt[p] !== repo.index[p]);
    if (changed) dirty = '-dirty';
  }
  if (!best) {
    if (opts.always) { ctx.out(`${short(target)}${dirty}`); return 0; }
    if (!opts.tags && tags.length) throw new GitError([`fatal: No annotated tags can describe '${target}'.`, 'However, there were unannotated tags: try --tags.'], 128);
    throw new GitError('fatal: No names found, cannot describe anything.', 128);
  }
  ctx.out(best.depth === 0 && !opts.long ? `${best.name}${dirty}` : `${best.name}-${best.depth}-g${short(target)}${dirty}`);
  return 0;
}

export { c };
