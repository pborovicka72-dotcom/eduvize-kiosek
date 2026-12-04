import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto, randomUUID} from 'node:crypto';

const profile='1'.repeat(32), output='2'.repeat(32), assembly='3'.repeat(32),origin='https://test.skola.eduvize.cz';
for(const appId of ['school-calendar','menu','transport','weather','wisdom','news','school-systems','documents']){
 let record=null,created=0;
 const saved={schemaVersion:1,values:{viewMode:'web'},presentation:{mode:'web',geometry:null,interaction:'interactive',kioskLayout:null},source:'pid',stops:['Škola'],types:['bus']};
 Object.assign(saved.values,{minutes:60,pageSeconds:20,limit:10,provider:'bakalari',view:'overview'});
 const client={
  listOutputs:async()=>({items:record?[{schemaVersion:1,id:output,appId,profileId:profile,state:'published',archived:false,url:origin+'/o/'+output,publishedRevision:record.revision,publishedAt:'2026-12-04T08:00:00Z'}]:[],nextCursor:null}),
  getOutput:async()=>record,
  getPublicOutput:async()=>({schemaVersion:1,id:output,appId,publishedRevision:record.revision,presentation:record.draft.presentation,payload:record.draft.payload}),
  lookupOutputSlot:async()=>({assemblyId:assembly,output:record,generation:0}),
  createOutput:async body=>{created++;record={id:output,appId,profileId:profile,assemblyId:assembly,revision:0,state:'draft',draft:body.draft};return record},
  saveDraft:async()=>{throw Error('Unexpected draft update')},
  publishOutput:async()=>{record={...record,state:'published',publishedRevision:record.revision};return record},
  newOperation:()=>randomUUID()
 };
 const context={location:{origin,href:origin+'/eduvize-kiosek/config.html',search:''},crypto:webcrypto,navigator:{locks:{request:async(_,__,fn)=>fn()}},EduvizeAdminAuth:{ready:Promise.resolve(),status:()=>({connected:true,schoolId:'school',profileId:profile}),getToken:()=> 'token'},EduvizeOutputClient:{create:()=>client},EduvizeProfiles:{request:async()=>({id:profile,apps:{[appId]:{config:saved}}})},EduvizeOutputActions:{canonicalSlot:()=>{}},EduvizeCalendarSettings:{},EduvizeCalendarOutput:{draft:(config,presentation)=>{assert.equal(config.values.viewMode,'kiosk');return {schemaVersion:1,payloadVersion:1,payload:{view:'rolling',from:'',type:'ZS',district:'',schoolName:'Škola',categories:[],schoolEvents:false},presentation}}},EduvizeMenuOutputSettings:{native:config=>config,payload:()=>({provider:'strava',canteen:'1234',name:'Jídelna',days:1,presentation:'overview',allergens:false,showTime:true})},EduvizeWeatherOutputDraft:{build:()=>({schemaVersion:1,payloadVersion:1,payload:{place:'Praha',weatherStyle:'standard'}})},EduvizeWisdomSettings:{validate:()=>{}},EduvizeWisdomOutputAdapter:{fromSaved:async()=>({schemaVersion:1,payloadVersion:1,payload:{audience:'all'}})},EduvizeNewsOutputActions:{draftFromSaved:()=>({schemaVersion:1,payloadVersion:1,payload:{url:'https://example.org/rss'}})},EduvizeKioskSavedSIS:{payload:()=>({provider:'bakalari',view:'overview'})},EduvizeDocumentsOutputAdapter:{draft:()=>({schemaVersion:1,payloadVersion:1,payload:{selection:'visible-library',videoSound:false}})},document:{},URL,URLSearchParams,TextEncoder,structuredClone};
 context.window=context;
 vm.runInNewContext(fs.readFileSync(new URL('../kiosk-apps.js',import.meta.url),'utf8'),context);
 const selected=await context.EduvizeKioskApps.resolveOutput({type:'app',target:appId,label:appId});
 assert.equal(selected.id,output);
 assert.equal(selected.mode,'kiosk');
 assert.equal(created,1);
 assert.equal(record.draft.presentation.mode,'kiosk');
 await context.EduvizeKioskApps.resolveOutput({type:'app',target:appId,label:appId});
 assert.equal(created,1);
}
console.log('Kiosk prepares all supported saved applications without a public link.');
