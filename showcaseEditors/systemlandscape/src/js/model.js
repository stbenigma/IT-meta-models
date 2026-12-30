/*
 * model.js – das geladene SystemModel: Index, Beziehungen zwischen den Elementen, Anlegen, Umhängen und Löschen.
 *
 * Kern (Laden, Undo/Redo, Eigenschaften setzen, Umbenennen) aus common/js/docmodel.js; das JSON wird direkt bearbeitet,
 * unbekannte Eigenschaften und die Reihenfolge der Eigenschaften bleiben erhalten.
 *
 * Nach jedem Reindex (nur lokale, auflösbare Verweise):
 *   System      x.type, x.parentSys, x.cat (eigene Angabe), x.base (Ziel von variantOf), x.variants,
 *               x.container (Kasten, in dem x liegt), x.placedBy, x.kids, x.srels, x.srelsIn, x.flows [{flow, dir, other}]
 *   Kategorie   c.parentCat, c.container, c.kids (Unterkategorien und Systeme), c.shown (categoryType System oder verwendet)
 *   Datenfluss  f.a / f.b (from / to)
 *   Beziehung   systemRelations[] werden als Einträge mit coll 'SystemRelations' geführt:
 *               r.owner, r.target, r.type; Schlüssel "#/Systems/<id>/systemRelations/<elementId>" bzw. „§<pos>“ ohne elementId.
 *
 * Lage (container): eigener parent vor eigener category vor geerbtem parent vor geerbter category. Hat ein System parent
 * und category, gewinnt der parent (Kasten im Kasten geht nur einmal); eine abweichende category steht im Formular und
 * als Hinweis in den Befunden.
 *
 * variantOf: Eigenschaften, die im verwiesenen System stehen und in der Variante fehlen, gelten auch für die Variante
 * (M.eff), ausser config.neverInherited. Nur eine Ebene.
 */
window.SL = window.SL || {};

