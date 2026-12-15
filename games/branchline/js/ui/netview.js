// ============================================================
// 自分の路線網の画面（設計書 4.6・5.3）
//   読み込む（道具の JSON をファイルか貼り付けで） → 路線網の図 → 診断の一覧と手順書 → 正本と役割の表
// 読み込んだものは state.netmap（このブラウザの中）にだけ置く。どこにも送らない。
// ============================================================

import { h, s, toast, confirmDialog } from './dom.js';
import { chiefBox } from './chief.js';
import { rich } from './rich.js';
import { copyable } from './real.js';
import { CHAPTERS } from '../core/catalog.js';
import { DATA } from '../core/data.js';
import { sfx } from '../core/sfx.js';
import {
  ensureNet, parseMap, loadMap, removeMachine, resetStart, buildNetwork, diagnose, compareStart,
  guessOwner, LEVELS, ROLES,
} from '../systems/netmap.js';

const TOOL_URL = new URL('../../../../tools/git-map.py', import.meta.url).href;

/** 運用ルール帳で選んだログインの方式（なければ、おすすめの HTTPS） */
export function loginChoice(state) {
  const pick = state.rulebook?.research?.login?.choice ?? state.rulebook?.dev?.login?.choice;
  return pick === 'ssh' ? 'ssh' : 'https';
}

/** 診断に渡す設定 */
export function netOptions(state) {
  const net = ensureNet(state);
  return { owner: net.owner, ignore: net.ignore, plan: net.plan, login: loginChoice(state) };
}

