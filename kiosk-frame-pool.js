/* Prepared published application frames for instantaneous kiosk menu switches. */
(function(root){'use strict';
 const base=()=>document.getElementById('contentFrame');
 const entries=new Map();
 let active=null,revision='',queue=[],running=0;
 const eligible=item=>['app','document','image','url','page'].includes(item.type);
 const key=item=>item.id||[item.type,item.target,item.appUrl].join(':');
 function report(entry,status,message=''){
  entry.status=status;
  root.dispatchEvent(new CustomEvent('eduvize-kiosk-frame-state',{detail:{item:entry.item,status,message}}));
 }
 function hide(entry){if(!entry?.frame)return;entry.frame.classList.remove('is-active');entry.frame.style.opacity='0';entry.frame.style.pointerEvents='none';}
 function remove(entry){hide(entry);entry.frame?.remove();entries.delete(entry.key);}
 function reset(nextRevision){
  if(nextRevision===revision)return;
  revision=nextRevision;queue=[];active=null;
  for(const entry of entries.values())remove(entry);
 }
 function deactivate(){hide(active);active=null;base().classList.remove('hidden');}
 function current(){return active?.frame||base();}
 function readyUrl(item){
  const entry=entries.get(key(item));
  return entry?.ready&&entry.revision===revision?new URL(entry.url,location.href):null;
 }
 function activate(url){
  const entry=[...entries.values()].find(value=>value.ready&&value.url===url&&value.revision===revision);
  if(!entry)return false;
  hide(active);active=entry;
  entry.frame.dataset.currentUrl=url;
  entry.frame.classList.remove('hidden');
  entry.frame.classList.add('is-active');entry.frame.style.opacity='1';entry.frame.style.pointerEvents='auto';
  base().classList.add('hidden');
  return true;
 }
 function pump(){
  const limit=4;
  while(running<limit&&queue.length){
   const job=queue.shift();running++;
   Promise.resolve().then(job).catch(()=>{}).finally(()=>{running--;pump();});
  }
 }
 function warm(items,resolve,readyCheck){
  const wanted=new Set(items.filter(eligible).map(key));
  for(const entry of entries.values())if(entry!==active&&!wanted.has(entry.key))remove(entry);
  for(const item of items){
   if(!eligible(item))continue;
   const itemKey=key(item);
   if(entries.has(itemKey))continue;
   const entry={key:itemKey,item,revision,frame:null,url:'',ready:false,status:'pending'};entries.set(itemKey,entry);
   queue.push(async()=>{
    let details;
    try{details=await resolve(item);}catch(error){if(entries.get(itemKey)===entry)report(entry,'error',error.message);return;}
    if(entry.revision!==revision||!entries.has(itemKey))return;
    if(!details?.url){report(entry,'error','Obsah není dostupný.');return;}
    const url=details.url.href||String(details.url);
    if(new URL(url,location.href).origin!==location.origin){entries.delete(itemKey);return;}
    const frame=document.createElement('iframe');
    frame.className='kiosk-cached-frame';frame.title=item.label||'Připravená aplikace';
    frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.setAttribute('scrolling','yes');
    frame.setAttribute('sandbox',details.sandbox||'allow-scripts allow-same-origin allow-forms');
    frame.setAttribute('allow',details.allow||'autoplay; fullscreen');
    frame.style.opacity='0';frame.style.pointerEvents='none';
    entry.frame=frame;entry.url=url;
    document.querySelector('.wrap').append(frame);
    frame.src=url;
    await new Promise((finish,reject)=>{
     let timer,loaded=false,settled=false,deadline=Date.now()+12000;
     const check=()=>{
      if(settled)return;
      if(entry.revision!==revision||!entries.has(itemKey)){settled=true;clearTimeout(timer);reject(Error('Publication changed'));return;}
      if(loaded&&readyCheck(frame)){settled=true;clearTimeout(timer);entry.ready=true;report(entry,'ready');finish();return;}
      if(Date.now()>deadline){settled=true;clearTimeout(timer);reject(Error('Application did not become ready'));return;}
      timer=setTimeout(check,120);
     };
     frame.addEventListener('load',()=>{loaded=true;check();},{once:true});
     timer=setTimeout(check,120);
    }).catch(error=>{if(entries.get(itemKey)===entry){remove(entry);report(entry,'error',error.message);}});
   });
  }
  pump();
 }
 root.EduvizeKioskFramePool=Object.freeze({active:current,activate,deactivate,reset,warm,readyUrl});
})(window);
