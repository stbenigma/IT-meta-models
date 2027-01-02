/*
 * diagram.js – SVG-Darstellung des Layouts, Auswahl, Hervorhebung, Tooltips.
 * Pan/Zoom/Einpassen/Tooltip-Positionierung: common/js/viewport.js; Werkzeugleiste, Befund-Marker, Tooltip-Schluss,
 * Verweis-Beschriftung und Leer-Ansicht: common/js/diagramkit.js.
 *
 * Klick auf eine Attributzeile wählt das Attribut (rechts: alle Eigenschaften und Abhängigkeiten); Klick auf den Kopf
 * einer Entität oder ein Nachbarkästchen zeigt diese Entität in der Mitte.
 * Hervorhebung (Schalter „Abhängigkeiten“): Ist ein Attribut gewählt, werden markiert: die anderen Elemente seiner
 * Schlüssel, die Attribute, aus denen es berechnet wird, und die, die aus ihm berechnet werden; die Schlüsselzeilen,
 * die es enthalten.
 * Schalter „Domäne/Quellen“: Domäne und Sources des gewählten Attributs als verknüpfte Kästchen (links.js).
 */
window.AE = window.AE || {};

AE.diagram = (function () {
  const M = AE.model;
  const L = AE.config.layout;
  const F = AE.config.fonts;
  const { h, s, clear } = FY.util;

  const opts = { deps: true, links: true, findings: true };
  let vp, lay = null, fittedFor = undefined;
  const D = FY.diagramkit.create({ model: M, config: AE.config, app: () => AE.app, ext: () => AE.ext, io: () => AE.io, example: () => AE.example,
    vp: () => vp, render: () => render(), fit: () => fit(), localLabel: t => t.coll === 'Attributes' ? M.qualified(t) : M.short(t) });
  const { refLabel, catColor, findingLevels } = D;

  function mount(container) {
    vp = FY.viewport.create(container, {
      zoomMin: L.zoomMin, zoomMax: L.zoomMax,
      onSelect: key => AE.app.pick(key),
      onHover: () => null,
      tooltip: key => AE.links.isLink(key) ? AE.links.tooltip(key) : tooltipContent(key),
      hint: 'Ziehen: verschieben · Mausrad: zoomen · Klick auf Attribut: Details · Klick auf Entität: zeigen · Esc: zurück'
    });
    vp.defs.append(s('marker', { id: 'arrowGen', viewBox: '0 0 12 12', refX: 11, refY: 6, markerWidth: 12, markerHeight: 12, orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' },
      s('path', { d: 'M1,1 L11,6 L1,11 z', class: 'd-ah-gen' })),
    s('marker', { id: 'arrowLnk', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto', markerUnits: 'userSpaceOnUse' },
      s('path', { d: 'M1,1 L9,5 L1,9 z', class: 'd-ah-lnk' })));
  }

  /* ---------------- Werkzeugleiste ---------------- */
  function toolbar() {
    const chk = (label, k, title) => D.chk(label, () => opts[k], v => { opts[k] = v; }, title);
    const ent = AE.app.entity();
    D.setTools(D.zoomRow(
      h('button', { class: 'btn btn-s ' + (ent ? 'btn-g' : 'btn-p'), title: 'Alle Entitäten mit ihren Attributen', onclick: () => AE.app.showEntity(null) }, 'Übersicht'),
      chk('Abhängigkeiten', 'deps', 'Schlüssel- und Berechnungs-Partner des gewählten Attributs hervorheben'),
      chk('Domäne/Quellen', 'links', 'Domäne und Quellen (Sources) des gewählten Attributs als verknüpfte Kästchen zeigen'),
      chk('Befunde markieren', 'findings', 'Attribute mit Fehlern/Warnungen markieren')));
  }

  /* ---------------- Rendern ---------------- */
  function render() {
    if (!vp) return;
    clear(vp.world);
    vp.hideTip();
    if (!M.state.doc) { lay = null; showEmpty(true); return; }
    showEmpty(false);
    toolbar();
    const center = AE.app.entity();
    lay = AE.layout.build({ center });
    const sel = AE.app.selected();
    const rel = sel && opts.deps ? related(sel) : null;
    const nLinks = sel && opts.links ? AE.links.add(lay, sel) : 0;
    const fl = opts.findings ? findingLevels() : new Map();

    const gEdges = s('g', { class: 'd-edges' }), gNodes = s('g', { class: 'd-nodes' });
    vp.world.append(gEdges, gNodes);
    if (lay.mode === 'overview' && !lay.nodes.length) gNodes.append(s('text', { x: L.margin, y: L.margin + 18, class: 'd-band' }, 'Keine Entitäten im Modell'));
    if (lay.mode === 'overview' && lay.nodes.length) gNodes.append(s('text', { x: L.margin, y: L.margin - 14, class: 'd-band' }, `Übersicht: ${M.list('Entities').length} Entitäten, ${M.list('Attributes').length} Attribute`));
    for (const n of lay.nodes) gNodes.append(n.type === 'nb' ? nbEl(n) : n.type === 'lnk' ? AE.links.nodeEl(n) : boxEl(n, sel, rel, fl));
    for (const e of lay.edges) {
      const g = s('g', { class: `d-edge d-edge-${e.type}${e.kind ? ' k-' + e.kind : ''}`, 'data-from': e.toKey === lay.main.key ? e.fromKey : e.toKey });
      g.append(s('path', { d: e.d, class: 'd-edge-hit' }), s('path', { d: e.d, class: 'd-edge-line', 'marker-end': e.type === 'gen' ? 'url(#arrowGen)' : e.type === 'lnk' ? 'url(#arrowLnk)' : null }));
      for (const lb of e.labels) if (lb.text) g.append(s('text', { x: lb.x, y: lb.y, class: lb.cls, 'text-anchor': lb.anchor }, lb.text));
      gEdges.append(g);
    }
    vp.apply();
    const fitKey = center || '';
    if (fittedFor !== fitKey) { fittedFor = fitKey; requestAnimationFrame(() => { if (lay.mode === 'entity') centerMain(); else fit(); }); }
    else if (nLinks) requestAnimationFrame(() => AE.links.ensureVisible(vp, lay));
  }

  const entColor = x => { for (const c of M.catPath(x && x.category).reverse()) { const col = catColor(c); if (col) return col; } return null; };

  /** Kurzangaben rechts in einer Attributzeile: Domäne · Merkmale · Schlüssel */
  function rowMeta(a, ownerEnt) {
    const o = a.obj, parts = [];
    if (a.dom) parts.push(M.short(a.dom));
    else if (typeof o.domain === 'string') { const r = M.parseRef(o.domain); parts.push(r && !r.local ? '↗ ' + r.id : '⚠ ' + o.domain); }
    const fl = Object.entries(AE.config.flags).filter(([k]) => o[k] === true).map(([, v]) => v[0]).join('');
    if (fl) parts.push(fl);
    if (o.calculated) parts.push('ƒ');
    const ks = a.keysIn.filter(z => !ownerEnt || z.ent === ownerEnt).map(z => 'K' + (z.k + 1));
    if (ks.length) parts.push(ks.join(','));
    return parts.join(' · ');
  }

  function boxEl(n, sel, rel, fl) {
    const e = n.entry;
    const g = s('g', { class: `d-node d-box-${n.type}` + (n.focus ? ' d-focus' : ''), 'data-key': e ? e.key : null, transform: `translate(${n.x},${n.y})` });
    const col = n.type === 'ent' ? entColor(e) : n.type === 'grp' ? AE.config.typeColors.Group : null;
    g.append(s('rect', { x: 0, y: 0, width: n.w, height: n.h, class: 'd-ebox' + (n.type === 'loose' ? ' loose' : '') }));
    g.append(s('rect', { x: 0, y: 0, width: n.w, height: 5, class: 'd-ebar', style: col ? `fill:${col}` : null }));
    const title = e ? M.label(e) : 'Ohne Entität';
    const meta = n.type === 'ent' ? (M.catPath(e.category).map(c => M.short(c)).join(' › ') || 'Entität')
      : n.type === 'grp' ? `Gruppen-Domäne${e.obj.domainType && e.obj.domainType !== 'Group' ? ' ⚠ ' + e.obj.domainType : ''}`
        : 'parent fehlt oder ist nicht auflösbar';
    const cnt = n.type === 'ent' ? e.attrs.length : n.type === 'grp' ? e.parts.length : n.rows.filter(r => r.type === 'attr').length;
    g.append(s('text', { x: L.rowPadX, y: 24, class: 'd-ename' }, FY.util.wrap(title, F.ent, n.w - 2 * L.rowPadX - 30, 1)[0]),
      s('text', { x: n.w - L.rowPadX, y: 24, class: 'd-meta', 'text-anchor': 'end' }, String(cnt)),
      s('text', { x: L.rowPadX, y: 39, class: 'd-meta' }, FY.util.wrap(meta, F.meta, n.w - 2 * L.rowPadX, 1)[0]));
    g.append(s('line', { x1: 0, x2: n.w, y1: L.entHead - 1, y2: L.entHead - 1, class: 'd-erule' }));
    const ownerEnt = n.type === 'ent' ? e : null;
    for (const r of n.rows) g.append(rowEl(n, r, sel, rel, fl, ownerEnt));
    return g;
  }

  function rowEl(n, r, sel, rel, fl, ownerEnt) {
    const w = n.w;
    if (r.type === 'attr') {
      const a = r.a, isSel = a.key === sel;
      const hot = rel && !isSel && rel.attrs.has(a.key);
      const g = s('g', { class: 'd-node d-row' + (isSel ? ' sel' : '') + (hot ? ' hot' : '') + (r.inh ? ' inh' : ''), 'data-key': a.key });
      g.append(s('rect', { x: 1, y: r.y, width: w - 2, height: r.h, class: 'd-row-bg' }));
      const meta = rowMeta(a, r.inh ? null : ownerEnt);
      const mw = FY.util.textWidth(meta, F.meta);
      const lvl = fl.get(a.key);
      const nameW = Math.max(40, w - 2 * L.rowPadX - mw - 14 - (lvl ? 12 : 0));
      g.append(s('text', { x: L.rowPadX, y: r.y + 15, class: 'd-rname' + (a.obj.mandatory === true ? ' mand' : '') }, FY.util.wrap(M.label(a), F.row, nameW, 1)[0]));
      g.append(s('text', { x: w - L.rowPadX - (lvl ? 12 : 0), y: r.y + 15, class: 'd-meta', 'text-anchor': 'end' }, meta));
      if (lvl) g.append(s('rect', { x: w - L.rowPadX - 8, y: r.y + 7, width: 8, height: 8, class: `d-mk d-mk-${lvl}` }));
      return g;
    }
    if (r.type === 'sub') {
      const g = s('g', { class: 'd-sub' + (r.key ? ' d-node' : ''), 'data-key': r.key || null });
      g.append(s('rect', { x: 1, y: r.y, width: w - 2, height: r.h, class: 'd-sub-bg' }),
        s('text', { x: L.rowPadX, y: r.y + 16, class: 'd-subt' }, r.text));
      return g;
    }
    if (r.type === 'key') {
      const names = r.elements.map(v => { const t = M.resolve(v); return t ? M.short(t) : '⚠ ' + v; });
      const has = sel && r.elements.some(v => { const t = M.resolve(v); return t && t.key === sel; });
      const g = s('g', { class: 'd-keyrow' + (has && rel ? ' hot' : '') });
      g.append(s('rect', { x: 1, y: r.y, width: w - 2, height: r.h, class: 'd-row-bg' }),
        s('text', { x: L.rowPadX, y: r.y + 15, class: 'd-meta' }, FY.util.wrap(`K${r.k + 1} ${r.name}: ${names.join(', ') || '– leer –'}`, F.meta, w - 2 * L.rowPadX, 1)[0]));
      return g;
    }
    return s('text', { x: L.rowPadX, y: r.y + 15, class: 'd-meta d-more' }, r.text);
  }

  function nbEl(n) {
    const e = n.entry;
    const col = entColor(e);
    const g = s('g', { class: 'd-node d-nb', 'data-key': e.key, transform: `translate(${n.x},${n.y})` });
    g.append(s('rect', { x: 0, y: 0, width: n.w, height: n.h, class: 'd-ebox' }),
      s('rect', { x: 0, y: 0, width: n.w, height: 4, class: 'd-ebar', style: col ? `fill:${col}` : null }),
      s('text', { x: 10, y: 22, class: 'd-name' }, FY.util.wrap(M.label(e), F.nb, n.w - 20, 1)[0]),
      s('text', { x: 10, y: 38, class: 'd-meta' }, n.meta));
    return g;
  }

  /* ---------------- Abhängigkeiten des gewählten Attributs ---------------- */
  function related(key) {
    const a = M.entry(key);
    const out = { attrs: new Set() };
    if (!a || a.coll !== 'Attributes') return out;
    for (const z of a.keysIn) {
      const k = (z.ent.obj.keys || [])[z.k];
      for (const v of (k && Array.isArray(k.elements) ? k.elements : [])) { const t = M.resolve(v); if (t && t.coll === 'Attributes') out.attrs.add(t.key); }
    }
    a.calcFrom.forEach(t => out.attrs.add(t.key));
    a.calcBy.forEach(t => out.attrs.add(t.key));
    for (const d of a.groupKeyOf) d.parts.forEach(p => out.attrs.add(p.key));
    out.attrs.delete(key);
    return out;
  }

  /* ---------------- Tooltip ---------------- */
  function tooltipContent(key) {
    const e = M.entry(key);
    if (!e) return null;
    const o = e.obj;
    const { out, row } = D.tip(e);
    out.push(h('div', { class: 'tip-n' }, e.coll === 'Attributes' ? M.qualified(e) : (o.name || '')));
    if (o.shortDescr) out.push(h('p', null, o.shortDescr));
    else if (o.description) out.push(h('p', null, o.description.length > 240 ? o.description.slice(0, 240) + ' …' : o.description));
    if (e.coll === 'Attributes') {
      row('Domäne', o.domain !== undefined ? refLabel(o.domain) + (e.dom && e.dom.obj.domainType ? ` (${e.dom.obj.domainType})` : '') : null);
      const fl = Object.entries(AE.config.flags).filter(([k]) => o[k] === true).map(([, v]) => v[1]);
      row('Merkmale', fl.join(', '));
      row('displaySeq', o.displaySeq !== undefined ? String(o.displaySeq) : null);
      row('Schlüssel', e.keysIn.map(z => `${M.short(z.ent)}: ${z.name}`).join('; '));
      if (o.calculated) row('berechnet', [o.calculated.formulae, e.calcFrom.length ? 'aus ' + e.calcFrom.map(t => M.short(t)).join(', ') : ''].filter(Boolean).join(' · ') || 'ja');
      row('Grundlage für', e.calcBy.map(t => M.qualified(t)).join(', '));
      row('Default', o.defaultValue !== undefined ? JSON.stringify(o.defaultValue) : null);
      if (Array.isArray(o.examples) && o.examples.length) row('Beispiele', o.examples.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(', '));
    } else if (e.coll === 'Entities') {
      row('Kategorie', M.catPath(e.category).map(c => M.short(c)).join(' › '));
      row('Attribute', String(e.attrs.length));
      for (const [k, label] of Object.entries(FY.inherit.LABELS)) row(label, e.inh[k].map(z => M.short(z.ent)).join(', '));
      row('Beziehungen', String(e.rels.length || ''));
      if (Array.isArray(o.keys) && o.keys.length) row('Schlüssel', o.keys.map(k => (k && k.name) || '?').join(', '));
    } else if (e.coll === 'Domains') {
      row('Typ', o.domainType);
      row('Teile', e.parts.map(a => M.short(a)).join(', '));
    }
    return D.tipTail(out, row, e);
  }

  /* ---------------- Sonstiges ---------------- */
  const showEmpty = on => D.showEmpty(on, 'JSON-Datei (InformationModel gemäss InformationModel-schema.json) öffnen oder hierher ziehen. Bearbeitet werden die Attribute; alles andere bleibt unverändert (Ausnahme: Verweise beim Umbenennen, Umhängen und Löschen – jeweils mit Rückfrage).');

  const fit = () => { if (lay) vp.fit(lay.bounds, 70); };
  /** gezeigte Entität so einpassen, dass Kästchen und Nachbarn sichtbar sind, höchstens 100 % */
  function centerMain() { if (lay) vp.fit(lay.bounds, 70); }
  /** Attributzeile bzw. Kästchen mittig zeigen */
  function centerOn(key) {
    if (!lay) return;
    const rr = lay.rowByKey.get(key);
    if (rr) { vp.centerOn({ x: rr.n.x, y: rr.n.y + rr.r.y - 40, w: rr.n.w, h: 120 }); return; }
    const n = lay.byKey.get(key);
    if (n) vp.centerOn(n);
  }
  const resetFit = () => { fittedFor = undefined; };
  const current = () => lay;

  return { mount, render, centerOn, fit, resetFit, opts, refLabel, catColor, related, current, rowMeta };
})();
