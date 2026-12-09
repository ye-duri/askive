import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {createApp} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const out=process.env.PROOF_DIR, server=process.env.SITE_URL?null:createApp({});
if(server)await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
const base=process.env.SITE_URL||'http://127.0.0.1:'+server.address().port;
let browser;
try {
 browser=await chromium.launch({channel:'chrome'});const ctx=await browser.newContext({viewport:{width:1024,height:768},locale:'ko-KR',reducedMotion:'no-preference'});
 const now=Date.now(), ids=['ab'.repeat(24),'cd'.repeat(24)], jobs=ids.map((id,i)=>({id,layout:i===0?'christmas-pair':'standard',state:'waiting',createdAt:new Date(Math.max(now,Date.UTC(2026,11,9))-i*60000),expiresAt:new Date(Math.max(now,Date.UTC(2026,11,9))+86400000)}));
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const snap=async(name,el)=>{if(out){await mkdir(out,{recursive:true});await (el||page).screenshot({path:path.join(out,name+'.png')});}};
 // Only public frame samples and synthetic jobs are used, including when validating the deployed site.
 const samples=await Promise.all(['red','blue'].map(color=>readFile(new URL('../dist/christmas/'+color+'-sample.webp',import.meta.url))));
 await page.goto(base+'/christmas/star.png');
 const pairs=[];
 for(const sample of samples)pairs.push(await page.evaluate(async src=>{const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=1200;c.height=1776;const g=c.getContext('2d');for(const x of [0,600])g.drawImage(im,x,0,600,1776);return c.toDataURL('image/jpeg',.90).split(',')[1];},'data:image/webp;base64,'+sample.toString('base64')));
 let signed=false;
 await ctx.route('**/api/**',r=>{
  const k=new URL(r.request().url()).pathname.split('/').slice(3).join('/');
  const json=data=>r.fulfill({json:data});
  if(k==='config')return json({printAuthorized:signed});
  if(k==='print-login'){signed=true;return json({});}
  if(k==='web-print')return json({jobs});
  if(k==='printer-relay/devices')return json({devices:[{id:'test',name:'행사 노트북',printers:[{name:'CP1500',usb:true}]}]});
  for(const [i,id] of ids.entries())if(k==='web-print/'+id+'/image')return r.fulfill({contentType:'image/jpeg',body:Buffer.from(pairs[i],'base64')});
  throw Error('Unexpected network operation '+k);
 });
 await page.goto(base+'/print/');
 const snow=page.locator('.print-weather .opening-snow'), animations=()=>snow.evaluate(e=>e.getAnimations({subtree:true}).filter(a=>a.animationName==='opening-snowfall'));
 assert.equal((await animations()).length,2);
 await page.locator('#password').fill('test');await page.locator('#login-button').click();await page.locator('#dashboard').waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('.picture canvas:not([hidden])').length===2);
 const scale=page.locator('.printer-panel input[type=number]'),jobScales=page.getByLabel('배율 %',{exact:true});
 assert.equal(await scale.count(),1);assert.equal(await scale.inputValue(),'94');
 assert.equal(await page.locator('.pair-note, .paper-guide, .login-pair').count(),0);
 await scale.fill('92');await scale.press('Tab');
 assert.deepEqual(await jobScales.evaluateAll(inputs=>inputs.map(i=>i.value)),['92','92']);
 await page.reload();await jobScales.first().waitFor();
 assert.equal(await scale.inputValue(),'92');
 await scale.fill('94');await scale.press('Tab');
 assert.deepEqual(await jobScales.evaluateAll(inputs=>inputs.map(i=>i.value)),['94','94']);
 assert.equal((await animations()).length,2);
 assert(await page.locator('#printer').isEnabled());assert(await page.locator('.job .print').first().isEnabled());
 assert.equal(await snow.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
 await snap('print-management');
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal((await animations()).length,0);assert(await snow.isHidden());
 await page.emulateMedia({media:'print',reducedMotion:'no-preference'});assert(await page.locator('.print-weather').isHidden());assert(await page.locator('#dashboard').isHidden());assert.equal(await page.locator('#print-sheet').evaluate(e=>getComputedStyle(e).display),'block');
 await page.emulateMedia({media:'screen'});await page.setViewportSize({width:390,height:844});await page.locator('#refresh').click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 // Exercise the responsive receipt artwork without submitting a print job.
 await page.goto(base+'/');await page.evaluate(async()=>{const d=document.querySelector('#print-receipt');d.classList.add('is-complete');d.querySelector('h2').textContent='사진 전송이 완료되었습니다.';d.querySelector('#print-receipt-message').textContent='담당자를 통해 확인해 주세요.';await Promise.all([...d.querySelectorAll('.receipt-logos img')].map(i=>i.decode()));d.showModal();await document.fonts.ready;});
 const card=page.locator('#print-receipt');
 for(const [name,width,height] of [['receipt-ipad',1024,768],['receipt-ipad-portrait',768,1024],['receipt-laptop',1024,600],['receipt-phone',390,844],['receipt-compact',320,568],['receipt-landscape',667,375]]){
  await page.setViewportSize({width,height});assert(await card.evaluate(d=>{
   const rect=d.getBoundingClientRect(),h=d.querySelector('h2'),m=d.querySelector('#print-receipt-message'),t=d.querySelector('.print-receipt-thanks');
   return d.scrollWidth<=d.clientWidth+1&&d.scrollHeight<=d.clientHeight+1&&rect.top>=0&&rect.bottom<=innerHeight&&t.getBoundingClientRect().bottom<rect.bottom&&parseFloat(getComputedStyle(m).fontSize)>=1.5*parseFloat(getComputedStyle(h).fontSize)&&Number(getComputedStyle(m).fontWeight)>Number(getComputedStyle(h).fontWeight);
  }),name+' fits the viewport and prioritizes the staff instruction');
  assert(await card.locator('.receipt-joy').isVisible());assert.equal(await card.locator('.receipt-event').isVisible(),height>530);
  const ribbon=card.locator('.receipt-event .poster-ribbon');assert.equal(await ribbon.isVisible(),height>530);
  if(height>530)assert(await page.evaluate(()=>{
   const geometry=p=>{const g=p.getBoundingClientRect(),r=p.querySelector('.poster-ribbon').getBoundingClientRect();
    return [(r.left-g.left)/g.width,(r.top-g.top)/g.height,r.width/g.width,r.height/g.width];};
   const ref=document.querySelector('#intro-title'),copy=document.querySelector('.receipt-event');
   const a=geometry(ref),b=geometry(copy);
   return copy.querySelector('.poster-ribbon').currentSrc===ref.querySelector('.poster-ribbon').currentSrc&&
    a.every((v,i)=>Math.abs(v-b[i])<.002)&&copy.querySelector('.poster-ribbon').getBoundingClientRect().bottom<document.querySelector('#print-receipt-title').getBoundingClientRect().top;
  }),name+' aligns the original bow and keeps the message clear');
  assert(await card.evaluate(d=>{
   const box=selector=>d.querySelector(selector).getBoundingClientRect();
   const star=box('.receipt-star'),en=box('.receipt-joy'),ko=box('.receipt-event');
   const logoBottom=ko.height?box('.poster-ribbon').bottom:en.bottom;
   const gap=box('h2').top-logoBottom, vmin=Math.min(innerWidth,innerHeight)/100;
   return d.querySelector('.receipt-star').currentSrc===document.querySelector('.dateline img').currentSrc&&
    star.width>=24&&star.bottom<=en.top&&Math.abs(star.left+star.width/2-en.left-en.width/2)<1&&
    gap>=2&&gap<=10&&en.width>=1.2*Math.min(170,Math.max(128,20*vmin))&&
    (!ko.height||ko.width>=1.2*Math.min(202,Math.max(137,24*vmin)));
  }),name+' keeps the poster star centered, enlarges the logos, and closes the gap above the title');
  assert.equal(await card.locator('img').count(),4);await snap(name,card);
 }
 assert.deepEqual(errors,[]);console.log('PASS login and dashboard snowfall, controls, reduced motion, clean print media, responsive receipt sizes.');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));}
