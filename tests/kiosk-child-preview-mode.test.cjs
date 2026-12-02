const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/eduvize-kiosek/kiosk-canonical-runtime-fixed.js', 'utf8');
const fn = source.match(/function previewOutputId\(frame\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(fn);
const embedFn = source.match(/function embeddedPresentationFor\(child\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(embedFn);
const id = 'a'.repeat(32);
const origin = 'https://test.skola.eduvize.cz';
const policies = {
  menu:'/jidelnicek/published.html', weather:'/pocasi/published',
  transport:'/eduvize-jizdni-rady/published.html', holidays:'/eduvize-svatky/published.html',
  wisdom:'/eduvize-moudrost-dne/published.html', documents:'/eduvize-dokumenty/published.html',
  news:'/aktuality/published', 'school-systems':'/skolni-systemy/published.html',
  'day-progress':'/prubeh-dne/', 'school-calendar':'/eduvize-skolni-kalendar/published.html',
  gallery:'/eduvize-styly/fotogalerie/published.html',
};
const child = { location: { href: '' } };
const frame = {src:'about:blank',dataset:{currentUrl:''},contentWindow:child,clientWidth:2780,clientHeight:1880};
const ctx = {
  URL, URLSearchParams,
  location: { origin, href: origin + '/eduvize-kiosek/index.html?preview=1', search: '?preview=1' },
  previewChild: { id, appId: 'transport' },
  policy: app => ({ path: policies[app] }),
  document: {getElementById: name => name === 'contentFrame' ? frame : null,body:{classList:{contains:()=>true}}},
  stopped:false,activeChild:null,nestedKioskPage:()=>false,current:null,
};
const previewOutputId = vm.runInNewContext(fn + '\npreviewOutputId', ctx);
const embeddedPresentationFor = vm.runInNewContext(fn + '\n' + embedFn + '\nembeddedPresentationFor', ctx);
const renderer = origin + '/eduvize-jizdni-rady/published.html?edu-output=' + id;
assert.equal(previewOutputId({src:'about:blank',dataset:{currentUrl:renderer}}), id,
  'a frame navigated with location.replace must keep the kiosk presentation');
assert.equal(previewOutputId({src:'about:blank',dataset:{currentUrl:origin+'/other?edu-output='+id}}), null);
assert.equal(previewOutputId({src:'about:blank',dataset:{currentUrl:'https://example.org/eduvize-jizdni-rady/published.html?edu-output='+id}}), null);
assert.equal(previewOutputId({src:'about:blank',dataset:{currentUrl:origin+'/eduvize-jizdni-rady/published.html?edu-output='+id+'&extra=1'}}), null);
assert.equal(previewOutputId({src:origin+'/o/'+id,dataset:{}}), id);
for (const [appId, path] of Object.entries(policies)) {
  ctx.previewChild = {id,appId,presentation:{mode:'nsp'}};
  frame.dataset.currentUrl = origin + path + '?edu-output=' + id;
  child.location.href = frame.dataset.currentUrl;
  const presentation = embeddedPresentationFor(child);
  assert.equal(presentation?.mode,'kiosk',appId+' must use the shared kiosk presentation');
  assert.equal(presentation?.geometry?.width,2780);
  assert.equal(presentation?.geometry?.height,1880);
}
const index = fs.readFileSync(__dirname + '/eduvize-kiosek/index.html','utf8');
assert.match(index,/childOwnsFormat\(frame\.dataset\.currentUrl\|\|frame\.src\)/,
  'the shared embedded format must suppress legacy layout messages');
console.log('preview URL regression passed');