export function netviewScreen(game, { focus = null } = {}) {
  const net = ensureNet(game.state);
  const maps = Object.values(net.latest);
  const opts = netOptions(game.state);
  const network = buildNetwork(maps, opts);
  const diags = diagnose(maps, opts);
  const cmp = maps.length ? compareStart(net, opts) : null;
  let filter = focus;

  const rerender = () => game.go('netmap', { focus: filter }, { keepPrevious: true });

  // ---------- 読み込み ----------
  const result = h('div', { class: 'real__result', 'aria-live': 'polite' });
  const area = h('textarea', {
    class: 'real__paste mono', rows: 6, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off',
    'aria-label': '道具が書き出した JSON を貼る欄', placeholder: '{ "tool": "git-map", … } を全部貼る',
  });

  function take(text, from) {
    const r = parseMap(text);
    if (!r.ok) {
      sfx.play('error');
      if (r.error === 'secrets') {
        area.value = '';
        result.replaceChildren(h('div', { class: 'real__secret', role: 'alert' },
          h('p', {}, h('strong', {}, `${from}に鍵やトークンらしい文字列が入っていました。読み込まず、保存もしていません。`)),
          h('ul', {}, r.secrets.map((x) => h('li', {}, x))),
          h('p', {}, '道具は鍵の中身を読まないので、ふつうは出ません。リモートの URL にトークンを埋め込んでいないか、git remote -v で確かめてください。本物の鍵なら、発行元で無効にして作り直すと安心です。')));
      } else {
        result.replaceChildren(h('p', { class: 'real__msg is-ng' }, r.error));
      }
      return false;
    }
    const { first, replaced } = loadMap(net, r.map);
    game.save();
    sfx.play(first ? 'depart' : 'ok');
    toast(first ? `「${r.map.machine}」の路線網を読み込みました（出発点として残します）` : `「${r.map.machine}」を読み込み直しました`);
    return { first, replaced };
  }

  const fileInput = h('input', {
    type: 'file', accept: '.json,application/json', multiple: true, class: 'visually-hidden', id: 'net-file',
    onchange: async () => {
      let ok = 0;
      for (const f of fileInput.files) {
        if (f.size > 8 * 1024 * 1024) { toast(`${f.name} は大きすぎます（8 MB まで）`, 'error'); continue; }
        if (take(await f.text(), `ファイル ${f.name} `)) ok += 1;
      }
      fileInput.value = '';
      if (ok) rerender();
    },
  });

  const loader = h('section', { class: 'group net-load' },
    h('h2', { class: 'group__title' }, maps.length ? '読み込む・読み込み直す' : '路線網を読み込む'),
    h('ol', { class: 'steps' },
      h('li', { class: 'steps__item' },
        h('p', { class: 'steps__text' }, rich('読み取りの道具 **git-map.py** を手に入れる（Python の標準のものだけで動く。読むだけで、何も書き換えない）。')),
        h('a', { class: 'btn btn--ghost btn--small', href: TOOL_URL, download: 'git-map.py' }, 'git-map.py を保存')),
      h('li', { class: 'steps__item' },
        h('p', { class: 'steps__text' }, rich('保存したフォルダでターミナルを開き、探すフォルダを並べて動かす。**PC**（PowerShell）なら：')),
        copyable('python git-map.py ~/research ~/dev --name pc'),
        h('p', { class: 'steps__text' }, rich('**研究室の計算機**なら、道具を送って（`scp`）、向こうで動かし、できた JSON を持ち帰る。計算機の別名は `~/.ssh/config` の Host の名前。')),
        copyable('scp git-map.py 計算機の別名:~/'),
        copyable('python3 git-map.py ~ --name lab'),
        copyable('scp 計算機の別名:~/git-map-lab.json .'),
        h('p', { class: 'field__hint' }, rich('ログインノードで動かす軽い作業です。ほかの人の大きなリポジトリがあって遅いときは `--fast`（履歴の中を調べない）。'))),
      h('li', { class: 'steps__item' },
        h('p', { class: 'steps__text' }, rich('できた **git-map-名前.json** を読み込む（いくつでも）。')),
        h('div', { class: 'field__actions' },
          h('label', { class: 'btn btn--primary', for: 'net-file' }, 'ファイルを選んで読み込む'), fileInput),
        h('details', { class: 'net-paste' },
          h('summary', {}, 'または、JSON の中身を貼る'),
          area,
          h('div', { class: 'field__actions' },
            h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => { if (take(area.value, '貼った文字')) rerender(); } }, '貼ったものを読み込む'))))),
    h('p', { class: 'field__hint' }, rich('読み込んだものは **このブラウザの中だけ** に置きます（GitHub にも公開 API にも送りません）。メールアドレスそのもの・鍵の中身は、道具が最初から出しません。計算機ごとに、最初に読み込んだものを「出発点」として残し、あとで比べます。')),
    result,
  );

  // ---------- 読み込んだ計算機 ----------
  const machinesBox = maps.length ? h('section', { class: 'group' },
    h('h2', { class: 'group__title' }, '読み込んだ計算機'),
    h('ul', { class: 'net-machines' }, maps.map((m) => {
      const st = net.start[m.machine];
      return h('li', { class: 'net-machine' },
        h('span', { class: `net-machine__kind is-${m.kind}` }, m.kind === 'server' ? '計算機' : 'PC'),
        h('span', { class: 'net-machine__name mono' }, m.machine),
        h('span', { class: 'net-machine__meta' },
          `${fmt(m.scannedAt)} に読んだ・リポジトリ ${m.repos.length}・Git なし ${m.untracked.length}`,
          st && st.scannedAt !== m.scannedAt ? `（出発点 ${fmt(st.scannedAt)}）` : '（これが出発点）'),
        h('span', { class: 'net-machine__actions' },
          st && st.scannedAt !== m.scannedAt ? h('button', {
            type: 'button', class: 'btn btn--ghost btn--small',
            onclick: async () => {
              if (!(await confirmDialog({ title: `「${m.machine}」の出発点を、今の読み込みにし直しますか？`, body: '出発点（最初の様子）が消え、今の様子が新しい出発点になります。比べて「直した数」が 0 に戻ります。', ok: 'し直す' }))) return;
              resetStart(net, m.machine); game.save(); rerender();
            },
          }, '出発点にし直す') : null,
          h('button', {
            type: 'button', class: 'btn btn--danger btn--small',
            onclick: async () => {
              if (!(await confirmDialog({ title: `「${m.machine}」を消しますか？`, body: 'このブラウザに置いた、この計算機の路線網（出発点も）が消えます。もう一度読み込めば戻ります。', ok: '消す', danger: true }))) return;
              removeMachine(net, m.machine); game.save(); rerender();
            },
          }, '消す')));
    })),
    h('div', { class: 'field__row' },
      h('label', { for: 'net-owner', class: 'field__label' }, '自分の GitHub の名前'),
      h('input', {
        id: 'net-owner', type: 'text', class: 'field__input mono', value: net.owner ?? '', placeholder: guessOwner(maps) ?? '（本社につないだリポジトリがない）',
        spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off',
        onchange: (e) => { net.owner = e.target.value.trim().replace(/[^\w-]/g, '') || null; game.save(); rerender(); },
      })),
    h('p', { class: 'field__hint' }, rich(`ほかの人の GitHub の写し（研究で使う公開のコードなど）は「借りた路線」として、厳しい印を付けません。空なら、いちばん多い持ち主（いまは **${network.owner ?? 'なし'}**）を自分とみなします。`)),
  ) : null;

  // ---------- まとめ ----------
  const counts = { high: 0, mid: 0, info: 0 };
  for (const d of diags) counts[d.level] += 1;
  const summaryBox = maps.length ? h('section', { class: 'net-summary', 'aria-label': '診断のまとめ' },
    ['high', 'mid', 'info'].map((lv) => h('div', { class: `net-count is-${lv}` },
      h('span', { class: 'net-count__n' }, counts[lv]), h('span', { class: 'net-count__t' }, LEVELS[lv].text))),
    cmp ? h('div', { class: 'net-count is-cmp' },
      h('span', { class: 'net-count__n' }, `${cmp.startCount} → ${cmp.nowCount}`),
      h('span', { class: 'net-count__t' }, `出発点 → いま（知っておく を除く）・直した ${cmp.fixed.length}`)) : null,
  ) : null;

  // ---------- 診断の一覧 ----------
  const listBox = h('div', { class: 'net-diags' });
  function renderList() {
    const shown = filter ? diags.filter((d) => `${d.machine}|${d.path}` === filter) : diags;
    const head = h('div', { class: 'net-diags__head' },
      h('h2', { class: 'group__title', id: 'net-diags' }, filter ? `診断：${filter.replace('|', ' の ')}` : `診断（${diags.length}）`),
      filter ? h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => { filter = null; renderList(); } }, '全部を見る') : null);
    if (!shown.length) {
      listBox.replaceChildren(head, h('p', { class: 'field__hint' }, filter ? 'ここには診断がありません。' : '診断はありません。路線網はきれいに整っています。'));
      return;
    }
    listBox.replaceChildren(head, h('ol', { class: 'net-diag-list' }, shown.map((d) => diagItem(d))));
  }

  function diagItem(d) {
    const ignoreKey = d.path ? `${d.machine}|${d.path}` : null;
    return h('li', { class: `net-diag is-${d.level}` },
      h('details', {},
        h('summary', {},
          h('span', { class: `net-diag__lv is-${d.level}` }, LEVELS[d.level].text),
          h('span', { class: 'net-diag__title' }, d.title),
          h('span', { class: 'net-diag__where mono' }, d.machine)),
        h('div', { class: 'net-diag__body' },
          h('p', {}, d.detail),
          d.note ? h('p', { class: 'net-diag__note' }, rich(`**注意**：${d.note}`)) : null,
          procedure('確かめる', d.check),
          procedure('直す', d.fix),
          procedure('戻し方', d.undo),
          h('div', { class: 'net-diag__refs' },
            d.chapters.length ? h('span', {}, '関係する章：') : null,
            d.chapters.map((id) => chapterLink(game, id)),
            d.incident ? incidentLink(game, d.incident) : null),
          h('p', { class: 'field__hint' }, rich('コマンドは **自分で** 打ちます（ゲームは何も変えません）。直したら道具をもう一度動かし、読み込み直すと、この診断が消えます。')),
          ignoreKey ? h('div', { class: 'field__actions' },
            h('button', {
              type: 'button', class: 'btn btn--ghost btn--small',
              onclick: () => { net.ignore[ignoreKey] = true; game.save(); toast('対象外にしました（「対象外にしたもの」から戻せます）'); rerender(); },
            }, `${d.path} を対象外にする`)) : null)));
  }

  function procedure(title, steps = []) {
    if (!steps.length) return null;
    return h('section', { class: 'net-proc' },
      h('h3', { class: 'net-proc__title' }, title),
      h('ol', { class: 'steps' }, steps.map((st) => h('li', { class: 'steps__item' },
        st.text ? h('p', { class: 'steps__text' }, rich(st.text)) : null,
        st.cmd ? copyable(st.cmd) : null))));
  }

  // ---------- 図 ----------
  const mapBox = maps.length ? h('section', { class: 'group net-mapbox' },
    h('h2', { class: 'group__title' }, '路線網'),
    h('p', { class: 'field__hint' }, rich('真ん中が本社（GitHub）、両側が計算機の「街」。線は本社の同じリポジトリにつながる写し。**↑** は本社に届けていない駅、**↓** は本社より遅れている駅（最後に fetch した時点）。赤い点線の **？** は、名前が同じなのに本社でつながっていない写し。駅を押すと、その診断だけを見られる。')),
    h('div', { class: 'net-map__scroll' }, drawNetwork(network, diags, (key) => {
      filter = key;
      renderList();
      listBox.scrollIntoView({ block: 'start', behavior: 'smooth' });
    })),
    legend(),
  ) : null;

  // ---------- 正本と役割 ----------
  const planBox = maps.length ? planSection(game, net, network, rerender) : null;

  // ---------- 対象外にしたもの ----------
  const ignored = Object.keys(net.ignore);
  const ignoreBox = ignored.length ? h('section', { class: 'group' },
    h('h2', { class: 'group__title' }, `対象外にしたもの（${ignored.length}）`),
    h('ul', { class: 'net-ignored' }, ignored.map((k) => h('li', {},
      h('span', { class: 'mono' }, k.replace('|', '：')),
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => { delete net.ignore[k]; game.save(); rerender(); } }, '戻す'))))) : null;

  renderList();

  return h('section', { class: 'screen netview' },
    h('div', { class: 'screen__top' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('hq') }, '← 指令室へ'),
    ),
    h('div', {},
      h('p', { class: 'hq__kicker' }, 'Branch Line ／ Network'),
      h('h1', { class: 'screen__title', tabindex: '-1' }, '自分の路線網'),
    ),
    chiefBox(maps.length
      ? (diags.some((d) => d.level === 'high')
        ? '赤い印（先に直す）から片付けろ。手順書は「確かめる → 直す → 戻し方」の順だ。打つのは君自身。直したら道具をもう一度動かして読み込め。'
        : '大きな穴はない。黄色の印も、ひとつずつ潰していけ。月に一度、読み込み直して点検するといい。')
      : 'ここでは、君の PC と研究室の計算機にあるリポジトリを1枚の路線網にする。道具は読むだけで、何も書き換えない。まず PC で動かしてみろ。'),
    summaryBox,
    mapBox,
    maps.length ? h('section', { class: 'group' }, listBox) : null,
    planBox,
    machinesBox,
    loader,
    ignoreBox,
  );
}

