import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function classes(){const values=new Set();return {add:value=>values.add(value),remove:value=>values.delete(value),contains:value=>values.has(value)};}
const base={classList:classes(),style:{},getBoundingClientRect:()=>({left:12,top:80,width:900,height:600})};
const children=[];
const footer={id:'navigationActions'};
const bodyClasses=classes();bodyClasses.add('menu-layout');
const document={
 body:{classList:bodyClasses},
 getElementById:id=>id==='contentFrame'?base:id==='navigationActions'?footer:null,
 querySelector:selector=>selector==='.wrap'?{insertBefore:(frame,before)=>{assert.equal(before,footer);children.push(frame)}}:null,
 createElement:()=>{
  const handlers={};
  const frame={classList:classes(),style:{},dataset:{},setAttribute(){},addEventListener:(type,handler)=>{handlers[type]=handler},remove(){const i=children.indexOf(frame);if(i>=0)children.splice(i,1)}};
  Object.defineProperty(frame,'src',{set(value){frame.url=value;setTimeout(()=>handlers.load?.(),0)},get(){return frame.url}});
  return frame;
 }
};
const window={addEventListener(){},dispatchEvent(){}};
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-frame-pool.js',import.meta.url),'utf8'),{window,document,URL,setTimeout,clearTimeout,requestAnimationFrame:fn=>fn(),CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},location:{href:'https://test.skola.eduvize.cz/',origin:'https://test.skola.eduvize.cz'},Promise});
const pool=window.EduvizeKioskFramePool;
pool.reset('profile-a:revision-1');
const first={id:'a',type:'app',label:'A'};
pool.warm([first],async()=>({url:new URL('https://test.skola.eduvize.cz/app/a')}),()=>true);
await new Promise(resolve=>setTimeout(resolve,30));
assert.equal(children.length,1,'The target frame must be rendered before the button is opened.');
assert.equal(children[0].allowFullscreen,true,'Prepared gallery frames must permit fullscreen requests.');
assert.equal(pool.readyUrl(first).href,'https://test.skola.eduvize.cz/app/a');
assert.equal(pool.isReady('https://test.skola.eduvize.cz/app/a'),true);
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/a'),true);
assert.equal(pool.active(),children[0]);
assert.equal(children.length,1,'Activation must reuse the prepared frame.');
assert.equal(base.classList.contains('hidden'),true);
const second={id:'b',type:'app',label:'B'};
pool.warm([first,second],async item=>({url:new URL('https://test.skola.eduvize.cz/app/'+item.id)}),()=>true);
await new Promise(resolve=>setTimeout(resolve,30));
assert.equal(children.length,2);
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/b'),true);
assert.equal(children.length,2,'Switching buttons must not create another frame.');
bodyClasses.remove('menu-layout');
pool.activate('https://test.skola.eduvize.cz/app/a');
assert.equal(base.style.opacity,'0','A non-menu page keeps the shared content slot for the prepared frame.');
assert.equal(children[0].style.width,'900px');
pool.deactivate();
assert.equal(base.style.opacity,'');
pool.suspend();
assert.equal(children.length,0,'An external school website must not compete with prepared app frames.');
pool.warm([first],async()=>({url:new URL('https://test.skola.eduvize.cz/app/a')}),()=>true);
await new Promise(resolve=>setTimeout(resolve,30));
assert.equal(children.length,1,'Prepared frames resume after returning to the kiosk menu.');
pool.reset('profile-b:revision-1');
assert.equal(children.length,0);
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/a'),false);
console.log('Kiosk buttons reveal preloaded frames and reuse the same content slot.');
