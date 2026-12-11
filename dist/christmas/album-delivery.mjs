// One album per guest. The private print sheet and public gallery have independent readiness.
export function createAlbumDelivery(api, encodeOriginals, policyVersion, printTheme, onRetry=()=>{}) {
 let album,reserving,closed=false,pinned=false,finalizing,uploading,printing,keep=false;
 const reservationKey=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 const active=()=>{if(closed||album?.expiresAt<=Date.now())throw Error('사진함 이용이 종료됐어요.');};
 const path=()=>'/api/gallery/albums/'+album.id;
 async function reliable(part,perform){
  for(let attempt=0;;attempt++){
   active();
   try{return await perform();}catch(e){
    if(!(e.retryable||[408,409,425,429,500,502,503,504].includes(e.status)))throw e;
    active();onRetry(part,e.status||0);
    const ms=Math.min(30000,Math.max(e.retryAfter||0,1000*2**Math.min(attempt,5)));
    await new Promise(resolve=>setTimeout(resolve,ms));
   }
  }
 }
 function reserve(){
  active();if(album)return Promise.resolve(album);
  return reserving??=(async()=>{
   const connect=()=>reliable('reserve',()=>api('/api/gallery/capture/start',{method:'POST'},12000));
   const claim=()=>reliable('reserve',()=>api('/api/gallery/albums',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,policyVersion,captureCount:6,printTheme,finalFirst:true,sheetFirst:true,reservationKey})},15000));
   await connect();active();
   try{album=await claim();}catch(error){
    if(error.status!==401)throw error;
    await connect();active();album=await claim();
   }
   active();return album;
  })().finally(()=>{reserving=null;});
 }
 function put(part,body){
  return reliable(part,()=>api(path(),{method:'PUT',priority:part==='originals'?'low':'high',headers:{'X-Yonsei-Upload-Part':part,...(part!=='originals'?{'X-Yonsei-Print-QR':'embedded'}:{})},body},150000));
 }
 function final(render){
  return finalizing??=(async()=>{
   const target=await reserve(),art=await render(target.id);active();
   const body=new FormData();if(!target.sheetFirst)body.append('8',art.gallery,'result.jpg');body.append('9',art.print,'print.jpg');
   await put(target.sheetFirst?'sheet':'finish',body);keep=true;
  })().catch(e=>{finalizing=null;throw e;});
 }
 function originals(gallery){
  return uploading??=(async()=>{
   const files=await encodeOriginals();active();
   const body=new FormData();if(album.sheetFirst)body.append('8',gallery,'result.jpg');files.forEach((f,i)=>body.append(String(i),f,i+'.jpg'));
   await put('originals',body);
  })().catch(e=>{uploading=null;throw e;});
 }
 function print(render,onSubmitting){
  return printing??=(async()=>{
   await final(render);onSubmitting?.();
   await reliable('print',()=>api(path()+'/print',{method:'POST',priority:'high'}));
  })().catch(e=>{printing=null;throw e;});
 }
 function close(){
  closed=true;
  // An issued QR or an accepted print job must never be deleted by a screen transition.
  if(!pinned&&!keep)void Promise.allSettled([reserving,finalizing]).then(()=>{
   if(album&&!keep)return api(path(),{method:'DELETE',keepalive:true});
  }).catch(()=>{});
 }
 return {reserve,final,originals,print,close,pin(id){if(album?.id!==id)throw Error('사진함 주소를 다시 확인해 주세요.');pinned=true;}};
}
