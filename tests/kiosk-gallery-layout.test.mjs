import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const vars=new Map();
const grid={parentElement:{clientWidth:1900,clientHeight:900},clientHeight:700,querySelectorAll:()=>[{},{}],style:{setProperty:(name,value)=>vars.set(name,value)}};
const document={body:{classList:{contains:name=>name==='gallery-album-index'}},getElementById:id=>id==='tiles'?grid:{},fonts:{ready:Promise.resolve()}};
const window={addEventListener(){}};
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-gallery-layout.js',import.meta.url),'utf8'),{window,document,getComputedStyle:node=>node===grid.parentElement?{paddingLeft:'14px',paddingRight:'14px'}:{fontSize:'64px'},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>fn()});
window.EduvizeKioskGalleryLayout.queue();
assert.equal(vars.get('--docs-columns'),2,'Two albums should occupy two document-size columns.');
assert.equal(vars.get('--docs-card-width'),'640px');
assert.ok(Number.parseFloat(vars.get('--docs-grid-width'))>=1280);
const css=fs.readFileSync(new URL('../kiosk-gallery-albums.css',import.meta.url),'utf8');
assert.match(css,/grid-template-columns:\s*repeat\(var\(--docs-columns, 2\), minmax\(0, var\(--docs-card-width, 640px\)\)\)/);
console.log('Gallery albums use the same fixed card width as document folders.');
