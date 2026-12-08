// Four cuts from the studio's original bell demo, in one small local recording.
// Time offsets stay valid when decodeAudioData resamples to the device's rate.
const clips={welcome:[0,.86],tick:[.86,.38],last:[1.24,.38],ready:[1.62,1.66]};
export function createChristmasCues(){
 let bytes,decoding,owner,generation=0;
 const active=new Set();
 function warm(){
  // No sound is played and no audio session is opened while the poster is idle.
  return bytes??=fetch(new URL('bells.wav',import.meta.url)).then(r=>{
   if(!r.ok)throw Error();return r.arrayBuffer();
  }).catch(()=>{bytes=null;return null;});
 }
 function stop(){
  generation++;
  for(const node of active){try{node.stop();}catch{}}
  active.clear();
 }
 async function play(ctx,cue){
  const cut=clips[cue];if(!ctx||!cut||document.hidden)return;
  const epoch=generation,requested=performance.now();
  try{
   if(ctx.state!=='running')return;
   if(owner!==ctx){owner=ctx;decoding=null;}
   const decodingNow=decoding??=warm().then(data=>data?ctx.decodeAudioData(data.slice(0)):null);
   const buffer=await decodingNow;
   if(!buffer){if(decoding===decodingNow)decoding=null;return;}
   if(epoch!==generation||document.hidden||ctx.state!=='running'||performance.now()-requested>(cue==='welcome'?650:300))return;
   const src=ctx.createBufferSource();src.buffer=buffer;src.connect(ctx.destination);
   active.add(src);src.onended=()=>{active.delete(src);src.disconnect();};
   src.start(0,...cut);
  }catch{if(owner===ctx)decoding=null;} // Audio availability never blocks a photo.
 }
 return {warm,play,stop};
}
