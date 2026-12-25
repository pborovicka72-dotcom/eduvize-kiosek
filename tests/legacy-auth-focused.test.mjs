import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {Blob} from 'node:buffer';
import {CompressionStream,DecompressionStream} from 'node:stream/web';
import {gzipSync} from 'node:zlib';
const origin='https://test.skola.eduvize.cz',profile='a'.repeat(32);
const config={title:'Synthetic school',pages:[{id:'home',buttons:[]},{id:'parents',buttons:[]}]};
function fixture(){
 let active=true,expiresAt=Date.now()/1000+60,schoolId=profile,posts=0;const snapshots=new Map(),calls=[];
 const auth={ready:Promise.resolve(),getToken:()=>active?'test-only':'',status:()=>({schoolId}),fetch:async(url,options)=>{
  assert.equal(new URL(url).origin,origin);assert.equal(options.method,'POST');const id=(++posts).toString(16).padStart(32,'0');
  snapshots.set(id,JSON.parse(options.body).config);return new Response(JSON.stringify({id}));}};
 const win={location:{origin},EduvizeAdminAuth:auth,EduvizeKioskEnvironment:{origin},EduvizeOutputModes:{url:u=>u}};win.parent=win;
 const context={window:win,URL,URLSearchParams,TextEncoder,TextDecoder,Response,Blob,CompressionStream,DecompressionStream,Uint8Array,atob,btoa,structuredClone,AbortSignal,fetch:async(url,options)=>{
  calls.push({url,options});assert.equal(new URL(url).origin,origin);
  if(url.includes('/validate?')){assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');return new Response(JSON.stringify({valid:active,scope:'configurations',schoolId,expiresAt}),{status:active?200:401});}
  assert.equal(options.credentials,'same-origin');assert.equal(options.redirect,'error');
  const u=new URL(url),id=u.pathname.split('/').at(-1),ok=snapshots.has(id)&&(!u.searchParams.has('profile')||u.searchParams.get('profile')===profile);
  return new Response(JSON.stringify(ok?{config:snapshots.get(id)}:{}),{status:ok?200:404});}};
 vm.runInNewContext(fs.readFileSync(new URL('../kiosk-output-link.js',import.meta.url),'utf8'),context);
 return {win,context,api:win.EduvizeKioskOutputLink,auth,calls,snapshots,setActive:v=>active=v,setExpiry:v=>expiresAt=v,setSchool:v=>schoolId=v,posts:()=>posts};
}
const raw=Buffer.from(JSON.stringify(config)),legacy=['?config='+raw.toString('base64url'),'#config='+raw.toString('base64url'),'?configz='+gzipSync(raw).toString('base64url')];
{
 const f=fixture(),u=await f.api.url(config,origin+'/config.html',profile);
 assert.equal(f.posts(),1,'even short hosted configurations must be immutable server snapshots');
 assert(u.searchParams.has('kiosk_id'));assert(!u.searchParams.has('configz'));
 for(const suffix of legacy)assert.equal((await f.api.read(origin+'/'+suffix)).title,config.title);
 f.setActive(false);
 for(const suffix of [...legacy,'?preview=1',''])await assert.rejects(f.api.read(origin+'/'+suffix),/ověřený výstup/);
 assert.equal((await f.api.read(u)).title,config.title);
 const before=f.calls.length;
 for(const suffix of ['&config=','&configz=','&preview=0','&preview=1','&kiosk_id=','&kiosk_id='+'f'.repeat(32),'#config=','#config=a&config=b'])await assert.rejects(f.api.read(u.href+suffix));
 for(const suffix of ['?kiosk_id=','?kiosk_id=bad','?config=&config=x','?configz=&config=','?config=&configz=','#config=&config=x','?config=#config='])await assert.rejects(f.api.read(origin+'/'+suffix));
 assert.equal(f.calls.length,before,'ambiguous input must fail before transport');
 await assert.rejects(f.api.url(config,origin+'/config.html'),/přihlaste/);
 const wrongProfile=new URL(u);wrongProfile.searchParams.set('edu-profile','b'.repeat(32));await assert.rejects(f.api.read(wrongProfile));
 const wrongId=new URL(u);wrongId.searchParams.set('kiosk_id','f'.repeat(32));await assert.rejects(f.api.read(wrongId));
}
console.log("Legacy authorization and revocation path passed.");
