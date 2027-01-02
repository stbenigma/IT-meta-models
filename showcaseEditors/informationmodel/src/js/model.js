/*
 * model.js – das geladene InformationModel: Index, Beziehungen zwischen den Elementen, Anlegen und Löschen.
 *
 * Kern (Laden, Undo/Redo, Eigenschaften setzen, Umbenennen) kommt aus common/js/docmodel.js; das JSON wird
 * direkt bearbeitet, unbekannte Eigenschaften und die Reihenfolge der Eigenschaften bleiben erhalten.
 *
 * Abbildung des Informationsmodells (InformationModel-schema.json 0.9):
 *   Vererbung     = Beziehung, deren eines Ende „inherits: true“ trägt: die Entität an diesem Ende erbt von der anderen.
 *                   Was sie ist, folgt allein aus der Beziehung (r.kind, Regel in common/js/inherit.js):
 *     Subtyp        1:1, beide Enden Pflicht. Bei mehreren Subtypen liegt das Supertyp-Ende in einem Bogen (arcNumber);
 *                   ein einziger Subtyp braucht keinen Bogen, er ist zu nichts exklusiv.
 *     Rolle         1:1, erbendes Ende (Rolle) Pflicht, anderes Ende optional (mit oder ohne Bogen).
 *     offen         alles andere mit inherits – M.inheritIssue(r) nennt den Grund.
 *                   Mit inboxArc am Supertyp-Ende steckt der Subtyp im Diagramm im Kasten des Supertyps (Barker).
 *   Bogen (arc)   = Beziehungsenden an derselben Entität mit gleicher arcNumber (exklusives Oder).
 *                   inboxArc markiert die Hauptgruppe der Subtypen – sie wird als Kasten-im-Kasten gezeichnet, nicht als Bogen.
 *   Kardinalität  = wie in der Beispieldatei: cardinality „M“ an einem Ende heisst „viele Instanzen der Entität an
 *                   diesem Ende je Instanz am anderen Ende“ (Krähenfuss an diesem Ende). mandatory an einem Ende heisst
 *                   „jede Instanz dieser Entität muss die Beziehung haben“ (durchgezogene Hälfte an diesem Ende).
 *                   Gelesen: „Jede(r) <dieses Ende> <assocText> <Quantor(mandatory hier, cardinality dort)> <anderes Ende>“.
 *
 * Beziehungen nach jedem Reindex (nur lokale, auflösbare Verweise):
 *   Entität    x.attrs (eigene, nach displaySeq), x.category, x.rels [{rel, side, me, other, otherEnt}],
 *              x.supers / x.subs (über inherits, jede Art), x.inh {subOf, superOf, roleOf, hasRoles, openOf, openSubs}:
 *              [{ent, rel}] nach r.kind, x.sup (Supertyp, in dem x gezeichnet wird – nur über inboxArc; zyklenfest), x.kids,
 *              x.keyAttrs (Set der Attribute in keys)
 *   Attribut   a.owner, a.dom
 *   Beziehung  r.a / r.b (Entitäten an fwd / bwd), r.sub / r.super (bei inherits), r.subSide, r.kind ('sub' | 'role' | 'open' | null)
 *   Kategorie  c.parent
 */
window.IM = window.IM || {};

