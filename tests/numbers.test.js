import test from "node:test";
import assert from "node:assert/strict";
import { start, submit, advance, rematch, register } from "../games/numbers/cpu.js";
import { createFilter, initialCount } from "../games/numbers/candidates.js";
import { readFileSync } from "node:fs";

test("パーティゲームの一覧からNumbersへ進み、タイトルから一覧へ戻れる", () => {
  const root = new URL("../", import.meta.url);
  const html = readFileSync(new URL("index.html", root), "utf8");
  const cards = html.split(/<li data-category="/).filter(item => item.includes('href="games/numbers/"'));
  assert.equal(cards.length, 1);
  assert.ok(cards[0].startsWith('party"'));
  const game = new URL("games/numbers/", root);
  const title = readFileSync(new URL("index.html", game), "utf8");
  const back = title.match(/href="([^"]+)">← 作品一覧に戻る/);
  assert.equal(new URL(back[1],game).href, new URL("#works",root).href);
  assert.match(html, /id="works"/);
});

test("候補数の初期値と20万件超の省略", () => {
  assert.equal(initialCount(4,true),10000);
  assert.equal(initialCount(4,false),5040);
  assert.equal(initialCount(6,false),151200);
  assert.equal(initialCount(10,true),10 ** 10);
  assert.equal(initialCount(10,false),3628800);
  assert.equal(createFilter(6,true,1),null);
  assert.equal(createFilter(7,false,10),null);
});

test("Python版の2桁の候補数と一致し、履歴の違う人を別々に絞り込む", () => {
  const filter = createFilter(2,true,5);
  assert.deepEqual(filter("12",[0,1,1,1,2]),[81,18,18,18,1]);
  assert.deepEqual(filter("13",[1,0,1,2,1]),[9,9,8,1,1]);
  assert.deepEqual(filter("13",[1,0,1,2,1]),[9,9,8,1,1]);
});

test("最大対象の6桁・重複なしを10人で判定。先頭0も含めPython版と一致", () => {
  const filter = createFilter(6,false,10);
  assert.deepEqual(filter("012345",[0,1,2,3,4,5,6,0,0,1]),
    [81901,51264,15015,2680,315,24,1,81901,81901,51264]);
});

test("残り1通りでは終了せず、再戦で候補を初期化する", () => {
  const g = make({digits:1});
  const filter = createFilter(1,true,1);
  for (const guess of "123456789") {
    submit(g,guess);
    assert.deepEqual(filter(guess,[g.history.at(-1).hits]),[10-Number(guess)]);
  }
  assert.equal(g.phase,"input");
  submit(g,"0");
  const next = rematch(g);
  assert.deepEqual(createFilter(next.digits,next.repeat,1)("1",[0]),[9]);
});

const base = { players: ["A"], digits: 4, repeat: true, rate: 0 };
const make = (options = {}) => start({...base,...options}, () => 0);

function groupRound(numbers, options = {}) {
  const g = make({group:true,players:numbers.map((_,i) => "P"+(i+1)), ...options});
  for (const number of numbers) {
    assert.equal(g.phase,"pass");
    assert.equal(register(g,number),false);
    advance(g);
    assert.equal(submit(g,number),false);
    assert.equal(register(g,number),true);
  }
  assert.equal(g.phase,"ready");
  assert.equal(g.history.length,0);
  advance(g);
  return g;
}

test("グループの登録は2人以上。無効な番号では次の人に移らない", () => {
  assert.throws(() => make({group:true}));
  const g = make({group:true,players:["A","B"],repeat:false});
  advance(g);
  for (const invalid of ["012","0012","12345","-123"]) assert.throws(() => register(g,invalid));
  assert.equal(g.phase,"register");
  assert.deepEqual(g.secrets,[]);
  register(g,"0123");
  assert.deepEqual(g.secrets,["0123"]);
});

test("1278で各2ヒット、交代後に自己一致で終了。公開履歴に未一致の番号を含めない", () => {
  const g = groupRound(["1234","5678"]);
  submit(g,"1278");
  assert.deepEqual(g.history[0].hits,[2,2]);
  assert.equal(g.phase,"handoff");
  assert.equal(submit(g,"1234"),false);
  advance(g);
  submit(g,"5678");
  assert.equal(g.phase,"won");
  assert.deepEqual(g.history[1].hits,[0,4]);
  assert.ok(!JSON.stringify(g.history).includes("1234"));
  assert.equal(g.totals,null);
});

