import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const outputId = 'a'.repeat(32);
const childId = 'b'.repeat(32);
const key = 'eduvize-player-controller:' + outputId;
const values = new Map([
  [key, JSON.stringify({ id: 'session', controller: 'capability' })],
  [key + ':publication', JSON.stringify({ id: outputId, appId: 'player', publishedRevision: 7,
    payload: { segments: [{ id: 1, entries: [{ appId: 'news', outputId: childId }] }] } })],
]);
const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key) };
const elements = new Map();
const node = () => ({ hidden: false, disabled: false, style: {}, textContent: '',
  classList: { toggle() {} }, setAttribute() {}, append() {}, replaceChildren() {}, focus() {} });
const get = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); };
let poll, stateCalls = 0;
const context = { URL, location: { href: 'https://test.local/player-remote.html?screen=' + outputId },
  document: { getElementById: get, createElement: node }, localStorage: storage,
  fetch: async path => {
    if (path.startsWith('/api/public/')) throw TypeError('network offline');
    if (path.endsWith('/state')) {
      stateCalls++;
      if (stateCalls === 1) throw TypeError('network offline');
      return { ok: true, json: async () => ({ snapshot: { revision: '7' } }) };
    }
    throw Error('unexpected request');
  },
  setInterval: callback => { poll = callback; return 1; }, clearInterval() {}, addEventListener() {},
};
vm.runInNewContext(fs.readFileSync(new URL('../player-remote.js', import.meta.url), 'utf8'), context);
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(get('controls').hidden, false, 'cached controls remain available during outage');
assert(values.has(key), 'controller capability survives temporary outage');
assert.match(get('status').textContent, /obnovuje/);
poll();
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(get('status').textContent, 'Telefon je připojený.');
assert(values.has(key), 'reconnection does not require another pairing code');
console.log('Player phone retains pairing and reconnects after a temporary outage.');