IM.model = (function () {
  const cfg = IM.config;

  function link(M) {
    const ents = M.list('Entities'), atts = M.list('Attributes'), cats = M.list('Categories');
    for (const x of ents) Object.assign(x, { attrs: [], category: null, rels: [], supers: [], boxSupers: [], subs: [], sup: null, kids: [], keyAttrs: new Set() });
    for (const c of cats) { const p = M.resolve(c.obj.parent); c.parent = p && p.coll === 'Categories' && p !== c ? p : null; }
    for (const x of ents) { const c = M.resolve(x.obj.category); x.category = c && c.coll === 'Categories' ? c : null; }
    for (const a of atts) {
      a.owner = null; a.dom = null;
      const p = M.resolve(a.obj.parent);
      if (p && p.coll === 'Entities') { a.owner = p; p.attrs.push(a); }
      const d = M.resolve(a.obj.domain);
      if (d && d.coll === 'Domains') a.dom = d;
    }
    for (const x of ents) {
      x.attrs.sort(bySeq);
      for (const k of Array.isArray(x.obj.keys) ? x.obj.keys : []) for (const r of (k && Array.isArray(k.elements) ? k.elements : [])) {
        const t = M.resolve(r); if (t && t.coll === 'Attributes') x.keyAttrs.add(t);
      }
    }
    for (const r of M.list('Relations')) {
      const o = r.obj;
      const ent = en => { const t = en && typeof en === 'object' && M.resolve(en.entity); return t && t.coll === 'Entities' ? t : null; };
      r.a = ent(o.fwd); r.b = ent(o.bwd);
      FY.inherit.ends(r, r.a, r.b);
      for (const side of ['fwd', 'bwd']) {
        const me = side === 'fwd' ? r.a : r.b;
        if (me) me.rels.push({ rel: r, side, me: o[side] || {}, other: o[side === 'fwd' ? 'bwd' : 'fwd'] || {}, otherEnt: side === 'fwd' ? r.b : r.a });
      }
      if (r.sub && r.super && r.sub !== r.super) {
        if (!r.sub.supers.includes(r.super)) r.sub.supers.push(r.super);
        // Kasten im Kasten nur für die Hauptgruppe: inboxArc: true am Supertyp-Ende
        const supEnd = o[r.subSide === 'fwd' ? 'bwd' : 'fwd'];
        if (supEnd && supEnd.inboxArc === true && !r.sub.boxSupers.includes(r.super)) r.sub.boxSupers.push(r.super);
        if (!r.super.subs.includes(r.sub)) r.super.subs.push(r.sub);
      }
    }
    // Art der Vererbung: erst alle Beziehungen verknüpfen, dann entscheiden (ein einziger Subtyp braucht keinen Bogen)
    FY.inherit.classify(M.list('Relations'), ents);
    // Supertyp zum Zeichnen (Kasten im Kasten): der erste mit inboxArc am Supertyp-Ende, solange kein Zyklus entsteht.
    // Vererbungen ohne inboxArc bleiben eigene Kästen mit Verbindungslinie.
    for (const x of ents) {
      for (const s of x.boxSupers) {
        let cur = s, cyc = false;
        for (let i = 0; cur && i <= ents.length; i++) { if (cur === x) { cyc = true; break; } cur = cur.sup; }
        if (!cyc) { x.sup = s; break; }
      }
    }
    // zweiter Durchlauf: Zyklen über später gesetzte sup ausschliessen
    for (const x of ents) {
      const seen = new Set([x]);
      let cur = x.sup;
      while (cur) { if (seen.has(cur)) { x.sup = null; break; } seen.add(cur); cur = cur.sup; }
    }
    for (const x of ents) if (x.sup) x.sup.kids.push(x);
  }

  /** Supertyp-Enden aller (möglichen) Subtyp-Beziehungen von sup: [{rel, side, me, …}] */
  const subEnds = sup => sup.rels.filter(z => z.rel.super === sup && FY.inherit.isFull(z.rel));

  /** Reihenfolge der Attribute: displaySeq aufsteigend, ohne displaySeq dahinter in Dateireihenfolge */
  function bySeq(a, b) {
    const sa = Number.isInteger(a.obj.displaySeq) ? a.obj.displaySeq : Infinity;
    const sb = Number.isInteger(b.obj.displaySeq) ? b.obj.displaySeq : Infinity;
    return sa !== sb ? (sa < sb ? -1 : 1) : a.pos - b.pos;
  }

  const M = FY.docmodel.create({
    collections: cfg.collections,
    propertyOrder: cfg.propertyOrder,
    noRefKeys: ['shortDescr', 'formulae', 'defaultValue', 'synonyms', 'assocText', 'diagramType', 'nodeType', 'nodeTypeDefault', 'lineType', 'lineEndType', cfg.acceptedProp],
    link,
    newModel: () => ({
      $schema: 'InformationModel-schema.json',
      elementId: 'NewInformationModel',
      name: 'Neues Informationsmodell',
      modelType: cfg.modelType,
      version: '0.1',
      status: 'working',
      Entities: [],
      Attributes: [],
      Relations: [],
      Diagrams: [{ elementId: 'D1', name: 'Gesamtmodell', diagramType: cfg.diagram.diagramType, scope: 'all', view: { attributes: 'all', examples: false }, nodes: [] }]
    })
  });

  /* Bleibt in einem Bogen nach einer Änderung nur noch eine Vererbung übrig, entfällt der Bogen: sie ist zu nichts mehr
   * exklusiv. Bögen, die schon vorher nur ein Ende hatten, bleiben unangetastet (Befund). */
  function arcEnds(doc) {
    const m = new Map();
    for (const r of doc && Array.isArray(doc.Relations) ? doc.Relations : []) for (const [side, os] of [['fwd', 'bwd'], ['bwd', 'fwd']]) {
      const me = r && r[side];
      if (!me || !Number.isInteger(me.arcNumber)) continue;
      const k = me.entity + '|' + me.arcNumber;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push({ me, other: r[os] || {} });
    }
    return m;
  }
  function dropLoneArcs(doc, before) {
    if (!before.size) return;
    for (const [k, ends] of arcEnds(doc))
      if (ends.length === 1 && ends[0].other.inherits === true && (before.get(k) || []).length > 1) delete ends[0].me.arcNumber;
  }

  /* Gespeicherte Verb-Positionen (labelPos) wandern im selben Undo-Schritt mit, wenn sich die automatische Lage ändert. */
  const rawMutate = M.mutate;
  M.mutate = (fn, opts) => rawMutate(doc => {
    const snap = IM.dg && doc && Array.isArray(doc.Diagrams) && doc.Diagrams.length ? IM.dg.labelSnapshot() : null;
    const arcs0 = arcEnds(doc);
    const res = fn(doc);
    dropLoneArcs(doc, arcs0);
    if (snap && snap.size) { M.reindex(); IM.dg.followLabels(snap); }
    if (opts && opts.sync) { M.reindex(); opts.sync(); }
    return res;
  }, opts);

  M.bySeq = bySeq;
  /** Warum eine Vererbung weder Subtyp noch Rolle ist (Text), sonst null */
  M.inheritIssue = r => r.kindIssue;
  M.short = e => (e && (e.obj.name || e.id)) || '(ohne Namen)';
  M.sortByName = (a, b) => cfg.collator.compare(M.short(a), M.short(b)) || cfg.collator.compare(a.id || '', b.id || '');
  M.qualified = a => (a.owner ? M.short(a.owner) + '.' : '') + M.short(a);
  M.ref = e => M.refOf(e.coll, e.id);
  M.end = (r, side) => (r.obj[side] && typeof r.obj[side] === 'object' ? r.obj[side] : {});
  M.otherSide = side => side === 'fwd' ? 'bwd' : 'fwd';
  M.endEnt = (r, side) => side === 'fwd' ? r.a : r.b;
  /** „Autor schrieb Manuskript“ */
  M.relLabel = r => {
    const a = r.a ? M.short(r.a) : '?', b = r.b ? M.short(r.b) : '?';
    const v = M.end(r, 'fwd').assocText;
    return r.sub ? `${M.short(r.sub)} ⊂ ${M.short(r.super)}` : `${a} ${v || '–'} ${b}`;
  };
  M.label = e => !e ? '(ohne Namen)' : e.coll === 'Relations' ? M.relLabel(e) : e.coll === 'Attributes' ? M.qualified(e) : (e.obj.name || e.id || '(ohne Namen)');

  /** Quantor-Schlüssel einer Leserichtung: dieses Ende Pflicht?, anderes Ende „M“? */
  M.quant = (me, other) => { const m = me.mandatory === true, n = other.cardinality === 'M'; return m ? (n ? '1n' : '1') : (n ? '0n' : '01'); };
  M.quantParse = q => ({ mandatory: q === '1' || q === '1n', many: q === '1n' || q === '0n' });

  /** Kategorie-Farbe: eigene oder die der nächsten Oberkategorie */
  M.catColor = c => {
    for (let x = c, i = 0; x && i < 20; x = x.parent, i++) {
      for (const p of Array.isArray(x.obj.additionalProps) ? x.obj.additionalProps : []) if (p && typeof p[cfg.colorProp] === 'string') {
        const v = p[cfg.colorProp].trim();
        if (/^#?[0-9a-f]{6}$/i.test(v)) return v.startsWith('#') ? v : '#' + v;
      }
    }
    return null;
  };
  M.entityCats = () => M.list('Categories').filter(c => c.obj.categoryType === 'Entity');

  /** Alle Subtypen (rekursiv, zyklenfest) über die Zeichen-Hierarchie (sup/kids) */
  M.nestedAll = x => { const out = [], seen = new Set([x]); const v = y => y.kids.forEach(k => { if (!seen.has(k)) { seen.add(k); out.push(k); v(k); } }); v(x); return out; };
  /** x ist über die Vererbungen (mit oder ohne inboxArc) sein eigener Supertyp */
  M.inSuperCycle = x => x.supers.some(s => s === x || M.supersAll(s).includes(x));
  M.supersAll = x => { const out = [], seen = new Set([x]); const v = y => y.supers.forEach(s => { if (!seen.has(s)) { seen.add(s); out.push(s); v(s); } }); v(x); return out; };
  /** Geerbte Attribute: [{from, attrs}] */
  M.inherited = x => M.supersAll(x).map(s => ({ from: s, attrs: s.attrs }));
  /** Beziehungen ohne Vererbung, an denen x hängt */
  M.plainRels = x => x.rels.filter(z => !z.rel.sub);
  /** Subtyp-Beziehung zwischen sub und sup */
  M.subRel = (sub, sup) => M.list('Relations').find(r => r.sub === sub && r.super === sup) || null;

  /** Bögen an einer Entität: [{no, ends: [{rel, side}]}] ; ohne die Hauptgruppe (inboxArc), ausser mit all */
  M.arcsAt = (x, all) => {
    const m = new Map();
    for (const z of x.rels) {
      const n = z.me.arcNumber;
      if (!Number.isInteger(n) || (!all && z.me.inboxArc === true)) continue;
      if (!m.has(n)) m.set(n, []);
      m.get(n).push({ rel: z.rel, side: z.side });
    }
    return [...m.entries()].sort((p, q) => p[0] - q[0]).map(([no, ends]) => ({ no, ends }));
  };
  M.nextArcNo = x => Math.max(0, ...x.rels.map(z => Number.isInteger(z.me.arcNumber) ? z.me.arcNumber : 0)) + 1;

  /* ---------------- Anlegen ---------------- */
  const insert = (o, prop, val, order) => {
    if (prop in o) { o[prop] = val; return; }
    const ord = order || cfg.propertyOrder;
    const idx = ord.indexOf(prop);
    const keys = Object.keys(o);
    let after = null;
    for (const k of keys) { const i = ord.indexOf(k); if (i >= 0 && i < idx) after = k; }
    const copy = {};
    if (after === null) copy[prop] = val;
    for (const k of keys) { copy[k] = o[k]; if (k === after) copy[prop] = val; }
    for (const k of keys) delete o[k];
    Object.assign(o, copy);
  };
  M.insertOrdered = insert;

  const uniq = (coll, extra) => {
    const ids = new Set(M.list(coll).map(e => e.id).concat(extra || []));
    let n = M.list(coll).length + 1;
    let id = cfg.collections[coll].idPrefix + n;
    while (ids.has(id)) id = cfg.collections[coll].idPrefix + (++n);
    return id;
  };
  M.uniq = uniq;

  /** Neue Entität, optional mit Knoten im Diagramm dia (Eintrag) an pos. Ein Undo-Schritt. */
  M.createEntity = function (init, dia, pos) {
    const id = uniq('Entities');
    const obj = Object.assign({ elementId: id, name: cfg.collections.Entities.newName }, init || {});
    M.mutate(doc => {
      if (!Array.isArray(doc.Entities)) doc.Entities = [];
      doc.Entities.push(obj);
      if (dia && pos) IM.dg.addNode(dia.obj, M.refOf('Entities', id), { x: Math.round(pos.x), y: Math.round(pos.y) });
    }, { created: M.refOf('Entities', id) });
    return M.refOf('Entities', id);
  };

  /** Neues Attribut in einer Entität (displaySeq ans Ende, falls die Entität displaySeq verwendet). */
  M.createAttribute = function (entKey, init) {
    const x = M.entry(entKey);
    const o = Object.assign({}, init || {});
    if (x && x.id) o.parent = M.refOf('Entities', x.id);
    const seqs = x ? x.attrs.filter(a => Number.isInteger(a.obj.displaySeq)).map(a => a.obj.displaySeq) : [];
    if (seqs.length && o.displaySeq === undefined) o.displaySeq = Math.max(...seqs) + 1;
    return M.create('Attributes', o);
  };

  function newEnd(ent, extra) {
    const o = {};
    for (const k of cfg.endOrder) if (k === 'entity') o.entity = M.ref(ent); else if (extra && k in extra) o[k] = extra[k];
    return o;
  }
  /** Objekt einer neuen Beziehung a → b (Vorgaben aus config.newRelation), noch nicht im Dokument. */
  M.relationObj = function (a, b, extraIds) {
    const nr = cfg.newRelation;
    return { elementId: uniq('Relations', extraIds), fwd: newEnd(a, Object.assign({ assocText: null }, nr.fwd)), bwd: newEnd(b, Object.assign({ assocText: null }, nr.bwd)) };
  };
  /** Neue Beziehung a → b als eigener Undo-Schritt. Gibt den Schlüssel zurück. */
  M.createRelation = function (aKey, bKey) {
    const a = M.entry(aKey), b = M.entry(bKey);
    if (!a || !b || !a.id || !b.id) return null;
    const obj = M.relationObj(a, b);
    M.mutate(doc => { if (!Array.isArray(doc.Relations)) doc.Relations = []; doc.Relations.push(obj); }, { created: M.refOf('Relations', obj.elementId) });
    return M.refOf('Relations', obj.elementId);
  };

  /**
   * Supertyp-Ende en der Beziehung rel in die Hauptgruppe (Kasten) von sup aufnehmen (innerhalb eines mutate).
   * Ohne weitere Subtypen kein Bogen. Sonst: Bogen der Hauptgruppe, sonst ein vorhandener Subtyp-Bogen, sonst ein neuer,
   * der die bisherigen Subtypen ohne Bogen mit aufnimmt.
   */
  function joinBox(sup, rel, en) {
    const others = subEnds(sup).filter(z => z.rel !== rel);
    const boxed = others.filter(z => z.me.inboxArc === true);
    const has = z => Number.isInteger(z.me.arcNumber);
    const shared = Number.isInteger(en.arcNumber) && sup.rels.some(z => z.me !== en && z.me.arcNumber === en.arcNumber);
    const ref = boxed.find(has) || (shared ? null : others.find(has));
    const no = ref ? ref.me.arcNumber : shared ? en.arcNumber : others.length ? M.nextArcNo(sup) : null;
    const set = e => M.insertOrdered(e, 'arcNumber', no, cfg.endOrder);
    if (no === null) delete en.arcNumber; else set(en);
    if (no !== null) for (const z of ref || shared ? boxed : others) if (!has(z)) set(z.me);
    M.insertOrdered(en, 'inboxArc', true, cfg.endOrder);
  }
  /** Bestehende Vererbung zum Subtyp im Kasten von sup machen (innerhalb eines mutate) */
  function boxRel(r, sup) {
    const s = r.obj[r.subSide], u = r.obj[M.otherSide(r.subSide)];
    for (const en of [s, u]) { en.cardinality = '1'; en.mandatory = true; }
    joinBox(sup, r, u);
  }
  /** Subtyp-Beziehung im Dokument anlegen (innerhalb eines mutate) */
  function addSubRel(doc, sub, sup) {
    const supEnd = newEnd(sup, { assocText: cfg.subtypeTexts.sup, cardinality: '1', mandatory: true });
    joinBox(sup, null, supEnd);
    if (!Array.isArray(doc.Relations)) doc.Relations = [];
    doc.Relations.push({ elementId: uniq('Relations'),
      fwd: newEnd(sub, { assocText: cfg.subtypeTexts.sub, cardinality: '1', mandatory: true, inherits: true }), bwd: supEnd });
  }

  /**
   * Kasten im Kasten ändern: sub in den Kasten von sup setzen bzw. (supKey null) herausnehmen. Ausgelöst durch Ziehen im
   * Diagramm. Gibt es schon eine Vererbung sub → sup (Linie, Rolle), wird sie verwendet statt einer zweiten angelegt.
   * place(docDiagramObj) setzt danach die Knotenposition (im selben Undo-Schritt).
   */
  M.setSupertype = function (subKey, supKey, place, opts) {
    const x = M.entry(subKey), s = supKey ? M.entry(supKey) : null;
    if (!x || (s && (s === x || M.nestedAll(x).includes(s)))) return false;
    const old = x.sup ? M.subRel(x, x.sup) : null;
    const have = s ? M.subRel(x, s) : null;
    M.mutate(doc => {
      const drop = r => { doc.Relations.splice(doc.Relations.indexOf(r.obj), 1); IM.dg.dropEdges(doc, [M.ref(r)]); };
      if (have) {
        boxRel(have, s);
        if (old && old !== have) drop(old);
      } else if (old && s) {
        // vorhandene Beziehung umhängen (Texte bleiben, Bogen des neuen Supertyps)
        const u = old.obj[M.otherSide(old.subSide)];
        u.entity = M.ref(s);
        delete u.arcNumber;
        boxRel(old, s);
      } else if (old) drop(old);
      else if (s) addSubRel(doc, x, s);
      if (place) place(doc);
    }, Object.assign({ supertype: subKey }, opts || {}));
    return true;
  };
  /** Subtyp bleibt Subtyp, steht aber nicht mehr im Kasten (eigener Kasten mit Linie) */
  M.unbox = function (relKey, place) {
    const r = M.entry(relKey);
    if (r && r.sub) M.mutate(doc => { delete r.obj[M.otherSide(r.subSide)].inboxArc; if (place) place(doc); }, { supertype: r.sub.key });
  };

  /* ---------------- Löschen ---------------- */
  /**
   * Was beim Löschen einer Entität mitgeht: eigene Attribute, Beziehungen (auch Subtyp-Beziehungen), Knoten und
   * Kanten in Diagrammen, Schlüssel-Einträge anderer Entitäten, die auf ihre Attribute oder Beziehungen zeigen.
   */
  M.removePlan = function (keys) {
    const set = new Set();
    for (const k of keys) {
      const e = M.entry(k);
      if (!e) continue;
      set.add(e);
      if (e.coll === 'Entities') {
        e.attrs.forEach(a => set.add(a));
        e.rels.forEach(z => set.add(z.rel));
      }
    }
    const refs = [];
    for (const e of set) if (!e.duplicate && e.id) for (const r of M.referencesTo(e.key)) if (!set.has(r.from)) refs.push(Object.assign(r, { target: e }));
    return { set, refs };
  };
  /** Elemente samt allem, was daran hängt, löschen (ein Undo-Schritt). */
  M.removeElements = function (keys) {
    const plan = M.removePlan(keys);
    if (!plan.set.size) return null;
    M.mutate(doc => {
      const drop = new Set();     // Knoten/Kanten, Quellen-Verweise
      const lists = new Map();
      for (const r of plan.refs) {
        if (Array.isArray(r.holder)) { if (!lists.has(r.holder)) lists.set(r.holder, new Set()); lists.get(r.holder).add(r.prop); }
        else if (r.prop === 'elementRef' || r.prop === 'sourceElement') drop.add(r.holder);
        else delete r.holder[r.prop];
      }
      for (const [arr, idx] of lists) [...idx].sort((a, b) => b - a).forEach(i => arr.splice(i, 1));
      for (const e of plan.set) { const arr = doc[e.coll]; const i = arr ? arr.indexOf(e.obj) : -1; if (i >= 0) arr.splice(i, 1); }
      // Aufräumen: Knoten/Kanten/Quellen-Verweise ohne Ziel, leere Schlüssel
      const clean = node => {
        if (Array.isArray(node)) { for (let i = node.length - 1; i >= 0; i--) if (drop.has(node[i])) node.splice(i, 1); node.forEach(clean); }
        else if (node && typeof node === 'object') {
          for (const p of ['sourceRefs', 'derivations']) if (Array.isArray(node[p])) { node[p] = node[p].filter(d => !drop.has(d)); if (!node[p].length) delete node[p]; }
          Object.values(node).forEach(clean);
        }
      };
      clean(doc);
      for (const x of doc.Entities || []) if (Array.isArray(x.keys)) {
        x.keys = x.keys.filter(k => !(k && Array.isArray(k.elements) && !k.elements.length));
        if (!x.keys.length) delete x.keys;
      }
      for (const d of doc.Diagrams || []) if (Array.isArray(d.edges) && !d.edges.length) delete d.edges;
    }, { removed: keys });
    return plan;
  };

  return M;
})();
