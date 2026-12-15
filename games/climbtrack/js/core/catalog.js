// ============================================================
// 画面の一覧（設計書 docs/climbtrack-design.md 3.1・7）
// 下のタブの帯に出す4つと、それぞれを作る段階。
// ============================================================

/** 今の段階（設定画面の下に出す） */
export const CURRENT_STAGE = 0;

/**
 * 下のタブ。id は URL の # の名前（timeline だけは # なし）。
 * stage：中身を作る段階。CURRENT_STAGE より大きいものは「準備中」を出す。
 */
export const TABS = [
  {
    id: 'timeline', label: 'タイムライン', icon: 'timeline', stage: 1,
    title: 'タイムライン',
    desc: '登った1本ごとの投稿が、新しい順に並びます。動画があればサムネイルから再生でき、グレード・結果・傾斜で絞り込めます。',
  },
  {
    id: 'post', label: '投稿', icon: 'plus', stage: 1, primary: true,
    title: '投稿する',
    desc: '今日のセッション → 課題（グレード・傾斜）→ 結果とトライ数 → 動画、の順にタップで入れます。1件 30 秒以内が目標です。',
  },
  {
    id: 'charts', label: 'グラフ', icon: 'chart', stage: 1,
    title: 'グラフ',
    desc: '週ごとの完登数（グレード別の積み上げ棒）と、グレード別の完登率の2枚から始めます。段階2で増やします。',
  },
  {
    id: 'settings', label: '設定', icon: 'settings', stage: 0,
    title: '設定',
    desc: '',
  },
];

/** id からタブを探す */
export function findTab(id) {
  return TABS.find((t) => t.id === id) ?? null;
}
