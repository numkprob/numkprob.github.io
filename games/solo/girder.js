const JOINT=2
function createGirder(c){
const {random,sin}=Math
function rect(color,a,b,w,h){c.fillStyle=color;c.fillRect(a,b,w,h)}
function dot(color,a,b,r){c.fillStyle=color;c.beginPath();c.arc(a,b,r,0,7);c.fill()}
function poly(color,...p){
 c.fillStyle=color;c.beginPath();for(let i=0;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fill()
}
const grain=document.createElement('canvas')
grain.width=220;grain.height=512
const g=grain.getContext('2d')
for(let i=0;i<19000;i++){
 g.fillStyle=random()<.5?'#0002':'#fff2'
 g.fillRect(random()*220,random()*512,random()*2,random()*7)
}
const pat=c.createPattern(grain,'repeat')
return function beam({W,H,U,d,mode,wet,city,storm=0,lean=0,turn=0}){
 const y=H*.17, end=mode===3?200:30-d
 // The skyline and both flange edges share the same level horizon.
 const h=Math.max(H*1.78,W*1.36)*(1+Math.min(d,60)*.001)
 const top=y-h*.104
 rect('#a9d6f5',-W,-H,2*W,H*3)
 if(city.naturalWidth)c.drawImage(city,-h*.375,top,h*.75,h)
 const project=z=>H*1.34/(z+1.6),a=project(end),b=H*1.6
 const width=z=>z*U/H*.175, r=width(a),l=width(b)
 if(wet)rect('rgba(9,28,49,'+(.49*wet+.2*storm)+')',-W,-H,2*W,H*3)
 c.save();c.translate(-lean*U*.12,y+H*turn*.62)
 if(mode!==3){
 rect('#1a2836',-r*17,a,r*34,H*2)
 for(let i=-8;i<=8;i++)rect('#41505a',i*r*2,a,r*.35,H*2)
 poly('#81909a',-17*r,a,17*r,a,13*r,a*.46,-13*r,a*.46)
 rect('#ffb637',-17*r,a-r*.42,r*34,r*.47)
 for(let i=-8;i<9;i++)rect('#19272e',i*r*2,a-r*.42,r,r*.47)
 }
 poly('#202a34',-r,a,r,a,l,b,-l,b,-l*1.03,b,-r*1.03,a)
 c.beginPath();c.moveTo(-r,a);c.lineTo(r,a);c.lineTo(l,b);c.lineTo(-l,b);c.clip()
 let metal=c.createLinearGradient(-width(H),0,width(H),0)
 ;['#26333e','#d3dce2','#778592','#394b57','#879daf','#e5eef1','#58636d'].forEach((s,i)=>metal.addColorStop(i/6,s))
 rect(metal,-l,a,2*l,b)
 rect(pat,-l,0,2*l,b)
 if(wet){
 c.save();c.globalAlpha=wet
 rect('#0b243a66',-l,a,l*2,b)
 for(let i=0;i<280;i++){
 let z=project(i*.091),q=sin(i*143)*width(z)
 rect('#cfedff88',q,z,z*.007,z*.0018)
 }
 c.restore()
 }
 for(let s of [-1,1]){
 poly('#f3fcff',s*r,a,s*l,b,s*l*.958,b,s*r*.958,a)
 poly('#293646',s*r*.94,a,s*l*.94,b,s*l*.9,b,s*r*.9,a)
 }
 // Plates are fixed at world-space intervals. Only their projected depth changes.
 const first=Math.max(1,Math.ceil((d-.25)/JOINT))
 const last=Math.floor((d+Math.min(36,end))/JOINT)
 for(let n=last;n>=first;n--){
   const ahead=n*JOINT-d
   if(mode!==3&&n*JOINT>=30)continue
   const z=project(ahead),w=width(z)
   const back=project(ahead+.085),front=project(ahead-.085)
   const u=width(back)*.89,l=width(front)*.89
   poly('#20334699',-u,back,u,back,l,front,-l,front)
   rect('#c6d4dd',-u,back,2*u,Math.max(.6,w*.018))
   rect('#101a25',-w,z,w*2,Math.max(.8,w*.049))
   rect('#e1ebef',-w,z+w*.047,2*w,w*.018)
   for(const side of [-1,1])for(const y of [project(ahead+.048),project(ahead-.048)]){
     const a=width(y),b=side*a*.66
     dot('#142130',b,y,a*.077)
     dot('#9aadb9',b,y-a*.019,a*.057)
     dot('#ecf7ff',b-a*.013,y-a*.044,a*.022)
   }
 }
 c.restore()
}
}
