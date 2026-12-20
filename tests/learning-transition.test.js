import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exercise the application handlers without initiating account or market requests.
const read = path => readFileSync(new URL('../games/' + path, import.meta.url), 'utf8').replaceAll('\r\n','\n');
function part(s, from, to) {
  const start = s.indexOf(from), end = s.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return s.slice(start, end);
}

test('First Voyage: failures keep the last step and completion state', () => {
  const s = read('kaggle/index.html');
  const complete = part(s, "$('#finish').onclick", '\n}\nfunction go');
  const handlers = part(s, 'function save(){', 'let i=testing');
  for (const done of [false, true]) {
    const data = {done:done?[0,1]:[0],testStep:1};
    const button = {}, moved = [];
    let saved = 'other tab', warnings = 0;
    const storage = {getItem:()=>saved,setItem:(_,next)=>{saved=next;}};
    const get = Function('data','done','$','go','localStorage','warning',
      "let raw=null, blocked=false; const active=()=>true, key='test', i=1, testing=true, steps=[0,1];"+
      handlers + complete + ';return ()=>data')(data,done,()=>button,j=>moved.push(j),storage,()=>warnings++);
    button.onclick();
    assert.equal(saved,'other tab');
    assert.equal(warnings,1);
    assert.deepEqual(get().done,done?[0,1]:[0]);
    assert.deepEqual(moved,[]);
    saved=null;
    button.onclick();
    assert.deepEqual(JSON.parse(saved).done,done?[0]:[0,1]);
    assert.equal(JSON.parse(saved).testStep,done?1:-1);
    assert.deepEqual(moved,[done?1:-1]);
  }
});

test('通天塔: selecting a new starting point requires successful retry', () => {
  const s = read('tongtian/js/main.js');
  const callback = part(s,"'検証プレイ'),","} }, '開始地点の選択へ'").split('onclick: () => {').pop();
  const exit = Function(callback);
  const moves = [], attempts = [];
  const game = {playtestAccount:true,save:opts=>{attempts.push(opts);return attempts.length>1;},go:x=>moves.push(x)};
  exit.call(game);
  assert.deepEqual(moves,[]);
  exit.call(game);
  assert.deepEqual(attempts,[{retry:true},{retry:true}]);
  assert.deepEqual(moves,['title','playtest']);
});
