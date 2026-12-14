import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf("let lastEmbeddedLayout=''"),end=html.indexOf("window.addEventListener('resize',syncEmbeddedHeader)",start);
assert.ok(start>=0&&end>start);
for(const outerMode of ['kiosk','nsp']){
 const messages=[];
 const nav={getBoundingClientRect:()=>({height:1000})};
 const frame={classList:{contains:()=>false},getBoundingClientRect:()=>({width:1400,height:800}),contentWindow:{postMessage:m=>messages.push(m)}};
 const context={document:{body:{classList:{contains:v=>v==='menu-layout'}}},$:id=>id==='tiles'?nav:frame,
  activeFrame:()=>frame,kioskHeaderStyle:()=> 'light',config:{menuPosition:'left'},innerWidth:1920,innerHeight:1080,
  getComputedStyle:()=>({rowGap:'10px',paddingTop:'0px',paddingBottom:'0px'}),
  window:{EduvizeOutputModes:{mode:()=>outerMode},EduvizeTileNavigation:{layout:()=>({rows:5})}}};
 vm.runInNewContext(html.slice(start,end),context);
 context.syncEmbeddedHeader();
 assert.equal(messages.length,1);
 assert.equal(messages[0].parentMode,'kiosk','An NSP-sized kiosk must not force legacy app styling.');
 assert.equal(messages[0].menuLayout,true);
 assert.equal(context.window.EduvizeOutputModes.mode(),outerMode,'The outer output mode must stay unchanged.');
}
{
 const messages=[],skins=[];
 const frame={src:'https://test.skola.eduvize.cz/o/child',classList:{contains:()=>false},contentWindow:{postMessage:m=>messages.push(m)}};
 const context={embeddedPage:'gallery-p0-b2',document:{body:{classList:{contains:()=>false}}},$:id=>id==='tiles'?{}:frame,
  activeFrame:()=>frame,kioskHeaderStyle:()=> 'light',window:{EduvizeKioskCanonicalRuntime:{childOwnsFormat:()=>true},EduvizeKioskEmbeddedHeader:{apply:(f,s)=>skins.push(s)}}};
 vm.runInNewContext(html.slice(start,end),context);
 context.syncEmbeddedHeader();
 assert.deepEqual(skins,['light']);
 assert.equal(messages[0].menuLayout,true,'An album page opened from the menu must preserve the menu header skin.');
 assert.equal(messages[0].headerHeight,undefined,'The child keeps its verified geometry.');
}
console.log('Embedded kiosk appearance is independent of outer NSP preview geometry.');
