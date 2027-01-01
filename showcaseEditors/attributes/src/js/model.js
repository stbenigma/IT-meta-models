/*
 * model.js – das geladene InformationModel aus Sicht der Attribute: Index, Beziehungen, Umhängen, Anlegen, Löschen.
 *
 * Kern (Laden, Undo/Redo, Eigenschaften setzen, Umbenennen, Löschen) kommt aus common/js/docmodel.js.
 * Bearbeitet werden Attributes. Ausserhalb davon ändert der Editor nur:
 *   - beim Umbenennen einer elementId die lokalen Verweise darauf (sonst wäre die Datei kaputt),
 *   - beim Umhängen/Löschen eines Attributs die entitätsgebundenen Verweise darauf (keys[].elements, ggf. key einer
 *     Gruppen-Domäne) – immer erst nach Bestätigung mit Liste dessen, was entfernt wird (app.js).
 *
 * Beziehungen nach jedem Reindex (nur lokale, auflösbare Verweise):
 *   Attribut   a.owner (Entität oder Gruppen-Domäne, sonst null), a.dom (Domäne aus domain), a.keysIn [{ent, k, name}],
 *              a.calcFrom (Elemente aus calculated.elements), a.calcBy (Attribute, die aus diesem berechnet werden),
 *              a.groupKeyOf (Domänen mit key = dieses Attribut)
 *   Entität    x.attrs (eigene Attribute, sortiert), x.category, x.rels [{rel, me, other, otherEnt}],
 *              x.supers / x.subs (über RelationEnd.inherits, jede Art: dieses Ende erbt vom anderen),
 *              x.inh {subOf, superOf, roleOf, hasRoles, openOf, openSubs}: [{ent, rel}] (Regel: common/js/inherit.js)
 *   Beziehung  r.sub / r.super, r.kind ('sub' | 'role' | 'open' | null), r.kindIssue
 *   Domäne     d.parts (Attribute mit parent = diese Domäne), d.attrs (Attribute mit domain = diese Domäne)
 *   Kategorie  c.parent
 */
window.AE = window.AE || {};

