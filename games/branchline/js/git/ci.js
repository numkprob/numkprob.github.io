// ============================================================
// 模型のテストと、本社の自動の仕事（GitHub Actions）の読み取り（8章、段階5）
//
// 模型は JavaScript を動かさないので、テストのファイル（tests/*.test.js）は決まった1行の形だけを読む：
//   expect("calc.txt").toContain("税込");        … calc.txt にその文字がある
//   expect("calc.txt").not.toContain("TODO");    … calc.txt にその文字がない
// 画面の中の `npm test` と、本社で走る Actions（.github/workflows/*.yml の `run: npm test`）は、同じ判定を使う。
// ワークフローの YAML も、よく使う書き方だけを読む（name・on の push と pull_request・branches・npm test・deploy-pages）。
// 画面にも本社にも触らない、ファイルの中身（{ path: 中身 }）だけを受け取る関数。
// ============================================================

/** 模型のファイルの「大きさ」：1行目に [模型の大きさ 120 MB] と書いたファイルを、その大きさとみなす */
export function modelSizeMB(content) {
  const m = String(content ?? '').match(/^\[模型の大きさ\s*([\d.]+)\s*MB\]/);
  return m ? Number(m[1]) : String(content ?? '').length / (1024 * 1024);
}

/** GitHub の上限（本物と同じ）：50 MB を超えると警告、100 MB を超えると断られる */
export const GITHUB_WARN_MB = 50;
export const GITHUB_LIMIT_MB = 100;

/**
 * テストを走らせる（npm test の模型）。
 * @param {Object<string,string>} files { path: 中身 }（リポジトリの一番上から）
 * @returns {{ error: string|null, results: { name, pass, file }[], pass: number, fail: number, ok: boolean }}
 */
export function runModelTests(files) {
  const empty = { results: [], pass: 0, fail: 0 };
  if (!('package.json' in files)) return { ...empty, ok: false, error: 'no-package' };
  if (!/"test"\s*:/.test(files['package.json'])) return { ...empty, ok: false, error: 'no-script' };
  const results = [];
  const testFiles = Object.keys(files).filter((p) => /^tests?\/.*\.test\.(m?js|txt)$/.test(p)).sort();
  for (const tf of testFiles) {
    for (const line of files[tf].split('\n')) {
      const m = line.match(/expect\(\s*["']([^"']+)["']\s*\)\s*\.(not\.)?toContain\(\s*["']([^"']*)["']\s*\)/);
      if (!m) continue;
      const [, path, not, text] = m;
      const has = path in files && files[path].includes(text);
      const pass = not ? path in files && !has : has;
      results.push({ file: tf, pass, name: `${path} に「${text}」が${not ? 'ない' : 'ある'}`, missing: !(path in files) });
    }
  }
  const fail = results.filter((r) => !r.pass).length;
  return { error: null, results, pass: results.length - fail, fail, ok: fail === 0 };
}

/** npm test の出力（node --test に似せる） */
export function testReportLines(r) {
  if (r.error === 'no-package') {
    return { code: 254, err: true, lines: ['npm error code ENOENT', 'npm error syscall open', 'npm error path package.json', 'npm error enoent Could not read package.json: Error: ENOENT: no such file or directory'] };
  }
  if (r.error === 'no-script') return { code: 1, err: true, lines: ['npm error Missing script: "test"'] };
  const lines = ['', '> test', '> node --test tests/', ''];
  for (const x of r.results) lines.push(`${x.pass ? '✔' : '✖'} ${x.name}${x.missing ? '（ファイルがない）' : ''}`);
  lines.push(`ℹ tests ${r.results.length}`, `ℹ pass ${r.pass}`, `ℹ fail ${r.fail}`);
  if (!r.results.length) lines.push('（模型）テストが1つもありません。tests/ に expect("ファイル").toContain("文字"); の行を書きます。');
  return { code: r.ok ? 0 : 1, err: false, lines };
}

/**
 * ワークフローのファイルを読む。
 * @returns {{ file, name, push: boolean, pullRequest: boolean, branches: string[]|null, test: boolean, pages: boolean }[]}
 */
export function readWorkflows(files) {
  const out = [];
  for (const path of Object.keys(files).sort()) {
    if (!/^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)) continue;
    const text = files[path];
    const name = text.match(/^name:\s*["']?(.+?)["']?\s*$/m)?.[1] ?? path.replace(/^.*\//, '');
    // on: の中だけを見る（次の、行頭から始まるキーまで）
    const on = text.match(/^on:\s*(.*(?:\n(?:[ \t-].*|\s*))*)/m)?.[1] ?? '';
    const branches = on.match(/branches:\s*\[([^\]]*)\]/)?.[1].split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
      ?? (on.match(/branches:\s*\n((?:\s*-\s*.+\n?)+)/)?.[1].split('\n').map((x) => x.replace(/^\s*-\s*/, '').trim().replace(/^["']|["']$/g, '')).filter(Boolean) ?? null);
    out.push({
      file: path,
      name,
      push: /\bpush\b/.test(on),
      pullRequest: /\bpull_request\b/.test(on),
      branches,
      test: /run:\s*npm (run )?test\b/.test(text),
      pages: /actions\/deploy-pages@/.test(text),
    });
  }
  return out;
}
