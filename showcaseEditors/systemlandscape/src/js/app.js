/*
 * app.js – Einstieg: Auswahl, gezeigtes Diagramm (gespeichert, automatisch, Fokus), alle Aktionen (Anlegen,
 * Verschieben, Umhängen, Verbinden, Löschen, Diagramme verwalten), Speichern mit Nachführen der Zeichenangaben,
 * schreibgeschützte Kopie. Menü, Ordner, Tastatur, Ereignisse, Start: common/js/shell.js.
 *
 * Datenfluss: Änderung (SL.model.mutate) → 'change' → Befunde neu → Seitenleiste, Diagramm, Inspector, Kopfzeile.
 *
 * Gezeigtes Diagramm:
 *   gespeichert   Eintrag aus Diagrams[]
 *   automatisch   „Gesamtlandschaft (automatisch)“: alle Kategorien und Systeme, Anordnung berechnet, nicht im Dokument.
 *                 Erst eine Änderung an der Zeichnung (Kasten verschieben, Grösse, Linienführung) legt daraus ein
 *                 gespeichertes Diagramm an (ein Undo-Schritt). Start-Ansicht, wenn es kein Diagramm mit scope „all“ gibt.
 *   Fokus         gewählter Kasten mit allem, was ihn umhüllt, darin liegt oder damit verbunden ist; Anordnung berechnet.
 */
window.SL = window.SL || {};

SL.ext = FY.extrefs.create({ model: SL.model, elementTypes: SL.config.elementTypes });

