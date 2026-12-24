/* Idle media overlay with its own enlarged pairing QR. */
(function(root){'use strict';
 function mount(initial,getLast,markActivity){
  const layer=document.createElement('div'),image=document.createElement('img'),video=document.createElement('video'),controls=document.createElement('div'),qr=document.createElement('img'),prompt=document.createElement('p');
  layer.id='kioskScreenSaver';layer.hidden=true;layer.setAttribute('role','presentation');
  image.alt='';image.hidden=true;video.hidden=true;video.muted=true;video.loop=true;video.playsInline=true;video.preload='none';video.controls=false;
  controls.className='kiosk-screen-saver__controls';qr.className='kiosk-screen-saver__qr';qr.alt='QR kód pro ovládání kiosku telefonem';qr.hidden=true;
  prompt.className='kiosk-screen-saver__prompt';prompt.hidden=true;
  controls.append(qr,prompt);layer.append(image,video,controls);document.body.append(layer);
  let config=null,connected=false,failed=false,stopped=false,mediaUrl='',preparing=false;
  const mediaPath=/^\/api\/public\/v1\/outputs\/[a-f0-9]{32}\/media\/[a-f0-9]{32}$/;
  function validUrl(value){if(typeof value!=='string')return null;try{const url=new URL(value,location.origin);return url.origin===location.origin&&mediaPath.test(url.pathname)?url.href:null;}catch{return null;}}
  const valid=value=>{
   const saver=value?.screenSaver;
   if(!saver||!['image','video'].includes(saver.mode)||!Number.isInteger(saver.idleSeconds)||saver.idleSeconds<5||saver.idleSeconds>86400)return null;
   if(saver.urls&&typeof saver.urls==='object'&&Object.keys(saver.urls).length===2){const landscape=validUrl(saver.urls.landscape),portrait=validUrl(saver.urls.portrait);return landscape&&portrait?{...saver,urls:{landscape,portrait}}:null;}
   const url=validUrl(saver.url);return url?{...saver,url}:null;
  };
  function hide(){preparing=false;layer.classList.remove('is-preparing');if(layer.hidden)return;layer.hidden=true;video.pause();qr.hidden=true;}
  function activity(){hide();}
  layer.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();markActivity();},true);
  layer.addEventListener('touchstart',event=>{event.preventDefault();event.stopPropagation();markActivity();},{capture:true,passive:false});
  root.addEventListener('eduvize-kiosk-remote-connected',()=>{connected=true;hide();});
  root.addEventListener('eduvize-kiosk-remote-disconnected',()=>{connected=false;});
  video.addEventListener('error',()=>{failed=true;hide();});
  image.addEventListener('error',()=>{failed=true;hide();});
  function selectedUrl(){return config.urls?config.urls[innerHeight>innerWidth?'portrait':'landscape']:config.url;}
  function syncQR(){
   const source=document.querySelector('.kiosk-remote-pair .kiosk-remote-qr');
   const url=source&&!source.hidden?source.querySelector('img')?.src:'';
   qr.hidden=!url;
   if(url&&qr.src!==url)qr.src=url;
  }
  function renderMedia(){
   const url=selectedUrl();
   if(config.mode==='image'&&image.src!==url)image.src=url;
   if(config.mode==='video'){
    if(mediaUrl!==url){video.src=url;mediaUrl=url;}
    void video.play().then(()=>{if(preparing&&!layer.hidden&&mediaUrl===url){preparing=false;layer.classList.remove('is-preparing');}}).catch(()=>{failed=true;hide();});
   }
  }
  function show(){
   if(!config||failed||connected||stopped||!layer.hidden)return;
   preparing=config.mode==='video';layer.classList.toggle('is-preparing',preparing);layer.hidden=false;
   prompt.textContent=config.prompt||'';prompt.hidden=!prompt.textContent;
   image.hidden=config.mode!=='image';video.hidden=config.mode!=='video';
   syncQR();
   renderMedia();
  }
  root.addEventListener('resize',()=>{if(config&&!layer.hidden)renderMedia();});
  function setConfig(value){hide();config=valid(value);failed=false;mediaUrl='';image.removeAttribute('src');video.removeAttribute('src');video.load();}
  const observed=new WeakSet();
  function watch(frame,depth=0){
   if(depth>3)return;
   try{const doc=frame.contentDocument;if(!doc)return;
    if(!observed.has(doc)){observed.add(doc);for(const event of ['pointerdown','keydown','touchstart'])doc.addEventListener(event,markActivity,{capture:true,passive:true});}
    for(const nested of doc.querySelectorAll('iframe'))watch(nested,depth+1);
   }catch{}
  }
  const timer=setInterval(()=>{
   if(!config||stopped)return;
   if(!layer.hidden)syncQR();
   for(const frame of document.querySelectorAll('iframe'))watch(frame);
   const active=document.getElementById('contentFrame');
   if(active&&!active.classList.contains('hidden'))try{if(new URL(active.src).origin!==location.origin)return;}catch{}
   if(!connected&&!failed&&Date.now()-getLast()>=config.idleSeconds*1000)show();
  },1000);
  setConfig(initial);
  return {activity,setConfig,stop(){stopped=true;hide();clearInterval(timer);video.removeAttribute('src');video.load();}};
 }
 root.EduvizeKioskScreenSaver=Object.freeze({mount});
})(window);
