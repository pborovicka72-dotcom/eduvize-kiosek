import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function classes(){const values=new Set();return {add:value=>values.add(value),remove:value=>values.delete(value),contains:value=>values.has(value)};}
const base={classList:classes()};
const children=[];
const footer={id:'navigationActions'};
const document={
 body:{classList:{contains:value=>value==='menu-layout'}},
 getElementById:id=>id==='contentFrame'?base:id==='navigationActions'?footer:null,
 querySelector:selector=>selector==='.wrap'?{insertBefore:(frame,before)=>{assert.equal(before,footer);children.push(frame)}}:null,
 createElement:()=>{
  const handlers={};
  const frame={classList:classes(),style:{},dataset:{},setAttribute(){},addEventListener:type=>{handlers[type]=()=>{};},remove(){const i=children.indexOf(frame);if(i>=0)children.splice(i,1);}};
  frame.addEventListener=(type,handler)=>{handlers[type]=handler;};
  Object.defineProperty(frame,'src',{set(value){frame.url=value;setTimeout(()=>handlers.load?.(),0);},get(){return frame.url;}});
  return frame;
 }
};
const window={};
vm.runInNewContext(fs.readFileSync(new URL('../kiosk-frame-pool.js',import.meta.url),'utf8'),{window,document,URL,setTimeout,clearTimeout,location:{href:'https://test.skola.eduvize.cz/',origin:'https://test.skola.eduvize.cz'},Date,Promise,Error});
const pool=window.EduvizeKioskFramePool;
pool.reset('profile-a:revision-1');
const first={id:'a',type:'app',label:'A'};
pool.warm([first],async()=>({url:new URL('https://test.skola.eduvize.cz/app/a')}),()=>true);
await new Promise(resolve=>setTimeout(resolve,30));
assert.equal(children.length,0,'Preparing an app URL must not load its iframe during kiosk startup.');
assert.equal(pool.readyUrl(first).href,'https://test.skola.eduvize.cz/app/a');
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/a'),true);
assert.equal(pool.active(),children[0]);
assert.equal(base.classList.contains('hidden'),true);
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/b'),false);
const second={id:'b',type:'app',label:'B'};
pool.warm([second],async()=>({url:new URL('https://test.skola.eduvize.cz/app/b')}),()=>true);
await new Promise(resolve=>setTimeout(resolve,30));
assert.equal(children.length,1,'The visible first app remains while the next target is prepared.');
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/b'),true);
assert.equal(children.length,2,'The second iframe is created only when the visitor opens it.');
pool.deactivate();
assert.equal(base.classList.contains('hidden'),false,'An unprepared button can use the normal iframe after a cached one.');
pool.warm([second],async()=>({url:new URL('https://test.skola.eduvize.cz/app/b')}),()=>true);
assert.equal(children.length,1,'Frames outside the current menu page are released.');
pool.reset('profile-b:revision-1');
assert.equal(children.length,0);
assert.equal(pool.active(),base);
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/a'),false);
const slow={id:'slow',type:'app',label:'Slow'},fast={id:'fast',type:'app',label:'Fast'};
pool.warm([slow,fast],async item=>({url:new URL('https://test.skola.eduvize.cz/app/'+item.id)}),frame=>frame.url.endsWith('/fast'));
await new Promise(resolve=>setTimeout(resolve,30));
assert.equal(children.length,0,'Preparing two targets does not start either application.');
assert.equal(pool.readyUrl(fast).href,'https://test.skola.eduvize.cz/app/fast');
assert.equal(pool.activate('https://test.skola.eduvize.cz/app/fast'),true);
assert.equal(children.length,1);
pool.reset('profile-b:revision-2');
pool.warm([first],async()=>({url:new URL('https://another.school.invalid/a')}),()=>true);
await new Promise(resolve=>setTimeout(resolve,30));
assert.equal(children.length,0);
