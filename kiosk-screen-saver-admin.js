/* Kiosk screen saver media uses profile-scoped Documents storage. */
(function(root){'use strict';
 function mount(onChange){
  const find=id=>document.getElementById(id);
  const mode=find('screenSaverMode'),delay=find('screenSaverDelay'),prompt=find('screenSaverPrompt');
  const editorFields=find('screenSaverEditorFields');
  const status=find('screenSaverStatus');
  const previewDialog=find('screenSaverPreviewDialog'),previewCanvas=previewDialog.querySelector('.screen-saver-preview__canvas');
  const previewImage=find('screenSaverPreviewImage'),previewVideo=find('screenSaverPreviewVideo');
  const previewPrompt=find('screenSaverPreviewPrompt'),previewError=find('screenSaverPreviewError'),previewHeading=find('screenSaverPreviewHeading'),previewToggle=find('screenSaverPreviewToggle');
  const variants={
   landscape:{label:'na šířku',select:find('screenSaverLandscapeDocument'),preview:find('screenSaverLandscapePreview'),clear:find('screenSaverLandscapeClear'),remove:find('screenSaverLandscapeRemove'),selected:''},
   portrait:{label:'na výšku',select:find('screenSaverPortraitDocument'),preview:find('screenSaverPortraitPreview'),clear:find('screenSaverPortraitClear'),remove:find('screenSaverPortraitRemove'),selected:''}
  };
  const upload={form:find('screenSaverUpload'),file:find('screenSaverFile'),category:find('screenSaverCategory'),button:find('screenSaverUploadButton'),progress:find('screenSaverProgress'),bar:find('screenSaverProgressBar'),message:find('screenSaverUploadMessage')};
  let documents=[],busy=false,loadedProfile='';
  function profile(){return root.EduvizeAdminAuth?.status()?.profileId||'';}
  const allowed=(doc,kind)=>kind==='image'?['image/png','image/jpeg','image/webp'].includes(doc.mime)||/\.(?:png|jpe?g|webp)$/i.test(doc.name||''):kind==='video'?['video/mp4','video/webm'].includes(doc.mime)||/\.(?:mp4|webm)$/i.test(doc.name||''):false;
  function options(){
   const enabled=mode.value!=='off';
   editorFields.hidden=!enabled;
   delay.disabled=!enabled;prompt.disabled=!enabled;
   for(const variant of Object.values(variants)){
    const current=variant.selected;
    variant.select.replaceChildren(new Option('Vyberte soubor…',''));
    for(const doc of documents.filter(doc=>mode.value==='off'?allowed(doc,'image')||allowed(doc,'video'):allowed(doc,mode.value)))variant.select.append(new Option(doc.name,String(doc.id)));
    if(current&&!Array.from(variant.select.options).some(option=>option.value===current))variant.select.append(new Option('Dříve vybraný soubor',current));
    variant.select.value=current;
    variant.select.disabled=busy;
    variant.preview.disabled=!current||busy;
    variant.clear.disabled=!current||busy;
    variant.remove.disabled=!current||busy;
   }
   for(const field of [upload.file,upload.category,upload.button])field.disabled=busy;
   upload.file.accept=mode.value==='video'?'.mp4,.webm':mode.value==='image'?'.png,.jpg,.jpeg,.webp':'.png,.jpg,.jpeg,.webp,.mp4,.webm';
  }
  function get(){
   const seconds=Math.min(86400,Math.max(5,Math.round(Number(delay.value)||120)));
   delay.value=String(seconds);
   return {mode:mode.value,idleSeconds:seconds,prompt:prompt.value.trim(),landscapeDocumentId:variants.landscape.selected,portraitDocumentId:variants.portrait.selected};
  }
  function set(value){
   const saver=value||{};
   if(profile()!==loadedProfile)documents=[];
   mode.value=['image','video'].includes(saver.mode)?saver.mode:'off';
   delay.value=Number.isInteger(saver.idleSeconds)&&saver.idleSeconds>=5?saver.idleSeconds:120;
   prompt.value=saver.prompt||'';
   variants.landscape.selected=saver.landscapeDocumentId||saver.documentId||'';
   variants.portrait.selected=saver.portraitDocumentId||'';
   options();
  }
  async function refresh(){
   if(busy)return;busy=true;status.textContent='Načítám soubory…';
   const requestedProfile=profile();
   try{
    await root.EduvizeAdminAuth.ready;
    const profileId=profile();
    if(!profileId)throw Error('Nejprve vyberte profil školy.');
    const response=await fetch('/api/documents?scope=kiosk&edu-profile='+encodeURIComponent(profileId),{cache:'no-store'});
    const data=await response.json();if(!response.ok)throw Error(data.detail||'Soubory se nepodařilo načíst.');
    if(profile()!==profileId)throw Error('Profil se během načítání změnil.');
    loadedProfile=profileId;
    documents=Array.isArray(data.items)?data.items:[];options();
    upload.category.value='Ostatní';
    options();status.textContent='';
   }catch(error){status.textContent=error.message||'Soubory se nepodařilo načíst.';}
   finally{busy=false;options();if(profile()&&profile()!==requestedProfile)void refresh();}
  }
  mode.addEventListener('change',()=>{for(const variant of Object.values(variants)){const doc=documents.find(item=>String(item.id)===variant.selected);if(doc&&mode.value!=='off'&&!allowed(doc,mode.value))variant.selected='';}options();onChange?.();});
  for(const variant of Object.values(variants))variant.select.addEventListener('change',()=>{variant.selected=variant.select.value;options();onChange?.();});
  for(const control of [delay,prompt])control.addEventListener('change',()=>onChange?.());
  function stopPreview(){previewVideo.pause();previewVideo.removeAttribute('src');previewVideo.load();previewImage.removeAttribute('src');}
  previewDialog.addEventListener('close',stopPreview);
  find('screenSaverPreviewClose').addEventListener('click',()=>previewDialog.close());
  previewToggle.addEventListener('click',()=>{if(previewVideo.paused)void previewVideo.play();else previewVideo.pause();});
  previewVideo.addEventListener('play',()=>{previewToggle.textContent='Pozastavit video';});
  previewVideo.addEventListener('pause',()=>{previewToggle.textContent='Přehrát video';});
  previewImage.addEventListener('error',()=>{previewError.textContent='Obrázek se nepodařilo načíst.';previewError.hidden=false;});
  previewVideo.addEventListener('error',()=>{previewError.textContent='Video se nepodařilo načíst.';previewError.hidden=false;});
  function preview(orientation){
   const variant=variants[orientation];if(!variant.selected)return;
   const selected=documents.find(doc=>String(doc.id)===variant.selected);
   const previewMode=mode.value==='off'?(selected&&allowed(selected,'video')?'video':'image'):mode.value;
   const profileId=profile();
   if(!profileId){status.textContent='Nejprve vyberte profil školy.';return;}
   const url='/api/documents/'+encodeURIComponent(variant.selected)+'/file?edu-profile='+encodeURIComponent(profileId);
   stopPreview();previewError.hidden=true;previewError.textContent='';
   previewCanvas.classList.toggle('is-portrait',orientation==='portrait');
   previewHeading.textContent='Náhled spořiče '+variant.label;
   previewPrompt.textContent=prompt.value.trim();previewPrompt.hidden=!previewPrompt.textContent;
   previewImage.hidden=previewMode!=='image';previewVideo.hidden=previewMode!=='video';
   previewToggle.hidden=previewMode!=='video';previewToggle.textContent='Pozastavit video';
   previewDialog.showModal();
   if(previewMode==='image')previewImage.src=url;
   else{previewVideo.src=url;void previewVideo.play().catch(()=>{previewError.textContent='Spusťte video tlačítkem přehrávání.';previewError.hidden=false;});}
  }
  async function removeFile(variant){
   const id=variant.selected,profileId=profile();if(!id||!profileId)return;
   const doc=documents.find(item=>String(item.id)===id);
   if(!doc){status.textContent='Soubor není v aktuálním profilu. Obnovte stránku.';return;}
   busy=true;options();status.textContent='Ověřuji použití souboru…';
   try{
    const path='/api/admin/documents/'+encodeURIComponent(id);
    const request=async(suffix='',init={})=>{
     const response=await root.EduvizeAdminAuth.fetch(path+suffix,init,'documents');
     const data=await response.json();if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Soubor se nepodařilo smazat.');
     if(profile()!==profileId)throw Error('Profil se během mazání změnil. Obnovte stránku.');
     return data;
    };
    const usage=await request('/usage');
    if(usage.id!==id||!usage.revision||usage.name!==doc.name)throw Error('Identitu souboru se nepodařilo ověřit. Soubor nebyl smazán.');
    if(usage.complete===false)throw Error('Použití souboru se nepodařilo ověřit. Soubor nebyl smazán.');
    const used=usage.canDelete===false;
    if(used&&(!usage.usageRevision||!Array.isArray(usage.items)||!usage.items.length))throw Error('Použití souboru se nepodařilo bezpečně ověřit. Soubor nebyl smazán.');
    const places=used?usage.items.slice(0,2).map(item=>[item.name,item.location].filter(Boolean).join(' – ').slice(0,120)).filter(Boolean):[];
    const warning=used?'Soubor se používá v '+usage.items.length+' místech'+(places.length?': '+places.join('; ')+(usage.items.length>places.length?'…':''):'')+'. Dotčené výstupy o něj přijdou.\n\n':'';
    if(!confirm(warning+'Smazat soubor „'+doc.name+'“ ze školní knihovny? Pokud je nastavený jako aktuální spořič, spořič se vypne. Tuto akci nelze vrátit.')){status.textContent='Soubor nebyl smazán.';return;}
    await request('',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:id,expectedRevision:usage.revision,...(used?{force:true,expectedUsageRevision:usage.usageRevision}:{})})});
    const assigned=Object.values(variants).some(selected=>selected.selected===id);
    for(const selected of Object.values(variants))if(selected.selected===id)selected.selected='';
    if(assigned&&mode.value!=='off')mode.value='off';
    documents=documents.filter(item=>String(item.id)!==id);options();
    if(assigned){
     status.textContent='Soubor byl smazán. Ukládám vypnutý spořič…';
     try{await onChange?.({deleted:true});status.textContent='Soubor byl smazán a spořič vypnut.';}
     catch(error){status.textContent='Soubor byl smazán a spořič vypnut v editoru, ale nastavení se nepodařilo uložit: '+(error.message||'Zkuste uložení zopakovat.');}
    }else status.textContent='Soubor byl smazán.';
   }catch(error){status.textContent=error.message||'Soubor se nepodařilo smazat.';}
   finally{busy=false;options();}
  }
  function mediaOrientation(file){
   const url=URL.createObjectURL(file),isVideo=/\.(?:mp4|webm)$/i.test(file.name)||file.type.startsWith('video/');
   return new Promise(resolve=>{
    const media=isVideo?document.createElement('video'):new Image();
    let settled=false;
    const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);URL.revokeObjectURL(url);resolve(value);};
    const measure=()=>{const width=isVideo?media.videoWidth:media.naturalWidth,height=isVideo?media.videoHeight:media.naturalHeight;finish(width>height?'landscape':height>width?'portrait':null);};
    media.addEventListener(isVideo?'loadedmetadata':'load',measure,{once:true});
    media.addEventListener('error',()=>finish(null),{once:true});
    const timer=setTimeout(()=>finish(null),10000);
    media.src=url;
   });
  }
  for(const [orientation,variant] of Object.entries(variants)){
   variant.preview.addEventListener('click',()=>preview(orientation));
   variant.clear.addEventListener('click',()=>{variant.selected='';options();onChange?.();status.textContent='Soubor byl odebrán ze spořiče. Uložte nastavení kiosku.';});
   variant.remove.addEventListener('click',()=>void removeFile(variant));
  }
  root.EduvizeDocumentUpload.bind({...upload,
   getToken:()=>root.EduvizeAdminAuth.getToken('documents'),endpoint:'/api/admin/documents',scope:'kiosk',
   onSuccess:async({uploadedFiles=[]})=>{
    const uploadedProfile=profile();
    await refresh();
    if(profile()!==uploadedProfile)return;
    let assigned=0,unassigned=0;
    for(const {file,data} of uploadedFiles){
     const doc=documents.find(item=>String(item.id)===String(data?.id));
     if(!doc||!allowed(doc,mode.value)){unassigned++;continue;}
     const orientation=await mediaOrientation(file);
     if(profile()!==uploadedProfile)return;
     if(!orientation){unassigned++;continue;}
     variants[orientation].selected=String(doc.id);assigned++;
    }
    options();
    if(assigned)onChange?.();
    status.textContent=assigned?assigned+' souborů přiřazeno ke spořiči podle rozměrů. Uložte nastavení kiosku.':unassigned?'Soubor je nahraný. Vyberte jej v seznamu podle orientace.':'';
   }});
  set(null);
  void root.EduvizeAdminAuth.ready.then(()=>refresh());
  root.addEventListener('eduvize-profile-selected',()=>{if(profile()&&profile()!==loadedProfile)void refresh();});
  root.addEventListener('eduvize-admin-auth-change',()=>{if(profile()&&profile()!==loadedProfile)void refresh();});
  return {get,set,refresh};
 }
 root.EduvizeKioskScreenSaverAdmin=Object.freeze({mount});
})(window);
