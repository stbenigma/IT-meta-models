/*
 * app.js – Einstieg: Kopfzeile, Menü, Auswahl, Anlegen/Löschen, Tastatur, Ordner (externe Verweise).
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
  let topEl;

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
    renderTop();
  }

  function renderTop() {
    const X = DE.ext;
    const d = M.state.doc;
    FY.ui.renderTop(topEl, {
      brand: DE.config.brand, appName: DE.config.appName, model: M, io: DE.io,
      items: () => [
        { hint: 'Datei (InformationModel)' },
        { label: 'Öffnen …', kbd: 'Ctrl+O', run: () => DE.io.open() },
        { label: 'Ordner öffnen …', run: () => openFolder() },
        { label: 'Speichern', kbd: 'Ctrl+S', run: () => DE.io.save(), disabled: !d },
        { label: 'Speichern unter …', kbd: 'Ctrl+Shift+S', run: () => DE.io.saveAs(), disabled: !d },
        { divider: true },
        { label: '+ Neues Modell', run: () => newModel() },
        DE.example ? { label: 'Beispiel laden (' + DE.example.fileName + ')', run: () => loadExample() } : null,
        { divider: true },
        { label: 'Übersicht der Datei', run: () => select(null), disabled: !d },
        { divider: true },
        { hint: 'Verweise in andere Modelle' },
        { label: X.loaded() ? `Anderen Ordner wählen … (jetzt „${X.state.folder}“)` : 'Ordner wählen …', run: () => chooseFolder(), disabled: !d },
        { label: 'Neu einlesen', run: () => rescan(), disabled: !X.state.dirHandle },
        { hint: DE.io.hasFS ? 'Speichern schreibt direkt in die geöffnete Datei.' : 'Dieser Browser speichert als Download (direktes Schreiben nur in Chrome/Edge).' }
      ]
    });
  }

  const note = (k, t, l) => FY.ui.note(k, t, l);
  const confirmDiscard = () => !M.state.dirty || window.confirm('Ungespeicherte Änderungen verwerfen?');

  /* ---------------- Aktionen ---------------- */
  function newModel() { if (confirmDiscard()) M.load(M.newModel(), null, null); }
  function loadExample() { if (DE.example && confirmDiscard()) M.load(FY.util.clone(DE.example.data), DE.example.fileName, null); }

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
    const key = M.create('Categories', init || {});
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
    if (der) lines.push(`${der} Derivation(en) darauf werden entfernt.`);
    if (!window.confirm(lines.join('\n'))) return;
    const next = e.coll === 'Categories' && e.parent ? e.parent.key : e.coll === 'Domains' && e.category ? e.category.key : null;
    M.removeElement(key);
    select(next && M.entry(next) ? next : null);
  }

  /* ---------------- Ordner: externe Verweise ---------------- */
  async function chooseFolder() {
    if (!M.state.doc) return;
    try {
      const r = await FY.folder.pick({ startIn: M.state.fileHandle });
      DE.ext.load(r.name, r.files, r.skipped, r.dirHandle);
      report();
    } catch (ex) { if (ex.name !== 'AbortError') note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); }
  }
  async function rescan() {
    const X = DE.ext;
    if (!X.state.dirHandle) { chooseFolder(); return; }
    try { const r = await FY.folder.read(X.state.dirHandle); X.load(X.state.folder, r.files, r.skipped, X.state.dirHandle); report(); }
    catch (ex) { note('error', 'Neu einlesen fehlgeschlagen', [ex.name + ': ' + ex.message]); }
  }
  /** Ordner öffnen: InformationModel darin wählen, öffnen und die übrigen Dateien für Verweise lesen. */
  async function openFolder() {
    if (!confirmDiscard()) return;
    let r;
    try { r = await FY.folder.pick({ write: true }); }
    catch (ex) { if (ex.name !== 'AbortError') note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); return; }
    const candidates = r.files.filter(f => { try { return JSON.parse(f.text).modelType === DE.config.modelType; } catch (x) { return false; } });
    if (!candidates.length) { note('error', `Im Ordner „${r.name}“ gibt es keine Datei mit modelType „${DE.config.modelType}“.`); return; }
    const pick = candidates.length === 1 ? candidates[0].name : await FY.ui.choose('Informationsmodell wählen', `Ordner „${r.name}“ enthält mehrere InformationModels.`, candidates.map(c => c.name));
    const f = candidates.find(c => c.name === pick);
    if (!f) return;
    if (!DE.io.parse(f.text, f.name, f.handle)) return;
    DE.ext.load(r.name, r.files, r.skipped, r.dirHandle);
    report();
  }
  function report() {
    const X = DE.ext;
    const ok = X.state.files.filter(f => !f.error).length, bad = X.state.files.length - ok;
    let ext = 0, unresolved = 0;
    M.walkRefs(hh => {
      if (hh.ref.local || !(hh.path[0] === 'Domains' || hh.path[0] === 'Categories')) return;
      ext++; if (X.resolve(hh.holder[hh.prop]).status !== 'ok') unresolved++;
    });
    note(unresolved ? 'error' : 'ok', `Ordner „${X.state.folder}“: ${ok} weitere JSON-Datei(en) gelesen`, [
      ext ? `${ext - unresolved} von ${ext} Verweis(en) aus Domänen/Kategorien in andere Modelle aufgelöst.` : 'Domänen und Kategorien verweisen auf keine anderen Modelle.',
      unresolved ? `${unresolved} Verweis(e) nicht auflösbar – siehe Reiter „Befunde“.` : null,
      X.state.incoming.length ? `${X.state.incoming.length} Verweis(e) aus anderen Modellen zeigen auf Elemente dieser Datei.` : null,
      bad ? `${bad} Datei(en) übersprungen – Details unter „Befunde“ (Hinweise).` : null].filter(Boolean));
  }

  /* ---------------- Tastatur ---------------- */
  function bindKeys() {
    window.addEventListener('keydown', ev => {
      const mod = ev.ctrlKey || ev.metaKey;
      const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName);
      const k = ev.key.toLowerCase();
      if (mod && k === 's') { ev.preventDefault(); if (document.activeElement) document.activeElement.blur(); setTimeout(() => ev.shiftKey ? DE.io.saveAs() : DE.io.save(), 0); }
      else if (mod && k === 'o') { ev.preventDefault(); DE.io.open(); }
      else if (mod && k === 'z' && !inField) { ev.preventDefault(); ev.shiftKey ? M.redo() : M.undo(); }
      else if (mod && k === 'y' && !inField) { ev.preventDefault(); M.redo(); }
      else if (ev.key === 'Escape' && !inField) select(null);
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && !inField && selectedKey) { ev.preventDefault(); removeElement(selectedKey); }
      else if (k === 'f' && !inField && !mod && selectedKey) DE.diagram.centerOn(selectedKey);
    });
    window.addEventListener('beforeunload', ev => { if (M.state.dirty) { ev.preventDefault(); ev.returnValue = ''; } });
  }

  /* ---------------- Start ---------------- */
  function init() {
    topEl = document.getElementById('top');
    DE.io = FY.fileio.create({ model: M, app: () => DE.app, modelType: DE.config.modelType, json: DE.config.json, fallbackName: 'informationmodel' });
    DE.sidebar.mount(document.getElementById('side'));
    DE.diagram.mount(document.getElementById('canvas'));
    DE.inspector.mount(document.getElementById('insp'));
    FY.bus.on('load', () => { selectedKey = null; DE.ext.clear(); FY.picker.forget(); DE.diagram.resetFit(); renderAll(); });
    FY.bus.on('refs', () => renderAll());
    let pending = null;
    FY.bus.on('change', o => {
      if (o.renamed && selectedKey === o.renamed.from) selectedKey = o.renamed.to;
      if (selectedKey && !M.entry(selectedKey)) selectedKey = null;
      clearTimeout(pending);
      pending = setTimeout(() => renderAll(), 0);
    });
    FY.bus.on('saved', () => renderAll(true));
    DE.io.bindDrop();
    bindKeys();
    renderAll();
  }

  return { init, select, selected, findings, note, confirmDiscard, newModel, loadExample, createDomain, createCategory, changeType, removeElement,
    chooseFolder, rescan, openFolder, renderAll };
})();

/* Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen. */
(document.fonts && document.fonts.load
  ? Promise.all(Object.values(DE.config.fonts).map(f => document.fonts.load(f))).catch(() => null)
  : Promise.resolve()
).then(() => DE.app.init());
