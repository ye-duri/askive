import {dashboardJobs,dashboardMetadata} from './dashboard-jobs.mjs';
import {printPhotoKey, printOverlayUrl, isChristmasPair} from './print-photo.mjs';
import {printerRelay} from './printer-relay.mjs';
// Shared Node / Cloudflare API. Objects are private; only opaque album links can read them.
const TTL=86400000, MAX=12*1024*1024;
const enc=new TextEncoder();
const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(24)));
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;let v=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)v|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return v===0;};
async function sign(s,key){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(s))));}
const printLoginSalt='b7613fc65b4d2c3bc7d0b024dc207714',printLoginHash='a07eb5e72dbaf1963464f9cf06b17d663def9af6f38f3e98d2a1503d2e4bc004';
const loginAttempts=new Map();
const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const reply=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json',...extra}});
async function limitedBody(req,max=MAX){const reader=req.body?.getReader();if(!reader)return new Uint8Array();const parts=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw new Error('SIZE');}parts.push(value);}const b=new Uint8Array(total);let i=0;for(const p of parts){b.set(p,i);i+=p.length;}return b;}
async function authorized(req,key,name='ys_kiosk'){const value=req.headers.get('cookie')?.match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)'))?.[1]||'';const [exp,signature]=value.split('.');return /^\d+$/.test(exp||'')&&Number(exp)>Date.now()&&Number(exp)<=Date.now()+TTL&&equal(signature,await sign(exp,key));}
async function captureSession(req,key){
 const value=req.headers.get('cookie')?.match(/(?:^|;\s*)ys_capture=([^;]+)/)?.[1]||'';const [exp,nonce,signature]=value.split('.');
 return /^\d+$/.test(exp||'')&&/^[a-f0-9]{48}$/.test(nonce||'')&&Number(exp)>Date.now()&&Number(exp)<=Date.now()+TTL&&equal(signature,await sign('capture:'+exp+':'+nonce,key))?nonce:null;
}
const sheetInfo=(bucket,id)=>bucket.head?bucket.head(id+'/9'):bucket.get(id+'/9');
export async function deleteAlbum(bucket,id){await bucket.delete([`${id}/meta`,`${id}/final-ready`,`${id}/originals-ready`,...Array.from({length:10},(_,i)=>`${id}/${i}`)]);}
export async function cleanup(bucket,now=Date.now()){
 let cursor;do{const page=await bucket.list({limit:1000,cursor,include:['customMetadata']});const dead=page.objects.filter(o=>Number(o.customMetadata?.expiresAt)<=now).map(o=>o.key);if(dead.length)await bucket.delete(dead);cursor=page.truncated?page.cursor:undefined;}while(cursor);
}
export async function gallery(req,env){
 const url=new URL(req.url),path=url.pathname;
 const configured=env.CLEANUP_ENABLED==='1'&&!!env.PHOTOS&&typeof env.KIOSK_SECRET==='string'&&env.KIOSK_SECRET.length>=32;
 if(path==='/api/gallery/config'){
  let lastCleanupAt=null;
  if(env.CLEANUP_HEALTH==='1'&&env.PHOTOS){try{const health=await env.PHOTOS.get('_system/cleanup-health');if(health)lastCleanupAt=JSON.parse(await health.text()).lastSuccessAt;}catch{}}
  return reply({configured,authorized:configured&&await authorized(req,env.KIOSK_SECRET),captureAuthorized:configured&&!!await captureSession(req,env.KIOSK_SECRET),printAuthorized:configured&&await authorized(req,env.KIOSK_SECRET,'ys_print'),retentionHours:24,lastCleanupAt});
 }
 if(!configured)return reply({error:'QR 저장소 연결 전입니다.'},503);
 const printBridge=path.startsWith('/api/gallery/print-jobs')&&!req.headers.get('origin')&&equal(req.headers.get('authorization'), 'Bearer '+env.KIOSK_SECRET);
 if(!['GET','HEAD'].includes(req.method)&&req.headers.get('origin')!==url.origin&&!printBridge&&!(path==='/api/gallery/print-ticket/verify'&&!req.headers.get('origin'))&&!(path.startsWith('/api/gallery/printer-relay/')&&!req.headers.get('origin')))return reply({error:'허용되지 않은 요청입니다.'},403);
 try{
  if(path==='/api/gallery/capture/start'&&req.method==='POST'){
   const existing=await captureSession(req,env.KIOSK_SECRET);
   const exp=String(Date.now()+TTL),nonce=existing||random(),signature=await sign('capture:'+exp+':'+nonce,env.KIOSK_SECRET);return reply({ok:true},200,{'Set-Cookie':`ys_capture=${exp}.${nonce}.${signature}; HttpOnly; SameSite=Strict; Path=/api/gallery; Max-Age=86400${url.protocol==='https:'?'; Secure':''}`});
  }
  if(path.startsWith('/api/gallery/printer-relay/'))return printerRelay(req,env,{loggedIn:await authorized(req,env.KIOSK_SECRET,'ys_print'),verifyPassword:async p=>typeof p==='string'&&equal(hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(printLoginSalt+':'+p)))),printLoginHash)});
  if(path==='/api/gallery/print-ticket'&&req.method==='GET'){
   if(!await authorized(req,env.KIOSK_SECRET,'ys_print'))return reply({error:'인쇄관리 로그인이 필요합니다.'},401);
   const exp=String(Date.now()+8*3600000),nonce=random(),signature=await sign('print-dashboard:'+exp+':'+nonce,env.KIOSK_SECRET);return reply({ticket:exp+'.'+nonce+'.'+signature});
  }
  if(path==='/api/gallery/print-ticket/verify'&&req.method==='POST'){
   const {ticket}=JSON.parse(new TextDecoder().decode(await limitedBody(req,1024)));const [exp,nonce,signature]=typeof ticket==='string'&&/^\d+\.[a-f0-9]{48}\.[a-f0-9]{64}$/.test(ticket)?ticket.split('.'):[];
   if(!/^\d+$/.test(exp||'')||!/^([a-f0-9]{48})$/.test(nonce||'')||Number(exp)<=Date.now()||Number(exp)>Date.now()+8*3600000||!equal(signature,await sign('print-dashboard:'+exp+':'+nonce,env.KIOSK_SECRET)))return reply({error:'인쇄 연결 인증이 만료되었습니다.'},401);
   return reply({ok:true});
  }
  if(path==='/api/gallery/print-login'&&req.method==='POST'){
   const ip=req.headers.get('cf-connecting-ip')||'local';const now=Date.now();for(const [key,value] of loginAttempts)if(now-value.started>=300000)loginAttempts.delete(key);
   const attempts=loginAttempts.get(ip)||{started:now,count:0};if(attempts.count>=8)return reply({error:'잠시 후 다시 로그인해 주세요.'},429);
   const data=JSON.parse(new TextDecoder().decode(await limitedBody(req,1024)));const password=typeof data.password==='string'?data.password:'';
   const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(printLoginSalt+':'+password))));
   if(!equal(digest,printLoginHash)){attempts.count++;loginAttempts.set(ip,attempts);return reply({error:'비밀번호를 확인해 주세요.'},403);}loginAttempts.delete(ip);
   const exp=String(now+8*3600000),cookie=`ys_print=${exp}.${await sign(exp,env.KIOSK_SECRET)}; HttpOnly; SameSite=Strict; Path=/api/gallery; Max-Age=28800${url.protocol==='https:'?'; Secure':''}`;
   return reply({ok:true},200,{'Set-Cookie':cookie});
  }
  if(path==='/api/gallery/print-logout'&&req.method==='POST')return reply({ok:true},200,{'Set-Cookie':`ys_print=; HttpOnly; SameSite=Strict; Path=/api/gallery; Max-Age=0${url.protocol==='https:'?'; Secure':''}`});
  if(path==='/api/gallery/logout'&&req.method==='POST')return reply({ok:true},200,{'Set-Cookie':`ys_kiosk=; HttpOnly; SameSite=Strict; Path=/api/gallery; Max-Age=0${url.protocol==='https:'?'; Secure':''}`});
  if(path==='/api/gallery/unlock'&&req.method==='POST'){
   const data=JSON.parse(new TextDecoder().decode(await limitedBody(req,1024)));if(!equal(data.code,env.KIOSK_SECRET))return reply({error:'운영 코드를 확인해 주세요.'},403);
   const exp=String(Date.now()+TTL),cookie=`ys_kiosk=${exp}.${await sign(exp,env.KIOSK_SECRET)}; HttpOnly; SameSite=Strict; Path=/api/gallery; Max-Age=86400${url.protocol==='https:'?'; Secure':''}`;
   return reply({ok:true},200,{'Set-Cookie':cookie});
  }
  const admin=printBridge||await authorized(req,env.KIOSK_SECRET);
  const capture=await captureSession(req,env.KIOSK_SECRET);
  const shared=path.match(/^\/api\/gallery\/web-print(?:\/([a-f0-9]{48})\/(image|state))?$/);
  if(shared){
   if(!await authorized(req,env.KIOSK_SECRET,'ys_print'))return reply({error:'인쇄관리 로그인이 필요합니다.'},401);
   const [,id,action]=shared;
   if(!id&&req.method==='GET'){
    return reply({jobs:await dashboardJobs(env.PHOTOS,req.url)});
   }
   if(!id)return reply({error:'지원하지 않는 요청입니다.'},405);
   const key=id+'/meta',o=await env.PHOTOS.get(key);if(!o)return reply({error:'사진이 없습니다.'},404);const m=JSON.parse(await o.text());if(!m.printRequested||!m.ready||m.expiresAt<=Date.now())return reply({error:'사진이 없거나 만료됐습니다.'},404);
   if(action==='image'&&req.method==='GET'){const image=await env.PHOTOS.get(printPhotoKey(id,m));if(!image)return reply({error:'사진이 없습니다.'},404);return new Response(image.body,{headers:{...headers,'Content-Type':image.httpMetadata.contentType}});}
   if(action==='state'&&req.method==='POST'){
    const input=JSON.parse(new TextDecoder().decode(await limitedBody(req,1024)));if(!['waiting','printing','submitted','printed'].includes(input.state))return reply({error:'출력 상태를 확인해 주세요.'},400);
    if(input.state==='printing'&&m.webPrintState==='printing'&&m.printingUntil>Date.now())return reply({error:'다른 창에서 인쇄 중입니다. 완료 상태를 확인해 주세요.'},409);
    const next={...m,webPrintState:input.state,printingUntil:input.state==='printing'?Date.now()+120000:0,...(input.state==='printed'?{lastPrintedAt:Date.now()}:{})};
    const result=await env.PHOTOS.put(key,JSON.stringify(next),{onlyIf:{etagMatches:o.etag},customMetadata:dashboardMetadata(id,next,req.url)});if(!result)return reply({error:'출력 상태가 바뀌었습니다. 새로고침해 주세요.'},409);return reply({ok:true});
   }
   return reply({error:'지원하지 않는 요청입니다.'},405);
  }

  if(path.startsWith('/api/gallery/print-jobs')){
   if(!admin)return reply({error:'인쇄 운영 코드가 필요합니다.'},401);
   const client=req.headers.get('x-print-client');if(!/^[a-f0-9]{48}$/.test(client||''))return reply({error:'인쇄 도우미 식별자가 필요합니다.'},400);
   if(path==='/api/gallery/print-jobs'&&req.method==='GET'){
    const jobs=[];let cursor;do{const page=await env.PHOTOS.list({limit:1000,cursor});for(const obj of page.objects){if(!/^[a-f0-9]{48}\/meta$/.test(obj.key))continue;const o=await env.PHOTOS.get(obj.key);if(!o)continue;const m=JSON.parse(await o.text());if(m.printRequested&&m.ready&&m.expiresAt>Date.now()&&!m.printReceived&&(!m.printClient||m.printClient===client))jobs.push({id:obj.key.split('/')[0],createdAt:m.createdAt||m.consentedAt,printTheme:m.printTheme||'default',qrUrl:printOverlayUrl(obj.key.split('/')[0],m,req.url),expiresAt:m.expiresAt});}cursor=page.truncated?page.cursor:undefined;}while(cursor);return reply({jobs:jobs.sort((a,b)=>a.createdAt-b.createdAt).slice(0,100)});
   }
   const pm=path.match(/^\/api\/gallery\/print-jobs\/([a-f0-9]{48})\/(claim|image|received)$/);if(!pm)return reply({error:'없는 인쇄 경로입니다.'},404);
   const [,id,action]=pm,key=id+'/meta',o=await env.PHOTOS.get(key);if(!o)return reply({error:'사진이 없습니다.'},404);const m=JSON.parse(await o.text());if(!m.ready||!m.printRequested||m.expiresAt<=Date.now())return reply({error:'인쇄 사진이 준비되지 않았거나 만료됐습니다.'},409);
   if(action==='claim'&&req.method==='POST'){
    if(m.printClient&&m.printClient!==client)return reply({error:'다른 인쇄대에서 받은 사진입니다.'},409);
    if(!m.printClient){const saved=await env.PHOTOS.put(key,JSON.stringify({...m,printClient:client}),{onlyIf:{etagMatches:o.etag},customMetadata:{expiresAt:String(m.expiresAt)}});if(!saved)return reply({error:'다른 인쇄대에서 접수 중입니다.'},409);}return reply({ok:true});
   }
   if(m.printClient!==client)return reply({error:'이 인쇄대에 배정되지 않은 사진입니다.'},403);
   if(action==='image'&&req.method==='GET'){const image=await env.PHOTOS.get(printPhotoKey(id,m));if(!image)return reply({error:'인쇄 사진이 없습니다.'},404);return new Response(image.body,{headers:{...headers,'Content-Type':image.httpMetadata.contentType}});}
   if(action==='received'&&req.method==='POST'){await env.PHOTOS.put(key,JSON.stringify({...m,printReceived:true}),{customMetadata:{expiresAt:String(m.expiresAt)}});return reply({ok:true});}
   return reply({error:'지원하지 않는 요청입니다.'},405);
  }

  if(path==='/api/gallery/albums'&&req.method==='POST'){
   if(!admin&&!capture)return reply({error:'행사 기기 연결이 필요합니다.'},401);
   const consent=JSON.parse(new TextDecoder().decode(await limitedBody(req,1024))||'{}');
   if(!(consent.printOnly===true&&consent.consent===false)&&!(consent.consent===true&&['2026-09-26-qr-v1','2026-11-22-time-capsule-qr','2026-12-09-christmas-qr'].includes(consent.policyVersion)))return reply({error:'QR 사진 보관에 동의해 주세요.'},400);
   const stable=consent.reservationKey!==undefined;
   if(stable&&(!capture||consent.finalFirst!==true||consent.policyVersion!=='2026-12-09-christmas-qr'||consent.consent!==true||consent.captureCount!==6||typeof consent.reservationKey!=='string'||!/^[a-f0-9]{32}$/.test(consent.reservationKey)))return reply({error:'사진함 예약 정보를 확인해 주세요.'},400);
   const id=stable?(await sign('reserve:'+capture+':'+consent.reservationKey,env.KIOSK_SECRET)).slice(0,48):random(),expiresAt=Date.now()+TTL;
   const sheetFirst=stable&&consent.sheetFirst===true;
   const stored=await env.PHOTOS.put(`${id}/meta`,JSON.stringify({expiresAt,sheetFirst,finalFirst:consent.finalFirst===true&&consent.consent===true&&consent.captureCount===6&&consent.policyVersion==='2026-12-09-christmas-qr',captureCount:consent.captureCount===6?6:8,printTheme:['siwol','want'].includes(consent.printTheme)?consent.printTheme:'default',captureOwner:capture,ready:false,consent:consent.consent===true,policyVersion:consent.policyVersion,consentedAt:Date.now(),createdAt:Date.now()}),{...(stable?{onlyIf:new Headers({'If-None-Match':'*'})}:{}),customMetadata:{expiresAt:String(expiresAt),dashboard:'-'}});
   if(stable&&!stored){
    const existing=await env.PHOTOS.get(id+'/meta');if(!existing)return reply({error:'사진함 예약을 다시 확인하고 있어요.'},503);
    const previous=JSON.parse(await existing.text());
    if(previous.captureOwner!==capture)return reply({error:'사진함 소유 기기가 다릅니다.'},403);
    if(previous.expiresAt<=Date.now())return reply({error:'사진함 이용 시간이 지났어요.'},410);
    return reply({id,expiresAt:previous.expiresAt,...(previous.sheetFirst?{sheetFirst:true}:{})});
   }
   return reply({id,expiresAt,...(sheetFirst?{sheetFirst:true}:{})},201);
  }
  const m=path.match(/^\/api\/gallery\/albums\/([a-f0-9]{48})(?:\/([0-9]|qr|print))?$/);
  if(!m)return reply({error:'없는 경로입니다.'},404);
  const [,id,index]=m,metaObject=await env.PHOTOS.get(`${id}/meta`);
  if(!metaObject)return reply({error:'만료되었거나 삭제된 앨범입니다.'},404);
  const meta=JSON.parse(await metaObject.text());
  const owner=admin||!!(capture&&meta.captureOwner===capture);
  if(Date.now()>=meta.expiresAt){await deleteAlbum(env.PHOTOS,id);return reply({error:'24시간이 지나 만료되었습니다.'},410);}
  if(req.method==='DELETE'&&!index){if(!owner)return reply({error:'행사 기기 연결이 필요합니다.'},401);await deleteAlbum(env.PHOTOS,id);return reply({ok:true});}
  if(index==='print'&&req.method==='POST'){
   if(!owner)return reply({error:'행사 기기 연결이 필요합니다.'},401);
   if(meta.printRequested)return reply({ok:true});
   if(meta.sheetFirst?!await sheetInfo(env.PHOTOS,id):meta.finalFirst?!await env.PHOTOS.get(id+'/final-ready'):!meta.ready)return reply({error:'인쇄용 완성본이 아직 준비되지 않았습니다.'},409);
   // In final-first albums this metadata is only used for print administration.
   const next={...meta,printRequested:true,...(meta.finalFirst?{ready:true,hasPrintFile:true,printQrEmbedded:true}:{})};
   const saved=await env.PHOTOS.put(id+'/meta',JSON.stringify(next),{onlyIf:{etagMatches:metaObject.etag},customMetadata:dashboardMetadata(id,next,req.url)});
   return saved===null?reply({error:'접수 상태가 변경됐어요.'},409):reply({ok:true});
  }
  if(index==='qr'&&req.method==='POST'){if(meta.finalFirst)return reply({error:'지원하지 않는 요청입니다.'},405);if(!owner)return reply({error:'행사 기기 연결이 필요합니다.'},401);const d=JSON.parse(new TextDecoder().decode(await limitedBody(req,1024)));if(d.consent!==true||d.policyVersion!=='2026-09-26-qr-v1')return reply({error:'QR 사진 보관 동의가 필요합니다.'},400);await env.PHOTOS.put(`${id}/meta`,JSON.stringify({...meta,consent:true,policyVersion:d.policyVersion,consentedAt:Date.now(),ready:false}),{customMetadata:{expiresAt:String(meta.expiresAt)}});return reply({ok:true});}
  if(req.method==='PUT'&&index===undefined){
   if(!owner)return reply({error:'행사 기기 연결이 필요합니다.'},401);
   const part=req.headers.get('X-Yonsei-Upload-Part')||'all';
   if(!(meta.sheetFirst?['sheet','originals']:['all','originals','finish']).includes(part))return reply({error:'저장 단계를 확인해 주세요.'},400);
   let finalBytes=0;
   if(meta.finalFirst){
    if(part==='all')return reply({error:'저장 단계를 확인해 주세요.'},400);
    const marker=part==='finish'?'final-ready':'originals-ready';
    if(part!=='sheet'&&await env.PHOTOS.get(id+'/'+marker))return reply({ok:true});
    if(part==='originals'){
     const final=meta.sheetFirst?await sheetInfo(env.PHOTOS,id):await env.PHOTOS.get(id+'/final-ready');
     if(!final)return reply({error:'완성본을 먼저 저장해 주세요.'},409);
     finalBytes=meta.sheetFirst?Number(final.size??final.customMetadata.sheetBytes):Number(await final.text());
    }
   }else if(part!=='all'){
    if(!meta.consent||meta.captureCount!==6||meta.policyVersion!=='2026-12-09-christmas-qr')return reply({error:'성탄 사진함이 필요합니다.'},400);
    if(meta.originalBytes>0&&(part==='originals'||(part==='finish'&&meta.ready&&meta.printQrEmbedded)))return reply({ok:true});
    if(meta.ready||part==='finish'&&!meta.originalBytes)return reply({error:'촬영 원본을 먼저 저장해 주세요.'},409);
   }
   const body=await limitedBody(req);let form;try{form=await new Response(body,{headers:{'Content-Type':req.headers.get('content-type')||''}}).formData();}catch{return reply({error:'전송 형식을 확인해 주세요.'},400);}
   const printQrEmbedded=req.headers.get('X-Yonsei-Print-QR')==='embedded';
   if(printQrEmbedded&&(!meta.consent||!form.has('9')))return reply({error:'QR이 포함된 인쇄 사진이 필요합니다.'},400);
   if((part==='finish'||part==='sheet')&&!printQrEmbedded)return reply({error:'QR이 포함된 인쇄 사진이 필요합니다.'},400);
   const indexes=part==='sheet'?[9]:part==='originals'?(meta.sheetFirst?[0,1,2,3,4,5,8]:[0,1,2,3,4,5]):part==='finish'?[8]:meta.consent?[...Array.from({length:meta.captureCount===6?6:8},(_,i)=>i),8]:[8];if(part!=='originals'&&part!=='sheet'&&form.has('9'))indexes.push(9);
   if([...form.keys()].length!==indexes.length||indexes.some(i=>!form.has(String(i))))return reply({error:'선택한 저장 방식과 사진 수가 맞지 않습니다.'},400);
   const files=[];
   for(const i of indexes){
    const file=form.get(String(i));if(!file||typeof file.arrayBuffer!=='function'||file.size>3*1024*1024||!['image/jpeg','image/png'].includes(file.type))return reply({error:'사진 형식이나 크기가 올바르지 않습니다.'},400);
    const bytes=new Uint8Array(await file.arrayBuffer());const png=[137,80,78,71,13,10,26,10].every((n,j)=>bytes[j]===n);const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if((file.type==='image/png'&&!png)||(file.type==='image/jpeg'&&!jpeg))return reply({error:'사진 파일을 확인해 주세요.'},400);files.push({index:i,bytes,type:file.type});
   }
   // Validate all files before any write. Hide partial updates until all writes succeed.
   const imageBytes=files.reduce((sum,f)=>sum+f.bytes.byteLength,0);
   if((meta.finalFirst&&finalBytes+imageBytes>MAX)||(!meta.finalFirst&&part==='finish'&&imageBytes+meta.originalBytes>MAX))return reply({error:'사진 용량이 너무 큽니다.'},413);
   if(part==='sheet'){
    const f=files[0];
    await env.PHOTOS.put(id+'/9',f.bytes,{onlyIf:new Headers({'If-None-Match':'*'}),httpMetadata:{contentType:f.type},customMetadata:{expiresAt:String(meta.expiresAt),sheetBytes:String(imageBytes)}});
    return reply({ok:true,expiresAt:meta.expiresAt});
   }
   if(part==='all')await env.PHOTOS.put(`${id}/meta`,JSON.stringify({...meta,ready:false}),{customMetadata:{expiresAt:String(meta.expiresAt)}});
   // Bound concurrent R2 writes; settle every in-flight write before a retry can start.
   for(let i=0;i<files.length;i+=3){
    const batch=await Promise.allSettled(files.slice(i,i+3).map(f=>env.PHOTOS.put(`${id}/${f.index}`,f.bytes,{httpMetadata:{contentType:f.type},customMetadata:{expiresAt:String(meta.expiresAt)}})));
    const failed=batch.find(r=>r.status==='rejected');if(failed)throw failed.reason;
   }
   if(meta.finalFirst){
    await env.PHOTOS.put(id+'/'+(part==='finish'?'final-ready':'originals-ready'),String(imageBytes),{customMetadata:{expiresAt:String(meta.expiresAt)}});
    return reply({ok:true,expiresAt:meta.expiresAt});
   }
   const updated=part==='originals'?{...meta,ready:false,originalBytes:imageBytes}:{...meta,ready:true,printRequested:meta.printRequested===true,hasPrintFile:form.has('9'),printQrEmbedded};
   const stored=await env.PHOTOS.put(`${id}/meta`,JSON.stringify(updated),{...(part!=='all'?{onlyIf:{etagMatches:metaObject.etag}}:{}),customMetadata:{expiresAt:String(meta.expiresAt)}});
   if(part!=='all'&&stored===null)return reply({error:'사진함 상태가 변경됐어요. 다시 시도해 주세요.'},409);
   return reply({ok:true,expiresAt:meta.expiresAt});
  }
  if(req.method!=='GET')return reply({error:'지원하지 않는 요청입니다.'},405);
  if(meta.consent!==true||index==='9')return reply({error:'공개 앨범이 아닙니다.'},403);
  if(meta.finalFirst?!await env.PHOTOS.get(id+'/originals-ready'):!meta.ready)return reply({error:'사진을 준비하고 있습니다.'},409);
  if(index===undefined)return reply({expiresAt:meta.expiresAt,count:(meta.captureCount===6?6:8)+1,photoIndexes:[8,...Array.from({length:meta.captureCount===6?6:8},(_,i)=>i)]});
  const obj=await env.PHOTOS.get(`${id}/${index}`);if(!obj)return reply({error:'사진이 없습니다.'},404);
  return new Response(obj.body,{headers:{...headers,'Content-Type':obj.httpMetadata.contentType,'Content-Disposition':`inline; filename="yonsei-${index}.${obj.httpMetadata.contentType==='image/png'?'png':'jpg'}"`}});
 }catch(e){
  if(e.message==='SIZE')return reply({error:'사진 용량이 너무 큽니다.'},413);
  if(e instanceof SyntaxError)return reply({error:'요청 형식을 확인해 주세요.'},400);
  return reply({error:'저장소가 일시적으로 응답하지 않아요.'},503,{'Retry-After':'2'});
 }
}
