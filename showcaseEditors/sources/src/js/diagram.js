/*
 * diagram.js – SVG-Darstellung des Layouts, Auswahl, Fokus, Tooltips.
 * Pan/Zoom/Einpassen/Tooltip-Positionierung: common/js/viewport.js; Werkzeugleiste, Befund-Marker, Tooltip-Schluss,
 * Verweis-Beschriftung, Linien-Hover und Leer-Ansicht: common/js/diagramkit.js.
 *
 * Fokus (Schalter): nur das gewählte Element und alles, was damit verknüpft ist oder es umhüllt / darin liegt,
 * bleibt voll sichtbar.
 */
window.SE = window.SE || {};

SE.diagram = (function () {
  const M = SE.model;
  const L = SE.config.layout;
  const C = SE.config.collections;
  const SR = FY.docmodel.SOURCE_REFS;
  const { h, s, clear } = FY.util;

  const opts = { focus: true, sourceRefs: true, findings: true, bands: { org: true, src: true, use: true } };
  const BAND_LABEL = { org: 'Organisationen', src: 'Sources', use: 'Verwendung in Modellen' };
  let vp, gEdges, gTop, lay = null, fitted = false;
  const D = FY.diagramkit.create({ model: M, config: SE.config, app: () => SE.app, ext: () => SE.ext, io: () => SE.io, example: () => SE.example,
    vp: () => vp, render: () => render(), fit: () => fit(), localLabel: t => C[t.coll].single + ' ' + M.label(t) });
  const { refLabel, findingLevels } = D;
  const U = SE.usage;

  function mount(container) {
    vp = FY.viewport.create(container, {
      zoomMin: L.zoomMin, zoomMax: L.zoomMax,
      onSelect: key => SE.app.select(key, { syncTab: true }),
      onHover: key => hover(key),
      tooltip: key => tooltipContent(key)
    });
    vp.defs.append(
      marker('arrow', 'd-arrowhead'), marker('arrowUse', 'd-arrowhead-use'),
      s('marker', { id: 'dot', viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 6, markerHeight: 6 }, s('circle', { cx: 5, cy: 5, r: 4, class: 'd-dot' })));
  }
  const marker = (id, cls) => s('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
    s('path', { d: 'M0,0 L10,5 L0,10 z', class: cls }));

  /** Werkzeugleiste: zwei Zeilen – Ansicht (Zoom, Fokus …, Ordner) und Bereiche (Bänder ein/aus). */
  function toolbar() {
    const chk = D.chk;
    const opt = key => [() => opts[key], v => { opts[key] = v; }];
    const band = key => [() => opts.bands[key], v => { opts.bands[key] = v; fitted = false; }];
    const on = U.loaded();
    D.setTools(
      D.zoomRow(
        chk('Fokus', ...opt('focus'), 'Nur Ausgewähltes und Verknüpftes hervorheben'),
        chk('Quellen-Verweise', ...opt('sourceRefs'), 'sourceRefs zwischen Elementen dieser Datei als gestrichelte Pfeile zeigen'),
        chk('Befunde markieren', ...opt('findings'), 'Elemente mit Fehlern/Warnungen markieren')),
      h('div', { class: 'cv-row' },
        h('span', { class: 'cv-lbl' }, 'Bereiche'),
        chk('Organisationen', ...band('org'), 'Band „Organisationen“ ein-/ausblenden'),
        chk('Sources', ...band('src'), 'Band „Sources“ ein-/ausblenden'),
        chk(on ? `Verwendung (${U.items().length})` : 'Verwendung', ...band('use'),
          on ? `Elemente aus ${U.filesWithUse()} Modell(en) im Ordner „${U.folder()}“, die per sourceRefs auf diese Sources verweisen`
            : 'Erst den Ordner mit den anderen Modellen wählen („Verweise auflösen …“)', null, !on)));
  }

  /* ---------------- Rendern ---------------- */
  function render() {
    if (!vp) return;
    clear(vp.world);
    vp.hideTip();
    if (!M.state.doc) { lay = null; showEmpty(true); return; }
    showEmpty(false);
    toolbar();
    lay = SE.layout.build({ sourceRefs: opts.sourceRefs, bands: opts.bands });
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
    vp.world.append(gBands, gCats, gEdges, gItems, gTop);

    for (const b of lay.bands) {
      gBands.append(
        s('text', { x: b.x, y: b.labelY + 20, class: 'd-band' }, BAND_LABEL[b.band] + (b.band === 'use' ? `  ·  Ordner „${U.folder()}“` : '')),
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
    vp.apply();
    if (!fitted) { fitted = true; requestAnimationFrame(fit); }
  }

  function nodeEl(n, sel, rel, findings) {
    const isSel = n.key === sel;
    const dim = rel && !rel.has(n.key);
    const g = s('g', { class: `d-node d-${n.type}${isSel ? ' sel' : ''}${n.children.length && n.type !== 'cat' ? ' d-container' : ''}`, 'data-key': n.key, opacity: dim ? SE.config.dimOpacity : 1 });
    if (n.type === 'model') {
      g.append(
        s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box' }),
        s('text', { x: n.x + L.containerPad, y: n.y + 18, class: 'd-cat-title' }, FY.util.wrap(n.title, SE.config.fonts.cat, n.w - 2 * L.containerPad, 1)[0]),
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
        s('text', { x: n.x + L.containerPad, y: n.y + 18, class: 'd-cat-title' }, FY.util.wrap(n.title, SE.config.fonts.cat, n.w - 2 * L.containerPad - 14, 1)[0]));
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
    if (n.type === 'use') {
      const it = n.item;
      const out = [h('div', { class: 'tip-k' }, it.type + (it.id ? ' · ' + it.id : '')), h('div', { class: 'tip-n' }, it.name),
        h('div', { class: 'tip-m' }, it.model.name + ' (' + it.file + ')')];
      if (it.tip) out.push(h('p', null, it.tip));
      if (it.examples.length) out.push(h('p', null, h('b', null, 'Beispiele: '), it.examples.join(', ')));
      out.push(h('div', { class: 'tip-m' }, it.targets.map(t => {
        const e = M.entry(t.key);
        return h('div', null, (t.derivationType ? t.derivationType + ' ← ' : '← ') + (e ? M.label(e) : t.ref + ' (nicht vorhanden)'));
      })));
      return out;
    }
    if (n.type === 'model') return [h('div', { class: 'tip-k' }, 'Modell'), h('div', { class: 'tip-n' }, n.title), h('div', { class: 'tip-m' }, n.sub)];
    const e = n.entry, o = e.obj;
    const { out, row } = D.tip(e);
    out.push(h('div', { class: 'tip-n' }, o.name || ''));
    if (o.description) out.push(h('p', null, o.description));
    if (e.organisation) row('Organisation', M.label(e.organisation));
    if (typeof o.externalReference === 'string') row('Referenz', o.externalReference);
    if (typeof o.webpage === 'string') row('Webseite', o.webpage);
    const used = n.type === 'src' ? U.itemsFor(key).length : 0;
    if (used) out.push(h('div', { class: 'tip-m' }, `verwendet von ${used} Element(en) anderer Modelle`));
    return D.tipTail(out, row, e, { incoming: n.type !== 'src' });
  }

  /**
   * Fokus-Menge: Element, umhüllende (Vorfahren inkl. Kategorien), eingeschlossene (Nachfahren),
   * direkt verknüpfte (Organisation, Sources einer Organisation, sourceRefs in beide Richtungen)
   * – letztere jeweils samt ihren umhüllenden Kästchen, damit sie im Kontext sichtbar bleiben.
   */
  function related(key) {
    const e = M.entry(key);
    const out = new Set([key]);
    const addWithAncestors = x => { out.add(x.key); M.ancestors(x).forEach(a => out.add(a.key)); };
    const addItem = it => {
      out.add(it.key); out.add('model:' + it.file);
      it.targets.forEach(t => { const x = M.entry(t.key); if (x) addWithAncestors(x); });
    };
    if (key.startsWith('use:')) { const it = U.item(key); if (it) addItem(it); return out; }
    if (key.startsWith('model:')) { U.items().filter(it => 'model:' + it.file === key).forEach(addItem); return out; }
    if (!e) return out;
    M.ancestors(e).forEach(a => out.add(a.key));
    const core = [e, ...M.descendants(e)];
    core.forEach(x => out.add(x.key));
    const coreSet = new Set(core);
    for (const x of M.state.entries.values()) {
      if (x.organisation && coreSet.has(x.organisation)) addWithAncestors(x);
      for (const d of Array.isArray(x.obj[SR]) ? x.obj[SR] : []) {
        const t = d && M.resolve(d.sourceElement);
        if (!t) continue;
        if (coreSet.has(x)) addWithAncestors(t);
        if (coreSet.has(t)) addWithAncestors(x);
      }
    }
    for (const x of core) if (x.organisation) addWithAncestors(x.organisation);
    for (const it of U.items()) if (it.targets.some(t => coreSet.has(M.entry(t.key)))) { out.add(it.key); out.add('model:' + it.file); }
    return out;
  }

  const hover = key => D.hover(key, gEdges, gTop);
  const showEmpty = on => D.showEmpty(on, 'JSON-Datei (SourceModel gemäss Sources-schema.json) öffnen oder hierher ziehen.');
  const fit = () => { if (lay) vp.fit(lay.bounds, 100); };
  /** Element mittig zeigen (bei doppelt gezeichneten Kategorien: das erste Vorkommen) */
  function centerOn(key) { const n = lay && (lay.byKey.get(key) || [])[0]; if (n) vp.centerOn(n); }
  const resetFit = () => { fitted = false; };

  return { mount, render, centerOn, fit, resetFit, opts, refLabel };
})();
