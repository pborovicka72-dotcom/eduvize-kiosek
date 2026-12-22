/* Shared, strict Player v1 settings for the editor and the public renderer. */
(function (root) {
  'use strict';
  const APPS = Object.freeze({
    news: 'Aktuality', documents: 'Dokumenty školy', menu: 'Jídelníček',
    gallery: 'Fotogalerie', transport: 'Jízdní řády', wisdom: 'Moudrost dne',
    weather: 'Počasí', 'day-progress': 'Průběh dne',
    'school-calendar': 'Školní kalendář', 'school-systems': 'Školní informační systémy',
    holidays: 'Svátky'
  });
  const RENDERERS = Object.freeze({
    news: '/aktuality/published', documents: '/eduvize-dokumenty/published.html',
    menu: '/jidelnicek/published.html', gallery: '/eduvize-styly/fotogalerie/published.html',
    transport: '/eduvize-jizdni-rady/published.html', wisdom: '/eduvize-moudrost-dne/published.html',
    weather: '/pocasi/published', 'day-progress': '/prubeh-dne/',
    'school-calendar': '/eduvize-skolni-kalendar/published.html',
    'school-systems': '/skolni-systemy/published.html', holidays: '/eduvize-svatky/published.html'
  });
  const ID = /^[a-f0-9]{32}$/;
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  function fail(message) { throw new Error(message); }
  function layout(orientation, layoutId) {
    const registry = root.EduvizeNSPLayouts;
    const sizes = registry?.layouts?.[orientation]?.[layoutId];
    const positions = registry?.positions?.[orientation]?.[layoutId];
    if (!sizes || !positions || sizes.length !== positions.length) fail('Neplatná šablona obrazovky.');
    const [width, height] = orientation === 'portrait' ? [2160, 3840] : [3840, 2160];
    return sizes.map(([w, h], i) => {
      const [x, y] = positions[i];
      if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > width || y + h > height) fail('Neplatná geometrie segmentu.');
      return { id: i + 1, x, y, width: w, height: h, canvasWidth: width, canvasHeight: height };
    });
  }
  function validate(value, { allowEmpty = false } = {}) {
    if (!value || Array.isArray(value) || typeof value !== 'object' ||
        Object.keys(value).sort().join('|') !== 'layoutId|orientation|segments|version' || value.version !== 1 ||
        !['portrait', 'landscape'].includes(value.orientation) ||
        !Number.isInteger(value.layoutId)) fail('Neplatné nastavení Přehrávače.');
    const geometry = layout(value.orientation, value.layoutId);
    if (!Array.isArray(value.segments) || value.segments.length !== geometry.length) fail('Každý segment musí mít vlastní seznam výstupů.');
    const segments = value.segments.map((segment, i) => {
      if (!segment || Array.isArray(segment) || typeof segment !== 'object' ||
          Object.keys(segment).sort().join('|') !== 'entries|id' || segment.id !== i + 1 ||
          !Array.isArray(segment.entries) || segment.entries.length > 20 ||
          (!allowEmpty && segment.entries.length === 0)) fail('Segment nemá platný obsah.');
      return { id: segment.id, entries: segment.entries.map(entry => {
        if (!entry || Array.isArray(entry) || typeof entry !== 'object' ||
            Object.keys(entry).sort().join('|') !== 'appId|outputId|seconds' ||
            !hasOwn(APPS, entry.appId) || !ID.test(entry.outputId || '') ||
            !Number.isInteger(entry.seconds) || entry.seconds < 5 || entry.seconds > 3600)
          fail('Výstup musí mít aplikaci a dobu zobrazení 5–3600 sekund.');
        return { appId: entry.appId, outputId: entry.outputId, seconds: entry.seconds };
      }) };
    });
    return { version: 1, orientation: value.orientation, layoutId: value.layoutId, segments };
  }
  function empty(orientation = 'landscape', layoutId = 1) {
    return { version: 1, orientation, layoutId, segments: layout(orientation, layoutId).map(({ id }) => ({ id, entries: [] })) };
  }
  function renderer(appId, outputId, base = root.location.origin) {
    if (!hasOwn(RENDERERS, appId) || !ID.test(outputId || '')) fail('Neplatný publikovaný výstup.');
    const url = new URL(RENDERERS[appId], base);
    if (url.origin !== base) fail('Cizí adresa výstupu.');
    url.searchParams.set('edu-output', outputId);
    return url.href;
  }
  function appSegmentAllowed(item, rect, orientation, layoutId) {
    const appId = item?.appId, presentation = item?.presentation;
    if (!hasOwn(APPS, appId) || !rect || !presentation || presentation.mode !== 'nsp') return false;
    const geometry = root.EduvizeNSPLayouts;
    const w = rect.width, h = rect.height, block = rect.id;
    if (!geometry?.layouts?.[orientation]?.[layoutId]?.[block - 1]) return false;
    const interactive = presentation.interaction === 'interactive';
    if (interactive && geometry.interactionAllowed(w, h, appId, 'nsp') !== true) return false;
    const contentAllowed = () => orientation === 'portrait' && layoutId === 3 && [3, 4].includes(block) ||
      geometry.contentAllowed(w, h, orientation, layoutId, block) === true;
    if (['documents', 'menu', 'gallery', 'school-calendar'].includes(appId)) return contentAllowed();
    if (appId === 'weather') {
      if (item.sourceName === 'Meteostanice') return geometry.kioskAllowed(w, h, orientation, layoutId, block) === true;
      return !interactive || contentAllowed();
    }
    if (appId === 'school-systems') {
      if (!interactive && /(?:Suplování|Události|Veřejné akce)$/.test(item.sourceName || '')) return true;
      const ratio = w / h;
      return w >= 1200 && h >= 1000 && w * h >= 1900000 && ratio >= .55 && ratio <= 2.65;
    }
    return true;
  }
  function libraryGroups(items) {
    const groups = new Map();
    for (const item of items) {
      const p = item.presentation;
      if (p?.mode !== 'nsp' || p.geometry?.registryId !== 'nsp-4k' || !hasOwn(APPS, item.appId)) continue;
      const name = (['news', 'school-systems', 'weather', 'menu', 'gallery'].includes(item.appId) ? item.sourceName || item.label :
        item.label || item.sourceName) || APPS[item.appId];
      const key = JSON.stringify([item.appId, name.trim().toLocaleLowerCase('cs')]);
      if (!groups.has(key)) groups.set(key, { key, appId: item.appId, name: name.trim(), links: [] });
      groups.get(key).links.push(item);
    }
    for (const group of groups.values()) {
      group.links.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '') ||
        (b.publishedRevision || 0) - (a.publishedRevision || 0) || b.id.localeCompare(a.id));
      group.members = group.links.slice();
      const latest = new Map();
      for (const link of group.links) {
        const g = link.presentation.geometry;
        const geometry = [g.orientation, g.layoutId, g.segmentId, link.presentation.interaction].join(':');
        if (!latest.has(geometry)) latest.set(geometry, link);
      }
      group.links = [...latest.values()];
    }
    return [...groups.values()];
  }
  root.EduvizePlayerModel = Object.freeze({ APPS, RENDERERS, layout, validate, empty, renderer, libraryGroups, appSegmentAllowed });
})(typeof window === 'undefined' ? globalThis : window);
