// ============================================================
// 運用ルール帳（設計書 4.7）：研究用と個人開発用の2冊
// 章をクリアすると書ける項目が増える。選んだものとメモは state.rulebook に保存する（このブラウザの中だけ）。
// メモに鍵らしい文字列が入ったら、保存せずに警告する（設計書 4.8）。
// ============================================================

import { h, toast } from './dom.js';
import { chiefBox } from './chief.js';
import { DATA } from '../core/data.js';
import { sfx } from '../core/sfx.js';
import { isRuleUnlocked } from '../systems/progress.js';
import { toMarkdown, isWritten } from '../systems/rulebook.js';
import { detectSecrets } from '../systems/realcheck.js';

export function rulebookScreen(game, { book: bookId = 'research' } = {}) {
  const { rules, books } = DATA.rules;
  const book = books.find((b) => b.id === bookId) ?? books[0];
  const entries = game.state.rulebook[book.id] ??= {};
  const unlocked = rules.filter((r) => isRuleUnlocked(r, game.state));
  const countText = () => `書ける項目 ${unlocked.length} / ${rules.length}・書いた項目 ${rules.filter((r) => isWritten(r, entries[r.id])).length}`;
  const count = h('span', {}, countText());
  const exportBox = h('div', { class: 'rb__export', hidden: true });

  function save(rule, patch) {
    const cur = entries[rule.id] ?? {};
    entries[rule.id] = { ...cur, ...patch };
    if (!isWritten(rule, entries[rule.id])) delete entries[rule.id];
    game.save();
    count.textContent = countText();
    if (!exportBox.hidden) showExport(false); // 開いている書き出しも新しくする
  }

  function ruleCard(rule) {
    const open = isRuleUnlocked(rule, game.state);
    const where = rule.ch === 'incidents' ? '事故対応を1問抜け出す' : `${DATA.chapters[rule.ch]?.no}章をクリアする`;
    if (!open) {
      return h('li', { class: 'rb-card is-locked' },
        h('h2', { class: 'rb-card__title' }, rule.title, h('span', { class: 'badge badge--wip' }, `${where}と書ける`)),
        h('p', { class: 'field__hint' }, rule.question));
    }
    const entry = entries[rule.id] ?? {};
    const chosen = new Set([].concat(entry.choice ?? []));
    const suggest = new Set([].concat(rule.suggest?.[book.id] ?? []));
    const name = `rb-${book.id}-${rule.id}`;
    const opts = rule.options.map((o) => {
      const input = h('input', {
        type: rule.multi ? 'checkbox' : 'radio', name, id: `${name}-${o.id}`, value: o.id, checked: chosen.has(o.id),
        onchange: () => {
          const picked = [...card.querySelectorAll(`input[name="${name}"]:checked`)].map((x) => x.value);
          save(rule, { choice: rule.multi ? picked : picked[0] });
          sfx.play('select');
        },
      });
      return h('li', { class: 'rb-opt' }, input,
        h('label', { for: `${name}-${o.id}` }, o.text, suggest.has(o.id) ? h('span', { class: 'rb-opt__suggest' }, 'おすすめ') : null));
    });
    const note = h('textarea', {
      class: 'field__text rb-card__note', rows: 2, placeholder: '自分の言葉でメモ（なくてもよい）', 'aria-label': `${rule.title}のメモ`,
    });
    note.value = entry.note ?? '';
    note.addEventListener('change', () => {
      const found = detectSecrets(note.value);
      if (found.length) {
        note.value = entries[rule.id]?.note ?? '';
        sfx.play('error');
        toast(`鍵らしい文字列（${found[0]}）が入っていたので、保存しませんでした`, 'error');
        return;
      }
      save(rule, { note: note.value });
      toast('メモを保存しました');
    });
    const card = h('li', { class: 'rb-card' },
      h('h2', { class: 'rb-card__title' }, rule.title, rule.multi ? h('span', { class: 'rb-card__multi' }, 'いくつでも') : null),
      h('p', { class: 'rb-card__q' }, rule.question),
      h('ul', { class: 'rb-opts' }, opts),
      note);
    return card;
  }

  function showExport(scroll = true) {
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const md = toMarkdown(book, rules, entries, { date });
    const area = h('textarea', { class: 'field__text mono rb__md', rows: 14, readonly: true, 'aria-label': '書き出した Markdown' });
    area.value = md;
    exportBox.hidden = false;
    exportBox.replaceChildren(
      h('h2', { class: 'group__title' }, '書き出した Markdown'),
      h('p', { class: 'field__hint' }, '自分のリポジトリの docs/ や研究ノートに貼って使えます。'),
      area,
      h('div', { class: 'field__actions' },
        h('button', {
          type: 'button', class: 'btn btn--primary btn--small',
          onclick: async () => {
            try { await navigator.clipboard.writeText(md); toast('コピーしました'); } catch { area.select(); toast('選びました。Ctrl+C でコピーしてください'); }
          },
        }, 'コピー'),
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--small',
          onclick: () => {
            const a = h('a', { href: URL.createObjectURL(new Blob([md], { type: 'text/markdown' })), download: `git-rules-${book.id}.md` });
            document.body.append(a);
            a.click();
            setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
          },
        }, 'ファイルに保存（.md）'),
      ),
    );
    if (scroll) exportBox.scrollIntoView({ block: 'nearest' });
  }

  return h('section', { class: 'screen rulebook' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
    ),
    h('div', {},
      h('p', { class: 'hq__kicker' }, 'Branch Line ／ Rulebook'),
      h('h1', { class: 'screen__title', tabindex: '-1' }, '運用ルール帳'),
    ),
    chiefBox(DATA.rules.intro),
    h('div', { class: 'rb__tabs', role: 'tablist', 'aria-label': 'ルール帳' }, books.map((b) => h('button', {
      type: 'button', role: 'tab', class: 'rb__tab', 'aria-selected': String(b.id === book.id),
      onclick: () => game.go('rulebook', { book: b.id }, { keepPrevious: true }),
    }, b.name, h('span', { class: 'rb__tabdesc' }, b.desc)))),
    h('p', { class: 'rb__summary' }, count,
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => showExport() }, 'Markdown で書き出す')),
    exportBox,
    h('ol', { class: 'rb-list' }, rules.map(ruleCard)),
  );
}
