// ============================================================
// 実地ミッションの判定その2：公開した練習用リポジトリを、GitHub の公開 API で読む（設計書 4.4）
//
// - 鍵（トークン）は使わない。誰でも読める窓口だけを読む（1つの回線から1時間に60回まで）。
// - 読みに行くのは、プレイヤーが「公開 API で確かめる」を押したときだけ。1回の判定で2回読む。
// - 同じものを1分以内にもう一度読むときは、前の答えを使う（回数を節約する）。
// - リポジトリの名前（ユーザー名）はセーブしない。残すのは判定の結果だけ。
// 判定の部分（judge…）は画面にもネットにも触らない（npm test で試せる）。
// ============================================================

import { parseGithubUrl } from './realcheck.js';

export const API = 'https://api.github.com';
const CACHE_MS = 60 * 1000;
const cache = new Map();

/**
 * 入力（URL か「持ち主/名前」）を読む。おかしな文字は通さない（URL に混ぜないため）。
 * @returns {{ owner, repo } | null}
 */
export function parseRepoRef(input) {
  const text = String(input ?? '').trim();
  const gh = parseGithubUrl(text) ?? parseGithubUrl(`https://github.com/${text.replace(/^github\.com\//i, '')}`);
  if (!gh) return null;
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(gh.owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(gh.repo)) return null;
  return { owner: gh.owner, repo: gh.repo };
}

/** 判定の種類ごとに読む窓口 */
const ENDPOINTS = {
  roundTrip: (r, info) => [`/repos/${r.owner}/${r.repo}`, `/repos/${r.owner}/${r.repo}/commits?sha=${encodeURIComponent(info?.default_branch ?? 'main')}&per_page=30`],
  githubFlow: (r) => [`/repos/${r.owner}/${r.repo}/pulls?state=closed&per_page=30`, `/repos/${r.owner}/${r.repo}/issues?state=closed&per_page=30`],
};

/**
 * 公開 API を読む。fetchFn はテストで差し替える。
 * @returns {Promise<{ ok: true, data: Object[], remaining: number|null, reset: number|null }
 *   | { ok: false, error: 'not-found'|'rate-limit'|'network'|'http', status?, remaining?, reset? }>}
 */
