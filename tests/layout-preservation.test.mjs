import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const baseline=JSON.parse(fs.readFileSync(new URL('fixtures/layout-preservation.json',import.meta.url),'utf8'));
for(const [path,expected] of Object.entries(baseline.files)){
 const bytes=fs.readFileSync(new URL('../'+path,import.meta.url));
 const actual=createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
 assert.equal(actual,expected,path+': layout differs from the reviewed TEST snapshot');
}
console.log('Administration and published markup/styles match the reviewed TEST snapshot.');
for(const [path,expected] of Object.entries(baseline.markupWithoutScripts||{})){
 const markup=fs.readFileSync(new URL('../'+path,import.meta.url),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 assert.equal(createHash('sha256').update(markup).digest('hex'),expected,path+': markup differs from the reviewed TEST snapshot');
}
