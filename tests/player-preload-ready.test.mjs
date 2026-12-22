import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const observers = [];
const listeners = new Map();
const frames = [];
const style = () => ({ setProperty() {} });
const classes = initial => {
  const values = new Set(initial.split(' '));
  return { contains: value => values.has(value), add: value => values.add(value),
    remove: value => values.delete(value) };
};
class Frame {
  constructor() {
    this.dataset = {};
    this.style = style();
    this.classList = classes('player-frame player-frame--loading');
    this.contentWindow = { location: { href: 'https://test.local/output' } };
    this.contentDocument = {
      documentElement: { dataset: { eduOutputContentReady: '0' } },
      status: { hidden: false },
      inner: { style: { visibility: 'hidden' } },
      getElementById(id) { return id === 'status' ? this.status : null; },
      querySelector: () => null,
      querySelectorAll(selector) { return selector === 'iframe' ? [this.inner] : []; },
    };
    this.isConnected = true;
  }
  setAttribute() {}
  remove() { this.isConnected = false; }
  set src(value) { this._src = value; queueMicrotask(() => this.onload?.()); }
  get src() { return this._src; }
}
class Box {
  constructor() { this.dataset = {}; this.style = style(); this.frames = []; this.classList = classes(''); }
  setAttribute() {}
  append(frame) { this.frames.push(frame); frames.push(frame); }
  querySelectorAll() { return this.frames.filter(frame => frame.isConnected); }
  set textContent(value) { this.frames.forEach(frame => frame.remove()); this.frames = []; this._text = value; }
}
const stage = { style: style(), boxes: [], addEventListener() {}, append(box) { this.boxes.push(box); },
  querySelectorAll() { return this.boxes; }, set textContent(value) { this.boxes = []; this._text = value; } };
const status = { textContent: '', hidden: false };
const parent = { postMessage() {} };
const id = n => n.toString(16).padStart(32, '0');
const config = { orientation: 'landscape', layoutId: 1, segments: [{ id: 1,
  entries: [{ appId: 'wisdom', outputId: id(1), seconds: 5 },
    { appId: 'menu', outputId: id(2), seconds: 5 }] }] };
const root = {
  parent, location: { href: 'https://test.local/player.html?preview=1', origin: 'https://test.local' },
  EduvizePlayerModel: { APPS: { wisdom: 'Moudrost dne', menu: 'Jídelníček', weather: 'Počasí' }, validate: value => value,
    layout: () => [{ id: 1, x: 0, y: 0, width: 3840, height: 2160,
      canvasWidth: 3840, canvasHeight: 2160 }],
    renderer: (_, outputId) => 'https://test.local/output/' + outputId },
  EduvizePageTiming: { load: async () => {}, extra: () => 0 },
  EduvizeOutputClient: { create: () => ({ getPublicOutput: async outputId =>
    ({ appId: outputId === id(2) ? 'menu' : outputId === id(3) ? 'weather' : 'wisdom',
      presentation: { mode: 'web', interaction: 'display' } }) }) },
  addEventListener(type, callback) { listeners.set(type, callback); },
  requestAnimationFrame(callback) { queueMicrotask(callback); },
  setTimeout, clearTimeout,
};
const documentElement = { dataset: {} };
const context = { window: root, location: root.location, document: { documentElement, getElementById: id => id === 'stage' ? stage : status,
  createElement: tag => tag === 'iframe' ? new Frame() : new Box() },
  MutationObserver: class { constructor(callback) { this.callback = callback; }
    observe(target) { observers.push({ target, callback: this.callback }); }
    disconnect() { const index = observers.findIndex(item => item.callback === this.callback);
      if (index >= 0) observers.splice(index, 1); } },
  URL, AbortController, AbortSignal, innerWidth: 3840, innerHeight: 2160,
  setTimeout: (callback, ms) => setTimeout(callback, ms === 5000 ? 35 : ms), clearTimeout,
  setInterval: () => 0, clearInterval() {},
};
vm.runInNewContext(fs.readFileSync(new URL('../player-runtime.js', import.meta.url), 'utf8'), context);
listeners.get('message')({ origin: root.location.origin, source: parent,
  data: { type: 'eduvize-player-preview', config } });
assert.equal(documentElement.dataset.kioskPublicationState, 'ready', 'native watchdog must recognize a ready player');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
await delay(5);
assert.equal(frames.length, 1);
assert.equal(frames[0].classList.contains('player-frame--loading'), true,
  'iframe load must not reveal content before application data is ready');
frames[0].contentDocument.documentElement.dataset.eduOutputContentReady = '1';
observers.forEach(item => item.callback());
await delay(5);
assert.equal(frames[0].classList.contains('player-frame--loading'), false);
await delay(5);
assert.equal(frames.length, 2, 'following output should be preloaded');
frames[1].contentDocument.documentElement.dataset.eduOutputContentReady = '1';
observers.forEach(item => item.callback());
await delay(45);
assert.equal(frames[0].isConnected, true, 'old content must remain while menu data is pending');
assert.equal(frames[1].classList.contains('player-frame--loading'), true);
frames[1].contentDocument.documentElement.dataset.menuPublicReady = 'ready';
observers.forEach(item => item.callback());
await delay(5);
assert.equal(frames[1].classList.contains('player-frame--loading'), false);
assert.equal(frames[0].isConnected, false);
listeners.get('message')({ origin: root.location.origin, source: parent,
  data: { type: 'eduvize-player-preview', config: { ...config, segments: [{ id: 1,
    entries: [{ appId: 'weather', outputId: id(3), seconds: 5 }] }] } } });
await delay(5);
const weather = frames.at(-1);
weather.contentDocument.status.hidden = false;
weather.contentDocument.inner.style.visibility = 'hidden';
observers.forEach(item => item.callback());
await delay(5);
assert.equal(weather.classList.contains('player-frame--loading'), true,
  'weather must remain hidden while its live data is loading');
weather.contentDocument.status.hidden = true;
weather.contentDocument.inner.style.visibility = 'visible';
observers.forEach(item => item.callback());
await delay(5);
assert.equal(weather.classList.contains('player-frame--loading'), false);
listeners.get('message')({ origin: root.location.origin, source: parent,
  data: { type: 'eduvize-player-preview', config: { ...config, segments: [{ id: 1,
    entries: [{ appId: 'weather', outputId: id(4), seconds: 5 }] }] } } });
await delay(5);
assert.equal(frames.at(-1).isConnected, false,
  'a renderer rejected by publication validation must not remain as a hidden iframe');
assert.equal(stage.boxes.at(-1).querySelectorAll('iframe').length, 0);
listeners.get('pagehide')();
assert.equal(documentElement.dataset.kioskPublicationState, 'pending');