function fmt(iso) {
  return String(iso ?? '').replace('T', ' ').slice(0, 16) || '不明';
}

function chapterLink(game, id) {
  const c = CHAPTERS.find((x) => x.id === id);
  if (!c) return null;
  const ready = !!DATA.chapters[id];
  return ready
    ? h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('chapters', { focus: id }) }, `${c.no}章「${c.name}」`)
    : h('span', { class: 'badge badge--wip' }, `${c.no}章「${c.name}」（工事中）`);
}

function incidentLink(game, id) {
  const inc = DATA.incidents.incidents.find((i) => i.id === id);
  if (!inc) return null;
  return h('button', { type: 'button', class: 'btn btn--ghost btn--small', onclick: () => game.go('incident', { id }) }, `事故対応「${inc.title}」`);
}

function legend() {
  const item = (cls, text) => h('li', {}, h('span', { class: `net-legend__mark ${cls}` }), text);
  return h('ul', { class: 'net-legend' },
    item('is-sync', '本社と同じ'),
    item('is-ahead', '届けていない駅がある（↑）'),
    item('is-behind', '遅れている（↓）'),
    item('is-loose', '正本が分からない写し（？）'),
    item('is-folder', 'Git なしのフォルダ'),
    item('is-borrowed', '借りた路線'));
}

