import { avatarPicker } from './avatar.js';
// ============================================================
// 設定画面
// - 名前・学習・表示・音声の設定（変えたらすぐ保存）
// - セーブの書き出し・読み込み・消去（設計書 4.11）
// ============================================================

import { h, confirmDialog, toast } from './dom.js';
import { exportSave, importSave, deleteSave } from '../core/state.js';
import { speak, useSettings, pickVoice, onVoicesChanged, voicesFor, genderOf } from '../core/audio.js';
import { setVolumes, sfx, unlock } from '../core/sound.js';
import { CHARACTERS } from '../systems/companions.js';
import { dailyTaskRecords, dailyTaskStatus, validReviewGoal } from '../systems/dailyTasks.js';

export function settingsScreen(game) {
  const backTo = game.previous === 'base' && game.state ? 'base' : 'title';
  const s = game.state;

  return h('section', { class: 'screen settings' },
    h('div', { class: 'screen__top' },
      h('button', { class: 'btn btn--ghost btn--small', onclick: () => game.go(backTo) },
        backTo === 'base' ? '← 野営地へ' : '← タイトルへ'),
    ),
    h('h1', { class: 'screen__title', tabindex: '-1' }, '設定'),

    s ? playSettings(game) : h('p', { class: 'notice' },
      '名前・学習・表示・音声の設定は、ゲームを始めると変えられます。下の「読み込む」で、書き出しておいたセーブを入れることもできます。'),

    !game.playtestKey && saveSettings(game),
  );
}

// ------------------------------------------------------------
// 遊び方の設定
// ------------------------------------------------------------
function playSettings(game) {
  const st = game.state.settings;
  const changed = () => { game.save(); };

  // 名前
  const nameInput = h('input', {
    id: 'set-name', class: 'field__input', type: 'text', maxlength: '12',
    value: game.state.player.name, autocomplete: 'off',
  });
  nameInput.addEventListener('change', () => {
    const v = nameInput.value.trim();
    if (!v) { nameInput.value = game.state.player.name; toast('名前は空にできません'); return; }
    game.state.player.name = v;
    changed();
    toast('名前を変えました');
  });

  // 1日の新しい語（5〜30）
  const newOut = h('output', { for: 'set-new', class: 'range__value' }, String(st.newPerDay));
  const newRange = h('input', {
    id: 'set-new', type: 'range', min: '5', max: '30', step: '1', value: String(st.newPerDay),
  });
  newRange.addEventListener('input', () => { newOut.textContent = newRange.value; });
  newRange.addEventListener('change', () => { st.newPerDay = Number(newRange.value); changed(); });

  const s = game.state;
  const reviewGoal = h('input', {
    id: 'set-review-goal', class: 'field__input', type: 'number', min: 1, step: 1,
    required: true, value: st.reviewGoal, 'aria-describedby': 'set-review-hint',
  });
  const goalHint = h('p', { id: 'set-review-hint', class: 'field__hint' });
  const updateGoalHint = () => {
    goalHint.textContent = `今日の目標は ${dailyTaskStatus(s, Date.now()).target} 問。変更は翌日から反映されます。`;
  };
  updateGoalHint();
  reviewGoal.addEventListener('change', () => {
    const value = reviewGoal.valueAsNumber;
    if (!validReviewGoal(value)) {
      reviewGoal.value = st.reviewGoal;
      toast('1以上の整数を入力してください');
      return;
    }
    if (value === st.reviewGoal) return;
    const previous = st.reviewGoal;
    const records = s.dailyTasks;
    s.dailyTasks = dailyTaskRecords(s, Date.now());
    st.reviewGoal = value;
    if (game.save({ retry: true })) toast('翌日からの復習目標を保存しました');
    else {
      s.dailyTasks = records;
      st.reviewGoal = previous;
      reviewGoal.value = previous;
    }
    updateGoalHint();
  });

  return h('div', { class: 'settings__groups' },
    group('プレイヤー',
      h('label', { class: 'field__label', for: 'set-name' }, '名前'),
      nameInput,
      avatarPicker(game.state.player.avatar, id => {
        const player = game.state.player;
        const previous = player.avatar;
        player.avatar = id;
        if (game.save()) return true;
        player.avatar = previous;
        toast('アイコンを保存できませんでした');
        return false;
      }),
    ),

    group('学習',
      h('label', { class: 'field__label', for: 'set-review-goal' }, 'デイリータスクの復習目標（問）'),
      reviewGoal, goalHint,
      h('label', { class: 'field__label', for: 'set-new' }, '1日に新しく覚える語の数'),
      h('div', { class: 'range' }, newRange, newOut),
      h('p', { class: 'field__hint' }, '初めは15がおすすめ。休んでも罰はありません。'),
    ),

    group('表示',
      toggle('ピンイン（読み方）を表示する', st.showPinyin, (v) => { st.showPinyin = v; changed(); }),
      toggle('日本語訳を表示する', st.showJa, (v) => { st.showJa = v; changed(); }),
    ),

    group('音声',
      h('p', { class: 'field__label' }, '読み上げの速さ'),
      h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': '読み上げの速さ' },
        [0.7, 1.0].map((rate) => {
          const id = `rate-${rate}`;
          const input = h('input', { type: 'radio', name: 'rate', id, value: String(rate), checked: st.rate === rate });
          input.addEventListener('change', () => { st.rate = rate; useSettings(st); changed(); });
          return h('label', { for: id }, input, h('span', {}, rate === 1 ? 'ふつう（1.0倍）' : 'ゆっくり（0.7倍）'));
        }),
      ),
      voicePicker(st, changed),
    ),

    group('音と声',
      volume('音楽', 'bgm', st, changed),
      volume('効果音', 'se', st, changed),
      volume('声', 'voice', st, changed),
      toggle('場面のせりふを自動で読み上げる', st.autoVoice, (v) => { st.autoVoice = v; changed(); }),
      toggle('日本語のせりふも読み上げる', st.jaVoice, (v) => { st.jaVoice = v; changed(); }),
      castVoices(st, changed),
    ),
  );
}

