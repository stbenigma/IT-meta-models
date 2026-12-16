/*
 * diagram.js – SVG-Darstellung des Layouts, Pan/Zoom, Auswahl, Fokus.
 *
 * Bedienung: Ziehen = verschieben, Mausrad = zoomen (um den Mauszeiger), Klick = auswählen,
 * Klick ins Leere = Auswahl aufheben. Fokus (Schalter): nur das gewählte Element und alles,
 * was damit verknüpft ist oder es umhüllt / darin liegt, bleibt voll sichtbar.
 */
window.SE = window.SE || {};

SE.diagram = (function () {
  const M = SE.model;
  const L = SE.config.layout;
  const { h, s, clear } = SE.util;

  const view = { x: 0, y: 0, k: 1 };
  const opts = { focus: true, derivations: true, findings: true, bands: { org: true, src: true, use: true } };
  const BAND_LABEL = { org: 'Organisationen', src: 'Sources', use: 'Verwendung in Modellen' };
  let root, svg, world, gEdges, gTop, tools, tip, lay = null, zoomLabel, fitted = false, anim = null;

  function mount(container) {
    root = container;
    svg = s('svg', { class: 'canvas-svg' });
    const defs = s('defs', null,
      s('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        s('path', { d: 'M0,0 L10,5 L0,10 z', class: 'd-arrowhead' })),
      s('marker', { id: 'arrowUse', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        s('path', { d: 'M0,0 L10,5 L0,10 z', class: 'd-arrowhead-use' })),
      s('marker', { id: 'dot', viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 6, markerHeight: 6 },
        s('circle', { cx: 5, cy: 5, r: 4, class: 'd-dot' })));
    world = s('g', { class: 'world' });
    svg.append(defs, world);
    tools = h('div', { class: 'cv-tools' });
    tip = h('div', { class: 'cv-tip' });
    root.append(svg, tools, tip, h('div', { class: 'cv-hint' }, 'Ziehen: verschieben · Mausrad: zoomen · Klick: auswählen · Esc: Auswahl aufheben'));
    bindPanZoom();
  }

  /** Werkzeugleiste: zwei Zeilen – Ansicht (Zoom, Fokus …) und Bereiche (Bänder ein/aus, Verwendung). */
  function toolbar() {
    const chk = (label, get, set, title, disabled) => h('label', { class: 'chk' + (disabled ? ' off' : ''), title },
      h('input', { type: 'checkbox', checked: get(), disabled, onchange: ev => { set(ev.target.checked); render(); } }), label);
    const opt = key => [() => opts[key], v => { opts[key] = v; }];
    const band = key => [() => opts.bands[key], v => { opts.bands[key] = v; fitted = false; }];
    zoomLabel = h('span', { class: 'cv-zoom' }, Math.round(view.k * 100) + '%');
    const R = SE.refscan;
    clear(tools).append(
      h('div', { class: 'cv-row' },
        h('button', { class: 'ibtn', title: 'Verkleinern', onclick: () => zoomBy(1 / 1.2) }, '−'),
        zoomLabel,
        h('button', { class: 'ibtn', title: 'Vergrössern', onclick: () => zoomBy(1.2) }, '+'),
        h('button', { class: 'btn btn-g btn-s', onclick: fit }, 'Einpassen'),
        chk('Fokus', ...opt('focus'), 'Nur Ausgewähltes und Verknüpftes hervorheben'),
        chk('Derivationen', ...opt('derivations'), 'derivations zwischen Sources als gestrichelte Pfeile zeigen'),
        chk('Befunde markieren', ...opt('findings'), 'Elemente mit Fehlern/Warnungen markieren')),
      h('div', { class: 'cv-row' },
        h('span', { class: 'cv-lbl' }, 'Bereiche'),
        chk('Organisationen', ...band('org'), 'Band „Organisationen“ ein-/ausblenden'),
        chk('Sources', ...band('src'), 'Band „Sources“ ein-/ausblenden'),
        chk(R.loaded() ? `Verwendung (${R.state.items.length})` : 'Verwendung', ...band('use'),
          R.loaded() ? `Elemente aus ${R.state.files.filter(f => f.count).length} Modell(en) im Ordner „${R.state.folder}“` : 'Erst Ordner wählen', !R.loaded()),
        h('button', { class: 'btn btn-g btn-s', title: 'Ordner der Quelldatei wählen: andere Modelle darin nach Verweisen auf diese Sources durchsuchen', onclick: () => R.chooseAndScan() },
          R.loaded() ? 'Ordner …' : 'Verwendung suchen …'),
        R.state.dirHandle ? h('button', { class: 'ibtn', title: 'Ordner neu einlesen', onclick: () => R.rescan() }, '↻') : null));
  }

  /* ---------------- Rendern ---------------- */
  function render() {
    if (!svg) return;
    clear(world);
    if (tip) { tip.style.display = 'none'; delete tip.dataset.key; }
    if (!M.state.doc) { lay = null; showEmpty(true); return; }
    showEmpty(false);
    toolbar();
    lay = SE.layout.build({ derivations: opts.derivations, bands: opts.bands });
    const sel = SE.app.selected();
    const rel = sel && opts.focus ? related(sel) : null;
    const findings = opts.findings ? findingLevels() : new Map();

    // Ebenen: Bänder, Kategorien, Kanten, Elemente, hervorgehobene Kanten.
    // Kanten liegen unter den Elementen (verdeckte Abschnitte stören nicht); ausgewählte/überfahrene obenauf.
    const gBands = s('g', { class: 'd-bands' });
    const gCats = s('g', { class: 'd-cats' });
    gEdges = s('g', { class: 'd-edges' });
    const gItems = s('g', { class: 'd-items' });
    gTop = s('g', { class: 'd-edges d-edges-top' });
    world.append(gBands, gCats, gEdges, gItems, gTop);

    for (const b of lay.bands) {
      gBands.append(
        s('text', { x: b.x, y: b.labelY + 20, class: 'd-band' }, BAND_LABEL[b.band] + (b.band === 'use' ? `  ·  Ordner „${SE.refscan.state.folder}“` : '')),
        s('line', { x1: b.x, x2: b.x + b.w, y1: b.labelY + 27, y2: b.labelY + 27, class: 'd-band-rule' }));
    }

    // Knoten flach zeichnen (keine verschachtelten <g>, damit sich die Deckkraft im Fokus nicht multipliziert)
    const drawTree = n => { (n.type === 'cat' || n.type === 'model' ? gCats : gItems).append(nodeEl(n, sel, rel, findings)); n.children.forEach(drawTree); };
    lay.bands.forEach(b => b.children.forEach(drawTree));

    for (const e of lay.edges) {
      const on = !rel || (rel.has(e.fromKey) && rel.has(e.toKey));
      const hot = sel && (e.fromKey === sel || e.toKey === sel);
      const cls = `d-edge d-edge-${e.type}${hot ? ' hot' : ''}`;
      const g = s('g', { class: cls, opacity: on ? 1 : SE.config.dimOpacity, 'data-from': e.fromKey, 'data-to': e.toKey });
      g.append(s('path', { d: e.d, class: 'd-edge-hit' }));
      g.append(s('path', { d: e.d, class: 'd-edge-line', 'marker-end': e.type === 'org' ? 'url(#dot)' : e.type === 'use' ? 'url(#arrowUse)' : 'url(#arrow)' }));
      if (e.type === 'der' && e.label) g.append(s('text', { x: e.mid.x, y: e.mid.y - 4, class: 'd-verb', 'text-anchor': 'middle' }, e.label));
      (hot || (rel && on) ? gTop : gEdges).append(g);
    }
    applyView();
    if (!fitted) { fitted = true; requestAnimationFrame(fit); }
  }

  function nodeEl(n, sel, rel, findings) {
    const isSel = n.key === sel;
    const dim = rel && !rel.has(n.key);
    const g = s('g', { class: `d-node d-${n.type}${isSel ? ' sel' : ''}${n.children.length && n.type !== 'cat' ? ' d-container' : ''}`, 'data-key': n.key, opacity: dim ? SE.config.dimOpacity : 1 });
    if (n.type === 'model') {
      g.append(
        s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box' }),
        s('text', { x: n.x + L.containerPad, y: n.y + 18, class: 'd-cat-title' }, SE.util.wrap(n.title, SE.config.fonts.cat, n.w - 2 * L.containerPad, 1)[0]),
        s('text', { x: n.x + L.containerPad, y: n.y + 32, class: 'd-meta' }, n.sub));
    } else if (n.type === 'use') {
      g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box' }),
        s('text', { x: n.x + L.leafPadX, y: n.y + L.leafPadY + 10, class: 'd-type' }, n.typeLabel));
      let ty = n.y + L.leafPadY + 14 + 13;
      for (const line of n.lines) { g.append(s('text', { x: n.x + L.leafPadX, y: ty, class: 'd-name' }, line)); ty += L.nameLine; }
      if (n.meta) g.append(s('text', { x: n.x + L.leafPadX, y: ty, class: 'd-meta' }, n.meta));
    } else if (n.type === 'cat') {
      g.append(
        s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box' }),
        s('text', { x: n.x + L.containerPad, y: n.y + 18, class: 'd-cat-title' }, SE.util.wrap(n.title, SE.config.fonts.cat, n.w - 2 * L.containerPad - 14, 1)[0]));
    } else {
      g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box' }));
      if (n.children.length) g.append(s('rect', { x: n.x + 0.5, y: n.y + 0.5, width: n.w - 1, height: n.headerH - 0.5, class: 'd-head' }));
      if (n.children.length) g.append(s('line', { x1: n.x, x2: n.x + n.w, y1: n.y + n.headerH, y2: n.y + n.headerH, class: 'd-sep' }));
      if (n.type === 'org') g.append(s('rect', { x: n.x, y: n.y, width: 4, height: n.h, class: 'd-org-bar' }));
      let ty = n.y + L.leafPadY + 13;
      for (const line of n.lines) { g.append(s('text', { x: n.x + L.leafPadX + (n.type === 'org' ? 3 : 0), y: ty, class: 'd-name' }, line)); ty += L.nameLine; }
      g.append(s('text', { x: n.x + L.leafPadX + (n.type === 'org' ? 3 : 0), y: ty, class: 'd-meta' }, n.meta));
    }
    const lvl = findings.get(n.key);
    if (lvl) g.append(s('rect', { x: n.x + n.w - 12, y: n.y + 4, width: 8, height: 8, class: `d-mk d-mk-${lvl}` }));
    return g;
  }

  /* ---------------- Tooltip (Mouseover) ---------------- */
  function tooltipContent(key) {
    const n = lay && (lay.byKey.get(key) || [])[0];
    if (!n) return null;
    const lines = [];
    if (n.type === 'use') {
      const it = n.item;
      lines.push(h('div', { class: 'tip-k' }, it.type + (it.id ? ' · ' + it.id : '')), h('div', { class: 'tip-n' }, it.name),
        h('div', { class: 'tip-m' }, it.model.name + ' (' + it.file + ')'));
      if (it.tip) lines.push(h('p', null, it.tip));
      if (it.examples.length) lines.push(h('p', null, h('b', null, 'Beispiele: '), it.examples.join(', ')));
      lines.push(h('div', { class: 'tip-m' }, it.targets.map(t => {
        const e = M.entry(t.key);
        return h('div', null, (t.derivationType ? t.derivationType + ' ← ' : '← ') + (e ? M.label(e) : t.ref + ' (nicht vorhanden)'));
      })));
    } else if (n.type === 'model') {
      lines.push(h('div', { class: 'tip-k' }, 'Modell'), h('div', { class: 'tip-n' }, n.title), h('div', { class: 'tip-m' }, n.sub));
    } else {
      const o = n.entry.obj;
      lines.push(h('div', { class: 'tip-k' }, { cat: 'Kategorie', org: 'Organisation', src: 'Source' }[n.type] + (n.entry.id ? ' · ' + n.entry.id : '')),
        h('div', { class: 'tip-n' }, o.name || ''));
      if (o.description) lines.push(h('p', null, o.description));
      const used = n.type === 'src' ? SE.refscan.itemsFor(key).length : 0;
      if (used) lines.push(h('div', { class: 'tip-m' }, `verwendet von ${used} Element(en) anderer Modelle`));
    }
    const fs = SE.app.findings().filter(f => f.key === key && f.level !== 'hint');
    if (fs.length) lines.push(h('div', { class: 'tip-f' }, fs.map(f => h('div', null, '■ ' + f.message))));
    return lines;
  }
  function showTip(key, ev) {
    if (!key) { tip.style.display = 'none'; return; }
    const r = root.getBoundingClientRect();
    if (tip.dataset.key !== key) {
      const c = tooltipContent(key);
      if (!c) { tip.style.display = 'none'; return; }
      clear(tip).append(...c);
      tip.dataset.key = key;
    }
    tip.style.display = 'block';
    const x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 16;
    tip.style.left = Math.min(x, r.width - tip.offsetWidth - 8) + 'px';
    tip.style.top = (y + tip.offsetHeight > r.height - 8 ? ev.clientY - r.top - tip.offsetHeight - 10 : y) + 'px';
  }

  function findingLevels() {
    const m = new Map();
    for (const f of SE.app.findings()) {
      if (f.level === 'hint') continue;
      if (m.get(f.key) !== 'error') m.set(f.key, f.level);
    }
    return m;
  }

  /**
   * Fokus-Menge: Element, umhüllende (Vorfahren inkl. Kategorien), eingeschlossene (Nachfahren),
   * direkt verknüpfte (Organisation, Sources einer Organisation, derivations in beide Richtungen)
   * – letztere jeweils samt ihren umhüllenden Kästchen, damit sie im Kontext sichtbar bleiben.
   */
  function related(key) {
    const e = M.entry(key);
    const out = new Set([key]);
    const addWithAncestors = x => { out.add(x.key); M.ancestors(x).forEach(a => out.add(a.key)); };
    const R = SE.refscan;
    const addItem = it => {
      out.add(it.key); out.add('model:' + it.file);
      it.targets.forEach(t => { const x = M.entry(t.key); if (x) addWithAncestors(x); });
    };
    if (key.startsWith('use:')) { const it = R.state.byKey.get(key); if (it) addItem(it); return out; }
    if (key.startsWith('model:')) { R.state.items.filter(it => 'model:' + it.file === key).forEach(addItem); return out; }
    if (!e) return out;
    M.ancestors(e).forEach(a => out.add(a.key));
    const core = [e, ...M.descendants(e)];
    core.forEach(x => out.add(x.key));
    const coreSet = new Set(core);
    for (const x of M.state.entries.values()) {
      if (x.organisation && coreSet.has(x.organisation)) addWithAncestors(x);
      for (const d of x.obj.derivations || []) {
        const t = d && M.resolve(d.sourceElement);
        if (!t) continue;
        if (coreSet.has(x)) addWithAncestors(t);
        if (coreSet.has(t)) addWithAncestors(x);
      }
    }
    for (const x of core) if (x.organisation) addWithAncestors(x.organisation);
    for (const it of R.state.items) if (it.targets.some(t => coreSet.has(M.entry(t.key)))) { out.add(it.key); out.add('model:' + it.file); }
    return out;
  }

  function showEmpty(on) {
    let el = root.querySelector('.cv-empty');
    if (on && !el) {
      el = h('div', { class: 'cv-empty' },
        h('div', { class: 'cv-empty-box' },
          h('h2', null, 'Kein Modell geladen'),
          h('p', { class: 'small' }, 'JSON-Datei (SourceModel gemäss Sources-schema.json) öffnen oder hierher ziehen.'),
          h('div', { class: 'cv-empty-btns' },
            h('button', { class: 'btn btn-p', onclick: () => SE.fileio.open() }, 'Datei öffnen …'),
            h('button', { class: 'btn btn-g', onclick: () => SE.app.newModel() }, 'Neues Modell'),
            SE.example ? h('button', { class: 'btn btn-g', onclick: () => SE.app.loadExample() }, 'Beispiel laden') : null)));
      root.append(el);
    } else if (!on && el) el.remove();
    tools.style.display = on ? 'none' : '';
    if (on) tip.style.display = 'none';
  }

  /* ---------------- Pan / Zoom ---------------- */
  function applyView() {
    world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
    if (zoomLabel) zoomLabel.textContent = Math.round(view.k * 100) + '%';
  }
  function clampK(k) { return Math.max(L.zoomMin, Math.min(L.zoomMax, k)); }
  function zoomBy(f, cx, cy) {
    const r = svg.getBoundingClientRect();
    if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
    const k = clampK(view.k * f);
    view.x = cx - (cx - view.x) * (k / view.k);
    view.y = cy - (cy - view.y) * (k / view.k);
    view.k = k;
    applyView();
  }
  function fit() {
    if (!lay) return;
    const r = svg.getBoundingClientRect();
    if (!r.width) return;
    const b = lay.bounds;
    const k = clampK(Math.min(1, Math.min((r.width - 20) / b.w, (r.height - 110) / b.h)));
    animateTo({ k, x: (r.width - b.w * k) / 2, y: Math.max(92, (r.height - b.h * k) / 2 + 30) });
  }

  /** Element mittig zeigen; passt es nicht, wird herausgezoomt. */
  function centerOn(key) {
    if (!lay) return;
    const n = (lay.byKey.get(key) || [])[0];
    if (!n) return;
    const r = svg.getBoundingClientRect();
    let k = view.k;
    const fitK = Math.min((r.width - 80) / n.w, (r.height - 120) / n.h);
    if (fitK < k) k = clampK(fitK);
    if (k < 0.6 && fitK >= 0.6) k = Math.min(1, fitK);
    animateTo({ k, x: r.width / 2 - (n.x + n.w / 2) * k, y: r.height / 2 - (n.y + n.h / 2) * k });
  }

  function animateTo(target) {
    cancelAnimationFrame(anim);
    const from = Object.assign({}, view);
    const t0 = performance.now();
    const dur = 260;
    const tick = now => {
      const t = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      view.x = from.x + (target.x - from.x) * e;
      view.y = from.y + (target.y - from.y) * e;
      view.k = from.k + (target.k - from.k) * e;
      applyView();
      if (t < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  }

  function bindPanZoom() {
    let drag = null;
    svg.addEventListener('pointerdown', ev => {
      if (ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, vx: view.x, vy: view.y, moved: false, id: ev.pointerId };
    });
    svg.addEventListener('pointermove', ev => {
      if (drag) {
        const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; svg.setPointerCapture(drag.id); svg.classList.add('panning'); }
        if (drag.moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; applyView(); }
        return;
      }
      const nodeEl = ev.target.closest('.d-node');
      hover(nodeEl);
      showTip(nodeEl ? nodeEl.getAttribute('data-key') : null, ev);
    });
    svg.addEventListener('pointerup', ev => {
      if (!drag) return;
      const wasDrag = drag.moved;
      drag = null;
      svg.classList.remove('panning');
      if (wasDrag) return;
      const node = ev.target.closest('.d-node');
      const edge = ev.target.closest('.d-edge');
      if (node) SE.app.select(node.getAttribute('data-key'), { syncTab: true });
      else if (edge) SE.app.select(edge.getAttribute('data-from'), { syncTab: true });
      else SE.app.select(null);
    });
    svg.addEventListener('pointerleave', () => { hover(null); showTip(null); });
    svg.addEventListener('pointerdown', () => showTip(null));
    svg.addEventListener('wheel', ev => {
      ev.preventDefault();
      const r = svg.getBoundingClientRect();
      if (ev.ctrlKey || Math.abs(ev.deltaY) >= Math.abs(ev.deltaX)) {
        const f = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015));
        zoomBy(f, ev.clientX - r.left, ev.clientY - r.top);
      } else { view.x -= ev.deltaX; applyView(); }
    }, { passive: false });
    window.addEventListener('resize', () => applyView());
  }

  let hoverKey = null;
  function hover(nodeEl) {
    const key = nodeEl ? nodeEl.getAttribute('data-key') : null;
    if (key === hoverKey) return;
    hoverKey = key;
    world.querySelectorAll('.d-edge.hover').forEach(e => { e.classList.remove('hover'); if (e.dataset.moved) { delete e.dataset.moved; gEdges.append(e); } });
    if (key) world.querySelectorAll('.d-edge').forEach(e => {
      if (e.getAttribute('data-from') === key || e.getAttribute('data-to') === key) {
        e.classList.add('hover');
        if (e.parentNode === gEdges) { e.dataset.moved = '1'; gTop.append(e); }
      }
    });
  }

  function resetFit() { fitted = false; }

  return { mount, render, centerOn, fit, resetFit, opts };
})();
