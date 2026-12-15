import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const origin='https://test.skola.eduvize.cz',profile='1'.repeat(32);
const older='2'.repeat(32),newer='3'.repeat(32),wrong='4'.repeat(32),nsp='5'.repeat(32);
const rows=[
 {id:older,appId:'weather',mode:'kiosk',payload:{place:'Trutnov',weatherStyle:'standard'},publishedAt:'2026-12-01T10:00:00Z'},
 {id:newer,appId:'weather',mode:'kiosk',payload:{place:'Trutnov',weatherStyle:'standard'},publishedAt:'2026-12-15T10:00:00Z'},
 {id:wrong,appId:'weather',mode:'kiosk',payload:{place:'Trutnov',weatherStyle:'station'},publishedAt:'2026-12-15T11:00:00Z'},
 {id:nsp,appId:'day-progress',mode:'nsp',payload:{source:'system'},publishedAt:'2026-12-15T12:00:00Z'}
];
const client={listOutputs:async({appId})=>({items:rows.filter(r=>r.appId===appId).map(r=>({schemaVersion:1,id:r.id,appId:r.appId,profileId:profile,state:'published',archived:false,url:origin+'/o/'+r.id,publishedRevision:1,publishedAt:r.publishedAt})),nextCursor:null}),getPublicOutput:async id=>{const r=rows.find(x=>x.id===id);return {schemaVersion:1,id,appId:r.appId,publishedRevision:1,presentation:{mode:r.mode},payload:r.payload};}};
const location={origin,href:origin+'/eduvize-kiosek/config.html',search:''};
const root={location,URL,URLSearchParams,document:{},EduvizeAdminAuth:{ready:Promise.resolve(),status:()=>({connected:true,schoolId:'school',profileId:profile}),getToken:()=> 'token'},EduvizeOutputClient:{create:()=>client}};root.window=root;
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-apps.js',import.meta.url),'utf8'),root);
const selected=await root.EduvizeKioskApps.resolveOutput({type:'app',target:'weather',appUrl:origin+'/o/'+older,weatherStyle:'standard'},{prepare:false});
assert.equal(selected.id,newer);
await assert.rejects(root.EduvizeKioskApps.resolveOutput({type:'app',target:'day-progress',appUrl:origin+'/o/'+nsp},{prepare:false}),/výstup typu Kiosek/);
console.log('Newest matching Kiosk publication selected; NSP-only application rejected.');
