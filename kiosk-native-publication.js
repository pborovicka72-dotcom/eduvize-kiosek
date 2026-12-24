/* Projection only: verified SDK snapshot -> existing native Kiosk configuration/remote IDs. */
(function(root){'use strict';
const ID=/^[a-f0-9]{32}$/,KEY=/^[a-zA-Z0-9_-]{1,64}$/;
function fail(message){throw Error(message);}
function mediaPresentation(snapshot,entry,origin){
 if(!ID.test(snapshot?.id||'')||!ID.test(entry?.id||'')||entry.url!=='/api/public/v1/outputs/'+snapshot.id+'/media/'+entry.id)fail('Invalid scoped Kiosk media');
 if(entry.mime!=='application/pdf')return {url:new URL(entry.url,origin).href,sandbox:''};
 const viewer=new URL('/eduvize-kiosek/document-viewer.html',origin);
 viewer.searchParams.set('edu-output',snapshot.id);viewer.searchParams.set('media',entry.id);
 viewer.searchParams.set('viewMode','kiosk');viewer.searchParams.set('interaction','interactive');viewer.searchParams.set('output','kiosk');
 return {url:viewer.href,sandbox:'allow-scripts allow-same-origin'};
}
function create(snapshot,{origin,canonicalSlot}){
 if(snapshot?.schemaVersion!==1||snapshot.appId!=='kiosk'||!ID.test(snapshot.id||'')||!Number.isSafeInteger(snapshot.publishedRevision)||snapshot.publishedRevision<1)fail('Invalid canonical Kiosk snapshot');
 canonicalSlot(snapshot.presentation);
 const source=structuredClone(snapshot),p=source.payload,media=new Map(),actions=new Map();
 for(const entry of source.media||[]){if(!ID.test(entry.id||'')||media.has(entry.id)||entry.url!=='/api/public/v1/outputs/'+source.id+'/media/'+entry.id)fail('Invalid scoped Kiosk media');media.set(entry.id,entry);}
 function image(id){const entry=media.get(id);if(!entry||!['image/png','image/jpeg','image/webp'].includes(entry.mime))fail('Invalid native image');return new URL(entry.url,origin).href;}
 function content(value){const c=structuredClone(value);if(c.imageMediaId){c.image=image(c.imageMediaId);delete c.imageMediaId;}if(c.linkAction){c.link=c.linkAction.url;}if(c.sections)c.sections=c.sections.map(content);return c;}
 const config={...p,school:{...p.school},outputType:source.presentation.mode,remoteControl:p.remote?.mode==='publication-pair-v1'};
 if(p.schoolPhotoMediaId)config.school.photo=image(p.schoolPhotoMediaId);
 if(p.logoMediaId)config.logoUrl=image(p.logoMediaId);
 if(p.screenSaver?.mode==='image'||p.screenSaver?.mode==='video'){
  const saverMedia=id=>{const entry=media.get(id);if(!entry||p.screenSaver.mode==='image'&&!['image/png','image/jpeg','image/webp'].includes(entry.mime)||p.screenSaver.mode==='video'&&!['video/mp4','video/webm'].includes(entry.mime))fail('Invalid screen saver media');return new URL(entry.url,origin).href;};
  config.screenSaver={mode:p.screenSaver.mode,idleSeconds:p.screenSaver.idleSeconds,prompt:p.screenSaver.prompt};
  if(p.screenSaver.mediaIds){config.screenSaver.urls={landscape:saverMedia(p.screenSaver.mediaIds.landscape),portrait:saverMedia(p.screenSaver.mediaIds.portrait)};}
  else config.screenSaver.url=saverMedia(p.screenSaver.mediaId);
 }else config.screenSaver={mode:'off',idleSeconds:0,prompt:''};
 const g=source.presentation.geometry;
 if(g){config.layoutOrientation=g.orientation;config.layoutStyle=g.layoutId;config.layoutBlock=g.segmentId;config.outputWidth=g.width;config.outputHeight=g.height;}
 if(!Array.isArray(p.pages))fail('Invalid pages');
 config.pages=p.pages.map(page=>({...page,content:page.content?content(page.content):undefined,buttons:page.buttons.map(b=>{
  if(!KEY.test(b.id||'')||actions.has(b.id)||['home','menu-next','menu-previous'].includes(b.id))fail('Invalid published action ID');actions.set(b.id,b);
  if(b.type==='page')return {...b,type:'page',target:b.pageId};
  if(b.type==='child-output'){if(!ID.test(b.refId||''))fail('Invalid child reference');return {...b,type:'app',target:b.appId,publicationRef:b.refId};}
  if(b.type==='documents-library'){if(!ID.test(b.publicProfile||''))fail('Invalid documents profile');return {...b,type:'app',target:'documents'};}
  if(b.type==='external'){const u=new URL(b.url);if(u.protocol!=='https:'||u.username||u.password||u.hash||!b.policyId)fail('Invalid published external action');return {...b,type:'url',target:u.href,publicationExternal:b.policyId};}
  if(b.type==='media'){const entry=media.get(b.mediaId);if(!entry)fail('Unknown media');if(entry.mime==='application/pdf')return {...b,type:'document',target:mediaPresentation(source,entry,origin).url};return {...b,type:'image',target:image(b.mediaId)};}
  if(b.type==='unassigned-document')return {...b,type:'document',target:new URL('/eduvize-kiosek/document-unassigned.html',origin).href};
  fail('Unsupported canonical action');
 })}));
 function remoteItems(visible){const seen=new Set();return visible.map(item=>{
  const reserved={home:'Domů','menu-next':'Další','menu-previous':'Zpět'};
  if(seen.has(item.id))fail('Duplicate remote action');seen.add(item.id);
  const button=actions.get(item.id),label=button?String(button.label).trim().slice(0,100):reserved[item.id];
  if(label===undefined||item.label!==label)fail('Remote action is not in current publication');
  return {id:item.id,label,active:item.active===true};
 });}
 return Object.freeze({config,identity:Object.freeze({outputId:source.id,publishedRevision:source.publishedRevision}),remoteItems,
  remoteSnapshot(visible,revision){const items=remoteItems(visible);return {title:String(p.title||'Kiosek').slice(0,100),items,revision:revision(items)};}});
}
root.EduvizeKioskNativePublication=Object.freeze({create,mediaPresentation});
})(typeof window==='undefined'?globalThis:window);
