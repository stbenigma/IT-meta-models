/*
 * checks.js – Befunde des Organisations-Editors.
 *
 * Allgemein (common/js/checks.js): Schema, eindeutige elementId, Verweise (lokal und – mit Ordner – extern),
 * doppelte derivations, Namen, $id = Dateiname.
 * Zusätzlich hier:
 *   Zyklus in OrgUnits.parent, Posts.reportsTo oder Roles.hasRoles               → Fehler
 *   Verweis auf sich selbst (parent, reportsTo, hasRoles)                          → Fehler
 *   doppelte Einträge in hasRoles / worksIn / fillsPosts                            → Warnung
 *   Stelle ohne Person, Rolle ohne Verwendung                                       → Hinweis
 */
window.OE = window.OE || {};

OE.checks = (function () {
  const M = OE.model;
  const base = FY.checks.create({ model: M, schemas: () => OE.schemas, rootSchema: OE.config.rootSchema, extrefs: () => OE.ext });

  function run() {
    return base.run(add => {
      const self = (e, prop) => typeof e.obj[prop] === 'string' && M.resolve(e.obj[prop]) === e;
      for (const e of M.list('OrgUnits')) {
        if (self(e, 'parent')) add('error', e.key, 'parent verweist auf die Einheit selbst', `/OrgUnits/${e.pos}/parent`);
        else if (e.cyclic) add('error', e.key, 'Zyklus in der parent-Hierarchie', `/OrgUnits/${e.pos}/parent`);
      }
      for (const e of M.list('Posts')) if (self(e, 'reportsTo')) add('error', e.key, 'reportsTo verweist auf die Stelle selbst', `/Posts/${e.pos}/reportsTo`);
      FY.checks.cycles(M.list('Posts'), p => p.reportsTo ? [p.reportsTo] : [])
        .forEach(c => add('error', c[0].key, 'Zyklus in der Berichtslinie: ' + c.map(x => x.id).join(' → ') + ' → ' + c[0].id, `/Posts/${c[0].pos}/reportsTo`));
      for (const e of M.list('Roles'))
        if (Array.isArray(e.obj.hasRoles) && e.obj.hasRoles.some(v => M.resolve(v) === e)) add('error', e.key, 'hasRoles enthält die Rolle selbst', `/Roles/${e.pos}/hasRoles`);
      FY.checks.cycles(M.list('Roles'), r => r.roles)
        .forEach(c => add('error', c[0].key, 'Zyklus in hasRoles: ' + c.map(x => x.id).join(' → ') + ' → ' + c[0].id, `/Roles/${c[0].pos}/hasRoles`));

      for (const coll of ['Posts', 'Roles', 'Persons']) for (const e of M.list(coll)) for (const prop of ['hasRoles', 'worksIn', 'fillsPosts']) {
        const arr = e.obj[prop];
        if (!Array.isArray(arr)) continue;
        const seen = new Set();
        arr.forEach((v, i) => { if (seen.has(v)) add('warn', e.key, `${prop}: ${v} doppelt`, `/${coll}/${e.pos}/${prop}/${i}`); seen.add(v); });
      }
      for (const e of M.list('Posts')) if (!e.holders.length) add('hint', e.key, `Stelle „${M.label(e)}“ ist mit keiner Person besetzt`, `/Posts/${e.pos}`);
      for (const e of M.list('Roles'))
        if (!e.heldByPosts.length && !e.heldByPersons.length && !e.heldByRoles.length && !e.rules.length)
          add('hint', e.key, `Rolle „${M.label(e)}“ wird nirgends verwendet`, `/Roles/${e.pos}`);
    });
  }

  return { run, keyForPath: base.keyForPath };
})();
