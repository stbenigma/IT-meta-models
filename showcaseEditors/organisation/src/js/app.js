/*
 * app.js – Einstieg: Kopfzeile, Menü, Auswahl, Tastatur, Ordner (externe Verweise), Zusammenspiel der Teile.
 *
 * Datenfluss: Modell ändert sich (OE.model.mutate) → 'change' → Befunde neu berechnen →
 * Seitenleiste, Diagramm (Layout neu), Inspector und Kopfzeile neu zeichnen.
 */
window.OE = window.OE || {};

OE.ext = FY.extrefs.create({ model: OE.model, elementTypes: OE.config.elementTypes });

OE.app = (function () {
  const M = OE.model;
  const C = OE.config.collections;
  let selectedKey = null;
  let findingsCache = [];
  let topEl;

  /* ---------------- Auswahl ---------------- */
  const selected = () => selectedKey;
  function select(key, opts) {
    selectedKey = key && M.entry(key) ? key : null;
    const e = selectedKey && M.entry(selectedKey);
    if (e && opts && opts.syncTab && OE.sidebar.state.tab !== 'findings') OE.sidebar.state.tab = OE.sidebar.tabOf(e.coll);
    renderAll(false);
    if (e && opts && opts.center) OE.diagram.centerOn(selectedKey);
  }
  const findings = () => findingsCache;

  function renderAll(recheck) {
    if (recheck !== false) findingsCache = OE.checks.run();
    OE.sidebar.render();
    OE.diagram.render();
    OE.inspector.render();
    renderTop();
  }

  function renderTop() {
    const X = OE.ext;
    const d = M.state.doc;
    FY.ui.renderTop(topEl, {
      brand: OE.config.brand, appName: OE.config.appName, model: M, io: OE.io,
      items: () => [
        { hint: 'Datei' },
        { label: 'Öffnen …', kbd: 'Ctrl+O', run: () => OE.io.open() },
        { label: 'Ordner öffnen …', run: () => openFolder() },
        { label: 'Speichern', kbd: 'Ctrl+S', run: () => OE.io.save(), disabled: !d },
        { label: 'Speichern unter …', kbd: 'Ctrl+Shift+S', run: () => OE.io.saveAs(), disabled: !d },
        { divider: true },
        { label: '+ Neues Modell', run: () => newModel() },
        OE.example ? { label: 'Beispiel laden (' + OE.example.fileName + ')', run: () => loadExample() } : null,
        { divider: true },
        { label: 'Modell-Eigenschaften', run: () => select(null), disabled: !d },
        { divider: true },
        { hint: 'Verweise in andere Modelle' },
        { label: X.loaded() ? `Anderen Ordner wählen … (jetzt „${X.state.folder}“)` : 'Ordner wählen …', run: () => chooseFolder(), disabled: !d },
        { label: 'Neu einlesen', run: () => rescan(), disabled: !X.state.dirHandle },
        { hint: OE.io.hasFS ? 'Speichern schreibt direkt in die geöffnete Datei.' : 'Dieser Browser speichert als Download (direktes Schreiben nur in Chrome/Edge).' }
      ]
    });
  }

  const note = (k, t, l) => FY.ui.note(k, t, l);
  const confirmDiscard = () => !M.state.dirty || window.confirm('Ungespeicherte Änderungen verwerfen?');

  /* ---------------- Aktionen ---------------- */
  function newModel() { if (confirmDiscard()) M.load(M.newModel(), null, null); }
  function loadExample() { if (OE.example && confirmDiscard()) M.load(FY.util.clone(OE.example.data), OE.example.fileName, null); }

  function createElement(coll, init) { afterCreate(M.create(coll, init)); }
  function createRule(coll, init) {
    const rel = coll === 'Rights' ? 'roles' : 'actors';
    const letters = coll === 'Rights' ? 'access' : 'responsibilities';
    const sel = selectedKey && M.entry(selectedKey);
    const base = { [rel]: [], elements: [], [letters]: [coll === 'Rights' ? 'r' : 'R'] };
    if (!init && sel && sel.id && (coll === 'Rights' ? sel.coll === 'Roles' : ['OrgUnits', 'Posts', 'Persons'].includes(sel.coll))) base[rel] = [M.refOf(sel.coll, sel.id)];
    const obj = Object.assign(base, init || {});
    const ordered = {}; [rel, 'elements', letters].forEach(k => { ordered[k] = obj[k]; });
    let pos = 0;
    M.mutate(doc => { if (!Array.isArray(doc[coll])) doc[coll] = []; doc[coll].push(ordered); pos = doc[coll].length - 1; });
    const e = M.list(coll).find(x => x.pos === pos);
    if (e) select(e.key, { center: true, syncTab: true });
  }
  function afterCreate(key) {
    select(key, { center: true, syncTab: true });
    setTimeout(() => { const n = document.querySelector('.ed-name'); if (n && n.select) { n.focus(); n.select(); } }, 30);
  }

  function removeElement(key) {
    const e = M.entry(key);
    if (!e) return;
    const isRule = e.coll === 'Rights' || e.coll === 'Responsibilities';
    const refs = isRule ? [] : M.referencesTo(key);
    const lines = [`${C[e.coll].single} „${M.label(e)}“${e.id ? ' (' + e.id + ')' : ''} löschen?`];
    const sub = refs.filter(r => (r.prop === 'parent' && e.coll === 'OrgUnits') || (r.prop === 'reportsTo' && e.coll === 'Posts')).length;
    if (sub) lines.push(`${sub} untergeordnete Element(e) rücken eine Ebene nach oben.`);
    if (refs.length - sub) lines.push(`${refs.length - sub} Verweis(e) darauf werden entfernt.`);
    const dropped = isRule ? 0 : M.rulesDroppedBy(e);
    if (dropped) lines.push(`${dropped} Regel(n) verlieren dadurch ihre letzte Rolle/Akteur bzw. ihr letztes Element und werden mitgelöscht.`);
    if (!window.confirm(lines.join('\n'))) return;
    const next = e.coll === 'OrgUnits' && e.parent ? e.parent.key : e.coll === 'Posts' && e.reportsTo ? e.reportsTo.key : null;
    M.removeElement(key);
    select(next && M.entry(next) ? next : null);
  }

  /* ---------------- Ordner: externe Verweise ---------------- */
  async function chooseFolder() {
    if (!M.state.doc) return;
    try {
      const r = await FY.folder.pick({ startIn: M.state.fileHandle });
      OE.ext.load(r.name, r.files, r.skipped, r.dirHandle);
      report();
    } catch (ex) { if (ex.name !== 'AbortError') note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); }
  }
  async function rescan() {
    const X = OE.ext;
    if (!X.state.dirHandle) { chooseFolder(); return; }
    try { const r = await FY.folder.read(X.state.dirHandle); X.load(X.state.folder, r.files, r.skipped, X.state.dirHandle); report(); }
    catch (ex) { note('error', 'Neu einlesen fehlgeschlagen', [ex.name + ': ' + ex.message]); }
  }
  /** Ordner öffnen: OrganisationModel darin wählen, öffnen und die übrigen Dateien für Verweise lesen. */
  async function openFolder() {
    if (!confirmDiscard()) return;
    let r;
    try { r = await FY.folder.pick({ write: true }); }
    catch (ex) { if (ex.name !== 'AbortError') note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); return; }
    const candidates = r.files.filter(f => { try { return JSON.parse(f.text).modelType === OE.config.modelType; } catch (x) { return false; } });
    if (!candidates.length) { note('error', `Im Ordner „${r.name}“ gibt es keine Datei mit modelType „${OE.config.modelType}“.`); return; }
    const pick = candidates.length === 1 ? candidates[0].name : await FY.ui.choose('Organisations-Datei wählen', `Ordner „${r.name}“ enthält mehrere OrganisationModels.`, candidates.map(c => c.name));
    const f = candidates.find(c => c.name === pick);
    if (!f) return;
    if (!OE.io.parse(f.text, f.name, f.handle)) return;
    OE.ext.load(r.name, r.files, r.skipped, r.dirHandle);
    report();
  }
  function report() {
    const X = OE.ext;
    const ok = X.state.files.filter(f => !f.error).length, bad = X.state.files.length - ok;
    let ext = 0, unresolved = 0;
    M.walkRefs(hh => { if (!hh.ref.local) { ext++; const r = X.resolve(hh.holder[hh.prop]); if (r.status !== 'ok') unresolved++; } });
    note(unresolved ? 'error' : 'ok', `Ordner „${X.state.folder}“: ${ok} weitere JSON-Datei(en) gelesen`, [
      ext ? `${ext - unresolved} von ${ext} Verweis(en) in andere Modelle aufgelöst.` : 'Dieses Modell verweist auf keine anderen Modelle.',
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
      if (mod && k === 's') { ev.preventDefault(); if (document.activeElement) document.activeElement.blur(); setTimeout(() => ev.shiftKey ? OE.io.saveAs() : OE.io.save(), 0); }
      else if (mod && k === 'o') { ev.preventDefault(); OE.io.open(); }
      else if (mod && k === 'z' && !inField) { ev.preventDefault(); ev.shiftKey ? M.redo() : M.undo(); }
      else if (mod && k === 'y' && !inField) { ev.preventDefault(); M.redo(); }
      else if (ev.key === 'Escape' && !inField) select(null);
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && !inField && selectedKey) { ev.preventDefault(); removeElement(selectedKey); }
      else if (k === 'f' && !inField && !mod && selectedKey) OE.diagram.centerOn(selectedKey);
    });
    window.addEventListener('beforeunload', ev => { if (M.state.dirty) { ev.preventDefault(); ev.returnValue = ''; } });
  }

  /* ---------------- Start ---------------- */
  function init() {
    topEl = document.getElementById('top');
    OE.io = FY.fileio.create({ model: M, app: () => OE.app, modelType: OE.config.modelType, json: OE.config.json, fallbackName: 'organisation' });
    OE.sidebar.mount(document.getElementById('side'));
    OE.diagram.mount(document.getElementById('canvas'));
    OE.inspector.mount(document.getElementById('insp'));
    FY.bus.on('load', () => { selectedKey = null; OE.ext.clear(); OE.diagram.resetFit(); renderAll(); });
    FY.bus.on('refs', () => renderAll());
    let pending = null;
    FY.bus.on('change', o => {
      if (o.renamed && selectedKey === o.renamed.from) selectedKey = o.renamed.to;
      if (selectedKey && !M.entry(selectedKey)) selectedKey = null;
      clearTimeout(pending);
      pending = setTimeout(() => renderAll(), 0);
    });
    FY.bus.on('saved', () => renderAll(true));
    OE.io.bindDrop();
    bindKeys();
    renderAll();
  }

  return { init, select, selected, findings, note, confirmDiscard, newModel, loadExample, createElement, createRule, removeElement,
    chooseFolder, rescan, openFolder, renderAll };
})();

/* Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen. */
(document.fonts && document.fonts.load
  ? Promise.all(Object.values(OE.config.fonts).map(f => document.fonts.load(f))).catch(() => null)
  : Promise.resolve()
).then(() => OE.app.init());
