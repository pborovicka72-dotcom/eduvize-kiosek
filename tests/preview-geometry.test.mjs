import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf("if(PREVIEW){window.addEventListener('message',async event=>");
const end = html.indexOf('// Newline displays', start);
assert(start >= 0 && end > start);
let message, drawn = 0, restored = 0, reported = 0;
const events = [];
const parent = {postMessage() {}};
const context = {
  PREVIEW: true, location: {origin: 'https://test.skola.eduvize.cz'},
  window: {parent, addEventListener: (_, listener) => {message = listener;}, postMessage: () => {}, dispatchEvent: event => events.push(event.type)},
  Event, config: {pages: [{id: 'home'}]}, previewInitialized: true, previewRevision: 1,
  lastPreviewView: 'old', menuPage: 2, page: 'home', inFrame: true, embeddedPage: null,
  selectedMenuItem: {}, history: [], screenSaver: {setConfig() {}},
  activeFrame: () => ({dataset: {currentUrl: '/o/current'}, src: '/o/current'}),
  normalizeKioskConfig: value => value,
  reportPreviewView: () => {reported++;},
  draw: () => {drawn++;},
  restorePreviewView: async () => {restored++; return true;},
};
vm.runInNewContext(html.slice(start, end), context);
await message({source: parent, origin: context.location.origin, data: {type: 'eduvize-kiosk-preview', config: {
  pages: [{id: 'home'}], previewRevision: 2, previewGeometryOnly: true,
  previewView: {page: 'home', inFrame: true, frameUrl: '/o/current'},
}}});
assert.equal(drawn, 0, 'Geometry changes keep the current document.');
assert.equal(restored, 0, 'Geometry changes do not re-open the app.');
assert.equal(reported, 1, 'The parent receives an acknowledgement for the new revision.');
assert.equal(context.previewRevision, 2);
assert(events.includes('resize'));
console.log('Kiosk geometry change preserves the embedded app document.');
