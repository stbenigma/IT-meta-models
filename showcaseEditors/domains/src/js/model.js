/*
 * model.js – das geladene InformationModel, aus Sicht der Domänen: Index und Beziehungen.
 *
 * Kern (Laden, Undo/Redo, Eigenschaften setzen, Umbenennen, Löschen) kommt aus common/js/docmodel.js.
 * Bearbeitet werden nur Categories und Domains; alle anderen Teile der Datei (Entities, Attributes, Relations,
 * Diagrams, unbekannte Eigenschaften) bleiben unverändert – Ausnahme: Umbenennen einer elementId zieht die
 * lokalen Verweise darauf in der ganzen Datei nach (sonst wäre die Datei danach kaputt).
 *
 * Beziehungen nach jedem Reindex (nur lokale, auflösbare Verweise):
 *   Kategorie  e.parent, e.children, e.cyclic, e.domains (direkt enthaltene Domänen), e.usedBy (Entitäten)
 *   Domäne     e.category (Kategorie oder null), e.base (basedOn, lokal), e.derived (abgeleitete Domänen),
 *              e.attrs (Attribute mit domain = diese Domäne), e.parts (Attribute mit parent = diese Domäne, Group)
 *   alle       e.shown – Kategorie erscheint im Diagramm (von einer Domäne verwendet, Vorfahr davon oder hier angelegt)
 */
window.DE = window.DE || {};

