import {createApp} from '../server.mjs';
import {chromium} from 'playwright';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHmac,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const root=await mkdtemp(join(tmpdir(),'print-first-')),secret=randomBytes(32).toString('hex');
const server=createApp({GALLERY_DIR:root,KIOSK_SECRET:secret});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({channel:'chrome'});const ctx=await browser.newContext(),operator=await ctx.newPage();
 const exp=String(Date.now()+60000);await ctx.addCookies([{name:'ys_print',value:exp+'.'+createHmac('sha256',secret).update(exp).digest('hex'),url:origin}]);
 await operator.goto(origin+'/print/');await operator.getByText('인쇄 접수된 사진이 없습니다.',{exact:false}).waitFor();
 const guest=await browser.newContext(),req=guest.request,api=origin+'/api/gallery',headers={Origin:origin};
 assert((await req.post(api+'/capture/start',{headers})).ok());
 const jpeg=Buffer.from(await operator.evaluate(()=>{const c=document.createElement('canvas');return c.toDataURL('image/jpeg').split(',')[1]}),'base64');
 for(let i=0;i<2;i++){
  const album=await (await req.post(api+'/albums',{headers,data:{reservationKey:randomBytes(16).toString('hex'),finalFirst:true,sheetFirst:true,consent:true,captureCount:6,policyVersion:'2026-12-09-christmas-qr'}})).json();
  assert.equal(album.sheetFirst,true);const url=api+'/albums/'+album.id;
  assert.equal((await req.post(url+'/print',{headers})).status(),409);
  const upload=()=>req.put(url,{headers:{...headers,'X-Yonsei-Upload-Part':'sheet','X-Yonsei-Print-QR':'embedded'},multipart:{9:{name:'sheet.jpg',mimeType:'image/jpeg',buffer:jpeg}}});
  assert((await upload()).ok());assert((await upload()).ok());
  assert.equal((await ctx.request.get(api+'/web-print/'+album.id+'/image')).status(),404);
  const t=performance.now();assert((await req.post(url+'/print',{headers})).ok());
  const card=operator.locator('article[data-id="'+album.id+'"]');await card.waitFor();
  console.log('Local operator card visible after tap/request:',Math.round(performance.now()-t),'ms; no gallery strip or originals uploaded.');
  const res=await ctx.request.get(api+'/web-print/'+album.id+'/image');assert(res.ok());assert((await res.body()).equals(jpeg));
  assert.equal((await req.get(url)).status(),409);
  if(!i)await card.evaluate(e=>{window.firstCard=e});else assert(await operator.evaluate(()=>window.firstCard.isConnected),'Do not rebuild existing previews on a new receipt');
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});}
