// Operator-requested archive: preserve stored photos; hide receipts existing at this time.
const archivedThrough=Date.parse('2026-11-08T01:07:40Z');
import {receiptBook} from './receipt-numbers.mjs?v=20261108-daily';
const receipts=receiptBook(localStorage);
import {drawCalendar} from './calendar-layout.mjs?v=20261027-single';
const $=id=>document.getElementById(id);let loggedIn=false,refreshing=false,printing=false,jobs=[],lastKey='';const settings=new Map();const hiddenKey='yonsei-hidden-print-jobs';let savedHidden=[];try{savedHidden=[...JSON.parse(localStorage.getItem(hiddenKey)||'[]'),...JSON.parse(sessionStorage.getItem(hiddenKey)||'[]')];}catch{}const hiddenJobs=new Set(savedHidden.filter(id=>typeof id==='string'&&/^[a-f0-9]{48}$/.test(id)));localStorage.setItem(hiddenKey,JSON.stringify([...hiddenJobs]));sessionStorage.removeItem(hiddenKey);let localToken='',helperBusy=false;const preferred=new URLSearchParams(location.hash.slice(1)).get('printerDevice');if(/^[a-f0-9]{48}$/.test(preferred||''))localStorage.setItem('yonsei-preferred-device',preferred);
const labels={waiting:'인쇄 대기',queued:'노트북으로 전달 중',uncertain:'인쇄 센터 확인 필요',printing:'출력 확인 필요',submitted:'인쇄 대기열 전송 완료',printed:'출력 완료'};
async function api(path,options={}){const response=await fetch('/api/gallery/'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});const data=await response.json();if(!response.ok){const error=new Error(data.error||'요청 실패');error.status=response.status;throw error;}return data;}
async function updatePrinters(){
 const {devices}=await api('printer-relay/devices');const saved=$('printer').value||localStorage.getItem('yonsei-relay-printer')||'';const options=[];
 for(const d of devices)for(const printer of d.printers){const value=d.id+'::'+printer.name;options.push(new Option(printer.name+(printer.usb?' · USB':'')+' · '+d.name,value));}
 const previous=$('printer').value,wasReady=!!localToken;const optionKey=JSON.stringify(options.map(o=>[o.value,o.text]));const changed=$('printer').dataset.key!==optionKey;if(changed){$('printer').replaceChildren(...options);$('printer').dataset.key=optionKey;}const own=localStorage.getItem('yonsei-preferred-device');if(options.some(o=>o.value===saved))$('printer').value=saved;else if(own&&options.some(o=>o.value.startsWith(own+'::')))$('printer').value=options.find(o=>o.value.startsWith(own+'::')).value;
 localToken=options.length?'cloud-ready':'';$('helper-status').textContent=options.length?'노트북 도우미 연결됨 · 선택한 프린터로 바로 출력합니다.':'연결된 프린터가 없습니다. 도우미 최초 실행을 완료하고 CP1500 USB 연결을 확인해 주세요.';return changed||previous!==$('printer').value||wasReady!==!!localToken;
}
async function connectHelper(){if(helperBusy||!loggedIn)return;helperBusy=true;try{const changed=await updatePrinters();if(changed)lastKey='';await refresh();}catch(e){localToken='';$('helper-status').textContent='프린터 연결 정보를 가져오지 못했습니다. 인터넷을 확인해 주세요. '+e.message;}finally{helperBusy=false;}}
function showLogin(){localToken='';loggedIn=false;lastKey='';jobs=[];$('jobs').replaceChildren();document.body.classList.add('login-mode');$('dashboard').hidden=true;$('login-panel').hidden=false;}
async function state(id,value){await api(`web-print/${id}/state`,{method:'POST',body:JSON.stringify({state:value})});}
function render(){const key=JSON.stringify(jobs);if(key===lastKey)return;lastKey=key;$('jobs').replaceChildren();if(!jobs.length){const p=document.createElement('p');p.textContent='인쇄 접수된 사진이 없습니다. 아이패드에서 사진 인쇄를 누르면 여기에 표시됩니다.';$('jobs').append(p);return;}
for(const job of jobs){const paired=job.layout==='christmas-pair';let option=settings.get(job.id);if(!option){option={copies:1,scale:defaultScale(paired),rotation:0,orientationReady:false,calendarColor:job.printTheme==='siwol'?'#BF4022':job.printTheme==='want'?'#74151B':'#000000',printTheme:job.printTheme||'default',qrUrl:job.qrUrl||''};settings.set(job.id,option);}option.qrUrl=job.qrUrl||'';if(paired){option.rotation=0;option.orientationReady=true;}const article=document.createElement('article');article.className='job '+(Number(receipts.number(job.id))%2?'job-odd':'job-even');article.dataset.id=job.id;const picture=document.createElement('div');picture.className='picture';const img=new Image();img.src=`/api/gallery/web-print/${job.id}/image`;img.alt=paired?'용지 한 장에 같은 네 컷 두 줄과 QR 두 개가 들어간 인쇄 미리보기':'완성 프레임 인쇄 미리보기';img.loading='lazy';const preview=document.createElement('canvas');preview.hidden=true;picture.append(img,preview);const title=document.createElement('h2');title.textContent=new Date(job.createdAt).toLocaleString('ko-KR');const meta=document.createElement('p');meta.className='meta';meta.textContent='사진 번호 '+job.id.slice(-6)+' · '+new Date(job.expiresAt).toLocaleString('ko-KR')+'까지';const status=document.createElement('p');status.className='state '+job.state;status.textContent=labels[job.state]||labels.waiting;const form=document.createElement('div');form.className='settings';
for(const [key,text,min,max] of [['copies',paired?'용지 매수':'매수',1,10],['scale','배율 %',85,100]]){const label=document.createElement('label');label.textContent=text;const input=document.createElement('input');input.type='number';input.min=min;input.max=max;input.step=1;input.value=option[key];input.setAttribute('aria-label',text);input.oninput=()=>{option[key]=Number(input.value);if(key==='scale'&&img.complete&&Number.isInteger(option.scale)&&option.scale>=85&&option.scale<=100)drawCalendar(preview,img,option.scale,option.rotation,option.calendarColor,option.printTheme,option.qrUrl);};label.append(input);form.append(label);}
if(!paired)form.append(calendarPalette(option.calendarColor,color=>{option.calendarColor=color;if(color==='#74151B')option.printTheme='want';else if(color==='#BF4022')option.printTheme='siwol';if(img.naturalWidth)drawCalendar(preview,img,option.scale,option.rotation,option.calendarColor,option.printTheme,option.qrUrl);}));
const actions=document.createElement('div');actions.className='actions';const print=document.createElement('button');print.className='primary print';print.textContent=['printed','submitted'].includes(job.state)?'다시 인쇄':'사진 인쇄';print.disabled=printing||!localToken||!$('printer').value||['queued','printing'].includes(job.state);print.onclick=()=>printJob(job,option,img,print);const turn=document.createElement('button');turn.className='rotate';function rotatePreview(){if(img.naturalWidth&&!option.orientationReady){option.rotation=img.naturalWidth>img.naturalHeight?90:0;option.orientationReady=true;}turn.textContent=option.rotation===90?'원본 방향으로':'90° 회전';if(!img.naturalWidth)return;turn.hidden=paired;img.hidden=true;preview.hidden=false;preview.setAttribute('role','img');preview.setAttribute('aria-label',img.alt);drawCalendar(preview,img,option.scale,option.rotation,option.calendarColor,option.printTheme,option.qrUrl);}img.onload=rotatePreview;img.onerror=()=>{$('status').textContent='사진을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.';};turn.onclick=()=>{option.rotation=option.rotation===90?0:90;rotatePreview();};rotatePreview();const done=document.createElement('button');done.className='complete';done.textContent='출력 완료';done.disabled=job.state==='printed';done.onclick=async()=>{done.disabled=true;try{await state(job.id,'printed');await refresh();}catch(e){$('status').textContent=e.message;done.disabled=false;}};const remove=document.createElement('button');remove.className='delete';remove.textContent='목록에서 삭제';remove.title='현재 브라우저 목록에서만 숨깁니다. 클라우드 사진은 삭제하지 않습니다.';remove.onclick=()=>{hiddenJobs.add(job.id);localStorage.setItem(hiddenKey,JSON.stringify([...hiddenJobs]));jobs=jobs.filter(j=>j.id!==job.id);lastKey='';updateCount();render();};const wait=document.createElement('button');wait.textContent='대기로 돌리기';wait.hidden=job.state==='waiting';wait.onclick=async()=>{try{await state(job.id,'waiting');await refresh();}catch(e){$('status').textContent=e.message;}};if(paired){const note=document.createElement('span');note.className='pair-note';note.textContent='세로 · 용지 1장에 네 컷 2줄';form.append(note);}else form.append(turn);actions.append(print,done,wait,remove);const receipt=document.createElement('p');receipt.className='receipt-number '+(Number(receipts.number(job.id))%2?'receipt-odd':'receipt-even');receipt.textContent='접수 '+receipts.number(job.id);const heading=document.createElement('div');heading.className='receipt-heading';heading.append(receipt,title);article.append(picture,heading,meta,status,form,actions);$('jobs').append(article);}}
function updateCount(){$('queue-count').title='누적 접수와 접수번호는 이 브라우저에 저장됩니다.';$('queue-count').textContent=`전체 ${jobs.length}장 · 대기 ${jobs.filter(j=>j.state!=='printed').length}장 · 누적 접수 ${receipts.total()}건`;}
async function refresh(){if(!loggedIn||refreshing||printing)return;refreshing=true;try{const data=await api('web-print');const current=data.jobs.filter(j=>new Date(j.createdAt).getTime()>archivedThrough);receipts.assign(current);jobs=current.filter(j=>!hiddenJobs.has(j.id));updateCount();$('updated').textContent='갱신 '+new Date().toLocaleTimeString('ko-KR');render();}catch(e){if(e.status===401)showLogin();$('status').textContent=e.message;}finally{refreshing=false;}}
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
$('refresh').onclick=()=>{lastKey='';void refresh();};
(async()=>{try{const config=await api('config');if(config.printAuthorized){loggedIn=true;document.body.classList.remove('login-mode');$('login-panel').hidden=true;$('dashboard').hidden=false;void connectHelper();await refresh();}}catch(e){$('status').textContent=e.message;}})();setInterval(()=>{void refresh();if(loggedIn)void connectHelper();},5000);

$('helper-reconnect').onclick=()=>void connectHelper();$('printer').onchange=()=>{localStorage.setItem('yonsei-relay-printer',$('printer').value);localStorage.setItem('yonsei-preferred-device',$('printer').value.split('::')[0]);lastKey='';void refresh();};
function defaultScale(paired){
 const input=$(paired?'pair-scale':'scale');
 const saved=Number(localStorage.getItem('yonsei-default-'+input.id));
 return Number.isInteger(saved)&&saved>=85&&saved<=100?saved:Number(input.defaultValue);
}
for(const paired of [true,false]){
 const input=$(paired?'pair-scale':'scale');
 input.value=defaultScale(paired);
 input.onchange=()=>{
  const value=input.valueAsNumber;
  if(!Number.isInteger(value)||value<85||value>100){input.reportValidity();input.value=defaultScale(paired);return;}
  localStorage.setItem('yonsei-default-'+input.id,String(value));
  for(const job of jobs){
   const option=settings.get(job.id);
   if(option&&(job.layout==='christmas-pair')===paired)option.scale=value;
  }
  lastKey='';render();
 };
}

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
