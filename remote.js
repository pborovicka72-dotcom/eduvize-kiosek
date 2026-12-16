(async function(){
 'use strict';
 const R=window.EduvizeRemote,$=id=>document.getElementById(id),initial=location.hash.slice(1);
 history.replaceState(null,'',location.pathname+location.search);
 const capability=/^([\w-]{32})\.([\w-]{43})$/;
 const savedKey='eduvize-kiosk-remote-controller-v1';
 let session,controller,state,stopped=true,busy=false,failures=0,lastMenu='',generation=0,stream=null,scanning=false,decoder,cameraGeneration=0,pending=null,errorMessage='',section='menu',menuPage=0,followSelection=false,pollTimer=null,polling=0;
 const PAGE_SIZE=10;
 function savedController(){try{const saved=JSON.parse(sessionStorage.getItem(savedKey)||'null');return saved&&/^[\w-]{32}$/.test(saved.session)&&/^[\w-]{43}$/.test(saved.controller)?saved:null;}catch{return null;}}
 function rememberController(){try{sessionStorage.setItem(savedKey,JSON.stringify({session,controller}));}catch{}}
 function forgetController(){try{sessionStorage.removeItem(savedKey);}catch{}}
 function say(value,tone='info'){
  $('status').textContent=value;$('status').dataset.tone=tone;
  const badge=$('connectionBadge');badge.dataset.tone=tone;
  badge.textContent=stopped?(tone==='error'?'Nepřipojeno':'Připojuji…'):'Připojeno';
 }
 function controls(){return (state?.items||[]).filter(item=>item.id.startsWith('control:'));}
 function available(id){return state?.items.find(item=>item.id===id);}
 function gesturable(){const title=(state?.title||'').split(' · ').slice(1).join(' · ');return !stopped&&!!state?.activeRefId&&['documents','gallery'].includes(iconKey(title))&&!!(pageAction(-1)||pageAction(1)||zoomAction(-1)||zoomAction(1));}
 function pageAction(direction){return controls().find(item=>direction>0?/^(Další(?:\s*→|\s+stránka)?|Následující stránka)$/i.test(item.label.trim()):/^(?:←\s*)?Předchozí(?:\s+stránka)?$/i.test(item.label.trim()));}
 function zoomAction(direction){const items=controls(),action=items.find(item=>direction>0?/^Zvětšit (?:dokument|obrázek)$/i.test(item.label):/^Zmenšit (?:dokument|obrázek)$/i.test(item.label));return action||(direction>0?items.find(item=>/^Zvětšit stránku \d+$/i.test(item.label)):null);}
 function iconKey(label){
  const text=String(label||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(/suplov|prehled|skolni system/.test(text))return 'school-systems';
  if(/jideln|obed|menu/.test(text))return 'menu';
  if(/aktualit|novink|zprav/.test(text))return 'news';
  if(/pocasi|meteostanic/.test(text))return 'weather';
  if(/fotogaleri|galeri|fotograf/.test(text))return 'gallery';
  if(/dokument/.test(text))return 'documents';
  if(/prubeh dne/.test(text))return 'day-progress';
  if(/jizdni|doprava|odjezd/.test(text))return 'transport';
  if(/kalendar|svat|jmenin/.test(text))return 'holidays';
  if(/moudrost|citat/.test(text))return 'wisdom';
  return 'kiosk';
 }
 function putIcon(host,label){
  const icon=window.EduvizeAppIcons?.create(iconKey(label));
  if(icon)host.replaceChildren(icon);else host.textContent='▣';
 }
 function commandButton(item,menu=false,primary=false,wide=false){
  const button=document.createElement('button');button.type='button';
  button.className='remote-menu__item'+(item.active?' remote-menu__item--active':'')+(menu&&primary?' remote-menu__item--primary':'')+(menu&&wide?' remote-menu__item--wide':'');
  const label=item.id==='menu-next'?'Další na kiosku':item.id==='menu-previous'?'Předchozí na kiosku':item.label;
  if(menu){const icon=document.createElement('span'),text=document.createElement('span');icon.className='remote-menu__icon';icon.setAttribute('aria-hidden','true');putIcon(icon,label);text.className='remote-menu__text';text.textContent=label;button.append(icon,text);}
  else button.textContent=label;
  button.title=label;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(!!item.active));button.dataset.command=item.id;
  button.disabled=busy||!!pending;
  button.onclick=()=>{if(!item.id.startsWith('control:')&&!item.id.startsWith('menu-'))followSelection={fromRef:state?.activeRefId,label:item.label};send(item.id);};
  return button;
 }
 function switchSection(next){section=next;render();}
 function menuStep(direction){const count=Math.max(1,Math.ceil((state?.items||[]).filter(item=>item.id!=='home'&&item.id!=='back'&&!item.id.startsWith('control:')).length/PAGE_SIZE));menuPage=Math.max(0,Math.min(count-1,menuPage+direction));render();}
 function render(){
  if(!state)return;
  const menu=state.items.filter(item=>item.id!=='home'&&item.id!=='back'&&!item.id.startsWith('control:'));
  const content=controls(),open=!!available('back'),title=state.title||'';
  const pages=Math.max(1,Math.ceil(menu.length/PAGE_SIZE));menuPage=Math.min(menuPage,pages-1);
  $('controllerLayout').hidden=stopped;$('nowCard').hidden=stopped;$('quickActions').hidden=stopped;
  $('menuPage').hidden=stopped;$('contentPage').hidden=stopped;$('controllerNav').hidden=true;
  $('quickActions').classList.toggle('remote-quick--single',!open);
  $('homeAction').disabled=busy||!!pending||!available('home')||!open;
  $('backAction').hidden=!open;$('backAction').disabled=busy||!!pending||!open;
  const nowTitle=open?(title.includes(' · ')?title.split(' · ').slice(1).join(' · '):'Otevřená stránka'):'Úvodní nabídka';
  $('nowTitle').textContent=nowTitle;$('nowDetail').textContent=open?(state.detail||'Tato stránka je otevřená na kiosku.'):'Položku z nabídky otevřete klepnutím.';
  $('showCurrent').hidden=true;putIcon($('activeIcon'),nowTitle);putIcon($('placeholderIcon'),nowTitle);
  $('menuCount').textContent=menu.length+' '+(menu.length===1?'položka':menu.length<5?'položky':'položek');
  $('menuHelp').textContent=menu.length?pages>1?'Další část nabídky otevřete šipkami.':'Vyberte položku, kterou chcete otevřít na kiosku.':'Na kiosku teď nejsou dostupné položky nabídky.';
  const shown=menu.slice(menuPage*PAGE_SIZE,(menuPage+1)*PAGE_SIZE),lastWide=shown.length>2&&(shown.length-2)%3===2;
  $('menu').replaceChildren(...shown.map((item,index)=>commandButton(item,true,index<2,lastWide&&index>=shown.length-2)));
  $('menuPager').hidden=pages<=1;$('menuPosition').textContent=(menuPage+1)+' / '+pages;
  $('menuPrev').disabled=menuPage===0;$('menuNext').disabled=menuPage>=pages-1;
  const groups=[['Listování',content.filter(item=>/^(?:(?:←\s*)?Předchozí|Další|Následující|Zvětšit stránku \d+|Přehled stránek)/i.test(item.label))],['Měřítko',content.filter(item=>/^(?:Zvětšit|Zmenšit) (?:dokument|obrázek)$|^Celá stránka$|^Celý obrázek$|^Vyplnit šířku$/i.test(item.label))]];
  const used=new Set(groups.flatMap(group=>group[1].map(item=>item.id)));groups.push(['Další ovládání',content.filter(item=>!used.has(item.id))]);
  $('contentControls').replaceChildren();for(const [headingText,items] of groups){if(!items.length)continue;const group=document.createElement('section'),heading=document.createElement('h3'),buttons=document.createElement('div');group.className='remote-control-group'+(items.every(item=>/^\d{1,2}\.[A-Z]$/.test(item.label.trim()))?' remote-control-group--classes':'');heading.textContent=headingText;buttons.className='remote-menu';buttons.append(...items.map(item=>commandButton(item)));group.append(heading,buttons);$('contentControls').append(group);}
  const canSwipe=!!pageAction(-1)||!!pageAction(1),canZoom=!!zoomAction(-1)||!!zoomAction(1);
  document.body.classList.toggle('is-gesturable',gesturable());
  $('contentHelp').textContent=!content.length?state.detail?.startsWith('Načítám')?state.detail:'Tato stránka nemá další ovládací prvky.':gesturable()?canSwipe&&canZoom?'Tahem kdekoli listujte, dvěma prsty měňte měřítko.':canSwipe?'Tahem kdekoli listujte.':'Dvěma prsty kdekoli měňte měřítko.':'Vyberte ovládací prvek níže.';
  $('screenPlaceholder').hidden=content.length>0;
 }
 function stopScan(){cameraGeneration++;scanning=false;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('camera').srcObject=null;$('scanner').hidden=true;}
 function end(message){generation++;clearTimeout(pollTimer);forgetController();stopped=true;session=null;controller=null;busy=false;pending=null;errorMessage='';followSelection=false;stopScan();lastMenu='';$('menu').replaceChildren();$('contentControls').replaceChildren();$('controllerLayout').hidden=true;document.body.classList.remove('is-connected','is-gesturable');$('nowCard').hidden=true;$('controllerNav').hidden=true;$('quickActions').hidden=true;$('menuPage').hidden=true;$('contentPage').hidden=true;$('leave').hidden=true;$('pairing').hidden=false;$('pairSubmit').disabled=false;$('hint').textContent='Spojení obnovíte pomocí aktuálního QR nebo párovacího kódu na kiosku.';say(message,'error');}
 function draw(value){const key=JSON.stringify(value);if(key===lastMenu)return;lastMenu=key;state=value;$('hint').textContent='Telefon ovládá tuto obrazovku kiosku.';if(followSelection&&value.activeRefId&&(value.activeRefId!==followSelection.fromRef||(value.title||'').includes(followSelection.label))){followSelection=false;section='content';}render();}
 async function connect(credentials,code){
  const run=++generation;stopped=true;busy=true;stopScan();$('pairSubmit').disabled=true;say('Připojuji k obrazovce…');
  try{
   const joined=code?await R.request('/join-code',null,{code}):await R.request('/sessions/'+credentials[1]+'/join',credentials[2],{});
   if(run!==generation)return;
   session=code?joined.session:credentials[1];controller=joined.controller;rememberController();stopped=false;document.body.classList.add('is-connected');busy=false;failures=0;lastMenu='';pending=null;errorMessage='';section='menu';menuPage=0;followSelection=false;draw(joined.snapshot);
   $('pairCode').value='';$('pairing').hidden=true;$('leave').hidden=false;say('Připojeno ke kiosku. Vyberte položku.','connected');poll(run);
  }catch(e){if(run===generation)end(e.message);}finally{if(run===generation){busy=false;$('pairSubmit').disabled=false;}}
 }
 async function resume(saved){
  const run=++generation;session=saved.session;controller=saved.controller;stopped=true;busy=true;
  $('pairing').hidden=true;$('hint').textContent='Obnovuji spojení s kioskem…';say('Obnovuji spojení s kioskem…');
  try{
   const value=await R.request('/sessions/'+session+'/state',controller);
   if(run!==generation)return;
   stopped=false;busy=false;failures=0;lastMenu='';pending=null;errorMessage='';section='menu';menuPage=0;followSelection=false;
   document.body.classList.add('is-connected');draw(value.snapshot);$('leave').hidden=false;
   say('Spojení s kioskem bylo obnoveno.','connected');poll(run);
  }catch(e){
   if(run!==generation)return;
   if([401,404,410].includes(e.status))return end(e.message);
   busy=false;say('Spojení je přerušené. Zkouším obnovu…','error');
   pollTimer=setTimeout(()=>{if(run===generation)resume(saved);},3000);
  }
 }
 async function send(id){if(busy||pending||stopped)return;const run=generation,requestId=crypto.randomUUID(),label=available(id)?.label||'Volba';busy=true;errorMessage='';pending={requestId,since:Date.now(),label};render();say('Odesílám: '+label+'…','pending');try{await R.request('/sessions/'+session+'/commands',controller,{id,revision:state.revision,requestId});if(run===generation&&pending?.requestId===requestId)say('Čekám na potvrzení kiosku: '+label+'…','pending');}catch(e){if(run!==generation)return;pending=null;followSelection=false;errorMessage=e.message;say(e.message,'error');if([401,410].includes(e.status))end(e.message);}finally{if(run===generation){busy=false;render();if(pending)schedulePoll(run,0);}}}
 function schedulePoll(run,delay){clearTimeout(pollTimer);if(!stopped&&run===generation)pollTimer=setTimeout(()=>poll(run),delay);}
 async function poll(run){if(stopped||run!==generation||polling===run)return;polling=run;try{const value=await R.request('/sessions/'+session+'/state',controller);if(run!==generation)return;const recovering=failures>0;draw(value.snapshot);failures=0;if(recovering)render();if(pending&&value.commandResult?.requestId===pending.requestId){const label=pending.label;pending=null;errorMessage='';if(!value.commandResult.applied)followSelection=false;say(value.commandResult.applied?'Kiosek potvrdil: '+label+'.':'Volba už není dostupná. Vyberte ji znovu.',value.commandResult.applied?'success':'error');render();}else if(pending){if(Date.now()-pending.since>8000){pending=null;followSelection=false;errorMessage='Potvrzení kiosku nepřišlo. Zkontrolujte obrazovku a zkuste to znovu.';say(errorMessage,'error');render();}else say('Čekám na potvrzení kiosku: '+pending.label+'…','pending');}else if(errorMessage)say(errorMessage,'error');else if(!['success','error'].includes($('status').dataset.tone))say('Připojeno ke kiosku. Vyberte položku.','connected');}catch(e){if(run!==generation)return;failures++;document.querySelectorAll('[data-command]').forEach(b=>b.disabled=true);if([401,410].includes(e.status))return end(e.message);say('Spojení je přerušené. Zkouším znovu…','error');}finally{if(polling===run)polling=0;if(!stopped&&run===generation)schedulePoll(run,failures?3000:document.hidden?1500:pending?90:400);}}
 $('tabMenu').onclick=()=>switchSection('menu');$('tabContent').onclick=()=>switchSection('content');$('showCurrent').onclick=()=>switchSection('content');$('homeAction').onclick=()=>send('home');$('backAction').onclick=()=>send('back');$('homeAction').dataset.command='home';$('backAction').dataset.command='back';$('menuPrev').onclick=()=>menuStep(-1);$('menuNext').onclick=()=>menuStep(1);
 function swipePages(element,action){let start=null;element.addEventListener('touchstart',event=>{if(gesturable())return;if(event.touches.length===1)start={x:event.touches[0].clientX,y:event.touches[0].clientY};},{passive:true});element.addEventListener('touchmove',event=>{if(gesturable()||!start||event.touches.length!==1)return;const dx=event.touches[0].clientX-start.x,dy=event.touches[0].clientY-start.y;if(Math.abs(dx)>18&&Math.abs(dx)>Math.abs(dy)*1.3)event.preventDefault();},{passive:false});element.addEventListener('touchend',event=>{if(gesturable()||!start||event.touches.length)return;const dx=event.changedTouches[0].clientX-start.x,dy=event.changedTouches[0].clientY-start.y;start=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.3){event.preventDefault();action(dx<0?1:-1);}});element.addEventListener('touchcancel',()=>start=null);}
 swipePages($('menuPage'),direction=>menuStep(direction));swipePages($('controllerNav'),direction=>switchSection(direction>0?'content':'menu'));
 let gesture=null;const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
 function gestureCommand(kind,direction){const item=kind==='zoom'?zoomAction(direction):pageAction(direction);if(item)send(item.id);else say(kind==='zoom'?'Měřítko této stránky nelze tímto gestem změnit.':'V tomto směru není další stránka.');}
 document.addEventListener('touchstart',event=>{
  if(!gesturable()){gesture=null;return;}
  if(event.touches.length===2){gesture={kind:'zoom',start:distance(event.touches),latest:distance(event.touches)};event.preventDefault();}
  else if(event.touches.length===1)gesture={kind:'page',x:event.touches[0].clientX,y:event.touches[0].clientY};
 },{capture:true,passive:false});
 document.addEventListener('touchmove',event=>{
  if(!gesturable()||!gesture)return;
  if(gesture.kind==='page'&&event.touches.length===2){gesture={kind:'zoom',start:distance(event.touches),latest:distance(event.touches)};event.preventDefault();return;}
  if(gesture.kind==='zoom'&&event.touches.length===2){gesture.latest=distance(event.touches);event.preventDefault();}
  else if(gesture.kind==='page'&&event.touches.length===1){const dx=event.touches[0].clientX-gesture.x,dy=event.touches[0].clientY-gesture.y;if(Math.abs(dx)>15&&Math.abs(dx)>Math.abs(dy)*1.3)event.preventDefault();}
 },{capture:true,passive:false});
 document.addEventListener('touchend',event=>{
  if(!gesturable()||!gesture)return;
  if(gesture.kind==='zoom'&&event.touches.length<2){const ratio=gesture.latest/gesture.start;gesture=null;event.preventDefault();if(ratio>1.18)gestureCommand('zoom',1);else if(ratio<.85)gestureCommand('zoom',-1);}
  else if(gesture.kind==='page'&&!event.touches.length){const dx=event.changedTouches[0].clientX-gesture.x,dy=event.changedTouches[0].clientY-gesture.y;gesture=null;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.2){event.preventDefault();gestureCommand('page',dx<0?1:-1);}}
 },{capture:true,passive:false});
 document.addEventListener('touchcancel',()=>gesture=null,{capture:true});
 document.addEventListener('keydown',event=>{if(!gesturable())return;const direction=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;if(direction){event.preventDefault();gestureCommand('page',direction);}else if(event.key==='+'||event.key==='='){event.preventDefault();gestureCommand('zoom',1);}else if(event.key==='-'){event.preventDefault();gestureCommand('zoom',-1);}});
 $('pairForm').onsubmit=event=>{event.preventDefault();if(busy)return;const code=$('pairCode').value.replace(/\s/g,'');if(!/^\d{8}$/.test(code)){say('Zadejte všech osm číslic párovacího kódu.');return;}connect(null,code);};
 $('leave').onclick=async()=>{if(busy)return;busy=true;const run=generation;try{await R.request('/sessions/'+session+'/leave',controller,{});if(run===generation)end('Ovládání bylo ukončeno.');}catch(e){if(run===generation){if([401,410].includes(e.status))end(e.message);else say(e.message);}}finally{if(run===generation)busy=false;}};
 function scanned(text){
  try{const u=new URL(text);if(u.origin!==location.origin||u.pathname!==location.pathname)throw Error();const match=u.hash.slice(1).match(capability);if(!match)throw Error();connect(match);}
  catch{$('scanStatus').textContent='Tento QR kód není párovací kód kiosku Eduvize.';}
 }
 async function loadDecoder(){
  if(window.jsQR)return window.jsQR;
  return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='qr-reader.js?v=71d22a46bba8006dd932';script.onload=()=>window.jsQR?resolve(window.jsQR):reject(Error('Čtečka QR se nenačetla. Použijte párovací kód.'));script.onerror=()=>{script.remove();reject(Error('Čtečka QR se nenačetla. Použijte párovací kód.'));};document.head.append(script);});
 }
 $('scan').onclick=async()=>{
  if(scanning||busy)return;
  if(!navigator.mediaDevices?.getUserMedia){say('Kamera není dostupná. Použijte párovací kód.');return;}
  const cameraRun=++cameraGeneration;scanning=true;$('scanner').hidden=false;$('scanStatus').textContent='Spouštím kameru…';
  try{
   decoder=await loadDecoder();if(!scanning||cameraRun!==cameraGeneration)return;
   const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(!scanning||cameraRun!==cameraGeneration){acquired.getTracks().forEach(t=>t.stop());return;}stream=acquired;$('camera').srcObject=stream;await $('camera').play();if(!scanning||cameraRun!==cameraGeneration)return;
   $('scanStatus').textContent='Namiřte kameru na aktuální QR kód kiosku.';
   const frame=()=>{if(!scanning)return;const v=$('camera'),canvas=$('scanCanvas');if(v.readyState>=2&&v.videoWidth){const ratio=Math.min(1,960/v.videoWidth);canvas.width=Math.round(v.videoWidth*ratio);canvas.height=Math.round(v.videoHeight*ratio);const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(v,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);const found=decoder(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'});if(found){scanned(found.data);if(!scanning)return;}}setTimeout(frame,200);};frame();
  }catch(e){if(cameraRun!==cameraGeneration)return;stopScan();say(e.name==='NotAllowedError'?'Kamera není povolená. Použijte párovací kód.':e.message||'Kameru se nepodařilo spustit. Použijte párovací kód.');}
 };
 $('stopScan').onclick=stopScan;
 const match=initial.match(capability),saved=savedController();if(match)await connect(match);else if(saved)await resume(saved);else end('Připojte se k obrazovce QR nebo párovacím kódem.');
 window.addEventListener('pagehide',()=>{generation++;stopped=true;clearTimeout(pollTimer);stopScan();});
 window.addEventListener('pageshow',e=>{if(e.persisted){const saved=savedController();if(saved)resume(saved);else end('Připojte se znovu k obrazovce.');}});
})();

