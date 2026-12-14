import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../config.html',import.meta.url),'utf8');
const start=html.indexOf('let galleryPreviewRows=');
const end=html.indexOf('const previewOutputCache=',start);
assert.ok(start>0&&end>start);

const profile='a'.repeat(32),calls=[];
const scope={
 c:{pages:[{id:'home',buttons:[{type:'app',target:'gallery'}]}]},
 window:{EduvizeAdminAuth:{status:()=>({profileId:profile})},EduvizeKioskApps:{galleryOutputs:async(...args)=>{calls.push(args);return {items:[{sourceLabel:'Projektový den',url:'https://test.skola.eduvize.cz/o/'+ 'b'.repeat(32)}]};}}},
 $:()=>({textContent:''}),syncPreviewFrame:()=>{},
};
vm.runInNewContext(html.slice(start,end),scope);
assert.equal(scope.withGalleryPreview(structuredClone(scope.c)).pages.at(-1).subtitle,'Načítám alba…');
await scope.window.EduvizeKioskGalleryPreview.refresh();
assert.deepEqual([...calls[0]],['album',true]);
const page=scope.withGalleryPreview(structuredClone(scope.c)).pages.at(-1);
assert.equal(page.buttons.length,1);
assert.equal(page.buttons[0].label,'Projektový den');
assert.equal(page.buttons[0].appUrl,'https://test.skola.eduvize.cz/o/'+ 'b'.repeat(32));
console.log('Live gallery preview uses the same prepared album outputs as publication.');