// ------------------------------------------------------------
// 路線網の図（SVG）
// ------------------------------------------------------------

const ROW = 28;
const TOWN_W = 300;
const HUB_W = 250;
const GAP = 110;
const HEAD = 44;

const clip = (t, n = 26) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** 文字の幅のおおよそ（全角は1字、半角は0.56字） */
function textWidth(t, size) {
  let w = 0;
  for (const ch of String(t)) w += /[\u0000-\u00ff]/.test(ch) ? 0.56 : 1;
  return w * size;
}

/** 幅に収まるように後ろを … で切る */
function fitText(t, width, size) {
  if (textWidth(t, size) <= width) return t;
  let out = '';
  for (const ch of String(t)) {
    if (textWidth(`${out}${ch}…`, size) > width) break;
    out += ch;
  }
  return `${out}…`;
}

/** 行ごとの診断の数（重さ別） */
function marksOf(diags) {
  const out = {};
  for (const d of diags) {
    const k = `${d.machine}|${d.path}`;
    out[k] ??= { high: 0, mid: 0, info: 0 };
    out[k][d.level] += 1;
  }
  return out;
}

function drawNetwork(network, diags, onPick) {
  const marks = marksOf(diags);
  const { towns, hub, loose } = network;
  // 本社の並び：自分のものを先に、写しの多い順
  const hubRows = [...hub].sort((a, b) => (a.borrowed - b.borrowed) || (b.copies.length - a.copies.length) || a.repo.localeCompare(b.repo));
  const hubIndex = new Map(hubRows.map((x, i) => [x.key, i]));

  // 街の置き場所：左右に交互、同じ側は下へ積む
  const sides = { left: [], right: [] };
  towns.forEach((t, i) => sides[i % 2 ? 'right' : 'left'].push(t));
  const townRows = (t) => t.repos.length + t.untracked.length + t.map.brokenGit.length;
  const pos = new Map(); // "machine|path" → { x, y, side }
  const xLeft = 10;
  const xHub = xLeft + TOWN_W + GAP;
  const xRight = xHub + HUB_W + GAP;
  const boxes = [];
  for (const [side, list] of Object.entries(sides)) {
    let y = 10;
    for (const t of list) {
      const x = side === 'left' ? xLeft : xRight;
      const hgt = HEAD + Math.max(1, townRows(t)) * ROW + 12;
      boxes.push({ t, x, y, hgt, side });
      let row = 0;
      const rows = [
        ...[...t.repos].sort((a, b) => (a.borrowed - b.borrowed) || (hubIndex.get(a.hubKey) ?? 999) - (hubIndex.get(b.hubKey) ?? 999) || a.repo.name.localeCompare(b.repo.name))
          .map((r) => ({ type: 'repo', r })),
        ...t.untracked.map((u) => ({ type: 'folder', u })),
        ...t.map.brokenGit.map((b) => ({ type: 'broken', b })),
      ];
      for (const item of rows) {
        const path = item.type === 'repo' ? item.r.repo.path : item.type === 'folder' ? item.u.path : item.b.path;
        pos.set(`${t.machine}|${path}`, { x, y: y + HEAD + row * ROW + ROW / 2, side, item });
        row += 1;
      }
      y += hgt + 24;
    }
  }
  const hubH = HEAD + Math.max(1, hubRows.length) * ROW + 12;
  const height = Math.max(hubH + 20, ...boxes.map((b) => b.y + b.hgt + 10));
  const width = sides.right.length ? xRight + TOWN_W + 10 : xHub + HUB_W + 10;
  const hubY = (i) => 10 + HEAD + i * ROW + ROW / 2;

  const lines = [];
  // 写し → 本社
  for (const t of towns) {
    for (const r of t.repos) {
      if (!r.hubKey) continue;
      const p = pos.get(`${t.machine}|${r.repo.path}`);
      const i = hubIndex.get(r.hubKey);
      const x1 = p.side === 'left' ? p.x + TOWN_W : p.x;
      const x2 = p.side === 'left' ? xHub : xHub + HUB_W;
      const up = r.repo.branches.reduce((n, b) => n + (b.unpushed ?? b.ahead ?? 0), 0);
      const down = r.repo.branches.reduce((n, b) => n + b.behind, 0);
      const cls = r.borrowed ? 'is-borrowed' : up && down ? 'is-both' : up ? 'is-ahead' : down ? 'is-behind' : 'is-sync';
      const mx = (x1 + x2) / 2;
      lines.push(s('path', { d: `M${x1} ${p.y} C${mx} ${p.y} ${mx} ${hubY(i)} ${x2} ${hubY(i)}`, class: `net-line ${cls}${r.ignored ? ' is-ignored' : ''}` }));
      if (up || down) {
        const lx = p.side === 'left' ? x1 + 8 : x1 - 8;
        lines.push(s('text', { x: lx, y: p.y - 6, class: `net-line__label ${cls}`, 'text-anchor': p.side === 'left' ? 'start' : 'end' },
          [up ? `↑${up}` : '', down ? `↓${down}` : ''].filter(Boolean).join(' ')));
      }
    }
  }
  // 正本が分からない写し（同じ名前どうしを点線で）
  for (const g of loose) {
    const ps = g.items.map((i) => pos.get(`${i.machine}|${i.path}`)).filter(Boolean);
    for (let k = 1; k < ps.length; k++) {
      const a = ps[0];
      const b = ps[k];
      const ax = a.side === 'left' ? a.x + TOWN_W : a.x;
      const bx = b.side === 'left' ? b.x + TOWN_W : b.x;
      const dip = Math.max(a.y, b.y) + 40;
      const d = a.side === b.side
        ? `M${ax} ${a.y} C${ax + (a.side === 'left' ? 60 : -60)} ${a.y} ${bx + (b.side === 'left' ? 60 : -60)} ${b.y} ${bx} ${b.y}`
        : `M${ax} ${a.y} C${(ax + bx) / 2} ${dip} ${(ax + bx) / 2} ${dip} ${bx} ${b.y}`;
      lines.push(s('path', { d, class: 'net-line is-loose' }));
      const midX = a.side === b.side ? ax + (a.side === 'left' ? 50 : -50) : (ax + bx) / 2;
      const midY = a.side === b.side ? (a.y + b.y) / 2 : dip - 10;
      lines.push(s('g', { class: 'net-q' }, s('circle', { cx: midX, cy: midY, r: 9 }), s('text', { x: midX, y: midY + 4, 'text-anchor': 'middle' }, '？')));
    }
  }

  const townEls = boxes.map(({ t, x, y, hgt }) => s('g', { class: `net-town is-${t.kind}` },
    s('rect', { x, y, width: TOWN_W, height: hgt, rx: 12, class: 'net-town__box' }),
    s('text', { x: x + 14, y: y + 26, class: 'net-town__name' }, `${t.kind === 'server' ? '計算機' : 'PC'}「${t.machine}」`),
    s('text', { x: x + TOWN_W - 14, y: y + 26, class: 'net-town__meta', 'text-anchor': 'end' }, `${t.repos.length} 路線・Git なし ${t.untracked.length}`),
    [...pos.entries()].filter(([k]) => k.startsWith(`${t.machine}|`)).map(([k, p]) => rowEl(k, p, marks[k], onPick)),
  ));

  const hubEl = s('g', { class: 'net-town is-hub' },
    s('rect', { x: xHub, y: 10, width: HUB_W, height: hubH, rx: 12, class: 'net-town__box' }),
    s('text', { x: xHub + 14, y: 36, class: 'net-town__name' }, '本社（GitHub）'),
    s('text', { x: xHub + HUB_W - 14, y: 36, class: 'net-town__meta', 'text-anchor': 'end' }, `${hubRows.length} 路線`),
    hubRows.length ? hubRows.map((x, i) => s('g', { class: `net-row is-hub${x.borrowed ? ' is-borrowed' : ''}` },
      s('title', {}, `${x.repo}（写し ${x.copies.length}：${x.copies.map((c) => `${c.machine} ${c.path}`).join('、')}）${x.borrowed ? '・借りた路線' : ''}`),
      s('rect', { x: xHub + 10, y: hubY(i) - 9, width: 18, height: 18, rx: 4, class: 'net-row__hq' }),
      s('text', { x: xHub + 36, y: hubY(i) + 4.5, class: 'net-row__name' }, clip(x.repo, 28)),
    )) : s('text', { x: xHub + 14, y: hubY(0) + 4, class: 'net-row__empty' }, 'まだ何もつながっていない'),
  );

  return s('svg', {
    class: 'net-map', viewBox: `0 0 ${width} ${height}`, style: `max-width: ${width}px`, role: 'img',
    'aria-label': `路線網の図。計算機 ${towns.length} 台、本社の路線 ${hubRows.length}。詳しくは下の診断の一覧。`,
  }, lines, hubEl, townEls);
}

