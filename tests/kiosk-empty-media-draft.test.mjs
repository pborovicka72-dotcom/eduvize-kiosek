import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const origin='https://test.skola.eduvize.cz';
const context={location:{origin,href:origin+'/eduvize-kiosek/config.html',search:''},document:{},URL,URLSearchParams,structuredClone};
context.window=context;
for(const name of ['kiosk-apps.js','kiosk-native-draft.js'])vm.runInNewContext(fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'),context);
const presentation={mode:'kiosk',geometry:{registryId:'kiosk-viewport',registryVersion:1,orientation:'landscape',width:1920,height:1080},interaction:'interactive',kioskLayout:'menu'};
const options={origin,context:()=>({schoolId:'school',profileId:'1'.repeat(32)}),client:{},resolveExternal:async()=>{throw Error('Unexpected external request')}};
const saved={schemaVersion:1,data:{title:'Kiosek',pages:[{id:'home',title:'Hlavní nabídka',buttons:[{type:'document',target:'',label:'Nové tlačítko'},{type:'url',target:'https://',label:'Nové tlačítko'}]}]}};
const result=await context.EduvizeKioskNativeDraft.compile(saved,presentation,options);
assert.equal(result.payload.pages[0].buttons.length,0);
assert.equal(saved.data.pages[0].buttons.length,2);
const named=structuredClone(saved);named.data.pages[0].buttons[0].label='Školní dokument';
await assert.rejects(context.EduvizeKioskNativeDraft.compile(named,presentation,options),/U tlačítka „Školní dokument“ chybí cíl/);
assert.equal(context.EduvizeKioskApps.draftPlaceholder(saved.data.pages[0].buttons[0]),true);
console.log('Unfinished placeholder buttons stay editable and do not block Kiosk publication.');
