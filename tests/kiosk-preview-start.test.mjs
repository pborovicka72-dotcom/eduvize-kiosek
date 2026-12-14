import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const startup=html.match(/if\(!PREVIEW\|\|sp\.has\('configz'\).*?\)draw\(\);/)?.[0];
assert.ok(startup,'Kiosk startup condition is present');

function starts(search,hash){
 let drawn=false;
 vm.runInNewContext(startup,{PREVIEW:true,sp:new URLSearchParams(search),location:{hash},URLSearchParams,draw:()=>{drawn=true;}});
 return drawn;
}

assert.equal(starts('preview=1',''),false,'The editor iframe waits for its configuration message.');
assert.equal(starts('preview=1','#config=abc'),true,'An embedded album page starts from its URL snapshot.');
assert.equal(starts('preview=1&configz=abc',''),true,'A direct preview still starts from its URL snapshot.');
console.log('Embedded gallery previews start with the same URL configuration path as direct previews.');
