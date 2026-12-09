import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createApp} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=process.env.SITE_URL?null:createApp({});
if(server)await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
const base=process.env.SITE_URL||'http://127.0.0.1:'+server.address().port;
let browser;
try {
 browser=await chromium.launch({channel:'chrome'});
 for(const touch of [true,false]){
  const ctx=await browser.newContext({hasTouch:touch,viewport:{width:1024,height:768}});
  const page=await ctx.newPage();await page.goto(base);const intro=page.locator('#intro-start');
  if(touch)await intro.tap();else await intro.press('Enter');
  const picker=page.locator('#frame-picker');await picker.waitFor();
  assert(await picker.evaluate(el=>el===document.activeElement&&getComputedStyle(el).outlineStyle==='none'));
  const title=page.locator('#picker-title');
  assert(await title.evaluate(el=>!el.hasAttribute('tabindex')&&!el.matches(':focus')&&getComputedStyle(el).userSelect==='none'));
  assert.equal(await picker.locator('[aria-pressed=true]').count(),0);
  assert(await page.locator('#picker-start').isDisabled());
  if(!touch){
   await page.keyboard.press('Tab');assert(await page.locator('#picker-back').evaluate(e=>e.matches(':focus-visible')));
   await page.keyboard.press('Tab');assert(await page.locator('[data-frame=butter]').evaluate(e=>e.matches(':focus-visible')&&getComputedStyle(e).outlineStyle!=='none'));
   await page.keyboard.press('Enter');
  }else{
   await title.tap();assert.equal(await page.evaluate(()=>getSelection().toString()),'');
   await page.locator('[data-frame=butter]').tap();
  }
  await page.waitForFunction(()=>!document.getElementById('picker-start').disabled);
  assert.equal(await picker.locator('[aria-pressed=true]').count(),1);
  await ctx.close();console.log('PASS '+(touch?'touch':'keyboard')+' entry, neutral heading, deliberate frame selection');
 }
}finally{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));}
