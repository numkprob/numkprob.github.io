import test from 'node:test';
import assert from 'node:assert/strict';
import {findHolds} from '../../games/climbtrack/js/systems/holds.js';

test('色と中心位置で候補を絞り、孤立画素と大きな背景を除く',()=>{
  const data=new Uint8Array(40000);
  function square(x,y,n,rgb){
    for(let i=x;i<x+n;i++) for(let j=y;j<y+n;j++) data.set(rgb,4*(100*j+i));
  }
  const blue=[35,90,180];
  square(10,10,10,blue);
  square(70,70,10,blue);
  square(5,5,1,blue);
  square(30,30,30,blue);
  square(10,70,10,[210,40,50]);
  square(70,10,10,[220,180,30]);
  const img={width:100,height:100,data};
  assert.deepEqual(['赤','青','黄'].map(c=>findHolds(img,c).length),[1,2,1]);
  assert.deepEqual(findHolds(img,'青',{x:.5,y:.5},{x:0,y:0}),[{x:.15,y:.15,size:100}]);
});
