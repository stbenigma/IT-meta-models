/*
 * model.js – das geladene SourceModel: Index und Beziehungen.
 *
 * Kern (Laden, Undo/Redo, Eigenschaften setzen, Umbenennen, Löschen) kommt aus common/js/docmodel.js.
 * sourceRefs sind in einem SourceModel nicht vorgesehen (Sources-schema): M.sourceRefCount() / M.removeSourceRefs()
 * statt der Umbenennung derivations → sourceRefs aus docmodel.
 * Hier werden nach jedem Reindex die fachlichen Beziehungen aufgelöst (nur lokale, auflösbare Verweise):
 *
 *   alle            e.parent (gleiche Liste), e.children, e.cyclic (Zyklus in der parent-Kette)
 *   Org./Sources    e.category (Kategorie)
 *   Sources         e.organisation (verantwortliche Organisation)
 *
 * Schlüssel eines Elements = sein lokaler Verweis, z. B. "#/Sources/ISO-4217".
 */
window.SE = window.SE || {};

SE.model = (function () {
  const cfg = SE.config;
  const COLLS = Object.keys(cfg.collections);
  const KIND2COLL = Object.fromEntries(COLLS.map(c => [cfg.collections[c].kind, c]));
  /* Eigenschaften mit Hierarchie-Bedeutung (Enthaltensein im Diagramm) */
  const HIERARCHY = new Set(['parent', 'category']);

  function link(M) {
    const all = [...M.state.entries.values()];
    for (const e of all) {
      const p = M.resolve(e.obj.parent);
      e.parent = p && p.coll === e.coll && p !== e ? p : null;
      const c = M.resolve(e.obj.category);
      e.category = c && c.coll === 'Categories' ? c : null;
      const o = e.coll === 'Sources' ? M.resolve(e.obj.organisation) : null;
      e.organisation = o && o.coll === 'Organisations' ? o : null;
      e.children = [];
      e.cyclic = false;
    }
    for (const e of all) {
      const seen = new Set([e]);
      let p = e.parent;
      while (p) { if (seen.has(p)) { e.cyclic = true; break; } seen.add(p); p = p.parent; }
    }
    for (const e of all) if (!e.cyclic && e.parent && !e.parent.cyclic) e.parent.children.push(e);
  }

  const M = FY.docmodel.create({
    collections: cfg.collections,
    propertyOrder: cfg.propertyOrder,
    link,
    newModel: () => ({
      $schema: 'Sources-schema.json',
      elementId: 'NewSources',
      name: 'Neues SourceModel',
      modelType: cfg.modelType,
      version: '0.1',
      status: 'working',
      Categories: [],
      Organisations: [],
      Sources: []
    })
  });
  M.KIND2COLL = KIND2COLL;

  /* sourceRefs (bzw. der alte Name „derivations“) an Modell oder Elementen: zählen und – ein Undo-Schritt – entfernen.
     Die Umbenennung derivations → sourceRefs aus docmodel ergibt hier keinen Sinn (Menü, Inspector, Befund entfallen). */
  const SR = FY.docmodel.SOURCE_REFS, LEGACY_SR = FY.docmodel.LEGACY_SOURCE_REFS;
  delete M.legacySourceRefs;
  delete M.migrateSourceRefs;
  const hasSR = o => !!o && typeof o === 'object' && (SR in o || LEGACY_SR in o);
  const srHolders = () => M.state.doc ? [M.state.doc, ...[...M.state.entries.values()].map(e => e.obj)].filter(hasSR) : [];
  /** Anzahl Objekte (Modell, Kategorien, Organisationen, Sources) mit sourceRefs/derivations */
  M.sourceRefCount = () => srHolders().length;
  /** sourceRefs/derivations entfernen; target: ein Objekt (sonst alle). Liefert die Anzahl bereinigter Objekte. */
  M.removeSourceRefs = function (target) {
    const nodes = (target ? [target] : srHolders()).filter(hasSR);
    if (!nodes.length) return 0;
    M.mutate(() => nodes.forEach(n => { delete n[SR]; delete n[LEGACY_SR]; }));
    return nodes.length;
  };
  M.HIERARCHY = HIERARCHY;

  /** Umhüllende: Elternkette, dann die Kategorie des obersten Elements (bzw. des Elements selbst) samt Oberkategorien. */
  M.ancestors = function (e) {
    const out = [];
    const seen = new Set();
    let p = e.parent;
    while (p && !seen.has(p)) { out.push(p); seen.add(p); p = p.parent; }
    const top = out.length ? out[out.length - 1] : e;
    let c = e.coll === 'Categories' ? null : top.category;
    while (c && !seen.has(c)) { out.push(c); seen.add(c); c = c.parent; }
    return out;
  };
  /** Eingeschlossene: Unterelemente; bei Kategorien auch alle zugeordneten Elemente (und deren Unterelemente). */
  M.descendants = function (e) {
    const out = [];
    const visit = x => x.children.forEach(c => { out.push(c); visit(c); });
    visit(e);
    if (e.coll === 'Categories') {
      for (const x of M.state.entries.values()) if (x.category === e) { out.push(x); visit(x); }
      const subs = out.filter(x => x.coll === 'Categories');
      for (const sub of subs) for (const x of M.state.entries.values()) if (x.category === sub) { out.push(x); visit(x); }
    }
    return [...new Set(out)];
  };

  /**
   * Löschen mit Aufräumen: Unterelemente rücken eine Ebene hoch (erhalten parent bzw. category des gelöschten
   * Elements), Unterkategorien erhalten die übergeordnete Kategorie, organisation-Verweise werden entfernt,
   * sourceRefs-Einträge auf das Element gelöscht (docmodel).
   */
  M.removeElement = function (key) {
    M.remove(key, {
      onSingleRef(r, e) {
        if (r.prop === 'parent' && r.from && r.from.coll === e.coll) {
          if (e.obj.parent) r.holder.parent = e.obj.parent;
          else { delete r.holder.parent; if (e.obj.category && e.coll !== 'Categories') r.holder.category = e.obj.category; }
          return true;
        }
        if (r.prop === 'category' && e.coll === 'Categories') {
          if (e.obj.parent) r.holder.category = e.obj.parent; else delete r.holder.category;
          return true;
        }
        return false;
      }
    });
  };

  return M;
})();
