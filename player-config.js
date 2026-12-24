(function (root) {
  'use strict';
  const model = root.EduvizePlayerModel;
  const auth = root.EduvizeAdminAuth;
  const client = root.EduvizeOutputClient.create({ origin: location.origin, getAuthorization: () => {
    const token = auth.getToken('configurations');
    if (!token) throw Error('Přihlaste se ke správě školy.');
    return 'Bearer ' + token;
  } });
  const $ = id => document.getElementById(id);
  const ID = /^[a-f0-9]{32}$/;
  let config = model.empty(), catalog = [], profileId = '', schoolId = '', outputId = '', busy = false, loadEpoch = 0;
  const savedNames = new Map();
  let selectedItem = null, dragging = null, baseline = JSON.stringify(config), lastPreview = '';
  let initializing = false, initialized = false, catalogLoadedAt = 0;
  let catalogState = 'loading', catalogMessage = 'Načítám publikované výstupy…';
  let groups = [];
  const APP_SETTINGS = {
    news: '/aktuality/config', documents: '/config', menu: '/jidelnicek/config.html',
    gallery: '/eduvize-fotogalerie/config.html', transport: '/eduvize-jizdni-rady/config.html',
    wisdom: '/eduvize-moudrost-dne/config.html', weather: '/pocasi/config',
    'day-progress': '/prubeh-dne/config.html', 'school-calendar': '/eduvize-skolni-kalendar/config.html',
    'school-systems': '/skolni-systemy/config.html', holidays: '/eduvize-svatky/config.html'
  };
  function note(message, error = false) { $('status').textContent = message; $('status').dataset.error = String(error); }
  function dirty() { return JSON.stringify(config) !== baseline; }
  function guard() {
    const state = auth.status();
    if (!state.connected || !ID.test(state.profileId || '') || !state.schoolId ||
        state.profileId !== profileId || state.schoolId !== schoolId || !auth.getToken('configurations'))
      throw Error('Školní profil nebo přihlášení se změnily. Obnovte stránku.');
  }
  function option(value, label) { const el = document.createElement('option'); el.value = value; el.textContent = label; return el; }
  function playerDraft(payload) { return { schemaVersion: 1, payloadVersion: 1,
    presentation: { mode: 'web', geometry: null, interaction: 'display', kioskLayout: null }, payload }; }
  function savedLabel(id, name) { return (name || 'Přehrávač') + ' · ' + id.slice(0, 8); }
  function savedActions() {
    $('existing').disabled = busy;
    for (const id of ['new', 'rename', 'duplicate', 'delete']) $(id).disabled = busy || id !== 'new' && !outputId;
    $('print-label').hidden = !outputId || $('open').hidden;
  }
  function screenActionDialog(action, name) {
    const dialog = $('player-screen-dialog'), input = $('player-screen-dialog-name');
    const deleting = action === 'delete';
    $('player-screen-dialog-title').textContent = deleting ? 'Smazat obrazovku' : action === 'duplicate' ? 'Duplikovat obrazovku' : 'Přejmenovat obrazovku';
    $('player-screen-dialog-message').textContent = deleting
      ? 'Obrazovka „' + name + '“ bude trvale smazána. Její veřejný odkaz přestane fungovat a přiřazený panel může ztratit obsah.'
      : action === 'duplicate' ? 'Kopie se vytvoří jako samostatná publikovaná obrazovka. Přiřazení k panelům se nezmění.'
        : 'Nový název se zobrazí v seznamu uložených obrazovek.';
    $('player-screen-dialog-name-field').hidden = deleting;
    input.required = !deleting;
    input.setCustomValidity('');
    input.value = action === 'duplicate' ? ('Kopie – ' + name).slice(0, 120) : name;
    $('player-screen-dialog-confirm').textContent = deleting ? 'Trvale smazat' : action === 'duplicate' ? 'Vytvořit kopii' : 'Uložit název';
    dialog.returnValue = 'cancel';
    return new Promise(resolve => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm' ? deleting ? true : input.value.trim() : null), { once: true });
      dialog.showModal();
      if (!deleting) input.select();
      else $('player-screen-dialog-cancel').focus();
    });
  }
  function selectSaved(id, name) {
    savedNames.set(id, name || 'Přehrávač');
    let item = [...$('existing').options].find(option => option.value === id);
    if (!item) { item = option(id, ''); $('existing').append(item); }
    item.textContent = savedLabel(id, savedNames.get(id)); $('existing').value = id;
    savedActions();
  }
  function button(label, action, disabled = false) {
    const el = document.createElement('button'); el.type = 'button'; el.textContent = label; el.disabled = disabled; el.onclick = action; return el;
  }
  function interactionIcon(interaction, className = 'edu-link-interaction') {
    const interactive = interaction === 'interactive';
    const label = interactive ? 'Interaktivní verze' : 'Běžná verze – pouze zobrazování';
    const icon = document.createElement('span'); icon.className = className;
    icon.dataset.interaction = interactive ? 'interactive' : 'display';
    icon.title = label; icon.setAttribute('role', 'img'); icon.setAttribute('aria-label', label);
    icon.innerHTML = interactive ?
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12V5a2 2 0 0 1 4 0v5l2-1 5 3v5l-3 4h-6l-6-7a2 2 0 0 1 3-2l1 1M3 5H1M5 2V0M2 9l-2 1"/></svg>' :
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h18v13H3zM8 21h8M12 17v4"/></svg>';
    return icon;
  }
  function compatible(item, segmentId, state = config) {
    const p = item.presentation, g = p?.geometry;
    const rect = model.layout(state.orientation, state.layoutId)[segmentId - 1];
    return p?.mode === 'nsp' && g?.registryId === 'nsp-4k' &&
      g.orientation === state.orientation && g.layoutId === state.layoutId && g.segmentId === segmentId &&
      model.appSegmentAllowed(item, rect, state.orientation, state.layoutId);
  }
  function candidates(appId, segmentId) { return groups.filter(group => group.appId === appId)
    .flatMap(group => group.links).filter(item => compatible(item, segmentId)); }
  function sourceAllowed(source, segmentId) {
    const rect = model.layout(config.orientation, config.layoutId)[segmentId - 1];
    return Boolean(rect && source?.members.some(item => model.appSegmentAllowed(item, rect, config.orientation, config.layoutId)));
  }
  function settingsUrl(appId, segmentId) {
    const url = new URL(APP_SETTINGS[appId], location.origin);
    if (segmentId) {
      url.searchParams.set('segment_orientation', config.orientation);
      url.searchParams.set('segment_style', String(config.layoutId));
      url.searchParams.set('segment_block', String(segmentId));
    }
    return url.pathname + url.search;
  }
  function settingsLink(appId, segmentId, label) {
    const link = document.createElement('a');
    link.href = settingsUrl(appId, segmentId);
    link.textContent = label;
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      try {
        if (root.parent !== root && root.top.location.origin === location.origin &&
            root.top.location.pathname === '/eduvize-styly/aplikace.html') {
          root.top.postMessage({ type: 'eduvize-open-application-editor', appPath: new URL(link.href).pathname,
            segment: segmentId ? { orientation: config.orientation, style: config.layoutId, block: segmentId } : null }, location.origin);
          return;
        }
      } catch (_) { /* A standalone editor still has its own complete page. */ }
      root.top.location.assign(link.href);
    });
    return link;
  }
  function preview(force = false) {
    const frame = $('preview');
    if (!frame.contentWindow) return;
    const draft = structuredClone(config);
    for (const segment of draft.segments)
      segment.entries = segment.entries.filter(entry => ID.test(entry.outputId || '') &&
        candidates(entry.appId, segment.id).some(item => item.id === entry.outputId));
    const signature = JSON.stringify(draft);
    if (!force && signature === lastPreview) return;
    lastPreview = signature;
    frame.contentWindow.postMessage({ type: 'eduvize-player-preview', config: draft }, location.origin);
  }
  const LAYOUT_NAMES = {
    landscape: ['Celá obrazovka', 'Hlavní a dvě vedlejší', 'Dva sloupce', 'Hlavní plocha uprostřed',
      'Čtyři stejné části', 'Dvě plochy a dvě lišty', 'Tři sloupce', 'Hlavní plocha a spodní lišta'],
    portrait: ['Celá obrazovka', 'Horní lišta a hlavní plocha', 'Střed a dvě spodní části',
      'Tři části pod sebou', 'Čtyři stejné části']
  };
  function changeLayout(orientation, layoutId) {
    if (orientation === config.orientation && layoutId === config.layoutId) return;
    const next = model.empty(orientation, layoutId);
    const moves = [];
    for (const segment of config.segments) for (const entry of segment.entries) {
      const item = catalog.find(candidate => candidate.id === entry.outputId);
      const targets = next.segments.filter(target => item && compatible(item, target.id, next) && target.entries.length < 20);
      const target = targets.find(candidate => candidate.id === segment.id) || targets[0];
      if (!target) {
        note('Šablonu nelze změnit: Některý výstup není pro nové rozdělení vhodný. Nejdříve jej odeberte nebo nahraďte.', true);
        return;
      }
      target.entries.push({ ...entry });
      if (target.id !== segment.id) moves.push('Segment ' + segment.id + ' → ' + target.id);
    }
    if (moves.length && !confirm('Nová šablona přesune obsah mezi segmenty (' + [...new Set(moves)].join(', ') + '). Pokračovat?')) return;
    config = next; selectedItem = null; render();
    note(moves.length ? 'Šablona byla změněna a obsah převeden do vhodných segmentů.' :
      'Šablona byla změněna. Obsah ve stejných segmentech zůstal zachován.');
  }
  function miniShape(host, orientation, layoutId, selectedSegment = 0) {
    const geometry = model.layout(orientation, Number(layoutId));
    host.dataset.orientation = orientation;
    for (const rect of geometry) {
      const shape = document.createElement('span');
      shape.className = host.classList.contains('edu-link-segment') ? 'edu-link-segment__cell' : 'player-segment-shape';
      shape.textContent = String(rect.id);
      shape.classList.toggle('is-selected', rect.id === Number(selectedSegment));
      shape.style.left = rect.x / rect.canvasWidth * 100 + '%';
      shape.style.top = rect.y / rect.canvasHeight * 100 + '%';
      shape.style.width = rect.width / rect.canvasWidth * 100 + '%';
      shape.style.height = rect.height / rect.canvasHeight * 100 + '%';
      host.append(shape);
    }
  }
  function renderLayouts() {
    const host = $('layouts'); host.replaceChildren();
    for (const [id, rects] of Object.entries(root.EduvizeNSPLayouts.layouts[config.orientation])) {
      const tile = button('', () => changeLayout(config.orientation, Number(id)));
      tile.className = 'player-layout'; tile.setAttribute('aria-pressed', String(Number(id) === config.layoutId));
      tile.setAttribute('aria-label', 'Styl ' + id + ': ' + LAYOUT_NAMES[config.orientation][Number(id) - 1] +
        ', ' + rects.length + (rects.length === 1 ? ' segment' : rects.length < 5 ? ' segmenty' : ' segmentů'));
      const title = document.createElement('strong'); title.textContent = 'Styl ' + id;
      const mini = document.createElement('span'); mini.className = 'player-layout-mini';
      miniShape(mini, config.orientation, id);
      const description = document.createElement('small'); description.textContent = LAYOUT_NAMES[config.orientation][Number(id) - 1];
      tile.append(title, mini, description); host.append(tile);
    }
  }
  function itemById(id) { return catalog.find(item => item.id === id); }
  function outputCount(number) { return number + (number === 1 ? ' výstup' : number > 1 && number < 5 ? ' výstupy' : ' výstupů'); }
  function itemForDrop(data, segmentId) {
    if (data?.kind === 'entry') {
      const entry = config.segments[data.segmentId - 1]?.entries[data.index];
      return itemById(entry?.outputId);
    }
    if (data?.kind === 'catalog') return itemById(data.id);
    if (data?.kind !== 'group') return null;
    const group = groups.find(value => value.key === data.key);
    return group?.links.find(item => compatible(item, segmentId)) || null;
  }
  function chooseInteraction(items) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.className = 'player-choice-dialog';
      const title = document.createElement('h2'); title.textContent = 'Kterou verzi vložit?';
      const hint = document.createElement('p'); hint.textContent = 'Pro tento segment jsou publikované obě verze.';
      const actions = document.createElement('div'); actions.className = 'player-choice-actions';
      for (const interaction of ['display', 'interactive']) {
        const item = items.find(value => value.presentation.interaction === interaction);
        if (!item) continue;
        const choice = document.createElement('button'); choice.type = 'button';
        choice.textContent = interaction === 'interactive' ? 'Interaktivní' : 'Pouze zobrazování';
        choice.onclick = () => { resolve(item); dialog.close(); };
        actions.append(choice);
      }
      dialog.append(title, hint, actions);
      dialog.onclose = () => { resolve(null); dialog.remove(); };
      document.body.append(dialog); dialog.showModal();
    });
  }
  function canPlace(data, segmentId) {
    const target = config.segments[segmentId - 1];
    if (!target) return false;
    const item = itemForDrop(data, segmentId);
    return Boolean(item && compatible(item, segmentId) &&
      (target.entries.length < 20 || data.kind === 'entry' && data.segmentId === segmentId));
  }
  function canTarget(data, segmentId) {
    const target = config.segments[segmentId - 1];
    if (!target || target.entries.length >= 20 && !(data.kind === 'entry' && data.segmentId === segmentId)) return false;
    if (data.kind !== 'group') return canPlace(data, segmentId);
    return sourceAllowed(groups.find(group => group.key === data.key), segmentId);
  }
  async function place(data, segmentId, at = null) {
    if (!canPlace(data, segmentId)) {
      const source = groups.find(value => value.key === data?.key);
      const message = source && sourceAllowed(source, segmentId) ?
        'Aplikace tento segment podporuje, ale pro „' + source.name + '“ ještě chybí publikovaný odkaz. Vytvořte jej v nastavení aplikace.' :
        source ? 'Tento segment není pro aplikaci „' + source.name + '“ dostupný.' :
          'Výstup není pro tento segment dostupný nebo je segment plný.';
      const hint = $('canvas-hint'); hint.textContent = message;
      if (source) {
        const open = settingsLink(source.appId, segmentId, ' Otevřít nastavení →');
        hint.append(open);
      }
      note(message, true);
      return;
    }
    const target = config.segments[segmentId - 1];
    let index = at === null ? (data.kind === 'entry' ? target.entries.length : 0) : at;
    let entry;
    if (data.kind === 'catalog' || data.kind === 'group') {
      const variants = data.kind === 'group' ? groups.find(group => group.key === data.key)?.links.filter(item => compatible(item, segmentId)) || [] : [];
      const item = new Set(variants.map(value => value.presentation.interaction)).size > 1 ?
        await chooseInteraction(variants) : itemForDrop(data, segmentId);
      if (!item || !compatible(item, segmentId) || target.entries.length >= 20) return;
      entry = { appId: item.appId, outputId: item.id, seconds: 30 };
    } else if (data.kind === 'entry') {
      const source = config.segments[data.segmentId - 1];
      [entry] = source.entries.splice(data.index, 1);
      if (source === target && data.index < index) index--;
    } else return;
    target.entries.splice(index, 0, entry);
    selectedItem = { segmentId, index }; dragging = null;
    render(); note('Výstup je v segmentu ' + segmentId + '. Nastavte dobu zobrazení.');
  }
  function dragStart(event, data) {
    dragging = data;
    event.dataTransfer.effectAllowed = data.kind === 'entry' ? 'move' : 'copy';
    event.dataTransfer.setData('text/plain', JSON.stringify(data));
  }
  function dragTarget(node, segmentId, index = null) {
    node.ondragover = event => {
      if (!dragging) return;
      event.preventDefault(); event.stopPropagation();
      node.classList.toggle('is-over', canTarget(dragging, segmentId));
    };
    node.ondragleave = () => node.classList.remove('is-over');
    node.ondrop = event => {
      event.preventDefault(); event.stopPropagation(); node.classList.remove('is-over');
      if (dragging) place(dragging, segmentId, index);
    };
  }
  function touchGrip(data) {
    const grip = document.createElement('span'); grip.className = 'player-drag-grip';
    grip.textContent = '⠿'; grip.title = 'Přetáhnout'; grip.setAttribute('aria-hidden', 'true');
    let start = null;
    grip.onpointerdown = event => {
      if (event.pointerType === 'mouse' || event.button !== 0) return;
      grip.setPointerCapture(event.pointerId);
      start = { id: event.pointerId, x: event.clientX, y: event.clientY, active: false };
      event.preventDefault();
    };
    grip.onpointermove = event => {
      if (!start || start.id !== event.pointerId) return;
      if (!start.active && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8) return;
      start.active = true;
      document.querySelectorAll('.player-canvas-segment.is-over,.player-segment-lane.is-over').forEach(node => node.classList.remove('is-over'));
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-drop-segment]');
      if (target && canTarget(data, Number(target.dataset.dropSegment))) target.classList.add('is-over');
      event.preventDefault();
    };
    grip.onpointerup = event => {
      if (!start || start.id !== event.pointerId) return;
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-drop-segment]');
      const active = start.active; start = null;
      if (target) target.classList.remove('is-over');
      if (active && target) place(data, Number(target.dataset.dropSegment),
        target.dataset.dropIndex === undefined ? null : Number(target.dataset.dropIndex));
    };
    grip.onpointercancel = () => { start = null; document.querySelectorAll('.is-over').forEach(node => node.classList.remove('is-over')); };
    return grip;
  }
  function renderLibrary() {
    const host = $('library-apps');
    const expanded = new Set([...host.querySelectorAll('.player-source[open]')].map(card => card.dataset.sourceKey));
    host.replaceChildren();
    const query = $('library-search').value.trim().toLocaleLowerCase('cs');
    $('library-hint').textContent = catalogState !== 'ready' ? catalogMessage : !groups.length ?
      'Pro tento profil nejsou dostupné veřejné odkazy NSP.' :
      'Přetáhněte kartu na segment vpravo. Pokud pro něj chybí publikovaný odkaz, otevřete nastavení aplikace.';
    for (const [appId, appName] of Object.entries(model.APPS)) {
      const entries = groups.filter(group => group.appId === appId &&
        (!query || (group.name + ' ' + appName).toLocaleLowerCase('cs').includes(query)));
      if (!entries.length) continue;
      const group = document.createElement('section'); group.className = 'player-app-group';
      const summary = document.createElement('div'); summary.className = 'player-app-heading';
      const name = document.createElement('h3'); name.textContent = appName;
      const count = document.createElement('span'); count.textContent = entries.length + (entries.length === 1 ? ' karta' : entries.length < 5 ? ' karty' : ' karet');
      summary.append(name, count); group.append(summary);
      const body = document.createElement('div'); body.className = 'player-app-body';
      for (const source of entries) {
        const data = { kind: 'group', key: source.key };
        const ready = config.segments.some(segment => sourceAllowed(source, segment.id));
        const card = document.createElement('details'); card.className = 'player-source';
        card.dataset.sourceKey = source.key; card.open = expanded.has(source.key);
        card.classList.toggle('is-incompatible', !ready);
        const head = document.createElement('summary'); head.className = 'player-source-heading';
        head.title = 'Přetažení celé karty vloží nejnovější vhodný odkaz. Konkrétní variantu vyberte po rozbalení.';
        head.draggable = ready;
        head.ondragstart = event => dragStart(event, data);
        card.ondragend = () => { dragging = null; card.classList.remove('is-dragging'); };
        if (ready) head.append(touchGrip(data));
        const title = document.createElement('strong'); title.textContent = source.name;
        const countLabel = document.createElement('small'); countLabel.textContent = 'Dostupné odkazy: ' + source.links.length;
        const identity = document.createElement('span'); identity.className = 'player-source-identity'; identity.append(title, countLabel);
        head.append(identity); card.append(head);
        const links = document.createElement('div'); links.className = 'player-available-links';
        for (const item of source.links) {
          const line = document.createElement('div'); line.className = 'player-available-link';
          const linkData = { kind: 'catalog', id: item.id };
          line.draggable = true;
          line.ondragstart = event => dragStart(event, linkData);
          line.ondragend = () => { dragging = null; line.classList.remove('is-dragging'); };
          const description = document.createElement('div'); description.className = 'player-link-meta';
          const g = item.presentation.geometry;
          const preview = document.createElement('span'); preview.className = 'player-link-preview edu-link-preview';
          preview.dataset.orientation = g.orientation;
          const previewShape = document.createElement('span'); previewShape.className = 'edu-link-segment';
          previewShape.style.aspectRatio = g.orientation === 'portrait' ? '2160 / 3840' : '3840 / 2160';
          miniShape(previewShape, g.orientation, g.layoutId, g.segmentId);
          const interaction = item.presentation.interaction === 'interactive';
          const interactionLabel = interaction ? 'Interaktivní' : 'Pouze zobrazování';
          previewShape.setAttribute('role', 'img');
          previewShape.setAttribute('aria-label', (g.orientation === 'portrait' ? 'Na výšku' : 'Na šířku') +
            ', styl ' + g.layoutId + ', segment ' + g.segmentId);
          const orientationIcon = document.createElement('span'); orientationIcon.className = 'edu-link-orientation';
          orientationIcon.title = g.orientation === 'portrait' ? 'Na výšku' : 'Na šířku';
          orientationIcon.setAttribute('aria-label', orientationIcon.title);
          orientationIcon.innerHTML = g.orientation === 'portrait' ?
            '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="3" width="10" height="18" rx="1.5"/></svg>' :
            '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="18" height="10" rx="1.5"/></svg>';
          preview.append(previewShape, orientationIcon, interactionIcon(item.presentation.interaction));
          const caption = document.createElement('span'); caption.className = 'player-link-caption';
          const linkName = (item.label || item.sourceName || '').replace(/^Newline Signage Pro\s*[-–]\s*/i, '').trim();
          if (linkName && linkName !== source.name) {
            const distinct = document.createElement('small'); distinct.textContent = linkName; caption.append(distinct);
          }
          const size = model.layout(g.orientation, Number(g.layoutId))[Number(g.segmentId) - 1];
          for (const fact of [g.orientation === 'portrait' ? 'Na výšku' : 'Na šířku',
            'Styl ' + g.layoutId, size.width + ' × ' + size.height + ' px', interactionLabel]) {
            const line = document.createElement('small'); line.textContent = fact; caption.append(line);
          }
          description.append(preview, caption);
          line.append(description, touchGrip(linkData)); links.append(line);
        }
        const actions = document.createElement('div'); actions.className = 'player-source-actions';
        const create = settingsLink(appId, null, 'Vytvořit další výstup →');
        create.className = 'player-create-output'; actions.append(create);
        card.append(links, actions); body.append(card);
      }
      group.append(body); host.append(group);
    }
  }
  function renderCanvas() {
    const geometry = model.layout(config.orientation, config.layoutId);
    const host = $('screen-map'); host.replaceChildren(); host.dataset.orientation = config.orientation;
    $('screen-stage').dataset.orientation = config.orientation;
    for (const rect of geometry) {
      const segment = config.segments[rect.id - 1];
      const box = document.createElement('div'); box.className = 'player-canvas-segment';
      box.dataset.dropSegment = String(rect.id); box.setAttribute('role', 'group');
      box.setAttribute('aria-label', 'Segment ' + rect.id + ': ' + rect.width + ' × ' + rect.height + ' px, ' +
        outputCount(segment.entries.length));
      box.style.left = rect.x / rect.canvasWidth * 100 + '%'; box.style.top = rect.y / rect.canvasHeight * 100 + '%';
      box.style.width = rect.width / rect.canvasWidth * 100 + '%'; box.style.height = rect.height / rect.canvasHeight * 100 + '%';
      const badge = document.createElement('span'); badge.className = 'player-segment-badge';
      badge.textContent = String(segment.entries.length); badge.title = 'Segment ' + rect.id + ', ' + outputCount(segment.entries.length);
      box.append(badge);
      dragTarget(box, rect.id); host.append(box);
    }
    const lanes = $('segment-lanes'); lanes.replaceChildren();
    for (const rect of geometry) {
      const segment = config.segments[rect.id - 1];
      const lane = document.createElement('section'); lane.className = 'player-segment-lane';
      lane.dataset.dropSegment = String(rect.id);
      const heading = document.createElement('div'); heading.className = 'player-lane-heading';
      const title = document.createElement('h3'); title.textContent = 'Segment ' + rect.id;
      const size = document.createElement('small'); size.textContent = rect.width + ' × ' + rect.height + ' px';
      heading.append(title, size);
      lane.append(heading);
      if (!segment.entries.length) {
        const empty = document.createElement('p'); empty.className = 'player-lane-empty';
        empty.textContent = 'Přetáhněte sem publikovaný výstup.'; lane.append(empty);
      }
      segment.entries.forEach((entry, index) => {
        const item = itemById(entry.outputId);
        const row = document.createElement('div'); row.className = 'player-lane-entry'; row.draggable = true;
        row.dataset.dropSegment = String(rect.id); row.dataset.dropIndex = String(index);
        row.classList.toggle('is-selected', selectedItem?.segmentId === rect.id && selectedItem?.index === index);
        row.ondragstart = event => dragStart(event, { kind: 'entry', segmentId: rect.id, index });
        row.ondragend = () => { dragging = null; row.classList.remove('is-over'); };
        dragTarget(row, rect.id, index);
        row.append(touchGrip({ kind: 'entry', segmentId: rect.id, index }));
        if (item?.presentation?.interaction)
          row.append(interactionIcon(item.presentation.interaction, 'player-lane-interaction'));
        const label = document.createElement('strong'); label.className = 'player-lane-select';
        label.textContent = (index + 1) + '. ' + (item?.label || item?.sourceName || model.APPS[entry.appId] || 'Nedostupný výstup');
        const duration = document.createElement('div'); duration.className = 'player-lane-duration';
        const seconds = document.createElement('input'); seconds.type = 'number'; seconds.min = '5'; seconds.max = '3600';
        seconds.step = '1'; seconds.value = String(entry.seconds); seconds.setAttribute('aria-label', 'Doba zobrazení výstupu ' + (index + 1) + ' v segmentu ' + rect.id + ' v sekundách');
        seconds.onchange = () => {
          const value = Number(seconds.value);
          if (!Number.isInteger(value) || value < 5 || value > 3600) {
            seconds.value = String(entry.seconds); note('Doba zobrazení musí být 5–3600 sekund.', true); return;
          }
          entry.seconds = value; preview(); note('Doba zobrazení byla změněna.');
        };
        const unit = document.createElement('span'); unit.textContent = 's'; unit.setAttribute('aria-hidden', 'true');
        duration.append(seconds, unit);
        const remove = button('', () => { segment.entries.splice(index, 1); render(); });
        remove.className = 'edu-admin__button edu-admin__button--secondary player-lane-remove';
        remove.setAttribute('aria-label', 'Odebrat výstup ' + (index + 1) + ' ze segmentu ' + rect.id);
        remove.title = 'Odebrat výstup';
        remove.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>';
        row.append(label, duration, remove); lane.append(row);
      });
      dragTarget(lane, rect.id); lanes.append(lane);
    }
    $('canvas-hint').textContent = 'Přetáhněte výstup zleva do požadovaného segmentu. V jednom segmentu se výstupy střídají v pořadí níže.';
  }
  function render() {
    for (const control of document.querySelectorAll('[data-orientation]'))
      control.setAttribute('aria-pressed', String(control.dataset.orientation === config.orientation));
    renderLayouts(); renderLibrary(); renderCanvas(); preview();
    if (dirty()) note('Máte nepublikované změny.');
  }
  async function listApp(appId) {
    let after, result = [];
    do {
      const page = await client.listOutputs({ appId, profileId, after, limit: 100 });
      result.push(...page.items.filter(item => item.state === 'published' && !item.archived));
      after = page.nextCursor;
      if (result.length >= 500) break;
    } while (after);
    return result;
  }
  async function listPlayers() {
    let after, items = [];
    do {
      const page = await client.listOutputs({ appId: 'player', profileId, after, limit: 100 });
      items.push(...page.items.filter(item => !['deleted', 'revoked'].includes(item.state)));
      after = page.nextCursor;
    } while (after && items.length < 500);
    return items;
  }
  async function openPlayer(id) {
    guard();
    if (!ID.test(id)) throw Error('Neplatný odkaz na nastavení.');
    const current = await client.getOutput(id); guard();
    if (current.appId !== 'player' || current.profileId !== profileId) throw Error('Výstup patří jinému profilu.');
    config = model.validate(current.draft.payload);
    outputId = id;
    baseline = JSON.stringify(config); selectedItem = null;
    const url = new URL(location.href); url.searchParams.set('player-id', id); history.replaceState(null, '', url);
    selectSaved(id, current.label || savedNames.get(id));
    $('open').hidden = current.state !== 'published';
    $('copy').disabled = current.state !== 'published';
    if (current.state === 'published') $('open').href = current.url;
    savedActions();
    render(); note('Přehrávač byl načten.');
  }
  async function loadCatalog(epoch) {
    const previous = JSON.stringify([catalog, config]);
    if (!initialized) { catalogState = 'loading'; catalogMessage = 'Načítám publikované výstupy školy…'; renderLibrary(); }
    if (!initialized) note('Načítám publikované výstupy školy…');
    const results = await Promise.allSettled(Object.keys(model.APPS).map(appId => listApp(appId)));
    if (epoch !== loadEpoch) return;
    const failed = results.filter(result => result.status === 'rejected' && result.reason?.status !== 422);
    const found = results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      .filter(item => item.state === 'published' && item.publishedSummary?.presentation)
      .map(item => ({ id: item.id, appId: item.appId, presentation: item.publishedSummary.presentation,
        publishedAt: item.publishedSummary.publishedAt, publishedRevision: item.publishedSummary.publishedRevision,
        sourceName: item.publishedSummary.sourceName, label: item.label || '' }));
    catalog = found; groups = model.libraryGroups(found);
    for (const segment of config.segments) for (const entry of segment.entries) {
      const source = groups.find(group => group.members.some(item => item.id === entry.outputId));
      const current = source?.members.find(item => item.id === entry.outputId);
      const latest = source?.links.find(item => compatible(item, segment.id) &&
        item.presentation.interaction === current?.presentation.interaction);
      if (latest) entry.outputId = latest.id;
    }
    catalogState = 'ready'; catalogMessage = '';
    catalogLoadedAt = Date.now();
    if (!initialized || previous !== JSON.stringify([catalog, config])) render();
    if (failed.length) note('Některé výstupy se nepodařilo načíst. Obnovte stránku před publikováním.', true);
    else if (!initialized) note(groups.length ? 'Katalog publikovaných výstupů je připraven.' :
      'V tomto profilu zatím nejsou dostupné veřejné odkazy NSP. Nejprve je vytvořte v nastavení aplikací.');
  }
  async function publish() {
    if (busy) return;
    try {
      guard();
      const payload = model.validate(config);
      for (const segment of payload.segments) for (const entry of segment.entries)
        if (!candidates(entry.appId, segment.id).some(item => item.id === entry.outputId))
          throw Error('Vybraný výstup není dostupný pro segment ' + segment.id + '.');
      busy = true; $('publish').disabled = true; savedActions(); note('Ukládám a publikuji Přehrávač…');
      const draft = playerDraft(payload);
      let current;
      if (outputId) {
        current = await client.getOutput(outputId); guard();
        if (current.appId !== 'player' || current.profileId !== profileId) throw Error('Výstup patří jinému profilu.');
        current = await client.saveDraft(outputId, { expectedRevision: current.revision, draft }, client.newOperation());
      } else {
        const assembly = await client.createAssembly({ schemaVersion: 1, appId: 'player', profileId }, client.newOperation()); guard();
        current = await client.createOutput({ schemaVersion: 1, appId: 'player', profileId, assemblyId: assembly.id, draft }, client.newOperation());
        outputId = current.id;
        const url = new URL(location.href); url.searchParams.set('player-id', outputId); history.replaceState(null, '', url);
      }
      guard();
      current = await client.publishOutput(outputId, { expectedRevision: current.revision }, client.newOperation());
      const link = await client.getOutputLink(outputId); guard();
      $('open').href = link.url; $('open').hidden = false; $('copy').disabled = false;
      selectSaved(outputId, current.label || savedNames.get(outputId));
      baseline = JSON.stringify(config);
      note('Přehrávač je publikovaný. Odkaz lze přiřadit spárované Android obrazovce.');
    } catch (error) { note(error.message || 'Publikování se nezdařilo.', true); }
    finally { busy = false; $('publish').disabled = false; savedActions(); }
  }
  async function renameSaved() {
    if (!outputId || busy) return;
    const id = outputId;
    const name = await screenActionDialog('rename', savedNames.get(id) || 'Přehrávač');
    if (name === null || id !== outputId) return;
    if (!name || name.length > 120) { note('Název musí mít 1–120 znaků.', true); return; }
    try {
      guard(); busy = true; $('publish').disabled = true; savedActions();
      const current = await client.getOutput(id); guard();
      if (current.appId !== 'player' || current.profileId !== profileId) throw Error('Obrazovka patří jinému profilu.');
      const renamed = await client.renameOutput(id, { expectedRevision: current.revision, label: name }, client.newOperation()); guard();
      if (renamed.label !== name) throw Error('Server nepotvrdil nový název.');
      selectSaved(id, name); note('Název obrazovky byl uložen.');
    } catch (error) { note(error.message || 'Přejmenování se nezdařilo.', true); }
    finally { busy = false; $('publish').disabled = false; savedActions(); }
  }
  async function duplicateSaved() {
    if (!outputId || busy) return;
    const original = outputId;
    const name = await screenActionDialog('duplicate', savedNames.get(original) || 'Přehrávač');
    if (name === null || original !== outputId) return;
    if (!name || name.length > 120) { note('Název musí mít 1–120 znaků.', true); return; }
    let copyId = '';
    try {
      guard();
      const payload = model.validate(config);
      for (const segment of payload.segments) for (const entry of segment.entries)
        if (!candidates(entry.appId, segment.id).some(item => item.id === entry.outputId))
          throw Error('Vybraný výstup není dostupný pro segment ' + segment.id + '.');
      busy = true; $('publish').disabled = true; savedActions(); note('Vytvářím kopii obrazovky…');
      const assembly = await client.createAssembly({ schemaVersion: 1, appId: 'player', profileId }, client.newOperation()); guard();
      let copy = await client.createOutput({ schemaVersion: 1, appId: 'player', profileId,
        assemblyId: assembly.id, draft: playerDraft(payload) }, client.newOperation()); guard();
      copyId = copy.id;
      copy = await client.renameOutput(copyId, { expectedRevision: copy.revision, label: name }, client.newOperation()); guard();
      copy = await client.publishOutput(copyId, { expectedRevision: copy.revision }, client.newOperation()); guard();
      const link = await client.getOutputLink(copyId); guard();
      config = payload; outputId = copyId; baseline = JSON.stringify(config); selectedItem = null;
      const url = new URL(location.href); url.searchParams.set('player-id', copyId); history.replaceState(null, '', url);
      selectSaved(copyId, name); $('open').href = link.url; $('open').hidden = false; $('copy').disabled = false;
      render(); note('Kopie obrazovky byla vytvořena a publikována. Přiřazení k obrazovkám se nemění.');
    } catch (error) {
      if (copyId) { savedNames.set(copyId, name); $('existing').append(option(copyId, savedLabel(copyId, name))); }
      note((error.message || 'Duplikace se nezdařila.') + (copyId ? ' Rozpracovanou kopii najdete v uložených obrazovkách.' : ''), true);
    } finally { busy = false; $('publish').disabled = false; savedActions(); }
  }
  async function deleteSaved() {
    if (!outputId || busy) return;
    const id = outputId;
    if (!await screenActionDialog('delete', savedNames.get(id) || 'Přehrávač') || id !== outputId) return;
    try {
      guard(); busy = true; $('publish').disabled = true; savedActions();
      const current = await client.getOutput(id); guard();
      if (current.appId !== 'player' || current.profileId !== profileId) throw Error('Obrazovka patří jinému profilu.');
      const removed = await client.deleteOutput(id, { expectedRevision: current.revision, confirmId: id }, client.newOperation()); guard();
      if (removed.state !== 'deleted') throw Error('Server nepotvrdil smazání obrazovky.');
      $('existing').querySelectorAll('option').forEach(item => { if (item.value === id) item.remove(); });
      savedNames.delete(id); config = model.empty(); outputId = ''; selectedItem = null; baseline = JSON.stringify(config);
      const url = new URL(location.href); url.searchParams.delete('player-id'); history.replaceState(null, '', url);
      $('existing').value = ''; $('open').hidden = true; $('copy').disabled = true;
      render(); note('Obrazovka byla trvale smazána.');
    } catch (error) { note(error.message || 'Smazání se nezdařilo.', true); }
    finally { busy = false; $('publish').disabled = false; savedActions(); }
  }
  async function init() {
    if (initializing || initialized) return;
    initializing = true;
    try {
    await auth.ready;
    const initial = auth.status();
    if (!initial.connected || !initial.schoolId) {
      catalogState = 'error'; catalogMessage = 'Přihlaste se a vyberte školní profil.'; renderLibrary(); note(catalogMessage); return;
    }
    const requested = new URL(location.href).searchParams.get('edu-profile');
    if (requested && !ID.test(requested)) {
      catalogState = 'error'; catalogMessage = 'Neplatný školní profil v odkazu.'; renderLibrary(); note(catalogMessage, true); return;
    }
    if (requested && requested !== initial.profileId) await auth.selectProfile(requested);
    const state = auth.status();
    if (!ID.test(state.profileId || '') || requested && requested !== state.profileId) {
      catalogState = 'error'; catalogMessage = 'Požadovaný školní profil se nepodařilo aktivovat.';
      renderLibrary(); note(catalogMessage, true); return;
    }
    if (root.EduvizeProfiles?.picker) void root.EduvizeProfiles.picker($('player-profile-picker'));
    schoolId = state.schoolId; profileId = state.profileId;
      const players = await listPlayers(); guard();
      $('existing').replaceChildren(option('', 'Nová obrazovka'));
      savedNames.clear();
      for (const item of players) { savedNames.set(item.id, item.label || 'Přehrávač'); $('existing').append(option(item.id, savedLabel(item.id, item.label))); }
      const requestedOutput = new URL(location.href).searchParams.get('player-id');
      const target = requestedOutput || (players.length === 1 ? players[0].id : '');
      let playerError = '';
      if (target) {
        try { await openPlayer(target); }
        catch (error) { playerError = error.message || 'Uloženou obrazovku se nepodařilo načíst.'; render(); }
      } else render();
      await loadCatalog(++loadEpoch);
      initialized = true;
      if (playerError) note('Uloženou obrazovku se nepodařilo načíst: ' + playerError, true);
    } catch (error) {
      catalogState = 'error'; catalogMessage = error.message || 'Výstupy se nepodařilo načíst.';
      renderLibrary(); note(catalogMessage, true);
    }
    finally { initializing = false; }
  }
  $('existing').onchange = async () => {
    if (!$('existing').value) { $('new').click(); return; }
    if (dirty() && !confirm('Přejít na jinou obrazovku? Neuložené změny se ztratí.')) {
      $('existing').value = outputId; return;
    }
    try { await openPlayer($('existing').value); }
    catch (error) { $('existing').value = outputId; note(error.message, true); }
  };
  $('new').onclick = () => {
    if (dirty() && !confirm('Začít novou obrazovku? Neuložené změny se ztratí.')) { $('existing').value = outputId; return; }
    config = model.empty(); outputId = ''; selectedItem = null; baseline = JSON.stringify(config);
    const url = new URL(location.href); url.searchParams.delete('player-id'); history.replaceState(null, '', url);
    $('existing').value = ''; $('open').hidden = true; $('copy').disabled = true; savedActions();
    render(); note('Nová obrazovka je připravená.');
  };
  for (const control of document.querySelectorAll('[data-orientation]')) control.onclick = () => {
    if (control.dataset.orientation === config.orientation) return;
    changeLayout(control.dataset.orientation, 1);
  };
  $('publish').onclick = publish;
  $('rename').onclick = renameSaved;
  $('duplicate').onclick = duplicateSaved;
  $('delete').onclick = deleteSaved;
  $('library-search').oninput = renderLibrary;
  $('copy').onclick = async () => {
    try { guard(); const link = await client.getOutputLink(outputId); guard(); await navigator.clipboard.writeText(link.url); note('Odkaz Přehrávače byl zkopírován.'); }
    catch (error) { note('Odkaz se nepodařilo zkopírovat: ' + error.message); }
  };
  $('print-label').onclick = () => {
    if (!ID.test(outputId) || $('print-label').hidden) return;
    $('player-label-frame').src = 'player-label.html?screen=' + encodeURIComponent(outputId);
    $('player-label-dialog').showModal();
  };
  $('player-label-close').onclick = () => $('player-label-dialog').close();
  $('player-screen-dialog-form').onsubmit = event => {
    event.preventDefault();
    const input = $('player-screen-dialog-name');
    if (!input.parentElement.hidden && !input.value.trim()) { input.setCustomValidity('Zadejte název obrazovky.'); input.reportValidity(); return; }
    input.setCustomValidity('');
    $('player-screen-dialog').close('confirm');
  };
  $('player-screen-dialog-name').oninput = () => $('player-screen-dialog-name').setCustomValidity('');
  $('player-screen-dialog-cancel').onclick = () => $('player-screen-dialog').close('cancel');
  root.addEventListener('message', event => { if (event.origin === location.origin && event.source === $('preview').contentWindow && event.data?.type === 'eduvize-player-preview-ready') preview(true); });
  root.EduvizeProfileBeforeSwitch = async () => !dirty() || confirm('Přepnout profil? Neuložené změny Přehrávače se ztratí.');
  root.addEventListener('eduvize-profile-selected', () => { if (profileId && auth.status().profileId !== profileId) location.reload(); });
  root.addEventListener('eduvize-admin-auth-change', () => {
    if (!profileId) { if (auth.status().connected) queueMicrotask(init); return; }
    try { guard(); if (!initialized) queueMicrotask(init); }
    catch { ++loadEpoch; catalog = []; $('publish').disabled = true; $('copy').disabled = true; note('Profil se změnil. Obnovte nastavení Přehrávače.'); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!initialized) { void init(); return; }
    if (Date.now() - catalogLoadedAt < 30000) return;
    try { guard(); void loadCatalog(++loadEpoch); }
    catch { note('Profil se změnil. Obnovte nastavení Přehrávače.', true); }
  });
  $('preview').addEventListener('load', () => preview(true));
  render();
  init().catch(error => note(error.message));
})(window);