function rowEl(key, p, mark, onPick) {
  const { x, y, item } = p;
  const name = item.type === 'repo' ? item.r.repo.name : item.type === 'folder' ? item.u.name : `${item.b.path}/.git`;
  const sub = item.type === 'repo'
    ? (item.r.repo.detached ? '札なし' : item.r.repo.branch ?? '')
    : item.type === 'folder' ? 'Git なし' : '空の .git';
  const cls = item.type === 'repo'
    ? `is-repo${item.r.borrowed ? ' is-borrowed' : ''}${item.r.hubKey ? '' : ' is-alone'}`
    : `is-${item.type}`;
  const ignored = (item.type === 'repo' && item.r.ignored) || (item.type === 'folder' && item.u.ignored);
  const dots = [];
  if (mark) {
    let dx = x + TOWN_W - 16;
    for (const lv of ['info', 'mid', 'high']) {
      if (!mark[lv]) continue;
      dots.push(s('g', { class: `net-dot is-${lv}` }, s('circle', { cx: dx, cy: y, r: 9 }), s('text', { x: dx, y: y + 3.8, 'text-anchor': 'middle' }, mark[lv])));
      dx -= 22;
    }
  }
  const g = s('g', {
    class: `net-row ${cls}${ignored ? ' is-ignored' : ''}`, tabindex: '0', role: 'button',
    'aria-label': `${name}（${sub}）${mark ? `・診断 ${mark.high + mark.mid + mark.info}` : ''}`,
  },
  s('title', {}, `${item.type === 'repo' ? item.r.repo.path : item.type === 'folder' ? item.u.path : item.b.path}${ignored ? '（対象外）' : ''}`),
  s('rect', { x: x + 4, y: y - ROW / 2 + 2, width: TOWN_W - 8, height: ROW - 4, rx: 6, class: 'net-row__hit' }),
  item.type === 'repo'
    ? s('circle', { cx: x + 20, cy: y, r: 7, class: 'net-row__stn' })
    : s('rect', { x: x + 13, y: y - 7, width: 14, height: 14, rx: 2, class: 'net-row__lot' }),
  (() => {
    // 名前と札の名前が、右の診断の印に重ならないように縮める（文字の幅はおおよそ）
    const room = TOWN_W - 34 - 14 - (mark ? ['high', 'mid', 'info'].filter((lv) => mark[lv]).length * 22 : 0);
    const shownName = fitText(name, room * 0.75, 13.5);
    const subRoom = room - textWidth(shownName, 13.5) - 8;
    const shownSub = subRoom > 30 ? fitText(sub, subRoom, 11.5) : '';
    return s('text', { x: x + 34, y: y + 4.5, class: 'net-row__name' }, shownName, shownSub ? s('tspan', { dx: 8, class: 'net-row__sub' }, shownSub) : null);
  })(),
  dots);
  const pick = () => onPick(key);
  g.addEventListener('click', pick);
  g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  return g;
}

