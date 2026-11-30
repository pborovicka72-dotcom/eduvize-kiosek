import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../kiosk-output-link.js',import.meta.url),'utf8');
const origin='https://test.skola.eduvize.cz';

test('preview authority is checked again after logout and ancestor changes',async()=>{
 let token='school-token',valid=true,checks=0;
 const auth={ready:Promise.resolve(),getToken:()=>token};
 const root={location:{origin,search:''},EduvizeKioskEnvironment:{origin},EduvizeAdminAuth:auth};
 root.parent=root;
 const context={window:root,URL,URLSearchParams,Date,fetch:async()=>{
  checks++;
  return new Response(JSON.stringify({valid,scope:'configurations',schoolId:'a'.repeat(32),expiresAt:Date.now()/1000+60}));
 },Response,AbortSignal};
 vm.runInNewContext(source,context);
 const api=root.EduvizeKioskOutputLink;
 assert.equal(await api.authorizedPreview(),true);
 token='';
 assert.equal(await api.authorizedPreview(),false,'logout revokes cached access immediately');
 token='school-token';valid=false;
 assert.equal(await api.authorizedPreview(),false,'server revocation is checked again');
 valid=true;
 delete root.EduvizeAdminAuth;
 root.parent={location:{origin},EduvizeAdminAuth:auth};
 assert.equal(await api.authorizedPreview(),true);
 root.parent.location.origin='https://other.example';
 assert.equal(await api.authorizedPreview(),false,'cross-origin ancestor cannot lend authority');
 assert.equal(checks,3);
});
