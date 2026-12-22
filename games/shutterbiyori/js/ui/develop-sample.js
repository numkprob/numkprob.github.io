export function developSample() {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  let seed = 7517;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const path = (points, fill) => {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const gradient = (y0, y1, stops) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    for (const [p, color] of stops) g.addColorStop(p, color);
    return g;
  };
  ctx.fillStyle = gradient(0, 300, [[0,'#60859d'],[.57,'#c9e2e9'],[1,'#fee0b4']]);
  ctx.fillRect(0, 0, 720, 480);

  // Layered cloud strokes leave bright folds around the sunlit ridge.
  for (let i = 0; i < 390; i++) {
    const x = 310 + rand() * 460, y = 28 + rand() * 135;
    const center = 85 - (x - 490) * .15;
    if (Math.abs(y - center) > 28 + rand() * 20) continue;
    ctx.fillStyle = rand() > .38 ? 'rgba(254,249,231,.14)' : 'rgba(151,181,200,.10)';
    ctx.beginPath();
    ctx.ellipse(x, y, 12 + rand() * 62, 1 + rand() * 6, -.13, 0, Math.PI * 2);
    ctx.fill();
  }
  const ridge = [[0,239],[91,193],[146,201],[231,143],[299,182],[369,143],[414,104],[463,150],[510,179],[585,144],[720,218]];
  path([...ridge,[720,308],[0,308]], '#647b88');
  path([[277,183],[369,143],[414,104],[463,150],[496,169],[454,159],[419,136],[405,150],[380,146],[355,164]], '#e5ded2');
  path([[369,143],[414,104],[405,150],[384,180],[350,208],[311,215]], '#8e9da3');
  for (let i = 0; i < 880; i++) {
    const x = 250 + rand() * 270, y = 114 + rand() * 95;
    if (y < Math.min(209, 106 + Math.abs(x - 414) * .75)) continue;
    ctx.fillStyle = rand() > .57 ? 'rgba(228,229,219,.20)' : 'rgba(49,70,86,.12)';
    ctx.fillRect(x, y, 2 + rand() * 12, .7 + rand() * 2);
  }
  path([[0,228],[70,230],[125,202],[193,213],[255,238],[365,249],[461,236],[527,248],[629,205],[720,236],[720,344],[0,333]], '#526c63');
  ctx.fillStyle = gradient(255,480,[[0,'#97b1ac'],[.38,'#839f98'],[1,'#243d45']]);
  path([[0,282],[112,264],[231,267],[341,259],[488,262],[720,284],[720,480],[0,480]], ctx.fillStyle);
  for(let i=0;i<1550;i++){
    const y=265+rand()*215,x=rand()*720;
    ctx.fillStyle=rand()>.55?'rgba(221,226,189,.22)':'rgba(19,44,56,.16)';
    ctx.fillRect(x,y,2+rand()*(4+(y-260)*.22),.6+rand()*1.4);
  }
  path([[0,303],[70,325],[129,339],[184,380],[115,412],[34,407],[0,421]], '#263d39');
  path([[0,380],[96,386],[162,440],[239,480],[0,480]], '#26322b');
  for (let i=0;i<1400;i++) {
    const x=rand()*217,y=303+rand()*177;
    if(x>Math.max(y<387? (y-303)*2:0,(y-388)*2.3+87))continue;
    ctx.fillStyle=['#344c3a','#3d583c','#606347','#222e28'][Math.floor(rand()*4)];
    ctx.fillRect(x,y,1+rand()*8,1+rand()*4);
  }
  function pine(x,y,size) {
    ctx.fillStyle='#493b30';
    ctx.fillRect(x-1,y-size*.75,2+size/52,size*.76);
    for(let j=0;j<7;j++){
      const f=j/7, top=y-size+f*size*.72, half=size*(.068+f*.17);
      path([[x,top-size*.10],[x+half,top+size*.26],[x+half*.34,top+size*.20],[x,top+size*.29],[x-half,top+size*.24]],
        ['#20362d','#2a4037','#405742','#2d4939'][Math.floor(rand()*4)]);
    }
  }
  for(let i=0;i<132;i++){
    const x=rand()*720; const y=264+Math.abs(x-355)*.082+rand()*10;
    pine(x,y,5+rand()*24);
  }
  for(let i=0;i<39;i++){
    const x=rand()*143,y=308+x*.52+rand()*14;
    pine(x,y,25+rand()*(88-x*.35));
  }
  for(let i=0;i<170;i++){
    const x=rand()*155,y=425+rand()*55;
    ctx.strokeStyle=['#77825b','#4d6145','#a09361'][Math.floor(rand()*3)];
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+3,y-8,x+(rand()-.5)*13,y-4-rand()*17);
    ctx.stroke();
  }

  const after = canvas.toDataURL();
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
    const channels=pixels.data;
    const luma=.2126*channels[i]+.7152*channels[i+1]+.0722*channels[i+2];
    // The "before" curve deliberately clips both ends while the painting preserves texture.
    const tone=Math.max(0,Math.min(255,(luma-123)*1.72+137));
    for(let c=0;c<3;c++) channels[i+c]=tone+(channels[i+c]-luma)*.88;
  }
  ctx.putImageData(pixels,0,0);
  return [canvas.toDataURL(), after];
}