SL.model = (function () {
  const cfg = SL.config;
  const REL = 'SystemRelations';
  const never = new Set(cfg.neverInherited);

  function link(M) {
    const cats = M.list('Categories'), systems = M.list('Systems'), flows = M.list('DataFlows');
    const get = (v, coll) => { const t = M.resolve(v); return t && t.coll === coll ? t : null; };
    for (const c of cats) Object.assign(c, { kids: [], container: null, parentCat: null, flows: [], shown: c.obj.categoryType === 'System' });
    for (const x of systems) Object.assign(x, { type: x.obj.systemType, kids: [], container: null, placedBy: null, base: null, variants: [], srels: [], srelsIn: [], flows: [] });
    for (const c of cats) { const p = get(c.obj.parent, 'Categories'); c.parentCat = p && p !== c ? p : null; }
    for (const x of systems) {
      const b = get(x.obj.variantOf, 'Systems');
      if (b && b !== x) { x.base = b; b.variants.push(x); }
      x.parentSys = get(x.obj.parent, 'Systems');
      if (x.parentSys === x) x.parentSys = null;
      x.cat = get(x.obj.category, 'Categories');
    }
    const place = (e, p, by) => {
      for (let q = p, i = 0; q; q = q.container, i++) if (q === e || i > 500) return false;   // Zyklus
      e.container = p; e.placedBy = by; return true;
    };
    for (const c of cats) if (c.parentCat) place(c, c.parentCat, 'parent');
    for (const x of systems) {
      const inh = p => (x.base && !(p in x.obj) ? x.base.obj[p] : undefined);
      const c = [[x.parentSys, 'parent'], [x.cat, 'category'], [get(inh('parent'), 'Systems'), 'geerbt'], [get(inh('category'), 'Categories'), 'geerbt']];
      for (const [p, by] of c) if (p && p !== x && place(x, p, by)) break;
    }
    for (const x of systems) for (let q = x.container; q; q = q.container) if (q.coll === 'Categories') q.shown = true;
    for (const e of [...cats, ...systems]) if (e.container) e.container.kids.push(e);

    const rels = [];
    for (const x of systems) (Array.isArray(x.obj.systemRelations) ? x.obj.systemRelations : []).forEach((o, i) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) return;
      const id = typeof o.elementId === 'string' && o.elementId ? o.elementId : null;
      let key = `${x.key}/systemRelations/${id || '§' + i}`;
      const duplicate = M.state.entries.has(key);
      if (duplicate) key += '§' + i;
      const r = { key, coll: REL, kind: 'srel', obj: o, pos: i, id, duplicate, owner: x, target: get(o.to, 'Systems'), type: o.relationType };
      M.state.entries.set(key, r);
      rels.push(r); x.srels.push(r);
      if (r.target) r.target.srelsIn.push(r);
    });
    M.state.byColl[REL] = rels;

    for (const f of flows) {
      const e = v => { const t = M.resolve(v); return t && (t.coll === 'Systems' || t.coll === 'Categories') ? t : null; };
      f.a = e(f.obj.from); f.b = e(f.obj.to);
      if (f.a) f.a.flows.push({ flow: f, dir: 'out', other: f.b });
      if (f.b && f.b !== f.a) f.b.flows.push({ flow: f, dir: 'in', other: f.a });
      if (f.b && f.b.coll === 'Categories') f.b.shown = true;
      if (f.a && f.a.coll === 'Categories') f.a.shown = true;
    }
  }

  const M = FY.docmodel.create({
    collections: cfg.collections,
    propertyOrder: cfg.propertyOrder,
    noRefKeys: ['systemType', 'environment', 'protocol', 'platformType', 'operatingSystem', 'IPaddress', 'URL', 'location', 'relationType', 'dataRole',
      'diagramType', 'nodeType', 'nodeTypeDefault', 'lineType', 'lineEndType'],
    link,
    newModel: () => ({
      $schema: cfg.rootSchema,
      elementId: 'NewSystemLandscape',
      name: 'Neue System-Landschaft',
      modelType: cfg.modelType,
      version: '0.1',
      status: 'working',
      Categories: [],
      Systems: [],
      DataFlows: []
    })
  });
  M.REL = REL;

  /*
   * Jede Änderung ist ein Undo-Schritt. Zusätzlich im selben Schritt:
   *   – ändert sich der Kasten, in dem ein Element gezeichnet wird, werden die Knotenpositionen der gespeicherten
   *     Diagramme umgerechnet (Position ist relativ zum umgebenden Kasten),
   *   – gespeicherte Linien-Beschriftungen wandern mit ihrer Linie,
   *   – beim Umbenennen eines Systems werden Verweise auf seine systemRelations nachgezogen,
   *   – opts.sync() läuft nach dem Neuaufbau des Index (Zeichenangaben nachführen); opts.drawn: Diagram-Objekt, dessen
   *     Lage sync() selbst setzt.
   */
  const rawMutate = M.mutate;
  M.mutate = (fn, opts) => rawMutate(doc => {
    const snap = SL.dg && doc && Array.isArray(doc.Diagrams) && doc.Diagrams.length && !(opts && opts.synced) ? SL.dg.snapshot() : null;
    const res = fn(doc);
    const rn = opts && opts.renamed;
    if (rn && rn.from.startsWith('#/Systems/')) M.walkRefs(h => {
      if (h.ref.local && h.ref.key.startsWith(rn.from + '/')) {
        const v = h.holder[h.prop];
        h.holder[h.prop] = v.slice(0, v.length - h.ref.key.length) + rn.to + h.ref.key.slice(rn.from.length);
      }
    });
    if (snap) { M.reindex(); if (SL.dg.follow(snap, opts && opts.drawn)) M.reindex(); }
    if (opts && opts.sync) { M.reindex(); opts.sync(doc); }
    return res;
  }, opts);

  /* ---------------- Benennung ---------------- */
  M.short = e => !e ? '(ohne Namen)' : e.coll === REL ? M.relLabel(e) : (e.obj.name || e.id || '(ohne Namen)');
  M.label = M.short;
  M.relLabel = r => `${M.short(r.owner)} ${SL.shapes.line(r.type).text} ${r.target ? M.short(r.target) : '?'}`;
  M.sortByName = (a, b) => cfg.collator.compare(M.short(a), M.short(b)) || cfg.collator.compare(a.id || '', b.id || '');
  M.ref = e => M.refOf(e.coll, e.id);
  M.path = e => { const out = []; for (let c = e.container; c; c = c.container) out.unshift(M.short(c)); return out.join(' › '); };
  M.uniq = coll => M.uniqueId(coll);
  M.shownCats = () => M.list('Categories').filter(c => c.shown);
  M.isBox = e => !!e && (e.coll === 'Systems' || e.coll === 'Categories');
  M.isLine = e => !!e && (e.coll === 'DataFlows' || e.coll === REL);

  /** geltender Wert (eigener oder über variantOf geerbter) */
  M.eff = (x, prop) => prop in x.obj ? x.obj[prop] : x.base && !never.has(prop) ? x.base.obj[prop] : undefined;
  /** geerbte Eigenschaften einer Variante: [[prop, wert]] */
  M.inherited = x => x.base ? Object.entries(x.base.obj).filter(([k]) => !never.has(k) && !k.startsWith('$') && k !== 'systemType' && !(k in x.obj)) : [];

  /** Farbe einer Kategorie (#rrggbb): eigene oder die der nächsten Oberkategorie */
  M.ownColor = c => {
    for (const p of Array.isArray(c.obj.additionalProps) ? c.obj.additionalProps : []) {
      const v = p && typeof p === 'object' ? p[cfg.colorProp] : null;
      if (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v.trim())) return '#' + v.trim().replace('#', '');
    }
    return null;
  };
  M.catColor = c => { for (let q = c, i = 0; q && i < 100; q = q.container, i++) { const v = M.ownColor(q); if (v) return v; } return null; };

  M.inner = e => { const out = [], seen = new Set([e]); const v = y => y.kids.forEach(k => { if (!seen.has(k)) { seen.add(k); out.push(k); v(k); } }); v(e); return out; };
  M.outer = e => { const out = []; for (let c = e.container; c && !out.includes(c); c = c.container) out.push(c); return out; };

  /** Alle Verbindungslinien: [{ key, kind, a, b, e, both }] (a → b, both = Pfeil an beiden Enden) */
  M.lines = () => {
    const out = [];
    for (const f of M.list('DataFlows')) if (f.a && f.b) out.push({ key: f.key, kind: 'flow', a: f.a, b: f.b, e: f, both: f.obj.bidirectional === true });
    for (const r of M.list(REL)) if (r.target) out.push({ key: r.key, kind: r.type, a: r.owner, b: r.target, e: r, both: false });
    for (const x of M.list('Systems')) if (x.base) out.push({ key: x.key + '|variantOf', kind: 'variant', a: x, b: x.base, e: x, both: false });
    return out;
  };

  /* ---------------- Reihenfolge der Eigenschaften ---------------- */
  M.insertOrdered = (o, prop, val, order) => {
    if (prop in o) { o[prop] = val; return; }
    const ord = order || cfg.propertyOrder;
    const idx = ord.indexOf(prop);
    const keys = Object.keys(o);
    let after = idx < 0 ? keys[keys.length - 1] : null;
    if (idx >= 0) for (const k of keys) { const i = ord.indexOf(k); if (i >= 0 && i < idx) after = k; }
    const copy = {};
    if (after == null) copy[prop] = val;
    for (const k of keys) { copy[k] = o[k]; if (k === after) copy[prop] = val; }
    for (const k of keys) delete o[k];
    Object.assign(o, copy);
  };
  const ins = M.insertOrdered;
  M.sorted = o => { const out = {}; for (const k of cfg.propertyOrder) if (k in o) out[k] = o[k]; for (const k of Object.keys(o)) if (!(k in out)) out[k] = o[k]; return out; };
  M.pushTo = (doc, coll, obj) => { if (!Array.isArray(doc[coll])) ins(doc, coll, []); doc[coll].push(obj); };

  /* ---------------- Kasten im Kasten ---------------- */
  /**
   * Nächster erlaubter Kasten für ein Element, ausgehend von hit (Kasten unter dem Zeiger) nach aussen.
   *   { ok: true, target: Eintrag | null }   null = oberste Ebene
   *   { ok: false, why }                      hier nicht möglich (Module/Interface ohne passendes System)
   * what: Eintrag oder { coll: 'Systems', type }
   */
  M.containerFor = function (what, hit) {
    const isCat = what.coll === 'Categories';
    const T = isCat ? null : SL.shapes.type(what.type);
    for (let t = hit || null; t; t = t.container) {
      if (t === what) continue;
      if (t.coll === 'Categories') { if (isCat || !T.needsParent) return { ok: true, target: t }; continue; }
      if (!isCat && T.parents.includes(t.type)) return { ok: true, target: t };
    }
    if (!isCat && T.needsParent) return { ok: false, why: `${T.label} braucht ein übergeordnetes System (${T.parents.join(', ')}).` };
    return { ok: true, target: null };
  };
  /** parent/category so setzen, dass e in target liegt (innerhalb von mutate). target null = oberste Ebene. */
  M.assignContainer = function (e, target) {
    const o = e.obj;
    if (e.coll === 'Categories') { if (target) ins(o, 'parent', M.ref(target)); else delete o.parent; return; }
    if (target && target.coll === 'Systems') {
      // lag es bisher über die Kategorie, gilt diese nur weiter, wenn sie auch die des neuen Systems ist
      if (!e.parentSys && 'category' in o) { const c = M.eff(target, 'category'); if (o.category !== c) delete o.category; }
      ins(o, 'parent', M.ref(target));
    } else {
      delete o.parent;
      if (target) ins(o, 'category', M.ref(target)); else delete o.category;
    }
  };

  /* ---------------- Anlegen ---------------- */
  /** Neues System/neue Kategorie im Kasten target (Objekt, noch nicht im Dokument) */
  M.newBox = function (coll, type, target) {
    const o = { elementId: M.uniq(coll), name: coll === 'Categories' ? cfg.collections.Categories.newName : `Neu: ${type}` };
    if (coll === 'Categories') { o.categoryType = 'System'; if (target) o.parent = M.ref(target); }
    else { o.systemType = type; if (target) o[target.coll === 'Systems' ? 'parent' : 'category'] = M.ref(target); }
    return M.sorted(o);
  };
  M.newFlow = (a, b) => ({ elementId: M.uniq('DataFlows'), name: `${M.short(a)} → ${M.short(b)}`, from: M.ref(a), to: M.ref(b) });

  /** elementId einer systemRelation setzen oder entfernen; lokale Verweise darauf werden nachgezogen. Meldung oder null */
  M.renameRelation = function (key, id) {
    const r = M.entry(key);
    if (!r) return 'Beziehung nicht gefunden';
    if (id && !FY.docmodel.ID_RE.test(id)) return 'Ungültige elementId (keine / # ~, kein Leerzeichen am Rand)';
    if (id && r.owner.srels.some(q => q !== r && q.id === id)) return `elementId „${id}“ existiert bereits in diesem System`;
    if ((id || null) === r.id) return null;
    if (!id && r.id && M.referencesTo(key).length) return 'Auf diese Beziehung wird verwiesen – elementId kann nicht entfallen';
    const to = id ? `${r.owner.key}/systemRelations/${id}` : `${r.owner.key}/systemRelations/§${r.pos}`;
    M.mutate(() => {
      if (r.id && !r.duplicate) M.walkRefs(h => { if (h.ref.local && h.ref.key === key) { const v = h.holder[h.prop]; h.holder[h.prop] = v.slice(0, v.length - key.length) + to; } });
      if (id) ins(r.obj, 'elementId', id, cfg.relationOrder); else delete r.obj.elementId;
    }, { renamed: { from: key, to } });
    return null;
  };

  /* ---------------- Löschen ---------------- */
  /**
   * Was beim Löschen von e geschieht:
   *   set        gelöschte Einträge: e; Module und Interfaces darin (parent ist Pflicht); Datenflüsse und Beziehungen daran
   *   moved      [{ e, to }] enthaltene Elemente, die in den nächstäusseren Kasten rücken
   *   detached   Varianten, die eigenständig werden (geerbte Eigenschaften werden übernommen)
   *   refs       übrige Verweise (Diagramme, sourceRefs, …), die entfernt werden
   */
  M.removePlan = function (e) {
    const set = new Set([e]);
    const boxes = new Set(M.isBox(e) ? [e] : []);
    if (e.coll === 'Systems') {
      const grow = x => x.kids.forEach(k => { if (!boxes.has(k) && SL.shapes.type(k.type).needsParent) { boxes.add(k); set.add(k); grow(k); } });
      grow(e);
    }
    const moved = [], detached = [];
    for (const b of boxes) {
      b.kids.forEach(k => { if (!boxes.has(k)) moved.push({ e: k, to: e.container }); });
      b.flows.forEach(z => set.add(z.flow));
      (b.srels || []).forEach(r => set.add(r));
      (b.srelsIn || []).forEach(r => set.add(r));
      (b.variants || []).forEach(v => { if (!boxes.has(v)) detached.push(v); });
    }
    const keys = [...set].filter(x => !x.duplicate).map(x => x.key);
    const gone = k => keys.some(q => k === q || k.startsWith(q + '/'));
    const refs = [];
    const objs = new Set([...set].map(x => x.obj));
    M.walkRefs(h => {
      if (!h.ref.local || !gone(h.ref.key)) return;
      const from = M.ownerOf(h.path);
      if (from && set.has(from)) return;
      if (['parent', 'category', 'variantOf'].includes(h.prop) || objs.has(h.holder)) return;
      refs.push(Object.assign(h, { from }));
    });
    return { set, boxes, moved, detached, refs };
  };
  M.removeElement = function (key) {
    const e = M.entry(key);
    if (!e) return null;
    const p = M.removePlan(e);
    M.mutate(doc => {
      for (const v of p.detached) {
        for (const [k, val] of M.inherited(v)) if (k !== 'parent' && k !== 'category') ins(v.obj, k, FY.util.clone(val));
        delete v.obj.variantOf;
        // Lage bleibt: bisher geerbte Angaben übernehmen, sofern der Kasten nicht mit gelöscht wird
        if (v.placedBy === 'geerbt' && v.container && !p.boxes.has(v.container)) ins(v.obj, v.container.coll === 'Systems' ? 'parent' : 'category', M.ref(v.container));
      }
      for (const { e: k, to } of p.moved) M.assignContainer(k, to);
      const drop = new Set(), lists = new Map();
      for (const r of p.refs) {
        if (Array.isArray(r.holder)) { if (!lists.has(r.holder)) lists.set(r.holder, new Set()); lists.get(r.holder).add(r.prop); }
        else if (r.prop === 'elementRef' || r.prop === 'sourceElement') drop.add(r.holder);
        else delete r.holder[r.prop];
      }
      for (const [arr, idx] of lists) [...idx].sort((a, b) => b - a).forEach(i => arr.splice(i, 1));
      for (const x of p.set) {
        const holder = x.coll === REL ? x.owner.obj : doc, prop = x.coll === REL ? 'systemRelations' : x.coll;
        const arr = holder[prop], i = arr ? arr.indexOf(x.obj) : -1;
        if (i >= 0) arr.splice(i, 1);
        if (x.coll === REL && arr && !arr.length) delete holder[prop];
      }
      if (drop.size) {
        const clean = node => {
          if (Array.isArray(node)) { node.forEach(clean); return; }
          if (!node || typeof node !== 'object') return;
          for (const q of ['sourceRefs', 'derivations', 'nodes', 'edges']) if (Array.isArray(node[q]) && node[q].some(d => drop.has(d))) {
            node[q] = node[q].filter(d => !drop.has(d));
            if (!node[q].length && q !== 'nodes') delete node[q];
          }
          Object.values(node).forEach(clean);
        };
        clean(doc);
      }
    }, { removed: key });
    return p;
  };

  return M;
})();
