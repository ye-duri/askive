// The event track is available to every device. An optional local override stays in IndexedDB.
const defaultURL=new URL('./good-news-instrumental.m4a',import.meta.url).href;
async function storeTrack(mode, operation) {
 const db=await new Promise((resolve,reject)=>{
  const request=indexedDB.open('yonsei-christmas-music',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('music');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('music',mode),request=operation(tx.objectStore('music'));
   tx.oncomplete=()=>resolve(request.result);
   tx.onabort=()=>reject(tx.error||new Error('storage'));
  });
 }finally{db.close();}
}
function validate(file){
 const player=new Audio(),url=URL.createObjectURL(file);
 return new Promise((resolve,reject)=>{
  const finish=ok=>{
   clearTimeout(timer);player.onloadedmetadata=player.onerror=null;
   player.removeAttribute('src');player.load();URL.revokeObjectURL(url);
   if(ok)resolve();else reject(Error('이 기기에서 재생할 수 없는 파일이에요. MP3 또는 M4A 파일을 골라 주세요.'));
  };
  const timer=setTimeout(()=>finish(false),10000);
  player.onloadedmetadata=()=>finish(Number.isFinite(player.duration)&&player.duration>0);
  player.onerror=()=>finish(false);player.preload='metadata';player.src=url;
 });
}
export function createDeviceMusic(onBlocked=()=>{}) {
 const audio=new Audio();audio.preload='none';audio.loop=true;
 let url='',name='',gain=null,source=null,ctx=null,state='idle',endTimer=0,fallbackRamp=0;
 const level=.32;let attempt=0;
 audio.src=defaultURL;
 function warm(){if(audio.preload==='none'){audio.preload='auto';audio.load();}}
 function stop(){
  attempt++;onBlocked(false);clearTimeout(endTimer);clearInterval(fallbackRamp);state='idle';audio.pause();audio.muted=true;
  if(gain){gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.value=0;}
 }
 function use(record){
  if(url)URL.revokeObjectURL(url);
  url=record?.file?URL.createObjectURL(record.file):'';name=record?.name||'';
  // A slow IndexedDB read must never interrupt a countdown already in progress.
  if(state==='idle')audio.src=url||defaultURL;
 }
 const ready=storeTrack('readonly',s=>s.get('capture')).then(record=>{if(record)use(record);});
 // Storage may be disabled on a shared device. Photos still work in that case.
 void ready.catch(()=>{});
 function prepare(context){
  if(state!=='idle')return;
  if(audio.src!==(url||defaultURL))audio.src=url||defaultURL;
  if(context&&!source){
   try{
    const g=context.createGain();g.gain.value=0;g.connect(context.destination);
    const s=context.createMediaElementSource(audio);s.connect(g);source=s;ctx=context;gain=g;
   }catch{}
  }
  // Unlock audible media during the start gesture on Safari. The gain keeps
  // camera setup silent, so no unmute gesture is needed when countdown begins.
  audio.muted=!gain;audio.volume=gain?1:0;try{audio.currentTime=0;}catch{}
  state='primed';void audio.play().catch(()=>{});
 }
 function start(context){
  if(state==='playing')return;
  if(state!=='primed')prepare(context);
  if(state!=='primed')return;
  try{audio.currentTime=0;}catch{}
  if(gain){gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.setValueAtTime(0,ctx.currentTime);gain.gain.linearRampToValueAtTime(level,ctx.currentTime+.2);}
  audio.volume=gain?1:level;audio.muted=false;state='playing';
  playAudibly();
 }
 function playAudibly(){
  const n=++attempt;
  const resume=ctx&&ctx.state!=='running'?ctx.resume():Promise.resolve();
  void Promise.all([resume,audio.play()]).then(()=>{if(n===attempt&&state==='playing')onBlocked(false);})
   .catch(()=>{if(n===attempt&&state==='playing')onBlocked(true);});
 }
 function retry(){
  if(state!=='playing')return;
  if(audio.error)audio.load();
  playAudibly();
 }
 function selectionVisibility(hidden){
  if(hidden&&state==='playing'){attempt++;state='suspended';audio.pause();}
  else if(!hidden&&state==='suspended'){state='playing';playAudibly();}
 }
 function fadeOut(){
  if(state!=='playing'){stop();return;}
  attempt++;onBlocked(false);state='fading';
  const duration=.95;
  if(gain){gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.setValueAtTime(gain.gain.value,ctx.currentTime);gain.gain.linearRampToValueAtTime(0,ctx.currentTime+duration);}
  else {const begin=performance.now();fallbackRamp=setInterval(()=>{audio.volume=Math.max(0,level*(1-(performance.now()-begin)/(duration*1000)));},40);}
  endTimer=setTimeout(stop,duration*1000);
 }
 async function save(file){
  await ready;await validate(file);
  const record={name:file.name,file};
  await storeTrack('readwrite',s=>s.put(record,'capture'));use(record);
 }
 async function remove(){
  await ready;await storeTrack('readwrite',s=>s.delete('capture'));use(null);
 }
 return {ready,warm,prepare,start,retry,fadeOut,selectionVisibility,stop,save,remove,get name(){return name;}};
}
export async function bindMusicSettings(music,panel){
 panel.hidden=false;
 const input=panel.querySelector('input'),remove=panel.querySelector('button'),message=panel.querySelector('[role=status]');
 const lock=on=>{input.disabled=on;remove.disabled=on||!music.name;};
 const describe=()=>{message.textContent=music.name?'등록된 반주 · '+music.name:'기본 반주 · 달빛마을 Good News (Instrumental)';};
 lock(true);
 try{await music.ready;describe();lock(false);}
 catch{message.textContent='기본 반주 Good News가 재생돼요. 이 브라우저에서는 개별 파일을 저장할 수 없어요.';return;}
 input.onchange=async()=>{
  const file=input.files[0];if(!file)return;
  lock(true);message.textContent='반주를 확인하고 있어요.';
  try{await music.save(file);describe();}
  catch(e){message.textContent=e.name==='QuotaExceededError'?'기기의 저장 공간이 부족해요.':(e.message?.includes('MP3')?e.message:'반주를 저장하지 못했어요.');}
  finally{input.value='';lock(false);}
 };
 remove.onclick=async()=>{
  lock(true);
  try{await music.remove();describe();}
  catch{message.textContent='반주 등록을 해제하지 못했어요.';}
  finally{lock(false);}
 };
}
