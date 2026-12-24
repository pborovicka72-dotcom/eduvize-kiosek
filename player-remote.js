(function () {
  'use strict';
  const outputId = new URL(location.href).searchParams.get('screen');
  const ID = /^[a-f0-9]{32}$/;
  const $ = id => document.getElementById(id);
  const key = 'eduvize-player-controller:' + outputId;
  let publication = null, session = null, timer = 0, reconnecting = false;
  const names = { news: 'Aktuality', documents: 'Dokumenty', gallery: 'Fotogalerie', weather: 'Počasí', menu: 'Jídelníček',
    transport: 'Jízdní řády', 'day-progress': 'Průběh dne', 'school-calendar': 'Školní kalendář', 'school-systems': 'Školní systémy',
    wisdom: 'Moudrost dne', holidays: 'Svátky' };
  function say(message, error = false) { $('status').textContent = message; $('status').classList.toggle('error', error); }
  async function api(path, body, credential) {
    const response = await fetch('/api/player-remote' + path, { method: body === undefined ? 'GET' : 'POST', cache: 'no-store',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(credential ? { Authorization: 'Bearer ' + credential } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!response.ok) { const error = Error((await response.json().catch(() => null))?.detail || 'Spojení není dostupné.');
      error.status = response.status; throw error; }
    return response.json();
  }
  function showControls(message = 'Telefon je připojený.') { $('pairing').hidden = true; $('controls').hidden = false; say(message); }
  function showPairing(message) { session = null; localStorage.removeItem(key); $('pairing').hidden = false; $('controls').hidden = true; say(message, true); }
  function terminal(error) { return [401, 403, 404, 410].includes(error.status) || error.message === 'Publikace se změnila.'; }
  async function load() {
    if (!ID.test(outputId || '')) throw Error('Neplatný štítek obrazovky.');
    try {
      const response = await fetch('/api/public/v1/outputs/' + outputId, { cache: 'no-store' });
      if (!response.ok) { const error = Error('Publikovaná obrazovka není dostupná.'); error.status = response.status; throw error; }
      publication = await response.json();
      if (publication.appId !== 'player' || publication.id !== outputId) throw Error('Štítek nepatří Přehrávači.');
      localStorage.setItem(key + ':publication', JSON.stringify(publication));
    } catch (error) {
      if (terminal(error)) throw error;
      try { publication = JSON.parse(localStorage.getItem(key + ':publication') || 'null'); } catch (_) { publication = null; }
      if (publication?.appId !== 'player' || publication.id !== outputId) throw error;
      reconnecting = true;
    }
    const host = $('sources'); host.replaceChildren();
    for (const segment of publication.payload.segments || []) {
      if (!segment.entries?.length) continue;
      const section = document.createElement('section');
      const title = document.createElement('h2'); title.textContent = 'Plocha ' + segment.id; title.style.fontSize = '1rem'; section.append(title);
      const grid = document.createElement('div'); grid.className = 'grid';
      for (const entry of segment.entries) {
        const row = document.createElement('div'); row.className = 'source';
        const button = document.createElement('button'); button.type = 'button';
        button.textContent = names[entry.appId] || 'Obsah';
        button.onclick = () => select('s' + segment.id + ':' + entry.outputId, button);
        const expand = document.createElement('button'); expand.type = 'button'; expand.className = 'expand';
        expand.textContent = '⛶';
        expand.setAttribute('aria-label', (names[entry.appId] || 'Obsah') + ' na celou obrazovku');
        expand.title = 'Na celou obrazovku';
        expand.onclick = () => select('f' + segment.id + ':' + entry.outputId, expand);
        row.append(button, expand); grid.append(row);
      }
      section.append(grid); host.append(section);
    }
    try { session = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { session = null; }
    if (session?.controller) {
      try { await state(); reconnecting = false; showControls(); }
      catch (error) {
        if (terminal(error)) showPairing('Spojení skončilo. Požádejte o nový kód.');
        else { reconnecting = true; showControls('Spojení se obnovuje…'); }
      }
    }
  }
  async function state() {
    if (!session) return;
    const value = await api('/sessions/' + encodeURIComponent(session.id) + '/state', undefined, session.controller);
    if (value.snapshot?.revision !== String(publication.publishedRevision)) throw Error('Publikace se změnila.');
    return value;
  }
  let commandPending = false;
  async function select(id, button) {
    if (!session || commandPending) return;
    commandPending = true;
    button.disabled = true;
    try {
      const requestId = crypto.randomUUID();
      await api('/sessions/' + encodeURIComponent(session.id) + '/commands', {
        id, revision: String(publication.publishedRevision), requestId
      }, session.controller);
      say('Načítám zvolený obsah na obrazovce…');
      let confirmed = false;
      for (let attempt = 0; attempt < 30; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        let current;
        try { current = await state(); }
        catch (error) { if (terminal(error)) throw error; else continue; }
        if (current.commandResult?.requestId !== requestId) continue;
        confirmed = true;
        say(current.commandResult.applied
          ? (id.startsWith('f') ? 'Obsah je na celé obrazovce.' : id === 'fullscreen:close' ? 'Rozložení obnoveno.' : 'Obsah byl vybrán.')
          : 'Obsah se na obrazovce nepodařilo zobrazit.', !current.commandResult.applied);
        break;
      }
      if (!confirmed) say('Obrazovka zobrazení nepotvrdila. Zkuste volbu znovu.', true);
    } catch (error) { say(error.message, true); }
    finally { button.disabled = false; commandPending = false; }
  }
  $('request').onclick = async () => {
    $('request').disabled = true;
    try { await api('/request-code', { outputId, publishedRevision: publication.publishedRevision }); say('Požadavek byl odeslán. Vyčkejte, až se kód zobrazí na obrazovce.'); $('code').focus(); }
    catch (error) { say(error.message, true); }
    finally { $('request').disabled = false; }
  };
  $('join').onclick = async () => {
    const code = $('code').value.trim();
    if (!/^[0-9]{8}$/.test(code)) { say('Zadejte osm číslic z obrazovky.', true); return; }
    $('join').disabled = true;
    try {
      const value = await api('/join-code', { outputId, code });
      session = { id: value.session, controller: value.controller };
      localStorage.setItem(key, JSON.stringify(session)); showControls();
    } catch (error) { say(error.message, true); }
    finally { $('join').disabled = false; }
  };
  $('leave').onclick = async () => {
    try { await api('/sessions/' + encodeURIComponent(session.id) + '/leave', {}, session.controller); } catch (_) { /* Local disconnect is enough. */ }
    showPairing('Telefon byl odpojen.');
  };
  $('close-fullscreen').onclick = () => select('fullscreen:close', $('close-fullscreen'));
  load().catch(error => say(error.message, true)).finally(() => {
    timer = setInterval(() => {
      if (!publication) { void load().catch(error => say(error.message, true)); return; }
      if (!session) return;
      state().then(() => { if (reconnecting) { reconnecting = false; showControls(); } })
        .catch(error => {
          if (terminal(error)) showPairing('Spojení skončilo. Požádejte o nový kód.');
          else { reconnecting = true; say('Spojení se obnovuje…'); }
        });
    }, 5000);
  });
  addEventListener('pagehide', () => clearInterval(timer), { once: true });
})();
