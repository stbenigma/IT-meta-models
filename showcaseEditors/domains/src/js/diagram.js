/*
 * diagram.js – SVG-Darstellung des Layouts, Auswahl, Fokus, Tooltips.
 * Pan/Zoom/Einpassen/Tooltip-Positionierung: common/js/viewport.js.
 *
 * Fokus (Schalter): Ist ein Element gewählt, bleiben voll sichtbar:
 *   Domäne     sie selbst, ihre Basis-Kette (basedOn), alle abgeleiteten Domänen und die umhüllenden Kategorien
 *              all dieser Domänen
 *   Kategorie  sie selbst, die umhüllenden (Vorfahren) und eingeschlossenen Kategorien und alle Domänen darin
 * Alles andere wird abgeblendet.
 */
window.DE = window.DE || {};

DE.diagram = (function () {
  const M = DE.model;
  const L = DE.config.layout;
  const { h, s, clear } = FY.util;

  const opts = { focus: true, findings: true, lines: { based: true } };
  let vp, gEdges, gTop, lay = null, fitted = false, hoverKey = null;

  function mount(container) {
    vp = FY.viewport.create(container, {
      zoomMin: L.zoomMin, zoomMax: L.zoomMax,
      onSelect: key => DE.app.select(key, { syncTab: true }),
      onHover: key => hover(key),
      tooltip: key => tooltipContent(key)
    });
    vp.defs.append(s('marker', { id: 'arrowGen', viewBox: '0 0 12 12', refX: 11, refY: 6, markerWidth: 11, markerHeight: 11, orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' },
      s('path', { d: 'M1,1 L11,6 L1,11 z', class: 'd-ah-gen' })));
  }

  /* ---------------- Werkzeugleiste ---------------- */
  function toolbar() {
    const chk = (label, get, set, title, cls) => h('label', { class: 'chk' + (cls ? ' ' + cls : ''), title },
      h('input', { type: 'checkbox', checked: get(), onchange: ev => { set(ev.target.checked); render(); } }), label);
    const opt = k => [() => opts[k], v => { opts[k] = v; }];
    const X = DE.ext;
    clear(vp.tools).append(
      h('div', { class: 'cv-row' },
        h('button', { class: 'ibtn', title: 'Verkleinern', onclick: () => vp.zoomBy(1 / 1.2) }, '−'),
        vp.zoomLabel(),
        h('button', { class: 'ibtn', title: 'Vergrössern', onclick: () => vp.zoomBy(1.2) }, '+'),
        h('button', { class: 'btn btn-g btn-s', onclick: fit }, 'Einpassen'),
        chk('Fokus', ...opt('focus'), 'Nur Ausgewähltes und Verknüpftes hervorheben'),
        chk('Befunde markieren', ...opt('findings'), 'Elemente mit Fehlern/Warnungen markieren'),
        chk('basiert auf', () => opts.lines.based, v => { opts.lines.based = v; }, 'Linie von der abgeleiteten Domäne zu ihrer Basis (basedOn)', 'ln ln-based'),
        h('button', { class: 'btn btn-g btn-s cv-folder', title: 'Ordner mit den anderen Modellen wählen: Verweise in andere Dateien auflösen', onclick: () => DE.app.chooseFolder() },
          X.loaded() ? `Ordner „${X.state.folder}“ …` : 'Verweise auflösen …'),
        X.state.dirHandle ? h('button', { class: 'ibtn', title: 'Ordner neu einlesen', onclick: () => DE.app.rescan() }, '↻') : null));
  }

  /* ---------------- Rendern ---------------- */
  function render() {
    if (!vp) return;
    clear(vp.world);
    vp.hideTip();
    if (!M.state.doc) { lay = null; showEmpty(true); return; }
    showEmpty(false);
    toolbar();
    lay = DE.layout.build({ lines: opts.lines });
    const sel = DE.app.selected();
    const rel = sel && opts.focus && lay.byKey.has(sel) ? related(sel) : null;
    const fl = opts.findings ? findingLevels() : new Map();

    const gBack = s('g', { class: 'd-sections' });
    const gCats = s('g', { class: 'd-cats' });
    const gDoms = s('g', { class: 'd-doms' });
    gEdges = s('g', { class: 'd-edges' });
    gTop = s('g', { class: 'd-edges d-edges-top' });
    vp.world.append(gBack, gCats, gDoms, gEdges, gTop);

    for (const sc of lay.sections) gBack.append(
      s('text', { x: sc.x, y: sc.y + 18, class: 'd-band' }, `${sc.label} (${sc.n})`),
      s('line', { x1: sc.x, x2: sc.x + sc.w, y1: sc.y + 25, y2: sc.y + 25, class: 'd-band-rule' }));
    if (!lay.nodes.length) gBack.append(s('text', { x: L.margin, y: L.margin + 18, class: 'd-band' }, 'Keine Domänen im Modell'),
      s('text', { x: L.margin, y: L.margin + 40, class: 'd-meta' }, 'Links „+ Domäne“ oder „+ Kategorie“ wählen.'));

    for (const n of lay.nodes) (n.type === 'cat' ? gCats : gDoms).append(nodeEl(n, sel, rel, fl));
    for (const e of lay.edges) {
      const on = !rel || (rel.has(e.fromKey) && rel.has(e.toKey));
      const hot = sel && (e.fromKey === sel || e.toKey === sel);
      const g = s('g', { class: `d-edge d-edge-${e.type}${hot ? ' hot' : ''}`, opacity: on ? 1 : DE.config.dimOpacity, 'data-from': e.fromKey, 'data-to': e.toKey });
      g.append(s('path', { d: e.d, class: 'd-edge-hit' }), s('path', { d: e.d, class: 'd-edge-line', 'marker-end': 'url(#arrowGen)' }));
      (hot ? gTop : gEdges).append(g);
    }
    vp.apply();
    if (!fitted) { fitted = true; requestAnimationFrame(fit); }
  }

  /** Farbe einer Kategorie aus additionalProps (z. B. {"color": "#3ccd68"}); ohne # wird es ergänzt */
  function catColor(c) {
    const ap = Array.isArray(c.obj.additionalProps) ? c.obj.additionalProps : [];
    for (const x of ap) if (x && typeof x === 'object' && typeof x[DE.config.colorProp] === 'string') {
      const v = x[DE.config.colorProp].trim();
      if (/^#?[0-9a-f]{6}$/i.test(v)) return v.startsWith('#') ? v : '#' + v;
    }
    return null;
  }

  function nodeEl(n, sel, rel, fl) {
    const isSel = n.key === sel;
    const e = n.entry;
    const g = s('g', { class: `d-node d-${n.type}${isSel ? ' sel' : ''}`, 'data-key': n.key, opacity: rel && !rel.has(n.key) ? DE.config.dimOpacity : 1 });
    if (n.type === 'cat') {
      const col = catColor(e);
      g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box d-cat-box' + (n.depth % 2 ? ' odd' : ''),
        style: col ? `fill:${col}1c;stroke:${col}` : null }));
      g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: 4, class: 'd-cat-bar', style: col ? `fill:${col}` : null }));
      const maxW = n.w - 2 * L.catPad - FY.util.textWidth(n.meta, DE.config.fonts.meta) - 14;
      g.append(s('text', { x: n.x + L.catPad, y: n.y + 23, class: 'd-cat-name' }, FY.util.wrap(M.label(e), DE.config.fonts.cat, Math.max(40, maxW), 1)[0]),
        s('text', { x: n.x + n.w - L.catPad, y: n.y + 23, class: 'd-meta', 'text-anchor': 'end' }, n.meta));
    } else {
      const o = e.obj;
      const tc = DE.config.typeColors[o.domainType] || '#CECECC';
      g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box d-dom-box' }),
        s('rect', { x: n.x, y: n.y, width: 4, height: n.h, style: `fill:${tc}`, class: 'd-dom-bar' }));
      let ty = n.y + L.domPadY + 12;
      for (const line of n.lines) { g.append(s('text', { x: n.x + L.domPadX + 2, y: ty, class: 'd-name' }, line)); ty += L.domLine; }
      const sum = DE.types.summary(e);
      const meta = FY.util.wrap((o.domainType || '?') + (sum ? ' · ' + sum : ''), DE.config.fonts.meta, n.w - 2 * L.domPadX - 18, 1)[0];
      g.append(s('text', { x: n.x + L.domPadX + 2, y: n.y + n.h - L.domPadY - 2, class: 'd-meta' }, meta));
      // basedOn nicht im Diagramm: extern (↗) oder nicht auflösbar (⚠)
      if (typeof o.basedOn === 'string' && !e.base) {
        const r = M.parseRef(o.basedOn);
        const ext = r && !r.local;
        g.append(s('text', { x: n.x + n.w - 6, y: n.y + n.h - L.domPadY - 2, class: 'd-flag' + (ext ? ' ext' : ' bad'), 'text-anchor': 'end' }, ext ? '↗' : '⚠'));
      }
    }
    const lvl = fl.get(n.key);
    if (lvl) g.append(s('rect', { x: n.x + n.w - 13, y: n.y + 7, width: 8, height: 8, class: `d-mk d-mk-${lvl}` }));
    return g;
  }

  /* ---------------- Fokus ---------------- */
  function related(key) {
    const e = M.entry(key);
    const out = new Set([key]);
    if (!e) return out;
    const withCats = d => { out.add(d.key); if (d.category) { out.add(d.category.key); M.ancestors(d.category).forEach(a => out.add(a.key)); } };
    if (e.coll === 'Domains') {
      withCats(e);
      M.baseChain(e).forEach(withCats);
      M.derivedAll(e).forEach(withCats);
    } else if (e.coll === 'Categories') {
      M.ancestors(e).forEach(a => out.add(a.key));
      M.descendants(e).forEach(c => out.add(c.key));
      M.domainsDeep(e).forEach(d => out.add(d.key));
    }
    return out;
  }

  function findingLevels() {
    const m = new Map();
    for (const f of DE.app.findings()) { if (f.level === 'hint') continue; if (m.get(f.key) !== 'error') m.set(f.key, f.level); }
    return m;
  }

  /* ---------------- Tooltip ---------------- */
  function tooltipContent(key) {
    const e = M.entry(key);
    if (!e) return null;
    const o = e.obj;
    const C = DE.config.collections;
    const out = [h('div', { class: 'tip-k' }, C[e.coll].single + (e.id ? ' · ' + e.id : '') + (o.status ? ' · ' + o.status : ''))];
    const row = (label, val) => val ? out.push(h('div', { class: 'tip-r' }, h('span', { class: 'tip-l' }, label), h('span', null, val))) : null;
    const names = list => list.length ? list.map(x => M.short(x)).join(', ') : null;
    out.push(h('div', { class: 'tip-n' }, o.name || ''));
    if (o.description) out.push(h('p', null, o.description));
    if (e.coll === 'Domains') {
      row('Typ', o.domainType);
      row('technicalName', o.technicalName);
      row('Kategorie', e.category ? [...M.ancestors(e.category).reverse(), e.category].map(x => M.short(x)).join(' › ') : (o.category ? refLabel(o.category) : null));
      row('basiert auf', e.base ? M.baseChain(e).map(x => M.short(x)).join(' › ') : (o.basedOn ? refLabel(o.basedOn) : null));
      row('abgeleitet', names(e.derived));
      for (const f of DE.types.fields(o.domainType)) {
        if (f.metaClash || f.prop === 'values') continue;
        const own = o[f.prop], inh = own === undefined ? M.inherited(e, f.prop) : null;
        if (own !== undefined) row(f.prop, fmt(own));
        else if (inh) row(f.prop, h('span', { class: 'tip-inh' }, `${fmt(inh.value)} (von ${M.short(inh.from)})`));
      }
      const vals = Array.isArray(o.values) ? o.values : (M.inherited(e, 'values') || {}).value;
      if (Array.isArray(vals) && vals.length) row('Werte', vals.slice(0, 12).map(v => v && (v.value + (typeof v.displayValue === 'string' && v.displayValue !== v.value ? ` (${v.displayValue})` : ''))).join(', ') + (vals.length > 12 ? ' …' : ''));
      if (Array.isArray(o.examples) && o.examples.length) row('Beispiele', o.examples.map(x => JSON.stringify(x)).join(', '));
      row('Attribute', e.attrs.length ? `${e.attrs.length}: ` + e.attrs.slice(0, 8).map(attrLabel).join(', ') + (e.attrs.length > 8 ? ' …' : '') : null);
      row('Gruppen-Teile', e.parts.length ? e.parts.map(a => M.short(a)).join(', ') : null);
    } else {
      row('übergeordnet', e.parent ? [...M.ancestors(e).reverse()].map(x => M.short(x)).join(' › ') : null);
      row('Unterkategorien', names(e.children.filter(c => c.shown)));
      row('Domänen', e.domains.length ? `${e.domains.length} direkt` + (M.domainsDeep(e).length !== e.domains.length ? `, ${M.domainsDeep(e).length} mit Unterkategorien` : '') : '–');
      row('Entitäten', e.usedBy.length ? `${e.usedBy.length} (nicht in diesem Editor)` : null);
    }
    if (Array.isArray(o.derivations) && o.derivations.length) row('Derivationen', o.derivations.map(d => (d.derivationType ? d.derivationType + ': ' : '') + refLabel(d.sourceElement)).join('; '));
    if (Array.isArray(o.tags) && o.tags.length) row('Tags', o.tags.join(', '));
    if (Array.isArray(o.notes) && o.notes.length) out.push(h('div', { class: 'tip-m' }, o.notes.map(n => h('div', null, '✎ ' + n))));
    const inc = DE.ext.incomingFor(e.key);
    if (inc.length) row('verwendet in', inc.map(x => `${x.file} (${x.ownerType} ${x.ownerName})`).join(', '));
    const fs = DE.app.findings().filter(f => f.key === key && f.level !== 'hint');
    if (fs.length) out.push(h('div', { class: 'tip-f' }, fs.map(f => h('div', null, '■ ' + f.message))));
    return out;
  }
  const fmt = v => typeof v === 'string' ? v : JSON.stringify(v);
  /** Attribut als „Entität.Attribut“ */
  function attrLabel(a) {
    const p = M.resolve(a.obj.parent);
    return (p ? M.short(p) + '.' : '') + M.short(a);
  }

  /** Lesbare Bezeichnung eines Verweises (lokal oder über den Ordner aufgelöst) */
  function refLabel(v, long) {
    if (typeof v !== 'string') return String(v);
    const t = M.resolve(v);
    if (t) return DE.config.collections[t.coll].single + ' ' + M.short(t);
    const r = M.parseRef(v);
    if (r && r.local) return '⚠ ' + v;
    const x = DE.ext.resolve(v);
    if (x.status === 'ok') return `↗ ${x.type} ${x.name}` + (long ? ` (${x.model.file})` : ` (${x.file})`);
    return (x.status === 'unscanned' ? '↗ ' : '⚠ ') + v;
  }

  /* ---------------- Sonstiges ---------------- */
  function hover(key) {
    if (key === hoverKey) return;
    hoverKey = key;
    vp.world.querySelectorAll('.d-edge.hover').forEach(el => { el.classList.remove('hover'); if (el.dataset.moved) { delete el.dataset.moved; gEdges.append(el); } });
    if (key) vp.world.querySelectorAll('.d-edge').forEach(el => {
      if (el.getAttribute('data-from') === key || el.getAttribute('data-to') === key) {
        el.classList.add('hover');
        if (el.parentNode === gEdges) { el.dataset.moved = '1'; gTop.append(el); }
      }
    });
  }

  function showEmpty(on) {
    const root = vp.svg.parentNode;
    let el = root.querySelector('.cv-empty');
    if (on && !el) {
      el = h('div', { class: 'cv-empty' },
        h('div', { class: 'cv-empty-box' },
          h('h2', null, 'Kein Modell geladen'),
          h('p', { class: 'small' }, 'JSON-Datei (InformationModel gemäss InformationModel-schema.json) öffnen oder hierher ziehen. Angezeigt und bearbeitet werden nur die Domänen und ihre Kategorien; alles andere bleibt unverändert.'),
          h('div', { class: 'cv-empty-btns' },
            h('button', { class: 'btn btn-p', onclick: () => DE.io.open() }, 'Datei öffnen …'),
            h('button', { class: 'btn btn-g', onclick: () => DE.app.openFolder() }, 'Ordner öffnen …'),
            h('button', { class: 'btn btn-g', onclick: () => DE.app.newModel() }, 'Neues Modell'),
            DE.example ? h('button', { class: 'btn btn-g', onclick: () => DE.app.loadExample() }, 'Beispiel laden') : null)));
      root.append(el);
    } else if (!on && el) el.remove();
    vp.tools.style.display = on ? 'none' : '';
  }

  const fit = () => { if (lay) vp.fit(lay.bounds, 70); };
  function centerOn(key) { const n = lay && lay.byKey.get(key); if (n) vp.centerOn(n); }
  const resetFit = () => { fitted = false; };
  const isShown = key => !!(lay && lay.byKey.get(key));

  return { mount, render, centerOn, fit, resetFit, opts, isShown, refLabel, catColor, related };
})();
