/*
 * checks.js – Befunde des System-Landscape-Editors.
 *
 * Allgemein (common/js/checks.js): Schema, eindeutige elementId, Verweise (lokal und – mit Ordner – extern), doppelte
 * sourceRefs, Namen je Liste und parent, categoryType, $id = Dateiname.
 * Zusätzlich, abgeleitet aus den Texten in SystemLandscape-schema.json:
 *   Module/Interface ohne parent; parent bei einem Typ, der keinen kennt; Eigenschaften, die der Typ nicht kennt → Fehler
 *     (das Schema meldet dazu nur „passt zu keiner der Alternativen“)
 *   parent zeigt auf einen unpassenden systemType                                     → Warnung
 *   Zyklen über parent (Systeme, Kategorien), runsOn, replaces                          → Fehler
 *   variantOf: anderer systemType, mehr als eine Ebene, auf sich selbst                 → Fehler
 *   Beziehung auf sich selbst; doppelte Beziehung                                       → Fehler / Warnung
 *   runsOn auf etwas anderes als Platform oder Host                                     → Warnung
 *   Datenfluss mit protocol, obwohl ein Ende ein Interface ist                          → Fehler
 *   Datenfluss auf sich selbst; bwdtransformations ohne bidirectional                   → Warnung
 *   IPaddress mehrfach vergeben                                                         → Warnung
 *   category weicht von der des übergeordneten Systems ab                               → Hinweis
 *   Interface ohne Datenfluss; System ohne Beschreibung                                 → Hinweis
 *   Diagramm: Knoten/Kante zeigt auf etwas Unpassendes, doppelte Knoten                 → Fehler / Warnung
 */
window.SL = window.SL || {};

