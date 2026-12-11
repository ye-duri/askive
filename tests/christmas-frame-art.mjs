import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {christmasFrames} from '../dist/christmas/frames.mjs';
import {createApp} from '../server.mjs';

const art={};
for(const f of christmasFrames){
  const bytes=await readFile(new URL('../dist/christmas/'+f.id+'.png',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),f.digest,'Update the catalog when replacing '+f.id);
  art[f.id]={digest:f.digest,base64:bytes.toString('base64')};
}
const server=createApp({});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
  browser=await chromium.launch({channel:'chrome'});
  const url='http://127.0.0.1:'+server.address().port;
  for(const mode of ['bundled','network-retry']){
    const page=await browser.newPage(), requests={};
    if(mode==='bundled')await page.addInitScript(art=>{
      window.webkit={messageHandlers:{studioFrame:{postMessage:async({id,digest})=>art[id]?.digest===digest?art[id].base64:null}}};
    },art);
    await page.route(/\/christmas\/(butter|blue|red)\.png/,async route=>{
      const id=new URL(route.request().url()).pathname.split('/').pop();
      requests[id]=(requests[id]||0)+1;
      if(mode==='bundled'||requests[id]===1)return route.abort('failed');
      return route.continue();
    });
    await page.goto(url);await page.locator('#intro-start').click();
    for(const f of christmasFrames){
      await page.locator('[data-frame="'+f.id+'"]').click();
      await page.waitForFunction(name=>!document.querySelector('#picker-start').disabled && document.querySelector('#picker-info').textContent===name+' 선택 완료',f.name);
      const pixels=await page.locator('#overlay').evaluate(async img=>{
        await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
        const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
        return [c.width,c.height,...[10,306,653,1000,1347].map(y=>ctx.getImageData(300,y,1,1).data[3])];
      });
      assert.deepEqual(pixels,[600,1776,255,0,0,0,0]);
      assert.equal(requests[f.id+'.png']||0,mode==='bundled'?0:2);
    }
    await page.close();
    console.log('PASS',mode,'for all three overlays and four transparent photo windows');
  }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
