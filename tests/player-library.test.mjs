import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = { EduvizeNSPLayouts: { layouts: { landscape: { 1: [[3840, 2160]] } }, positions: { landscape: { 1: [[0, 0]] } } }, location: { origin: 'https://test.local' } };
const context = vm.createContext({ window: root, URL });
vm.runInContext('Object.hasOwn = undefined', context);
vm.runInContext(fs.readFileSync(new URL('../player-model.js', import.meta.url), 'utf8'), context);
const { libraryGroups } = root.EduvizePlayerModel;
const id = n => n.toString(16).padStart(32, '0');
assert.equal(root.EduvizePlayerModel.validate({ version: 1, orientation: 'landscape', layoutId: 1,
  segments: [{ id: 1, entries: [{ appId: 'wisdom', outputId: id(1), seconds: 30 }] }] }).segments[0].entries.length, 1);
function item(n, appId, sourceName, segmentId, publishedAt, mode = 'nsp', label = '', interaction = 'display') {
  return { id: id(n), appId, sourceName, label, publishedAt, publishedRevision: n,
    presentation: { mode, interaction, geometry: { registryId: 'nsp-4k', orientation: 'landscape', layoutId: 2, segmentId } } };
}
const groups = libraryGroups([
  item(1, 'news', 'Zdroj A', 2, '2026-01-01T00:00:00Z'),
  item(2, 'news', 'Zdroj A', 2, '2026-02-01T00:00:00Z'),
  item(3, 'news', 'Zdroj A', 1, '2026-01-01T00:00:00Z'),
  item(4, 'news', 'Zdroj B', 2, '2026-01-01T00:00:00Z'),
  item(5, 'weather', 'Meteostanice', 2, '2026-01-01T00:00:00Z', 'nsp', 'Obrazovka A'),
  item(6, 'weather', 'Počasí', 2, '2026-01-01T00:00:00Z', 'nsp', 'Obrazovka B'),
  item(7, 'news', 'Zdroj A', 2, '2026-03-01T00:00:00Z', 'web'),
  item(8, 'menu', 'Jídelna A', 2, '2026-01-01T00:00:00Z', 'nsp', 'Obrazovka'),
  item(9, 'menu', 'Jídelna B', 2, '2026-01-01T00:00:00Z', 'nsp', 'Obrazovka'),
  item(10, 'news', 'Zdroj A', 2, '2026-01-15T00:00:00Z', 'nsp', '', 'interactive'),
]);
assert.equal(groups.length, 6);
const news = groups.find(group => group.name === 'Zdroj A');
assert.deepEqual(Array.from(news.links, link => link.id), [id(2), id(10), id(3)]);
assert.equal(news.members.length, 4);
assert.deepEqual(Array.from(groups.filter(group => group.appId === 'weather'), group => group.name), ['Meteostanice', 'Počasí']);
assert.deepEqual(Array.from(groups.filter(group => group.appId === 'menu'), group => group.name), ['Jídelna A', 'Jídelna B']);