// ------------------------------------------------------------
// 正本と役割の表（設計書 5.3 の 2）
// ------------------------------------------------------------

function planSection(game, net, network, rerender) {
  const machines = network.towns.map((t) => t.machine);
  // 写しが2か所以上あるもの：本社でつながった写し と 名前が同じだけの写し
  const groups = [
    ...network.hub.filter((x) => !x.borrowed && x.copies.length >= 2).map((x) => ({
      key: `hub:${x.key}`, name: x.repo, options: [{ id: 'hub', text: '本社（GitHub）' }, ...x.copies.map((c) => ({ id: `${c.machine}|${c.path}`, text: `${c.machine}：${c.path}` }))],
    })),
    ...network.loose.map((g) => ({
      key: g.key, name: g.name, options: g.items.map((i) => ({ id: `${i.machine}|${i.path}`, text: `${i.machine}：${i.path}${i.type === 'folder' ? '（Git なし）' : ''}` })),
    })),
  ];
  const roleRows = machines.map((m) => h('tr', {},
    h('th', { scope: 'row', class: 'mono' }, m),
    h('td', {}, h('div', { class: 'net-roles' }, ROLES.map((r) => {
      const id = `role-${m}-${r.id}`;
      const on = (net.roles[m] ?? []).includes(r.id);
      return h('label', { for: id, class: 'net-role' },
        h('input', {
          type: 'checkbox', id, checked: on,
          onchange: (e) => {
            const set = new Set(net.roles[m] ?? []);
            if (e.target.checked) set.add(r.id); else set.delete(r.id);
            net.roles[m] = [...set];
            game.save();
          },
        }), r.text);
    })))));
  const groupRows = groups.map((g) => {
    const cur = net.plan[g.key]?.canonical ?? null;
    const name = `plan-${g.key}`;
    return h('tr', {},
      h('th', { scope: 'row' }, g.name),
      h('td', {}, h('div', { class: 'net-roles' }, g.options.map((o) => h('label', { class: 'net-role' },
        h('input', {
          type: 'radio', name, value: o.id, checked: cur === o.id,
          onchange: () => { net.plan[g.key] = { canonical: o.id }; game.save(); toast(`${g.name} の正本：${o.text}`); rerender(); },
        }), o.text)))));
  });
  return h('section', { class: 'group' },
    h('h2', { class: 'group__title' }, '正本と役割を決める'),
    h('p', { class: 'field__hint' }, rich('**正本**は、そのプロジェクトの「正しい置き場所」。ほかは写し（clone）にして、写しどうしは必ず本社を通して同期する。計算機ごとの**役割**も決めておくと、どこで何をコミットするか迷わない。ここで選んだものは、このブラウザの中だけに保存します。')),
    h('h3', { class: 'net-proc__title' }, '計算機ごとの役割'),
    h('table', { class: 'net-table' }, h('tbody', {}, roleRows)),
    h('h3', { class: 'net-proc__title' }, `写しが2か所以上あるもの（${groups.length}）`),
    groups.length
      ? h('table', { class: 'net-table' }, h('tbody', {}, groupRows))
      : h('p', { class: 'field__hint' }, '2か所以上にある自分のプロジェクトは、まだありません（ほかの計算機も読み込むと出てきます）。'),
  );
}
