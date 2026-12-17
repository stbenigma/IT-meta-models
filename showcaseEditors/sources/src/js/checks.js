/*
 * checks.js – Befunde des Sources-Editors.
 *
 * Allgemein (common/js/checks.js): Schema, eindeutige elementId, Verweise (lokal und – mit Ordner – extern),
 * doppelte sourceRefs, Namen, $id = Dateiname.
 * Zusätzlich hier:
 *   parent verweist auf das Element selbst bzw. Zyklus in der parent-Hierarchie    → Fehler
 *   Zyklus über sourceRefs                                                         → Warnung
 *   Element eines anderen Modells im Ordner verweist auf eine Source, die es hier nicht gibt → Warnung
 */
window.SE = window.SE || {};

SE.checks = (function () {
  const M = SE.model;
  const SR = FY.docmodel.SOURCE_REFS;
  const base = FY.checks.create({ model: M, schemas: () => SE.schemas, rootSchema: SE.config.rootSchema, extrefs: () => SE.ext });

  function run() {
    return base.run(add => {
      for (const e of M.state.entries.values()) {
        if (typeof e.obj.parent === 'string' && M.resolve(e.obj.parent) === e)
          add('error', e.key, 'parent verweist auf das Element selbst', `/${e.coll}/${e.pos}/parent`);
        else if (e.cyclic) add('error', e.key, 'Zyklus in der parent-Hierarchie', `/${e.coll}/${e.pos}/parent`);
      }
      const next = n => (Array.isArray(n.obj[SR]) ? n.obj[SR] : []).map(d => d && M.resolve(d.sourceElement)).filter(t => t && t !== n);
      FY.checks.cycles([...M.state.entries.values()], next)
        .forEach(c => add('warn', c[0].key, `Zyklus über ${SR}: ` + c.map(x => x.id).join(' → ') + ' → ' + c[0].id, `/${c[0].coll}/${c[0].pos}/${SR}`));

      // Verweise aus anderen Modellen im Ordner (nur wenn eingelesen)
      if (SE.usage.loaded()) for (const it of SE.usage.items()) for (const t of it.targets)
        if (!M.state.entries.has(t.key))
          add('warn', '#', `${it.file}: ${it.type} „${it.name}“ verweist auf ${t.key} – diese Source gibt es hier nicht`, '', 'Verwendung');
    });
  }

  return { run, keyForPath: base.keyForPath };
})();
