import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto, randomUUID} from 'node:crypto';

const profile='1'.repeat(32),source='2'.repeat(32),managed='3'.repeat(32),assembly='4'.repeat(32);
const origin='https://test.skola.eduvize.cz';
const sourceDraft={schemaVersion:1,payloadVersion:1,payload:{url:'https://example.org/rss',mode:'auto',categories:'all',sourceName:'Škola'},presentation:{mode:'web',geometry:null,interaction:'interactive',kioskLayout:null}};
const sourceRecord={id:source,appId:'news',profileId:profile,revision:1,publishedRevision:1,state:'published',draft:sourceDraft};
let targetRecord=null,created=[];
const client={
 listOutputs:async()=>({items:[{schemaVersion:1,id:source,appId:'news',profileId:profile,state:'published',archived:false,url:origin+'/o/'+source,publishedRevision:1,publishedAt:'2026-12-04T08:00:00Z'}],nextCursor:null}),
 getOutput:async id=>id===source?sourceRecord:targetRecord,
 getPublicOutput:async id=>id===source?{schemaVersion:1,id:source,appId:'news',publishedRevision:1,presentation:{mode:'web'},payload:sourceDraft.payload}:{schemaVersion:1,id:managed,appId:'news',publishedRevision:targetRecord.revision,presentation:{mode:'kiosk'},payload:sourceDraft.payload},
 lookupOutputSlot:async()=>({assemblyId:assembly,output:targetRecord,generation:0}),
 createOutput:async body=>{created.push(body);targetRecord={id:managed,appId:'news',profileId:profile,assemblyId:assembly,revision:0,state:'draft',draft:body.draft};return targetRecord},
 saveDraft:async()=>{throw Error('Unexpected draft update')},
 publishOutput:async()=>{targetRecord={...targetRecord,state:'published',publishedRevision:targetRecord.revision};return targetRecord},
 newOperation:()=>randomUUID()
};
const location={origin,href:origin+'/eduvize-kiosek/config.html',search:''};
const context={location,crypto:webcrypto,navigator:{locks:{request:async(_,__,fn)=>fn()}},EduvizeAdminAuth:{ready:Promise.resolve(),status:()=>({connected:true,schoolId:'school',profileId:profile}),getToken:()=> 'token'},EduvizeOutputClient:{create:()=>client},document:{},URL,URLSearchParams,TextEncoder,structuredClone};
context.window=context;
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-apps.js',import.meta.url),'utf8'),context);
const selected=await context.EduvizeKioskApps.resolveOutput({type:'app',target:'news',label:'Aktuality školy'});
assert.equal(selected.id,managed);
assert.equal(created.length,1);
assert.equal(created[0].draft.presentation.mode,'kiosk');
assert.equal(created[0].draft.payload.url,'https://example.org/rss');
assert.equal(sourceRecord.draft.presentation.mode,'web');
const documentsNsp='5'.repeat(32),documentsKiosk='6'.repeat(32);
client.listOutputs=async()=>({items:[
 {schemaVersion:1,id:documentsNsp,appId:'documents',profileId:profile,state:'published',archived:false,url:origin+'/o/'+documentsNsp,publishedRevision:1,publishedAt:'2026-12-04T08:00:00Z'},
 {schemaVersion:1,id:documentsKiosk,appId:'documents',profileId:profile,state:'published',archived:false,url:origin+'/o/'+documentsKiosk,publishedRevision:1,publishedAt:'2026-12-03T08:00:00Z'}
],nextCursor:null});
client.getPublicOutput=async id=>({schemaVersion:1,id,appId:'documents',publishedRevision:1,presentation:{mode:id===documentsKiosk?'kiosk':'nsp'},payload:id===documentsKiosk?{videoSound:false,items:[{id:'a'}]}:{selection:'visible-library',videoSound:false}});
const documents=await context.EduvizeKioskApps.resolveOutput({type:'app',target:'documents',appUrl:origin+'/o/'+documentsNsp});
assert.equal(documents.id,documentsKiosk);
assert.equal(created.length,1);
const dayNsp='7'.repeat(32);
client.listOutputs=async()=>({items:[{schemaVersion:1,id:dayNsp,appId:'day-progress',profileId:profile,state:'published',archived:false,url:origin+'/o/'+dayNsp,publishedRevision:2,publishedAt:'2026-12-04T08:27:17Z'}],nextCursor:null});
client.getPublicOutput=async()=>({schemaVersion:1,id:dayNsp,appId:'day-progress',publishedRevision:2,presentation:{mode:'nsp'},payload:{source:'system'}});
client.getOutput=async()=>({id:dayNsp,appId:'day-progress',profileId:profile,state:'published',archived:false,publishedRevision:2});
const day=await context.EduvizeKioskApps.resolveOutput({type:'app',target:'day-progress',label:'Průběh dne'});
assert.equal(day.id,dayNsp);
assert.equal(created.length,1);
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-native-draft.js',import.meta.url),'utf8'),context);
const compiled=await context.EduvizeKioskNativeDraft.compile({schemaVersion:1,data:{title:'Kiosek',pages:[{id:'home',title:'Hlavní nabídka',buttons:[{type:'app',target:'day-progress',label:'Průběh dne'}]}]}},{mode:'kiosk',geometry:{registryId:'kiosk-viewport',registryVersion:1,orientation:'landscape',width:1920,height:1080},interaction:'interactive',kioskLayout:'menu'},{origin,context:()=>({schoolId:'school',profileId:profile}),client,resolveExternal:async()=>{throw Error('Unexpected external request')}});
assert.equal(compiled.payload.pages[0].buttons[0].childOutputId,dayNsp);
console.log('Kiosk reused the published news source and left its Web publication unchanged.');
