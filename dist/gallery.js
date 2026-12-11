import {readAlbumId} from './gallery-link.mjs';
const status=document.getElementById('gallery-status'),grid=document.getElementById('gallery-photos');
let expiryTimer;
function clear(){grid.replaceChildren();status.textContent='앨범이 만료되었습니다.';}
try{
 const id=readAlbumId(location.hash.slice(1));
 let data;
 for(let i=0;;i++){
  const r=await fetch(`/api/gallery/albums/${id}`,{cache:'no-store'});data=await r.json();
  if(r.ok)break;
  if(r.status!==409)throw new Error(data.error);
  status.textContent='사진을 전송하고 있어요. 이 화면을 열어 두시면 전송 후 사진이 나타나요.';
  if(i>=60){status.textContent='전송이 아직 끝나지 않았어요. ';const retry=document.createElement('button');retry.textContent='다시 확인';retry.onclick=()=>location.reload();status.append(retry);break;}
  await new Promise(r=>setTimeout(r,2000));
 }
 if(data.expiresAt){
 status.textContent=`${new Date(data.expiresAt).toLocaleString('ko-KR')}까지 저장할 수 있어요.`;
 for(const i of (data.photoIndexes||[8,0,1,2,3,4,5,6,7])){
  const figure=document.createElement('figure'),img=document.createElement('img'),a=document.createElement('a');img.src=`/api/gallery/albums/${id}/${i}`;img.alt=i===8?'완성 사진':`${i+1}번 사진`;img.loading='lazy';a.href=img.src;a.download=`연세스튜디오-${i===8?'완성':i+1}.jpg`;a.textContent=i===8?'완성 사진 저장':`${i+1}번 사진 저장`;figure.append(img,a);grid.append(figure);
 }
 expiryTimer=setTimeout(clear,Math.max(0,data.expiresAt-Date.now()));
 document.addEventListener('visibilitychange',()=>{if(Date.now()>=data.expiresAt)clear();});
 }
}catch(e){status.textContent=e.message||'사진을 열지 못했어요.';}
