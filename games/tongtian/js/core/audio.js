// ============================================================
// 音を鳴らす処理（設計書 4.12）
// 最初はブラウザの読み上げ（Web Speech API、言語 zh-CN）を使う。
// 将来、録音した音声ファイルに置き換えるときは、このファイルだけを直す。
// ============================================================

let settingsRef = { voice: null, rate: 1.0 };

/** ゲームの設定（声・速さ）を渡しておく */
export function useSettings(settings) {
  settingsRef = settings;
}

export const isSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** ブラウザが持っている中国語の声 */
export function chineseVoices() {
  if (!isSupported()) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('zh'));
}

/** 中国語の声があるか */
export const hasChineseVoice = () => chineseVoices().length > 0;

/** 使う声を選ぶ：設定の声 → 中国（zh-CN）の声 → ほかの中国語の声 */
function pickVoice() {
  const voices = chineseVoices();
  return voices.find((v) => v.voiceURI === settingsRef.voice)
    ?? voices.find((v) => /zh[-_]CN/i.test(v.lang))
    ?? voices[0]
    ?? null;
}

/** 声の一覧は遅れて届くことがあるので、届いたら知らせる */
export function onVoicesChanged(fn) {
  if (isSupported()) speechSynthesis.addEventListener('voiceschanged', fn);
}

/**
 * 中国語を読み上げる。読み終わったら解決する Promise を返す。
 * 中国語の声がなければ false で解決する（呼び出し側で案内を出す）。
 * @param {string} text 読む中国語
 * @param {{slow?:boolean}} opts slow：ゆっくり（0.7倍）
 */
export function speak(text, { slow = false } = {}) {
  return new Promise((resolve) => {
    if (!isSupported() || !text) { resolve(false); return; }
    const voice = pickVoice();
    if (!voice) { resolve(false); return; }
    speechSynthesis.cancel(); // 前の音を止める
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = slow ? 0.7 : (settingsRef.rate ?? 1.0);
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    speechSynthesis.speak(u);
  });
}

/** 中国語の声がないときの案内文 */
export const NO_VOICE_MESSAGE = '中国語の音声がありません。Windows の Edge などで開くと聞けることが多いです。';
