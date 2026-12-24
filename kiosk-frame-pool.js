/* One prepared, rendered target per button. Activation only reveals its frame. */
(function(root){'use strict';
 const base=()=>document.getElementById('contentFrame');
 const entries=new Map();
 let active=null,revision='',queue=[],running=0;
 // A signage-sized publication runs inside a scaled viewport on phones.
 // Keeping several hidden 4K documents alive exhausts mobile WebKit.
 function constrainedHost(){
  try{return (root.top||root).innerWidth<=900;}catch{return root.innerWidth<=900;}
 }
 // Render PDFs only after the final kiosk content rectangle is assigned.
 const eligible=item=>['app','image','url','page'].includes(item.type);
 const key=item=>item.id||[item.type,item.target,item.appUrl].join(':');
 const signature=item=>JSON.stringify([item.type,item.target,item.appUrl,item.previewError]);
 function report(entry,status,message=''){
  entry.status=status;
  root.dispatchEvent(new CustomEvent('eduvize-kiosk-frame-state',{detail:{item:entry.item,status,message}}));
 }
 function hide(entry){if(!entry?.frame)return;entry.frame.classList.remove('is-active');entry.frame.style.opacity='0';entry.frame.style.pointerEvents='none';}
 function remove(entry){hide(entry);clearTimeout(entry.checkTimer);entry.frame?.remove();entries.delete(entry.key);if(active===entry)active=null;}
 function reset(nextRevision){
  if(nextRevision===revision)return;
  revision=nextRevision;queue=[];active=null;
  for(const entry of entries.values())remove(entry);
 }
 function suspend(){queue=[];for(const entry of [...entries.values()])remove(entry);}
 function deactivate(){hide(active);active=null;base().classList.remove('hidden');base().style.opacity='';base().style.pointerEvents='';}
 function current(){return active?.frame||base();}
 function readyUrl(item,latestDetails){
  const entry=entries.get(key(item));
  if(entry&&latestDetails&&(entry.url!==new URL(latestDetails.url,location.href).href||entry.details?.childOutputId!==latestDetails.childOutputId||entry.details?.childPublishedRevision!==latestDetails.childPublishedRevision)){
   remove(entry);
   return null;
  }
  return entry?.url&&entry.status!=='error'&&entry.revision===revision&&entry.signature===signature(item)?new URL(entry.url,location.href):null;
 }
 function isReady(url){return [...entries.values()].some(entry=>entry.url===url&&entry.status==='ready'&&entry.revision===revision);}
 function syncRect(){
  if(!active?.frame||document.body.classList.contains('menu-layout'))return;
  const rect=base().getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const scale=document.body.classList.contains('zoom-frame')?Number(getComputedStyle(document.documentElement).getPropertyValue('--embedded-scale'))||1:1;
  Object.assign(active.frame.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width/scale+'px',height:rect.height/scale+'px',transform:scale===1?'':'scale('+scale+')',transformOrigin:'top left'});
 }
 root.addEventListener('resize',syncRect);
 function activate(url){
  const entry=[...entries.values()].find(value=>value.status!=='error'&&value.url===url&&value.revision===revision);
  if(!entry)return false;
  hide(active);active=entry;
  entry.frame.dataset.currentUrl=url;entry.frame.classList.remove('hidden');
  entry.frame.classList.add('is-active');entry.frame.style.opacity='1';entry.frame.style.pointerEvents='auto';
  if(document.body.classList.contains('menu-layout'))base().classList.add('hidden');
  else{base().classList.remove('hidden');base().style.opacity='0';base().style.pointerEvents='none';requestAnimationFrame(syncRect);}
  return true;
 }
 function pump(){
  const limit=6;
  while(running<limit&&queue.length){
   const job=queue.shift();running++;
   Promise.resolve().then(job).catch(()=>{}).finally(()=>{running--;pump();});
  }
 }
 function warm(items,resolve,readyCheck=()=>true){
  if(constrainedHost()){suspend();return;}
  const wanted=new Set(items.filter(eligible).map(key));
  for(const entry of entries.values())if(entry!==active&&(!wanted.has(entry.key)||entry.signature!==signature(items.find(item=>key(item)===entry.key))))remove(entry);
  for(const item of items){
   if(!eligible(item))continue;
   const itemKey=key(item),itemSignature=signature(item);
   if(entries.has(itemKey))continue;
   const entry={key:itemKey,item,signature:itemSignature,revision,url:'',details:null,frame:null,status:'pending'};entries.set(itemKey,entry);
   queue.push(async()=>{
    let details;
    try{details=await resolve(item);}catch(error){if(entries.get(itemKey)===entry)report(entry,'error',error.message);return;}
    if(entry.revision!==revision||entries.get(itemKey)!==entry)return;
    if(!details?.url){report(entry,'error','Obsah není dostupný.');return;}
    const url=new URL(details.url,location.href);
    if(url.origin!==location.origin){report(entry,'error','Tento obsah se otevírá přímo.');return;}
    entry.url=url.href;entry.details=details;
    const frame=document.createElement('iframe');
    frame.className='kiosk-cached-frame';frame.title=item.label||'Otevřený obsah';
    frame.referrerPolicy='strict-origin-when-cross-origin';frame.setAttribute('scrolling','yes');
    frame.setAttribute('sandbox',details.sandbox||'allow-scripts allow-same-origin allow-forms');
    frame.setAttribute('allow',details.allow||'autoplay; fullscreen');frame.allowFullscreen=true;
    frame.style.opacity='0';frame.style.pointerEvents='none';entry.frame=frame;
    const wrap=document.querySelector('.wrap');wrap.insertBefore(frame,document.getElementById('navigationActions'));
    const loadingStarted=Date.now();
    function check(){
     if(entries.get(itemKey)!==entry||entry.status==='ready')return;
     clearTimeout(entry.checkTimer);
     try{if(readyCheck(frame)){report(entry,'ready');return;}}catch{}
     if(Date.now()-loadingStarted>20000){report(entry,'error','Obsah se nepodařilo připravit. Zkuste tlačítko znovu.');return;}
     entry.checkTimer=setTimeout(check,150);
    }
    frame.addEventListener('load',check);
    report(entry,'loading');frame.src=url.href;
   });
  }
  pump();
 }
 root.EduvizeKioskFramePool=Object.freeze({active:current,activate,deactivate,reset,suspend,warm,readyUrl,isReady,syncRect});
})(window);
