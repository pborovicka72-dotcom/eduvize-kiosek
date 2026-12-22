import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const origin='https://test.skola.eduvize.cz',profile='1'.repeat(32);
const oldKiosk='2'.repeat(32),newNsp='3'.repeat(32);
const rows=[
 {id:oldKiosk,mode:'kiosk',publishedAt:'2026-12-03T08:00:00Z'},
 {id:newNsp,mode:'nsp',publishedAt:'2026-12-21T09:00:00Z'}
];
const payload={provider:'edupage',target:'class',view:'overview'};
const context={
 location:{origin,href:origin+'/eduvize-kiosek/config.html',search:''},URL,URLSearchParams,structuredClone,
 document:{},
 EduvizeAdminAuth:{ready:Promise.resolve(),status:()=>({connected:true,schoolId:'school',profileId:profile}),getToken:()=> 'token'},
 EduvizeProfiles:{request:async()=>({apps:{'school-systems':{config:{values:{provider:'edupage',view:'overview'}}}}})},
 EduvizeOutputClient:{create:()=>({
  listOutputs:async()=>({items:rows.map(row=>({schemaVersion:1,id:row.id,appId:'school-systems',profileId:profile,state:'published',archived:false,url:origin+'/o/'+row.id,publishedRevision:1,publishedAt:row.publishedAt})),nextCursor:null}),
  getPublicOutput:async id=>({schemaVersion:1,id,appId:'school-systems',publishedRevision:1,presentation:{mode:rows.find(row=>row.id===id).mode},payload})
 })}
};
context.window=context;
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-apps.js',import.meta.url),'utf8'),context);
const selected=await context.EduvizeKioskApps.resolveOutput({type:'app',target:'school-systems',label:'Školní informační systémy'},{prepare:false});
assert.equal(selected.id,newNsp);
assert.equal(selected.mode,'nsp');
console.log('Kiosk selects the newest school overview before converting it for kiosk.');
