// ============================================================
// 運用ルール帳（設計書 4.7）：研究用と個人開発用の2冊
// セーブの形（state.rulebook）：{ research: { 項目ID: { choice: 'id' | ['id', …], note: '…' } }, dev: { … } }
// メモの欄に鍵らしい文字列が入ったら、保存しない（画面の側で realcheck.detectSecrets を使う）。
// ============================================================

/** 選んだ選択肢の文（複数選べる項目は配列） */
export function choiceTexts(rule, entry) {
  if (!entry) return [];
  const ids = Array.isArray(entry.choice) ? entry.choice : entry.choice ? [entry.choice] : [];
  return ids.map((id) => rule.options.find((o) => o.id === id)?.text).filter(Boolean);
}

/** 書いてある（何か選んだか、メモがある） */
export const isWritten = (rule, entry) => choiceTexts(rule, entry).length > 0 || !!entry?.note?.trim();

/**
 * Markdown にする（書いてある項目だけ）
 * @param {{ id, name }} book
 * @param {Object[]} rules
 * @param {Object} entries state.rulebook[book.id]
 * @param {{ date?: string }} o
 */
export function toMarkdown(book, rules, entries = {}, { date = '' } = {}) {
  const lines = [`# 自分の Git 運用ルール（${book.name}）`, ''];
  if (date) lines.push(`${date} に Branch Line の運用ルール帳から書き出した。`, '');
  let n = 0;
  for (const rule of rules) {
    const entry = entries[rule.id];
    if (!isWritten(rule, entry)) continue;
    n++;
    lines.push(`## ${rule.title}`, '');
    for (const t of choiceTexts(rule, entry)) lines.push(`- ${t}`);
    if (entry.note?.trim()) {
      for (const l of entry.note.trim().split(/\r?\n/)) lines.push(`- メモ：${l}`);
    }
    lines.push('');
  }
  if (!n) lines.push('（まだ何も書いていない）', '');
  return lines.join('\n');
}
