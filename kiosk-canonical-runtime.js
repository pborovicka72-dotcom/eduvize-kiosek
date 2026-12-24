/* SDK-verified canonical parent lifecycle; no administrator data, legacy publication or controller. */
(function(root){'use strict';
const policies={'menu':'/jidelnicek/published.html','weather':'/pocasi/published','transport':'/eduvize-jizdni-rady/published.html','holidays':'/eduvize-svatky/published.html','wisdom':'/eduvize-moudrost-dne/published.html','documents':'/eduvize-dokumenty/published.html','news':'/aktuality/published','school-systems':'/skolni-systemy/published.html','day-progress':'/prubeh-dne/','school-calendar':'/eduvize-skolni-kalendar/published.html','gallery':'/eduvize-styly/fotogalerie/published.html'};
let current=null,client=null,host=null,runtime=null,stopped=false,epoch=0,activeChild=null,previewChild=null;
const preparedActions=new Map();
const pendingPrepared=new Map();
let lastBackgroundVerification=Date.now(),backgroundVerificationRunning=false;
const previewSnapshots=new Map();
const preparedPreviewSnapshots=new Map();
function previewSnapshot(id){
 const cached=previewSnapshots.get(id);
 if(cached&&Date.now()-cached.at<60000)return cached.promise;
 const promise=root.EduvizeOutputClient.create({origin:location.origin}).getPublicOutput(id);
 previewSnapshots.set(id,{promise,at:Date.now()});
 promise.catch(()=>{if(previewSnapshots.get(id)?.promise===promise)previewSnapshots.delete(id);});
 return promise;
}
const activeFrame=()=>root.EduvizeKioskFramePool?.active()||document.getElementById('contentFrame');
let remoteControls=[];
// One kiosk session may revisit a published child many times. Keep only verified
// public replies in memory; the normal network path remains the cold-start path.
const warmChildren=new Map(),warmValues=new Map(),warmPending=new Map();
const resolvedChildren=new Map();
const warmPath=(id,suffix='')=>'/api/public/v1/outputs/'+id+suffix;
function storeWarm(path,value){warmValues.set(path,{value:structuredClone(value),at:Date.now()});}
function readWarm(path){const item=warmValues.get(path);return item&&Date.now()-item.at<75000?structuredClone(item.value):null;}
async function verifiedChild(button,s,{fresh=false}={}){
 const key=s.publishedRevision+':'+button.refId,prior=warmChildren.get(key);
 if(!fresh&&prior&&Date.now()-prior.at<15000)return prior.promise;
 const knownId=fresh?resolvedChildren.get(button.refId):null;
 const knownOutput=knownId?client.getPublicOutput(knownId,{fresh:true}).then(value=>({value}),error=>({error})):null;
 const promise=client.getPublicChildDescriptor({parentOutputId:s.id,refId:button.refId,appId:button.appId,parentPublishedRevision:s.publishedRevision,policy:policy(button.appId)}).then(async d=>{
  if(knownOutput&&knownId===d.outputId){const result=await knownOutput;if(result.error)throw result.error;return [d,result.value];}
  return [d,await client.getPublicOutput(d.outputId,{fresh})];
 }).then(([d,child])=>{
  if(child.id!==d.outputId||child.appId!==button.appId||child.publishedRevision!==d.publishedRevision||child.presentation?.mode!=='kiosk')throw Error('Neplatný formát vložené aplikace.');
  if(child.presentation.mode==='kiosk'&&(child.presentation.geometry?.registryId!=='kiosk-viewport'||child.presentation.geometry.registryVersion!==1||!(child.presentation.geometry.width>=240)||!(child.presentation.geometry.height>=240)))throw Error('Neplatný formát vložené aplikace.');
  resolvedChildren.set(button.refId,child.id);storeWarm(warmPath(child.id),child);return {d,child};
 });
 warmChildren.set(key,{promise,at:Date.now()});
 try{return await promise;}catch(error){warmChildren.delete(key);throw error;}
}
function warmAll(){
 if(stopped||!current)return;
 // The phone opens one child at a time. Background data and theme requests
 // for every kiosk button duplicate the active app's work and memory.
 try{if((root.top||root).innerWidth<=900)return;}catch{if(root.innerWidth<=900)return;}
 const s=current.snapshot,priority={'school-systems':0,weather:1,news:2,transport:3,'school-calendar':4,gallery:5,menu:6,documents:7,holidays:8,wisdom:9,'day-progress':10},buttons=s.payload.pages.flatMap(p=>p.buttons).filter(b=>b.type==='child-output'&&policies[b.appId]).sort((a,b)=>(priority[a.appId]??20)-(priority[b.appId]??20));
 const active=()=>!stopped&&current?.snapshot.publishedRevision===s.publishedRevision;
 const run=async(items,work,concurrency)=>{let cursor=0;await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{while(active()&&cursor<items.length){const item=items[cursor++];try{await work(item);}catch{} }}));};
 // Resolve every child and its theme before slower live feeds. A slow data
 // provider cannot prevent the next app from being ready to paint.
 void run(buttons,async button=>{
  const {child}=await verifiedChild(button,s);if(!active())return;
  const id=child.id,theme=warmPath(id,'/theme');
  if(!readWarm(theme))storeWarm(theme,await client.getPublicTheme(id));
 },4);
 // The day application owns its hourly data cache. Its prepared frame loads
 // that cache, so fetching the same feed here would duplicate the request.
 void run(buttons.filter(button=>['school-systems','weather','news','transport','menu'].includes(button.appId)),button=>warmData(button,s),2);
}