test("同時一致した人だけに1.5倍。再戦で秘密を消し集計と順番を維持", () => {
  const g = groupRound(["0123","0123","0124"],{rate:10,factor:15});
  submit(g,"0123");
  assert.equal(g.phase,"won");
  assert.deepEqual(g.history[0].hits,[4,4,3]);
  assert.deepEqual(g.totals,[60,60,30]);
  assert.deepEqual(g.history[0].changes.map(c=>c.confirmed),[50,50,0]);
  const next = rematch(g);
  assert.equal(next.phase,"pass");
  assert.deepEqual(next.order,g.order);
  assert.deepEqual(next.secrets,[]);
  assert.deepEqual(next.history,[]);
  assert.deepEqual(next.totals,g.totals);
});

test("全員0は入力者だけに加算。1人でも一致したら該当者だけに加算", () => {
  const g = groupRound(["1234","5678"],{rate:20});
  submit(g,"9999");
  assert.deepEqual(g.totals,[20,0]);
  advance(g);
  submit(g,"1299");
  assert.deepEqual(g.totals,[60,0]);
});

test("10人の番号を個別に判定、完全一致の0.01杯単位を保持", () => {
  const g = groupRound([..."0123456789"],{digits:1,rate:10,factor:11});
  submit(g,"9");
  assert.deepEqual(g.history[0].hits,[0,0,0,0,0,0,0,0,0,1]);
  assert.deepEqual(g.totals,[0,0,0,0,0,0,0,0,0,11]);
});

test("先頭0・位置だけで判定し、正解後は受け付けない", () => {
  const values = [0,.1,.2,.3];
  const g = start(base, () => values.shift());
  assert.equal(g.secret, "0123");
  for (const guess of ["3210","0153","0123"]) submit(g, guess);
  assert.deepEqual(g.history.map(m => m.hits), [0,3,4]);
  assert.equal(g.phase, "won");
  assert.equal(submit(g, "0123"), false);
  assert.equal(g.history.length, 3);
  assert.equal(g.totals, null);
});

test("全桁数で重複なしの出題。無効入力は手番・集計に影響しない", () => {
  for (let digits=1; digits<=10; digits++) {
    const g = make({digits,repeat:false});
    assert.equal(g.secret.length, digits);
    assert.equal(new Set(g.secret).size, digits);
  }
  const g = make({repeat:false,players:["A","B"],rate:10});
  for (const guess of ["0012","123","abcd","12345",1234]) assert.throws(() => submit(g,guess));
  assert.deepEqual([g.turn,g.history.length,...g.totals],[0,0,0,0]);
});

test("交代前の連打を拒否し、最後の人から先頭に戻る", () => {
  const g = make({players:["A","B"]});
  submit(g,"1234");
  assert.equal(submit(g,"0000"),false);
  advance(g);
  advance(g);
  submit(g,"1000");
  advance(g);
  submit(g,"0000");
  assert.deepEqual(g.history.map(m => m.player),["A","B","A"]);
  assert.equal(g.phase,"won");
});

test("0ヒットは本人、1以上は他の全員。0.4＋0.2から0.5確定", () => {
  const g = make({players:["A","B","C"],rate:20});
  submit(g,"0011");
  assert.deepEqual(g.totals,[0,40,40]);
  advance(g);
  submit(g,"1111");
  assert.deepEqual(g.totals,[0,60,40]);
  assert.deepEqual(g.history[1].changes[1],{add:20,confirmed:50});
  advance(g);
  submit(g,"0000");
  assert.deepEqual(g.totals,[80,140,40]);
  assert.equal(g.history[2].changes[1].confirmed,50);
});

test("ひとりの正解は加算なし。再戦で端数を持ち越し、新規開始で解除", () => {
  const g = make({rate:40});
  submit(g,"1111");
  submit(g,"0000");
  const next = rematch(g, () => .5);
  assert.equal(next.secret,"5555");
  assert.deepEqual(next.totals,[40]);
  assert.equal(next.history.length,0);
  submit(next,"1111");
  assert.equal(next.history[0].changes[0].confirmed,50);
  assert.equal(make().totals,null);
});

test("抽選した順を再戦でも維持し、先頭から開始", () => {
  const g = make({players:["A","B","C"],shuffle:true});
  assert.deepEqual(g.order,["B","C","A"]);
  submit(g,"1234");
  advance(g);
  submit(g,"0000");
  const next = rematch(g);
  assert.deepEqual(next.order,g.order);
  assert.equal(next.turn,0);
});
