import {createAlbumDelivery} from './christmas/album-delivery.mjs';
import {compactGalleryUrl} from './gallery-link.mjs';
/*! QR Code Generator (c) 2009 Kazuhiko Arase, MIT license. */
import qrcode from './print/vendor/qrcode.mjs';
import {christmasFrames, printPair} from './christmas/frames.mjs?v=bundled-art';
import {getFrameArt} from './christmas/frame-art.mjs';
import {createDeviceMusic,bindMusicSettings} from './christmas/device-music.mjs?v=picker-start';
import {createChristmasCues} from './christmas/sounds.mjs?v=single-welcome';
const winterCues=createChristmasCues();
void winterCues.warm();
const shootingMusic=createDeviceMusic(blocked=>{document.getElementById('music-retry').hidden=!blocked;});
import {withTimeout, waitForVideo} from './media-ready.mjs';
const $ = id => document.getElementById(id);
const video = $('video');
let selected = null, stream = null, facing = 'user', busy = false, cameraBusy = false;
let countdownRun = 0, cameraRun = 0, blob = null, resultURL = null;
let sessionRun=0, lastActivity=Date.now(), idleWarning=false, printing=false, externalActionStarted=0;
let cameraDeviceId = '', cameraDevices = [], deviceListRun = 0;
let shotSession = null;
let advanceCapture = null;
let initializing=false, choice=null, choiceVersion=0, loadingChoice=false;
let selectionDeadline=0, selectionClock=null;
let phase = new URLSearchParams(location.search).get('setup')==='1'?'permission':'intro';
if(phase==='permission')void bindMusicSettings(shootingMusic,$('device-music-setup'));
let automatic=false, album=null, resultJob=null;
let nativePrintBusy=false;
const transfers=new Set(),transferLimit=3;
function transferNotice(){
 const el=$('transfer-note'),full=transfers.size>=transferLimit;
 el.hidden=!transfers.size;
 el.textContent=full?'사진 전송이 밀려 있어요. 연결을 확인해 주세요. 한 건이 끝나면 촬영을 시작할 수 있어요.':
  transfers.size?'이전 사진 전송 중 · 앱을 열어 두세요.':'';
 $('intro-start').disabled=initializing||full;
}

let cameraAccessGranted = false;
let selecting = false, chosen = [], activeSlot=-1;
const selectedCount=()=>chosen.filter(Number.isInteger).length;
const cutCount=4;

