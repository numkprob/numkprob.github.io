import {s} from './dom.js';

// 各図は頭の中心、体と手足、器具、測定する方向の順。座標は 300 × 142。
const floor='M24 123H276';
const bar='M86 12H214';
const hang='M150 47V83L133 116M150 83L167 116';
const arms='M116 12L132 50H168L184 12';
const plank='M75 51L150 75L245 109V122';
const poses={
  span:[[150,25],'M150 42V90M36 48H264M150 90L129 123M150 90L171 123','M36 59V91M264 59V91','M36 78H264','中指から中指まで'],
  split:[[150,21],'M150 39V78L40 111M150 78L260 111M150 44L120 74M150 44L180 74','','M40 127H260','かかとの間隔'],
  leg:[[49,105],'M68 113H150L253 113M150 113L229 29M78 108L119 108',floor,'M204 113A54 54 0 0 0 187 74','水平からの角度'],
  ankle:[[162,18],'M176 36L144 76L210 74L165 116H198M144 76L65 115H88M172 42L214 35',floor+'M218 12V123','M198 133H218','かかとを床につける'],
  step:[[130,20],'M137 37L127 66L129 117H144M127 66L167 36L195 68H208M137 39L208 24',floor+'M213 9V123','M231 68V123','床から足の位置まで'],
  balance:[[150,18],'M150 36V75L149 117H161M150 75L181 86L164 102M150 41L123 53L142 64M150 41L177 53L158 64',floor,'','軸足で静止'],
  calf:[[144,18],'M147 36L147 70L151 108L172 118M147 70L115 91L135 103M147 40L201 43',floor+'M206 10V123','M130 119V105','かかとを上げる'],
  hollow:[[70,77],'M85 91Q126 122 163 115L257 68M87 91L33 45',floor,'M133 91V109','腰を床につける'],
  side:[[65,42],plank+'M80 54V117H41M80 54L119 48L138 68',floor,'M95 34L252 88','肩・腰・足首を一直線に'],
  push:[[65,40],plank+'M80 54L112 85L75 117H49',floor,'M137 87V116','体を一直線に下ろす'],
  touch:[null,'M57 64L100 37M243 64L200 37M57 64v16M243 64v16','M57 17V121M243 17V121','M57 101H243','手の位置は91.4 cm間隔'],
  hang:[[150,30],hang+arms,bar,'','肩をすくめない'],
  pull:[[150,17],'M150 34V82L130 116M150 82L170 116M135 34L106 64L115 34M165 34L194 64L185 34M135 34H165','M85 34H215','M229 86V32','顎がバーを越えるまで'],
  lock:[[150,37],'M150 55V88L130 119M150 88L170 119M108 12V55H192V12',bar,'M108 42H121V55','肘を直角に保つ'],
  toes:[[150,33],'M150 50V107L202 14'+arms,bar,'M221 102V22','反動を使わない'],
  half:[null,'M58 109L129 80V37L172 37L182 49','M153 53H219V105','M129 54H146V37','指の第2関節は約90度'],
  open:[null,'M46 103L102 81L148 52L185 49','M155 56H219V108','','指を深く曲げ込まない'],
  pinch:[null,'M94 99L101 49Q124 10 169 39L187 91M107 84L130 48','M137 54H172V116H137Z','M111 95H133M199 95H177','親指と他の指で挟む']
};
for(const [key,x] of [['in',151],['out',218]]){
  poses[key]=[[150,18],'M150 36V65M118 65H184M118 65V116M184 65L'+x+' 116',
    'M93 71H207M184 74V122','M184 127H'+x,key==='in'?'足先を内側へ':'足先を外側へ'];
}

export function illustration(key){
  if(!key)return null;
  const [head,body,equipment,mark,title]=poses[key];
  const path=(d,stroke,width)=>s('path',{d,stroke,'stroke-width':width,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
  return s('svg',{viewBox:'0 0 300 176',role:'img','aria-label':title,class:'guide-pose'},
    path(equipment,'#898984',3),path(body,'#2d4a7c',8),
    head?s('circle',{cx:head[0],cy:head[1],r:12,fill:'#2d4a7c'}):null,
    path(mark,'#1c1d1f',2),
    s('text',{x:150,y:163,'text-anchor':'middle','font-size':15,fill:'#1c1d1f'},title));
}
