// Each capture owns its album and in-flight requests, even when the kiosk starts a new session.
export function createAlbumDelivery(api, encodeOriginals, policyVersion, printTheme) {
 let pinned=false,album, reserving, staging, staged=false, closed=false, published=false, finishing;
 const active=()=>{if(closed)throw Error('촬영이 종료됐어요.');};
 const path=id=>'/api/gallery/albums/'+id;
 function reserve(){
  active();if(album)return Promise.resolve(album);
  return reserving??=(async()=>{
   await api('/api/gallery/capture/start',{method:'POST'});active();
   album=await api('/api/gallery/albums',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,policyVersion,captureCount:6,printTheme})});
   active();return album;
  })().finally(()=>{reserving=null;});
 }
 async function put(target,part,body){
  try{
   await api(path(target.id),{method:'PUT',headers:{'X-Yonsei-Upload-Part':part,...(part==='finish'?{'X-Yonsei-Print-QR':'embedded'}:{})},body});
  }catch(e){
   if(!pinned&&album===target&&[401,404,410].includes(e.status)){album=null;staged=false;}
   throw e;
  }
 }
 function stage(){
  active();if(staged)return Promise.resolve();
  return staging??=(async()=>{
   const [target,files]=await Promise.all([reserve(),encodeOriginals()]);active();
   const body=new FormData();files.forEach((file,i)=>body.append(String(i),file,i+'.jpg'));
   await put(target,'originals',body);staged=true;
  })().finally(()=>{staging=null;});
 }
 function finish(render){
  active();
  return finishing??=(async()=>{
   const target=await reserve();active();
   const [,art]=await Promise.all([stage(),render(target.id)]);active();
   const body=new FormData();body.append('8',art.gallery,'result.jpg');body.append('9',art.print,'print.jpg');
   await put(target,'finish',body);active();published=true;
   return {target,art};
  })().finally(()=>{finishing=null;});
 }
 function close(){
  closed=true;
  // If a guest leaves early, delete their private draft after outstanding writes settle.
  if(!published)void Promise.allSettled([reserving,staging,finishing]).then(()=>{
   if(album&&!published)return api(path(album.id),{method:'DELETE',keepalive:true});
  }).catch(()=>{}); // Unreachable drafts also expire under the normal 24-hour policy.
 }
 return {reserve,stage,finish,close,pin(id){if(album?.id!==id)throw Error('사진함 주소를 다시 확인해 주세요.');pinned=true;}};
}