/** 音量のつまみ（0〜100%） */
function volume(label, key, st, changed) {
  const id = `set-vol-${key}`;
  const value = Math.round((st.sound[key] ?? 0) * 100);
  const outEl = h('output', { for: id, class: 'range__value' }, `${value}%`);
  const range = h('input', { id, type: 'range', min: '0', max: '100', step: '5', value: String(value) });
  range.addEventListener('input', () => {
    outEl.textContent = `${range.value}%`;
    st.sound[key] = Number(range.value) / 100;
    unlock();
    setVolumes(st.sound);
    useSettings(st);
  });
  range.addEventListener('change', () => {
    if (key === 'se') sfx('correct');
    if (key === 'voice') speak('你好！', { profile: CHARACTERS.xiaoyang.voice });
    changed();
  });
  return h('div', {}, h('label', { class: 'field__label', for: id }, label), h('div', { class: 'range' }, range, outEl));
}

/** 声の名前を短くする（「Microsoft Yunxi Online (Natural) - Chinese (Mainland)」→「Yunxi」） */
const shortName = (v) => v.name.replace(/^Microsoft /, '').replace(/ Online \(Natural\)/, '').replace(/ - .*$/, '');
const GENDER_LABEL = { m: '男性', f: '女性' };

/** 試しに読む文 */
const SAMPLE = {
  zh: (c) => `你好，我是${c.name}。`,
  ja: (c, id) => (id === 'bai' ? 'こんにちは。わたしは白です。' : `こんにちは。${c.reading.split('・').pop()}です。`),
};

