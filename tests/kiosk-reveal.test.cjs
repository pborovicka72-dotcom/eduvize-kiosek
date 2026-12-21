const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const id='a'.repeat(32),origin='https://test.skola.eduvize.cz';

test('NSP kiosk reveals verified menu inside a cross-origin host when its default child remains loading',async()=>{
 let now=0,removed=false,frame,clock=0;
 const timers=new Map();
 const classList={contains:name=>name==='frame-open'||name==='frame-loading',toggle(){}};
 const main={childNodes:[],replaceChildren(...nodes){this.childNodes=nodes;}};
 const document={body:{classList,style:{},append(){}},documentElement:{dataset:{}},querySelector:selector=>selector==='main'?main:null,
  getElementById:()=>null,createElement:tag=>{
   if(tag==='div')return {setAttribute(){},remove(){removed=true},textContent:''};
   frame={style:{},contentWindow:{location:{replace(){}}},contentDocument:{documentElement:{dataset:{kioskPublicationState:'ready'}},body:{classList},getElementById:()=>({classList:{contains:()=>false},style:{opacity:'0'}})},isConnected:true};
   return frame;
  }};
 const snapshot={id,appId:'kiosk',publishedRevision:1,presentation:{mode:'nsp',geometry:{orientation:'landscape',layoutId:1,segmentId:1},interaction:'interactive'},payload:{}};
 const config={menuLayout:true,defaultApp:'menu',pages:[{id:'home',buttons:[{type:'app',target:'menu'}]}]};
 const root={document,location:{origin,href:origin+'/eduvize-kiosek/index.html?edu-output='+id,search:'?edu-output='+id},
  innerWidth:1920,innerHeight:1080,performance:{now:()=>now},setTimeout(fn,delay){timers.set(++clock,{fn,delay});return clock;},
  clearTimeout(key){timers.delete(key)},requestAnimationFrame(){throw Error('Hidden frame must not require animation frames');},
  addEventListener(){},removeEventListener(){},EduvizeOutputClient:{create:()=>({getPublicOutput:async()=>snapshot})},
  EduvizeKioskNativePublication:{create:()=>({config})},EduvizeOutputModes:{},EduvizeOutputActions:{canonicalSlot:()=>{}},
  EduvizeNSPLayouts:{layouts:{landscape:{1:[[1920,1080]]}}},EduvizeNSPViewportFit:{transform:()=>''},
  EduvizeOutputRuntime:{start:()=>({stop(){}})}};
 root.top={get innerWidth(){throw Error('Blocked cross-origin parent window');}};root.parent=root;
 const context={window:root,document,location:root.location,performance:root.performance,innerWidth:1920,innerHeight:1080,URL,URLSearchParams,structuredClone,
  setTimeout:root.setTimeout.bind(root),clearTimeout:root.clearTimeout.bind(root),ResizeObserver:class{},console};
 vm.createContext(context);vm.runInContext(fs.readFileSync(__dirname+'/../kiosk-canonical-runtime.js','utf8'),context);
 assert.equal(await root.EduvizeKioskCanonicalRuntime.wrap(id),true);
 for(let i=0;i<60&&!removed;i++){
  const [key,item]=timers.entries().next().value||[];
  assert.ok(item,'reveal timer must continue while the child is loading');
  timers.delete(key);now+=item.delay;item.fn();
 }
 assert.equal(frame.style.visibility,'visible');
 assert.equal(removed,true);
 assert.ok(now>=5000&&now<15000);
});
