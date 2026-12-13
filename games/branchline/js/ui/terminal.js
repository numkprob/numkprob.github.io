// ============================================================
// 画面の中のターミナル（設計書 4.2 の中央）
// 1行打つと模型（Sandbox）に渡し、出てきた文字を色つきで並べる。
// ↑↓ で前に打ったコマンド、Tab で名前の続きを補う。
// ============================================================

import { h } from './dom.js';
import { parseAnsi } from '../git/ansi.js';
import { branchNames } from '../git/repo.js';

const MAX_LINES = 600;

const GIT_SUBCOMMANDS = [
  'add', 'branch', 'checkout', 'commit', 'config', 'diff', 'hash-object', 'help', 'init', 'log', 'merge',
  'reflog', 'reset', 'restore', 'revert', 'rm', 'show', 'status', 'switch',
];
const SHELL_COMMANDS = ['cat', 'cd', 'clear', 'echo', 'edit', 'git', 'help', 'ls', 'mkdir', 'mv', 'pwd', 'rm', 'touch'];
// これらのあとはブランチの名前を補う
const WANTS_BRANCH = new Set(['switch', 'checkout', 'merge', 'branch', 'log', 'reset', 'diff', 'show', 'revert']);

/**
 * @param {{ sandbox: import('../git/shell.js').Sandbox, onRan: (result, line) => Promise<void>|void }} o
 */
