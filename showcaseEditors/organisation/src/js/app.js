/*
 * app.js – Einstieg: Auswahl, Anlegen/Löschen, Zusammenspiel der Teile.
 * Menü, Ordner (externe Verweise), Tastatur, Ereignisse und Start: common/js/shell.js (FY.shell).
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
    S.renderTop();
  }

  const S = FY.shell.create({
    config: OE.config, model: M, ext: () => OE.ext, example: () => OE.example, app: () => OE.app, fallbackName: 'organisation',
    overview: { label: 'Modell-Eigenschaften', run: () => select(null) },
    folderChoice: { title: 'Organisations-Datei wählen', text: 'mehrere OrganisationModels' },
    keys: { selected: () => selectedKey, escape: () => select(null), remove: key => removeElement(key), focus: key => OE.diagram.centerOn(key) },
    mount: { side: () => OE.sidebar, canvas: () => OE.diagram, insp: () => OE.inspector },
    render: recheck => renderAll(recheck), setIo: io => { OE.io = io; },
    onLoad: () => { selectedKey = null; OE.diagram.resetFit(); },
    onChange: o => {
      if (o.renamed && selectedKey === o.renamed.from) selectedKey = o.renamed.to;
      if (selectedKey && !M.entry(selectedKey)) selectedKey = null;
    }
  });
  const { note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder } = S;

  /* ---------------- Aktionen ---------------- */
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

  const init = () => S.init();

  return { init, select, selected, findings, note, confirmDiscard, newModel, loadExample, createElement, createRule, removeElement,
    chooseFolder, rescan, openFolder, renderAll };
})();

/* Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen. */
FY.shell.start(OE.config, () => OE.app.init());
