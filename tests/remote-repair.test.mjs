import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../remote.js',import.meta.url),'utf8');
const snapshot={title:'Školní kiosek',revision:'r1',items:[{id:'home',label:'Domů',active:true}]};
async function fixture(hash='',expire=false,stored=new Map(),stateExpired=false,initialSnapshot=snapshot){
 const nodes=new Map(),events={},domEvents={},timers=[],requests=[];
 const element=()=>({hidden:false,value:'',disabled:false,textContent:'',dataset:{},children:[],classList:{add(){},remove(){},toggle(){}},append(n){this.children.push(n);},replaceChildren(){this.children=[];},setAttribute(){},addEventListener(){},querySelector:()=>element(),querySelectorAll(){return this.children;},getTracks(){return [];}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
 const window={addEventListener(n,fn){events[n]=fn;},EduvizeRemote:{async request(path,token,body){
  requests.push({path,token,body});
  if(path==='/join-code')return {session:'S'.repeat(32),controller:'C'.repeat(43),snapshot:initialSnapshot};
  if(path.endsWith('/join')){if(expire)throw Object.assign(Error('Spojení není platné.'),{status:401});return {controller:'C'.repeat(43),snapshot:initialSnapshot};}
  if(path.endsWith('/state')){if(stateExpired)throw Object.assign(Error('Spojení skončilo.'),{status:410});return {snapshot:initialSnapshot};}
  return {};
 }}};
 const sessionStorage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
 const context={window,document:{body:element(),getElementById:get,createElement:element,addEventListener(n,fn){domEvents[n]=fn;}},sessionStorage,location:{hash,pathname:'/eduvize-kiosek/remote.html',search:'',origin:'https://test.skola.eduvize.cz'},history:{replaceState(){}},crypto:{randomUUID:()=> 'test-request-123456'},navigator:{},URL,setTimeout(fn){timers.push(fn);},clearTimeout(){}};
 await vm.runInNewContext(source,context);await Promise.resolve();
 return {get,events,domEvents,timers,requests,stored};
}
const empty=await fixture();assert.equal(empty.get('pairing').hidden,false);
empty.get('pairCode').value='1234 5678';empty.get('pairForm').onsubmit({preventDefault(){}});
await new Promise(r=>setTimeout(r,0));
assert.equal(empty.requests[0].path,'/join-code');assert.equal(empty.requests[0].body.code,'12345678');
assert.equal(empty.get('pairing').hidden,true);assert.equal(empty.get('leave').hidden,false);
await empty.get('leave').onclick();assert.equal(empty.get('pairing').hidden,false);
empty.get('pairCode').value='8765 4321';empty.get('pairForm').onsubmit({preventDefault(){}});
await new Promise(r=>setTimeout(r,0));assert.equal(empty.get('pairing').hidden,true);
const expired=await fixture('#'+'S'.repeat(32)+'.'+'P'.repeat(43),true);
assert.match(expired.get('status').textContent,/Spojení není platné/);assert.equal(expired.get('pairing').hidden,false);
assert.equal(expired.get('menu').children.length,0);
const qr=await fixture('#'+'S'.repeat(32)+'.'+'P'.repeat(43));
assert.equal(qr.get('pairing').hidden,true);assert.equal(qr.requests[0].token,'P'.repeat(43));
await qr.get('scan').onclick();assert.match(qr.get('status').textContent,/Kamera není dostupná/);
const stored=new Map(),paired=await fixture('',false,stored);paired.get('pairCode').value='1234 5678';paired.get('pairForm').onsubmit({preventDefault(){}});
await new Promise(r=>setTimeout(r,0));assert.equal(stored.size,1);
const restored=await fixture('',false,stored);assert.equal(restored.requests[0].path,'/sessions/'+'S'.repeat(32)+'/state');assert.equal(restored.get('pairing').hidden,true);
const expiredState=await fixture('',false,new Map(stored),true);assert.equal(expiredState.get('pairing').hidden,false);assert.equal(expiredState.stored.size,0);
const documentSnapshot={title:'Kiosek · Dokumenty',revision:'r2',activeRefId:'a'.repeat(32),items:[{id:'home',label:'Domů'},{id:'back',label:'Zpět'},{id:'control:0',label:'Předchozí stránka'},{id:'control:1',label:'Další stránka'},{id:'control:2',label:'Zvětšit dokument'},{id:'control:3',label:'Zmenšit dokument'}]};
const swipe=await fixture('#'+'S'.repeat(32)+'.'+'P'.repeat(43),false,new Map(),false,documentSnapshot);
const touch=(x,y)=>({clientX:x,clientY:y}),event=(touches,changedTouches=touches)=>({touches,changedTouches,preventDefault(){}});
swipe.domEvents.touchstart(event([touch(240,20)]));swipe.domEvents.touchmove(event([touch(120,20)]));swipe.domEvents.touchend(event([],[touch(100,20)]));
await Promise.resolve();assert.equal(swipe.requests.find(r=>r.path.endsWith('/commands'))?.body.id,'control:1');
const pinch=await fixture('#'+'S'.repeat(32)+'.'+'P'.repeat(43),false,new Map(),false,documentSnapshot);
pinch.domEvents.touchstart(event([touch(100,420),touch(150,420)]));pinch.domEvents.touchmove(event([touch(80,420),touch(170,420)]));pinch.domEvents.touchend(event([touch(80,420)],[touch(170,420)]));
await Promise.resolve();assert.equal(pinch.requests.find(r=>r.path.endsWith('/commands'))?.body.id,'control:2');
console.log('Manual pairing, expired QR recovery, leave/rejoin, legacy QR and camera fallback passed.');
