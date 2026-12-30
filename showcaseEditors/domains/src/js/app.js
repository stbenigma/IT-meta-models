/*
 * app.js – Einstieg: Auswahl, Anlegen/Löschen, Wechsel des domainType.
 * Menü, Ordner (externe Verweise), Tastatur, Ereignisse und Start: common/js/shell.js (FY.shell).
 *
 * Datenfluss: Modell ändert sich (DE.model.mutate) → 'change' → Befunde neu berechnen →
 * Seitenleiste, Diagramm (Layout neu), Inspector und Kopfzeile neu zeichnen.
 */
window.DE = window.DE || {};

DE.ext = FY.extrefs.create({ model: DE.model, elementTypes: DE.config.elementTypes });

DE.app = (function () {
  const M = DE.model;
  const C = DE.config.collections;
  let selectedKey = null;
  let findingsCache = [];

  /* ---------------- Auswahl ---------------- */
  const selected = () => selectedKey;
  function select(key, opts) {
    const e = key && M.entry(key);
    selectedKey = e && M.editable(e) ? key : null;
    if (selectedKey && opts && opts.syncTab && DE.sidebar.state.tab !== 'findings') DE.sidebar.state.tab = DE.sidebar.tabOf(e.coll);
    renderAll(false);
    if (selectedKey && opts && opts.center) DE.diagram.centerOn(selectedKey);
  }
  const findings = () => findingsCache;

  function renderAll(recheck) {
    if (recheck !== false) findingsCache = DE.checks.run();
    DE.sidebar.render();
    DE.diagram.render();
    DE.inspector.render();
    S.renderTop();
  }

  const S = FY.shell.create({
    config: DE.config, model: M, ext: () => DE.ext, example: () => DE.example, app: () => DE.app, fallbackName: 'informationmodel',
    fileHint: 'Datei (InformationModel)',
    overview: { label: 'Übersicht der Datei', run: () => select(null) },
    folderChoice: { title: 'Informationsmodell wählen', text: 'mehrere InformationModels' },
    report: { scope: hh => hh.path[0] === 'Domains' || hh.path[0] === 'Categories', what: 'aus Domänen/Kategorien', none: 'Domänen und Kategorien verweisen auf keine anderen Modelle.' },
    keys: { selected: () => selectedKey, escape: () => select(null), remove: key => removeElement(key), focus: key => DE.diagram.centerOn(key) },
    mount: { side: () => DE.sidebar, canvas: () => DE.diagram, insp: () => DE.inspector },
    render: recheck => renderAll(recheck), setIo: io => { DE.io = io; },
    onLoad: () => { selectedKey = null; DE.diagram.resetFit(); },
    onChange: o => {
      if (o.renamed && selectedKey === o.renamed.from) selectedKey = o.renamed.to;
      if (selectedKey && !M.entry(selectedKey)) selectedKey = null;
    }
  });
  const { note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder } = S;

  /* ---------------- Aktionen ---------------- */
  /** Neue Domäne; ohne Vorgabe in der Kategorie der gewählten Domäne bzw. in der gewählten Kategorie */
  function createDomain(init) {
    const sel = selectedKey && M.entry(selectedKey);
    const base = {};
    if (!init && sel && sel.coll === 'Categories' && sel.id) base.category = M.refOf('Categories', sel.id);
    if (!init && sel && sel.coll === 'Domains' && typeof sel.obj.category === 'string') base.category = sel.obj.category;
    const o = Object.assign(base, init || {});
    if (!o.domainType) Object.assign(o, { domainType: DE.config.newDomainType }, DE.types.requiredStart(DE.config.newDomainType));
    afterCreate(M.create('Domains', o));
  }
  function createCategory(init) {
    const key = M.create('Categories', Object.assign({ categoryType: M.DOMAIN }, init || {}));
    M.markCreated(key);
    afterCreate(key);
  }
  function afterCreate(key) {
    select(key, { center: true, syncTab: true });
    setTimeout(() => { const n = document.querySelector('.ed-name'); if (n && n.select) { n.focus(); n.select(); } }, 30);
  }

  /** domainType wechseln: nicht mehr passende Eigenschaften entfernen (mit Rückfrage), Pflichtwerte ergänzen */
  function changeType(key, type) {
    const e = M.entry(key);
    if (!e || e.obj.domainType === type) return;
    const drop = DE.types.dropOnChange(e.obj, type);
    if (drop.length && !window.confirm(`domainType „${type}“ kennt ${drop.join(', ')} nicht.\nDiese Eigenschaften werden entfernt. Fortfahren?`)) { renderAll(false); return; }
    const add = DE.types.requiredStart(type);
    M.update(key, (o, ins) => {
      drop.forEach(p => delete o[p]);
      if ('domainType' in o) o.domainType = type; else ins(o, 'domainType', type);
      for (const [p, v] of Object.entries(add)) if (o[p] === undefined) ins(o, p, v);
    });
  }

  /** Typ-Eigenschaft setzen (undefined = entfernen). Steuert sie bedingte Felder (z. B. exact), werden deren Werte, die
      danach nicht mehr gelten, nach Rückfrage im selben Schritt entfernt – nie stillschweigend, nie ungültig stehen gelassen.
      Gilt das Feld nur dank eines geerbten Bedingungswerts (floatPrecision bei exact: false aus basedOn), wird dieser Wert
      im selben Schritt in die Domäne geschrieben – das Schema kennt keine Vererbung über basedOn. */
  function setTypeProp(key, prop, value) {
    const e = M.entry(key);
    if (!e) return;
    const cw = value !== undefined ? DE.types.condToWrite(e, prop) : null;
    if (cw) {
      M.update(key, (o, ins) => {
        if (cw.prop in o) o[cw.prop] = cw.value; else ins(o, cw.prop, cw.value);
        if (prop in o) o[prop] = value; else ins(o, prop, value);
      });
      return;
    }
    const drop = DE.types.dropOnSet(e, prop, value);
    if (!drop.length) { M.setProp(key, prop, value); return; }
    const vals = drop.map(p => `${p}: ${JSON.stringify(e.obj[p])}`).join(', ');
    if (!window.confirm(`Mit ${prop} = ${value === undefined ? '(ohne)' : JSON.stringify(value)} gelten ${drop.join(', ')} nicht mehr.\nDiese Werte werden entfernt (${vals}). Fortfahren?`)) { renderAll(false); return; }
    M.update(key, (o, ins) => {
      drop.forEach(p => delete o[p]);
      if (value === undefined) delete o[prop]; else if (prop in o) o[prop] = value; else ins(o, prop, value);
    });
  }

  function removeElement(key) {
    const e = M.entry(key);
    if (!e || !M.editable(e)) return;
    const outside = M.outsideRefs(key);
    if (outside.length) {
      const who = [...new Set(outside.map(r => r.from ? `${C[r.from.coll].single} „${M.short(r.from)}“ (${r.list})` : `Modell (${r.path.join('/')})`))];
      note('error', `${C[e.coll].single} „${M.label(e)}“ wird ausserhalb von Domains/Categories verwendet und kann hier nicht gelöscht werden`,
        who.slice(0, 8).concat(who.length > 8 ? [`… und ${who.length - 8} weitere`] : []).concat(['Erst die Verwendung im Informationsmodell-Editor entfernen.']));
      return;
    }
    const refs = M.referencesTo(key);
    const lines = [`${C[e.coll].single} „${M.label(e)}“${e.id ? ' (' + e.id + ')' : ''} löschen?`];
    if (e.coll === 'Domains') {
      if (e.derived.length) lines.push(`${e.derived.length} abgeleitete Domäne(n) ${typeof e.obj.basedOn === 'string' ? 'erhalten deren Basis' : 'verlieren basedOn'}.`);
    } else {
      const kids = refs.filter(r => r.prop === 'parent').length, doms = refs.filter(r => r.prop === 'category').length;
      const to = e.parent ? `in „${M.short(e.parent)}“` : 'auf die oberste Ebene bzw. ohne Kategorie';
      if (kids) lines.push(`${kids} Unterkategorie(n) rücken ${to}.`);
      if (doms) lines.push(`${doms} Domäne(n) wandern ${to}.`);
    }
    const der = refs.filter(r => r.prop === 'sourceElement').length;
    if (der) lines.push(`${der} Quellen-Verweis(e) (sourceRefs) darauf werden entfernt.`);
    if (!window.confirm(lines.join('\n'))) return;
    const next = e.coll === 'Categories' && e.parent ? e.parent.key : e.coll === 'Domains' && e.category ? e.category.key : null;
    M.removeElement(key);
    select(next && M.entry(next) ? next : null);
  }

  const init = () => S.init();

  return { init, select, selected, findings, note, confirmDiscard, newModel, loadExample, createDomain, createCategory, changeType, setTypeProp, removeElement,
    chooseFolder, rescan, openFolder, renderAll };
})();

/* Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen. */
FY.shell.start(DE.config, () => DE.app.init());