function dataSuffix(button){
 if(button.appId!=='school-systems')return '/data';
 const format=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}),day=new Date(format.format(new Date())+'T12:00:00Z');
 while([0,6].includes(day.getUTCDay()))day.setUTCDate(day.getUTCDate()+1);
 return '/data?date='+day.toISOString().slice(0,10);
}
async function warmData(button,s){
 const {child}=await verifiedChild(button,s),path=warmPath(child.id,dataSuffix(button)),cached=readWarm(path);
 if(cached!==null)return Promise.resolve(cached);
 const pending=warmPending.get(path);if(pending)return pending;
 const promise=(async()=>{
  if(stopped||current?.snapshot.publishedRevision!==s.publishedRevision)return null;
  let value;
  for(let attempt=0;attempt<2;attempt++){
   try{
    value=button.appId==='school-systems'?await fetch(path,{headers:{Accept:'application/json'},credentials:'same-origin',cache:'no-store',redirect:'error'}).then(async response=>{if(!response.ok){const error=Error('School data unavailable');error.status=response.status;throw error;}return response.json();}):await client.getPublicData(child.id);
    break;
   }catch(error){if(attempt||![409,503].includes(error?.status))throw error;await new Promise(resolve=>setTimeout(resolve,1500));}
  }
  if(!stopped&&current?.snapshot.publishedRevision===s.publishedRevision&&value!==undefined)storeWarm(path,value);
  return value;
 })();
 warmPending.set(path,promise);
 promise.finally(()=>{if(warmPending.get(path)===promise)warmPending.delete(path);}).catch(()=>{});
 return promise;
}
function warmDataForPath(path){
 if(stopped||!current)return null;
 let key;try{const url=new URL(path,location.origin);if(url.origin!==location.origin)return null;key=url.pathname+url.search;}catch{return null;}
 const cached=readWarm(key);if(cached!==null)return Promise.resolve(cached);
 const button=current.snapshot.payload.pages.flatMap(page=>page.buttons).find(item=>item.type==='child-output'&&['school-systems','day-progress','weather','news','transport','menu'].includes(item.appId)&&warmPath(resolvedChildren.get(item.refId),dataSuffix(item))===key);
 return button?warmData(button,current.snapshot):null;
}

