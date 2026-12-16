/* Pure native saved-config compiler. Inject existing SDK/approved core callbacks only. */
(function(root){'use strict';
const ID=/^[a-f0-9]{32}$/;
function reject(message){throw Error(message);}
function mediaSource(value,origin){
 if(typeof value!=='string'||!value)reject('Chybí zdroj média.');
 const u=new URL(value,origin);if(u.username||u.password||u.hash)reject('Neplatný zdroj média.');
 for(const key of u.searchParams.keys())if(/token|auth|key|secret|credential|signature/i.test(key))reject('Přístupové údaje nepatří do média výstupu.');
 if(u.origin===origin&&u.pathname==='/display'&&u.searchParams.getAll('document').length===1){return {kind:'document',documentId:u.searchParams.get('document')};}
 const m=u.origin===origin&&u.pathname.match(/^\/api\/documents\/([^/]+)\/file$/);
 if(m)return {kind:'document',documentId:decodeURIComponent(m[1])};
 // This descriptor is NOT an approval. The trusted backend media resolver must
 // explicitly support this source or reject it; no fetch occurs in this compiler.
 if(u.protocol!=='https:')reject('Obrázek vyžaduje ověřený HTTPS zdroj.');
 return {kind:'external-image',url:u.href};
}
async function compile(saved,presentation,{origin,context,client,resolveExternal,onProgress=()=>{}}){
 if(saved?.schemaVersion!==1||!Array.isArray(saved.data?.pages))reject('Chybí uložená konfigurace kiosku.');
 const c=structuredClone(saved.data),scope=context(),unchanged=()=>{const now=context();if(now.schoolId!==scope.schoolId||now.profileId!==scope.profileId)reject('Školní profil se změnil.');};
 const saver=c.screenSaver||{},saverMode=['image','video'].includes(saver.mode)?saver.mode:'off';
 const payload={title:c.title||'Kiosek',subtitle:c.subtitle||'',startPage:'home',menuLayout:c.menuLayout!==false,menuPosition:c.menuPosition||'left',tileCount:c.tileCount,idleSeconds:c.idleSeconds??60,keyboardMode:c.keyboardMode||'auto',defaultApp:c.defaultApp||'',showLogo:c.showLogo??c.showInfoPanel===true,school:{},remote:c.remoteControl===false?null:{mode:'publication-pair-v1'},screenSaver:{mode:saverMode,idleSeconds:saverMode==='off'?0:Number(saver.idleSeconds),prompt:String(saver.prompt||'')},pages:[]};
 const galleryPages=[];let galleryPageId=null;
 // Warm independent application catalogs concurrently. Each catalog is still
 // loaded fresh once for this save, and outputChoices shares that same flight
 // with every button of the application.
 const apps=[...new Set(c.pages.flatMap(page=>(page.buttons||[]).filter(button=>button.type==='app'&&!root.EduvizeKioskApps.draftPlaceholder(button)).map(button=>button.target)))];
 let nextApp=0;
 await Promise.all(Array.from({length:Math.min(3,apps.length)},async()=>{
  while(nextApp<apps.length){const app=apps[nextApp++];await root.EduvizeKioskApps.outputChoices(app);unchanged();}
 }));
 const verifiedOutputs=new Map();
 async function verifyOutput(id,app,sourceKey){
  const cached=verifiedOutputs.get(id);
  if(cached){if(cached.app!==app||sourceKey&&cached.pub.payload?.albumId!==sourceKey)reject('Zdroj aplikace se během ověřování změnil.');return cached.record;}
  const [record,pub]=await Promise.all([client.getOutput(id),client.getPublicOutput(id)]);unchanged();
  if(record.id!==id||record.appId!==app||record.profileId!==scope.profileId||record.state!=='published'||record.archived===true||pub.id!==id||pub.appId!==app||pub.publishedRevision!==record.publishedRevision)reject('Publikovaný výstup aplikace se změnil.');
  if(sourceKey&&pub.payload?.albumId!==sourceKey)reject('Zveřejněné album ve formátu Kiosek se změnilo.');
  verifiedOutputs.set(id,{app,sourceKey,record,pub});return record;
 }
 if(saverMode!=='off'){
  if(!Number.isInteger(payload.screenSaver.idleSeconds)||payload.screenSaver.idleSeconds<5||payload.screenSaver.idleSeconds>86400)reject('Vyberte čas spořiče od 5 sekund do 24 hodin.');
  if(!saver.landscapeDocumentId||!saver.portraitDocumentId)reject('Vyberte soubor spořiče na šířku i na výšku.');
  payload.screenSaverSources={landscape:{kind:'document',documentId:String(saver.landscapeDocumentId)},portrait:{kind:'document',documentId:String(saver.portraitDocumentId)}};
 }
 for(const k of ['name','motto','description','address','phone','email','website','director','officeHours','ico','additionalInfo'])if(Object.hasOwn(c.school||{},k))payload.school[k]=c.school[k];
 if(c.school?.photo)payload.schoolPhotoSource=mediaSource(c.school.photo,origin);
 if(c.logoUrl)payload.logoSource=mediaSource(c.logoUrl,origin);
 async function external(url){const p=await resolveExternal({profileId:scope.profileId,url});unchanged();if(p?.schemaVersion!==1||p.profileId!==scope.profileId||p.url!==url||!(/^[a-z0-9-]{1,80}$/).test(p.policyId||''))reject('Externí stránka nemá ověřenou zásadu.');return {type:'external',url,policyId:p.policyId};}
 async function content(value){
  if(!value||typeof value!=='object')reject('Neplatný obsah podstránky.');const out={sections:[]};
  for(const k of ['intro','imageAlt','imageFit'])if(Object.hasOwn(value,k))out[k]=value[k];
  if(value.image)out.imageSource=mediaSource(value.image,origin);
  for(const section of value.sections||[]){const s={};for(const k of ['title','text','imageAlt','imageFit','linkLabel'])if(Object.hasOwn(section,k))s[k]=section[k];if(section.image)s.imageSource=mediaSource(section.image,origin);if(section.link)s.linkAction=await external(new URL(section.link,origin).href);out.sections.push(s);}
  return out;
 }
 const total=c.pages.reduce((count,page)=>count+(page.buttons||[]).length,0);let completed=0;
 for(const [pi,page]of c.pages.entries()){
  const p={id:page.id,title:page.title,subtitle:page.subtitle||'',buttons:[]};if(page.content)p.content=await content(page.content);
  for(const [bi,b]of (page.buttons||[]).entries()){
   onProgress({current:++completed,total,label:String(b.label||'Nové tlačítko')});
   if(root.EduvizeKioskApps.draftPlaceholder(b))continue;
   if(['app','document','image','url'].includes(b.type)&&!String(b.target||'').trim())reject('U tlačítka „'+(b.label||'Nové tlačítko')+'“ chybí cíl. Doplňte ho nebo tlačítko odeberte.');
   const common={id:'p'+pi+'-b'+bi,label:b.label,icon:typeof b.icon==='string'?b.icon:''};
   if(b.type==='page'){p.buttons.push({...common,type:'page',pageId:b.target});continue;}
   if(b.type==='app'){
    if(b.target==='gallery'&&!['album','website'].includes(b.gallerySourceType)){
     if(galleryPageId){p.buttons.push({...common,icon:'gallery',type:'page',pageId:galleryPageId});continue;}
     const result=await root.EduvizeKioskApps.galleryOutputs('album',true);result.check();unchanged();
     if(!result.items.length)reject('Fotogalerie nemá žádné použitelné uložené album v tomto profilu. Přidejte album v aplikaci Fotogalerie.');
     let pageId='gallery-p'+pi+'-b'+bi;
     while(c.pages.some(page=>page.id===pageId)||galleryPages.some(page=>page.id===pageId))pageId+='-x';
     const albumPage={id:pageId,title:b.label||'Fotogalerie',subtitle:'Vyberte album',buttons:[]};
     for(const [index,selected] of result.items.entries()){
      const record=await verifyOutput(selected.id,'gallery',selected.sourceKey);
      if(verifiedOutputs.get(record.id).pub.presentation?.mode!=='kiosk')reject('Zveřejněné album ve formátu Kiosek se změnilo.');
      albumPage.buttons.push({id:common.id+'-album-'+index,label:selected.sourceLabel||'Album',icon:'gallery',type:'child-output',childOutputId:record.id,appId:'gallery'});
     }
     galleryPageId=pageId;galleryPages.push(albumPage);
     p.buttons.push({...common,icon:'gallery',type:'page',pageId});continue;
    }
    const selected=await root.EduvizeKioskApps.resolveOutput(b);unchanged();
    const u=new URL(selected.url,origin),m=u.origin===origin&&!u.search&&!u.hash&&u.pathname.match(/^\/o\/([a-f0-9]{32})$/);
    if(!m)reject('Zdroj aplikace '+b.target+' není dostupný.');
    const record=await verifyOutput(m[1],b.target);
    const pub=verifiedOutputs.get(record.id).pub;
    const childMode=pub.presentation?.mode;
    if(pub.id!==record.id||pub.appId!==record.appId||pub.publishedRevision!==record.publishedRevision||!(childMode==='kiosk'||b.target==='day-progress'&&['nsp','web'].includes(childMode)))reject('Publikovaný výstup aplikace se změnil.');
    p.buttons.push({...common,type:'child-output',childOutputId:record.id,appId:b.target});continue;
   }
   if(b.type==='document'||b.type==='image'){p.buttons.push({...common,type:'media',mediaKind:b.type,source:mediaSource(b.target,origin)});continue;}
   if(b.type==='url'){p.buttons.push({...common,...await external(new URL(b.target,origin).href)});continue;}
   reject('Nepodporovaný typ tlačítka nebyl vynechán.');
  }
  payload.pages.push(p);
 }
 if(payload.pages.length+galleryPages.length>100)reject('Kiosek může obsahovat nejvýše 100 podstránek.');
 payload.pages.push(...galleryPages);
 unchanged();return {schemaVersion:1,payloadVersion:1,presentation:structuredClone(presentation),payload};
}
root.EduvizeKioskNativeDraft=Object.freeze({compile,mediaSource});
})(typeof window==='undefined'?globalThis:window);