/** 人物ごとに使う声。おまかせ（自動）か、ブラウザが持っている声から選ぶ */
function castVoices(st, changed) {
  const list = h('ul', { class: 'cast' });
  const fill = () => {
    list.replaceChildren(...Object.entries(CHARACTERS).map(([id, c]) => {
      const row = (lang, label) => {
        const voices = voicesFor(lang);
        const chosen = st.castVoice?.[id]?.[lang] ?? '';
        const auto = pickVoice(lang, c.voice[lang]);
        const autoName = auto.voice
          ? shortName(auto.voice) + (auto.pitch !== (c.voice[lang].pitch ?? 1) ? '・高さで代用' : '')
          : 'なし';
        const sel = h('select', { class: 'field__input cast__sel', 'aria-label': `${c.name}の${label}の声`, disabled: voices.length === 0 },
          h('option', { value: '' }, `おまかせ（${autoName}）`),
          ...voices.map((v) => {
            const g = GENDER_LABEL[genderOf(v)];
            return h('option', { value: v.voiceURI, selected: v.voiceURI === chosen }, `${shortName(v)}${g ? `（${g}）` : ''}`);
          }));
        sel.addEventListener('change', () => {
          st.castVoice ??= {};
          st.castVoice[id] ??= {};
          if (sel.value) st.castVoice[id][lang] = sel.value; else delete st.castVoice[id][lang];
          useSettings(st);
          changed();
          speak(SAMPLE[lang](c, id), { lang, profile: c.voice });
        });
        return h('div', { class: 'cast__row' },
          h('span', { class: 'cast__lang' }, label),
          sel,
          h('button', { type: 'button', class: 'btn btn--small btn--ghost', 'aria-label': `${c.name}の${label}の声を聞く`, onclick: async () => {
            unlock();
            useSettings(st);
            if (!(await speak(SAMPLE[lang](c, id), { lang, profile: c.voice }))) toast('この声はありません');
          } }, '▶'));
      };
      return h('li', {}, h('span', { class: 'cast__who' }, c.name), h('div', { class: 'cast__rows' }, row('zh', '中'), row('ja', '日')));
    }));
  };
  fill();
  onVoicesChanged(fill);
  return h('div', {},
    h('p', { class: 'field__label' }, '人物の声'),
    list,
    h('p', { class: 'field__hint' }, '選ぶとすぐ試しに読みます。（男性）（女性）は名前からの見分けで、分からない声には付きません。中国語の男性の声がない場合は、Windows の「設定」→「時刻と言語」→「音声」で「中国語（簡体字、中国）」の音声を追加すると Kangkang（男性）が使えます。'));
}

/** 中国語の声を選ぶ（ブラウザが持っている声の中から） */
function voicePicker(st, changed) {
  const select = h('select', { id: 'set-voice', class: 'field__input' });
  const hint = h('p', { class: 'field__hint' });
  const wrap = h('div', {},
    h('label', { class: 'field__label', for: 'set-voice' }, '中国語の声'),
    select, hint,
  );

  if (!('speechSynthesis' in window)) {
    select.disabled = true;
    hint.textContent = 'このブラウザは読み上げに対応していません。';
    return wrap;
  }

  const fill = () => {
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('zh'));
    select.replaceChildren(
      h('option', { value: '' }, 'おまかせ'),
      ...voices.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === st.voice }, `${v.name}（${v.lang}）`)),
    );
    select.disabled = voices.length === 0;
    hint.textContent = voices.length
      ? '声によって聞き取りやすさが違います。'
      : '中国語の音声がありません。Windows の Edge などで開くと使えることが多いです。';
  };
  fill();
  speechSynthesis.addEventListener('voiceschanged', fill);
  select.addEventListener('change', () => { st.voice = select.value || null; useSettings(st); changed(); });
  wrap.append(h('button', {
    type: 'button', class: 'btn btn--small', style: 'margin-top:8px',
    onclick: async () => { useSettings(st); if (!(await speak('你好，我是林晓阳。'))) toast('中国語の音声がありません'); },
  }, '▶ 試しに聞く'));
  return wrap;
}

