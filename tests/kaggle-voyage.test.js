import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../games/kaggle/index.html', import.meta.url), 'utf8');
function fragment(from,to){
  const start=html.indexOf(from), end=html.indexOf(to,start+1);
  assert.ok(start>=0 && end>start,from);
  return html.slice(start,end);
}

test('First Voyage: an older note keeps its result after newer submissions and reload',()=>{
  const find = Function('data',fragment('function resultFor(', 'function resultText(')+';return resultFor');
  const old={task:0,type:'提出',label:'tree',val:.71};
  const state={results:[old],notes:[['old','test']],noteLinks:{1:1}};
  state.results.unshift({task:1,type:'提出',label:'tree',val:.78});
  state.notes.unshift(['new','next']);
  const copy=JSON.parse(JSON.stringify(state));
  const lookup=find(copy);
  assert.deepEqual(lookup(copy.noteLinks[copy.notes.length-1]),old);
  assert.equal(lookup(0),undefined);
  assert.equal(lookup(3),undefined);
  assert.equal(find({})(1),undefined);
});

test('First Voyage: compare only matching tasks and scoring methods; hide unrelated notes',()=>{
  const rows=[];
  const add=(tag,text,parent)=>{
    const el={children:[],tag,text};
    if(parent===rows)rows.push(el);
    else parent.children.push(el);
    return el;
  };
  rows.replaceChildren=()=>{rows.length=0;};
  const data={
    results:[
      {task:0,type:'提出',val:.78,label:'new'},
      {task:0,type:'単一分割',val:.77,label:'other method'},
      {task:1,type:'提出',val:.81,label:'other task'},
      {task:0,type:'提出',val:.72,label:'base'},
    ],
    notes:[['new','one','two','three','next'],['legacy','old']],
    noteLinks:{2:4},
  };
  const render=Function('$','add','data','historyList','names','action',
    fragment('function renderHistory(){','const terms=[')+';return renderHistory');
  render(()=>rows,add,data,()=>data.results,['A','B'],()=>{})();
  const summary=JSON.stringify(rows[1]);
  assert.match(summary,/base/);
  assert.match(summary,/\+0\.0600/);
  assert.match(summary,/next/);
  assert.doesNotMatch(summary,/other method|other task|legacy/);
  for(const row of rows.slice(2))assert.doesNotMatch(JSON.stringify(row),/前回比|next/);
});

test('First Voyage: a failed note save preserves the draft, previous records and link',()=>{
  const data={notes:[['old']],noteLinks:{1:2},draft:['idea'],draftResult:1,results:[{},{}]};
  const before=structuredClone(data);
  const body=fragment('function persistProgress(', 'const first=')+
    fragment('function resultFor(', 'function resultText(')+
    fragment('noteForm.onsubmit=',"$('#status').textContent=");
  const form={};
  const get=Function('data','noteForm','$','fields','save',body+';return ()=>data')(
    data,form,()=>({value:'1'}),[{value:'idea'}],()=>false);
  form.onsubmit({preventDefault(){}});
  assert.deepEqual(get(),before);
});