SL.app = (function () {
  const M = SL.model, DG = SL.dg, S = SL.shapes, CFG = SL.config;
  const SOURCE = document.documentElement.outerHTML; // für die schreibgeschützte Kopie (nur aus dist/ sinnvoll)
  const RO = window.SL_READONLY || null;
  const VIRTUAL = 'virtual:all';
  const ins = M.insertOrdered;
  let selectedKey = null, highlightKey = null, findingsCache = [];
  let diaKey = null;                       // null = Vorgabe, '' = automatische Ansicht
  let focusKey = null, focusCache = null;
  const folded = { all: new Set(), focus: new Set() };   // eingeklappte Kästen der nicht gespeicherten Ansichten

  /* ---------------- Auswahl ---------------- */
  const selected = () => selectedKey;
  const highlighted = () => highlightKey;
  const selectable = e => M.isBox(e) || M.isLine(e);
  function select(key, o) {
    const e = key && M.entry(key);
    if (e && e.coll === 'Diagrams') { showDiagram(e.key); return; }
    selectedKey = selectable(e) ? e.key : null;
    renderAll(false);
    if (selectedKey && o && o.center) setTimeout(() => SL.diagram.centerOn(selectedKey), 30);
  }
  /** Klick auf Listeneintrag, Befund oder Verweis: wählen und zeigen (ggf. in einem Diagramm, das ihn enthält) */
  function pick(key) {
    const e = key && M.entry(key);
    if (!e) { select(null); return; }
    const need = M.isBox(e) ? [e] : e.coll === 'DataFlows' ? [e.a, e.b].filter(Boolean) : e.coll === M.REL ? [e.owner, e.target].filter(Boolean) : [];
    if (M.isBox(e) && SL.diagram.opts.focus) { focusOn(e.key); return; }
    if (need.length) {
      const has = d => need.every(x => DG.inDiagram(d.obj, x));
      if (SL.diagram.opts.focus && !has(diagram())) SL.diagram.opts.focus = false;
      if (!has(diagram())) { const other = M.list('Diagrams').find(has); diaKey = other ? other.key : ''; }
      // in der automatischen Ansicht aufklappen, was den Kasten verdeckt
      if (diagram().key === VIRTUAL) need.forEach(x => M.outer(x).forEach(y => folded.all.delete(y.key)));
    }
    select(key, { center: true });
  }
  const highlight = key => { if (highlightKey !== key) { highlightKey = key; SL.diagram.overlay(); } };

  /* ---------------- gezeigtes Diagramm ---------------- */
  const foldNodes = set => [...set].filter(k => M.entry(k)).map(k => ({ elementRef: k, collapsed: true }));
  const virtualDia = () => ({ key: VIRTUAL, coll: 'Diagrams', virtual: true, obj: { name: 'Gesamtlandschaft', scope: 'all', nodes: foldNodes(folded.all) } });
  /** Was zu x gehört: { set, core }; core = x und sein Inhalt, set = zusätzlich Umhüllendes und Verbundenes mit dessen Umhüllendem */
  function related(x) {
    const core = new Set([x, ...M.inner(x)]), set = new Set(core);
    const add = y => { set.add(y); M.outer(y).forEach(z => set.add(z)); };
    add(x);
    for (const ln of M.lines()) { if (core.has(ln.a)) add(ln.b); if (core.has(ln.b)) add(ln.a); }
    return { core, set };
  }
  function focusDia() {
    const x = M.entry(focusKey);
    if (!focusCache || focusCache.entries !== M.state.entries || focusCache.key !== focusKey) focusCache = Object.assign({ entries: M.state.entries, key: focusKey }, related(x));
    const nodes = [...focusCache.set].filter(y => y.id).map(y => (folded.focus.has(y.key) ? { elementRef: y.key, collapsed: true } : { elementRef: y.key }));
    return { key: 'focus:' + focusKey, coll: 'Diagrams', virtual: true, focus: true, focusKey, core: focusCache.core, obj: { name: `Fokus ${M.short(x)}`, scope: 'selection', nodes } };
  }
  function diagram() {
    if (!M.state.doc) return null;
    if (SL.diagram.opts.focus && M.isBox(M.entry(focusKey))) return focusDia();
    if (diaKey === '') return virtualDia();
    return (diaKey && M.entry(diaKey)) || M.list('Diagrams').find(d => d.obj.scope === 'all') || virtualDia();
  }
  /** key '' = automatische Gesamtansicht */
  function showDiagram(key) { diaKey = key === VIRTUAL ? '' : key; SL.diagram.opts.focus = false; SL.diagram.resetFit(); renderAll(false); }
  function focusOn(key) {
    const e = M.entry(key);
    if (!M.isBox(e)) return;
    if (focusKey !== key) folded.focus.clear();
    focusKey = key; selectedKey = key;
    SL.diagram.opts.focus = true;
    renderAll(false);
  }
  function setFocus(on) {
    const e = selectedKey && M.entry(selectedKey);
    if (on) {
      if (M.isBox(e)) { focusOn(e.key); return; }
      note('error', 'Kein Kästchen gewählt', ['Zuerst ein System oder eine Kategorie wählen, dann „Fokus“.']);
      renderAll(false); return;
    }
    SL.diagram.opts.focus = false;
    SL.diagram.resetFit();
    renderAll(false);
    if (selectedKey) setTimeout(() => SL.diagram.centerOn(selectedKey), 320);
  }

  const findings = () => findingsCache;
  function renderAll(recheck) {
    if (recheck !== false) findingsCache = SL.checks.run();
    SL.sidebar.render();
    SL.diagram.render();
    SL.inspector.render();
    shell.renderTop();
  }

  const shell = FY.shell.create({
    config: CFG, model: M, ext: () => SL.ext, example: () => SL.example, app: () => SL.app, fallbackName: 'systemlandscape',
    fileHint: 'Datei (SystemModel)',
    overview: { label: 'Modell-Eigenschaften', run: () => select(null) },
    extraItems: () => [{ label: 'Schreibgeschützte Kopie (HTML) …', run: () => exportReadOnly(), disabled: !M.state.doc || RO || /<script[^>]+src=/.test(SOURCE) }],
    folderChoice: { title: 'System-Landschaft wählen', text: 'mehrere SystemModels' },
    keys: {
      selected: () => selectedKey,
      escape: () => { if (selectedKey) select(null); else if (SL.diagram.opts.focus) setFocus(false); },
      remove: key => { if (!RO) removeElement(key); },
      focus: key => SL.diagram.centerOn(key)
    },
    mount: { side: () => SL.sidebar, canvas: () => SL.diagram, insp: () => SL.inspector },
    render: recheck => renderAll(recheck),
    setIo: io => { SL.io = io; wrapSave(io); },
    onLoad: () => { selectedKey = null; diaKey = null; focusKey = null; focusCache = null; SL.diagram.opts.focus = false; folded.all.clear(); folded.focus.clear(); SL.sidebar.reset(); SL.diagram.resetFit(); },
    onChange: o => {
      if (o.renamed) {
        const { from, to } = o.renamed, mv = k => (k === from ? to : k && k.startsWith(from + '/') ? to + k.slice(from.length) : k);
        selectedKey = mv(selectedKey); diaKey = diaKey && mv(diaKey); focusKey = mv(focusKey);
        for (const set of [folded.all, folded.focus]) if (set.delete(from)) set.add(to);
      }
      if (selectedKey && !M.entry(selectedKey)) selectedKey = null;
      if (diaKey && !M.entry(diaKey)) diaKey = null;
      if (SL.diagram.opts.focus && !M.entry(focusKey)) SL.diagram.opts.focus = false;
    }
  });
  const { note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder } = shell;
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

  /* ---------------- Änderung und Zeichnung in einem Undo-Schritt ---------------- */
  /**
   * change(doc)      Änderung am Modell (optional)
   * draw(dia, L)     Änderung an der Zeichnung des gezeigten, gespeicherten Diagramms (Index und Layout aktuell)
   * o.store          Zeichnung ist der Zweck: aus der automatischen Ansicht wird dabei ein gespeichertes Diagramm.
   *                  Ohne store wird draw in nicht gespeicherten Ansichten übersprungen.
   */
  function edit(change, draw, o) {
    const dia = diagram(), opt = o || {};
    if (RO || !dia || (dia.focus && !change)) return;
    const create = dia.key === VIRTUAL && !!opt.store;
    const obj = create ? { elementId: M.uniq('Diagrams'), name: 'Gesamtlandschaft', diagramType: CFG.diagram.diagramType, scope: 'all', nodes: foldNodes(folded.all) } : dia.obj;
    M.mutate(doc => { if (change) change(doc); }, Object.assign({ drawn: draw && !dia.virtual ? dia.obj : null }, { sync: doc => {
      if (!draw || (dia.virtual && !create)) return;
      if (create) { obj.nodes.forEach(n => { n.nodeType = nodeTypeOf(n.elementRef); }); M.pushTo(doc, 'Diagrams', obj); M.reindex(); }
      const d = M.list('Diagrams').find(x => x.obj === obj);
      DG.sync(d, { auto: create });
      draw(d, DG.layout(d));
      DG.sync(d);
    } }));
    if (create) {
      diaKey = M.refOf('Diagrams', obj.elementId);
      SL.diagram.keepFit(M.entry(diaKey));
      note('ok', 'Diagramm „Gesamtlandschaft“ angelegt', ['Die Anordnung wird ab jetzt im Modell gespeichert (Diagrams). Rückgängig: Ctrl+Z.']);
    }
    renderAll(false);
  }
  const nodeTypeOf = key => { const x = M.entry(key); return x && x.coll === 'Systems' ? S.type(x.type).nodeType : CFG.categoryNodeType; };
  const nodeOf = (d, x) => DG.nodeMap(d.obj).get(x.key) || DG.addNode(d.obj, x, null);
  /** Kasten x an die absolute Stelle p setzen (relativ zum umgebenden Kasten speichern) */
  function putAt(d, L, x, p) {
    const n = nodeOf(d, x), par = x.container && DG.inDiagram(d.obj, x.container) ? x.container : null;
    if (!par) { ins(n, 'position', { x: Math.round(p.x), y: Math.round(p.y) }, CFG.nodeOrder); return; }
    const b = L.boxes.get(par.key), pn = DG.nodeMap(d.obj).get(par.key);
    if (!b || (pn && pn.collapsed === true)) { delete n.position; return; }
    ins(n, 'position', { x: Math.max(0, Math.round(p.x - b.x)), y: Math.max(0, Math.round(p.y - b.y)) }, CFG.nodeOrder);
  }

  /* ---------------- Kästen ---------------- */
  /** Neues System (type) bzw. neue Kategorie im Kasten targetKey (null = oberste Ebene), Mitte an w (sonst eingereiht) */
  function createBox(coll, type, targetKey, w) {
    if (RO) return;
    const target = targetKey ? M.entry(targetKey) : null;
    const obj = M.newBox(coll, type, target), key = M.refOf(coll, obj.elementId), C = CFG.diagram;
    edit(doc => M.pushTo(doc, coll, obj), (d, L) => {
      const x = M.entry(key);
      if (w) putAt(d, L, x, { x: w.x - C.leafW / 2, y: w.y - C.leafH / 2 });
      else if (!target && d.obj.scope !== 'all') { const c = SL.diagram.center(); putAt(d, L, x, { x: c.x - C.leafW / 2, y: c.y - C.leafH / 2 }); }
      else nodeOf(d, x);
      DG.sync(d);
      DG.settle(d, x);
    });
    if (target) folded.all.delete(target.key);
    select(key);
    setTimeout(() => {
      if (!w) SL.diagram.centerOn(key);
      const n = document.querySelector('#insp .ed-name'); if (n) { n.focus(); n.select(); }
    }, 40);
  }

  /** Kasten abgelegt; d: { x, y, to: { target, change } | { deny } } */
  function dropBox(key, d) {
    const x = M.entry(key), dia = diagram();
    if (!x || !d.to || !dia) { renderAll(false); return; }
    if (d.to.deny) { note('error', 'Nicht möglich', [d.to.deny]); renderAll(false); return; }
    const { target, change } = d.to;
    // automatische Ansicht: anderer Kasten = nur das Modell ändern, die Anordnung bleibt automatisch
    edit(change ? () => M.assignContainer(x, target) : null, (dd, L) => {
      const y = M.entry(key);
      putAt(dd, L, y, d);
      if (change) DG.settle(dd, y); else if (y.container) DG.settle(dd, y.container);
    }, { store: !change });
  }

  function setSize(key, size) { edit(null, d => { ins(nodeOf(d, M.entry(key)), 'setSize', { w: Math.round(size.w), h: Math.round(size.h) }, CFG.nodeOrder); }, { store: true }); }
  function resetSize(key) { edit(null, d => { delete nodeOf(d, M.entry(key)).setSize; }); }
  function toggleCollapsed(key) {
    const dia = diagram(), x = M.entry(key);
    if (dia.virtual) { const set = dia.focus ? folded.focus : folded.all; if (!set.delete(key)) set.add(key); renderAll(false); return; }
    if (RO) { // schreibgeschützt: nur die Ansicht, nicht gespeichert
      const n = nodeOf(dia, x); if (n.collapsed) delete n.collapsed; else n.collapsed = true;
      renderAll(false); return;
    }
    edit(null, d => {
      const n = nodeOf(d, x);
      if (n.collapsed === true) { delete n.collapsed; DG.sync(d); DG.settle(d, x); } else ins(n, 'collapsed', true, CFG.nodeOrder);
    });
  }
  function collapseAll(on) {
    const dia = diagram();
    if (!dia) return;
    const parents = [...DG.layout(dia).members].filter(x => x.kids.some(k => DG.inDiagram(dia.obj, k)));
    if (dia.virtual) { const set = dia.focus ? folded.focus : folded.all; set.clear(); if (on) parents.forEach(x => set.add(x.key)); SL.diagram.resetFit(); renderAll(false); return; }
    const apply = d => parents.forEach(x => { const n = nodeOf(d, x); if (on) ins(n, 'collapsed', true, CFG.nodeOrder); else delete n.collapsed; });
    if (RO) { apply(dia); renderAll(false); } else edit(null, d => { apply(d); if (!on) { DG.sync(d); parents.forEach(x => DG.settle(d, x)); } });
  }

  /** systemType wechseln: Eigenschaften, die der neue Typ nicht kennt, fallen nach Rückfrage weg */
  async function changeType(key, type) {
    const x = M.entry(key);
    if (!x || x.type === type) return;
    const stop = why => { note('error', `Wechsel zu ${type} nicht möglich`, [why]); renderAll(false); };
    if (x.base || x.variants.length) return stop('variantOf verlangt auf beiden Seiten denselben systemType. Zuerst die Variante lösen.');
    const to = SL.fields.system(type), from = SL.fields.system(x.type);
    if (to.get('parent') && to.get('parent').required && !('parent' in x.obj)) return stop(`${type} verlangt ein übergeordnetes System (parent), ${x.type} „${M.short(x)}“ hat keines.`);
    const lost = Object.keys(x.obj).filter(k => from.has(k) && !to.has(k));
    if (lost.length) {
      const ok = await confirmList(`„${M.short(x)}“ zu ${type} machen?`, `${type} kennt nicht alle Eigenschaften von ${x.type}. Rückgängig mit Ctrl+Z.`,
        [{ head: 'Wird entfernt', tone: 'del', items: lost.map(k => `${k}: ${typeof x.obj[k] === 'string' ? x.obj[k] : JSON.stringify(x.obj[k])}`) }], 'Ändern', true);
      if (!ok) { renderAll(false); return; }
    }
    const cat = lost.includes('parent') && !('category' in x.obj) && x.parentSys ? M.eff(x.parentSys, 'category') : null;
    edit(() => { x.obj.systemType = type; lost.forEach(k => { delete x.obj[k]; }); if (cat) ins(x.obj, 'category', cat); },
      d => { const n = nodeOf(d, M.entry(key)); if (n.nodeType === S.type(x.type).nodeType || !n.nodeType) ins(n, 'nodeType', S.type(type).nodeType, CFG.nodeOrder); });
  }

  /* ---------------- Verbindungen ---------------- */
  /** Mögliche Verbindungen von a zu b: [{ kind, label, run }] */
  function connections(aKey, bKey) {
    const a = M.entry(aKey), b = M.entry(bKey);
    if (!a || !b || a === b || !a.id || !b.id) return [];
    const out = [{ kind: 'flow', label: `Datenfluss → ${M.short(b)}`, run: () => connect(aKey, bKey, 'flow') }];
    if (a.coll !== 'Systems' || b.coll !== 'Systems') return out;
    for (const t of SL.fields.relationTypes()) if (t !== 'runsOn' || ['Platform', 'Host'].includes(b.type)) out.push({ kind: t, label: `${S.line(t).text} ${M.short(b)}`, run: () => connect(aKey, bKey, t) });
    if (a.type === b.type && !a.base && !a.variants.length && !b.base) out.push({ kind: 'variant', label: `ist Variante von ${M.short(b)}`, run: () => connect(aKey, bKey, 'variant') });
    return out;
  }
  function connect(aKey, bKey, kind) {
    const a = M.entry(aKey), b = M.entry(bKey);
    let key = aKey;
    if (kind === 'flow') {
      const f = M.newFlow(a, b);
      key = M.refOf('DataFlows', f.elementId);
      edit(doc => M.pushTo(doc, 'DataFlows', f));
    } else if (kind === 'variant') edit(() => ins(a.obj, 'variantOf', M.ref(b)));
    else {
      key = `${a.key}/systemRelations/§${a.srels.length}`;
      edit(() => { if (!Array.isArray(a.obj.systemRelations)) ins(a.obj, 'systemRelations', []); key = `${a.key}/systemRelations/§${a.obj.systemRelations.length}`; a.obj.systemRelations.push({ relationType: kind, to: M.ref(b) }); });
    }
    select(key);
  }
  /** Linienende umhängen (toKey) und/oder Andockpunkt setzen (nur Datenflüsse) */
  function setLineEnd(lineKey, end, toKey, anchor) {
    const e = M.entry(lineKey), to = toKey ? M.entry(toKey) : null;
    if (!e) return;
    if (e.coll === M.REL) { if (to && end === 'b') edit(() => { e.obj.to = M.ref(to); }); else renderAll(false); return; }
    const old = end === 'a' ? e.a : e.b, change = to && to !== old, point = end === 'a' ? 'startPoint' : 'endPoint';
    if (change) {
      const dropProtocol = to.type === 'Interface' && 'protocol' in e.obj;
      edit(() => { e.obj[end === 'a' ? 'from' : 'to'] = M.ref(to); if (dropProtocol) delete e.obj.protocol; }, d => {
        const ed = DG.edgeMap(d.obj).get(lineKey);
        if (ed) { delete ed.route; if (ed[point]) ed[point].anchor = { side: 'E', pos: 50, auto: true }; }
      });
      if (dropProtocol) note('ok', 'protocol entfernt', [`Es gilt das Protokoll des Interface „${M.short(to)}“.`]);
    } else edit(null, d => { DG.ensureEdge(d.obj, M.entry(lineKey))[point].anchor = DG.G.toCompass(anchor); }, { store: true });
  }
  const routeOf = pts => pts.map(p => ({ point: { x: Math.round(p.x), y: Math.round(p.y) }, lineType: 'solid' }));
  function setRoute(lineKey, bends) { edit(null, d => { DG.ensureEdge(d.obj, M.entry(lineKey)).route = routeOf(bends); }, { store: true }); }
  /** Linienführung eines Datenflusses: gerade (ohne route) oder rechtwinklig (route aus der automatischen Führung) */
  function setRouteMode(lineKey, ortho) {
    edit(null, (d, L) => {
      const e = DG.ensureEdge(d.obj, M.entry(lineKey));
      if (!ortho) { delete e.route; return; }
      const it = DG.lineGeoms(d, L, { show: l => l.key === lineKey, patch: (z, lk) => Object.assign({}, lk, { ortho: true, bends: [] }) })[0];
      if (!it || !it.g.corners) return;
      const [p, q] = it.g.stubs;
      e.route = routeOf(it.g.corners.length ? it.g.corners : [{ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }]);
    }, { store: true });
  }
  function setLabel(lineKey, pos) { edit(null, d => { ins(DG.ensureEdge(d.obj, M.entry(lineKey)).startPoint, 'labelPos', { x: Math.round(pos.x), y: Math.round(pos.y) }, CFG.attachOrder); }, { store: true }); }
  /** Zeichenangaben eines Datenflusses verwerfen: Linie wieder automatisch */
  function resetEdge(lineKey) { edit(null, d => { const e = DG.edgeMap(d.obj).get(lineKey); if (e) { d.obj.edges.splice(d.obj.edges.indexOf(e), 1); if (!d.obj.edges.length) delete d.obj.edges; } }); }

  /* ---------------- Diagramme verwalten ---------------- */
  function newDiagram(kind, key) {
    const x = key && M.entry(key), id = M.uniq('Diagrams');
    const n = M.list('Diagrams').filter(d => d.obj.scope !== 'all').length + 1;
    const obj = { elementId: id, name: kind === 'all' ? 'Gesamtlandschaft' : x ? `Ausschnitt um ${M.short(x)}` : `Ausschnitt ${n}`, diagramType: CFG.diagram.diagramType, scope: kind === 'all' ? 'all' : 'selection', nodes: [] };
    if (x) for (const y of related(x).set) if (y.id) DG.addNode(obj, y, null);
    M.mutate(doc => M.pushTo(doc, 'Diagrams', obj), { sync: () => { const d = M.list('Diagrams').find(z => z.obj === obj); DG.sync(d, { auto: true }); } });
    showDiagram(M.refOf('Diagrams', id));
  }
  function duplicateDiagram() {
    const dia = diagram(), id = M.uniq('Diagrams');
    const obj = Object.assign(FY.util.clone(dia.obj), { elementId: id, name: (dia.obj.name || id) + ' (Kopie)' });
    M.mutate(doc => M.pushTo(doc, 'Diagrams', obj));
    showDiagram(M.refOf('Diagrams', id));
  }
  function renameDiagram() {
    const dia = diagram(), v = window.prompt('Name des Diagramms', dia.obj.name || '');
    if (v && v.trim()) M.setProp(dia.key, 'name', v.trim());
  }
  async function removeDiagram() {
    const dia = diagram();
    const ok = await confirmList(`Diagramm „${M.short(dia)}“ löschen?`, 'Nur die Zeichnung wird gelöscht, keine Systeme oder Datenflüsse. Rückgängig mit Ctrl+Z.',
      [{ head: 'Wird gelöscht', tone: 'del', items: [`${(dia.obj.nodes || []).length} Knoten, ${(dia.obj.edges || []).length} Kanten`] }], 'Löschen', true);
    if (!ok) return;
    M.removeElement(dia.key);
    showDiagram(null);
  }
  /** Alle Positionen und Mindestgrössen verwerfen und neu anordnen */
  function arrange() {
    edit(null, d => { (d.obj.nodes || []).forEach(n => { delete n.position; delete n.setSize; }); DG.sync(d, { auto: true }); });
    SL.diagram.resetFit(); renderAll(false);
  }
  function resetDrawing() { edit(null, d => { delete d.obj.edges; }); }
  function addToDiagram(key) {
    const dia = diagram(), x = M.entry(key);
    if (!dia || dia.virtual || !x || DG.inDiagram(dia.obj, x)) return;
    const c = SL.diagram.center(), C = CFG.diagram;
    edit(null, (d, L) => {
      // enthaltene Kästen, die schon da sind, behalten ihre Stelle
      const kept = x.kids.filter(k => L.boxes.has(k.key)).map(k => [k, L.boxes.get(k.key)]);
      const x0 = Math.min(...kept.map(([, b]) => b.x)), y0 = Math.min(...kept.map(([, b]) => b.y));
      DG.addNode(d.obj, x, null);
      const at = kept.length ? { x: x0 - C.pad, y: y0 - C.catHead - 6 } : x.container && DG.inDiagram(d.obj, x.container) ? null : { x: c.x - C.leafW / 2, y: c.y - C.leafH / 2 };
      if (at) putAt(d, L, x, at);
      kept.forEach(([k, b]) => { ins(nodeOf(d, k), 'position', { x: Math.round(b.x - at.x), y: Math.round(b.y - at.y) }, CFG.nodeOrder); });
      DG.sync(d); DG.settle(d, x);
    });
    select(key, { center: true });
  }
  function removeFromDiagram(key) {
    const dia = diagram(), x = M.entry(key);
    if (!dia || dia.virtual || !x || dia.obj.scope === 'all') return;
    selectedKey = null;
    edit(null, (d, L) => {
      const nm = DG.nodeMap(d.obj);
      // darin liegende Kästen bleiben an ihrer Stelle und werden oberste Kästen
      L.kidsOf(x).forEach(k => { const n = nm.get(k.key), b = L.boxes.get(k.key); if (n && b) n.position = { x: Math.round(b.x), y: Math.round(b.y) }; });
      d.obj.nodes = d.obj.nodes.filter(n => n !== nm.get(x.key));
      const gone = new Set(x.flows.map(f => f.flow.key)), em = DG.edgeMap(d.obj);
      if (Array.isArray(d.obj.edges)) { d.obj.edges = d.obj.edges.filter(e => ![...gone].some(k => em.get(k) === e)); if (!d.obj.edges.length) delete d.obj.edges; }
    });
  }

  /* ---------------- Löschen ---------------- */
  async function removeElement(key) {
    const e = M.entry(key);
    if (!e || e.coll === 'Diagrams') return false;
    const p = M.removePlan(e);
    const others = [...p.set].filter(x => x !== e);
    const what = e.coll === M.REL ? `Beziehung „${M.relLabel(e)}“` : `${e.coll === 'Systems' ? e.type : CFG.collections[e.coll].single} „${M.short(e)}“`;
    const del = others.map(x => x.coll === 'Systems' ? `${x.type} „${M.short(x)}“` : x.coll === M.REL ? `Beziehung: ${M.relLabel(x)}` : `Datenfluss „${M.short(x)}“ (${x.a ? M.short(x.a) : '?'} → ${x.b ? M.short(x.b) : '?'})`);
    const dn = p.refs.filter(r => r.path[0] === 'Diagrams').length;
    if (dn) del.push(`${dn} Knoten/Kante(n) in Diagrammen`);
    const chg = [
      ...p.moved.map(m => `„${M.short(m.e)}“ rückt in ${m.to ? `„${M.short(m.to)}“` : 'die oberste Ebene'}`),
      ...p.detached.map(v => `„${M.short(v)}“ ist keine Variante mehr und übernimmt die geerbten Eigenschaften`),
      ...p.refs.filter(r => r.path[0] !== 'Diagrams').map(r => `Verweis in „${r.from ? M.short(r.from) : 'Modell'}“ (${r.path.slice(2).join('/')}) entfällt`)
    ];
    if (del.length || chg.length) {
      const ok = await confirmList(`${what} löschen?`, 'Das hängt daran. Rückgängig mit Ctrl+Z.', [{ head: 'Wird mit gelöscht', tone: 'del', items: del }, { head: 'Wird geändert', tone: 'chg', items: chg }], 'Löschen', true);
      if (!ok) return false;
    }
    M.removeElement(key);
    if (selectedKey === key) selectedKey = null;
    if (focusKey === key) SL.diagram.opts.focus = false;
    renderAll(false);
    return true;
  }

  /* ---------------- Schreibgeschützte Kopie ---------------- */
  function exportReadOnly() {
    if (!M.state.doc) return;
    const payload = JSON.stringify({ fileName: M.state.fileName || 'model.json', data: M.state.doc, diagram: diaKey }).replace(/</g, '\\u003c');
    const html = '<!DOCTYPE html>\n' + SOURCE.replace('<head>', () => `<head>\n<script>window.SL_READONLY = ${payload};</script>`);
    const name = (M.state.fileName || 'model.json').replace(/\.json$/i, '') + ' (nur lesen).html';
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    note('ok', `„${name}“ heruntergeladen`, ['Öffnet das Modell ohne Bearbeitung: wählen, suchen, zoomen, ein-/ausklappen, Fokus, drucken.']);
  }

  function init() {
    shell.init();
    if (RO) {
      document.body.classList.add('ro');
      M.load(RO.data, RO.fileName, null);
      if (RO.diagram === '' || (RO.diagram && M.entry(RO.diagram))) diaKey = RO.diagram;
      renderAll();
    }
  }

  return {
    init, select, selected, pick, highlight, highlighted, diagram, showDiagram, focusOn, setFocus, findings, renderAll,
    note, confirmDiscard, newModel, loadExample, chooseFolder, rescan, openFolder,
    createBox, dropBox, setSize, resetSize, toggleCollapsed, collapseAll, changeType, connections, connect, setLineEnd, setRoute, setRouteMode, setLabel, resetEdge,
    newDiagram, duplicateDiagram, renameDiagram, removeDiagram, arrange, resetDrawing, addToDiagram, removeFromDiagram, removeElement, syncAll, exportReadOnly,
    get readOnly() { return !!RO; }
  };
})();

/* Schrift vor dem ersten Layout laden, dann starten. */
FY.shell.start(SL.config, () => SL.app.init());
