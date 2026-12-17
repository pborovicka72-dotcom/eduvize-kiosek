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
  let backdrop = null, backdropContext = null, segmentBackgrounds = [];
  function report(message) { status.textContent = message; status.hidden = !message; }
  function discard(frame) { frame?._surfaceObserver?.disconnect(); frame?.remove(); }
  function paintBackdrop() {
    if (!backdropContext || !currentConfig) return;
    model.layout(currentConfig.orientation, currentConfig.layoutId).forEach((rect, index) => {
      backdropContext.fillStyle = segmentBackgrounds[index] || '#fff';
      backdropContext.fillRect(rect.x, rect.y, rect.width, rect.height);
    });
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
  }
  function stop() {
    for (const player of players) player.stop();
    players = []; stage.replaceChildren(); backdrop = null; backdropContext = null; segmentBackgrounds = [];
  }
  function segmentPlayer(segment, geometry) {
    const box = document.createElement('section');
    box.className = 'player-segment';
    box.setAttribute('aria-label', 'Segment ' + segment.id);
    Object.assign(box.style, {
      left: geometry.x + 'px',
      top: geometry.y + 'px',
      width: geometry.width + 'px',
      height: geometry.height + 'px',
      background: segment.entries.length ? 'transparent' : '#12384b'
    });
    stage.append(box);
    if (!segment.entries.length) { box.textContent = 'Segment ' + segment.id + ' · Přidejte výstup'; box.classList.add('player-segment--empty'); return { stop() { box.replaceChildren(); } }; }
    let index = -1, timer = 0, active = null, cancelled = false, epoch = 0, firstPage = true;
    const prepared = new Map();
    const schedule = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
    async function verified(entry) {
      const child = await client.getPublicOutput(entry.outputId);
      const g = child.presentation?.geometry;
      const compatible = child.presentation?.mode === 'web' ||
        (child.presentation?.mode === 'nsp' && g?.registryId === 'nsp-4k' &&
         g.orientation === currentConfig.orientation &&
         g.layoutId === currentConfig.layoutId && g.segmentId === segment.id);
      if (child.appId !== entry.appId || !compatible) throw Error('Výstup neodpovídá segmentu.');
    }
    function frameFor(entry) {
      const frame = document.createElement('iframe');
      frame.className = 'player-frame player-frame--loading';
      frame.dataset.outputId = entry.outputId;
      frame.style.width = geometry.width + 'px';
      frame.style.height = geometry.height + 'px';
      frame.style.background = 'transparent';
      frame.title = model.APPS[entry.appId];
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
      frame.setAttribute('allow', 'autoplay');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      const loaded = new Promise((resolve, reject) => {
        const watchdog = setTimeout(() => reject(Error('Načítání výstupu trvá příliš dlouho.')), 20000);
        frame.onload = () => {
          try { if (frame.contentWindow.location.href === 'about:blank') return; } catch (_) { /* Renderer may deny DOM access. */ }
          clearTimeout(watchdog); resolve(frame);
        };
        frame.onerror = () => { clearTimeout(watchdog); reject(Error('Výstup se nenačetl.')); };
      });
      box.append(frame);
      frame.src = model.renderer(entry.appId, entry.outputId);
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
        if (!frame.isConnected) return;
        const color = visibleSurface(frame);
        if (segmentBackgrounds[segment.id - 1] === color) return;
        segmentBackgrounds[segment.id - 1] = color;
        paintBackdrop();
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
    async function show(nextIndex) {
      if (cancelled) return;
      const ticket = ++epoch, entry = segment.entries[nextIndex];
      try {
        // Validate again at display time: a prepared output may have been revoked.
        await verified(entry);
        if (cancelled || ticket !== epoch) return;
        let pending = prepared.get(nextIndex);
        if (!pending) {
          const result = frameFor(entry);
          pending = { frame: result.frame, loaded: result.loaded };
        }
        const frame = await pending.loaded;
        if (!frame) throw Error('Připravený výstup se nenačetl.');
        if (cancelled || ticket !== epoch) { if (!prepared.has(nextIndex)) discard(frame); return; }
        prepared.delete(nextIndex);
        // The next frame is already laid out and loaded while the old one is visible.
        syncFrameSurface(frame);
        frame.classList.remove('player-frame--loading');
        const previous = active;
        active = frame; index = nextIndex;
        if (previous && previous !== frame) discard(previous);
        const following = (index + 1) % segment.entries.length;
        prepare(following);
        if (segment.entries.length > 1) schedule(() => show(following),
          (Math.max(entry.seconds, 5) + (firstPage ? root.EduvizePageTiming.extra() : 0)) * 1000);
        firstPage = false;
      } catch (error) {
        if (!cancelled && ticket === epoch) {
          const failed = prepared.get(nextIndex);
          if (failed) { prepared.delete(nextIndex); discard(failed.frame); }
          if ([401, 403, 404, 410].includes(error?.status) && active?.dataset.outputId === entry.outputId) {
            discard(active); active = null;
          }
          schedule(() => show(segment.entries.length > 1 ? (nextIndex + 1) % segment.entries.length : nextIndex), 10000);
        }
      }
    }
    show(0);
    return { stop() { cancelled = true; ++epoch; clearTimeout(timer); box.querySelectorAll('iframe').forEach(discard); box.replaceChildren(); } };
  }
  function renderConfig(raw, nextRevision) {
    const config = model.validate(raw, { allowEmpty: preview });
    const geometry = model.layout(config.orientation, config.layoutId);
    stop(); currentConfig = config; revision = nextRevision;
    segmentBackgrounds = config.segments.map(segment => segment.entries.length ? '#fff' : '#12384b');
    stage.style.background = '#fff';
    backdrop = document.createElement('canvas');
    backdrop.width = config.orientation === 'portrait' ? 2160 : 3840;
    backdrop.height = config.orientation === 'portrait' ? 3840 : 2160;
    Object.assign(backdrop.style, {
      position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none'
    });
    backdropContext = backdrop.getContext('2d', { alpha: false });
    stage.append(backdrop);
    paintBackdrop();
    size(); players = config.segments.map((segment, i) => segmentPlayer(segment, geometry[i]));
    report('');
  }
  async function refresh() {
    if (stopped || !ID.test(outputId || '')) { stop(); report('Neplatný odkaz Přehrávače.'); return; }
    try {
      const snapshot = await client.getPublicOutput(outputId);
      if (stopped) return;
      if (snapshot.appId !== 'player' || !Number.isSafeInteger(snapshot.publishedRevision)) throw Error('Neplatný výstup Přehrávače.');
      if (snapshot.publishedRevision === revision) return;
      renderConfig(snapshot.payload, snapshot.publishedRevision);
    } catch (error) {
      if (stopped) return;
      // An explicit denial clears the scene. A temporary outage keeps the last
      // verified scene while the next poll retries.
      if ([401, 403, 404, 410].includes(error?.status) || !currentConfig) {
        stop(); revision = 0; currentConfig = null;
        report('Přehrávač není dostupný. Připojení se zkusí znovu.');
      } else report('Připojení je přerušené. Zobrazuji poslední ověřený obsah.');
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
  let polling=null;
  async function poll(){
    if(stopped)return;
    await refresh();
    if(stopped)return;
    let seconds=30;
    try{
      const response=await root.fetch('/api/design-system/refresh-intervals',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(3000)});
      if(response.ok){const configured=(await response.json()).intervals?.player;if(Number.isInteger(configured)&&configured>=30&&configured<=300)seconds=configured;}
    }catch(_){}
    if(!stopped)polling=root.setTimeout(poll,seconds*1000);
  }
  root.addEventListener('pagehide', () => { stopped = true; root.clearTimeout(polling); stop(); }, { once: true });
  if (!preview)void poll();
})(window);
