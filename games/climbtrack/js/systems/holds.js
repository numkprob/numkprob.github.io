export function candidates(image,color,a={x:0,y:0},b={x:1,y:1}){
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,800/Math.max(image.naturalWidth,image.naturalHeight));
  const w=canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
  const h=canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,w,h);
  return findHolds(ctx.getImageData(0,0,w,h),color,a,b);
}

export function findHolds({width:w,height:h,data},color,a={x:0,y:0},b={x:1,y:1}){
  const mask=new Uint8Array(w*h), queue=new Int32Array(w*h), out=[];
  for(let i=0;i<mask.length;i++){
    const r=data[i*4],g=data[i*4+1],b=data[i*4+2];
    mask[i]=color==='赤'?r-Math.max(g,b)>50 && g-b<45:
      color==='青'?b-r>42 && b-g>12:Math.min(r,g)-b>48 && Math.abs(r-g)<65;
  }
  // 上下左右でつながる色の塊ごとに中心を求める。
  for(let i=0;i<mask.length;i++){
    if(!mask[i]) continue;
    let n=0,x=0,y=0;
    function add(j){
      if(mask[j]){mask[j]=0;queue[n++]=j;}
    }
    add(i);
    for(let t=0;t<n;t++){
      const p=queue[t],u=p%w;
      x+=u;y+=Math.floor(p/w);
      if(u) add(p-1);
      if(u<w-1) add(p+1);
      add(p-w);add(p+w);
    }
    if(n>=Math.max(8,w*h*.00017)&&n<w*h*.06)
      out.push({x:(x/n+.5)/w,y:(y/n+.5)/h,size:n});
  }
  return out.filter(({x,y})=>(x-a.x)*(x-b.x)<=0 && (y-a.y)*(y-b.y)<=0)
    .sort((a,b)=>b.size-a.size).slice(0,40);
}