SL.checks = (function () {
  const M = SL.model, cfg = SL.config;
  const base = FY.checks.create({ model: M, schemas: () => SL.schemas, rootSchema: cfg.rootSchema, extrefs: () => SL.ext });

  function run() {
    return base.run(add => {
      const P = (e, prop) => (e.coll === M.REL ? `/Systems/${e.owner.pos}/systemRelations/${e.pos}` : `/${e.coll}/${e.pos}`) + (prop ? '/' + prop : '');
      const systems = M.list('Systems');
      const ips = new Map();
      for (const x of systems) {
        const o = x.obj, T = SL.shapes.type(x.type), nm = M.short(x);
        if (SL.fields.systemTypes().includes(x.type)) {
          const f = SL.fields.system(x.type), any = new Set(SL.fields.systemTypes().flatMap(t => [...SL.fields.system(t).keys()]));
          for (const k of Object.keys(o)) if (!f.has(k) && any.has(k)) add('error', x.key, `${nm}: „${k}“ gibt es bei systemType ${x.type} nicht`, P(x, k));
          for (const [k, d] of f) if (d.required && !(k in o)) add('error', x.key, `${nm}: ${x.type} verlangt „${k}“`, P(x, k));
        }
        if (x.parentSys && T.parents.length && !T.parents.includes(x.parentSys.type))
          add('warn', x.key, `${nm}: ${x.type} liegt in ${x.parentSys.type} „${M.short(x.parentSys)}“, vorgesehen ist ${T.parents.join(', ')}`, P(x, 'parent'));
        if (x.parentSys && x.cat) {
          let c = null;
          for (let q = x.parentSys, i = 0; q && !c && i < 50; q = q.parentSys, i++) c = M.resolve(M.eff(q, 'category'));
          if (c && c !== x.cat) add('hint', x.key, `${nm}: Kategorie „${M.short(x.cat)}“ weicht von der des übergeordneten Systems („${M.short(c)}“) ab – gezeichnet wird es im System`, P(x, 'category'));
        }
        if (M.resolve(o.variantOf) === x) add('error', x.key, `${nm}: variantOf zeigt auf sich selbst`, P(x, 'variantOf'));
        if (x.base) {
          if (x.base.type !== x.type) add('error', x.key, `${nm}: Variante hat systemType ${x.type}, „${M.short(x.base)}“ aber ${x.base.type}`, P(x, 'variantOf'));
          if (x.base.obj.variantOf) add('error', x.key, `${nm}: „${M.short(x.base)}“ ist selbst eine Variante – variantOf geht nur über eine Ebene`, P(x, 'variantOf'));
        }
        if (typeof o.IPaddress === 'string' && o.IPaddress) { if (!ips.has(o.IPaddress)) ips.set(o.IPaddress, []); ips.get(o.IPaddress).push(x); }
        if (x.type === 'Interface' && !x.flows.length) add('hint', x.key, `${nm}: Interface ohne Datenfluss`, P(x));
        if (!M.eff(x, 'description')) add('hint', x.key, `${nm}: Beschreibung fehlt`, P(x));
        const seen = new Set();
        for (const r of x.srels) {
          if (M.resolve(r.obj.to) === x) add('error', x.key, `${nm}: Beziehung ${r.type} zeigt auf das System selbst`, P(r, 'to'));
          const k = r.type + '|' + r.obj.to;
          if (seen.has(k)) add('warn', x.key, `${nm}: Beziehung „${M.relLabel(r)}“ doppelt`, P(r));
          seen.add(k);
          if (r.duplicate) add('error', x.key, `${nm}: elementId „${r.id}“ mehrfach in systemRelations`, P(r, 'elementId'));
          if (r.type === 'runsOn' && r.target && !['Platform', 'Host'].includes(r.target.type)) add('warn', x.key, `${nm}: runsOn zeigt auf ${r.target.type} „${M.short(r.target)}“, erwartet Platform oder Host`, P(r, 'to'));
        }
      }
      for (const [ip, list] of ips) if (list.length > 1) list.forEach(x => add('warn', x.key, `IP-Adresse ${ip} mehrfach: ${list.map(M.short).join(', ')}`, P(x, 'IPaddress')));

      const cyc = (nodes, next, what, prop) => FY.checks.cycles(nodes, next).forEach(c => add('error', c[0].key, `Zyklus über ${what}: ${[...c, c[0]].map(M.short).join(' → ')}`, P(c[0], prop)));
      cyc(systems, x => { const p = M.resolve(x.obj.parent); return p && p.coll === 'Systems' ? [p] : []; }, 'parent', 'parent');
      cyc(M.list('Categories'), x => { const p = M.resolve(x.obj.parent); return p && p.coll === 'Categories' ? [p] : []; }, 'parent', 'parent');
      for (const t of ['runsOn', 'replaces']) cyc(systems, x => x.srels.filter(r => r.type === t && r.target && r.target !== x).map(r => r.target), t, 'systemRelations');

      for (const f of M.list('DataFlows')) {
        const itf = [f.a, f.b].find(e => e && e.type === 'Interface');
        if (itf && 'protocol' in f.obj) add('error', f.key, `„${M.short(f)}“: protocol ist nicht erlaubt, es gilt das Protokoll des Interface „${M.short(itf)}“`, P(f, 'protocol'));
        if (f.a && f.a === f.b) add('warn', f.key, `„${M.short(f)}“: Quelle und Ziel sind gleich`, P(f, 'to'));
        if (Array.isArray(f.obj.bwdtransformations) && f.obj.bwdtransformations.length && f.obj.bidirectional !== true) add('warn', f.key, `„${M.short(f)}“: bwdtransformations ohne bidirectional`, P(f, 'bwdtransformations'));
      }
      for (const dia of M.list('Diagrams')) {
        const seen = new Set();
        (Array.isArray(dia.obj.nodes) ? dia.obj.nodes : []).forEach((n, i) => {
          const t = n && M.resolve(n.elementRef);
          if (!t) return;
          if (!M.isBox(t)) add('error', dia.key, `Knoten ${i + 1} zeigt auf ${t.coll}, nicht auf System oder Kategorie`, P(dia, `nodes/${i}/elementRef`));
          if (seen.has(t)) add('warn', dia.key, `„${M.short(t)}“ hat mehrere Knoten – der erste gilt`, P(dia, `nodes/${i}`));
          seen.add(t);
        });
        (Array.isArray(dia.obj.edges) ? dia.obj.edges : []).forEach((e, i) => {
          const t = e && M.resolve(e.elementRef);
          if (t && !M.isLine(t)) add('error', dia.key, `Kante ${i + 1} zeigt auf ${t.coll}, nicht auf einen Datenfluss`, P(dia, `edges/${i}/elementRef`));
        });
      }
    });
  }
  return { run };
})();
