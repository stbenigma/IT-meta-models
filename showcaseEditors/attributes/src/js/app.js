/*
 * app.js – Einstieg: Auswahl, Umhängen, Anlegen/Löschen.
 * Menü, Ordner (externe Verweise), Tastatur, Ereignisse, Start und Rückfrage-Liste: common/js/shell.js, common/js/ui.js.
 *
 * Auswahl besteht aus zwei Teilen:
 *   entity    die Entität (bzw. Gruppen-Domäne, '#loose' = ohne Entität) in der Mitte; null = Übersicht
 *   selected  das gewählte Attribut (rechts im Detail); wählt man ein Attribut, wird seine Entität gezeigt
 *
 * Datenfluss: Modell ändert sich (AE.model.mutate) → 'change' → Befunde neu berechnen →
 * Seitenleiste, Diagramm (Layout neu), Inspector und Kopfzeile neu zeichnen.

 */
window.AE = window.AE || {};

AE.ext = FY.extrefs.create({ model: AE.model, elementTypes: AE.config.elementTypes });

AE.app = (function () {
  const M = AE.model;
  let selectedKey = null, entityKey = null;
  let findingsCache = [];

  /* ---------------- Auswahl ---------------- */
  const selected = () => selectedKey;
  const entity = () => entityKey;
  const ownerKeyOf = a => a.owner ? a.owner.key : '#loose';

  /** Attribut wählen; seine Entität erscheint in der Mitte. opts.center: Zeile mittig zeigen */
  function select(key, opts) {
    const e = key && M.entry(key);
    const before = entityKey;
    if (e && e.coll === 'Attributes') { selectedKey = key; entityKey = ownerKeyOf(e); }
    else selectedKey = null;
    renderAll(false);
    // neue Entität: das Diagramm passt sie ein; gleiche Entität: Zeile mittig zeigen
    if (selectedKey && opts && opts.center && before === entityKey) setTimeout(() => AE.diagram.centerOn(selectedKey), 30);
  }
  /** Entität in der Mitte zeigen (null = Übersicht); ein gewähltes Attribut einer anderen Entität wird abgewählt */
  function showEntity(key) {
    const e = key && M.entry(key);
    entityKey = e && (e.coll === 'Entities' || e.coll === 'Domains') ? key : null;
    if (selectedKey) { const a = M.entry(selectedKey); if (!a || ownerKeyOf(a) !== entityKey) selectedKey = null; }
    renderAll(false);
  }
  /** Klick im Diagramm, auf einen Verweis oder einen Befund */
  function pick(key) {
    if (AE.links.isLink(key)) return;   // verknüpftes Kästchen (Domäne/Source): Auswahl bleibt
    const e = key && M.entry(key);
    if (!e) { if (selectedKey) select(null); return; }
    if (e.coll === 'Attributes') select(key, { center: false });
    else if (e.coll === 'Entities' || e.coll === 'Domains') showEntity(key);
    else if (e.coll === 'Relations') { const t = M.resolve((e.obj.fwd || {}).entity); if (t) showEntity(t.key); }
  }
  const findings = () => findingsCache;

  function renderAll(recheck) {
    if (recheck !== false) findingsCache = AE.checks.run();
    AE.sidebar.render();
    AE.diagram.render();
    AE.inspector.render();
    S.renderTop();
  }

  const S = FY.shell.create({
    config: AE.config, model: M, ext: () => AE.ext, example: () => AE.example, app: () => AE.app, fallbackName: 'informationmodel',
    fileHint: 'Datei (InformationModel)',
    overview: { label: 'Übersicht der Datei', run: () => { selectedKey = null; showEntity(null); } },
    folderChoice: { title: 'Informationsmodell wählen', text: 'mehrere InformationModels' },
    report: { scope: hh => hh.path[0] === 'Attributes', what: 'aus Attributen', none: 'Attribute verweisen auf keine anderen Modelle.' },
    keys: { selected: () => selectedKey, escape: () => { if (selectedKey) select(null); else if (entityKey) showEntity(null); },
      remove: key => removeAttribute(key), focus: key => AE.diagram.centerOn(key) },
    mount: { side: () => AE.sidebar, canvas: () => AE.diagram, insp: () => AE.inspector },
    render: recheck => renderAll(recheck), setIo: io => { AE.io = io; },
    onLoad: () => { selectedKey = null; entityKey = null; AE.diagram.resetFit(); },
    onChange: o => {
      if (o.renamed && selectedKey === o.renamed.from) selectedKey = o.renamed.to;
      if (o.renamed && entityKey === o.renamed.from) entityKey = o.renamed.to;
      if (o.created) { const c = M.entry(o.created); if (c && c.coll === 'Attributes') { selectedKey = o.created; entityKey = ownerKeyOf(c); } }
      if (selectedKey && !M.entry(selectedKey)) selectedKey = null;
      // Entität folgt dem gewählten Attribut (z. B. nach Umhängen oder Undo eines Umhängens)
      if (selectedKey) entityKey = ownerKeyOf(M.entry(selectedKey));
      if (entityKey && entityKey !== '#loose' && !M.entry(entityKey)) entityKey = null;
      if (entityKey === '#loose' && !M.list('Attributes').some(a => !a.owner)) entityKey = null;
    }
  });
  const { note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder } = S;

  const confirmList = FY.ui.confirmList;

  /* ---------------- Aktionen ---------------- */
  /** Umhängen in eine andere Entität. Entitätsgebundene Verweise werden nur nach Bestätigung entfernt. */
  async function moveAttribute(attrKey, targetKey) {
    const plan = M.movePlan(attrKey, targetKey);
    if (!plan || plan.same) return false;
    const a = plan.a, nm = `„${M.label(a)}“`;
    const from = plan.from ? `„${M.label(plan.from)}“` : '(ohne Entität)', to = `„${M.label(plan.to)}“`;
    const del = plan.keys.map(k => `Schlüssel „${k.name}“ der Entität „${M.label(k.ent)}“: Eintrag ${a.id ? '#/Attributes/' + a.id : nm}` +
      (k.emptied ? ' – der Schlüssel hat danach keine Elemente mehr und wird gelöscht' : ` – bleibt mit ${k.rest.map(v => { const t = M.resolve(v); return t ? M.short(t) : v; }).join(', ')}`))
      .concat(plan.groupKey.map(d => `key der Gruppen-Domäne „${M.label(d)}“ (zeigt auf dieses Attribut)`));
    const chg = [`parent: ${from} → ${to}`].concat(plan.seq ? [`displaySeq: ${plan.seq.from} → ${plan.seq.to} (ans Ende von ${to})`] : []);
    const keep = plan.calcBy.map(t => `Berechnung von „${M.qualified(t)}“ verweist weiterhin auf ${nm}`)
      .concat(plan.calcFrom.map(t => `${nm} wird weiterhin aus „${M.qualified(t)}“ berechnet`))
      .concat(plan.clash ? [`In ${to} gibt es bereits ein Attribut ${nm} (${plan.clash.id}) – danach doppelter Name (Warnung)`] : []);
    const risky = del.length || plan.clash;
    if (risky) {
      const ok = await confirmList(`${nm} von ${from} nach ${to} umhängen?`,
        del.length ? `Folgende Verknüpfungen hängen an der Entität und werden entfernt (${del.length}). Rückgängig mit Ctrl+Z.` : null,
        [{ head: 'Wird entfernt', tone: 'del', items: del }, { head: 'Wird geändert', tone: 'chg', items: chg }, { head: 'Bleibt erhalten – bitte prüfen', tone: 'keep', items: keep }],
        del.length ? `Umhängen und ${del.length} entfernen` : 'Umhängen', !!del.length);
      if (!ok) { renderAll(false); return false; }
    }
    M.moveAttribute(plan);
    select(attrKey, { center: true });
    note('ok', `${nm} nach ${to} umgehängt`, [del.length ? `${del.length} entitätsgebundene Verknüpfung(en) entfernt.` : 'Keine entitätsgebundenen Verknüpfungen betroffen.', 'Rückgängig: Ctrl+Z'].concat(risky ? [] : keep));
    return true;
  }

  function createAttribute(ownerKey) {
    const k = ownerKey || (entityKey !== '#loose' ? entityKey : null);
    const x = k && M.entry(k);
    if (!x || !(x.coll === 'Entities' || x.coll === 'Domains')) { note('error', 'Erst eine Entität zeigen', ['Neue Attribute entstehen in der Entität, die in der Mitte gezeigt wird.']); return; }
    const key = M.createAttribute(x.key);
    select(key, { center: true });
    setTimeout(() => { const n = document.querySelector('.ed-name'); if (n && n.select) { n.focus(); n.select(); } }, 40);
  }

  async function removeAttribute(key) {
    const plan = M.removePlan(key);
    if (!plan) return false;
    const a = plan.a, nm = `„${M.qualified(a)}“`;
    const del = plan.keys.map(k => `Eintrag im Schlüssel „${k.name}“ der Entität „${M.label(k.ent)}“` + (k.emptied ? ' – Schlüssel wird danach leer und gelöscht' : ''))
      .concat(plan.calc.map(t => `Element in der Berechnung von „${M.qualified(t)}“`))
      .concat(plan.groupKey.map(d => `key der Gruppen-Domäne „${M.label(d)}“`))
      .concat(plan.derivs.map(t => `Quellen-Verweis (sourceRefs) in ${t ? '„' + M.label(t) + '“' : 'Modell'}`))
      .concat(plan.other.map(r => `Verweis ${r.from ? 'in „' + M.label(r.from) + '“' : 'im Modell'} (${r.path.join('/')})`));
    const ok = await confirmList(`Attribut ${nm} löschen?`, del.length ? 'Verweise auf das Attribut werden mit entfernt. Rückgängig mit Ctrl+Z.' : 'Nichts verweist auf das Attribut.',
      [{ head: 'Wird entfernt', tone: 'del', items: del }], 'Löschen', true);
    if (!ok) return false;
    const owner = a.owner ? a.owner.key : null;
    M.removeAttribute(key);
    selectedKey = null;
    showEntity(owner);
    return true;
  }

  const init = () => S.init();

  return { init, select, selected, entity, showEntity, pick, findings, note, confirmDiscard, confirmList, newModel, loadExample,
    moveAttribute, createAttribute, removeAttribute, chooseFolder, rescan, openFolder, renderAll };
})();

/* Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen. */
FY.shell.start(AE.config, () => AE.app.init());
