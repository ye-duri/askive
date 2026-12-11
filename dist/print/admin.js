// Operator-requested archive: preserve stored photos; hide receipts existing at this time.
const archivedThrough=Date.parse('2026-11-08T01:07:40Z');
import {receiptBook} from './receipt-numbers.mjs?v=20261108-daily';
const receipts=receiptBook(localStorage);
import {drawCalendar} from './calendar-layout.mjs?v=20261027-single';
const $=id=>document.getElementById(id);let loggedIn=false,printing=false,jobs=[],lastKey='';const settings=new Map();const hiddenKey='yonsei-hidden-print-jobs';let savedHidden=[];try{savedHidden=[...JSON.parse(localStorage.getItem(hiddenKey)||'[]'),...JSON.parse(sessionStorage.getItem(hiddenKey)||'[]')];}catch{}const hiddenJobs=new Set(savedHidden.filter(id=>typeof id==='string'&&/^[a-f0-9]{48}$/.test(id)));localStorage.setItem(hiddenKey,JSON.stringify([...hiddenJobs]));sessionStorage.removeItem(hiddenKey);let localToken='';
let session=0, printerRequest=null, jobRequest=null, manualRefreshAt=0;
const preferred=new URLSearchParams(location.hash.slice(1)).get('printerDevice');if(/^[a-f0-9]{48}$/.test(preferred||''))localStorage.setItem('yonsei-preferred-device',preferred);
const labels={waiting:'인쇄 대기',queued:'노트북으로 전달 중',uncertain:'인쇄 센터 확인 필요',printing:'출력 확인 필요',submitted:'인쇄 대기열 전송 완료',printed:'출력 완료'};
async function api(path,options={}){const response=await fetch('/api/gallery/'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});const data=await response.json();if(!response.ok){const error=new Error(data.error||'요청 실패');error.status=response.status;throw error;}return data;}
async function updatePrinters(){
 const currentSession=session;
 const {devices}=await api('printer-relay/devices',{signal:AbortSignal.timeout(12000)});
 if(currentSession!==session)return null;
 const saved=$('printer').value||localStorage.getItem('yonsei-relay-printer')||'';const options=[];
 for(const d of devices)for(const printer of d.printers){const value=d.id+'::'+printer.name;options.push(new Option(printer.name+(printer.usb?' · USB':'')+' · '+d.name,value));}
 const previous=$('printer').value,wasReady=!!localToken;const optionKey=JSON.stringify(options.map(o=>[o.value,o.text]));const changed=$('printer').dataset.key!==optionKey;if(changed){$('printer').replaceChildren(...options);$('printer').dataset.key=optionKey;}const own=localStorage.getItem('yonsei-preferred-device');if(options.some(o=>o.value===saved))$('printer').value=saved;else if(own&&options.some(o=>o.value.startsWith(own+'::')))$('printer').value=options.find(o=>o.value.startsWith(own+'::')).value;
 $('printer').disabled=!options.length;
 localToken=options.length?'cloud-ready':'';
 if(changed || previous!==$('printer').value || wasReady!==!!localToken){
  lastKey='';
  render();
  $('helper-status').textContent=printerStatus(devices);
 }
 return devices;
}
function printerStatus(devices){
 const count=$('printer').options.length;
 if(count)return '인쇄 도우미 연결됨 · 등록된 프린터 '+count+'개';
 return devices.length?'도우미에 등록된 프린터가 없습니다.':'응답한 인쇄 도우미가 없습니다.';
}
function connectHelper(){
 if(!loggedIn)return Promise.resolve(null);
 if(printerRequest)return printerRequest;
 const currentSession=session;
 printerRequest=updatePrinters().catch(error=>{
  if(currentSession!==session)return null;
  if(error.status===401){showLogin();return null;}
  localToken='';
  $('printer').replaceChildren();
  $('printer').disabled=true;
  delete $('printer').dataset.key;
  lastKey='';
  render();
  $('helper-status').textContent='프린터 목록을 확인하지 못했습니다. '+error.message;
  return null;
 }).finally(()=>{if(currentSession===session)printerRequest=null;});
 return printerRequest;
}
async function reconnectPrinters(){
 const button=$('helper-reconnect');
 if(!loggedIn||button.disabled)return;
 const currentSession=session;
 button.disabled=true;
 button.textContent='다시 연결 중…';
 $('helper-status').textContent='인쇄 도우미의 새 응답을 기다리고 있습니다.';
 try{
  const first=await connectHelper();
  if(!first || currentSession!==session)return;
  const initial=new Map(first.map(d=>[d.id,d.lastSeen]));
  const deadline=Date.now()+20000;
  let devices=first;
  while(Date.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,1500));
   if(currentSession!==session)return;
   devices=await connectHelper();
   if(!devices)return;
   const selected=$('printer').value.split('::')[0];
   const device=devices.find(d=>d.id===selected);
   if(device && (!initial.has(device.id)||device.lastSeen>initial.get(device.id))){
    $('helper-status').textContent='다시 연결 확인 · '+printerStatus(devices);
    return;
   }
  }
  $('helper-status').textContent=$('printer').value?'도우미의 새 응답을 기다리는 중입니다. 목록은 자동으로 갱신됩니다.':printerStatus(devices)+' Mac에서 인쇄 도우미와 프린터를 확인해 주세요.';
 }finally{
  if(currentSession===session){button.disabled=false;button.textContent='프린터 다시 연결';}
 }
}
function showLogin(){session++;manualRefreshAt=0;printerRequest=null;jobRequest=null;$('refresh').disabled=false;$('refresh').textContent='새로고침';$('helper-reconnect').disabled=false;$('helper-reconnect').textContent='프린터 다시 연결';localToken='';loggedIn=false;lastKey='';jobs=[];delete $('printer').dataset.key;$('printer').replaceChildren();$('printer').disabled=true;$('updated').textContent='';$('jobs').replaceChildren();document.body.classList.add('login-mode');$('dashboard').hidden=true;$('login-panel').hidden=false;}
async function state(id,value){await api(`web-print/${id}/state`,{method:'POST',body:JSON.stringify({state:value})});}
const scaleInput=$('scale');
const scaleKey='yonsei-print-default-scale';
const savedScale=Number(localStorage.getItem(scaleKey));
let defaultScale=Number.isInteger(savedScale)&&savedScale>=85&&savedScale<=100?savedScale:Number(scaleInput.defaultValue);
scaleInput.value=defaultScale;
scaleInput.onchange=()=>{
 if(!scaleInput.reportValidity()){scaleInput.value=defaultScale;return;}
 defaultScale=scaleInput.valueAsNumber;
 localStorage.setItem(scaleKey,String(defaultScale));
 for(const option of settings.values())option.scale=defaultScale;
 lastKey='';render();
};
function render(incremental=false){const key=JSON.stringify(jobs);if(key===lastKey)return;
 const reuse=new Map(incremental&&lastKey?[...$('jobs').querySelectorAll('article[data-id]')].map(el=>[el.dataset.id,el]):[]);
 lastKey=key;const cards=[];if(!jobs.length)$('jobs').replaceChildren();if(!jobs.length){const p=document.createElement('p');p.textContent='인쇄 접수된 사진이 없습니다. 아이패드에서 사진 인쇄를 누르면 여기에 표시됩니다.';$('jobs').append(p);return;}
for(const job of jobs){const signature=JSON.stringify(job),old=reuse.get(job.id);if(old?.dataset.signature===signature){cards.push(old);continue;}const paired=job.layout==='christmas-pair';let option=settings.get(job.id);if(!option){option={copies:1,scale:defaultScale,rotation:0,orientationReady:false,calendarColor:job.printTheme==='siwol'?'#BF4022':job.printTheme==='want'?'#74151B':'#000000',printTheme:job.printTheme||'default',qrUrl:job.qrUrl||''};settings.set(job.id,option);}option.qrUrl=job.qrUrl||'';if(paired){option.rotation=0;option.orientationReady=true;}const article=document.createElement('article');article.className='job '+(Number(receipts.number(job.id))%2?'job-odd':'job-even');article.dataset.id=job.id;article.dataset.signature=signature;const picture=document.createElement('div');picture.className='picture';const img=new Image();img.src=`/api/gallery/web-print/${job.id}/image`;img.alt=paired?'용지 한 장에 같은 네 컷 두 줄과 QR 두 개가 들어간 인쇄 미리보기':'완성 프레임 인쇄 미리보기';img.loading='lazy';const preview=document.createElement('canvas');preview.hidden=true;picture.append(img,preview);const title=document.createElement('h2');title.textContent=new Date(job.createdAt).toLocaleString('ko-KR');const meta=document.createElement('p');meta.className='meta';meta.textContent='사진 번호 '+job.id.slice(-6)+' · '+new Date(job.expiresAt).toLocaleString('ko-KR')+'까지';const status=document.createElement('p');status.className='state '+job.state;status.textContent=labels[job.state]||labels.waiting;const form=document.createElement('div');form.className='settings';
for(const [key,text,min,max] of [['copies',paired?'용지 매수':'매수',1,10],['scale','배율 %',85,100]]){const label=document.createElement('label');label.textContent=text;const input=document.createElement('input');input.type='number';input.min=min;input.max=max;input.step=1;input.value=option[key];input.setAttribute('aria-label',text);input.oninput=()=>{option[key]=Number(input.value);if(key==='scale'&&img.complete&&Number.isInteger(option.scale)&&option.scale>=85&&option.scale<=100)drawCalendar(preview,img,option.scale,option.rotation,option.calendarColor,option.printTheme,option.qrUrl);};label.append(input);form.append(label);}
if(!paired)form.append(calendarPalette(option.calendarColor,color=>{option.calendarColor=color;if(color==='#74151B')option.printTheme='want';else if(color==='#BF4022')option.printTheme='siwol';if(img.naturalWidth)drawCalendar(preview,img,option.scale,option.rotation,option.calendarColor,option.printTheme,option.qrUrl);}));
const actions=document.createElement('div');actions.className='actions';const print=document.createElement('button');print.className='primary print';print.textContent=['printed','submitted'].includes(job.state)?'다시 인쇄':'사진 인쇄';print.disabled=printing||!localToken||!$('printer').value||['queued','printing'].includes(job.state);print.onclick=()=>printJob(job,option,img,print);const turn=document.createElement('button');turn.className='rotate';function rotatePreview(){if(img.naturalWidth&&!option.orientationReady){option.rotation=img.naturalWidth>img.naturalHeight?90:0;option.orientationReady=true;}turn.textContent=option.rotation===90?'원본 방향으로':'90° 회전';if(!img.naturalWidth)return;turn.hidden=paired;img.hidden=true;preview.hidden=false;preview.setAttribute('role','img');preview.setAttribute('aria-label',img.alt);drawCalendar(preview,img,option.scale,option.rotation,option.calendarColor,option.printTheme,option.qrUrl);}img.onload=rotatePreview;img.onerror=()=>{$('status').textContent='사진을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.';};turn.onclick=()=>{option.rotation=option.rotation===90?0:90;rotatePreview();};rotatePreview();const done=document.createElement('button');done.className='complete';done.textContent='출력 완료';done.disabled=job.state==='printed';done.onclick=async()=>{done.disabled=true;try{await state(job.id,'printed');await refresh();}catch(e){$('status').textContent=e.message;done.disabled=false;}};const remove=document.createElement('button');remove.className='delete';remove.textContent='목록에서 삭제';remove.title='현재 브라우저 목록에서만 숨깁니다. 클라우드 사진은 삭제하지 않습니다.';remove.onclick=()=>{hiddenJobs.add(job.id);localStorage.setItem(hiddenKey,JSON.stringify([...hiddenJobs]));jobs=jobs.filter(j=>j.id!==job.id);lastKey='';updateCount();render();};const wait=document.createElement('button');wait.textContent='대기로 돌리기';wait.hidden=job.state==='waiting';wait.onclick=async()=>{try{await state(job.id,'waiting');await refresh();}catch(e){$('status').textContent=e.message;}};if(!paired)form.append(turn);actions.append(print,done,wait,remove);const receipt=document.createElement('p');receipt.className='receipt-number '+(Number(receipts.number(job.id))%2?'receipt-odd':'receipt-even');receipt.textContent='접수 '+receipts.number(job.id);const heading=document.createElement('div');heading.className='receipt-heading';heading.append(receipt,title);article.append(picture,heading,meta,status,form,actions);cards.push(article);}
 const grid=$('jobs');cards.forEach((el,i)=>{if(grid.children[i]!==el)grid.insertBefore(el,grid.children[i]||null);});while(grid.children.length>cards.length)grid.lastElementChild.remove();
}
function updateCount(){$('queue-count').title='누적 접수와 접수번호는 이 브라우저에 저장됩니다.';$('queue-count').textContent=`전체 ${jobs.length}장 · 대기 ${jobs.filter(j=>j.state!=='printed').length}장 · 누적 접수 ${receipts.total()}건`;}
function refresh(){
 if(!loggedIn)return Promise.resolve(false);
 if(jobRequest)return jobRequest;
 const currentSession=session;
 jobRequest=api('web-print',{signal:AbortSignal.timeout(12000)}).then(data=>{
  if(currentSession!==session)return false;
  const current=data.jobs.filter(j=>new Date(j.createdAt).getTime()>archivedThrough);
  receipts.assign(current);
  jobs=current.filter(j=>!hiddenJobs.has(j.id));
  updateCount();
  if(Date.now()-manualRefreshAt>8000)$('updated').textContent='갱신 '+new Date().toLocaleTimeString('ko-KR');
  render(true);
  return true;
 }).catch(error=>{
  if(currentSession===session){
   if(error.status===401)showLogin();
   $('status').textContent=error.message;
  }
  return false;
 }).finally(()=>{if(currentSession===session)jobRequest=null;});
 return jobRequest;
}
async function refreshDashboard(){
 const button=$('refresh');
 if(!loggedIn||button.disabled)return;
 const currentSession=session;
 button.disabled=true;
 button.textContent='갱신 중…';
 try{
  const [received,devices]=await Promise.all([refresh(),connectHelper()]);
  if(currentSession!==session)return;
  const result=received&&devices?'새로고침 완료':'새로고침 일부 실패';
  const count=received?'접수 '+jobs.length+'건':'접수 조회 실패';
  const printers=devices?'프린터 '+$('printer').options.length+'개':'프린터 조회 실패';
  manualRefreshAt=Date.now();
  $('updated').textContent=[result,count,printers,new Date().toLocaleTimeString('ko-KR')].join(' · ');
 }finally{
  if(currentSession===session){button.disabled=false;button.textContent='새로고침';}
 }
}
async function printJob(job,option,img,button){
 if(printing)return;if(!localToken||!$('printer').value){$('status').textContent='연결된 프린터를 먼저 선택해 주세요.';return;}
 if(!Number.isInteger(option.copies)||option.copies<1||option.copies>10||!Number.isInteger(option.scale)||option.scale<85||option.scale>100){$('status').textContent='매수는 1~10, 배율은 85~100 사이의 정수를 입력해 주세요.';return;}
 const [device,printer]=$('printer').value.split('::');printing=true;button.disabled=true;
 try{await api('printer-relay/submit',{method:'POST',body:JSON.stringify({album:job.id,device,printer,copies:option.copies,scale:option.scale,rotation:option.rotation,calendarColor:option.calendarColor,printTheme:option.printTheme})});$('status').textContent='노트북에 인쇄를 요청했습니다. 잠시 후 프린터로 전송됩니다.';}
 catch(e){$('status').textContent=e.message;}
 finally{printing=false;lastKey='';await refresh();}
}
$('login-form').onsubmit=async event=>{event.preventDefault();$('login-button').disabled=true;try{await api('print-login',{method:'POST',body:JSON.stringify({password:$('password').value})});$('password').value='';loggedIn=true;document.body.classList.remove('login-mode');$('login-panel').hidden=true;$('dashboard').hidden=false;$('status').textContent='로그인되었습니다.';void connectHelper();await refresh();}catch(e){$('status').textContent=e.message;}finally{$('login-button').disabled=false;}};
$('logout').onclick=async()=>{if(printing)return;try{await api('print-logout',{method:'POST'});showLogin();$('print-sheet').replaceChildren();$('status').textContent='로그아웃되었습니다.';}catch(e){$('status').textContent=e.message;}};
$('refresh').onclick=refreshDashboard;
(async()=>{try{const config=await api('config');if(config.printAuthorized){loggedIn=true;document.body.classList.remove('login-mode');$('login-panel').hidden=true;$('dashboard').hidden=false;void connectHelper();await refresh();}}catch(e){$('status').textContent=e.message;}})();setInterval(()=>{if(loggedIn)void connectHelper();},5000);
setInterval(()=>{if(loggedIn&&!printing&&!document.hidden)void refresh();},1000);
document.addEventListener('visibilitychange',()=>{if(loggedIn&&!printing&&!document.hidden)void refresh();});

