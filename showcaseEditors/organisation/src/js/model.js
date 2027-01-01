/*
 * model.js – das geladene OrganisationModel: Index und Beziehungen.
 *
 * Kern (Laden, Undo/Redo, Eigenschaften setzen, Umbenennen, Löschen) kommt aus common/js/docmodel.js.
 * Hier werden nach jedem Reindex die fachlichen Beziehungen aufgelöst (nur lokale, auflösbare Verweise):
 *
 *   OrgUnit  e.parent, e.children, e.cyclic
 *   Post     e.reportsTo, e.reports (unterstellte Stellen), e.roles, e.holders (Personen)
 *   Role     e.roles (enthaltene Rollen), e.heldByRoles, e.heldByPosts, e.heldByPersons, e.rights
 *   Person   e.units, e.posts, e.roles
 *   Regel    e.rel (Rollen bzw. Akteure), e.targets (lokale Ziel-Elemente), e.ext (externe Ziel-Verweise), e.letters
 *   alle     e.rules (Regeln, in denen das Element Rolle/Akteur ist), e.ruleTargets (Regeln, die es als Ziel nennen)
 */
window.OE = window.OE || {};

OE.model = (function () {
  const cfg = OE.config;

  function resolveList(M, arr, coll) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const v of arr) { const t = M.resolve(v); if (t && (!coll || t.coll === coll) && !out.includes(t)) out.push(t); }
    return out;
  }

  function link(M) {
    const all = [...M.state.entries.values()];
    for (const e of all) Object.assign(e, { parent: null, children: [], cyclic: false, rules: [], ruleTargets: [] });

    for (const e of M.list('OrgUnits')) { const p = M.resolve(e.obj.parent); e.parent = p && p.coll === 'OrgUnits' && p !== e ? p : null; }
    for (const e of M.list('OrgUnits')) {
      const seen = new Set([e]);
      let p = e.parent;
      while (p) { if (seen.has(p)) { e.cyclic = true; break; } seen.add(p); p = p.parent; }
    }
    for (const e of M.list('OrgUnits')) if (!e.cyclic && e.parent && !e.parent.cyclic) e.parent.children.push(e);

    for (const e of M.list('Roles')) Object.assign(e, { roles: resolveList(M, e.obj.hasRoles, 'Roles').filter(r => r !== e), heldByRoles: [], heldByPosts: [], heldByPersons: [], rights: [] });
    for (const e of M.list('Posts')) {
      const r = typeof e.obj.reportsTo === 'string' ? M.resolve(e.obj.reportsTo) : null;
      Object.assign(e, { reportsTo: r && r.coll === 'Posts' && r !== e ? r : null, reports: [], roles: resolveList(M, e.obj.hasRoles, 'Roles'), holders: [] });
    }
    for (const e of M.list('Persons')) Object.assign(e, {
      units: resolveList(M, e.obj.worksIn, 'OrgUnits'), posts: resolveList(M, e.obj.fillsPosts, 'Posts'), roles: resolveList(M, e.obj.hasRoles, 'Roles')
    });
    for (const e of M.list('Posts')) { if (e.reportsTo) e.reportsTo.reports.push(e); e.roles.forEach(r => r.heldByPosts.push(e)); }
    for (const e of M.list('Roles')) e.roles.forEach(r => r.heldByRoles.push(e));
    for (const e of M.list('Persons')) { e.posts.forEach(p => p.holders.push(e)); e.roles.forEach(r => r.heldByPersons.push(e)); }

    for (const coll of ['Rights', 'Responsibilities']) for (const e of M.list(coll)) {
      const relProp = coll === 'Rights' ? 'roles' : 'actors';
      e.rel = resolveList(M, e.obj[relProp]);
      const els = Array.isArray(e.obj.elements) ? e.obj.elements : [];
      e.targets = resolveList(M, els);
      e.ext = els.filter(v => typeof v === 'string' && !M.resolve(v) && !(M.parseRef(v) || M.parseListRef(v) || {}).local);
      e.letters = Array.isArray(e.obj[coll === 'Rights' ? 'access' : 'responsibilities']) ? e.obj[coll === 'Rights' ? 'access' : 'responsibilities'] : [];
      e.rel.forEach(x => { x.rules.push(e); if (coll === 'Rights' && x.coll === 'Roles') x.rights.push(e); });
      e.targets.forEach(x => x.ruleTargets.push(e));
    }
  }

  const M = FY.docmodel.create({
    collections: cfg.collections,
    propertyOrder: cfg.propertyOrder,
    link,
    newModel: () => ({
      $schema: 'Organisation-schema.json',
      elementId: 'NewOrganisation',
      name: 'Neue Organisation',
      modelType: cfg.modelType,
      version: '0.1',
      status: 'working',
      OrgUnits: [], Posts: [], Roles: [], Persons: [], Rights: [], Responsibilities: []
    })
  });

  const baseLabel = M.label;
  /** Anzeigename: Personen „Vorname Name“, Regeln zusammengefasst. */
  M.label = function (e) {
    if (!e) return '(ohne Namen)';
    if (e.coll === 'Persons') return [e.obj.firstName, e.obj.name].filter(Boolean).join(' ') || e.id || '(ohne Namen)';
    if (e.coll === 'Rights' || e.coll === 'Responsibilities') {
      const who = (e.rel || []).map(x => M.short(x)).join(', ') || '–';
      return `${who} [${(e.letters || []).join('')}]`;
    }
    return baseLabel(e);
  };
  /** Kurzname im Diagramm: Personen alias, sonst Name. */
  M.short = e => e.coll === 'Persons' ? (e.obj.alias || [e.obj.firstName, e.obj.name].filter(Boolean).join(' ') || e.id) : (e.obj.name || e.id || '(ohne Namen)');

  /** Rollen-Abschluss über hasRoles (zyklenfest). start: Liste von Rollen. */
  M.roleClosure = function (start) {
    const out = [], seen = new Set();
    const visit = r => { if (seen.has(r)) return; seen.add(r); out.push(r); r.roles.forEach(visit); };
    start.forEach(visit);
    return out;
  };
  /** Wirksame Rollen: Person = direkte + über Stellen, jeweils inkl. enthaltener Rollen. */
  M.effectiveRoles = function (e) {
    if (e.coll === 'Persons') return M.roleClosure(e.roles.concat(...e.posts.map(p => p.roles)));
    if (e.coll === 'Posts' || e.coll === 'Roles') return M.roleClosure(e.coll === 'Roles' ? e.roles : e.roles);
    return [];
  };
  /** Berichtslinie nach oben (zyklenfest) */
  M.reportChain = function (e) {
    const out = [], seen = new Set([e]);
    let p = e.reportsTo;
    while (p && !seen.has(p)) { out.push(p); seen.add(p); p = p.reportsTo; }
    return out;
  };

  /**
   * Löschen mit Aufräumen:
   *   OrgUnit parent / Post reportsTo von Unterelementen → rücken eine Ebene hoch
   *   Einträge in Listen (hasRoles, worksIn, fillsPosts, roles, actors, elements) werden entfernt
   *   Regeln, deren roles/actors/elements dadurch leer würden, werden mitgelöscht (Schema: minItems 1)
   */
  M.removeElement = function (key) {
    const e = M.entry(key);
    if (!e) return;
    M.remove(key, {
      onSingleRef(r, del) {
        if (r.prop === 'parent' && del.coll === 'OrgUnits' && r.from && r.from.coll === 'OrgUnits') {
          if (typeof del.obj.parent === 'string') r.holder.parent = del.obj.parent; else delete r.holder.parent;
          return true;
        }
        if (r.prop === 'reportsTo' && del.coll === 'Posts') {
          if (typeof del.obj.reportsTo === 'string') r.holder.reportsTo = del.obj.reportsTo; else delete r.holder.reportsTo;
          return true;
        }
        return false;
      },
      afterRemove(doc) {
        for (const [coll, rel] of [['Rights', 'roles'], ['Responsibilities', 'actors']]) {
          if (!Array.isArray(doc[coll])) continue;
          doc[coll] = doc[coll].filter(r => !(r && Array.isArray(r[rel]) && Array.isArray(r.elements) && (!r[rel].length || !r.elements.length)));
        }
      }
    });
  };

  /** Wie viele Regeln würden beim Löschen mit entfernt? (für die Rückfrage) */
  M.rulesDroppedBy = function (e) {
    return [...M.list('Rights'), ...M.list('Responsibilities')].filter(r => {
      const rel = r.coll === 'Rights' ? r.obj.roles : r.obj.actors;
      const only = (arr, k) => Array.isArray(arr) && arr.length > 0 && arr.every(v => { const t = M.resolve(v); return t && t.key === k; });
      return only(rel, e.key) || only(r.obj.elements, e.key);
    }).length;
  };

  return M;
})();
