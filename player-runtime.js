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
  function report(message) { status.textContent = message; status.hidden = !message; }
  function discard(frame) { frame?._surfaceObserver?.disconnect(); frame?.remove(); }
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
    const width = Number(box.dataset.width), height = Number(box.dataset.height);
    const bleed = Math.ceil(2 / scale);
    box.style.width = width + bleed + 'px';
    box.style.height = height + bleed + 'px';
    const frame = box.querySelector('iframe.player-frame');
    if (frame) frame.style.transform = 'scale(' + (width + bleed) / width + ',' + (height + bleed) / height + ')';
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
    for (const player of players) player.stop();
    players = []; stage.replaceChildren();
  }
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
    if (!segment.entries.length) { box.textContent = 'Segment ' + segment.id + ' · Přidejte výstup'; box.classList.add('player-segment--empty'); return { stop() { box.replaceChildren(); } }; }
    let index = -1, timer = 0, active = null, cancelled = false, epoch = 0, firstPage = true;
    const schedule = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
    async function show(nextIndex) {
      if (cancelled) return;
      const ticket = ++epoch, entry = segment.entries[nextIndex];
      try {
        const child = await client.getPublicOutput(entry.outputId);
        if (cancelled || ticket !== epoch) return;
        const g = child.presentation?.geometry;
        const compatible = child.presentation?.mode === 'web' ||
          (child.presentation?.mode === 'nsp' && g?.registryId === 'nsp-4k' &&
           g.orientation === currentConfig.orientation &&
           g.layoutId === currentConfig.layoutId && g.segmentId === segment.id);
        if (child.appId !== entry.appId || !compatible)
          throw Error('Výstup neodpovídá segmentu.');
        const frame = document.createElement('iframe');
        frame.className = 'player-frame player-frame--loading';
        frame.dataset.outputId = entry.outputId;
        frame.style.width = geometry.width + 'px';
        frame.style.height = geometry.height + 'px';
        frame.title = model.APPS[entry.appId];
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
        frame.setAttribute('allow', 'autoplay');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        let settled = false;
        const fail = () => { if (settled || cancelled || ticket !== epoch) return; settled = true; discard(frame); schedule(() => show(segment.entries.length > 1 ? (nextIndex + 1) % segment.entries.length : nextIndex), 10000); };
        const watchdog = setTimeout(fail, 20000);
        frame.onload = () => {
          if (settled || cancelled || ticket !== epoch) { discard(frame); return; }
          try { if (frame.contentWindow.location.href === 'about:blank') return; } catch (_) { /* The renderer can still load without DOM access. */ }
          settled = true; clearTimeout(watchdog);
          // The iframe's antialiased edge must blend into the same surface as
          // its application, including when the active profile changes color.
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
          frame.classList.remove('player-frame--loading');
          if (active && active !== frame) discard(active);
          active = frame; index = nextIndex;
          schedule(() => show((index + 1) % segment.entries.length),
            (Math.max(entry.seconds, segment.entries.length === 1 ? 60 : 5) + (firstPage ? root.EduvizePageTiming.extra() : 0)) * 1000);
          firstPage = false;
        };
        frame.onerror = () => { clearTimeout(watchdog); fail(); };
        frame.src = model.renderer(entry.appId, entry.outputId);
        box.append(frame);
        fitSegment(box, Math.min(innerWidth / geometry.canvasWidth, innerHeight / geometry.canvasHeight));
      } catch (error) {
        if (!cancelled && ticket === epoch) {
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
