import {printOverlayUrl,isChristmasPair} from './print-photo.mjs';

function row(id,m,url){
 return {id,createdAt:m.createdAt||m.consentedAt,layout:isChristmasPair(m)?'christmas-pair':'standard',
  printTheme:m.printTheme||'default',qrUrl:printOverlayUrl(id,m,url),expiresAt:m.expiresAt,state:m.webPrintState||'waiting',lastPrintedAt:m.lastPrintedAt||null};
}
// On the authoritative meta object, not a second queue that could fall out of sync.
export function dashboardMetadata(id,m,url){
 return {expiresAt:String(m.expiresAt),dashboard:m.printRequested&&m.ready?JSON.stringify(row(id,m,url)):'-'};
}
// Warm workers can reuse a legacy row only while the object version is unchanged.
const legacyRows=new Map();
export async function dashboardJobs(bucket,url){
 const jobs=[],origin=new URL(url).origin;let cursor;
 do{
  const page=await bucket.list({limit:1000,cursor,include:['customMetadata']});const old=[];
  for(const obj of page.objects){
   if(!/^[a-f0-9]{48}\/meta$/.test(obj.key)||Number(obj.customMetadata?.expiresAt)<=Date.now())continue;
   const summary=obj.customMetadata?.dashboard;
   if(summary==='-')continue;
   if(summary){jobs.push(JSON.parse(summary));continue;}
   const token=obj.etag&&origin+'/'+obj.key+'@'+obj.etag;
   if(token&&legacyRows.has(token)){const known=legacyRows.get(token);if(known&&known.expiresAt>Date.now())jobs.push(known);}
   else old.push({key:obj.key,token});
  }
  // Legacy records and older helpers can write metadata without a summary.
  for(let i=0;i<old.length;i+=6)await Promise.all(old.slice(i,i+6).map(async ({key,token})=>{
   const o=await bucket.get(key);if(!o)return;
   const m=JSON.parse(await o.text()),entry=m.printRequested&&m.ready&&m.expiresAt>Date.now()?row(key.split('/')[0],m,url):null;
   if(entry)jobs.push(entry);
   if(token&&token.endsWith('@'+o.etag)){
    if(legacyRows.size>=512)legacyRows.delete(legacyRows.keys().next().value);
    legacyRows.set(token,entry);
   }
  }));
  cursor=page.truncated?page.cursor:undefined;
 }while(cursor);
 return jobs.sort((a,b)=>b.createdAt-a.createdAt);
}
