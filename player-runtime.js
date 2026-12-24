(function (root) {
  'use strict';
  const model = root.EduvizePlayerModel;
  void root.EduvizePageTiming.load();
  const ID = /^[a-f0-9]{32}$/;
  const status = document.getElementById('status');
  const stage = document.getElementById('stage');
  const outputId = new URL(location.href).searchParams.get('edu-output');
  const preview = new URL(location.href).searchParams.get('preview') === '1' && root.parent !== root;
  const client = root.EduvizeOutputClient.create({ origin: location.origin });
  let revision = 0, players = [], currentConfig = null, stopped = false;
  let fullscreen = null, fullscreenTimer = 0;
  let startupPending = 0, deferredPreloads = [];
  let remoteSession = null, remoteAck = 0, remoteResult = null, remotePoll = 0, remoteBusy = false;
  const remoteKey = 'eduvize-player-remote:' + outputId;
  function storedSession() { try { return sessionStorage.getItem(remoteKey); } catch (_) { return null; } }
  function storeSession(value) { try { sessionStorage.setItem(remoteKey, JSON.stringify(value)); } catch (_) { /* The live connection remains in memory. */ } }
  function discardSession() { try { sessionStorage.removeItem(remoteKey); } catch (_) { /* Storage may be unavailable on a panel. */ } }
  const pairHost = document.getElementById('player-pair-code');
  const pairDigits = document.getElementById('player-pair-digits');
  async function remoteRequest(path, body, credential) {
    const response = await fetch('/api/player-remote' + path, { method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(credential ? { Authorization: 'Bearer ' + credential } : {}) },
      body: JSON.stringify(body) });
    if (!response.ok) { const error = Error('Párování není dostupné.'); error.status = response.status; throw error; }
    return response.json();
  }
  async function ensureRemote() {
    if (preview || stopped || remoteBusy || !currentConfig || !ID.test(outputId || '')) return;
    remoteBusy = true;
    try {
    if (!remoteSession) {
      const saved = storedSession();
      if (saved) { try { remoteSession = JSON.parse(saved); } catch (_) { /* Start anew. */ } }
      if (!remoteSession || remoteSession.revision !== revision) {
        remoteSession = await remoteRequest('/sessions', { outputId, publishedRevision: revision });
        remoteSession.revision = revision;
        storeSession(remoteSession);
        remoteAck = 0;
        remoteResult = null;
      }
    }
      const state = await remoteRequest('/sessions/' + encodeURIComponent(remoteSession.id) + '/heartbeat',
        { ack: remoteAck, result: remoteResult,
          snapshot: { title: 'Přehrávač', revision: String(revision), items: [] } }, remoteSession.owner);
      remoteResult = null;
      pairDigits.textContent = state.pairRequested ? state.pairCode : '';
      pairHost.hidden = !state.pairRequested;
      for (const command of state.commands || []) {
        if (command.sequence <= remoteAck) continue;
        const match = /^([sf])([1-8]):([a-f0-9]{32})$/.exec(command.id);
        let applied = false;
        try {
          if (command.id === 'fullscreen:close') { closeFullscreen(); applied = true; }
          else if (match) {
            if (match[1] === 's') closeFullscreen();
            applied = await players[Number(match[2]) - 1]?.select?.(match[3], match[1] === 'f') === true;
          }
        } catch (_) { /* Report the failed selection to the controller. */ }
        remoteAck = command.sequence;
        remoteResult = { sequence: command.sequence, requestId: command.requestId, applied };
        await remoteRequest('/sessions/' + encodeURIComponent(remoteSession.id) + '/heartbeat',
          { ack: remoteAck, result: remoteResult }, remoteSession.owner);
        remoteResult = null;
      }
    } catch (error) {
      if ([401, 404, 410].includes(error.status)) {
        remoteSession = null;
        remoteResult = null;
        discardSession();
        pairHost.hidden = true;
      }
    } finally { remoteBusy = false; }
  }
  let interactionIdleSeconds = 30;
  async function loadInteractionIdle() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch('/api/design-system/pagination', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const value = (await response.json()).interactionIdleSeconds;
      if (Number.isInteger(value) && value >= 5 && value <= 3600) interactionIdleSeconds = value;
    } catch (_) { /* Keep the safe default during a temporary outage. */ }
    finally { clearTimeout(timeout); }
  }
  function report(message, kind = '') {
    status.textContent = message;
    status.hidden = !message;
    if (status.dataset) status.dataset.kind = kind;
  }
  function discard(frame) { frame?._cancelLoad?.(); frame?._surfaceObserver?.disconnect(); frame?._activityObservers?.forEach(observer => observer.disconnect()); frame?.remove(); }
  function watchActivity(frame, onActivity) {
    try {
      const observed = new WeakSet();
      const observedFrames = new WeakSet();
      const observers = [];
      const attach = doc => {
        if (!doc) return;
        if (!observed.has(doc)) {
          observed.add(doc);
          for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
            doc.addEventListener(type, onActivity, { capture: true, passive: true });
          const observer = new MutationObserver(() => attach(doc));
          observer.observe(doc.documentElement, { childList: true, subtree: true });
          observers.push(observer);
        }
        for (const child of doc.querySelectorAll('iframe')) {
          try {
            attach(child.contentDocument);
            if (!observedFrames.has(child)) {
              observedFrames.add(child);
              child.addEventListener('load', () => attach(child.contentDocument));
            }
          }
          catch (_) { /* A third-party frame cannot be inspected. */ }
        }
      };
      const doc = frame.contentDocument;
      attach(doc);
      frame._activityObservers = observers;
    } catch (_) { /* Rotation still works if an output blocks activity observation. */ }
  }
  function visibleSurface(frame) {
    try {
      const doc = frame.contentDocument;
      let node = doc?.elementFromPoint(2, 2) || doc?.body;
      while (node) {
        const color = doc.defaultView.getComputedStyle(node).backgroundColor;
        if (color && color !== 'transparent' && !/^rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(color)) return color;
        node = node.parentElement;
      }
    } catch (_) { /* Keep the neutral surface until the child is available. */ }
    return '#edf2f9';
  }
  function fitSegment(box, scale) {
    if (fullscreen?.box === box) return;
    const width = Number(box.dataset.width), height = Number(box.dataset.height);
    const bleed = Math.ceil(2 / scale);
    box.style.width = width + bleed + 'px';
    box.style.height = height + bleed + 'px';
    box.querySelectorAll('iframe.player-frame').forEach(frame => {
      frame.style.transform = 'scale(' + (width + bleed) / width + ',' + (height + bleed) / height + ')';
    });
  }
  function size() {
    if (!currentConfig) return;
    const portrait = currentConfig.orientation === 'portrait';
    const [w, h] = portrait ? [2160, 3840] : [3840, 2160];
    const scale = Math.min(innerWidth / w, innerHeight / h);
    // Keep every segment and iframe at its exact physical size. Scaling the
    // complete canvas once prevents fractional seams between adjacent frames.
    stage.style.width = w + 'px';
    stage.style.height = h + 'px';
    stage.style.transform = 'translate(' + (innerWidth - w * scale) / 2 + 'px,' +
      (innerHeight - h * scale) / 2 + 'px) scale(' + scale + ')';
    stage.querySelectorAll('.player-segment').forEach(box => fitSegment(box, scale));
  }
  function stop() {
    closeFullscreen(false);
    for (const player of players) player.stop();
    players = []; stage.textContent = '';
    document.documentElement.dataset.kioskPublicationState = 'pending';
  }
  function resetFullscreenTimer() {
    clearTimeout(fullscreenTimer);
    if (fullscreen) fullscreenTimer = setTimeout(() => closeFullscreen(), interactionIdleSeconds * 1000);
  }
  function closeFullscreen(resume = true) {
    clearTimeout(fullscreenTimer);
    if (!fullscreen) return;
    const { box, frame, geometry } = fullscreen;
    fullscreen = null;
    box.classList.remove('player-segment--fullscreen');
    Object.assign(box.style, { left: geometry.x + 'px', top: geometry.y + 'px', zIndex: '' });
    Object.assign(frame.style, { left: '0px', top: '0px' });
    fitSegment(box, Math.min(innerWidth / geometry.canvasWidth, innerHeight / geometry.canvasHeight));
    if (resume) players.forEach(player => player.resume?.());
  }
  function openFullscreen(box, frame, geometry) {
    closeFullscreen(false);
    players.forEach(player => player.pause?.());
    fullscreen = { box, frame, geometry };
    const factor = Math.min(geometry.canvasWidth / geometry.width, geometry.canvasHeight / geometry.height);
    Object.assign(box.style, { left: '0px', top: '0px', width: geometry.canvasWidth + 'px',
      height: geometry.canvasHeight + 'px', zIndex: '20' });
    box.classList.add('player-segment--fullscreen');
    frame.style.left = Math.round((geometry.canvasWidth - geometry.width * factor) / 2) + 'px';
    frame.style.top = Math.round((geometry.canvasHeight - geometry.height * factor) / 2) + 'px';
    frame.style.transform = 'scale(' + factor + ')';
    resetFullscreenTimer();
  }
  stage.addEventListener('pointerdown', () => { if (fullscreen) resetFullscreenTimer(); }, { passive: true });
  function segmentPlayer(segment, geometry) {
    const box = document.createElement('section');
    box.className = 'player-segment';
    box.setAttribute('aria-label', 'Segment ' + segment.id);
    box.dataset.width = String(geometry.width);
    box.dataset.height = String(geometry.height);
    Object.assign(box.style, {
      left: geometry.x + 'px',
      top: geometry.y + 'px'
    });
    stage.append(box);
    fitSegment(box, Math.min(innerWidth / geometry.canvasWidth, innerHeight / geometry.canvasHeight));
    if (!segment.entries.length) { box.textContent = 'Segment ' + segment.id + ' · Přidejte výstup'; box.classList.add('player-segment--empty'); return { stop() { box.textContent = ''; } }; }
    let index = -1, timer = 0, active = null, cancelled = false, epoch = 0, firstPage = true, firstAttempt = true;
    const prepared = new Map();
    const presentations = new Map();
    const schedule = (fn, ms) => { clearTimeout(timer); if (!fullscreen) timer = setTimeout(fn, ms); };
    const firstSettled = () => {
      if (!firstAttempt) return;
      firstAttempt = false;
      if (--startupPending === 0) {
        const jobs = deferredPreloads;
        deferredPreloads = [];
        for (const job of jobs) job();
      }
    };
    async function verified(entry) {
      const cached = presentations.get(entry.outputId);
      if (cached && cached.until > Date.now()) return cached.presentation;
      const child = await client.getPublicOutput(entry.outputId);
      const g = child.presentation?.geometry;
      const compatible = child.presentation?.mode === 'web' ||
        (child.presentation?.mode === 'nsp' && g?.registryId === 'nsp-4k' &&
         g.orientation === currentConfig.orientation &&
         g.layoutId === currentConfig.layoutId && g.segmentId === segment.id);
      if (child.appId !== entry.appId || !compatible) throw Error('Výstup neodpovídá segmentu.');
      presentations.set(entry.outputId, { presentation: child.presentation, until: Date.now() + 5 * 60 * 1000 });
      return child.presentation;
    }
    function frameFor(entry) {
      const frame = document.createElement('iframe');
      frame.className = 'player-frame player-frame--loading';
      frame.dataset.outputId = entry.outputId;
      frame.style.width = geometry.width + 'px';
      frame.style.height = geometry.height + 'px';
      frame.title = model.APPS[entry.appId];
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
      frame.setAttribute('allow', 'autoplay');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      const loaded = new Promise((resolve, reject) => {
        let readinessObserver, settled = false;
        const contentReady = doc => {
          const html = doc.documentElement;
          // Weather's published route is an outer viewport wrapper. It never
          // runs the shared output runtime, so it has no shared ready marker.
          if (entry.appId === 'weather') return doc.getElementById('status')?.hidden === true &&
            [...doc.querySelectorAll('iframe')].some(child => child.style.visibility === 'visible');
          if (html.dataset.eduOutputContentReady !== '1') return false;
          // A few adapters start their live-data read in onReady. Their own
          // visual readiness must also finish before the frame can be shown.
          if (entry.appId === 'menu') return html.dataset.menuPublicReady === 'ready';
          if (entry.appId === 'news') return !html.hasAttribute('data-news-pending') &&
            !doc.getElementById('news-stage')?.hidden;
          if (entry.appId === 'documents') return html.dataset.eduOutputReady === 'true' &&
            !doc.getElementById('documentLoading')?.getClientRects().length;
          if (entry.appId === 'transport') return !!doc.getElementById('rows');
          if (entry.appId === 'school-systems') return html.dataset.eduOutputReady === 'true';
          return true;
        };
        const finish = (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(watchdog);
          readinessObserver?.disconnect();
          if (error) reject(error);
          else root.requestAnimationFrame(() => root.requestAnimationFrame(() => resolve(frame)));
        };
        const watchdog = setTimeout(() => finish(Error('Načítání výstupu trvá příliš dlouho.')), 20000);
        frame._cancelLoad = () => finish(Error('Načítání výstupu bylo zastaveno.'));
        frame.onload = () => {
          try { if (frame.contentWindow.location.href === 'about:blank') return; } catch (_) { /* Renderer may deny DOM access. */ }
          try {
            const html = frame.contentDocument?.documentElement;
            if (!html) throw Error('Výstup nemá dostupný dokument.');
            if (contentReady(frame.contentDocument)) { finish(); return; }
            readinessObserver = new MutationObserver(() => {
              if (contentReady(frame.contentDocument)) finish();
            });
            readinessObserver.observe(html, { attributes: true, childList: true, subtree: true });
          } catch (error) { finish(error); }
        };
        frame.onerror = () => finish(Error('Výstup se nenačetl.'));
      });
      box.append(frame);
      frame.src = model.renderer(entry.appId, entry.outputId);
      fitSegment(box, Math.min(innerWidth / geometry.canvasWidth, innerHeight / geometry.canvasHeight));
      return { frame, loaded };
    }
    function prepare(nextIndex) {
      if (cancelled || segment.entries.length < 2 || prepared.has(nextIndex)) return;
      const entry = segment.entries[nextIndex];
      const pending = { frame: null, loaded: null };
      prepared.set(nextIndex, pending);
      pending.loaded = verified(entry).then(() => {
        if (cancelled || prepared.get(nextIndex) !== pending) return null;
        const result = frameFor(entry); pending.frame = result.frame;
        return result.loaded;
      }).catch(() => {
        if (prepared.get(nextIndex) === pending) prepared.delete(nextIndex);
        discard(pending.frame);
        return null;
      });
    }
    function syncFrameSurface(frame) {
      const syncSurface = () => {
        if (frame.isConnected) box.style.setProperty('--player-surface', visibleSurface(frame));
      };
      syncSurface();
      try {
        const childRoot = frame.contentDocument?.documentElement;
        if (childRoot) {
          let scheduled = false;
          const observer = new MutationObserver(() => {
            if (scheduled) return;
            scheduled = true;
            root.requestAnimationFrame(() => { scheduled = false; syncSurface(); });
          });
          observer.observe(childRoot, { attributes: true, subtree: true, attributeFilter: ['style', 'class', 'hidden', 'data-output-mode'] });
          frame._surfaceObserver = observer;
        }
      } catch (_) { /* The output remains visible without theme observation. */ }
    }
    async function show(nextIndex, expand = false) {
      if (cancelled) return false;
      const ticket = ++epoch, entry = segment.entries[nextIndex];
      let pending = null;
      try {
        // Start the renderer while the public output is being verified. The
        // renderer enforces the same publication, so it remains hidden until
        // both checks and its own content are ready.
        const presentationRequest = verified(entry);
        pending = prepared.get(nextIndex);
        if (!pending) {
          const result = frameFor(entry);
          pending = { frame: result.frame, loaded: result.loaded };
        }
        for (const [position, unused] of prepared) {
          if (position === nextIndex) continue;
          prepared.delete(position);
          discard(unused.frame);
        }
        const [presentation, frame] = await Promise.all([presentationRequest, pending.loaded]);
        if (!frame) throw Error('Připravený výstup se nenačetl.');
        if (cancelled || ticket !== epoch) { if (!prepared.has(nextIndex)) discard(frame); return false; }
        prepared.delete(nextIndex);
        // The next frame is already laid out and loaded while the old one is visible.
        syncFrameSurface(frame);
        frame.dataset.interactive = String(presentation?.interaction === 'interactive');
        frame.classList.remove('player-frame--loading');
        const previous = active;
        active = frame; index = nextIndex;
        if (previous && previous !== frame) discard(previous);
        firstSettled();
        const following = (index + 1) % segment.entries.length;
        if (startupPending) deferredPreloads.push(() => { if (!cancelled) prepare(following); });
        else prepare(following);
        schedule(() => show(following),
          (Math.max(entry.seconds, segment.entries.length === 1 ? 60 : 5) + (firstPage ? root.EduvizePageTiming.extra() : 0)) * 1000);
        if (presentation?.interaction === 'interactive') watchActivity(frame, () => {
          if (cancelled || active !== frame) return;
          if (fullscreen?.frame === frame) resetFullscreenTimer();
          else schedule(() => show(following), interactionIdleSeconds * 1000);
        });
        if (expand) openFullscreen(box, frame, geometry);
        firstPage = false;
        return true;
      } catch (error) {
        if (cancelled || ticket !== epoch) { if (!prepared.has(nextIndex)) discard(pending?.frame); return false; }
        if (!cancelled && ticket === epoch) {
          if (prepared.get(nextIndex) === pending) prepared.delete(nextIndex);
          discard(pending?.frame);
          presentations.delete(entry.outputId);
          firstSettled();
          if ([401, 403, 404, 410].includes(error?.status) && active?.dataset.outputId === entry.outputId) {
            discard(active); active = null;
          }
          schedule(() => show(segment.entries.length > 1 ? (nextIndex + 1) % segment.entries.length : nextIndex), 10000);
        }
        return false;
      }
    }
    show(0);
    // Load departures during startup instead of waiting for all first pages.
    if (segment.entries[1]?.appId === 'transport') prepare(1);
    return { select(id, expand = false) { const position = segment.entries.findIndex(entry => entry.outputId === id);
        if (position < 0) return false;
        if (position === index && active) {
          if (expand) openFullscreen(box, active, geometry);
          else schedule(() => show((index + 1) % segment.entries.length), segment.entries[index].seconds * 1000);
          return true;
        }
        clearTimeout(timer); return show(position, expand);
      },
      pause() { clearTimeout(timer); },
      resume() { if (!cancelled && index >= 0) schedule(() => show((index + 1) % segment.entries.length), segment.entries[index].seconds * 1000); },
      stop() { cancelled = true; ++epoch; clearTimeout(timer); for (const pending of prepared.values()) discard(pending.frame); prepared.clear(); box.querySelectorAll('iframe').forEach(discard); box.textContent = ''; } };
  }
  function renderConfig(raw, nextRevision) {
    const config = model.validate(raw, { allowEmpty: preview });
    const geometry = model.layout(config.orientation, config.layoutId);
    stop(); currentConfig = config; revision = nextRevision;
    startupPending = config.segments.filter(segment => segment.entries.length).length;
    deferredPreloads = [];
    size(); players = config.segments.map((segment, i) => segmentPlayer(segment, geometry[i]));
    if (!preview) { remoteSession = null; remoteResult = null; void ensureRemote(); }
    document.documentElement.dataset.kioskPublicationState = 'ready';
    report('');
  }
  async function refresh() {
    if (stopped || !ID.test(outputId || '')) { stop(); report('Neplatný odkaz Přehrávače.'); return; }
    try {
      const snapshot = await client.getPublicOutput(outputId);
      if (stopped) return;
      if (snapshot.appId !== 'player' || !Number.isSafeInteger(snapshot.publishedRevision)) throw Error('Neplatný výstup Přehrávače.');
      if (snapshot.publishedRevision === revision) { report(''); return; }
      renderConfig(snapshot.payload, snapshot.publishedRevision);
    } catch (error) {
      if (stopped) return;
      // An explicit denial clears the scene. A temporary outage keeps the last
      // verified scene while the next poll retries.
      if ([401, 403, 404, 410].includes(error?.status) || !currentConfig) {
        stop(); revision = 0; currentConfig = null;
        report('Přehrávač není dostupný. Připojení se zkusí znovu.');
      } else report('Spojení přerušeno · zkouším obnovit', 'offline');
    }
  }
  root.addEventListener('resize', size);
  if (preview) {
    root.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== root.parent || event.data?.type !== 'eduvize-player-preview') return;
      try { renderConfig(event.data.config, ++revision); }
      catch (error) { stop(); report(error.message); }
    });
    root.parent.postMessage({ type: 'eduvize-player-preview-ready' }, location.origin);
  }
  const polling = preview ? null : setInterval(refresh, 30000);
  remotePoll = preview ? 0 : setInterval(() => { void ensureRemote(); }, 900);
  void loadInteractionIdle();
  const idlePolling = setInterval(loadInteractionIdle, 30000);
  root.addEventListener('pagehide', () => { stopped = true; clearInterval(polling); clearInterval(remotePoll); clearInterval(idlePolling); stop(); }, { once: true });
  if (!preview) refresh();
})(window);
