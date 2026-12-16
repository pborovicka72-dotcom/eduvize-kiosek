/* One native Kiosk mount using the existing shared D9 and SavedReader. */
(function(root){'use strict';let mounted=null;
function presentation(c){const mode=['web','kiosk'].includes(c.outputType)?c.outputType:'nsp';if(mode==='web')return {mode,geometry:null,interaction:'interactive',kioskLayout:null};if(mode==='nsp')return {mode,geometry:{registryId:'nsp-4k',registryVersion:1,orientation:c.layoutOrientation,layoutId:c.layoutStyle,segmentId:c.layoutBlock},interaction:'interactive',kioskLayout:null};return {mode,geometry:{registryId:'kiosk-viewport',registryVersion:1,orientation:c.outputHeight>c.outputWidth?'portrait':'landscape',width:c.outputWidth,height:c.outputHeight},interaction:'interactive',kioskLayout:c.menuLayout===false?'tiles':'menu'};}
async function mount(options){
 if(mounted)return mounted;
 const auth=root.EduvizeAdminAuth;await auth.ready;if(root.EduvizeAdminAuth!==auth)throw Error('Přihlašovací relace se změnila.');
 if(!root.EduvizeProfiles)await new Promise(resolve=>{const ready=()=>{if(root.EduvizeProfiles)resolve();else setTimeout(ready,100);};ready();});
 const context=()=>{if(root.EduvizeAdminAuth!==auth)throw Error('Přihlašovací relace se změnila. Obnovte konfiguraci.');const s=auth.status();if(!s.connected||!s.schoolId||!(/^[a-f0-9]{32}$/).test(s.profileId||'')||!auth.getToken('configurations'))throw Error('Vyberte ověřený školní profil.');return {schoolId:s.schoolId,profileId:s.profileId,appId:'kiosk',presentation:options.presentation()};};
 const client=root.EduvizeOutputClient.create({origin:location.origin,getAuthorization:()=>{context();return 'Bearer '+auth.getToken('configurations');}}),reader=root.EduvizeSavedOutputSettings.create({auth,profiles:root.EduvizeProfiles});
 let validatedSave=null;
 async function draft({savedCommit=null,purpose=null,onProgress=null}={}){
  const before=context(),token=auth.getToken('configurations');let saved;
  if(savedCommit){if(savedCommit.appId!=='kiosk'||savedCommit.profileId!==before.profileId||!Number.isSafeInteger(savedCommit.revision))throw Error('Neplatné potvrzení uložené konfigurace.');saved=structuredClone(savedCommit.config);}
  else saved=(await reader.load(before)).config;
  const same=()=>{const c=context();if(c.schoolId!==before.schoolId||c.profileId!==before.profileId||auth.getToken('configurations')!==token)throw Error('Přihlášení nebo profil se změnily.');return c;};same();
  if(savedCommit&&validatedSave&&validatedSave.schoolId===before.schoolId&&validatedSave.profileId===before.profileId&&validatedSave.token===token&&validatedSave.config===JSON.stringify(saved)&&validatedSave.slot===root.EduvizeOutputActions.canonicalSlot(before.presentation)){
   const dto=structuredClone(validatedSave.dto);validatedSave=null;return dto;
  }
  // Reuse the deployed inheritance rule on confirmed cloud school identity only.
  // Missing identity is optional; explicit empty Kiosk fields stay empty.
  try{const identity=await reader.load({...before,appId:'school-identity'});same();saved={...saved,data:root.EduvizeKioskWeather.projectSchool(saved.data,identity.config)};}catch(error){same();if(error.code!=='SETTINGS_REQUIRED')throw error;}
  const p=presentation(saved.data);root.EduvizeOutputActions.canonicalSlot(p);
  if(purpose!=='copy'&&root.EduvizeOutputActions.canonicalSlot(before.presentation)!==root.EduvizeOutputActions.canonicalSlot(p))throw Error('Nejprve uložte aktuální formát kiosku.');
  const dto=await root.EduvizeKioskNativeDraft.compile(saved,p,{origin:location.origin,context:same,client,onProgress:onProgress||(()=>{}),resolveExternal:async request=>{
   same();const response=await auth.fetch('/api/v1/kiosk-external-policy/resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)},'configurations');same();const value=await response.json();if(!response.ok)throw Object.assign(Error(value.error?.message||(typeof value.detail==='string'?value.detail:'Zásada externího výstupu není dostupná.')+' (HTTP '+response.status+')'),{status:response.status});return value;
  }});same();return dto;
 }
 const elements=options.elements;elements.copyButton.onclick=null;elements.openButton.onclick=null;elements.openButton.removeAttribute('href');elements.openButton.setAttribute('role','button');elements.openButton.tabIndex=0;elements.openButton.textContent='Otevřít náhled ↗';elements.openButton.addEventListener('click',e=>e.preventDefault());
 elements.openButton.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();elements.openButton.click();}});
 mounted=root.EduvizeOutputActions.mount({workflow:'saved-copy-preview',origin:location.origin,client,context,draft,previewDraftUrl:options.previewDraftUrl,elements});
 // Validate the complete child-output graph before confirming a settings PUT.
 // A missing child source must leave the edited settings unsaved, with its own
 // actionable message, instead of reporting a partial publication afterwards.
 options.profileAdapter.outputActions=Object.freeze({...mounted,withSavedCommit:async commit=>{
  const c=context(),token=auth.getToken('configurations'),config=structuredClone(options.profileAdapter.read());
  validatedSave=null;
  root.EduvizeKioskApps.invalidateOutputChoices();
  elements.status.textContent='Kontroluji obsah kiosku…';
  const dto=await draft({savedCommit:{appId:'kiosk',profileId:c.profileId,revision:0,config},onProgress:({current,total,label})=>{elements.status.textContent='Ověřuji výstup '+current+' z '+total+': '+label;}});
  validatedSave={schoolId:c.schoolId,profileId:c.profileId,token,config:JSON.stringify(config),slot:root.EduvizeOutputActions.canonicalSlot(c.presentation),dto:structuredClone(dto)};
  elements.status.textContent='Ukládám nastavení profilu…';
  try{return await mounted.withSavedCommit(async()=>{const saved=await commit();elements.status.textContent='Nastavení je uložené. Aktualizuji veřejný výstup…';return saved;});}finally{validatedSave=null;}
 }});
 root.EduvizeProfiles.statusFor?.('kiosk')?.useResult(elements.status);
 elements.copyButton.disabled=false;elements.openButton.removeAttribute('aria-disabled');
 return mounted;
}
root.EduvizeKioskNativeAdmin=Object.freeze({mount,presentation});
})(window);
