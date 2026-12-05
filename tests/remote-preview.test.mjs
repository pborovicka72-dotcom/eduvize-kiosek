import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const source=fs.readFileSync(new URL('../kiosk-remote.js',import.meta.url),'utf8');
function fixture(preview,enabled=true){
 const events={},scheduled=[];let calls=0;
 function element(tag){return {tag,hidden:false,children:[],classList:{add(){},remove(){},toggle(){}},setAttribute(){},append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}},showModal(){this.open=true;},close(){this.open=false;}};}
 const statusPanel=element('section'),header=element('header'),body=element('body');
 const document={body,createElement:element,getElementById:id=>id==='statusPanel'?statusPanel:null,querySelector:selector=>selector==='.wrap>header'?header:null};
 const window={EduvizeKioskRemoteAdapter:{preview:()=>preview,previewEnabled:()=>enabled,enabled:()=>!preview&&enabled,snapshot:()=>({items:[]})},EduvizeRemote:{revision:()=>'',request:()=>{calls++;return Promise.resolve({});}},addEventListener(name,fn){(events[name]??=[]).push(fn);},dispatchEvent(){}};
 vm.runInNewContext(source,{window,document,MutationObserver:class{observe(){}},URL,setTimeout:fn=>{scheduled.push(fn);return scheduled.length;},clearTimeout(){},Event:class{constructor(type){this.type=type;}}});
 return {statusPanel,body,scheduled,get calls(){return calls;},toggle(value){enabled=value;(events['eduvize-kiosk-remote-update']||[]).forEach(fn=>fn());}};
}
const preview=fixture(true);
assert.equal(preview.statusPanel.children.length,1);
const host=preview.statusPanel.children[0],qrButton=host.children[0],details=host.children[1];
assert.match(details.children[0].textContent,/náhled/);
assert.equal(qrButton.hidden,true);
assert.equal(preview.calls,0);
assert.equal(preview.scheduled.length,1);
preview.toggle(false);assert.equal(host.hidden,true);
preview.toggle(true);assert.equal(host.hidden,false);
assert.equal(fixture(true,false).statusPanel.children[0].hidden,true);
assert.equal(fixture(false,false).statusPanel.children.length,0);
assert.equal(fixture(false,true).scheduled.length,1);
