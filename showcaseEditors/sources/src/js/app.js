/*
 * app.js – Einstieg: Auswahl, Anlegen/Löschen, Zusammenspiel der Teile.
 * Menü, Ordner (Verweise in andere Modelle und deren Verwendung dieser Sources), Tastatur, Ereignisse und Start:
 * common/js/shell.js (FY.shell).
 *
 * Datenfluss: Modell ändert sich (SE.model.mutate) → 'change' → Befunde neu berechnen →
 * Seitenleiste, Diagramm (Layout neu), Inspector und Kopfzeile neu zeichnen.
 */
window.SE = window.SE || {};

SE.ext = FY.extrefs.create({ model: SE.model, elementTypes: SE.config.elementTypes });

SE.app = (function () {
  const M = SE.model;
  const C = SE.config.collections;
  let selectedKey = null;
  let findingsCache = [];

  /* ---------------- Auswahl ---------------- */
  const selected = () => selectedKey;
  /** Auswählbar: Elemente dieser Datei und – im Band „Verwendung“ – Elemente bzw. Modelle anderer Dateien */
  const selectable = key => !!key && (!!M.entry(key) || SE.usage.isKey(key));
  function select(key, opts) {
    selectedKey = selectable(key) ? key : null;
    const e = selectedKey && M.entry(selectedKey);
    if (e && opts && opts.syncTab && SE.sidebar.state.tab !== 'findings') SE.sidebar.state.tab = e.coll;
    renderAll(false);
    if (selectedKey && opts && opts.center) SE.diagram.centerOn(selectedKey);
  }
  const findings = () => findingsCache;

  function renderAll(recheck) {
    if (recheck !== false) findingsCache = SE.checks.run();
    SE.sidebar.render();
    SE.diagram.render();
    SE.inspector.render();
    S.renderTop();
  }

  const S = FY.shell.create({
    config: SE.config, model: M, ext: () => SE.ext, example: () => SE.example, app: () => SE.app, fallbackName: 'sources',
    overview: { label: 'Modell-Eigenschaften', run: () => select(null) },
    extraItems: () => { const n = M.sourceRefCount(); return n ? [{ label: `sourceRefs entfernen (${n})`, run: () => removeSourceRefs() }] : []; },
    folderChoice: { title: 'Source-Datei wählen', text: 'mehrere SourceModels' },
    keys: { selected: () => selectedKey, escape: () => select(null), remove: key => removeElement(key), focus: key => SE.diagram.centerOn(key) },
    mount: { side: () => SE.sidebar, canvas: () => SE.diagram, insp: () => SE.inspector },
    render: recheck => renderAll(recheck), setIo: io => { SE.io = io; },
    onLoad: () => { selectedKey = null; SE.diagram.resetFit(); },
    onRefs: () => { if (selectedKey && !selectable(selectedKey)) selectedKey = null; SE.diagram.resetFit(); },
    onChange: o => {
      if (o.renamed && selectedKey === o.renamed.from) selectedKey = o.renamed.to;
      if (selectedKey && !selectable(selectedKey)) selectedKey = null;
    }
  });
  const { note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder } = S;

  /* ---------------- Aktionen ---------------- */
  function createElement(coll) {
    const sel = selectedKey && M.entry(selectedKey);
    const init = {};
    const typeOf = FY.checks.categoryTypeOf;
    if (coll === 'Categories') {
      // neue Kategorie: Typ der gewählten Kategorie (wird Unterkategorie) bzw. passend zum gewählten Element, sonst Source
      init.categoryType = sel && sel.coll === 'Categories' && sel.obj.categoryType ? sel.obj.categoryType : (sel && typeOf(sel.coll)) || 'Source';
      if (sel && sel.coll === 'Categories') init.parent = sel.key;
    } else if (sel && sel.coll === 'Categories' && sel.obj.categoryType === typeOf(coll)) init.category = sel.key;
    if (sel && sel.coll === 'Organisations' && coll === 'Sources') init.organisation = sel.key;
    afterCreate(M.create(coll, init));
  }
  function createChild(key) {
    const e = M.entry(key);
    if (!e || !e.id) return;
    const init = { parent: M.refOf(e.coll, e.id) };
    if (e.coll === 'Categories') init.categoryType = e.obj.categoryType || 'Source';
    afterCreate(M.create(e.coll, init));
  }
  const createInCategory = (catKey, coll) => afterCreate(M.create(coll, { category: catKey }));
  const createSourceFor = orgKey => afterCreate(M.create('Sources', { organisation: orgKey }));
  function afterCreate(key) {
    select(key, { center: true, syncTab: true });
    setTimeout(() => { const n = document.querySelector('.ed-name'); if (n && n.select) { n.focus(); n.select(); } }, 30);
  }

  /** sourceRefs sind im SourceModel nicht vorgesehen: aus allen Objekten entfernen (ein Undo-Schritt). */
  function removeSourceRefs() {
    const n = M.removeSourceRefs();
    if (n) note('ok', `sourceRefs aus ${n} Objekt(en) entfernt`, ['Rückgängig: Ctrl+Z']);
  }

  function removeElement(key) {
    const e = M.entry(key);
    if (!e) return;
    const refs = M.referencesTo(key);
    const kids = refs.filter(r => (r.prop === 'parent' && r.from && r.from.coll === e.coll) || (r.prop === 'category' && e.coll === 'Categories')).length;
    const others = refs.length - kids;
    const lines = [`${C[e.coll].single} „${M.label(e)}“${e.id ? ' (' + e.id + ')' : ''} löschen?`];
    if (kids) lines.push(`${kids} untergeordnete Element(e) rücken eine Ebene nach oben.`);
    if (others) lines.push(`${others} weitere Verweis(e) (organisation) werden entfernt.`);
    const used = e.coll === 'Sources' ? SE.usage.itemsFor(key).length : 0;
    if (used) lines.push(`Achtung: ${used} Element(e) anderer Modelle im Ordner verweisen auf diese Source (dort nicht geändert).`);
    if (!window.confirm(lines.join('\n'))) return;
    const parentKey = e.parent ? e.parent.key : (e.category ? e.category.key : null);
    M.removeElement(key);
    select(parentKey && M.entry(parentKey) ? parentKey : null);
  }

  const init = () => S.init();

  return {
    init, select, selected, findings, note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder,
    createElement, createChild, createInCategory, createSourceFor, removeElement, renderAll
  };
})();

/* Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen. */
FY.shell.start(SE.config, () => SE.app.init());