function previewOutputId(frame){
 if(new URLSearchParams(location.search).get('preview')!=='1')return null;
 try{
  const url=new URL(frame.dataset.currentUrl||frame.src,location.href);
  if(url.origin!==location.origin||url.hash)return null;
  const short=/^\/o\/([a-f0-9]{32})$/.exec(url.pathname);
  if(short&&!url.search)return short[1];
  const id=url.searchParams.get('edu-output');
  return previewChild&&id===previewChild.id&&url.searchParams.size===1&&url.pathname===policy(previewChild.appId).path?id:null;
 }catch{return null;}
}
function fitActiveChild(){
 const frame=activeFrame();
 if(!frame)return;
 for(const name of ['width','height','transform','transformOrigin','alignSelf','justifySelf','maxWidth','maxHeight'])frame.style[name]='';
 const presentation=activeChild?.presentation||(previewChild?.id===previewOutputId(frame)?previewChild.presentation:null);
 if(!presentation||frame.classList.contains('hidden'))return;
 // The application renders at the actual content viewport. Scaling its 4K
 // publication rectangle leaves unused space below a menu's narrower column.
 frame.style.minWidth='0';
 frame.style.minHeight='0';
 frame.style.width='100%';
 frame.style.height='100%';
 try{frame.contentWindow?.dispatchEvent(new Event('resize'));}catch{}
}
function scheduleChildFit(){root.requestAnimationFrame(fitActiveChild);}
async function preparePreview(url,passive=false){
 if(new URLSearchParams(location.search).get('preview')!=='1')return;
 const target=new URL(url,location.href),match=target.origin===location.origin&&/^\/o\/([a-f0-9]{32})$/.exec(target.pathname);
 const id=match&&!target.search&&!target.hash?match[1]:target.origin===location.origin&&!target.hash&&target.searchParams.size===1?target.searchParams.get('edu-output'):null;
 if(!/^[a-f0-9]{32}$/.test(id||''))return;
 const snapshot=await previewSnapshot(id);
 if(snapshot?.id!==id||!['web','nsp','kiosk'].includes(snapshot.presentation?.mode))throw Error('Neplatný formát náhledu aplikace.');
 if(snapshot.presentation.mode==='kiosk'&&(snapshot.presentation.geometry?.registryId!=='kiosk-viewport'||snapshot.presentation.geometry.registryVersion!==1||!(snapshot.presentation.geometry.width>=240)||!(snapshot.presentation.geometry.height>=240)))throw Error('Neplatný formát náhledu aplikace.');
 const renderer=new URL(policy(snapshot.appId).path,location.origin);renderer.searchParams.set('edu-output',id);
 if(!match&&target.href!==renderer.href)throw Error('Neplatný odkaz náhledu aplikace.');
 if(passive){preparedPreviewSnapshots.set(id,{appId:snapshot.appId,presentation:snapshot.presentation});return renderer;}
 previewChild={id,appId:snapshot.appId,presentation:snapshot.presentation};
 scheduleChildFit();
 const frame=activeFrame();
 frame?.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms');
 frame?.setAttribute('allow','autoplay; fullscreen');
 if(frame?.src===renderer.href)root.requestAnimationFrame(()=>{
  fitActiveChild();
  try{frame.contentWindow?.dispatchEvent(new Event('resize'));}catch{}
 });
 return renderer;
}
function primePreview(url){
 if(new URLSearchParams(location.search).get('preview')!=='1')return Promise.resolve();
 let target;try{target=new URL(url,location.href);}catch{return Promise.resolve();}
 const match=target.origin===location.origin&&/^\/o\/([a-f0-9]{32})$/.exec(target.pathname);
 if(!match||target.search||target.hash)return Promise.resolve();
 return previewSnapshot(match[1]).then(()=>{});
}
root.addEventListener('resize',scheduleChildFit);
activeFrame()?.addEventListener('load',scheduleChildFit);
const wrapElement=document.querySelector('.wrap');if(wrapElement)new ResizeObserver(scheduleChildFit).observe(wrapElement);
function policy(app){if(!policies[app])throw Error('Neznámá vložená aplikace.');return {path:policies[app],policyId:'registry-'+app+'-standalone-v1'};}
function project(snapshot){return root.EduvizeKioskNativePublication.create(snapshot,{origin:location.origin,canonicalSlot:root.EduvizeOutputActions.canonicalSlot});}
function paint(value,message){
 document.documentElement.dataset.kioskPublicationState=value;
 let note=document.getElementById('kiosk-publication-error');
 if(value==='error'){if(!note){note=document.createElement('p');note.id='kiosk-publication-error';note.setAttribute('role','alert');document.body.append(note);}note.textContent=message||'Výstup se nyní nepodařilo načíst. Načítání se zopakuje.';}else note?.remove();
}
function pendingError(error){if(!stopped&&document.documentElement.dataset.kioskPublicationState!=='ready')paint('error');host?.error?.(error);}
function clear(){if(stopped)return;stopped=true;epoch++;root.dispatchEvent(new Event('eduvize-kiosk-remote-stop'));host?.clear();paint('unavailable');}
function childUnavailable(){
 if(stopped)return;
 activeChild=null;
 fitActiveChild();
 const preview=new URLSearchParams(location.search).get('preview')==='1';
 if(!preview&&!document.body.classList.contains('menu-layout')){document.getElementById('home')?.click();return;}
 const frame=activeFrame();if(!frame)return;
 frame.setAttribute('sandbox','');frame.setAttribute('allow','');
 frame.src='data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><html lang="cs"><meta charset="utf-8"><style>html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#fff;color:#20384a;font:600 1.3rem system-ui,sans-serif;text-align:center;padding:2rem;box-sizing:border-box}</style><p>'+(preview?'Náhled aplikace není momentálně dostupný. Zkontrolujte publikovaný výstup v její administraci.':'Výstup aplikace není momentálně dostupný. Zkuste tlačítko znovu.')+'</p></html>');
 frame.classList.remove('hidden');document.body.classList.add('frame-open');
}
async function load(id){
 if(!(/^[a-f0-9]{32}$/).test(id||''))throw Error('Neplatný výstup kiosku.');
 client=root.EduvizeOutputClient.create({origin:location.origin});const snapshot=await client.getPublicOutput(id);current={snapshot,projection:project(snapshot)};
 const p=snapshot.presentation;root.EduvizeOutputModes=Object.freeze({...root.EduvizeOutputModes,mode:()=>p.mode,isKiosk:()=>p.mode==='kiosk',interaction:()=>p.interaction,isInteractive:()=>p.interaction==='interactive'});
 document.body.classList.toggle('segment-mode',p.mode==='nsp');return structuredClone(current.projection.config);
}
async function wrap(id){
 const params=new URLSearchParams(location.search);if(params.has('edu-kiosk-viewport')){if(params.get('edu-kiosk-viewport')!=='1')throw Error('Neplatný vnitřní viewport.');return false;}
 const loading=document.createElement('div');loading.id='kiosk-loading';loading.setAttribute('role','status');loading.textContent='Načítám kiosek…';document.body.append(loading);
 const frame=document.createElement('iframe');frame.title='Publikovaný kiosek';frame.allow='fullscreen';frame.allowFullscreen=true;
 const url=new URL(location.href);url.searchParams.set('edu-kiosk-viewport','1');
 // Start the inner navigation while the outer publication check is pending.
 // It stays hidden until the independently verified parent geometry is known;
 // an invalid or revoked parent cannot expose speculative content.
 frame.style.cssText='position:fixed;left:0;top:0;border:0;display:block;transform-origin:top left;max-width:none;width:3840px;height:2160px;visibility:hidden;';
 const main=document.querySelector('main'),previous=[...main.childNodes];main.replaceChildren(frame);frame.contentWindow.location.replace(url.href);
 try{await load(id);}catch(error){loading.remove();main.replaceChildren(...previous);throw error;}
 const p=current.snapshot.presentation;if(p.mode==='web'){loading.remove();main.replaceChildren(...previous);return false;}
 const g=p.geometry;let width,height;if(p.mode==='nsp'){const rect=root.EduvizeNSPLayouts.layouts[g.orientation]?.[g.layoutId]?.[g.segmentId-1];if(!rect)throw Error('Neplatná geometrie kiosku.');[width,height]=rect;}else{width=g.width;height=g.height;}
 frame.style.width=width+'px';frame.style.height=height+'px';document.body.style.overflow='hidden';const fit=()=>{frame.style.transform=root.EduvizeNSPViewportFit.transform(innerWidth,innerHeight,width,height);};fit();root.addEventListener('resize',fit);
 const config=current.projection.config;
 const home=config.pages?.find(page=>page.id==='home');
 // NSP embeds the published page inside a cross-origin preview/player frame.
 // Reading top.innerWidth there throws before the verified kiosk can appear.
 let viewportWidth=root.innerWidth;
 try{viewportWidth=(root.top||root).innerWidth;}catch{}
 const waitForInitialContent=viewportWidth>900&&config.menuLayout!==false&&home?.buttons?.some(button=>button.type==='app'&&button.target===config.defaultApp);
 const started=performance.now();const reveal=()=>{
  if(stopped||!frame.isConnected){loading.remove();return;}
  try{const inner=frame.contentDocument,publicationState=inner?.documentElement?.dataset.kioskPublicationState;
   const content=inner?.defaultView?.EduvizeKioskFramePool?.active()||inner?.getElementById('contentFrame');
   const initialContentReady=!waitForInitialContent||inner?.body?.classList.contains('frame-open')&&!inner.body.classList.contains('frame-loading')&&content&&!content.classList.contains('hidden')&&content.style.opacity==='1';
   // A slow default app must not hide an already verified kiosk forever.
   // Reveal the menu after a short grace period; the child frame can finish
   // loading in place and the other menu buttons remain available.
   const defaultAppGraceExpired=performance.now()-started>5000;
   if(['error','unavailable'].includes(publicationState)||publicationState==='ready'&&(initialContentReady||defaultAppGraceExpired)){
   if(stopped||!frame.isConnected)return;
   frame.style.visibility='visible';loading.remove();return;
  }}catch{}
  if(performance.now()-started>15000)loading.textContent='Kiosek se zatím nepodařilo načíst. Obnovte stránku.';
  root.setTimeout(reveal,performance.now()-started>15000?250:100);
 };root.setTimeout(reveal,0);
 let revision=current.snapshot.publishedRevision;
 const watch=root.EduvizeOutputRuntime.start({appId:'kiosk',outputId:id,render(snapshot){if(snapshot.publishedRevision!==revision){revision=snapshot.publishedRevision;frame.contentWindow.location.replace(url.href);}},clear(){stopped=true;frame.src='about:blank';main.replaceChildren(Object.assign(document.createElement('p'),{textContent:'Výstup není dostupný.'}));paint('unavailable');},onReady(){if(!stopped)paint('ready');},onError:pendingError});
 root.addEventListener('pagehide',()=>{watch.stop();root.removeEventListener('resize',fit);},{once:true});return true;
}
async function resolveLink(value){
 if(stopped||!current)throw Error('Výstup není dostupný.');
 const links=current.snapshot.payload.pages.flatMap(p=>p.content?.sections||[]).map(s=>s.linkAction).filter(Boolean);
 const action=links.find(a=>a.type==='external'&&a.url===value);if(!action)throw Error('Odkaz není součástí publikovaného obsahu.');
 activeChild=null;
 scheduleChildFit();
 const frame=activeFrame();frame.setAttribute('sandbox','allow-scripts allow-forms');frame.setAttribute('allow','');return new URL(action.url);
}
function nestedKioskPage(frame,child){
 try{
  if(!frame||frame.contentWindow!==child)return false;
  const expected=new URL(frame.dataset.currentUrl||frame.src,location.href),loaded=new URL(child.location.href);
  if(expected.href!==loaded.href||loaded.origin!==location.origin||loaded.pathname!=='/eduvize-kiosek/index.html'||!loaded.searchParams.get('embedded_page'))return false;
  if(current)return loaded.searchParams.get('edu-output')===current.snapshot.id&&loaded.searchParams.get('edu-kiosk-viewport')==='1'&&current.snapshot.payload.pages.some(page=>page.id===loaded.searchParams.get('embedded_page'));
  return new URLSearchParams(location.search).get('preview')==='1';
 }catch{return false;}
}
function childOwnsFormat(url){
 const frame=activeFrame();
 if(frame&&nestedKioskPage(frame,frame.contentWindow))return true;
 if(activeChild)return activeChild.url===url;
 return !!frame&&(frame.dataset.currentUrl||frame.src)===url&&previewChild?.id===previewOutputId(frame);
}
function embeddedPresentationFor(child){
 const frame=[activeFrame(),...document.querySelectorAll('iframe.kiosk-cached-frame')].find(value=>value?.contentWindow===child);
 if(stopped||!frame)return null;
 const preparedFrame=frame.classList.contains('kiosk-cached-frame')&&!frame.classList.contains('is-active');
 let published;
 if(nestedKioskPage(frame,child))published=current?.snapshot.presentation;
 else if(preparedFrame){
  const url=frame.dataset.currentUrl||frame.src;
  const canonical=new URL(url,location.href);canonical.searchParams.delete('kiosk_header');
  const prepared=[...preparedActions.values()].find(value=>value.outputId===current?.snapshot.id&&value.revision===current.snapshot.publishedRevision&&value.details.url.href===canonical.href);
  const preview=preparedPreviewSnapshots.get(canonical.searchParams.get('edu-output'));
  const previewValid=new URLSearchParams(location.search).get('preview')==='1'&&preview&&canonical.origin===location.origin&&canonical.pathname===policy(preview.appId).path&&canonical.searchParams.size===1;
  if(child.location.href!==url||!prepared&&!previewValid)return null;
  published=prepared?.details.childPresentation||preview?.presentation;
 }
 else if(activeChild){if((frame.dataset.currentUrl||frame.src)!==activeChild.url)return null;published=activeChild.presentation;}
 else {
  // Administrator preview uses a verified /o/{id} redirect in this same frame.
  const id=previewOutputId(frame);
  if(!id||new URL(child.location.href).searchParams.get('edu-output')!==id)return null;
  if(previewChild?.id===id)published=previewChild.presentation;
 }
 const width=frame.clientWidth,height=frame.clientHeight;
 if(width<240||height<240)return null;
 const orientation=width<height?'portrait':'landscape';
 return {mode:'kiosk',interaction:'interactive',kioskLayout:document.body.classList.contains('menu-layout')?'menu':'tiles',geometry:{registryId:'kiosk-viewport',registryVersion:1,orientation,width,height}};
}
function activateDetails(button,details){
 const {url,sandbox,allow,childPresentation,childOutputId}=details;
 activeChild=['child-output','documents-library'].includes(button.type)?{button,url:url.href,outputId:childOutputId||null,presentation:childPresentation||{mode:'kiosk',interaction:'interactive'}}:null;
 for(const frame of new Set([document.getElementById('contentFrame'),activeFrame()])){frame.setAttribute('sandbox',sandbox);frame.setAttribute('allow',allow);}
 scheduleChildFit();
}
async function resolveDetails(item,activate){
 if(stopped||!current)throw Error('Výstup není dostupný.');const ticket=epoch,s=current.snapshot;
 const button=s.payload.pages.flatMap(p=>p.buttons).find(b=>b.id===item.id);
 if(!button)throw Error('Akce není součástí publikovaného kiosku.');
 let url,childPresentation=null,childOutputId=null,childPublishedRevision=null,sandbox='allow-scripts allow-same-origin allow-forms',allow='autoplay; fullscreen';
 if(button.type==='child-output'){
  const {d,child}=await verifiedChild(button,s,{fresh:true});
  childPresentation=child.presentation;
  url=new URL(d.renderer.url,location.origin);
  childOutputId=child.id;
  childPublishedRevision=child.publishedRevision;
 }else if(button.type==='documents-library'){
  if(!/^[a-f0-9]{32}$/.test(button.publicProfile||''))throw Error('Neplatný školní profil dokumentů.');
  url=new URL('/display',location.origin);
  url.searchParams.set('edu-profile',button.publicProfile);
  url.searchParams.set('viewMode','kiosk');
  url.searchParams.set('interaction','interactive');
  url.searchParams.set('output','kiosk');
 }else if(button.type==='external'){url=new URL(button.url);sandbox='allow-scripts allow-forms';allow='';}
 else if(button.type==='unassigned-document'){url=new URL('/eduvize-kiosek/document-unassigned.html',location.origin);sandbox='';allow='';}
 else if(button.type==='media'){const m=s.media.find(m=>m.id===button.mediaId);if(!m||m.url!=='/api/public/v1/outputs/'+s.id+'/media/'+m.id)throw Error('Médium není součástí výstupu.');const presentation=root.EduvizeKioskNativePublication.mediaPresentation(s,m,location.origin);url=new URL(presentation.url);sandbox=presentation.sandbox;allow='';}
 else throw Error('Neplatná cílová akce.');
 if(ticket!==epoch||stopped)throw Error('Publikace se změnila.');
 const details={url,sandbox,allow,childPresentation,childOutputId,childPublishedRevision};
 if(activate)activateDetails(button,details);
 return details;
}
function resolve(item){return resolveDetails(item,true).then(result=>result.url);}
async function prepare(item,{fresh=false}={}){
 const snapshot=current?.snapshot,cached=preparedActions.get(item.id);
 if(!fresh&&snapshot&&cached?.outputId===snapshot.id&&cached.revision===snapshot.publishedRevision)return cached.details;
 if(pendingPrepared.has(item.id))return pendingPrepared.get(item.id);
 const task=resolveDetails(item,false).then(details=>{
  if(current?.snapshot.id===snapshot.id&&current.snapshot.publishedRevision===snapshot.publishedRevision)preparedActions.set(item.id,{outputId:snapshot.id,revision:snapshot.publishedRevision,verifiedAt:Date.now(),details});
  return details;
 }).finally(()=>{if(pendingPrepared.get(item.id)===task)pendingPrepared.delete(item.id);});
 pendingPrepared.set(item.id,task);return task;
}
async function refreshPrepared(){
 if(stopped||backgroundVerificationRunning||!current)return;
 backgroundVerificationRunning=true;lastBackgroundVerification=Date.now();
 const snapshot=current.snapshot,items=snapshot.payload.pages.flatMap(page=>page.buttons).filter(button=>button.type==='child-output'&&preparedActions.has(button.id));
 let cursor=0;
 try{await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{while(!stopped&&current?.snapshot.id===snapshot.id&&current.snapshot.publishedRevision===snapshot.publishedRevision&&cursor<items.length){try{await prepare(items[cursor++],{fresh:true});}catch{}}}));}
 finally{backgroundVerificationRunning=false;}
}
function activatePrepared(item,url){
 const prepared=preparedActions.get(item.id),s=current?.snapshot;
 const actual=new URL(url,location.href),canonical=new URL(actual);
 canonical.searchParams.delete('kiosk_header');
 const original=prepared?.details.url;
 const localProxy=original?.protocol==='https:'&&original.hostname==='www.zskomtu.cz'&&!original.port&&!original.username&&!original.password?new URL('/kiosk-web/zskomtu'+original.pathname+original.search+original.hash,location.origin):null;
 if(stopped||!prepared||!s||prepared.outputId!==s.id||prepared.revision!==s.publishedRevision||canonical.href!==original.href&&canonical.href!==localProxy?.href)throw Error('Připravený obsah se změnil.');
 const button=s.payload.pages.flatMap(p=>p.buttons).find(b=>b.id===item.id);
 if(!button)throw Error('Akce není součástí publikovaného kiosku.');
 activateDetails(button,{...prepared.details,url:actual});
 return actual;
}
function activatePreparedPreview(url){
 const target=new URL(url,location.href),id=target.searchParams.get('edu-output');
 const cached=preparedPreviewSnapshots.get(id);
 if(!cached||target.origin!==location.origin||target.pathname!==policy(cached.appId).path)throw Error('Připravený náhled se změnil.');
 previewChild={id,appId:cached.appId,presentation:cached.presentation};
 for(const frame of new Set([document.getElementById('contentFrame'),activeFrame()])){frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms');frame.setAttribute('allow','autoplay; fullscreen');}
 scheduleChildFit();
 return target;
}
async function verifyActiveChild(){
 const active=activeChild,ticket=epoch;if(stopped||!active||activeFrame().src!==active.url)return;
 try{
  if(active.button.type==='documents-library'){
   const response=await fetch('/api/documents?edu-profile='+encodeURIComponent(active.button.publicProfile),{credentials:'same-origin',cache:'no-store'});
   if(!response.ok||!response.headers.get('content-type')?.includes('application/json')){const error=Error('Dokumenty nejsou dostupné.');error.status=response.ok?403:response.status;throw error;}
  }else{const s=current.snapshot;await client.getPublicChildDescriptor({parentOutputId:s.id,refId:active.button.refId,appId:active.button.appId,parentPublishedRevision:s.publishedRevision,policy:policy(active.button.appId)});}
 }catch(error){if(ticket===epoch&&!stopped&&activeChild===active&&[402,403,404,410].includes(error?.status))childUnavailable();}
}
function childControlItems(doc,appId){
 remoteControls=[];
 const seen=new Set();
 for(const element of doc.querySelectorAll('button,[role="button"]')){
  if(remoteControls.length>=80)break;
  if(element.disabled||element.getAttribute('aria-disabled')==='true'||element.closest('[hidden],[aria-hidden="true"],.hidden'))continue;
  const style=doc.defaultView.getComputedStyle(element);
  if(style.display==='none'||style.visibility==='hidden'||!element.getClientRects().length)continue;
  const semantic=element.querySelector('.doc-title,.tile-title,strong,h3');
  const page=appId==='documents'&&element.matches('.pdf-page[role="button"]')?Number(element.dataset.page)+1:null;
  const label=(Number.isInteger(page)&&page>0?'Zvětšit stránku '+page:element.getAttribute('aria-label')||element.getAttribute('title')||semantic?.textContent||element.textContent||'').trim().replace(/\s+/g,' ').slice(0,100);
  if(!label||seen.has(element))continue;
  seen.add(element);remoteControls.push({element,label});
 }
 return remoteControls.map((entry,index)=>({id:'control:'+index,label:entry.label,active:entry.element.getAttribute('aria-pressed')==='true'}));
}
function childDetail(doc,appId){
 if(appId==='documents'&&doc.querySelector('.viewer .pdf-page')){
  const zoom=doc.querySelector('.edu-document-zoom')?.textContent?.trim();
  if(zoom)return ('Měřítko '+zoom).slice(0,100);
 }
 return '';
}
function previewRemoteSnapshot(){
 remoteControls=[];
 const frame=activeFrame(),id=frame&&previewOutputId(frame);
 if(!id||previewChild?.id!==id||frame.classList.contains('hidden'))return null;
 try{
  const doc=frame.contentDocument,url=doc?.location&&new URL(doc.location.href);
  if(url?.origin!==location.origin||url.pathname!==policy(previewChild.appId).path||url.searchParams.get('edu-output')!==id||doc.readyState==='loading')return {activeRefId:id,items:[],detail:'Načítám otevřenou stránku…'};
  return {activeRefId:id,items:childControlItems(doc,previewChild.appId),detail:childDetail(doc,previewChild.appId)};
 }catch{return {activeRefId:id,items:[],detail:'Načítám otevřenou stránku…'};}
}
function activatePreviewControl(id){
 const match=/^control:(\d{1,2})$/.exec(id),snapshot=match&&previewRemoteSnapshot(),entry=match&&remoteControls[Number(match[1])];
 if(snapshot&&entry&&snapshot.items.some(item=>item.id===id&&item.label===entry.label))entry.element.click();
}
function visiblePublishedMenuItems(limit=80){
 const buttons=[...document.querySelectorAll('#tiles button.tile')].filter(b=>!b.disabled).slice(0,limit);
 return current.projection.remoteItems(buttons.map(b=>({id:b.dataset.publicationButtonId,label:(current.snapshot.payload.pages.flatMap(p=>p.buttons).find(x=>x.id===b.dataset.publicationButtonId)?.label||({'menu-next':'Další','menu-previous':'Zpět'})[b.dataset.publicationButtonId]||'').trim().slice(0,100),active:b.classList.contains('active')})));
}
function remoteSnapshot(){
 if(stopped||!current)throw Error('Výstup není dostupný.');
 const frame=activeFrame();
 const open=!!frame&&!frame.classList.contains('hidden')&&document.body.classList.contains('frame-open');
 const child=open&&activeChild&&(frame.dataset.currentUrl||frame.src)===activeChild.url?activeChild:null;
 const navigation=[{id:'home',label:'Domů',active:!open}];
 if(open)navigation.push({id:'back',label:'Zpět',active:false});
 remoteControls=[];
 if(child){
  let detail='Načítám otevřenou stránku…';
  try{
   const doc=frame.contentDocument;
   const childUrl=doc?.location&&new URL(doc.location.href),publishedUrl=new URL(child.url);
   if(childUrl?.origin===location.origin&&childUrl.pathname===publishedUrl.pathname&&childUrl.searchParams.get('edu-output')===child.outputId&&doc.readyState!=='loading'){
    childControlItems(doc,child.button.appId);
    detail=childDetail(doc,child.button.appId);
   }
  }catch{} // External pages expose only Kiosk navigation.
  const controls=remoteControls.map((entry,index)=>({id:'control:'+index,label:entry.label,active:entry.element.getAttribute('aria-pressed')==='true'}));
  const menu=document.body.classList.contains('menu-layout')?visiblePublishedMenuItems(Math.max(0,100-navigation.length-controls.length)):[];
  const items=navigation.concat(menu,controls);
  return {title:((current.snapshot.payload.title||'Kiosek')+' · '+child.button.label).slice(0,100),detail,activeRefId:child.button.refId,items};
 }
 const menu=(!open||document.body.classList.contains('menu-layout'))?visiblePublishedMenuItems(80):[];
 return {title:current.snapshot.payload.title||'Kiosek',items:navigation.concat(menu)};
}
function activate(id){if(stopped)return;if(id==='home'){host.activity();document.getElementById('home').click();return;}if(id==='back'){host.activity();document.getElementById('back').click();return;}const match=/^control:(\d{1,2})$/.exec(id);if(match){const snapshot=remoteSnapshot(),entry=remoteControls[Number(match[1])];if(snapshot.activeRefId&&entry&&snapshot.items.some(item=>item.id===id&&item.label===entry.label)){host.activity();entry.element.click();}return;}const b=[...document.querySelectorAll('#tiles button.tile')].find(b=>!b.disabled&&b.dataset.publicationButtonId===id);if(b){host.activity();b.click();}}
function attach(native){
 if(host||!current)throw Error('Neplatná inicializace přehrávače.');host=native;
 runtime=root.EduvizeOutputRuntime.start({appId:'kiosk',outputId:current.snapshot.id,render(snapshot){if(stopped)return;if(snapshot.publishedRevision!==current.snapshot.publishedRevision){activeChild=null;epoch++;root.dispatchEvent(new Event('eduvize-kiosk-remote-stop'));}if(snapshot.publishedRevision!==current.snapshot.publishedRevision){warmChildren.clear();warmValues.clear();preparedActions.clear();pendingPrepared.clear();}current={snapshot,projection:project(snapshot)};native.apply(structuredClone(current.projection.config));root.setTimeout(warmAll,0);},clear,onReady(){if(stopped)return;paint('ready');void verifyActiveChild();if(Date.now()-lastBackgroundVerification>=45000)void refreshPrepared();},onError:pendingError});
 root.addEventListener('pagehide',()=>{runtime.stop();clear();},{once:true});
}
root.EduvizeKioskCanonicalRuntime=Object.freeze({load,wrap,resolve,prepare,activatePrepared,activatePreparedPreview,resolveLink,attach,activate,remoteSnapshot,previewRemoteSnapshot,activatePreviewControl,unavailable:childUnavailable,childOwnsFormat,embeddedPresentationFor,preparePreview,primePreview,warmValue:readWarm,warmData:warmDataForPath,identity:()=>!stopped&&current?.projection.identity});
})(window);
