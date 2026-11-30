import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../kiosk-remote.js',import.meta.url),'utf8');

function fixture(preview,enabled=true){
 const events={},timers=[],calls=[];
 function element(tag='div'){
  return {tag,hidden:false,children:[],style:{},classList:{add(){},toggle(){}},
   setAttribute(){},append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}},
   showModal(){this.open=true;},close(){this.open=false;}};
 }
 const panel=element(),body=element();
 const document={body,createElement:element,getElementById:id=>id==='statusPanel'?panel:null,querySelector:()=>null};
 body.classList={toggle(){}};
 const window={EduvizeKioskRemoteAdapter:{preview:()=>preview,previewEnabled:()=>enabled,enabled:()=>!preview&&enabled,snapshot:()=>({items:[]})},
  EduvizeRemote:{revision:()=>'',request:(...args)=>{calls.push(args);return new Promise(()=>{});}},
  addEventListener(name,fn){(events[name]??=[]).push(fn);},dispatchEvent(){}};
 vm.runInNewContext(source,{window,document,MutationObserver:class{observe(){}},URL,
  setTimeout(fn){timers.push(fn);return timers.length;},clearTimeout(){},Event:class{constructor(type){this.type=type;}}});
 return {panel,body,timers,calls,toggle(value){enabled=value;(events['eduvize-kiosk-remote-update']||[]).forEach(fn=>fn());}};
}

const p=fixture(true),host=p.panel.children[0];
assert.ok(host,'preview control is placed in the visible status panel');
assert.match(host.children[1].children[0].textContent,/náhled/);
assert.equal(host.hidden,false);
assert.equal(p.calls.length,0,'pairing waits until the first screen has painted');
assert.equal(p.timers.length,1);
p.toggle(false);assert.equal(host.hidden,true);
p.toggle(true);assert.equal(host.hidden,false);
assert.equal(fixture(true,false).panel.children[0].hidden,true);
assert.equal(fixture(false,false).panel.children.length,0);
assert.equal(fixture(false,true).timers.length,1);
console.log('Remote preview placement, availability and deferred pairing passed.');
