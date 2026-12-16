const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
let timer,resolvePlay;
const listeners=new Map();
function element(name){
 const classes=new Set();
 return {name,hidden:false,src:'',style:{},children:[],classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v),toggle:(v,on)=>on?classes.add(v):classes.delete(v)},setAttribute(){},removeAttribute(){},addEventListener(){},append(...nodes){this.children.push(...nodes)},querySelector(){return null},pause(){},load(){},play(){return new Promise(resolve=>{resolvePlay=resolve})}};
}
const body=element('body'),created=[];
const document={body,createElement:name=>{const node=element(name);created.push(node);return node},querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null};
const root={addEventListener:(name,fn)=>listeners.set(name,fn)};
const context={window:root,document,location:{origin:'https://test.skola.eduvize.cz'},innerHeight:900,innerWidth:1600,setInterval:fn=>{timer=fn;return 1},clearInterval(){},URL,Date};
vm.runInNewContext(fs.readFileSync(__dirname+'/../kiosk-screen-saver.js','utf8'),context);
const id='a'.repeat(32),media='b'.repeat(32);
const saver=root.EduvizeKioskScreenSaver.mount({screenSaver:{mode:'video',idleSeconds:5,url:`https://test.skola.eduvize.cz/api/public/v1/outputs/${id}/media/${media}`}},()=>0,()=>{});
timer();
const layer=body.children[0];
assert.equal(layer.hidden,false);
assert.equal(layer.classList.contains('is-preparing'),true,'Video stays visually hidden until play starts');
resolvePlay();
Promise.resolve().then(()=>{
 assert.equal(layer.classList.contains('is-preparing'),false,'Video appears after playback starts');
 saver.stop();
 console.log('Screensaver video reveals only after play starts');
});
