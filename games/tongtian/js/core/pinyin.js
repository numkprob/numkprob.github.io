// ============================================================
// ピンインの道具（ゲームでも、開発用の検証ツールでも使う）
// - 数字つき（ni3 hao3）と声調記号つき（nǐ hǎo）の変換
// - 声調だけ違う「まぎらわしい選択肢」づくり
// 声調の数字：1〜4、軽声は 5（または数字なし）
// ============================================================

// 声調記号つきの母音（[1声, 2声, 3声, 4声]）
const MARKS = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

// 記号つきの母音 → [記号なし, 声調]
const UNMARK = {};
for (const [base, list] of Object.entries(MARKS)) {
  list.forEach((m, i) => {
    UNMARK[m] = [base, i + 1];
    UNMARK[m.toUpperCase()] = [base.toUpperCase(), i + 1];
  });
}

/**
 * 1音節に声調記号を付ける。例：('hao', 3) → 'hǎo'
 * 付ける場所の決まり：a か e があればそこ。ou なら o。それ以外は最後の母音。
 */
export function markSyllable(base, tone) {
  let s = base.replace(/v|u:/g, 'ü').replace(/V|U:/g, 'Ü');
  if (!(tone >= 1 && tone <= 4)) return s; // 軽声は記号なし
  const lower = s.toLowerCase();
  let idx = lower.search(/[ae]/);
  if (idx === -1) idx = lower.indexOf('ou');
  if (idx === -1) {
    for (let i = lower.length - 1; i >= 0; i--) {
      if ('iouü'.includes(lower[i])) { idx = i; break; }
    }
  }
  if (idx === -1) return s; // 母音がない（m・ng など）
  const ch = s[idx];
  const marked = MARKS[ch.toLowerCase()][tone - 1];
  return s.slice(0, idx) + (ch === ch.toUpperCase() ? marked.toUpperCase() : marked) + s.slice(idx + 1);
}

/** 1音節から記号を外す。例：'hǎo' → { base: 'hao', tone: 3 }。記号がなければ tone は 5（軽声） */
export function unmarkSyllable(syl) {
  let tone = 5;
  let base = '';
  for (const ch of syl) {
    if (UNMARK[ch]) { base += UNMARK[ch][0]; tone = UNMARK[ch][1]; } else base += ch;
  }
  return { base, tone };
}

/**
 * 数字つきのピンインを記号つきにする。
 * 例：'ni3 hao3' → 'nǐ hǎo'、'Ni3 hao3!' → 'Nǐ hǎo!'、'xie4xie5' → 'xièxie'
 * 記号や句読点はそのまま残す。
 */
export function numToMarked(text) {
  return text.replace(/([A-Za-zü:]+)([1-5])?/g, (_, letters, num) => {
    return markSyllable(letters, num ? Number(num) : 5);
  });
}

/**
 * 記号つきのピンインを音節ごとに分ける（空白や句読点で区切られている前提）。
 * 例：'Nǐ hǎo!' → [{ base:'ni', tone:3 }, { base:'hao', tone:3 }]（小文字にそろえる）
 */
export function parseMarked(text) {
  return (text.match(/[A-Za-züÜāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]+/g) ?? [])
    .map((w) => { const u = unmarkSyllable(w); return { base: u.base.toLowerCase(), tone: u.tone }; });
}

/** 数字つきのピンインを音節ごとに分ける。例：'ni3 hao3' → [{base:'ni',tone:3},{base:'hao',tone:3}] */
export function parseNum(text) {
  return [...text.matchAll(/([A-Za-zü:v]+)([1-5])?/g)].map((m) => ({
    base: m[1].toLowerCase().replace(/v|u:/g, 'ü'),
    tone: m[2] ? Number(m[2]) : 5,
  }));
}

/** 音節の配列を、数字つきの文字列に戻す。例：[{base:'ni',tone:3}] → 'ni3' */
export function toNum(sylls) {
  return sylls.map((s) => s.base + s.tone).join(' ');
}

/**
 * 声調だけを変えた、まぎらわしい読みを作る（「読み」の問題の選択肢）。
 * 例：('ni3 hao3', 3) → ['ni2 hao3', 'ni3 hao4', 'ni1 hao1'] のようなものを記号つきで返す
 * 軽声の音節は変えない（軽声を他の声調にすると、別の語のように見えすぎるため）。
 * rand は 0以上1未満を返す関数（テストで結果を固定できるように渡せる）。
 */
export function toneVariants(pinyinNum, count, rand = Math.random) {
  const sylls = parseNum(pinyinNum);
  const correct = toNum(sylls);
  const changeable = sylls.map((s, i) => (s.tone >= 1 && s.tone <= 4 ? i : -1)).filter((i) => i >= 0);
  const results = new Set();
  if (changeable.length === 0) return [];
  let guard = 0;
  while (results.size < count && guard++ < 200) {
    const copy = sylls.map((s) => ({ ...s }));
    // 1音節だけ、ときどき2音節を変える
    const n = changeable.length > 1 && rand() < 0.3 ? 2 : 1;
    const picked = shuffle(changeable, rand).slice(0, n);
    for (const i of picked) {
      const alternatives = [1, 2, 3, 4].filter((t) => t !== copy[i].tone);
      copy[i].tone = alternatives[Math.floor(rand() * alternatives.length)];
    }
    const num = toNum(copy);
    if (num !== correct) results.add(num);
  }
  return [...results].map((num) => numToMarked(num));
}

/** 声調の名前（色に頼らず、数字と記号も出す。設計書 4.13） */
export const TONE_LABELS = {
  1: { name: '1声', mark: 'ā', shape: '→', hint: '高く平らに' },
  2: { name: '2声', mark: 'á', shape: '↗', hint: '下から上へ' },
  3: { name: '3声', mark: 'ǎ', shape: '↘↗', hint: '低く抑える' },
  4: { name: '4声', mark: 'à', shape: '↘', hint: '上から一気に下へ' },
  5: { name: '軽声', mark: 'a', shape: '・', hint: '軽く短く' },
};

/** 配列を混ぜる（元の配列は変えない） */
export function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 声調の変化（変調）。書き方は元の声調のまま、実際に発音するときの声調を返す（設計書 5.10）。
 * - 3声＋3声 → 前が2声（你好 nǐ hǎo → ní hǎo）
 * - 不（bu4）＋4声 → 不 が2声（不去 bú qù）
 * - 一（yi1）＋4声 → 一 が2声（一个 yí gè）、一＋1・2・3声 → 一 が4声（一天 yì tiān）
 * 3声が3つ以上続く場合は扱わない（区切り方で変わるため、そういう語は出題に使わない）。
 * 例：sandhiTones('bu4 qu4') → [2, 4]
 */
export function sandhiTones(pinyinNum) {
  const s = parseNum(pinyinNum);
  const out = s.map((x) => x.tone);
  for (let i = 0; i < s.length - 1; i++) {
    const next = s[i + 1].tone;
    if (s[i].tone === 3 && next === 3) out[i] = 2;
    else if (s[i].base === 'bu' && s[i].tone === 4 && next === 4) out[i] = 2;
    else if (s[i].base === 'yi' && s[i].tone === 1 && next >= 1 && next <= 4) out[i] = next === 4 ? 2 : 4;
  }
  return out;
}
