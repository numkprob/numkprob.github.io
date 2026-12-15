import {uid} from './posts.js';

export async function importVideo(file, id = uid()) {
  if (file.type && !file.type.startsWith('video/')) throw Error('動画を選択してください');
  const v = document.createElement('video');
  v.muted = v.playsInline = true;
  v.preload = 'auto';
  const url = URL.createObjectURL(file);
  try {
    const thumb = await new Promise(resolve => {
      const timer = setTimeout(()=>resolve(null),5000);
      function done(blob) { clearTimeout(timer); resolve(blob); }
      v.onerror = ()=>done(null);
      v.onloadedmetadata = ()=> { if (Number.isFinite(v.duration)) v.currentTime = 0; };
      v.onloadeddata = v.onseeked = ()=>{
        if (v.readyState < 2) return;
        const canvas = document.createElement('canvas');
        const scale = Math.min(1,480/Math.max(v.videoWidth,v.videoHeight));
        canvas.width = v.videoWidth*scale;
        canvas.height = v.videoHeight*scale;
        canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
        canvas.toBlob(done,'image/jpeg',.8);
      };
      v.src = url;
    });
    return {id,blob:file.slice(0,file.size,file.type),type:file.type,bytes:file.size,thumb,
      durationSec:Number.isFinite(v.duration)?v.duration:null,createdAt:new Date().toISOString()};
  } finally { URL.revokeObjectURL(url); }
}
