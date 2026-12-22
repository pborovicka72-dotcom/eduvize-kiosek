import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let idle;
const root = {
  parent: { postMessage() {} }, location: { href: 'https://test.local/player.html?preview=1', origin: 'https://test.local' },
  EduvizePlayerModel: {}, EduvizePageTiming: { load: async () => {} },
  EduvizeOutputClient: { create: () => ({}) }, addEventListener() {},
};
const stage = { addEventListener() {}, querySelectorAll: () => [] };
const context = {
  window: root, location: root.location, document: { getElementById: name => name === 'stage' ? stage : { hidden: true } },
  URL, AbortController, innerWidth: 3840, innerHeight: 2160,
  setTimeout(callback) { idle = callback; return 1; }, clearTimeout() {}, setInterval() { return 1; },
};
const source = fs.readFileSync(new URL('../player-runtime.js', import.meta.url), 'utf8')
  .replace('})(window);', 'root.__fullscreenTest = { openFullscreen, closeFullscreen }; })(window);');
vm.runInNewContext(source, context);
const classes = new Set();
const frame = { style: {}, src: 'https://test.local/content' };
const geometry = { x: 872, y: 0, width: 2968, height: 1672, canvasWidth: 3840, canvasHeight: 2160 };
const box = { style: {}, dataset: { width: '2968', height: '1672' },
  classList: { add: value => classes.add(value), remove: value => classes.delete(value) },
  querySelectorAll: () => [frame] };
root.__fullscreenTest.openFullscreen(box, frame, geometry);
assert.equal(box.style.width, '3840px');
assert.equal(box.style.height, '2160px');
assert(classes.has('player-segment--fullscreen'));
assert.equal(frame.src, 'https://test.local/content', 'full screen reuses the loaded frame');
assert.match(frame.style.transform, /^scale\(/);
idle();
assert(!classes.has('player-segment--fullscreen'), 'idle restores the layout');
assert.equal(box.style.left, '872px');
assert.equal(box.style.top, '0px');
assert.equal(frame.style.left, '0px');
assert.equal(frame.style.top, '0px');
console.log('Player full screen reuses the frame and restores layout after inactivity.');