AE.model = (function () {
  const cfg = AE.config;

  function link(M) {
    const ents = M.list('Entities'), atts = M.list('Attributes'), doms = M.list('Domains'), cats = M.list('Categories');
    for (const x of ents) Object.assign(x, { attrs: [], category: null, rels: [], supers: [], subs: [] });
    for (const d of doms) Object.assign(d, { parts: [], attrs: [] });
    for (const a of atts) Object.assign(a, { owner: null, dom: null, keysIn: [], calcFrom: [], calcBy: [], groupKeyOf: [] });
    for (const c of cats) { const p = M.resolve(c.obj.parent); c.parent = p && p.coll === 'Categories' && p !== c ? p : null; }

    for (const x of ents) { const c = M.resolve(x.obj.category); x.category = c && c.coll === 'Categories' ? c : null; }
    for (const a of atts) {
      const p = M.resolve(a.obj.parent);
      if (p && p.coll === 'Entities') { a.owner = p; p.attrs.push(a); }
      else if (p && p.coll === 'Domains') { a.owner = p; p.parts.push(a); }
      const d = M.resolve(a.obj.domain);
      if (d && d.coll === 'Domains') { a.dom = d; d.attrs.push(a); }
      const calc = a.obj.calculated && Array.isArray(a.obj.calculated.elements) ? a.obj.calculated.elements : [];
      for (const r of calc) { const t = M.resolve(r); if (t) { a.calcFrom.push(t); if (t.coll === 'Attributes' && t !== a) t.calcBy.push(a); } }
    }
    for (const x of ents) {
      x.attrs.sort(bySeq);
      (Array.isArray(x.obj.keys) ? x.obj.keys : []).forEach((k, i) => {
        (k && Array.isArray(k.elements) ? k.elements : []).forEach(r => {
          const t = M.resolve(r);
          if (t && t.coll === 'Attributes' && !t.keysIn.some(z => z.ent === x && z.k === i)) t.keysIn.push({ ent: x, k: i, name: k.name || `Schlüssel ${i + 1}` });
        });
      });
    }
    for (const d of doms) {
      d.parts.sort(bySeq);
      const t = M.resolve(d.obj.key);
      if (t && t.coll === 'Attributes') t.groupKeyOf.push(d);
    }
    for (const r of M.list('Relations')) {
      const o = r.obj, ends = [o.fwd, o.bwd];
      const ent = ends.map(en => { const t = en && M.resolve(en.entity); return t && t.coll === 'Entities' ? t : null; });
      FY.inherit.ends(r, ent[0], ent[1]);
      ends.forEach((en, i) => {
        const me = ent[i], other = ent[1 - i];
        if (!me) return;
        if (!me.rels.some(z => z.rel === r && z.me === en)) me.rels.push({ rel: r, me: en, other: ends[1 - i] || {}, otherEnt: other });
        if (en && en.inherits === true && other && other !== me) { if (!me.supers.includes(other)) me.supers.push(other); if (!other.subs.includes(me)) other.subs.push(me); }
      });
    }
    FY.inherit.classify(M.list('Relations'), ents);
  }

  /** Reihenfolge der Attribute in einer Entität: displaySeq aufsteigend, ohne displaySeq dahinter in Dateireihenfolge */
  function bySeq(a, b) {
    const sa = Number.isInteger(a.obj.displaySeq) ? a.obj.displaySeq : Infinity;
    const sb = Number.isInteger(b.obj.displaySeq) ? b.obj.displaySeq : Infinity;
    return sa !== sb ? (sa < sb ? -1 : 1) : a.pos - b.pos;
  }

  const M = FY.docmodel.create({
    collections: cfg.collections,
    propertyOrder: cfg.propertyOrder,
    noRefKeys: ['shortDescr', 'formulae', 'defaultValue', 'synonyms'],
    link,
    newModel: () => ({
      $schema: 'InformationModel-schema.json',
      elementId: 'NewInformationModel',
      name: 'Neues Informationsmodell',
      modelType: cfg.modelType,
      version: '0.1',
      status: 'working',
      Entities: [],
      Attributes: []
    })
  });

  const sortByName = (a, b) => cfg.collator.compare(M.label(a), M.label(b)) || cfg.collator.compare(a.id || '', b.id || '');
  M.sortByName = sortByName;
  M.bySeq = bySeq;
  M.short = e => (e && (e.obj.name || e.id)) || '(ohne Namen)';
  M.editable = e => !!(e && cfg.collections[e.coll].edit);
  /** „Entität.Attribut“ */
  M.qualified = a => (a.owner ? M.short(a.owner) + '.' : '') + M.short(a);

  /** Alle Obertypen (inherits, zyklenfest), nächste zuerst */
  M.supersAll = function (x) {
    const out = [], seen = new Set([x]);
    const visit = y => y.supers.forEach(s => { if (!seen.has(s)) { seen.add(s); out.push(s); visit(s); } });
    visit(x);
    return out;
  };
  M.subsAll = function (x) {
    const out = [], seen = new Set([x]);
    const visit = y => y.subs.forEach(s => { if (!seen.has(s)) { seen.add(s); out.push(s); visit(s); } });
    visit(x);
    return out;
  };
  /** Kategoriepfad (oberste zuerst) */
  M.catPath = c => c ? [...M.ancestors(c).reverse(), c] : [];

  /** Darf ein Schlüssel der Entität x auf ein Attribut von owner verweisen? (eigenes oder geerbtes Attribut) */
  M.keyMayUse = (x, owner) => !!owner && (x === owner || M.supersAll(x).includes(owner));

  const isRefTo = (v, key) => { const r = M.parseRef(v); return !!(r && r.local && r.key === key); };

  /**
   * Was beim Umhängen von Attribut attrKey in Entität targetKey passiert (ohne etwas zu ändern):
   *   keys      Einträge in keys[].elements, die danach entitätsfremd wären (alle ausser in der Ziel-Entität und
   *             deren Untertypen) → werden entfernt; emptied = Schlüssel hat danach keine Elemente mehr → wird gelöscht
   *   groupKey  Gruppen-Domänen, deren key auf das Attribut zeigt (nur wenn es bisher Teil einer Gruppe war) → key entfernt
   *   seq       displaySeq alt → neu (ans Ende der Ziel-Entität), falls das Attribut displaySeq hat
   *   clash     Attribut gleichen Namens in der Ziel-Entität
   *   calcBy / calcFrom  Berechnungsverweise – bleiben erhalten (nicht entitätsgebunden), werden nur genannt
   */
  M.movePlan = function (attrKey, targetKey) {
    const a = M.entry(attrKey), to = M.entry(targetKey);
    if (!a || a.coll !== 'Attributes' || !to || to.coll !== 'Entities' || !to.id) return null;
    const allowed = new Set([to, ...M.subsAll(to)]);
    const keys = [];
    for (const x of M.list('Entities')) {
      if (allowed.has(x)) continue;
      (Array.isArray(x.obj.keys) ? x.obj.keys : []).forEach((k, ki) => {
        const els = k && Array.isArray(k.elements) ? k.elements : [];
        const idx = els.map((v, i) => isRefTo(v, attrKey) ? i : -1).filter(i => i >= 0);
        if (idx.length) keys.push({ ent: x, k: ki, name: (k && k.name) || `Schlüssel ${ki + 1}`, idx, emptied: idx.length === els.length, rest: els.filter((_, i) => !idx.includes(i)) });
      });
    }
    const groupKey = M.list('Domains').filter(d => isRefTo(d.obj.key, attrKey));
    let seq = null;
    if (Number.isInteger(a.obj.displaySeq)) {
      const others = to.attrs.filter(x => x !== a && Number.isInteger(x.obj.displaySeq)).map(x => x.obj.displaySeq);
      const next = others.length ? Math.max(...others) + 1 : a.obj.displaySeq;
      if (next !== a.obj.displaySeq) seq = { from: a.obj.displaySeq, to: next };
    }
    const clash = to.attrs.find(x => x !== a && typeof x.obj.name === 'string' && x.obj.name === a.obj.name) || null;
    return { a, from: a.owner, to, same: a.owner === to, keys, groupKey, seq, clash, calcBy: a.calcBy.slice(), calcFrom: a.calcFrom.filter(t => t.coll === 'Attributes') };
  };

  /** Umhängen gemäss Plan (ein Undo-Schritt). */
  M.moveAttribute = function (plan) {
    if (!plan || plan.same) return false;
    const newParent = M.refOf('Entities', plan.to.id);
    M.mutate(() => {
      const o = plan.a.obj;
      for (const kp of plan.keys) {
        const keys = kp.ent.obj.keys;
        const k = keys[kp.k];
        kp.idx.slice().sort((x, y) => y - x).forEach(i => k.elements.splice(i, 1));
      }
      // geleerte Schlüssel entfernen (von hinten, damit die Indizes stimmen), leere keys-Liste entfernen
      const byEnt = new Map();
      for (const kp of plan.keys) if (kp.emptied) { if (!byEnt.has(kp.ent)) byEnt.set(kp.ent, []); byEnt.get(kp.ent).push(kp.k); }
      for (const [x, ks] of byEnt) {
        ks.sort((p, q) => q - p).forEach(i => x.obj.keys.splice(i, 1));
        if (!x.obj.keys.length) delete x.obj.keys;
      }
      for (const d of plan.groupKey) delete d.obj.key;
      o.parent = newParent;
      if (plan.seq) o.displaySeq = plan.seq.to;
    }, { moved: plan.a.key });
    return true;
  };

  /** Neues Attribut in einer Entität (displaySeq ans Ende, falls die Entität displaySeq verwendet). */
  M.createAttribute = function (entKey, init) {
    const x = M.entry(entKey);
    const o = Object.assign({}, init || {});
    if (x && x.id && !o.parent) o.parent = M.refOf(x.coll, x.id);
    const list = x ? (x.coll === 'Entities' ? x.attrs : x.parts || []) : [];
    const seqs = list.filter(a => Number.isInteger(a.obj.displaySeq)).map(a => a.obj.displaySeq);
    if (seqs.length && o.displaySeq === undefined) o.displaySeq = Math.max(...seqs) + 1;
    return M.create('Attributes', o);
  };

  /**
   * Was beim Löschen eines Attributs entfernt wird: Einträge in keys (Schlüssel, die leer würden, ganz),
   * calculated.elements anderer Attribute, key von Gruppen-Domänen, Quellen-Verweise (sourceRefs), die darauf zeigen.
   */
  M.removePlan = function (attrKey) {
    const a = M.entry(attrKey);
    if (!a) return null;
    const refs = a.duplicate ? [] : M.referencesTo(attrKey);
    const keys = [];
    for (const x of M.list('Entities')) (Array.isArray(x.obj.keys) ? x.obj.keys : []).forEach((k, ki) => {
      const els = k && Array.isArray(k.elements) ? k.elements : [];
      const n = els.filter(v => isRefTo(v, attrKey)).length;
      if (n) keys.push({ ent: x, k: ki, name: (k && k.name) || `Schlüssel ${ki + 1}`, emptied: n === els.length });
    });
    const calc = refs.filter(r => r.path.includes('calculated')).map(r => r.from).filter(Boolean);
    const derivs = refs.filter(r => r.prop === 'sourceElement').map(r => r.from || null);
    const other = refs.filter(r => !r.path.includes('keys') && !r.path.includes('calculated') && r.prop !== 'sourceElement' && !(r.prop === 'key' && r.path[0] === 'Domains'));
    return { a, keys, calc, groupKey: a.groupKeyOf.slice(), derivs, other };
  };

  M.removeAttribute = function (attrKey) {
    const plan = M.removePlan(attrKey);
    if (!plan) return false;
    const emptied = plan.keys.filter(k => k.emptied);
    M.remove(attrKey, {
      afterRemove() {
        const byEnt = new Map();
        for (const kp of emptied) { if (!byEnt.has(kp.ent)) byEnt.set(kp.ent, []); byEnt.get(kp.ent).push(kp.k); }
        for (const [x, ks] of byEnt) {
          ks.sort((p, q) => q - p).forEach(i => x.obj.keys.splice(i, 1));
          if (!x.obj.keys.length) delete x.obj.keys;
        }
        // calculated.elements, die leer geworden sind, entfernen
        for (const c of plan.calc) { const cc = c.obj.calculated; if (cc && Array.isArray(cc.elements) && !cc.elements.length) delete cc.elements; }
      }
    });
    return true;
  };

  return M;
})();
