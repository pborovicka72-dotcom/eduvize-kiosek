/* Prepared published application frames for instantaneous kiosk menu switches. */
(function(root){'use strict';
 const base=()=>document.getElementById('contentFrame');
 const entries=new Map();
 let active=null,revision='',queue=[],running=0;
 function hide(entry){if(!entry)return;entry.frame.classList.remove('is-active');entry.frame.style.opacity='0';entry.frame.style.pointerEvents='none';}
 function remove(entry){hide(entry);entry.frame.remove();entries.delete(entry.key);}
 function reset(nextRevision){
  if(nextRevision===revision)return;
  revision=nextRevision;queue=[];active=null;
  for(const entry of entries.values())remove(entry);
 }
 function deactivate(){hide(active);active=null;base().classList.remove('hidden');}
 function current(){return active?.frame||base();}
 function readyUrl(item){
  const key=item.id||[item.type,item.target,item.appUrl].join(':');
  const entry=entries.get(key);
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
  const limit=new URL(location.href).searchParams.get('preview')==='1'?2:3;
  while(running<limit&&queue.length){
   const job=queue.shift();running++;
   Promise.resolve().then(job).catch(()=>{}).finally(()=>{running--;pump();});
  }
 }
 function warm(items,resolve,readyCheck){
  if(!document.body.classList.contains('menu-layout'))return;
  const wanted=new Set(items.filter(item=>item.type==='app'||item.type==='document').map(item=>item.id||[item.type,item.target,item.appUrl].join(':')));
  for(const entry of entries.values())if(entry!==active&&!wanted.has(entry.key))remove(entry);
  for(const item of items){
   if(item.type!=='app'&&item.type!=='document')continue;
   const key=item.id||[item.type,item.target,item.appUrl].join(':');
   if(entries.has(key))continue;
   const entry={key,revision,frame:null,url:'',ready:false};entries.set(key,entry);
   queue.push(async()=>{
    const details=await resolve(item);
    if(entry.revision!==revision||!entries.has(key)||!details?.url)return;
    const url=details.url.href||String(details.url);
    if(new URL(url,location.href).origin!==location.origin){entries.delete(key);return;}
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
    // Continue preparing the next button while this iframe finishes loading.
    // Waiting here made two slow sources block every other menu button.
    void new Promise((finish,reject)=>{
     let timer,loaded=false,settled=false,deadline=Date.now()+90000;
     const check=()=>{
      if(settled)return;
      if(entry.revision!==revision||!entries.has(key)){settled=true;clearTimeout(timer);reject(Error('Publication changed'));return;}
      if(loaded&&readyCheck(frame)){settled=true;clearTimeout(timer);entry.ready=true;finish();return;}
      if(Date.now()>deadline){settled=true;clearTimeout(timer);reject(Error('Application did not become ready'));return;}
      timer=setTimeout(check,120);
     };
     frame.addEventListener('load',()=>{loaded=true;check();},{once:true});
     timer=setTimeout(check,120);
    }).catch(()=>{if(entries.get(key)===entry)remove(entry);});
   });
  }
  pump();
 }
 root.EduvizeKioskFramePool=Object.freeze({active:current,activate,deactivate,reset,warm,readyUrl});
})(window);
