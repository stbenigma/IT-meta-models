/*
 * app.js – Einstieg: Auswahl, gezeigtes Diagramm, alle Aktionen (Anlegen, Verschieben, Umhängen, Löschen,
 * Diagramme verwalten), Speichern mit Nachführen der Zeichenangaben, schreibgeschützte Kopie.
 * Menü, Ordner (externe Verweise), Tastatur, Ereignisse, Start: common/js/shell.js.
 *
 * Auswahl: selected = Schlüssel einer Entität oder Beziehung (Attribute werden in ihrer Entität bearbeitet;
 * wählt man ein Attribut, wird seine Entität gewählt und das Attribut aufgeklappt).
 * Datenfluss: Änderung (IM.model.mutate) → 'change' → Befunde neu → Seitenleiste, Diagramm, Inspector, Kopfzeile.
 */
window.IM = window.IM || {};

IM.ext = FY.extrefs.create({ model: IM.model, elementTypes: IM.config.elementTypes });

IM.app = (function () {
  const M = IM.model, DG = IM.dg, G = IM.geom;
  const SOURCE = document.documentElement.outerHTML; // für die schreibgeschützte Kopie (nur aus dist/ sinnvoll)
  const RO = window.IM_READONLY || null;
  let selectedKey = null, diaKey = null, highlightKey = null, openAttr = null;
  let findingsCache = [];

  /* ---------------- Auswahl ---------------- */
  const selected = () => selectedKey;
  const highlighted = () => highlightKey;
  const openAttribute = () => openAttr;
  function select(key, o) {
    let e = key && M.entry(key);
    openAttr = null;
    if (e && e.coll === 'Attributes') { openAttr = e.key; e = e.owner; }
    selectedKey = e && (e.coll === 'Entities' || e.coll === 'Relations') ? e.key : null;
    if (e && e.coll === 'Diagrams') { showDiagram(e.key); return; }
    if (e && e.coll === 'Categories') { IM.sidebar.setTab('cats'); }
    renderAll(false);
    if (selectedKey && o && o.center) setTimeout(() => IM.diagram.centerOn(selectedKey), 30);
  }
  /** Klick auf einen Befund oder Verweis: wählen und zeigen (ggf. in einem Diagramm, das die Entität enthält) */
  function pick(key) {
    const e = key && M.entry(key);
    if (!e) { select(null); return; }
    const ent = e.coll === 'Attributes' ? e.owner : e.coll === 'Relations' ? e.a : e.coll === 'Entities' ? e : null;
    const dia = diagram();
    if (ent && dia && !DG.inDiagram(dia.obj, ent)) {
      const other = M.list('Diagrams').find(d => DG.inDiagram(d.obj, ent));
      if (other) diaKey = other.key;
    }
    select(key, { center: true });
  }
  const highlight = key => { if (highlightKey !== key) { highlightKey = key; IM.diagram.render(); } };

  /* ---------------- Diagramm ---------------- */
  function diagram() {
    const list = M.list('Diagrams');
    return (diaKey && M.entry(diaKey)) || list[0] || null;
  }
  function showDiagram(key) { diaKey = key; IM.diagram.resetFit(); renderAll(false); }

  const findings = () => findingsCache;
  const openFindings = () => findingsCache.filter(f => !IM.checks.isAccepted(f));

  function renderAll(recheck) {
    if (recheck !== false) findingsCache = IM.checks.run();
    IM.sidebar.render();
    IM.diagram.render();
    IM.inspector.render();
    S.renderTop();
  }

  const S = FY.shell.create({
    config: IM.config, model: M, ext: () => IM.ext, example: () => IM.example, app: () => IM.app, fallbackName: 'informationmodel',
    fileHint: 'Datei (InformationModel)',
    overview: { label: 'Modell-Eigenschaften', run: () => select(null) },
    extraItems: () => [{ label: 'Schreibgeschützte Kopie (HTML) …', run: () => exportReadOnly(), disabled: !M.state.doc || RO || /<script[^>]+src=/.test(SOURCE) }],
    folderChoice: { title: 'Informationsmodell wählen', text: 'mehrere InformationModels' },
    keys: {
      selected: () => selectedKey,
      escape: () => select(null),
      remove: key => { if (!RO) removeElement(key); },
      focus: key => IM.diagram.centerOn(key)
    },
    mount: { side: () => IM.sidebar, canvas: () => IM.diagram, insp: () => IM.inspector },
    render: recheck => renderAll(recheck),
    setIo: io => { IM.io = io; wrapSave(io); },
    onLoad: () => { selectedKey = null; openAttr = null; diaKey = null; IM.diagram.resetFit(); },
    onChange: o => {
      if (o.renamed && selectedKey === o.renamed.from) selectedKey = o.renamed.to;
      if (o.renamed && diaKey === o.renamed.from) diaKey = o.renamed.to;
      if (o.created) { const c = M.entry(o.created); if (c && (c.coll === 'Entities' || c.coll === 'Relations')) selectedKey = c.key; if (c && c.coll === 'Attributes') openAttr = c.key; if (c && c.coll === 'Diagrams') diaKey = c.key; }
      if (selectedKey && !M.entry(selectedKey)) selectedKey = null;
      if (diaKey && !M.entry(diaKey)) diaKey = null;
    }
  });
  const { note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder } = S;
  const confirmList = FY.ui.confirmList;

  /* ---------------- Speichern: abgeleitete Zeichenangaben nachführen ---------------- */
  function syncAll() {
    if (!M.state.doc || !M.list('Diagrams').length) return;
    M.mutate(() => null, { sync: () => M.list('Diagrams').forEach(d => DG.sync(d)), synced: true });
  }
  function wrapSave(io) {
    const save = io.save, saveAs = io.saveAs;
    io.save = () => { if (M.state.dirty) syncAll(); return save(); };
    io.saveAs = c => { if (M.state.dirty) syncAll(); return saveAs(c); };
  }

  /* ---------------- Zeichnen: Änderung + Nachführen des Diagramms in einem Undo-Schritt ---------------- */
  function drawEdit(fn, extra) {
    const dia = diagram();
    if (!dia) return;
    const dObj = dia.obj;
    M.mutate(doc => fn(doc, dObj), Object.assign({ sync: () => { const d = M.list('Diagrams').find(x => x.obj === dObj); if (d) DG.sync(d); } }, extra || {}));
  }
  const nodeOf = (dObj, x, create) => DG.nodeMap(dObj).get(x.key) || (create ? DG.addNode(dObj, M.ref(x), null) : null);
  const edgeOf = (dObj, r) => DG.ensureEdge(dObj, r);
  const ins = (o, p, v, order) => M.insertOrdered(o, p, v, order);

  function createEntityAt(pos) {
    const dia = diagram();
    if (!dia || RO) return;
    const key = M.createEntity({}, dia, pos);
    select(key);
    setTimeout(() => { const n = document.querySelector('#insp .ed-name'); if (n) { n.focus(); n.select(); } }, 40);
  }

  function createRelation(aKey, bKey) {
    const a = M.entry(aKey), b = M.entry(bKey);
    if (!a || !b || !a.id || !b.id) return;
    let id = null;
    drawEdit(doc => { const o = M.relationObj(a, b); id = o.elementId; if (!Array.isArray(doc.Relations)) doc.Relations = []; doc.Relations.push(o); });
    if (id) { selectedKey = M.refOf('Relations', id); renderAll(false); setTimeout(() => { const v = document.querySelector('#insp .verb'); if (v) v.focus(); }, 40); }
  }

  /** Kasten abgelegt: Position setzen; anderer Supertyp → Vererbung ändern (mit Rückfrage, wenn eine bestehende wegfällt) */
  async function dropEntity(key, d, Lold) {
    const dia = diagram(), x = M.entry(key);
    if (!dia || !x) return;
    const par = Lold.parentOf(x);
    const into = d.into ? M.entry(d.into) : null;
    const place = () => {
      const dObj = dia.obj;
      const n = nodeOf(dObj, x, true);
      if (into) {
        const inn = DG.nodeMap(dObj).get(into.key);
        if (inn && inn.collapsed === true) { delete n.position; return; }
        const b = Lold.boxes.get(into.key);
        ins(n, 'position', { x: Math.max(0, Math.round(d.x - b.x)), y: Math.max(0, Math.round(d.y - b.y)) }, IM.config.nodeOrder);
        // automatisch platzierte Geschwister bleiben, wo sie sind
        for (const sib of Lold.kidsOf(into)) if (sib !== x && Lold.autoPlaced.has(sib.key) && Lold.boxes.get(sib.key)) {
          const sb = Lold.boxes.get(sib.key);
          ins(nodeOf(dObj, sib, true), 'position', { x: Math.round(sb.x - b.x), y: Math.round(sb.y - b.y) }, IM.config.nodeOrder);
        }
      } else ins(n, 'position', { x: Math.round(d.x), y: Math.round(d.y) }, IM.config.nodeOrder);
    };
    const syncOpt = { sync: () => { const dd = M.list('Diagrams').find(z => z.obj === dia.obj); if (dd) DG.sync(dd); } };
    if (into === par) { drawEdit(place); return; }
    if (!into && !par) { drawEdit(place); return; }
    if (into && M.supersAll(into).includes(x)) { noCycle(x, into); return; }
    const old = x.sup ? M.subRel(x, x.sup) : null;
    const have = into ? M.subRel(x, into) : null; // schon als Linie oder Rolle verbunden
    if (old || have) {
      const chg = have ? `Beziehung ${have.id} „${M.relLabel(have)}“: ${have.kind === 'role' ? 'Rolle wird Subtyp (Supertyp-Ende Pflicht)' : 'Subtyp'} im Kasten (inboxArc)`
        : into ? `Beziehung ${old.id}: Supertyp „${M.short(x.sup)}“ → „${M.short(into)}“` : null;
      const del = old && (have || !into) ? `Beziehung ${old.id} „${M.relLabel(old)}“` : null;
      const ok = await confirmList(into ? `„${M.short(x)}“ als Subtyp in „${M.short(into)}“ setzen?` : `„${M.short(x)}“ aus „${M.short(x.sup)}“ herausnehmen?`,
        into ? 'Rückgängig mit Ctrl+Z.' : 'Die Subtyp-Beziehung wird gelöscht. Soll sie bleiben und nur als Linie erscheinen: abbrechen, die Beziehung wählen (→ bei der Entität) und „im Kasten (inboxArc)“ ausschalten. Rückgängig mit Ctrl+Z.',
        [chg && { head: 'Wird geändert', tone: 'chg', items: [chg] }, del && { head: 'Wird gelöscht', tone: 'del', items: [del] }].filter(Boolean),
        into ? 'Ändern' : 'Herausnehmen', !into);
      if (!ok) { renderAll(false); return; }
    }
    M.setSupertype(key, into ? into.key : null, place, syncOpt);
  }

  /** Subtyp im Kasten des Supertyps zeichnen oder als eigenen Kasten mit Linie (Beziehung bleibt) */
  function setBoxed(relKey, on) {
    const r = M.entry(relKey);
    if (!r || !r.sub || !r.super) return;
    const key = r.sub.key;
    if (on && M.supersAll(r.super).includes(r.sub)) { noCycle(r.sub, r.super); return; }
    const dia = diagram(), L = dia && IM.diagram.layout();
    const place = () => {
      // im Kasten automatisch einreihen, ausserhalb absolut an der bisherigen Stelle
      const n = dia && DG.nodeMap(dia.obj).get(key);
      if (!n) return;
      if (on) delete n.position;
      else if (L && L.boxes.get(key)) { const b = L.boxes.get(key); ins(n, 'position', { x: Math.round(b.x), y: Math.round(b.y) }, IM.config.nodeOrder); }
    };
    if (on) M.setSupertype(key, r.super.key, place); else M.unbox(relKey, place);
  }
  const noCycle = (x, s) => { note('error', 'Zyklus', [`„${M.short(s)}“ erbt bereits von „${M.short(x)}“ und kann nicht ihr Supertyp werden.`]); renderAll(false); };

  function setRelEnd(relKey, end, toKey, anchor) {
    const r = M.entry(relKey);
    if (!r) return;
    const side = end === 'a' ? 'fwd' : 'bwd', point = end === 'a' ? 'startPoint' : 'endPoint';
    const to = toKey ? M.entry(toKey) : null;
    const changes = to && to !== M.endEnt(r, side);
    if (changes && r.sub) {
      if (r.sub.sup === r.super) { note('error', 'Subtyp im Kasten nicht umhängen', ['Kasten im Diagramm in den anderen ziehen.']); renderAll(false); return; }
      const sub = side === r.subSide ? to : r.sub, sup = side === r.subSide ? r.super : to;
      if (sub && sup && (sub === sup || M.supersAll(sup).includes(sub))) { noCycle(sub, sup); return; }
    }
    drawEdit((doc, dObj) => {
      if (changes) {
        const en = r.obj[side];
        en.entity = M.ref(to);
        delete en.arcNumber; delete en.inboxArc;
      }
      const e = edgeOf(dObj, r);
      if (changes) delete e.route;
      e[point].anchor = anchor ? G.toCompass(anchor) : { side: 'E', pos: 50, auto: true };
    });
  }
  /** Ende einer Beziehung an eine andere Entität hängen (Inspector) */
  const reattach = (relKey, side, entKey) => setRelEnd(relKey, side === 'fwd' ? 'a' : 'b', entKey, null);

  function setRoute(relKey, bends) {
    const r = M.entry(relKey);
    drawEdit((doc, dObj) => { const e = edgeOf(dObj, r); e.route = bends.map(p => ({ point: { x: Math.round(p.x), y: Math.round(p.y) }, lineType: 'solid' })); });
  }
  /** Linienführung: gerade (ohne route) oder rechtwinklig (route aus der automatischen Führung) */
  function setRouteMode(relKey, ortho) {
    const r = M.entry(relKey);
    const dia = diagram();
    if (!r || !dia) return;
    let corners = null;
    if (ortho) {
      const L = DG.layout(dia);
      const rg = DG.relGeoms(dia, L, { patch: (rr, lk) => rr === r ? Object.assign({}, lk, { ortho: true, bends: [] }) : lk }).find(x => x.r === r);
      if (!rg) return;
      corners = rg.g.loop ? null : rg.g.corners;
      if (corners && !corners.length) { const [p1, p2] = rg.g.stubs; corners = [{ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }]; }
      if (!corners) { note('error', 'Rekursive Beziehung', ['Wird als Kurve gezeichnet.']); return; }
    }
    drawEdit((doc, dObj) => {
      const e = edgeOf(dObj, r);
      if (ortho) e.route = corners.map(p => ({ point: { x: Math.round(p.x), y: Math.round(p.y) }, lineType: 'solid' }));
      else delete e.route;
    });
  }
  function resetEdge(relKey, what) {
    const r = M.entry(relKey);
    if (!r) return;
    if (what === 'route') { setRouteMode(relKey, true); return; }
    drawEdit((doc, dObj) => {
      const e = edgeOf(dObj, r);
      for (const p of ['startPoint', 'endPoint']) {
        if (what === 'anchors') e[p].anchor = { side: 'E', pos: 50, auto: true };
        if (what === 'labels') delete e[p].labelPos;
      }
    });
  }
  function setLabel(relKey, end, pos) {
    const r = M.entry(relKey);
    drawEdit((doc, dObj) => { ins(edgeOf(dObj, r)[end === 'a' ? 'startPoint' : 'endPoint'], 'labelPos', { x: Math.round(pos.x), y: Math.round(pos.y) }, IM.config.attachOrder); });
  }
  function setSize(key, size) {
    const x = M.entry(key);
    drawEdit((doc, dObj) => { ins(nodeOf(dObj, x, true), 'setSize', { w: Math.round(size.w), h: Math.round(size.h) }, IM.config.nodeOrder); });
  }
  function resetSize(key) {
    const x = M.entry(key);
    drawEdit((doc, dObj) => { const n = nodeOf(dObj, x, false); if (n) delete n.setSize; });
  }
  function toggleCollapsed(key) {
    const x = M.entry(key);
    if (RO) {
      // schreibgeschützt: nur die Ansicht ändern (nicht gespeichert)
      const n = diagram() && DG.nodeMap(diagram().obj).get(key);
      if (n) { if (n.collapsed) delete n.collapsed; else n.collapsed = true; M.reindex(); renderAll(false); }
      return;
    }
    drawEdit((doc, dObj) => { const n = nodeOf(dObj, x, true); if (n.collapsed === true) delete n.collapsed; else ins(n, 'collapsed', true, IM.config.nodeOrder); });
  }
  function setView(patch) {
    // Grössen in diesem Diagramm hängen von der Ansicht ab: Ansicht und size in einem Undo-Schritt
    drawEdit((doc, dObj) => {
      if (dObj.view && typeof dObj.view === 'object') Object.assign(dObj.view, patch);
      else ins(dObj, 'view', Object.assign(DG.view(dObj), patch), IM.config.propertyOrder);
    });
  }

  /* ---------------- Diagramme verwalten ---------------- */
  function newDiagram(kind, entKey) {
    const id = M.uniq('Diagrams');
    const n = M.list('Diagrams').filter(d => d.obj.scope === 'selection').length + 1;
    const x = entKey && M.entry(entKey);
    const obj = { elementId: id, name: kind === 'all' ? 'Gesamtmodell' : x ? `Ausschnitt um ${M.short(x)}` : `Ausschnitt ${n}`,
      diagramType: IM.config.diagram.diagramType, scope: kind === 'all' ? 'all' : 'selection', view: { attributes: 'all', examples: false }, nodes: [] };
    if (x) {
      const set = new Set([x, ...M.supersAll(x), ...x.subs, ...x.rels.map(z => z.otherEnt).filter(Boolean)]);
      const cur = diagram(), L = cur ? DG.layout(cur) : null;
      for (const y of set) {
        const n0 = { elementRef: M.ref(y), nodeType: IM.config.diagram.nodeType };
        const b = L && L.boxes.get(y.key);
        if (b) {
          const par = y.sup && set.has(y.sup) ? L.boxes.get(y.sup.key) : null;
          if (par || !(y.sup && set.has(y.sup))) n0.position = par ? { x: Math.round(b.x - par.x), y: Math.round(b.y - par.y) } : { x: Math.round(b.x), y: Math.round(b.y) };
        }
        obj.nodes.push(n0);
      }
    }
    M.mutate(doc => { if (!Array.isArray(doc.Diagrams)) M.insertOrdered(doc, 'Diagrams', []); doc.Diagrams.push(obj); },
      { created: M.refOf('Diagrams', id), sync: () => { const d = M.list('Diagrams').find(z => z.obj === obj); if (d) DG.sync(d); } });
    diaKey = M.refOf('Diagrams', id);
    IM.diagram.resetFit();
    renderAll(false);
  }
  function duplicateDiagram() {
    const dia = diagram();
    if (!dia) return;
    const id = M.uniq('Diagrams');
    const obj = FY.util.clone(dia.obj);
    obj.elementId = id;
    obj.name = (dia.obj.name || id) + ' (Kopie)';
    M.mutate(doc => { doc.Diagrams.push(obj); }, { created: M.refOf('Diagrams', id) });
    showDiagram(M.refOf('Diagrams', id));
  }
  function renameDiagram() {
    const dia = diagram();
    if (!dia) return;
    const v = window.prompt('Name des Diagramms', dia.obj.name || '');
    if (v && v.trim()) M.setProp(dia.key, 'name', v.trim());
  }
  async function removeDiagram() {
    const dia = diagram();
    if (!dia) return;
    const ok = await confirmList(`Diagramm „${M.short(dia)}“ löschen?`, 'Nur die Zeichnung wird gelöscht, keine Entitäten oder Beziehungen. Rückgängig mit Ctrl+Z.',
      [{ head: 'Wird gelöscht', tone: 'del', items: [`${(dia.obj.nodes || []).length} Knoten, ${(dia.obj.edges || []).length} Kanten`] }], 'Löschen', true);
    if (!ok) return;
    M.removeElements([dia.key]);
    diaKey = null;
    IM.diagram.resetFit();
    renderAll(false);
  }
  function resetDrawing() {
    drawEdit((doc, dObj) => {
      for (const e of Array.isArray(dObj.edges) ? dObj.edges : []) {
        delete e.route;
        for (const p of ['startPoint', 'endPoint']) if (e[p] && typeof e[p] === 'object') { e[p].anchor = { side: 'E', pos: 50, auto: true }; delete e[p].labelPos; }
      }
    });
  }
  function addToDiagram(entKey) {
    const dia = diagram(), x = M.entry(entKey);
    if (!dia || !x || DG.inDiagram(dia.obj, x)) return;
    const c = IM.diagram.center();
    drawEdit((doc, dObj) => {
      const par = x.sup && DG.inDiagram(dObj, x.sup);
      DG.addNode(dObj, M.ref(x), par ? null : { x: c.x - 90, y: c.y - 30 });
    });
    select(entKey, { center: true });
  }
  function removeFromDiagram(entKey) {
    const dia = diagram(), x = M.entry(entKey);
    if (!dia || !x || dia.obj.scope === 'all') return;
    const L = IM.diagram.layout();
    drawEdit((doc, dObj) => {
      const nm = DG.nodeMap(dObj);
      // verschachtelte Subtypen werden oberste Kästen an ihrer bisherigen Stelle
      for (const k of L ? L.kidsOf(x) : []) { const n = nm.get(k.key), b = L.boxes.get(k.key); if (n && b) n.position = { x: Math.round(b.x), y: Math.round(b.y) }; }
      dObj.nodes = dObj.nodes.filter(n => n !== nm.get(x.key));
      const rels = new Set(x.rels.map(z => z.rel.key));
      if (Array.isArray(dObj.edges)) { dObj.edges = dObj.edges.filter(e => !rels.has(DG.keyOfRef(e.elementRef))); if (!dObj.edges.length) delete dObj.edges; }
    });
    if (selectedKey === entKey) select(null);
  }

  /* ---------------- Löschen ---------------- */
  async function removeElement(key) {
    const e = M.entry(key);
    if (!e) return false;
    const plan = M.removePlan([key]);
    const others = [...plan.set].filter(x => x !== e);
    const cnt = coll => others.filter(x => x.coll === coll);
    const del = [];
    if (cnt('Attributes').length) del.push(`${cnt('Attributes').length} Attribut(e): ${cnt('Attributes').map(M.short).join(', ')}`);
    cnt('Relations').forEach(r => del.push(`Beziehung ${r.id}: ${M.relLabel(r)}`));
    const dn = plan.refs.filter(r => r.path[0] === 'Diagrams');
    if (dn.length) del.push(`${dn.length} Knoten/Kante(n) in Diagrammen`);
    plan.refs.filter(r => r.path.includes('keys')).forEach(r => del.push(`Schlüssel-Eintrag in „${r.from ? M.short(r.from) : '?'}“`));
    plan.refs.filter(r => r.prop === 'sourceElement').forEach(r => del.push(`Quellen-Verweis in „${r.from ? M.label(r.from) : 'Modell'}“`));
    const chg = plan.refs.filter(r => r.path[0] !== 'Diagrams' && !r.path.includes('keys') && r.prop !== 'sourceElement').map(r => `Verweis ${r.path.join('/')} wird entfernt`);
    const what = e.coll === 'Entities' ? `Entität „${M.short(e)}“` : e.coll === 'Relations' ? `Beziehung „${M.relLabel(e)}“` : `${IM.config.collections[e.coll].single} „${M.label(e)}“`;
    const ok = await confirmList(`${what} löschen?`, del.length || chg.length ? 'Was daran hängt, wird mit gelöscht. Rückgängig mit Ctrl+Z.' : 'Nichts weiter hängt daran.',
      [{ head: 'Wird mit gelöscht', tone: 'del', items: del }, { head: 'Wird geändert', tone: 'chg', items: chg }], 'Löschen', true);
    if (!ok) return false;
    M.removeElements([key]);
    if (selectedKey === key) selectedKey = null;
    renderAll(false);
    return true;
  }

  /* ---------------- Schreibgeschützte Kopie ---------------- */
  function exportReadOnly() {
    if (!M.state.doc) return;
    const payload = JSON.stringify({ fileName: M.state.fileName || 'model.json', data: M.state.doc, diagram: diaKey }).replace(/</g, '\\u003c');
    const html = '<!DOCTYPE html>\n' + SOURCE.replace('<head>', `<head>\n<script>window.IM_READONLY = ${payload};</script>`);
    const name = (M.state.fileName || 'model.json').replace(/\.json$/i, '') + ' (nur lesen).html';
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    note('ok', `„${name}“ heruntergeladen`, ['Öffnet das Modell ohne Bearbeitung: wählen, suchen, zoomen, ein-/ausklappen, drucken.']);
  }

  function init() {
    S.init();
    if (RO) {
      document.body.classList.add('ro');
      M.load(RO.data, RO.fileName, null);
      if (RO.diagram && M.entry(RO.diagram)) diaKey = RO.diagram;
      renderAll();
    }
  }

  return {
    init, select, selected, pick, highlight, highlighted, openAttribute, setOpenAttr: k => { openAttr = k; }, diagram, showDiagram, findings, openFindings, renderAll,
    note, confirmDiscard, confirmList, newModel, loadExample, chooseFolder, rescan, openFolder,
    createEntityAt, createRelation, dropEntity, setBoxed, setRelEnd, reattach, setRoute, setRouteMode, resetEdge, setLabel, setSize, resetSize,
    toggleCollapsed, setView, newDiagram, duplicateDiagram, renameDiagram, removeDiagram, resetDrawing, addToDiagram, removeFromDiagram,
    removeElement, syncAll, exportReadOnly, get readOnly() { return !!RO; }
  };
})();

/* Schrift vor dem ersten Layout laden, dann starten. */
FY.shell.start(IM.config, () => IM.app.init());
