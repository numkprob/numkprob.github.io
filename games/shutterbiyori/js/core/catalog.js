// ============================================================
// トップのメニュー（設計書 3.1）
// stage：その画面ができる段階。まだのものは「準備中」の画面を出す。
// screen：できているときに開く画面の名前（js/main.js の SCREENS）
// ============================================================

export const MENU = [
  { id: 'themes', title: 'お題', en: 'Themes', desc: '機能 × 被写体 × 制約で、撮りに行く理由をもらう', stage: 1, screen: 'themes' },
  { id: 'features', title: '機能の解説', en: 'Camera', desc: 'ダイヤルとメニューで、写りがどう変わるか', stage: 1, screen: 'features' },
  { id: 'lessons', title: '加工の講座', en: 'Editing', desc: '無料ソフトのインストールから、Web 用の書き出しまで', stage: 3, screen: 'lessons' },
  { id: 'log', title: '撮影の記録', en: 'Log', desc: 'やったお題とメモ。写真の設定でお題の条件を確かめる', stage: 4, screen: 'log' },
  { id: 'glossary', title: '用語カード', en: 'Words', desc: '絞り・被写界深度・ISO 感度などを復習する', stage: 4, screen: 'glossary' },
];

/** 今の段階（タイトルや準備中の表示に使う） */
export const CURRENT_STAGE = 5;
