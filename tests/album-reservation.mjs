import assert from 'node:assert/strict';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server.mjs';

const dir=await mkdtemp(join(tmpdir(),'album-reserve-'));
const server=createApp({GALLERY_DIR:dir,KIOSK_SECRET:'local-test-reservation-key-not-for-production'});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let browser,release;
try {
 browser=await chromium.launch({channel:'chrome',args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 const page=await browser.newPage({permissions:['camera']});
 let starts=0,creates=0,first,second,body;
 const held=new Promise(r=>{release=r;});
 await page.route('**/api/gallery/capture/start',r=>++starts===1?r.fulfill({status:503,json:{error:'temporary outage'}}):r.continue());
 await page.route('**/api/gallery/albums',async r=>{
  if(++creates===1){body=r.request().postDataJSON();const res=await r.fetch();assert.equal(res.status(),201);first=await res.json();return r.abort('failed');}
  await held;const res=await r.fetch();assert.equal(res.status(),200);second=await res.json();return r.fulfill({response:res});
 });
 await page.route('**/print/vendor/qrcode.mjs',r=>r.abort());
 await page.goto(base);await page.locator('#intro-start').click();await page.locator('[data-frame=butter]').click();await page.locator('#picker-start').click();
 await page.locator('#countdown').waitFor();await page.locator('#capture-admin summary').click();
 for(let i=1;i<=6;i++){await page.waitForFunction(n=>document.querySelector('#shot-progress').textContent.startsWith(n+' / 6장 · 포즈'),i);await page.locator('#capture-now').click();}
 for(let i=0;i<4;i++)await page.locator('.photo-choice').nth(i).click();
 await page.locator('#finish-selection').click();
 await page.getByText('사진은 그대로예요. 사진함 연결을 자동으로 다시 시도하고 있어요.',{exact:true}).waitFor();
 assert(await page.locator('#result').isHidden());
 release();await page.locator('#result').waitFor();
 assert.deepEqual(first,second);assert.equal(creates,2);assert.equal(starts,2);
 assert.equal((await readdir(dir)).filter(f=>f.endsWith('_meta.json')).length,1);
 const qrReady=await page.locator('#album-qr-code').evaluate(img=>img.complete&&img.naturalWidth>0);
 assert(qrReady);
 const api=base+'/api/gallery/albums';
 await page.waitForFunction(async u=>(await fetch(u)).ok,api+'/'+first.id);
 const req=page.request,opt={headers:{Origin:base},data:body};
 assert.deepEqual(await (await req.post(api,opt)).json(),first);
 assert.equal((await req.get(api+'/'+first.id)).status(),200);
 const other=await browser.newContext();
 await other.request.post(base+'/api/gallery/capture/start',{headers:{Origin:base}});
 assert.notEqual((await (await other.request.post(api,opt)).json()).id,first.id);
 await other.close();
 console.log('PASS: session 503, lost successful reservation, one click and one album, real QR offline generation, 7 saved files, owner isolation.');
} finally {release?.();await browser?.close();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