DE.model = (function () {
  const cfg = DE.config;
  const DOMAIN = FY.checks.categoryTypeOf('Domains');   // categoryType der Kategorien, die Domänen aufnehmen
  const created = new Set();   // elementIds der in dieser Sitzung angelegten Kategorien (bleiben sichtbar, auch ohne Domäne)

  function link(M) {
    const cats = M.list('Categories'), doms = M.list('Domains');
    for (const e of cats) Object.assign(e, { parent: null, children: [], cyclic: false, domains: [], usedBy: [], shown: false });
    for (const e of doms) Object.assign(e, { category: null, base: null, derived: [], attrs: [], parts: [] });

    for (const e of cats) { const p = M.resolve(e.obj.parent); e.parent = p && p.coll === 'Categories' && p !== e ? p : null; }
    for (const e of cats) {
      const seen = new Set([e]);
      let p = e.parent;
      while (p) { if (seen.has(p)) { e.cyclic = true; break; } seen.add(p); p = p.parent; }
    }
    for (const e of cats) if (e.cyclic) e.parent = null;   // im Zyklus: als oberste Ebene behandeln (Befund meldet es)
    for (const e of cats) if (e.parent) e.parent.children.push(e);

    for (const e of doms) {
      const c = M.resolve(e.obj.category);
      e.category = c && c.coll === 'Categories' ? c : null;
      const b = M.resolve(e.obj.basedOn);
      e.base = b && b.coll === 'Domains' && b !== e ? b : null;
    }
    for (const e of doms) { if (e.category) e.category.domains.push(e); if (e.base) e.base.derived.push(e); }
    for (const a of M.list('Attributes')) {
      const d = M.resolve(a.obj.domain); if (d && d.coll === 'Domains') d.attrs.push(a);
      const p = M.resolve(a.obj.parent); if (p && p.coll === 'Domains') p.parts.push(a);
    }
    for (const x of M.list('Entities')) { const c = M.resolve(x.obj.category); if (c && c.coll === 'Categories') c.usedBy.push(x); }

    // sichtbare Kategorien: categoryType Domain + von Domänen verwendet (auch mit falschem Typ, Befund meldet es)
    // + Vorfahren + hier angelegte
    const mark = c => { const seen = new Set(); while (c && !seen.has(c)) { seen.add(c); c.shown = true; c = c.parent; } };
    for (const c of cats) if (c.obj.categoryType === DOMAIN) mark(c);
    for (const d of doms) if (d.category) mark(d.category);
    for (const c of cats) if (c.id && created.has(c.id)) mark(c);
  }

  const M = FY.docmodel.create({
    collections: cfg.collections,
    propertyOrder: cfg.propertyOrder,
    noRefKeys: ['syntaxRule', 'schemaRef', 'format', 'contentType', 'binaryFileType', 'unit', 'values'],
    link,
    newModel: () => ({
      $schema: 'InformationModel-schema.json',
      elementId: 'NewInformationModel',
      name: 'Neues Informationsmodell',
      modelType: cfg.modelType,
      version: '0.1',
      status: 'working',
      Entities: [],
      Categories: [],
      Domains: []
    })
  });

  /** Kategorie als in dieser Sitzung angelegt merken (bleibt sichtbar, auch ohne Domäne) */
  M.DOMAIN = DOMAIN;
  M.markCreated = key => { const e = M.entry(key); if (e && e.id) { created.add(e.id); M.reindex(); } };
  FY.bus.on('change', o => { if (o.renamed) { const a = M.parseRef(o.renamed.from), b = M.parseRef(o.renamed.to); if (a && b && a.coll === 'Categories' && created.delete(a.id)) { created.add(b.id); M.reindex(); } } });
  FY.bus.on('load', () => created.clear());

  const sortByName = (a, b) => cfg.collator.compare(M.label(a), M.label(b)) || cfg.collator.compare(a.id || '', b.id || '');
  M.sortByName = sortByName;
  M.short = e => (e && (e.obj.name || e.id)) || '(ohne Namen)';
  M.editable = e => !!(e && cfg.collections[e.coll].edit);

  /** Kette der Basis-Domänen nach oben (zyklenfest) */
  M.baseChain = function (e) {
    const out = [], seen = new Set([e]);
    let p = e.base;
    while (p && !seen.has(p)) { out.push(p); seen.add(p); p = p.base; }
    return out;
  };
  /** alle direkt und indirekt abgeleiteten Domänen */
  M.derivedAll = function (e) {
    const out = [], seen = new Set([e]);
    const visit = x => x.derived.forEach(c => { if (!seen.has(c)) { seen.add(c); out.push(c); visit(c); } });
    visit(e);
    return out;
  };
  /** Domänen einer Kategorie einschliesslich der Unterkategorien */
  M.domainsDeep = function (c) {
    return [c, ...M.descendants(c)].flatMap(x => x.domains);
  };
  /** Wert einer Eigenschaft, ggf. von der Basis geerbt: { value, from } oder null */
  M.inherited = function (e, prop) {
    for (const b of M.baseChain(e)) if (b.obj[prop] !== undefined) return { value: b.obj[prop], from: b };
    return null;
  };

  /** Verweise aus Teilen der Datei, die dieser Editor nicht bearbeitet (Entities, Attributes, …, Modell-Ebene) */
  M.outsideRefs = function (key) {
    return M.referencesTo(key).filter(r => !(r.from && M.editable(r.from)));
  };

  /**
   * Löschen mit Aufräumen – nur, wenn nichts ausserhalb von Domains/Categories darauf verweist (sonst müsste der
   * Editor Entitäten/Attribute ändern; das lehnt die App vorher ab):
   *   Domäne:    abgeleitete Domänen erben deren basedOn (rücken eine Ebene hoch) bzw. verlieren basedOn
   *   Kategorie: Unterkategorien und Domänen rücken in die übergeordnete Kategorie bzw. verlieren parent/category
   *   Quellen-Verweise (sourceRefs) in Domänen/Kategorien, die auf das Element zeigen, werden gelöscht.
   */
  M.removeElement = function (key) {
    const e = M.entry(key);
    if (!e || M.outsideRefs(key).length) return false;
    M.remove(key, {
      onSingleRef(r, del) {
        const up = del.coll === 'Domains' ? del.obj.basedOn : del.obj.parent;
        if ((r.prop === 'basedOn' && del.coll === 'Domains') || ((r.prop === 'parent' || r.prop === 'category') && del.coll === 'Categories')) {
          if (typeof up === 'string' && up) r.holder[r.prop] = up; else delete r.holder[r.prop];
          return true;
        }
        return false;
      }
    });
    return true;
  };

  return M;
})();