const frameCount=f=>f.count||f.slots?.length||4;
const CAPTURE_TOTAL = 6;
const qrPolicyVersion='2026-12-09-christmas-qr';
const status = (message, error = false) => { $('status').textContent = message; $('status').classList.toggle('error', error);if(phase==='permission')$('permission-status').textContent=message;if(phase==='intro'){$('intro-status').hidden=!error;$('intro-status').textContent=error?message:'';} };
const toBlob = (canvas, type = 'image/png', quality = .96) => new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('이미지를 만들지 못했어요.')), type, quality));
function canCapture() {
 return phase==='shoot' && !!stream && video.readyState>=2 && video.videoWidth>0 && !busy && !cameraBusy && !blob && !selecting;
}
function controls() {
 const loading=initializing||cameraBusy||(busy&&!automatic&&selecting);
 $('transition-loading').hidden=!loading;
 $('transition-loading-text').textContent=busy&&!automatic&&selecting?(shotSession?.reservationRetry?'사진은 그대로예요. 사진함 연결을 자동으로 다시 시도하고 있어요.':'네 컷을 완성하고 있어요'):'로딩 중이에요.';
 $('transition-loading').setAttribute('aria-busy',String(loading));
 for(const [cls,on] of Object.entries({'is-intro':phase==='intro','is-frame-step':phase==='frames','is-permission':phase==='permission','is-shooting':phase==='shoot'&&!blob&&!selecting,'is-selecting':selecting,'is-result':!!blob}))document.body.classList.toggle(cls,on);
 $('intro-panel').hidden=phase!=='intro';
 transferNotice();
 $('frame-picker').hidden=phase!=='frames';
 $('picker-start').disabled=phase!=='frames'||!selected||loadingChoice||cameraBusy||busy;
 $('permission-panel').hidden=phase!=='permission';
 $('permission-start').disabled=cameraBusy;
 $('permission-next').disabled=initializing||cameraBusy||!stream||!$('permission-video').videoWidth;
 const test=phase==='permission'&&cameraAccessGranted;
 $('permission-title').textContent=test?'카메라 화면을 확인해 주세요.':'먼저, 카메라를 허용해 주세요.';
 if(test)$('permission-next').textContent=new URLSearchParams(location.search).get('setup')==='1'?'카메라 설정 완료':'이 카메라로 촬영하기';
 for(const id of ['permission-camera-controls','camera-test','permission-next'])$(id).hidden=!test;
 $('permission-start').textContent=cameraBusy?'카메라 연결 중…':cameraAccessGranted?'다시 테스트':'카메라 허용';
 $('selection-panel').hidden=!selecting;
 $('capture-resume').hidden=!shotSession||!canCapture();
 $('capture-now').disabled=!automatic||phase!=='shoot'||!stream||cameraBusy;
 $('start').disabled=cameraBusy;
 for(const suffix of ['camera','camera-refresh'])$('permission-'+suffix).disabled=phase!=='permission'||busy||cameraBusy;
 $('retake').disabled=busy||nativePrintBusy||awaitingPrintReceipt();
 $('print-open').disabled=busy||!resultJob||nativePrintBusy;
 $('album-qr-open').disabled=!resultJob?.qrReady;
 $('save').disabled=!album;
 $('save-retry').hidden=!resultJob?.failed;

}
function prepareFrame(frame,img){
  if (!img.naturalWidth || !img.naturalHeight) throw new Error('프레임 크기를 확인할 수 없어요.');
  const sourceWidth=frame.sourceWidth||img.naturalWidth, sourceHeight=frame.sourceHeight||img.naturalHeight;
  const ratio = sourceWidth / sourceHeight;
  if (ratio < .25 || ratio > 4) throw new Error('프레임의 가로세로 비율은 1:4~4:1이어야 해요.');
  const scale = Math.min(1, 2400 / Math.max(sourceWidth, sourceHeight));
  if (frame.slots && (!Array.isArray(frame.slots) || frame.slots.length !== frameCount(frame) || frame.slots.some(r => !Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite) || r[0]<0 || r[1]<0 || r[2]<=0 || r[3]<=0 || r[0]+r[2]>1 || r[1]+r[3]>1))) throw new Error('프레임의 사진 영역 설정이 올바르지 않아요.');
  return {...frame, img, width: Math.round(sourceWidth * scale), height: Math.round(sourceHeight * scale)};
}
function stopStream() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; $('permission-video').srcObject=null; }
function renderCameras() {
  for (const prefix of ['permission']) {
    const select = $(prefix+'-camera'); select.replaceChildren();
    for (const device of [{deviceId:'',label:'자동 선택'}, ...cameraDevices]) {
      const option = document.createElement('option'); option.value = device.deviceId;
      option.textContent = device.label; select.append(option);
    }
    if (cameraDeviceId && !cameraDevices.some(d=>d.deviceId===cameraDeviceId)) {
      const option=document.createElement('option');option.value=cameraDeviceId;option.textContent='선택한 카메라 · 연결 확인 필요';select.append(option);
    }
    select.value=cameraDeviceId;
  }
}
async function refreshCameras() {
  const run=++deviceListRun;
  try {
    if (!navigator.mediaDevices?.enumerateDevices) { renderCameras(); return; }
    const devices=await navigator.mediaDevices.enumerateDevices();
    if(run!==deviceListRun)return false;
    cameraDevices=devices.filter(d=>d.kind==='videoinput' && d.deviceId).map((d,i)=>({deviceId:d.deviceId,label:d.label||`카메라 ${i+1}`}));
    renderCameras();return true;
  } catch { status('카메라 목록을 읽지 못했어요. 연결을 확인한 뒤 새로고침해 주세요.',true); }
}
function cameraDisconnected(active) {
  if(stream!==active)return;
  cameraRun++;cameraBusy=false;stopStream();cancelCountdown();$('welcome').hidden=false;
  $('camera-state').textContent='카메라 연결 끊김';
  status('카메라 연결이 끊겼어요. 촬영한 사진은 유지됩니다. 같은 카메라를 다시 연결한 뒤 카메라 켜기를 눌러 주세요.',true);
  controls();void refreshCameras();
}
async function startCamera() {
  if (cameraBusy || busy) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { status('카메라는 HTTPS 또는 localhost에서 열어야 사용할 수 있어요. Safari나 Chrome에서 다시 열어 주세요.', true); return; }
  const run = ++cameraRun; cameraBusy = true; controls(); stopStream();
  $('camera-state').textContent = '카메라 연결 중';
  try {
    const source=cameraDeviceId ? {deviceId:{exact:cameraDeviceId}} : {facingMode:{ideal:'user'}};
    // Use the full 4:3 camera source for every shooting frame on iPad.
    // Frame apertures crop with cover in both live preview and final composition.
    const resolution=phase!=='permission'
      ? {width:{ideal:1440},height:{ideal:1080},aspectRatio:{ideal:4/3},resizeMode:{ideal:'crop-and-scale'}}
      : {width:{ideal:1920},height:{ideal:1080}};
    const next = await withTimeout(navigator.mediaDevices.getUserMedia({audio:false, video:{...source,...resolution,frameRate:{ideal:30}}}),20000,'카메라 연결 시간이 초과됐어요. 연결을 확인한 뒤 다시 시도해 주세요.',late=>late.getTracks().forEach(t=>t.stop()));
    if (run !== cameraRun) { next.getTracks().forEach(t => t.stop()); return; }
    stream = next;
    const track=next.getVideoTracks()[0];
    if(phase==='permission' && !cameraDeviceId)cameraDeviceId=track.getSettings().deviceId||'';
    // Mirror every camera consistently in preview and captured pixels, including USB/rear cameras.
    facing = track.getSettings().facingMode || '';
    track.addEventListener('ended',()=>cameraDisconnected(next));
    const targetVideo=phase==='permission'?$('permission-video'):video;
    if(phase==='permission'){cameraAccessGranted=true;controls();}
    targetVideo.srcObject = next;
    await withTimeout(targetVideo.play(),12000,'영상 재생이 시작되지 않았어요. 카메라를 사용하는 다른 앱을 닫고 다시 시도해 주세요.');
    await waitForVideo(targetVideo,()=>run!==cameraRun||stream!==next);
    if(run!==cameraRun || stream!==next)return;
    if(phase==='permission')cameraAccessGranted=true;
    video.style.transform = 'scaleX(-1)';
    $('permission-video').style.transform=video.style.transform;
    $('mirror-label').textContent = '좌우 반전';
    $('welcome').hidden = true; $('camera-state').textContent = track.label || '카메라 켜짐'; $('stage-label').textContent = '02 / 촬영';
    status(phase==='permission'?'카메라가 연결됐어요. 테스트 영상을 확인한 뒤 다음으로 넘어가 주세요.':'');
    void refreshCameras();
  } catch(e) {
    if(run!==cameraRun)return;
    stopStream(); $('welcome').hidden = false; $('camera-state').textContent = '카메라 꺼짐';
    const errors = {NotAllowedError:'카메라 권한이 꺼져 있어요. 브라우저의 사이트 설정에서 카메라를 허용한 뒤 다시 켜 주세요.',NotFoundError:'선택한 카메라를 찾지 못했어요. 연결을 확인하거나 다른 카메라를 선택해 주세요.',OverconstrainedError:'선택한 카메라에 연결할 수 없어요. 목록을 새로고침하고 다시 선택해 주세요.',NotReadableError:'다른 앱이 카메라를 사용 중일 수 있어요. 앱을 닫고 다시 시도해 주세요.'};
    status(phase==='shoot' && ['NotFoundError','OverconstrainedError'].includes(e.name) ? '처음 선택한 카메라를 찾지 못했어요. 같은 카메라를 다시 연결한 뒤 카메라 켜기를 눌러 주세요.' : errors[e.name] || (e.name==='TimeoutError'?e.message:'카메라를 켜지 못했어요. 연결을 확인하고 다시 시도해 주세요.'), true);
  } finally { if(run===cameraRun){cameraBusy = false; controls();} }
}
for(const prefix of ['permission']) {
  $(prefix+'-camera').onchange=async()=>{
    if(phase!=='permission'||busy||cameraBusy||blob||selecting)return;
    const wasConnected=!!stream;cameraDeviceId=$(prefix+'-camera').value;renderCameras();
    if(wasConnected||cameraAccessGranted)await startCamera();
  };
  $(prefix+'-camera-refresh').onclick=async()=>{
    if(phase!=='permission'||busy||cameraBusy||blob||selecting)return;
    void refreshCameras();
  };
}
navigator.mediaDevices?.addEventListener?.('devicechange',async()=>{
  const active=stream, id=active?.getVideoTracks()[0]?.getSettings().deviceId;
  const refreshed=await refreshCameras();
  if(refreshed && id && active===stream && !cameraDevices.some(d=>d.deviceId===id))cameraDisconnected(active);
});
renderCameras();
function outputSize(frame) {
  const width = frame.width, height = frame.height;
  return {width,height,slots:frame.slots.map(([x,y,w,h])=>({
    x:Math.round(x*width),y:Math.round(y*height),w:Math.round(w*width),h:Math.round(h*height)
  }))};
}
function showShotPreview() {
  if (!selected || blob) return;
  const size = outputSize(selected), index = (shotSession?.taken || 0) % size.slots.length, slot = size.slots[index];
  // Include a narrow border around the photo so overlapping artwork and frame edges remain visible.
  const pad = Math.round(Math.min(slot.w,slot.h)*.045);
  const left = Math.max(0,slot.x-pad), top = Math.max(0,slot.y-pad);
  const w = Math.min(size.width,slot.x+slot.w+pad)-left, h = Math.min(size.height,slot.y+slot.h+pad)-top;
  $('viewfinder').style.aspectRatio = `${w}/${h}`;
  $('viewfinder').style.setProperty('--preview-ratio',String(w/h));document.querySelector('.studio').style.setProperty('--shoot-ratio',String(w/h));
  Object.assign(video.style,{left:`${(slot.x-left)/w*100}%`,top:`${(slot.y-top)/h*100}%`,width:`${slot.w/w*100}%`,height:`${slot.h/h*100}%`});
  const overlay = $('overlay'); overlay.hidden = false;
  Object.assign(overlay.style,{left:`${-left/w*100}%`,top:`${-top/h*100}%`,width:`${size.width/w*100}%`,height:`${size.height/h*100}%`});
  $('map-image').src = selected.displaySrc||selected.src; $('frame-map').style.aspectRatio = `${size.width}/${size.height}`;
  $('map-slots').replaceChildren();
  size.slots.forEach((r,i)=>{const box=document.createElement('div'); box.className=`map-slot${i===index?' active':''}${i<index?' done':''}`;box.textContent=String(i+1);Object.assign(box.style,{left:`${r.x/size.width*100}%`,top:`${r.y/size.height*100}%`,width:`${r.w/size.width*100}%`,height:`${r.h/size.height*100}%`});$('map-slots').append(box);});
  $('preview-hint').textContent = `포즈 참고: ${index+1}번째 사진 자리 · 프레임 디자인에 맞춰 포즈를 잡아 주세요. 장식은 좌우 반전되지 않아요.`;
}
function updateShotMode() {
  $('shoot-instruction').textContent=`총 6장 촬영 후 원하는 ${cutCount}장을 선택해요.`;
  $('shot-progress').textContent = '0 / 6장 · 촬영 준비';
  $('shot-thumbs').replaceChildren();
  if (selected) { const size = outputSize(selected); $('size-label').textContent = `${size.width} × ${size.height} · PNG`; showShotPreview(); }
  controls();
}
function cancelCountdown() {
  winterCues.stop();
  countdownRun++; automatic=false; busy = false; $('countdown').hidden = true;
  $('shot-progress').textContent = `${shotSession?.taken || 0} / ${CAPTURE_TOTAL}장 완료 · 이번 촬영을 취소했어요.`; controls();
}
// Pixel-based filters work consistently without relying on CanvasRenderingContext2D.filter support.
function filterPixels(data, name) {
  for(let i=0;i<data.length;i+=4) {
    const r=data[i],g=data[i+1],b=data[i+2];
    if(name==='bright'){data[i]=Math.min(255,r*1.08+10);data[i+1]=Math.min(255,g*1.08+10);data[i+2]=Math.min(255,b*1.06+10);}
    else if(name==='mono'){const gray=Math.round(.2126*r+.7152*g+.0722*b);data[i]=data[i+1]=data[i+2]=gray;}
    else if(name==='vivid'){const l=.2126*r+.7152*g+.0722*b;for(let j=0;j<3;j++)data[i+j]=Math.max(0,Math.min(255,((data[i+j]-l)*1.2+l-128)*1.12+128));}
  }
}
function photoTile(photo, slot, filter='original') {
  const tile=document.createElement('canvas');tile.width=slot.w;tile.height=slot.h;
  const ctx=tile.getContext('2d'),scale=Math.max(tile.width/photo.width,tile.height/photo.height);
  const w=photo.width*scale,h=photo.height*scale;
  ctx.drawImage(photo,(tile.width-w)/2,(tile.height-h)/2,w,h);
  if(filter!=='original'){const pixels=ctx.getImageData(0,0,tile.width,tile.height);filterPixels(pixels.data,filter);ctx.putImageData(pixels,0,0);}
  return tile;
}
function composeSelection(canvas,frame=selected,includeFrame=true) {
  const size=outputSize(frame);canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#edf1f7';ctx.fillRect(0,0,canvas.width,canvas.height);
  const filter=$('photo-filter').value || 'original';
  chosen.forEach((index,i)=>{if(!Number.isInteger(index))return;const slot=size.slots[i];ctx.drawImage(photoTile(shotSession.photos[index],slot,filter),slot.x,slot.y);});
  if(includeFrame){ctx.save();ctx.filter='none';ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.drawImage(frame.img,0,0,canvas.width,canvas.height);ctx.restore();}
}
function renderSelection() {
  const photoScroll=$('photo-grid').scrollTop;
  const photoScrollLeft=$('photo-grid').scrollLeft;
  $('selection-title').textContent=`마음에 드는 ${cutCount}장을 골라 주세요.`;
  $('photo-grid').replaceChildren();
  const slot=outputSize(selected).slots[0], ratio=slot.h/slot.w;
  shotSession.photos.forEach((photo,index)=>{
    const button=document.createElement('button');button.className='photo-choice';button.disabled=busy;
    const uses=chosen.filter(i=>i===index).length;button.setAttribute('aria-pressed',String(uses>0));button.setAttribute('aria-label',`${index+1}번 사진 추가${uses?`, ${uses}칸에 사용 중`:''}`);
    // Choosing another slot doesn't change the six thumbnails. Reuse their pixel buffers on iPad.
    const filter=$('photo-filter').value||'original',height=Math.round(420*ratio);
    const cache=shotSession.thumbs??=[];
    let thumb=cache[index];
    if(!thumb||thumb.height!==height||thumb.dataset.filter!==filter){
      if(thumb){thumb.width=1;thumb.height=1;}
      thumb=photoTile(photo,{w:420,h:height},filter);thumb.dataset.filter=filter;cache[index]=thumb;
    }
    const label=document.createElement('span');label.textContent=`사진 ${index+1}`;button.append(thumb,label);
    button.onclick=()=>{
      if(busy)return;
      if(activeSlot>=0){chosen[activeSlot]=index;activeSlot=-1;}
      else if(chosen.includes(null))chosen[chosen.indexOf(null)]=index;
      else if(chosen.length<cutCount)chosen.push(index);
      else{$('selection-status').textContent='모든 칸을 채웠어요. 미리보기에서 바꿀 컷을 누른 뒤 사진을 골라 주세요.';return;}
      $('selection-status').textContent=selectedCount()===cutCount?'미리보기에서 네 컷을 확인하고 완성해 주세요.':'선택한 순서대로 프레임에 들어갑니다.';
      renderSelection();controls();
    };
    $('photo-grid').append(button);
  });
  $('photo-grid').scrollTop=photoScroll;
  $('photo-grid').scrollLeft=photoScrollLeft;
  $('selection-count').textContent=`${selectedCount()} / ${cutCount} 선택`;
  $('finish-selection').disabled=selectedCount()!==cutCount || busy;
  $('finish-selection').textContent=selectedCount()===cutCount?`이 ${cutCount}장으로 완성하기`:`${cutCount-selectedCount()}장을 더 선택해 주세요`;
  for(const name of ['original','bright','vivid','mono']) { $('filter-'+name).disabled=busy; $('filter-'+name).setAttribute('aria-pressed',String(($('photo-filter').value || 'original')===name)); }
  $('photo-filter').disabled=busy;
  // Keep the original frame in an independent DOM layer. Only the photo canvas changes with filters.
  composeSelection($('selection-canvas'),selected,false);
  const displaySrc=selected.displaySrc||selected.src;
  if($('selection-frame-overlay').getAttribute('src')!==displaySrc)$('selection-frame-overlay').setAttribute('src',displaySrc);
  renderPreviewSlots();

}
function clearPreviewSlot(index){
 if(!selecting||busy)return;
 while(chosen.length<=index)chosen.push(null);
 chosen[index]=null;activeSlot=index;
 renderSelection();controls();
 $('selection-status').textContent=`${index+1}번째 칸에 넣을 사진을 골라 주세요.`;
}
function positionPreviewSlots(){
 if(!selecting||!selected)return;
 const canvas=$('selection-canvas'),box=canvas.getBoundingClientRect(),size=outputSize(selected);
 const scale=Math.min(box.width/size.width,box.height/size.height),w=size.width*scale,h=size.height*scale;
 const top=getComputedStyle(canvas).objectPosition.split(' ')[1]==='0%'?0:(box.height-h)/2;
 Object.assign($('preview-slot-controls').style,{left:`${(box.width-w)/2}px`,top:`${top}px`,width:`${w}px`,height:`${h}px`});
}
function renderPreviewSlots(){
 const layer=$('preview-slot-controls'),size=outputSize(selected);layer.replaceChildren();
 size.slots.forEach((slot,index)=>{
  const b=document.createElement('button');b.type='button';b.className='preview-slot';b.disabled=busy;
  b.setAttribute('aria-label',`${index+1}번째 컷 · ${Number.isInteger(chosen[index])?`사진 ${chosen[index]+1} · 취소하고 다시 선택`:'사진 선택'}`);
  b.classList.toggle('is-active',index===activeSlot);b.classList.toggle('is-empty',!Number.isInteger(chosen[index]));
  b.textContent=Number.isInteger(chosen[index])?'':`${index+1} · 사진 선택`;
  Object.assign(b.style,{left:`${slot.x/size.width*100}%`,top:`${slot.y/size.height*100}%`,width:`${slot.w/size.width*100}%`,height:`${slot.h/size.height*100}%`});
  b.onclick=()=>clearPreviewSlot(index);layer.append(b);
 });positionPreviewSlots();
}
new ResizeObserver(positionPreviewSlots).observe($('selection-canvas'));
window.addEventListener('resize',positionPreviewSlots);
function stopSelectionClock(){
 clearInterval(selectionClock);selectionClock=null;selectionDeadline=0;$('selection-timer').hidden=true;
}
function startSelectionClock(){
 stopSelectionClock();selectionDeadline=Date.now()+90000;
 selectionClock=setInterval(updateSelectionClock,250);updateSelectionClock();
}
function updateSelectionClock(){
 if(!selecting||!selectionDeadline)return;
 const remaining=Math.max(0,Math.ceil((selectionDeadline-Date.now())/1000));
 $('selection-timer').hidden=false;
 $('selection-timer-value').textContent=`${remaining}초`;
 $('selection-timer').classList.toggle('is-urgent',remaining<=10);
 if(remaining||busy)return;
 chosen=Array.from({length:cutCount},(_,index)=>Number.isInteger(chosen[index])?chosen[index]:index);
 activeSlot=-1;renderSelection();
 $('selection-status').textContent='선택 시간이 끝났어요. 사진을 자동 완성합니다.';
 $('finish-selection').onclick();
}
document.addEventListener('visibilitychange',()=>{shootingMusic.setHidden(document.hidden);if(!document.hidden)updateSelectionClock();});
function openSelection() {
  phase='shoot';selecting=true; $('result').hidden=true; $('result-actions').hidden=true;
  $('stage-label').textContent='03 / 사진 선택';renderSelection();controls();window.scrollTo(0,0);startSelectionClock();
  // Consent was given on capture start; the draft stays private until both final files are saved.
  void prepareOriginals(shotSession).catch(()=>{});
}
function startReservation(session){
  session.delivery=createAlbumDelivery(apiJSON,()=>prepareOriginals(session),qrPolicyVersion,selected.printTheme,(part,code)=>{
   console.warn('사진 전송 자동 재시도',part,code||'network');
   if(part==='reserve'){session.reservationRetry=true;if(session===shotSession&&busy&&selecting)controls();}
   if(part==='print')session.onPrintRetry?.();
   if(session===shotSession&&resultJob){
    status('연결을 다시 확인하고 있어요. 사진은 자동으로 전송됩니다.');
   }
  });
  void session.delivery.reserve().then(target=>{
    if(session!==shotSession)return;
    session.reservationRetry=false;
    prepareAlbumQR(session,target.id);
  }).catch(()=>{}); // Completion retries preparation if the early attempt failed.
}
function prepareAlbumQR(session,id){
  if(session.preparedQR?.id===id)return session.preparedQR;
  const canvas=makeAlbumQR(id,qrcode);
  return session.preparedQR={id,canvas,src:canvas.toDataURL('image/png')};
}
function waitCaptureTick(){
 return new Promise(resolve=>{
  const finish=manual=>{clearTimeout(timer);if(advanceCapture===skip)advanceCapture=null;resolve(manual);};
  const skip=()=>finish(true),timer=setTimeout(()=>finish(false),1000);advanceCapture=skip;
 });
}
$('capture-now').onclick=()=>{if(automatic&&phase==='shoot'&&stream&&!cameraBusy)advanceCapture?.();};
async function capture() {
 if(!canCapture()||automatic)return;
 status('');
 if(!shotSession){winterCues.stop();void winterCues.play(buttonAudio,'prepare');}
 $('capture-admin').open=false;automatic=true;busy=true;const run=++countdownRun;const revision=sessionRun;
 if(!shotSession){shotSession={photos:[],taken:0,originalJpegs:[]};startReservation(shotSession);}controls();
 try {
  while(shotSession.taken<CAPTURE_TOTAL){
   $('shot-progress').textContent=`${shotSession.taken+1} / ${CAPTURE_TOTAL}장 · 포즈를 준비해 주세요`;
   for(let n=5;n>0;n--){$('countdown').textContent=n;$('countdown').hidden=false;if(n<=3)void winterCues.play(buttonAudio,n===1?'last':n===2?'middle':'tick');const manual=await waitCaptureTick();if(run!==countdownRun||revision!==sessionRun)return;if(manual)break;}
   if(!stream||video.readyState<2||!video.videoWidth)throw new Error('카메라 연결을 확인한 뒤 남은 촬영을 이어가 주세요.');
   const photo=document.createElement('canvas');const scale=Math.min(1,1440/Math.max(video.videoWidth,video.videoHeight));photo.width=Math.round(video.videoWidth*scale);photo.height=Math.round(video.videoHeight*scale);
   const ctx=photo.getContext('2d');ctx.save();ctx.translate(photo.width,0);ctx.scale(-1,1);ctx.drawImage(video,0,0,photo.width,photo.height);ctx.restore();
   shotSession.photos.push(photo);shotSession.taken++;playShutterSound();$('countdown').hidden=true;
   $('shot-progress').textContent=`${shotSession.taken} / ${CAPTURE_TOTAL}장 촬영 완료`;
   $('flash').classList.remove('active');void $('flash').offsetWidth;$('flash').classList.add('active');showShotPreview();
  }
  $('flash').classList.remove('active');stopStream();
  $('camera-state').textContent='촬영 완료';
  chosen=[];activeSlot=-1;busy=false;automatic=false;
  openSelection();
 }catch(e){status(e.message||'촬영을 이어갈 수 없어요. 연결을 확인해 주세요.',true);}
 finally{if(run===countdownRun){busy=false;automatic=false;$('countdown').hidden=true;controls();}}
}
for(const name of ['original','bright','vivid','mono']) $('filter-'+name).onclick=()=>{if(!busy){$('photo-filter').value=name;renderSelection();}};
$('photo-filter').onchange=()=>{if(!busy)renderSelection();};
$('finish-selection').onclick=async()=>{
  if(!selecting||busy||selectedCount()!==cutCount||!shotSession||shotSession.photos.length!==CAPTURE_TOTAL)return;
  stopSelectionClock();busy=true;const revision=sessionRun;
  try{
    controls();
    const frame=selected,canvas=document.createElement('canvas');
    const original=frame.originalImage?await withTimeout(frame.originalImage(),12000,'프레임 원본을 불러오지 못했어요.'):frame.img;
    if(revision!==sessionRun)return;
    composeSelection(canvas,{...frame,img:original});
    const gallery=await withTimeout(toBlob(canvas,'image/jpeg',.94),15000,'완성 사진을 만들지 못했어요.');
    if(revision!==sessionRun)return;
    const job={revision,canvas,gallery,delivery:shotSession.delivery};resultJob=job;
    const target=await job.delivery.reserve();
    if(revision!==sessionRun)return;
    job.preparedQR=prepareAlbumQR(shotSession,target.id);
    await renderDelivery(job,target.id);
    job.target=target;job.delivery.pin(target.id);shotSession.onPrintRetry=()=>job.releasePrint?.();
    if(revision!==sessionRun)return;
    selecting=false;
    $('size-label').textContent=`${canvas.width} × ${canvas.height} · 프레임 원본 비율`;
    $('viewfinder').style.aspectRatio=`${canvas.width}/${canvas.height}`;$('viewfinder').style.setProperty('--preview-ratio',String(canvas.width/canvas.height));
    $('result-admin-tools').open=false;$('result').hidden=false;$('result-actions').hidden=false;
    $('shot-progress').textContent='소중한 사진이 완성되었습니다.';$('stage-label').textContent='04 / 사진 완성';
    void winterCues.play(buttonAudio,'ready');
    void saveResult(job).catch(()=>{});
  }catch(e){
    if(revision===sessionRun){
      if([401,404,410].includes(e.status))album=null;
      $('finish-error-message').textContent=(e.message||'사진함을 준비하지 못했어요.')+' 선택한 네 컷은 그대로 보관 중이에요.';
      if(!$('finish-error').open)$('finish-error').showModal();
    }
  }
  finally{if(revision===sessionRun){busy=false;try{if(selecting)renderSelection();}finally{controls();}}}
};
$('finish-retry').onclick=()=>{$('finish-error').close();$('finish-selection').onclick();};
$('finish-edit').onclick=()=>{$('finish-error').close();};
function filename(ext) { return `moment-${new Date().toISOString().replace(/[:.]/g,'-')}.${ext}`; }
function download(data, name) { const url=URL.createObjectURL(data); const a=document.createElement('a'); a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000); }
$('start').onclick = openShooting;
$('permission-start').onclick=()=>startCamera();
function enterPicker(){
 if(phase!=='intro'||transfers.size>=transferLimit)return;
 phase='frames';shootingMusic.start(buttonAudio);controls();window.scrollTo(0,0);$('frame-picker').focus({preventScroll:true});
}
// Only an action on the poster can start a session. A finishing click bubbles from a different panel.
$('intro-panel').addEventListener('click',()=>{if(phase==='intro'&&!initializing&&!document.querySelector('dialog[open]'))enterPicker();});
$('picker-back').onclick=()=>resetSession();
async function chooseFrame(frame){
 if(phase!=='frames')return;
 const turn=++choiceVersion;choice=frame.id;selected=null;loadingChoice=true;
 for(const button of $('frame-options').children)button.setAttribute('aria-pressed',String(button.dataset.frame===choice));
 $('picker-info').textContent=frame.name+' 준비 중…';controls();
 try{
  const img=await getFrameArt(frame);
  if(turn!==choiceVersion||phase!=='frames')return;
  const displaySrc=img.src.startsWith('blob:')?img.src:frame.src;
  selected=prepareFrame({...frame,displaySrc},img);$('overlay').src=displaySrc;
  $('picker-info').textContent=frame.name+' 선택 완료';
 }catch(error){if(turn===choiceVersion){console.warn('Frame unavailable:',frame.id,error.message);$('picker-info').textContent=frame.name+' 프레임을 열 수 없어요. 다시 눌러 주세요.';}}
 finally{if(turn===choiceVersion){loadingChoice=false;controls();}}
}
for(const frame of christmasFrames){
 const card=document.createElement('button');card.type='button';card.className='winter-frame';card.dataset.frame=frame.id;card.setAttribute('aria-pressed','false');
 card.style.setProperty('--swatch',frame.swatch);
 const image=document.createElement('img');image.loading='lazy';image.src=document.getElementById('bundled-preview-'+frame.id)?.content||frame.sample;image.alt='';image.width=232;image.height=687;
 const name=document.createElement('strong');name.textContent=frame.name;
 const mark=document.createElement('span');mark.className='pick-mark';mark.setAttribute('aria-hidden','true');mark.textContent='✓';
 card.append(image,name,mark);card.onclick=()=>chooseFrame(frame);$('frame-options').append(card);
}
$('picker-start').onclick=()=>{if(phase==='frames'&&selected&&!loadingChoice)void openShooting();};
$('permission-video').addEventListener('loadeddata',controls);
$('permission-next').onclick=async()=>{
 if($('permission-next').disabled)return;
 const fromSettings=new URLSearchParams(location.search).get('setup')==='1';
 stopStream();
 try{sessionStorage.setItem('yonsei-camera-id',cameraDeviceId);}catch{}
 if(fromSettings){
   $('device-music-setup').hidden=true;
   history.replaceState(null,'',location.pathname);
   resetSession();
   return;
 }
 if(selected)await openShooting();
};
async function openShooting(){
 if(!selected||cameraBusy||busy||selecting||blob)return;
 const revision=sessionRun;
 phase='shoot';
 updateShotMode();window.scrollTo(0,0);
 await startCamera();
 if(revision!==sessionRun||phase!=='shoot')return;
 if(!stream){
   phase='permission';cameraAccessGranted=false;cameraDeviceId='';
   renderCameras();controls();
   $('permission-status').textContent=$('status').textContent;
   $('permission-start').focus({preventScroll:true});
   return;
 }
 if(!document.hidden)void capture();
 else if(!shotSession)resetSession();
}
video.addEventListener('loadeddata',controls);
$('capture-resume').onclick = capture;
$('music-retry').onclick=()=>shootingMusic.retry();

