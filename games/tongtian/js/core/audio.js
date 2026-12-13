// ============================================================
// 声の読み上げ（設計書 4.12）
// ブラウザの読み上げ（Web Speech API）を使う。中国語（zh-CN）と日本語（ja-JP）。
// 人物ごとの声（profile）を渡すと、その人物に合う声（男性・女性）を選ぶ。
// 合う声がないブラウザでは、ある声の高さ（pitch）を変えて代用する。
// 将来、録音した音声ファイルに置き換えるときは、このファイルだけを直す。
// 効果音と音楽は sound.js。
// ============================================================

let settingsRef = { voice: null, rate: 1.0, sound: { voice: 1.0 } };

/** ゲームの設定（声・速さ・音量）を渡しておく */
export function useSettings(settings) {
  settingsRef = settings;
}

export const isSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

const langOf = (v) => v.lang.replace('_', '-').toLowerCase();

/** ブラウザが持っている、その言語の声（lang：'zh' か 'ja'） */
export function voicesFor(lang) {
  if (!isSupported()) return [];
  return speechSynthesis.getVoices().filter((v) => langOf(v).startsWith(lang));
}

/** ブラウザが持っている中国語の声 */
export const chineseVoices = () => voicesFor('zh');

/** 中国語の声があるか */
export const hasChineseVoice = () => chineseVoices().length > 0;

// 声の名前から男性・女性を見分ける（Edge・Chrome・Windows・Mac のよくある声）
// 日本語表示の Edge では「云希」「七海」のように漢字の名前になることがある
const MALE = /云|雲|康康|圭太|大智|直紀|一郎|yunxi|yunjian|yunyang|yunxia|yunye|yunze|yunfeng|yunhao|yunjie|yunjhe|kangkang|wanlung|li-mu|keita|daichi|naoki|ichiro|otoya|hattori/i;
const FEMALE = /晓|曉|慧慧|瑶瑶|七海|碧衣|真夕|志織|春香|歩美|xiaoxiao|xiaoyi|xiaobei|xiaoni|xiaochen|xiaohan|xiaomo|xiaoqiu|xiaorui|xiaoshuang|xiaoxuan|xiaoyan|xiaoyou|xiaozhen|huihui|yaoyao|hsiaochen|hsiaoyu|hanhan|tingting|ting-ting|mei-jia|sin-ji|hiumaan|hiugaai|nanami|aoi|mayu|shiori|haruka|ayumi|sayaka|kyoko|google/i;
export const genderOf = (v) => (MALE.test(v.name) ? 'm' : FEMALE.test(v.name) ? 'f' : null);

/** 学習の音（語・音節）に使う中国語の声：設定の声 → 中国（zh-CN）の声 → ほかの中国語の声 */
function narratorVoice() {
  const voices = chineseVoices();
  return voices.find((v) => v.voiceURI === settingsRef.voice)
    ?? voices.find((v) => /zh[-_]CN/i.test(v.lang))
    ?? voices[0]
    ?? null;
}

/**
 * 人物に合う声を選ぶ。
 * profile：{ gender: 'm'|'f', prefer: [声の名前の一部…], pitch }
 * chosen：設定で選んだ声（voiceURI）。あればそれを、高さを変えずに使う
 * 戻り値：{ voice, pitch, auto }（合う性別の声がなければ、ある声の高さを変える。auto＝自動で選んだ）
 */
export function pickVoice(lang, profile, chosen = null) {
  const voices = voicesFor(lang);
  if (chosen) {
    const v = voices.find((x) => x.voiceURI === chosen);
    if (v) return { voice: v, pitch: profile?.pitch ?? 1, auto: false };
  }
  if (!profile) return { voice: lang === 'zh' ? narratorVoice() : voices[0] ?? null, pitch: 1 };
  const local = (list) => list.filter((v) => lang !== 'zh' || /zh[-_]CN/i.test(v.lang));
  for (const name of profile.prefer ?? []) {
    const v = voices.find((x) => x.name.toLowerCase().includes(name.toLowerCase()));
    if (v) return { voice: v, pitch: profile.pitch ?? 1 };
  }
  const same = local(voices).filter((v) => genderOf(v) === profile.gender);
  if (same.length) return { voice: same[0], pitch: profile.pitch ?? 1 };
  const any = local(voices)[0] ?? voices[0] ?? null;
  if (!any) return { voice: null, pitch: 1 };
  // 性別の合う声がない：高さで寄せる（男性は低く、女性は高く）
  const g = genderOf(any);
  const shift = g === profile.gender ? 1 : profile.gender === 'm' ? 0.72 : 1.2;
  return { voice: any, pitch: (profile.pitch ?? 1) * shift };
}

/** 声の一覧は遅れて届くことがあるので、届いたら知らせる */
export function onVoicesChanged(fn) {
  if (isSupported()) speechSynthesis.addEventListener('voiceschanged', fn);
}

/** 読み上げを止める */
export function stopSpeaking() {
  if (isSupported()) speechSynthesis.cancel();
}

/**
 * 読み上げる。読み終わったら解決する Promise を返す。
 * 声がなければ false で解決する（呼び出し側で案内を出す）。
 * @param {string} text 読む文
 * @param {{slow?:boolean, lang?:'zh'|'ja', profile?:object}} opts
 *   slow：ゆっくり（0.7倍）、lang：言語（既定は中国語）、profile：人物の声（companions.js の voice）
 */
export function speak(text, { slow = false, lang = 'zh', profile = null } = {}) {
  return new Promise((resolve) => {
    if (!isSupported() || !text) { resolve(false); return; }
    const chosen = profile?.who ? settingsRef.castVoice?.[profile.who]?.[lang] ?? null : null;
    const { voice, pitch } = pickVoice(lang, profile?.[lang] ?? null, chosen);
    if (!voice) { resolve(false); return; }
    speechSynthesis.cancel(); // 前の音を止める
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.pitch = Math.min(2, Math.max(0, pitch));
    const base = lang === 'zh' ? (settingsRef.rate ?? 1.0) : 1.1;
    u.rate = (slow ? 0.7 : base) * (profile?.[lang]?.rate ?? 1);
    u.volume = settingsRef.sound?.voice ?? 1;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    speechSynthesis.speak(u);
  });
}

/** 中国語の声がないときの案内文 */
export const NO_VOICE_MESSAGE = '中国語の音声がありません。Windows の Edge などで開くと聞けることが多いです。';
