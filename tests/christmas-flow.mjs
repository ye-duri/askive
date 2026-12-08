import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createApp} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const gallery=await mkdtemp(path.join(tmpdir(),'askive-christmas-'));
const server=createApp({KIOSK_SECRET:'local-christmas-flow-test-only-secret',GALLERY_DIR:gallery});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port,proof=process.env.PROOF_DIR;
let browser;
try{
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 const page=await browser.newPage({viewport:{width:1024,height:768},permissions:['camera']});page.setDefaultTimeout(12000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
 await page.addInitScript(()=>{window.cameraCalls=0;const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(...args)=>{window.cameraCalls++;return gum(...args);};});
 if(proof)await mkdir(proof,{recursive:true});
 const snap=async name=>{if(proof)await page.screenshot({path:path.join(proof,name+'.jpg'),type:'jpeg',quality:88});};
 for(const [j,frame] of ['butter','blue','red'].entries()){
  await page.goto(base);await page.locator('#intro-start').waitFor();await page.evaluate(()=>document.fonts.ready);
  if(j===0){await snap('01-intro');await page.locator('#privacy-open').click();await page.locator('#privacy-close').click();}
  await page.locator('.poster-art').click({position:{x:25,y:40},force:true});
  assert.equal(await page.locator('.winter-frame').count(),3);assert(await page.locator('#picker-start').isDisabled());assert.equal(await page.evaluate(()=>window.cameraCalls),0);
  assert(await page.locator('.winter-frame img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.every(i=>Math.abs(i.naturalWidth/i.naturalHeight-600/1776)<.002);}));
  if(j===0){await page.locator('#picker-back').click();await page.locator('#intro-start').press('Enter');}
  await page.locator('[data-frame="'+frame+'"]').click();
  await page.waitForFunction(()=>!document.querySelector('#picker-start').disabled);
  assert.equal(await page.evaluate(()=>window.cameraCalls),0);
  if(j===0){await snap('02-frames');await page.setViewportSize({width:390,height:844});await snap('02-mobile');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.setViewportSize({width:1024,height:768});}
  await page.locator('#picker-start').click();await page.locator('#countdown').waitFor();assert.equal((await page.locator('#overlay').getAttribute('src')).split('?')[0],'christmas/'+frame+'.png');
  if(j===0)await snap('03-camera');
  await page.locator('#capture-admin summary').click();
  for(let i=0;i<6;i++){
   await page.waitForFunction(n=>document.querySelector('#shot-progress').textContent.startsWith(n+' / 6장 · 포즈'),i+1);
   await page.locator('#capture-now').click();
  }
  await page.locator('#selection-panel').waitFor();assert.equal(await page.locator('.photo-choice').count(),6);
  for(let i=0;i<4;i++)await page.locator('.photo-choice').nth(i).click();
  assert.equal(await page.locator('.preview-slot').count(),4);
  if(j===0)await snap('04-selection');
  await page.locator('#finish-selection').click();await page.locator('#result').waitFor({timeout:45000});
  const keys=(await readdir(gallery)).filter(k=>k.endsWith('_9.json'));assert.equal(keys.length,j+1);
  const ids=await Promise.all(keys.map(async k=>({id:k.slice(0,48),t:JSON.parse(Buffer.from(JSON.parse(await readFile(path.join(gallery,k.replace('_9','_meta')))).data,'base64')).createdAt})));
  const id=ids.sort((a,b)=>b.t-a.t)[0].id;
  const img=async k=>JSON.parse(await readFile(path.join(gallery,id+'_'+k+'.json'))).data;
  const galleryImg=await img(8),print=await img(9);
  const result=await page.evaluate(async ([a,b])=>{
   async function decode(src){let i=new Image();i.src='data:image/jpeg;base64,'+src;await i.decode();return i;}
   const g=await decode(a),p=await decode(b);const c=document.createElement('canvas');c.width=p.width;c.height=p.height;const ctx=c.getContext('2d');ctx.drawImage(p,0,0);
   let same=0,total=0,dark=0;for(let y=1633;y<1747;y+=3)for(let x=457;x<571;x+=3){let v=ctx.getImageData(x,y,1,1).data[0],w=ctx.getImageData(x+600,y,1,1).data[0];if(Math.abs(v-w)<18)same++;if(v<35)dark++;total++;}
   return [g.width,g.height,p.width,p.height,same/total,dark/total];
  },[galleryImg,print]);assert.deepEqual(result.slice(0,4),[600,1776,1200,1776]);assert(result[4]>.99 && result[5]>.18);
  const meta=await (await page.request.get(base+'/api/gallery/albums/'+id)).json();assert.deepEqual(meta.photoIndexes,[8,0,1,2,3,4,5]);
  if(j===0)await snap('05-result');await page.locator('#print-open').click();await page.locator('#print-receipt.is-complete').waitFor();if(j===0)await snap('06-receipt');
  await page.locator('#intro-start').waitFor();console.log('PASS '+frame+' picker → six captures → four selected → gallery and duplicate QR print → reset');
 }
 assert.deepEqual(errors,[]);console.log('PASS no browser errors');
}finally{await browser?.close();await new Promise(r=>server.close(r));await rm(gallery,{recursive:true,force:true});}