$('save').onclick = () => {if(blob) {download(blob,filename('png'));status('사진 저장을 요청했어요. 다운로드 또는 사진 앱을 확인해 주세요.');}};
function clearPixels(session){
 if(!session)return;
 for(const photo of [...session.photos,...(session.thumbs||[])])photo.width=photo.height=1;
 session.photos.length=0;
}
function clearPhotos(session){
 if(session){clearPixels(session);session.originalJpegs.length=0;}
}
function awaitingPrintReceipt(){return !!resultJob?.wantsPrint&&!resultJob.printSent;}
function leaveResult(message){
 if(awaitingPrintReceipt())return;
 const job=resultJob,session=shotSession;
 if(job?.qrReady&&!job.saved){
  session.detached=true;transfers.add(job);
  if(session.originalJpegs.length===CAPTURE_TOTAL)clearPixels(session);
  job.canvas.width=job.canvas.height=1;
  if(job.art){job.art.png=null;job.art.qr=null;}
  // The old task owns its blobs and album; it must never update the next guest's UI.
  void finishDetached(job,session);
 }
 resetSession(message);
}
async function finishDetached(job,session){
 let delay=1500;
 try{
  while(Date.now()<job.target.expiresAt){
   try{
    await saveResult(job);
    return;
   }catch{
    await new Promise(resolve=>setTimeout(resolve,delay));delay=Math.min(delay*2,30000);
   }
  }
 }finally{
  transfers.delete(job);clearPhotos(session);job.delivery.close();transferNotice();
 }
}
function resetSession(message='이용이 종료됐어요. 사진을 지웠습니다.') {
  if(awaitingPrintReceipt())return;
  winterCues.stop();shootingMusic.stop();
  stopSelectionClock();
  sessionRun++;cameraRun++;countdownRun++;
  stopStream();busy=false;cameraBusy=false;
  if(!shotSession?.detached){
    clearPhotos(shotSession);
    shotSession?.delivery?.close();
  }
  resultJob=null;
  $('print-receipt').close();
  choiceVersion++;choice=null;selected=null;loadingChoice=false;
  $('picker-info').textContent='마음에 드는 프레임을 선택해 주세요.';
  for(const button of $('frame-options').children)button.setAttribute('aria-pressed','false');
  shotSession=null;chosen=[];activeSlot=-1;blob=null;selecting=false;nativePrintBusy=false;
  $('selection-canvas').width=1;$('selection-canvas').height=1;
  for(const id of ['result','selection-frame-overlay'])$(id).removeAttribute('src');
  for(const id of ['photo-grid','preview-slot-controls','shot-thumbs','map-slots'])$(id).replaceChildren();
  if(resultURL)URL.revokeObjectURL(resultURL);resultURL=null;
  $('photo-filter').value='original';$('selection-status').textContent='';
  $('result-admin-tools').open=false;$('result').hidden=true;$('result-actions').hidden=true;
  $('countdown').hidden=true;$('welcome').hidden=false;
  for(const id of ['idle-dialog','album-qr-dialog','finish-error'])if($(id).open)$(id).close();
  $('album-qr-code').removeAttribute('src');
  album=null;automatic=false;idleWarning=false;printing=false;externalActionStarted=0;lastActivity=Date.now();
  phase='intro';controls();status(message);
  window.scrollTo(0,0);$('intro-start').focus({preventScroll:true});
}
function hasPrivateSession(){return !!shotSession||!!blob;}
function touchSession(){if(!idleWarning)lastActivity=Date.now();}
function checkIdle(now=Date.now()){
  if(!hasPrivateSession()){lastActivity=now;return;}
  if(busy||cameraBusy||nativePrintBusy||awaitingPrintReceipt()){lastActivity=now;return;}
  // A missing native close event must not disable expiry forever.
  if(printing){
    if(now-externalActionStarted<300000){lastActivity=now;return;}
    printing=false;
  }
  const elapsed=now-lastActivity;
  if(elapsed>=150000){leaveResult('오랫동안 조작이 없어 사진을 지웠어요.');return;}
  if(elapsed>=120000){idleWarning=true;$('idle-seconds').textContent=String(Math.max(1,Math.ceil((150000-elapsed)/1000)));if(!$('idle-dialog').open)$('idle-dialog').showModal();}
}
$('idle-continue').onclick=()=>{idleWarning=false;lastActivity=Date.now();$('idle-dialog').close();};
$('idle-end').onclick=()=>leaveResult();
$('idle-dialog').addEventListener('cancel',e=>{e.preventDefault();$('idle-continue').onclick();});
for(const event of ['pointerdown','keydown','input','scroll'])document.addEventListener(event,touchSession,{capture:true,passive:true});
window.setInterval?.(()=>checkIdle(),1000);
$('album-qr-open').onclick=()=>{if(resultJob?.qrReady&&blob)$('album-qr-dialog').showModal();};
$('album-qr-close').onclick=()=>$('album-qr-dialog').close();
$('retake').onclick=()=>leaveResult();
let printCompletion=null;
function showPrintCompletion(revision){
 if(revision!==sessionRun)return Promise.resolve();
 if(printCompletion?.revision===revision)return printCompletion.promise;
 $('print-receipt').classList.add('is-complete');
 $('print-receipt-title').textContent='인쇄용 사진 접수가 완료되었습니다.';
 $('print-receipt-message').textContent='담당자를 통해 확인해 주세요.';
 $('print-retry').hidden=true;
 if(!$('print-receipt').open)$('print-receipt').showModal();
 const promise=new Promise(resolve=>setTimeout(resolve,5000)).then(()=>{
  if(revision===sessionRun)return leaveResult();
 });
 printCompletion={revision,promise};return promise;
}
$('print-open').onclick=async()=>{
 if(busy||nativePrintBusy||!resultJob)return;
 shootingMusic.fadeOut();
 const revision=sessionRun,job=resultJob;job.wantsPrint=true;nativePrintBusy=true;printing=true;externalActionStarted=Date.now();controls();
 $('print-receipt').classList.remove('is-complete');
 $('print-receipt-title').textContent='인쇄용 사진을 보내고 있어요.';
 $('print-receipt-message').textContent='QR이 담긴 인쇄 파일을 먼저 저장해요.';
 $('print-retry').hidden=true;if(!$('print-receipt').open)$('print-receipt').showModal();
 try{
  await submitPrint(job);if(revision!==sessionRun)return;
  await showPrintCompletion(revision);
 }catch(e){if(revision===sessionRun){
  $('print-receipt-title').textContent='인쇄 접수를 확인하지 못했어요.';
  $('print-receipt-message').textContent=e.message+' 사진은 그대로예요. 다시 접수해 주세요.';
  $('print-retry').hidden=false;$('print-retry').focus();
 }}
 finally{if(revision===sessionRun){nativePrintBusy=false;printing=false;lastActivity=Date.now();controls();}}
};
function submitPrint(job){
 if(!job.printPromise){
  job.printTurn=new Promise(resolve=>{job.releasePrint=resolve;});
  job.printPromise=job.delivery.print(id=>renderDelivery(job,id),()=>{
    if(job!==resultJob)return;
    $('print-receipt-title').textContent='인쇄 사진을 접수하고 있어요.';
    $('print-receipt-message').textContent='인쇄 목록에 등록하고 있어요.';
   })
   .then(()=>{job.printSent=true;}).catch(e=>{job.printPromise=null;throw e;}).finally(()=>job.releasePrint());
 }
 return job.printPromise;
}
$('print-retry').onclick=()=>$('print-open').onclick();
$('print-receipt').addEventListener('cancel',e=>e.preventDefault());
window.addEventListener('afterprint',()=>{printing=false;lastActivity=Date.now();});
window.addEventListener('focus',()=>{printing=false;checkIdle();});
window.addEventListener('pagehide',()=>{resetSession();});
window.addEventListener('pageshow',()=>{if(!stream){$('welcome').hidden=false;$('camera-state').textContent='카메라 꺼짐';controls();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkIdle();if(document.hidden && automatic){cancelCountdown();status('화면이 전환되어 촬영을 취소했어요.');}});
try{if(phase==='intro')cameraDeviceId=sessionStorage.getItem('yonsei-camera-id')||'';}catch{}
controls();

async function apiJSON(url,options,timeoutMs=45000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const r=await fetch(url,{...options,signal:controller.signal});
  const data=await r.json().catch(()=>null);
  if(!r.ok||!data){
   const e=Error(data?.error||'사진함에서 올바른 응답을 받지 못했어요.');e.status=r.status;
   e.retryable=r.ok||r.status>=500;e.retryAfter=1000*(Number(r.headers.get('Retry-After'))||0);throw e;
  }
  return data;
 }catch(e){if(e.name==='AbortError'||e instanceof TypeError)e.retryable=true;throw e;}
 finally{clearTimeout(timer);}
}
function makeAlbumQR(id,qrcode){
 const url=compactGalleryUrl(id,location.href);
 const qr=qrcode(0,'M');qr.addData(url);qr.make();
 // The approved design reserves 123 square pixels at (453, 1629) on each strip.
 const count=qr.getModuleCount(),box=123,unit=Math.max(1,Math.floor(box/(count+8)));
 const canvas=document.createElement('canvas');canvas.width=canvas.height=box;
 const c=canvas.getContext('2d'),pad=Math.floor((box-count*unit)/2);
 c.fillStyle='#fff';c.fillRect(0,0,box,box);c.fillStyle='#000';
 for(let row=0;row<count;row++)for(let col=0;col<count;col++)if(qr.isDark(row,col))c.fillRect(pad+col*unit,pad+row*unit,unit,unit);
 return canvas;
}
async function encodeOriginals(session){
 const {photos,originalJpegs}=session;
 for(let i=originalJpegs.length;i<photos.length;i++){
   const jpeg=await withTimeout(toBlob(photos[i],'image/jpeg',.85),45000,'촬영 원본 준비 시간이 초과됐어요.');
   if(session!==shotSession&&!session.detached)return;
   originalJpegs.push(jpeg);
 }
 if(session.detached)clearPixels(session);
 return originalJpegs;
}
function prepareOriginals(session){
 if(!session.originalPreparation){
   session.originalPreparation=encodeOriginals(session).catch(error=>{
     session.originalPreparation=null;
     throw error;
   });
 }
 return session.originalPreparation;
}
async function renderDelivery(job,id){
 if(job.artId===id&&job.art)return job.art;
 if(job!==resultJob)throw Error('촬영이 종료됐어요.');
 if(job.preparedQR?.id!==id)throw Error('촬영한 사진과 QR 주소가 일치하지 않아요.');
 const qr=job.preparedQR.canvas,canvas=job.canvas;
 canvas.getContext('2d').drawImage(qr,453,1629);
 const sheet=printPair(canvas);
 try{
  const [print,png]=await withTimeout(Promise.all([toBlob(sheet,'image/jpeg',.96),toBlob(canvas)]),15000,'인쇄 사진을 만들지 못했어요.');
  if(job!==resultJob)throw Error('촬영이 종료됐어요.');
  const next=URL.createObjectURL(png),result=$('result'),large=$('album-qr-code');
  result.src=next;large.src=job.preparedQR.src;
  try{await withTimeout(Promise.all([result.decode(),large.decode()]),10000,'완성 사진과 QR을 열지 못했어요.');}
  catch(e){URL.revokeObjectURL(next);throw e;}
  if(job!==resultJob){URL.revokeObjectURL(next);throw Error('촬영이 종료됐어요.');}
  if(resultURL)URL.revokeObjectURL(resultURL);resultURL=next;blob=png;job.qrReady=true;
  job.artId=id;return job.art={gallery:job.gallery,print,png,qr};
 }finally{sheet.width=sheet.height=1;}
}
function saveResult(job){
 if(job.promise)return job.promise;
 job.failed=false;if(job===resultJob){status('사진함에 저장 중이에요. 지금 인쇄를 눌러도 돼요.');controls();}
 job.promise=job.delivery.final(id=>renderDelivery(job,id)).then(async()=>{
  if(job.wantsPrint&&job.printTurn)await job.printTurn;
  await job.delivery.originals(job.gallery);
 }).then(()=>{
  job.saved=true;job.canvas.width=job.canvas.height=1;job.art=job.gallery=null;
  if(job===resultJob){album=job.target;status('');controls();}
 }).catch(error=>{
  job.promise=null;job.failed=true;
  if(job===resultJob){status('사진함에 저장하지 못했어요. 사진은 그대로예요. 연결을 확인한 뒤 다시 저장해 주세요.',true);controls();}
  throw error;
 });
 return job.promise;
}
$('save-retry').onclick=()=>{if(resultJob)void saveResult(resultJob).catch(()=>{});};