export function createTerminal({ sandbox, onRan }) {
  const screen = h('div', { class: 'term__out', role: 'log', 'aria-live': 'polite', 'aria-label': 'ターミナルの出力' });
  const promptEl = h('span', { class: 'term__prompt', 'aria-hidden': 'true' });
  const input = h('input', {
    class: 'term__input', type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off',
    spellcheck: 'false', enterkeyhint: 'send', 'aria-label': 'コマンドを入力',
  });
  const form = h('form', { class: 'term__line' }, promptEl, input);
  const el = h('div', { class: 'term' }, screen, form);

  let busy = false;
  let histPos = sandbox.history.length;
  let draft = '';

  function renderPrompt(target = promptEl) {
    const p = sandbox.prompt();
    target.replaceChildren(...[
      h('span', { class: 'term__path' }, p.path),
      p.branch ? h('span', { class: 'term__branch' }, ` (${p.branch})`) : null,
      h('span', { class: 'term__dollar' }, '$ '),
    ].filter(Boolean));
    return target;
  }

  function appendLine(text, cls = '') {
    const line = h('div', { class: `term__row ${cls}` });
    if (text.startsWith('（模型')) line.classList.add('term__row--note');
    for (const part of parseAnsi(text)) {
      line.append(part.cls.length ? h('span', { class: part.cls.map((c) => `t-${c}`).join(' ') }, part.text) : part.text);
    }
    if (!text) line.append('​');
    screen.append(line);
  }

  function trim() {
    while (screen.childElementCount > MAX_LINES) screen.firstElementChild.remove();
  }

  function scrollDown() {
    screen.scrollTop = screen.scrollHeight;
  }

  /** 画面に案内を出す（コマンドの結果ではない） */
  function note(text) {
    appendLine(text, 'term__row--info');
    trim();
    scrollDown();
  }

  async function run(line) {
    if (busy) return;
    busy = true;
    input.disabled = true;
    // 打ったコマンドを、そのときのプロンプトと一緒に残す
    const echo = h('div', { class: 'term__row term__row--cmd' }, renderPrompt(h('span', { class: 'term__prompt' })), line);
    screen.append(echo);
    try {
      const result = await sandbox.exec(line);
      for (const l of result.lines) appendLine(l.text, l.err ? 'term__row--err' : '');
      for (const e of result.effects) if (e.clear) screen.replaceChildren();
      await onRan?.(result, line);
    } finally {
      busy = false;
      input.disabled = false;
      histPos = sandbox.history.length;
      draft = '';
      renderPrompt();
      trim();
      scrollDown();
      if (document.activeElement === document.body || el.contains(document.activeElement)) input.focus({ preventScroll: true });
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const line = input.value;
    input.value = '';
    if (!line.trim()) {
      screen.append(h('div', { class: 'term__row term__row--cmd' }, renderPrompt(h('span', { class: 'term__prompt' }))));
      scrollDown();
      return;
    }
    run(line);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const hist = sandbox.history;
      if (!hist.length) return;
      e.preventDefault();
      if (histPos === hist.length) draft = input.value;
      histPos = Math.max(0, Math.min(hist.length, histPos + (e.key === 'ArrowUp' ? -1 : 1)));
      input.value = histPos === hist.length ? draft : hist[histPos];
      requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
    } else if (e.key === 'Tab') {
      e.preventDefault();
      complete();
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      screen.replaceChildren();
    } else if (e.key === 'c' && e.ctrlKey && input.selectionStart === input.selectionEnd) {
      // Ctrl+C：打ちかけの行を捨てる（本物のターミナルと同じ。文字を選んでいるときはコピーのまま）
      e.preventDefault();
      screen.append(h('div', { class: 'term__row term__row--cmd' }, renderPrompt(h('span', { class: 'term__prompt' })), `${input.value}^C`));
      input.value = '';
      scrollDown();
    }
  });

  /** Tab：最後の言葉の続きを補う（候補が複数なら並べて見せる） */
  function complete() {
    const value = input.value.slice(0, input.selectionStart ?? input.value.length);
    const after = input.value.slice(value.length);
    const words = value.split(/\s+/);
    const last = words[words.length - 1];
    const prev = words.slice(0, -1).filter(Boolean);
    let candidates;
    if (prev.length === 0) candidates = SHELL_COMMANDS;
    else if (prev.length === 1 && prev[0] === 'git') candidates = GIT_SUBCOMMANDS;
    else {
      const repo = sandbox.findRepo();
      const files = fileCandidates(last);
      const branches = prev[0] === 'git' && WANTS_BRANCH.has(prev[1]) && repo ? branchNames(repo) : [];
      candidates = [...new Set([...branches, ...files])];
    }
    const hits = candidates.filter((c) => c.startsWith(last));
    if (!hits.length) return;
    let common = hits[0];
    for (const hit of hits) while (!hit.startsWith(common)) common = common.slice(0, -1);
    if (common.length > last.length) {
      const addSpace = hits.length === 1 && !common.endsWith('/');
      const head = value.slice(0, value.length - last.length) + common + (addSpace ? ' ' : '');
      input.value = head + after;
      input.setSelectionRange(head.length, head.length);
    } else if (hits.length > 1) {
      note(hits.join('  '));
    }
  }

  function fileCandidates(partial) {
    const slash = partial.lastIndexOf('/');
    const dirPart = slash >= 0 ? partial.slice(0, slash + 1) : '';
    const base = dirPart ? (dirPart.startsWith('/') ? dirPart : `${sandbox.cwd}/${dirPart}`) : sandbox.cwd;
    const dir = base.replace(/\/+$/, '') || '/';
    if (!sandbox.fs.isDir(normalizeLoose(dir))) return [];
    return sandbox.fs.list(normalizeLoose(dir)).map((e) => dirPart + e.name + (e.dir ? '/' : ''));
  }

  // 出力のところを押したら入力欄へ（文字を選んでコピーしているときは除く）
  screen.addEventListener('click', () => {
    if (!window.getSelection()?.toString()) input.focus({ preventScroll: true });
  });

  renderPrompt();

  return {
    el,
    input,
    run,
    note,
    /** 入力欄に文字を入れる（押すだけのボタンから）。"…" の中にカーソルを置く */
    insert(text) {
      input.value = text;
      const q = text.indexOf('""');
      const at = q >= 0 ? q + 1 : text.length;
      input.focus();
      input.setSelectionRange(at, at);
    },
    focus() { input.focus({ preventScroll: true }); },
    refreshPrompt() { renderPrompt(); },
  };
}

function normalizeLoose(path) {
  const parts = [];
  for (const p of path.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') parts.pop();
    else parts.push(p);
  }
  return `/${parts.join('/')}`;
}
