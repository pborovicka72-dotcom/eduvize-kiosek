import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto, randomUUID} from 'node:crypto';

const profile='1'.repeat(32),album='2'.repeat(32),output='3'.repeat(32),assembly='4'.repeat(32),origin='https://test.skola.eduvize.cz';
let record=null,created=0;
const settings={websiteUrl:'',displayName:'Výlet',captionMode:'manual',captions:{},videoMaxSeconds:0,count:4,seconds:8,crop:10,volume:30,style:'mosaic',transition:'fade',smart:true,header:true,videos:true,videoSound:false,music:'',selection:[],whole:true,sort:'date'};
const client={
 listOutputs:async()=>({items:record?[{schemaVersion:1,id:output,appId:'gallery',profileId:profile,state:'published',archived:false,url:origin+'/o/'+output,publishedRevision:record.revision,publishedAt:'2026-12-04T08:00:00Z'}]:[],nextCursor:null}),
 getOutput:async()=>record,
 getPublicOutput:async()=>({schemaVersion:1,id:output,appId:'gallery',publishedRevision:record.revision,presentation:record.draft.presentation,payload:record.draft.payload}),
 lookupOutputSlot:async()=>({assemblyId:assembly,output:record,generation:0}),
 createOutput:async body=>{created++;record={id:output,appId:'gallery',profileId:profile,assemblyId:assembly,revision:0,state:'draft',draft:body.draft};return record},
 saveDraft:async()=>{throw Error('Unexpected draft update')},
 publishOutput:async()=>{record={...record,state:'published',publishedRevision:record.revision};return record},
 newOperation:()=>randomUUID()
};
const context={location:{origin,href:origin+'/eduvize-kiosek/config.html',search:''},crypto:webcrypto,navigator:{locks:{request:async(_,__,fn)=>fn()}},EduvizeAdminAuth:{ready:Promise.resolve(),status:()=>({connected:true,schoolId:'school',profileId:profile}),getToken:()=> 'token'},EduvizeOutputClient:{create:()=>client},EduvizeGallery:{defaults:settings,request:async()=>({albums:[{id:album,revision:2,settings,items:[{mime:'image/jpeg'}]}]})},document:{},URL,URLSearchParams,TextEncoder,structuredClone};
context.window=context;
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-apps.js',import.meta.url),'utf8'),context);
const first=await context.EduvizeKioskApps.galleryOutputs('album',true);
assert.equal(first.items.length,1);
assert.equal(first.items[0].id,output);
assert.equal(first.items[0].mode,'kiosk');
assert.equal(created,1);
assert.equal(record.draft.payload.albumId,album);
assert.equal(record.draft.payload.albumRevision,2);
assert.equal(record.draft.presentation.mode,'kiosk');
await context.EduvizeKioskApps.galleryOutputs('album',true);
assert.equal(created,1);
console.log('Kiosk publishes saved gallery albums only once.');