// A short local feedback tone, unlocked by an actual button click.
let buttonAudio = null;
document.addEventListener('click',event=>{
 const button=event.target instanceof Element?event.target.closest('button'):null;
 const welcome=event.target instanceof Element && !!event.target.closest('#intro-panel') && phase==='intro'&&!initializing&&!document.querySelector('dialog[open]');
 if(!event.isTrusted||(!welcome&&(!button||button.disabled||button.closest('#selection-panel'))))return;
 const revision=sessionRun;
 try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
 const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
 try{
  if(!buttonAudio||buttonAudio.state==='closed')buttonAudio=new Audio({latencyHint:'interactive'});
  const context=buttonAudio;
  const sound=()=>{
   if(context.state!=='running'||revision!==sessionRun||document.hidden)return;
   if(welcome){if(phase==='intro'||phase==='frames')void winterCues.play(context,'welcome');return;}
   const source=context.createBufferSource(),gain=context.createGain(),tone=context.createBiquadFilter();
   const buffer=context.createBuffer(1,Math.ceil(context.sampleRate*.028),context.sampleRate),samples=buffer.getChannelData(0);
   for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*Math.exp(-i/samples.length*7);
   source.buffer=buffer;tone.type='lowpass';tone.frequency.value=2600;tone.Q.value=.6;gain.gain.value=.22;
   source.connect(tone);tone.connect(gain);gain.connect(context.destination);source.start();
   source.onended=()=>{source.disconnect();tone.disconnect();gain.disconnect();};
  };
  if(context.state==='running')sound();else context.resume().then(sound).catch(()=>{});
 }catch{}
},true);