export async function readRepo(kind, ref, { fetchFn = globalThis.fetch, now = Date.now() } = {}) {
  let remaining = null;
  let reset = null;
  const get = async (path) => {
    const key = `${API}${path}`;
    const hit = cache.get(key);
    if (hit && now - hit.at < CACHE_MS) return { ok: true, body: hit.body };
    let res;
    try {
      res = await fetchFn(key, { headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch {
      return { ok: false, error: 'network' };
    }
    const rem = res.headers?.get?.('x-ratelimit-remaining');
    const rst = res.headers?.get?.('x-ratelimit-reset');
    if (rem !== null && rem !== undefined) remaining = Number(rem);
    if (rst) reset = Number(rst) * 1000;
    if (res.status === 404) return { ok: false, error: 'not-found', status: 404 };
    if ((res.status === 403 || res.status === 429) && remaining === 0) return { ok: false, error: 'rate-limit', status: res.status };
    if (!res.ok) return { ok: false, error: 'http', status: res.status };
    const body = await res.json();
    cache.set(key, { at: now, body });
    return { ok: true, body };
  };

  const data = [];
  if (kind === 'roundTrip') {
    const [repoPath] = ENDPOINTS.roundTrip(ref);
    const a = await get(repoPath);
    if (!a.ok) return { ...a, remaining, reset };
    data.push(a.body);
    const [, commitsPath] = ENDPOINTS.roundTrip(ref, a.body);
    const b = await get(commitsPath);
    if (!b.ok) return { ...b, remaining, reset };
    data.push(b.body);
  } else {
    for (const path of ENDPOINTS[kind](ref)) {
      const r = await get(path);
      if (!r.ok) return { ...r, remaining, reset };
      data.push(r.body);
    }
  }
  return { ok: true, data, remaining, reset };
}

/** テストから：覚えた答えを消す */
export function clearApiCache() {
  cache.clear();
}

// ------------------------------------------------------------
// 判定（読んだ JSON から）
// ------------------------------------------------------------

/** 4章：公開されている・既定のブランチに「支社2から」の駅がある */
export function judgeRoundTrip([repo, commits]) {
  const items = [];
  const isPublic = repo.private === false || repo.visibility === 'public';
  items.push(isPublic
    ? { level: 'ok', text: `${repo.full_name ?? 'リポジトリ'} は公開（Public）で、本社にあります。` }
    : { level: 'warn', text: '公開になっていません（公開 API で読めたので、変わった状態かもしれません）。' });
  const def = repo.default_branch;
  if (def === 'main') items.push({ level: 'ok', text: '既定のブランチは main です。' });
  else items.push({ level: 'warn', text: `既定のブランチが ${def} です。0章の決まりに合わせて main にそろえるとよいです（GitHub の Settings → General → Default branch）。` });
  const list = Array.isArray(commits) ? commits : [];
  const messages = list.map((c) => String(c.commit?.message ?? '').split('\n')[0]);
  const trip = messages.some((m) => /支社2から/.test(m));
  items.push({ level: 'ok', text: `本社の ${def} に駅が ${list.length >= 30 ? '30 以上' : list.length} 個あります。` });
  items.push(trip
    ? { level: 'ok', text: '別のフォルダから届けた「支社2から」の駅が、本社にあります。' }
    : { level: 'ng', text: '本社に「支社2から：往復の確認」の駅がありません。clone したフォルダで駅を建てて git push してから、もう一度確かめてください。' });
  return { pass: trip, items, facts: { roundTrip: trip, public: isPublic, via: 'api' } };
}

/** 5章：マージした申請書がある・閉じた Issue がある（できれば申請書の Closes #N で結ばれている） */
export function judgeGithubFlow([pulls, issues]) {
  const items = [];
  const merged = (Array.isArray(pulls) ? pulls : []).filter((p) => p.merged_at);
  const closed = (Array.isArray(issues) ? issues : []).filter((i) => !i.pull_request && i.state === 'closed');
  if (merged.length) items.push({ level: 'ok', text: `マージした申請書が ${merged.length} 件あります（#${merged.map((p) => p.number).join('、#')}）。` });
  else items.push({ level: 'ng', text: 'マージした申請書（プルリクエスト）が見つかりません。GitHub で Merge pull request を押してから、もう一度確かめてください。' });
  if (closed.length) items.push({ level: 'ok', text: `閉じた Issue が ${closed.length} 件あります。` });
  else items.push({ level: 'ng', text: '閉じた Issue が見つかりません。Issue を立て、申請書の説明に「Closes #番号」と書いてマージすると閉じます。' });
  const closedNums = new Set(closed.map((i) => i.number));
  const linked = merged.find((p) => [...String(p.body ?? '').matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)/gi)].some((m) => closedNums.has(Number(m[1]))));
  if (merged.length && closed.length) {
    items.push(linked
      ? { level: 'ok', text: `申請書 #${linked.number} の説明の「Closes」で、Issue が閉じています。` }
      : { level: 'warn', text: '申請書の説明に「Closes #番号」が見つかりません。書いておくと、マージで Issue が自動で閉じ、経緯もたどれます。' });
  }
  return { pass: merged.length > 0 && closed.length > 0, items, facts: { mergedPr: merged.length > 0, closedIssue: closed.length > 0, linked: !!linked, via: 'api' } };
}

export const API_JUDGES = { roundTrip: judgeRoundTrip, githubFlow: judgeGithubFlow };

/** 読めなかったときの説明 */
export function apiErrorText(r, now = Date.now()) {
  if (r.error === 'not-found') return '見つかりませんでした。ユーザー名とリポジトリ名が合っているか、リポジトリが公開（Public）になっているかを確かめてください。非公開なら、上の「出力を貼る」で判定できます。';
  if (r.error === 'rate-limit') {
    const min = r.reset ? Math.max(1, Math.ceil((r.reset - now) / 60000)) : 60;
    return `公開 API は、1つの回線から1時間に60回までしか読めません。上限に達したので、あと ${min} 分ほど待つか、上の「出力を貼る」で判定してください。`;
  }
  if (r.error === 'network') return 'GitHub につながりませんでした。インターネットにつながっているか確かめてください。';
  return `GitHub が答えを返しませんでした（${r.status}）。少し待ってからもう一度押してください。`;
}
