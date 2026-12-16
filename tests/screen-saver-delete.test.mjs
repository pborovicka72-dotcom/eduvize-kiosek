import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('a used screen saver file is deleted after warning and the editor turns off',async()=>{
 const elements=new Map();
 function element(id){
  if(!elements.has(id))elements.set(id,{
   value:'',textContent:'',hidden:false,disabled:false,options:[],listeners:new Map(),
   classList:{toggle(){}},querySelector(){return element('previewCanvas');},
   addEventListener(name,fn){this.listeners.set(name,fn);},
   replaceChildren(...children){this.options=[...children];},append(child){this.options.push(child);},
   showModal(){},close(){},pause(){},load(){}
  });
  return elements.get(id);
 }
 const id='a'.repeat(32),profile='b'.repeat(32),deleted=[];let warning='',saved=false;
 const root={
  addEventListener(){},
  EduvizeAdminAuth:{ready:Promise.resolve(),status:()=>({profileId:profile}),fetch:async(url,init)=>{
   if(url.endsWith('/usage'))return {ok:true,json:async()=>({id,name:'sporic.mp4',revision:'rev',usageRevision:'usage-rev',complete:true,canDelete:false,items:[{name:'Kiosek',location:'Spořič obrazovky'}]})};
   deleted.push({url,body:JSON.parse(init.body)});return {ok:true,json:async()=>({ok:true})};
  }},
  EduvizeDocumentUpload:{bind(){}},
 };
 const context={window:root,document:{getElementById:element},Option:class{constructor(text,value){this.text=text;this.value=value;}},
  fetch:async()=>({ok:true,json:async()=>({items:[{id,name:'sporic.mp4',mime:'video/mp4'}]})}),
  confirm:text=>{warning=text;return true;},URL,setTimeout,clearTimeout,console};
 vm.runInNewContext(readFileSync(new URL('../kiosk-screen-saver-admin.js',import.meta.url),'utf8'),context);
 const editor=root.EduvizeKioskScreenSaverAdmin.mount(async change=>{if(change?.deleted)saved=true;});
 await new Promise(resolve=>setTimeout(resolve,0));
 editor.set({mode:'video',landscapeDocumentId:id});
 elements.get('screenSaverLandscapeRemove').listeners.get('click')();
 for(let i=0;i<20&&!saved;i++)await new Promise(resolve=>setTimeout(resolve,0));
 assert.match(warning,/Spořič obrazovky/);
 assert.deepEqual(deleted,[{url:'/api/admin/documents/'+id,body:{confirm:id,expectedRevision:'rev',force:true,expectedUsageRevision:'usage-rev'}}]);
 assert.equal(editor.get().mode,'off');
 assert.equal(editor.get().landscapeDocumentId,'');
 assert.equal(saved,true);
});
