import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../config.html', import.meta.url), 'utf8');
const start = html.indexOf('function resetPreviewToHome()');
const end = html.indexOf("window.addEventListener('message',e=>", start);
assert(start >= 0 && end > start);
const sent = [];
const pending = new Map();
const frame = {isConnected: true, contentWindow: {postMessage: message => sent.push(message)}};
const controls = {subtitle: {value: ''}, showInfoPanel: {checked: true}, tileCount: {value: '10'}, menuPosition: {value: 'left'}, menuLayout: {value: 'menu'}, defaultApp: {value: 'school-calendar'}, 'kiosk-output-type': {value: 'kiosk'}, status: {textContent: ''}};
const context = {
  c: {pages: [{id: 'home', buttons: [
    {type: 'app', target: 'school-calendar', appUrl: '/o/old-calendar'},
    {type: 'app', target: 'holidays', appUrl: '/o/old-holidays'},
  ]}]},
  current: 'home', livePreviewView: null, previewLayoutKey: '', previewGeometryKey: '',
  schoolIdentity: null,
  previewRevision: 0, previewResetPending: false, profileConfigReady: true,
  segOrientation: 'landscape', segStyle: 1, segBlock: 1,
  kioskSegmentHost: {querySelector: () => frame}, $: id => controls[id],
  normalizeKioskConfig: value => value, structuredClone, location: {origin: 'https://test.skola.eduvize.cz'},
  window: {
    EduvizeTileNavigation: {area: value => ({capacity: Number(value)})},
    EduvizeKioskWeather: {projectSchool: value => value},
    EduvizeAdminAuth: {status: () => ({profileId: 'school-1'})},
    EduvizeKioskApps: {draftPlaceholder: () => false, resolveOutput: button => new Promise(resolve => pending.set(button.target, resolve))},
  },
};
context.withGalleryPreview = value => value;
context.withoutDraftButtons = value => value;
context.previewOutputCache = new Map();
context.previewSendRevision = 0;
vm.runInNewContext(html.slice(start, end), context);

context.syncPreviewFrame();
assert.equal(sent.length, 0, 'No stale app URL may reach the first frame.');
await Promise.resolve();
pending.get('school-calendar')({url: '/o/current-calendar'});
await Promise.resolve();
assert.equal(sent.length, 0, 'The first frame waits for every app on the page.');
pending.get('holidays')({url: '/o/current-holidays'});
await new Promise(resolve => setImmediate(resolve));
assert.equal(sent.length, 1, 'A complete configuration is sent once.');
assert.deepEqual(sent[0].config.pages[0].buttons.map(button => button.appUrl), ['/o/current-calendar', '/o/current-holidays']);

context.c.pages[0].buttons[0].appUrl = '/o/new-draft-calendar';
context.syncPreviewFrame();
context.c.pages[0].buttons[0].appUrl = '/o/newer-draft-calendar';
context.syncPreviewFrame();
await Promise.resolve();
pending.get('school-calendar')({url: '/o/newest-calendar'});
await new Promise(resolve => setImmediate(resolve));
assert.equal(sent.length, 2, 'An obsolete async request must not overwrite the latest view.');
assert.equal(sent.at(-1).config.pages[0].buttons[0].appUrl, '/o/newest-calendar');
console.log('Kiosk preview first-frame and stale-request checks passed.');