function playShutterSound(){
 try{
  const context=buttonAudio;if(!context||context.state!=='running')return;
  const buffer=context.createBuffer(1,Math.ceil(context.sampleRate*.16),context.sampleRate),samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++){const t=i/context.sampleRate;const envelope=Math.exp(-t*90)+(t>.05?1.05*Math.exp(-(t-.05)*65):0);samples[i]=(Math.random()*2-1)*envelope;}
  const source=context.createBufferSource(),gain=context.createGain(),filter=context.createBiquadFilter();
  source.buffer=buffer;filter.type='bandpass';filter.frequency.value=1250;filter.Q.value=.5;gain.gain.value=.32;
  const body=context.createOscillator(),bodyGain=context.createGain(),now=context.currentTime;
  body.type='sine';body.frequency.setValueAtTime(300,now+.05);body.frequency.exponentialRampToValueAtTime(190,now+.1);bodyGain.gain.setValueAtTime(0,now);bodyGain.gain.setValueAtTime(.055,now+.05);bodyGain.gain.exponentialRampToValueAtTime(.001,now+.11);body.connect(bodyGain);bodyGain.connect(context.destination);body.start(now+.05);body.stop(now+.12);body.onended=()=>{body.disconnect();bodyGain.disconnect();};
  source.connect(filter);filter.connect(gain);gain.connect(context.destination);source.start();
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
 }catch{}
}