// ------------------------------------------------------------
// セーブの書き出し・読み込み・消去
// ------------------------------------------------------------
function saveSettings(game) {
  // 書き出し
  const exportArea = h('textarea', { class: 'field__input mono', rows: '4', readonly: true, 'aria-label': '書き出したセーブの文字列' });
  const exportBox = h('div', { class: 'export', hidden: true },
    exportArea,
    h('div', { class: 'form__actions' },
      h('button', {
        class: 'btn btn--small',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(exportArea.value);
            toast('コピーしました');
          } catch {
            exportArea.select();
            toast('文字列を選びました。手動でコピーしてください');
          }
        },
      }, 'コピー'),
      h('button', {
        class: 'btn btn--small btn--ghost',
        onclick: () => {
          const blob = new Blob([exportArea.value], { type: 'text/plain' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `tongtian-save-${dateStamp()}.txt` });
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        },
      }, 'ファイルに保存'),
    ),
  );

  // 読み込み
  const importArea = h('textarea', {
    id: 'import-text', class: 'field__input mono', rows: '4',
    placeholder: 'TONGTIAN-SAVE. で始まる文字列を貼り付け',
  });
  const importError = h('p', { class: 'field__error', role: 'alert' });

  return group('セーブデータ',
    h('p', { class: 'field__hint' }, 'セーブはこのブラウザの中に自動で保存されます。別の端末へ移すときは、書き出した文字列を移した先で読み込みます。'),

    h('h3', { class: 'group__sub' }, '書き出す'),
    h('button', {
      class: 'btn',
      disabled: !game.state && game.originalSave == null,
      onclick: () => {
        exportArea.value = game.state ? exportSave(game.state) : game.originalSave;
        exportBox.hidden = false;
        exportArea.select();
      },
    }, game.loadError ? '元データを書き出す' : '文字列を作る'),
    exportBox,

    h('h3', { class: 'group__sub' }, h('label', { for: 'import-text' }, '読み込む')),
    importArea,
    importError,
    h('button', {
      class: 'btn',
      onclick: async () => {
        importError.textContent = '';
        let data;
        try {
          data = importSave(importArea.value);
        } catch (e) {
          importError.textContent = e.message;
          return;
        }
        if (game.state || game.loadError) {
          const ok = await confirmDialog(
            `「${data.player.name || '名前なし'}」のセーブを読み込みます。いまのセーブは上書きされます。よろしいですか？`,
            { ok: '読み込む', danger: true },
          );
          if (!ok) return;
        }
        const previous = game.state;
        game.state = data;
        if (!game.save({ retry: true })) {
          game.state = previous;
          importError.textContent = '保存できなかったため、読み込みを取り消しました。';
          return;
        }
        game.loadError = null;
        game.originalSave = null;
        toast('読み込みました');
        game.go('base');
      },
    }, '読み込む'),

    h('h3', { class: 'group__sub' }, '消す'),
    h('button', {
      class: 'btn btn--danger',
      disabled: !game.state,
      onclick: async () => {
        const ok = await confirmDialog(
          'セーブを消します。元に戻せません。よろしいですか？\n（念のため、先に書き出しておくと安心です）',
          { ok: '消す', danger: true },
        );
        if (!ok) return;
        deleteSave();
        game.state = null;
        toast('セーブを消しました');
        game.go('title');
      },
    }, 'セーブを消す'),
  );
}

// ------------------------------------------------------------
// 小さな部品
// ------------------------------------------------------------
function group(title, ...children) {
  return h('section', { class: 'group card-panel' }, h('h2', { class: 'group__title' }, title), ...children);
}

function toggle(label, checked, onChange) {
  const input = h('input', { type: 'checkbox', class: 'toggle__input', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'toggle' }, input, h('span', { class: 'toggle__track', 'aria-hidden': 'true' }), h('span', {}, label));
}

function dateStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
