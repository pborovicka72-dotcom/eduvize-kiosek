import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto, randomUUID} from 'node:crypto';

const profile='1'.repeat(32), output='2'.repeat(32), assembly='3'.repeat(32);
const origin='https://test.skola.eduvize.cz';
const saved={schemaVersion:1,values:{country:'cz',monthFormat:'text',days:6,tomorrow:true,holidays:true,significant:false,nameDetails:true},presentation:{mode:'web',geometry:null,interaction:'interactive',kioskLayout:null}};
let record=null,created=0;
const client={
 listOutputs:async()=>({items:record?[{schemaVersion:1,id:output,appId:'holidays',profileId:profile,state:'published',archived:false,url:origin+'/o/'+output,publishedRevision:record.revision,publishedAt:'2026-12-04T08:00:00Z'}]:[],nextCursor:null}),
 getOutput:async()=>record,
 getPublicOutput:async()=>({schemaVersion:1,id:output,appId:'holidays',publishedRevision:record.revision,presentation:record.draft.presentation,payload:record.draft.payload}),
 lookupOutputSlot:async()=>({assemblyId:assembly,output:record,generation:0}),
 createOutput:async body=>{created++;record={id:output,appId:'holidays',profileId:profile,assemblyId:assembly,revision:0,state:'draft',draft:body.draft};return record},
 saveDraft:async()=>{throw Error('Unexpected draft update')},
 publishOutput:async()=>{record={...record,state:'published',publishedRevision:record.revision};return record},
 newOperation:()=>randomUUID()
};
const context={location:{origin,href:origin+'/eduvize-kiosek/config.html',search:''},crypto:webcrypto,navigator:{locks:{request:async(_,__,fn)=>fn()}},EduvizeAdminAuth:{ready:Promise.resolve(),status:()=>({connected:true,schoolId:'school',profileId:profile}),getToken:()=> 'token'},EduvizeOutputClient:{create:()=>client},EduvizeProfiles:{request:async()=>({id:profile,apps:{holidays:{config:saved}}})},EduvizeHolidaysOutputSettings:{payload:config=>({...config.values})},document:{},URL,URLSearchParams,TextEncoder,structuredClone};
context.window=context;
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-apps.js',import.meta.url),'utf8'),context);
const selected=await context.EduvizeKioskApps.resolveOutput({type:'app',target:'holidays',label:'Svátky a jmeniny'});
assert.equal(selected.id,output);
assert.equal(selected.mode,'kiosk');
assert.equal(created,1);
assert.equal(record.draft.payload.country,'cz');
assert.equal(record.draft.presentation.mode,'kiosk');
await context.EduvizeKioskApps.resolveOutput({type:'app',target:'holidays',label:'Svátky a jmeniny'});
assert.equal(created,1);
console.log('Kiosk published missing Holidays output from saved settings once.');
