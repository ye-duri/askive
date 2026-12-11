// Keep only the three approved print overlays, never a preview containing sample portraits.
import {withTimeout} from '../media-ready.mjs';
const ready = new Map();

function openImage(src, frame, timeout) {
  const img = new Image();
  return withTimeout(new Promise((resolve,reject)=>{
    img.onload=()=>img.naturalWidth===frame.sourceWidth && img.naturalHeight===frame.sourceHeight
      ? resolve(img) : reject(Error('frame dimensions'));
    img.onerror=()=>reject(Error('frame image'));
    img.src=src;
  }),timeout,'frame timeout');
}
async function fromBlob(blob,frame) {
  const url=URL.createObjectURL(blob);
  try {return await openImage(url,frame,5000);}
  catch(error){URL.revokeObjectURL(url);throw error;}
}
async function openArt(frame) {
  const local=window.webkit?.messageHandlers?.studioFrame;
  if(local)try {
    const base64=await withTimeout(local.postMessage({id:frame.id,digest:frame.digest}),2500,'bundle timeout');
    if(typeof base64==='string'){
      const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
      return await fromBlob(new Blob([bytes],{type:'image/png'}),frame);
    }
  }catch{} // Older app or different bundled art: use the current artwork from the site.
  try {return await openImage(frame.src,frame,6000);}
  catch {
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
    try {
      const r=await fetch(frame.src,{cache:'reload',signal:abort.signal});
      if(!r.ok||r.headers.get('content-type')?.split(';')[0]!=='image/png')throw Error('frame HTTP '+r.status);
      return await fromBlob(await r.blob(),frame);
    }finally{clearTimeout(timer);}
  }
}
export function getFrameArt(frame) {
  if(!ready.has(frame.digest)){
    ready.set(frame.digest,openArt(frame).catch(error=>{ready.delete(frame.digest);throw error;}));
  }
  return ready.get(frame.digest);
}
