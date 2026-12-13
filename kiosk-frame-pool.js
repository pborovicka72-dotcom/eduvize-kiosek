/* One prepared target per button. Frames are created only when the visitor opens them. */
(function(root){'use strict';
 const base=()=>document.getElementById('contentFrame');
 const entries=new Map();
 let active=null,revision='',queue=[],running=0;
 const eligible=item=>['app','document','image','url','page'].includes(item.type);
 const key=item=>item.id||[item.type,item.target,item.appUrl].join(':');
 const signature=item=>JSON.stringify([item.type,item.target,item.appUrl,item.previewError]);
 function report(entry,status,message=''){
  entry.status=status;
  root.dispatchEvent(new CustomEvent('eduvize-kiosk-frame-state',{detail:{item:entry.item,status,message}}));
 }
 function hide(entry){if(!entry?.frame)return;entry.frame.classList.remove('is-active');entry.frame.style.opacity='0';entry.frame.style.pointerEvents='none';}
 function remove(entry){hide(entry);entry.frame?.remove();entries.delete(entry.key);if(active===entry)active=null;}
 function reset(nextRevision){
  if(nextRevision===revision)return;
  revision=nextRevision;queue=[];active=null;
  for(const entry of entries.values())remove(entry);
 }
 function deactivate(){hide(active);active=null;base().classList.remove('hidden');}
 function current(){return active?.frame||base();}
 function readyUrl(item){
  const entry=entries.get(key(item));
  return entry?.status==='ready'&&entry.revision===revision&&entry.signature===signature(item)?new URL(entry.url,location.href):null;
 }
 function activate(url){
  const entry=[...entries.values()].find(value=>value.status==='ready'&&value.url===url&&value.revision===revision);
  if(!entry)return false;
  if(!entry.frame){
   const frame=document.createElement('iframe');
   frame.className='kiosk-cached-frame';frame.title=entry.item.label||'Otevřený obsah';
   frame.referrerPolicy='strict-origin-when-cross-origin';frame.setAttribute('scrolling','yes');
   frame.setAttribute('sandbox',entry.details.sandbox||'allow-scripts allow-same-origin allow-forms');
   frame.setAttribute('allow',entry.details.allow||'autoplay; fullscreen');
   frame.style.opacity='0';frame.style.pointerEvents='none';entry.frame=frame;
   const wrap=document.querySelector('.wrap');wrap.insertBefore(frame,document.getElementById('navigationActions'));frame.src=url;
  }
  hide(active);active=entry;
  entry.frame.dataset.currentUrl=url;entry.frame.classList.remove('hidden');
  entry.frame.classList.add('is-active');entry.frame.style.opacity='1';entry.frame.style.pointerEvents='auto';
  base().classList.add('hidden');return true;
 }
 function pump(){
  const limit=6;
  while(running<limit&&queue.length){
   const job=queue.shift();running++;
   Promise.resolve().then(job).catch(()=>{}).finally(()=>{running--;pump();});
  }
 }
 function warm(items,resolve){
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
    entry.url=url.href;entry.details=details;report(entry,'ready');
   });
  }
  pump();
 }
 root.EduvizeKioskFramePool=Object.freeze({active:current,activate,deactivate,reset,warm,readyUrl});
})(window);
