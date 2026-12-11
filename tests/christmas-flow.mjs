import assert from 'node:assert/strict';
import {clips} from '../dist/christmas/sounds.mjs';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createApp} from '../server.mjs';
import {printPDF} from '../mac-print/print-pdf.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const gallery=await mkdtemp(path.join(tmpdir(),'askive-christmas-'));
const server=createApp({KIOSK_SECRET:'local-christmas-flow-test-only-secret',GALLERY_DIR:gallery});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port,proof=process.env.PROOF_DIR;
let browser;
try{
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 const context=await browser.newContext({viewport:{width:1024,height:768},permissions:['camera']});const page=await context.newPage();page.setDefaultTimeout(12000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.headers()['x-test-failure'])errors.push(r.status()+' '+r.url());});
 await page.addInitScript(()=>{window.cameraCalls=0;const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(...args)=>{window.cameraCalls++;return gum(...args);};});
 await page.addInitScript(()=>{
  window.cues=[];window.musicCalls=0;
  window.qrSources=[];
  const encode=HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL=function(...args){
   const src=encode.apply(this,args);
   if(this.width===123&&this.height===123)window.qrSources.push(src);
   return src;
  };
  const bufferStart=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){if(args.length===3)window.cues.push(args[1]);return bufferStart.apply(this,args);};
  const create=AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource=function(el){
   const node=create.call(this,el),connect=node.connect.bind(node),meter=this.createAnalyser();
   node.connect=dest=>{const result=connect(dest);dest.connect(meter);window.musicMeter=meter;return result;};
   return node;
  };
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(...args){if(this instanceof HTMLAudioElement){window.musicCalls++;window.music=this;if(window.denyMusic&&window.musicCalls===1){this.pause();return Promise.reject(new DOMException('test playback rejection','NotAllowedError'));}}return play.apply(this,args);};
 });
 const setup=async()=>{
  await page.goto(base+'/?setup=1');
  await page.locator('#device-music-setup summary').click();
  await page.waitForFunction(()=>!document.querySelector('#device-music-file').disabled);
 };
 await setup();
 const setupStatus=page.locator('#device-music-setup [role=status]');
 assert((await setupStatus.innerText()).includes('기본 반주'));
 const wav=await readFile(new URL('../dist/christmas/bells.wav',import.meta.url));
 await page.locator('#device-music-file').setInputFiles({name:'local-test.wav',mimeType:'audio/wav',buffer:wav});
 await page.waitForFunction(()=>document.querySelector('#device-music-setup [role=status]').textContent.includes('local-test.wav'));
 await setup();assert((await setupStatus.innerText()).includes('local-test.wav'));
 const isolated=await browser.newPage();await isolated.goto(base+'/?setup=1');
 await isolated.waitForFunction(()=>!document.querySelector('#device-music-file').disabled);
 assert((await isolated.locator('#device-music-setup [role=status]').textContent()).includes('기본 반주'));await isolated.close();
 await page.locator('#device-music-setup button').click();
 await page.waitForFunction(()=>document.querySelector('#device-music-setup [role=status]').textContent.includes('기본 반주'));
 if(proof)await mkdir(proof,{recursive:true});
 const snap=async name=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));if(proof)await page.screenshot({path:path.join(proof,name+'.jpg'),type:'jpeg',quality:88});};
 const assertFont=async(selector,family,weight)=>{
  const loaded=await page.locator(selector).evaluate(async(el,[f,w])=>{
   const faces=await document.fonts.load(w+' 30px '+f,el.textContent),css=getComputedStyle(el);
   return css.fontFamily.split(',')[0]===f && css.fontWeight===w && faces.some(face=>face.family===f&&face.status==='loaded');
  },[family,weight]);
  assert(loaded,selector+' must render in '+family+' '+weight);
 };
 const assertHome=async()=>{
  await page.locator('body.is-intro #intro-start').waitFor();
  assert(await page.locator('#frame-picker').isHidden());assert(await page.locator('#result').isHidden());
  assert.equal(await page.locator('#frame-options [aria-pressed="true"]').count(),0);
  assert.equal(await page.evaluate(()=>window.scrollY),0);
 };
 for(const [j,frame] of ['butter','blue','red','red','red','blue','butter','blue'].entries()){
  if(j===3){await setup();await page.locator('#device-music-file').setInputFiles({name:'local-test.wav',mimeType:'audio/wav',buffer:wav});await page.waitForFunction(()=>document.querySelector('#device-music-setup [role=status]').textContent.includes('local-test.wav'));}
  await page.goto(base);await page.locator('#intro-start').waitFor();await page.evaluate(()=>document.fonts.ready);
  assert(await page.locator('#device-music-setup').isHidden());
  if(j===0){assert.equal(await page.locator('#intro-start').innerText(),'촬영을 시작하시려면 화면을 터치해주세요');
   await assertFont('#intro-start','SUIT','300');
   const snow=page.locator('.opening-snow');
   const movingSnow=()=>snow.evaluate(e=>e.getAnimations({subtree:true}).filter(a=>a.animationName==='opening-snowfall').length);
   await page.emulateMedia({reducedMotion:'no-preference'});
   assert.equal(await snow.getAttribute('aria-hidden'),'true');
   assert.equal(await snow.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
   assert.equal(await movingSnow(),2);
   await page.emulateMedia({reducedMotion:'reduce'});
   assert(await snow.isHidden());assert.equal(await movingSnow(),0);
   await page.emulateMedia({reducedMotion:'no-preference'});assert.equal(await movingSnow(),2);
   assert(await page.locator('#intro-start').evaluate(el=>{const css=getComputedStyle(el);return css.borderTopStyle==='solid'&&parseFloat(css.borderTopWidth)>=1;}));
   assert(await page.locator('#intro-title').evaluate(el=>el.getBoundingClientRect().width>500));await snap('01-intro');
   for(const [name,width,height] of [['mobile',390,844],['wide',1366,768],['portrait',768,1024],['compact',320,568],['phone-landscape',844,390]]){
    await page.setViewportSize({width,height});await page.reload();await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('.opening img')].map(i=>i.decode()));});await page.locator('#intro-start').waitFor();
    assert(await page.evaluate(()=>{const e=document.querySelector('#intro-start').getBoundingClientRect();return e.bottom<=innerHeight&&e.top>=0&&document.documentElement.scrollWidth<=innerWidth;}));
    await snap('01-intro-'+name);
   }
   await page.setViewportSize({width:1024,height:768});await page.locator('#privacy-open').click();await page.locator('#privacy-close').click();await assertHome();}
  assert.equal(await page.evaluate(()=>window.musicCalls),0,'Poster stays silent before the first tap');
  if(j===4)await page.evaluate(()=>{window.denyMusic=true;});
  await page.locator('#intro-panel').click({position:{x:7,y:14}});
  await page.waitForFunction(()=>window.cues.includes(0));
  assert.deepEqual(await page.evaluate(()=>window.cues),[clips.welcome[0]]);
  if(j===4)await page.locator('#music-retry').click();
  const audibleInPicker=()=>page.waitForFunction(()=>{
   const a=window.music,m=window.musicMeter;if(!a||a.paused||a.muted||!m)return false;
   const b=new Float32Array(m.fftSize);m.getFloatTimeDomainData(b);return b.some(v=>Math.abs(v)>.001);
  });
  await audibleInPicker();
  assert.equal(await page.evaluate(()=>window.musicCalls),j===4?2:1);
  assert.equal(await page.locator('.winter-frame').count(),3);assert(await page.locator('#picker-start').isDisabled());assert.equal(await page.evaluate(()=>window.cameraCalls),0);
  assert(await page.locator('.winter-frame img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.every(i=>Math.abs(i.naturalWidth/i.naturalHeight-600/1776)<.002);}));
  if(j===0){
   await page.evaluate(()=>document.fonts.ready);
   await assertFont('#picker-title','SUIT','700');
   assert(await page.locator('.opening-snow').isHidden());
   assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.animationName==='opening-snowfall').length),0);
   assert.deepEqual(await page.locator('.winter-frame').evaluateAll(cards=>cards.map(c=>c.querySelector('strong').textContent)),['버터','블루','레드']);
   assert.equal(await page.locator('.winter-frame small').count(),0);
   assert(await page.getByRole('img',{name:'Yonsei Studio'}).evaluate(async el=>{await el.decode();return el.naturalWidth>0;}));
   assert.equal(await page.locator('.picker-foot').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
   await snap('02-frames-start');await page.locator('#picker-back').click();await assertHome();
   assert(await page.evaluate(()=>window.music.paused&&window.music.muted));await page.locator('#intro-start').press('Enter');await audibleInPicker();
   await page.locator('[data-frame="red"]').click();}
  const calls=await page.evaluate(()=>window.musicCalls);
  await page.locator('[data-frame="'+frame+'"]').click();
  await page.waitForFunction(()=>!document.querySelector('#picker-start').disabled);
  assert.equal(await page.locator('#picker-info').innerText(),({butter:'버터',blue:'블루',red:'레드'})[frame]+' 선택 완료');
  assert.equal(await page.evaluate(()=>window.cameraCalls),0);
  if(j===0){await snap('02-frames');await page.setViewportSize({width:390,height:844});await snap('02-mobile');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.setViewportSize({width:1024,height:768});}
  const pickerTime=await page.evaluate(()=>window.music.currentTime);
  await page.locator('#picker-start').click();await page.locator('#countdown').waitFor();assert.equal((await page.locator('#overlay').getAttribute('src')).split('?')[0],'christmas/'+frame+'.png');
  assert.equal(await page.evaluate(()=>window.musicCalls),calls,'Capture must not restart the song');
  if(j!==3)assert(await page.evaluate(t=>window.music.currentTime>=t,pickerTime));
  await page.waitForFunction(()=>window.music&&!window.music.paused&&!window.music.muted&&window.music.currentTime>0);
  await page.waitForFunction(()=>{const m=window.musicMeter;if(!m)return false;const b=new Float32Array(m.fftSize);m.getFloatTimeDomainData(b);return b.some(v=>Math.abs(v)>.001);});
  assert(await page.locator('#music-retry').isHidden());
  assert(j===3?await page.evaluate(()=>window.music.currentSrc.startsWith('blob:')):await page.evaluate(()=>window.music.currentSrc.endsWith('/good-news-instrumental.m4a')&&Math.abs(window.music.duration-200.43)<.25));
  if(j===0){await snap('03-camera');await page.waitForFunction(last=>window.cues.includes(last),clips.last[0]);assert.deepEqual(await page.evaluate(()=>window.cues.filter(c=>c!==0)),['prepare','tick','middle','last'].map(k=>clips[k][0]));}
  await page.waitForFunction(()=>window.qrSources.length===1);
  assert(await page.locator('#selection-panel').isHidden(),'QR is ready during capture');
  await page.locator('#capture-admin summary').click();
  for(let i=0;i<6;i++){
   await page.waitForFunction(n=>document.querySelector('#shot-progress').textContent.startsWith(n+' / 6장 · 포즈'),i+1);
   await page.locator('#capture-now').click();
  }
  await page.locator('#selection-panel').waitFor();assert.equal(await page.locator('.photo-choice').count(),6);
  assert(await page.evaluate(()=>!window.music.paused&&!window.music.muted));assert.equal(await page.evaluate(()=>window.musicCalls),calls);
  assert.equal(await page.evaluate(at=>window.cues.filter(c=>c===at).length,clips.prepare[0]),1);
  const cuesBefore=await page.evaluate(()=>window.cues.length);
  for(let i=0;i<4;i++)await page.locator('.photo-choice').nth(i).click();
  {
   const before=await page.evaluate(()=>window.music.currentTime);
   await page.waitForFunction(time=>!window.music.paused&&window.music.currentTime!==time,before);
   assert.equal(await page.evaluate(()=>window.musicCalls),calls);
  }
  assert.equal(await page.evaluate(()=>window.cues.length),cuesBefore);
  assert(!(await page.evaluate(()=>window.cues)).includes(clips.ready[0]));
  assert.equal(await page.locator('.preview-slot').count(),4);
  if(j===0){assert(await page.locator('#selection-title').evaluate(el=>getComputedStyle(el).fontFamily.split(',')[0]==='SUIT'&&getComputedStyle(el).fontWeight==='800'));await snap('04-selection');}
  let unlock,seenStage=false,firstFailure=true,printPosts=0,albumUrl;const order=[];let releaseOriginals;const originalsHeld=new Promise(r=>{releaseOriginals=r;});
  const held=new Promise(r=>{unlock=r;});
  const intercept=async route=>{
   const req=route.request();
   if(req.url().endsWith('/print')&&req.method()==='POST'){printPosts++;order.push('print');
    if(j===7&&printPosts===1)return route.fulfill({status:400,headers:{'content-type':'application/json','x-test-failure':'1'},body:'{"error":"테스트 접수 실패"}'});
    if(j===7)await held;}
   if(req.headers()['x-yonsei-upload-part']==='originals'){order.push('originals');if(j===5)await originalsHeld;}
   if(req.headers()['x-yonsei-upload-part']==='sheet'){
    seenStage=true;albumUrl=req.url();order.push('final');
    const fields=req.postDataBuffer().toString('latin1');assert(fields.includes('name="9"'));assert(!fields.includes('name="8"'));
    if(j===1&&firstFailure){firstFailure=false;return route.abort('failed');}
    if(j===0||j===5||j===6)await held;
   }
   return route.continue();
  };
  await page.route('**/api/gallery/albums/**',intercept);
  const clicked=Date.now();
  if(j===2)await page.clock.setFixedTime(new Date(Date.now()+91000));
  else await page.locator('#finish-selection').click();
  await page.locator('#result').waitFor({timeout:45000});
  assert(await page.evaluate(()=>window.qrSources.length===1&&document.querySelector('#album-qr-code').src===window.qrSources[0]),'Reuse precisely the QR prepared during capture');
  if(j===7){
   await page.locator('#print-open').click();await page.locator('#print-retry').waitFor();
   assert.equal(await page.locator('#print-receipt-close').count(),0);
   await page.keyboard.press('Escape');assert(await page.locator('#print-receipt').isVisible());
   assert(await page.locator('#retake').isDisabled());
   await page.locator('#print-retry').click();await page.waitForFunction(()=>document.getElementById('print-retry').hidden);
   await page.clock.setFixedTime(new Date(Date.now()+600000));
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await page.keyboard.press('Escape');
   assert(await page.locator('#print-receipt').isVisible());assert(await page.locator('#intro-panel').isHidden());
   assert(await page.locator('#idle-dialog').isHidden());assert.equal(await page.locator('#print-receipt.is-complete').count(),0);
   unlock();await page.locator('#print-receipt.is-complete').waitFor();assert.equal(printPosts,2);
   await assertHome();await page.unroute('**/api/gallery/albums/**',intercept);
   console.log('PASS no exit on print failure, retry or idle; home only after acknowledged retry');continue;
  }
  if(j===6){
   const oldSrc=await page.locator('#result').getAttribute('src');
   await page.locator('#retake').click();
   await assertHome();assert(await page.locator('#transfer-note').isVisible());assert.equal(printPosts,0);
   await page.locator('#intro-start').click();
   await page.locator('[data-frame="red"]').click();await page.locator('#picker-start').click();await page.locator('#countdown').waitFor();
   unlock();await page.waitForFunction(()=>document.getElementById('transfer-note').hidden);
   assert(seenStage);assert.equal(printPosts,0);
   assert(await page.locator('#result').isHidden());assert.notEqual(await page.locator('#result').getAttribute('src'),oldSrc);
   assert(await page.locator('body.is-shooting').count());assert(await page.locator('#print-receipt').isHidden());
   await page.unroute('**/api/gallery/albums/**',intercept);
   console.log('PASS previous album finishes during the next capture');continue;
  }
  if(j===0||j===5){
   await page.locator('#result').evaluate(i=>i.decode());
   assert(await page.locator('#album-qr-open').isEnabled());
   await page.locator('#album-qr-open').click();
   assert(await page.locator('#album-qr-code').evaluate(i=>i.complete&&i.naturalWidth===123));
   await page.locator('#album-qr-close').click();
   assert(await page.locator('#transition-loading').isHidden());
   console.log('PASS preview decoded before final upload could finish ('+(Date.now()-clicked)+' ms including test tap)');
   if(j===5){
    await page.locator('#print-open').click();await page.locator('#print-receipt').waitFor();
    assert.equal(printPosts,0);assert.equal(await page.locator('#print-receipt.is-complete').count(),0);
    unlock();await page.locator('#print-receipt.is-complete').waitFor();assert.equal(printPosts,1);assert(seenStage);
    assert.equal((await page.request.get(albumUrl)).status(),409);
    assert(!(await readdir(gallery)).includes(albumUrl.split('/').pop()+'_8.json'),'Print accepted before the phone strip is uploaded');
    const check=await page.request.get(base+'/api/gallery/print-jobs',{headers:{authorization:'Bearer local-christmas-flow-test-only-secret','x-print-client':'a'.repeat(48)}});
    assert((await check.json()).jobs.some(job=>albumUrl.endsWith(job.id)));
    if(process.env.TEST_PRINT_PASSWORD){
     const admin=await browser.newPage();
     try{
      const login=await admin.request.post(base+'/api/gallery/print-login',{headers:{Origin:base},data:{password:process.env.TEST_PRINT_PASSWORD}});assert.equal(login.status(),200);
      await admin.goto(base+'/print/');await admin.locator('article[data-id="'+albumUrl.split('/').pop()+'"] canvas').waitFor();
     }finally{await admin.close();}
    }
    assert.equal(order.indexOf('final'),0);assert.equal(order.indexOf('print'),1);
    const originalsDone=page.waitForResponse(r=>r.request().headers()['x-yonsei-upload-part']==='originals'&&r.ok());
    releaseOriginals();await originalsDone;
    await page.unroute('**/api/gallery/albums/**',intercept);await assertHome();console.log('PASS QR print sheet available to operator before originals, exactly one print request');continue;
   }
   unlock();
  }
  if(j===1){assert(await page.locator('#save-retry').isHidden());}
  await page.waitForFunction(()=>!document.getElementById('save').disabled);
  if(j===1){assert(order.filter(x=>x==='final').length===2);assert(await page.locator('#save-retry').isHidden());}
  await page.unroute('**/api/gallery/albums/**',intercept);
  await page.waitForFunction(at=>window.cues.filter(c=>c===at).length===1,clips.ready[0]);
  // Wait past the old fade-out, including when selection auto-completes.
  const resultTime=await page.evaluate(()=>window.music.currentTime);
  await page.waitForFunction(t=>{
   const a=window.music;
   return !a.paused&&!a.muted&&(a.currentTime-t+a.duration)%a.duration>1.1;
  },resultTime);
  assert.equal(await page.evaluate(()=>window.musicCalls),calls);
  if(j>=3){
   if(j===3)await page.locator('#retake').click();
   else {await page.clock.setFixedTime(new Date(await page.evaluate(()=>Date.now())+121000));await page.locator('#idle-end').click();}
   await assertHome();assert(await page.evaluate(()=>window.music.paused&&window.music.muted));const before=await page.evaluate(()=>window.cameraCalls);
   await page.locator('#intro-panel').click({position:{x:7,y:14}});
   assert(await page.locator('#frame-picker').isVisible());assert(await page.locator('#picker-start').isDisabled());
   assert.equal(await page.evaluate(()=>window.cameraCalls),before);
   if(j===3){await setup();await page.locator('#device-music-setup button').click();await page.waitForFunction(()=>document.querySelector('#device-music-setup [role=status]').textContent.includes('기본 반주'));}
   console.log('PASS '+(j===3?'manual':'idle')+' end returns to poster; picker requires a fresh touch');continue;
  }
  const keys=(await readdir(gallery)).filter(k=>k.endsWith('_9.json'));assert.equal(keys.length,j+1);
  const ids=await Promise.all(keys.map(async k=>({id:k.slice(0,48),t:JSON.parse(Buffer.from(JSON.parse(await readFile(path.join(gallery,k.replace('_9','_meta')))).data,'base64')).createdAt})));
  const id=ids.sort((a,b)=>b.t-a.t)[0].id;
  const img=async k=>JSON.parse(await readFile(path.join(gallery,id+'_'+k+'.json'))).data;
  const galleryImg=await img(8),print=await img(9);
  const result=await page.evaluate(async ([a,b])=>{
   async function decode(src){let i=new Image();i.src='data:image/jpeg;base64,'+src;await i.decode();return i;}
   const g=await decode(a),p=await decode(b);const c=document.createElement('canvas');c.width=p.width;c.height=p.height;const ctx=c.getContext('2d');ctx.drawImage(p,0,0);
   // The two outer edges are unmarked copies of the artwork on either side of the cut.
   const pixels=ctx.getImageData(0,0,p.width,p.height).data;
   const green=(x,y)=>pixels[(y*p.width+x)*4+1];
   function edgeDifference(y){
    return Math.abs(green(599,y)-green(1199,y))+Math.abs(green(600,y)-green(0,y));
   }
   for(let y=24;y<p.height-12;y+=24){
    if(edgeDifference(y)<35||edgeDifference(y+12)>25)throw Error('Missing or solid cutting guide at row '+y);
   }
   let same=0,total=0,dark=0;for(let y=1633;y<1747;y+=3)for(let x=457;x<571;x+=3){let v=ctx.getImageData(x,y,1,1).data[0],w=ctx.getImageData(x+600,y,1,1).data[0];if(Math.abs(v-w)<18)same++;if(v<35)dark++;total++;}
   return [g.width,g.height,p.width,p.height,same/total,dark/total];
  },[galleryImg,print]);assert.deepEqual(result.slice(0,4),[600,1776,1200,1776]);assert(result[4]>.99 && result[5]>.18);
  await page.locator('#album-qr-open').click();
  const sameCode=await page.locator('#album-qr-code').evaluate(c=>{
   const result=document.querySelector('#result'),sample=document.createElement('canvas');
   sample.width=sample.height=123;
   sample.getContext('2d').drawImage(result,453,1629,123,123,0,0,123,123);
   const modal=document.createElement('canvas');modal.width=modal.height=123;modal.getContext('2d').drawImage(c,0,0);return c.naturalWidth===123&&modal.toDataURL()===sample.toDataURL();
  });assert(sameCode);await page.locator('#album-qr-close').click();
  const guest=await browser.newPage(),token=Buffer.from(id,'hex').toString('base64url');
  try{
   for(const route of ['/g','/g/','/gallery.html']){
    await guest.goto(base+route+'#'+token);
    await guest.locator('#gallery-photos a').nth(6).waitFor();
    assert(await guest.locator('#gallery-photos img').evaluateAll(async images=>{
     await Promise.all(images.map(i=>{i.loading='eager';return i.decode();}));return images.length===7;
    }));
   }
  }finally{await guest.close();}
  const meta=await (await page.request.get(base+'/api/gallery/albums/'+id)).json();assert.deepEqual(meta.photoIndexes,[8,0,1,2,3,4,5]);
  assert.equal(await page.locator('.studio-top').evaluate(el=>getComputedStyle(el).backgroundImage),'none');if(j===0)await snap('05-result');await page.locator('#print-open').click();
  await page.waitForFunction(()=>window.music.paused&&window.music.muted,undefined,{timeout:3000});
  await page.locator('#print-receipt.is-complete').waitFor();
  const brand=page.locator('#print-receipt .receipt-logos img');
  assert.deepEqual(await brand.evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.map(i=>new URL(i.currentSrc).pathname);}),['/christmas/star.png','/christmas/lettering-en.png','/christmas/lettering-ko.png','/christmas/ribbon.png']);
  assert.equal(await page.locator('#print-receipt img').count(),4,'The receipt shows the poster star, lettering and ribbon');
  if(j===0)await snap('06-receipt');
  if(process.env.TEST_PRINT_PASSWORD){
   const admin=await page.context().newPage();
   try{
    const options={headers:{Origin:base}}, req=admin.request, addr=base+'/api/gallery/';
    const login=await req.post(addr+'print-login',{...options,data:{password:process.env.TEST_PRINT_PASSWORD}});assert.equal(login.status(),200);
    const reg=await req.post(addr+'printer-relay/register',{...options,data:{name:'Local physical layout test',password:process.env.TEST_PRINT_PASSWORD}});assert.equal(reg.status(),200);
    const device=await reg.json(),relay=addr+'printer-relay/'+device.id+'/',auth={Origin:base,Authorization:'Bearer '+device.token};
    assert.equal((await req.post(relay+'heartbeat',{headers:auth,data:{liveDiscovery:true,printers:[{name:'TEST-'+frame,usb:true}]}})).status(),200);
    await admin.goto(base+'/print/');const card=admin.locator('article[data-id="'+id+'"]');await card.waitFor();
    const defaultScale=admin.getByRole('spinbutton',{name:/인쇄 배율/}), jobScale=card.getByLabel('배율 %');
    assert.equal(await defaultScale.inputValue(),'94');assert.equal(await jobScale.inputValue(),'94');
    assert.equal(await card.locator('input').count(),2);assert.equal(await card.getByLabel('용지 매수').inputValue(),'1');assert.equal(await card.locator('.rotate').count(),0);
    await admin.locator('#printer').selectOption(device.id+'::TEST-'+frame);
    await card.locator('canvas:visible').waitFor();
    const scale=j===1?85:94;
    if(j===1){
     await defaultScale.fill('100');await defaultScale.press('Tab');
     await admin.reload();await card.locator('canvas:visible').waitFor();
     assert.equal(await jobScale.inputValue(),'100');
     const previewOK=await card.evaluate(el=>{const c=el.querySelector('canvas'),i=el.querySelector('img'),r=document.createElement('canvas');r.width=i.naturalWidth;r.height=i.naturalHeight;r.getContext('2d').drawImage(i,0,0);if(c.width!==1200||c.height!==1776||r.width!==1200)return false;const a=c.getContext('2d').getImageData(0,0,1200,1776).data,b=r.getContext('2d').getImageData(0,0,1200,1776).data;return a.every((v,k)=>v===b[k]);});assert(previewOK);
     await defaultScale.fill('94');await defaultScale.press('Tab');
     await card.locator('canvas:visible').waitFor();
     await jobScale.fill(String(scale));
    }
    assert(await card.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data.every(v=>v===255)));
    await card.locator('button.print').click();await admin.waitForFunction(()=>document.querySelector('#status').textContent.includes('요청했습니다'));
    const command=(await (await req.get(relay+'commands',{headers:auth})).json()).commands.find(c=>c.album===id);
    assert(command);assert.deepEqual([command.copies,command.scale,command.rotation,command.qrUrl],[1,scale,0,'']);
    const response=await req.get(relay+'image?album='+id+'&command='+command.id,{headers:auth});assert.equal(response.status(),200);
    const bytes=await response.body();assert.equal(bytes.toString('base64'),print);
    const pdf=printPDF(bytes,command.scale,command.rotation).toString('latin1');assert(pdf.includes('/Count 1'));assert(pdf.includes('/Width 1200 /Height 1776'));assert(pdf.includes('q '+(100*72/25.4/1200*scale/100)+' 0 0 '));
    if(j===0){await admin.goto(base+'/g#'+id);await admin.locator('#gallery-photos figure').first().waitFor();assert.equal(await admin.locator('#gallery-photos figure').count(),7);if(proof)await admin.screenshot({path:path.join(proof,'07-gallery.jpg')});}
    console.log('PASS '+frame+' operator preview, one-sheet relay payload and Mac PDF');
   }finally{await admin.close();}
  }
  await assertHome();console.log('PASS '+frame+' picker → six captures → four selected → gallery and duplicate QR print → reset');
 }
 assert.deepEqual(errors,[]);console.log('PASS no browser errors');
}finally{await browser?.close();await new Promise(r=>server.close(r));await rm(gallery,{recursive:true,force:true});}