$('helper-reconnect').onclick=reconnectPrinters;$('printer').onchange=()=>{localStorage.setItem('yonsei-relay-printer',$('printer').value);localStorage.setItem('yonsei-preferred-device',$('printer').value.split('::')[0]);lastKey='';void refresh();};
function calendarPalette(value,onChange){
 const group=document.createElement('div');group.className='calendar-palette';group.hidden=true;group.setAttribute('role','group');group.setAttribute('aria-label','달력 색상');
 const labelText=document.createElement('span');labelText.className='calendar-label';labelText.textContent='달력 색상';group.append(labelText);
 const dropdown=document.createElement('details');dropdown.className='calendar-dropdown';group.append(dropdown);
 const summary=document.createElement('summary');summary.setAttribute('aria-label','달력 색상 선택');
 const current=document.createElement('span');current.className='color-swatch';current.setAttribute('aria-hidden','true');
 const currentName=document.createElement('span');summary.append(current,currentName);dropdown.append(summary);
 const choices=document.createElement('div');choices.className='calendar-colors';dropdown.append(choices);
 for(const [color,name] of [['#74151B','WANT'],['#BF4022','시월장'],['#794D32','가을 갈색'],['#166B9A','파랑'],['#38664B','초록'],['#765383','보라'],['#A44F66','로즈'],['#000000','검정']]){
  const button=document.createElement('button');button.type='button';button.className='calendar-color';button.dataset.color=color;button.setAttribute('aria-label',name);button.setAttribute('aria-pressed',String(color===value));
  const swatch=document.createElement('span');swatch.className='color-swatch';swatch.style.backgroundColor=color;swatch.setAttribute('aria-hidden','true');swatch.textContent='✓';
  const label=document.createElement('span');label.textContent=name;button.append(swatch,label);
  if(color===value){current.style.backgroundColor=color;currentName.textContent=name;}
  button.onclick=()=>{for(const item of choices.children)item.setAttribute('aria-pressed',String(item===button));current.style.backgroundColor=color;currentName.textContent=name;dropdown.open=false;summary.focus();onChange(color);};choices.append(button);
 }
 dropdown.onkeydown=event=>{if(event.key==='Escape'){dropdown.open=false;summary.focus();event.preventDefault();}};
 dropdown.ontoggle=()=>{if(dropdown.open)for(const other of document.querySelectorAll('.calendar-dropdown[open]'))if(other!==dropdown)other.open=false;};
 return group;
}
document.addEventListener('click',event=>{for(const dropdown of document.querySelectorAll('.calendar-dropdown[open]'))if(!dropdown.contains(event.target))dropdown.open=false;});
