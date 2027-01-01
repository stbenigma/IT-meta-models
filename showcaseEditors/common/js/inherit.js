/*
 * inherit.js – was eine Vererbung (Beziehung im InformationModel, deren eines Ende „inherits: true“ trägt) bedeutet.
 * Eine Regel für alle Editoren; tools/json2excel.py (_inherit_kinds) bildet sie in Python nach – bei Änderungen beide anpassen.
 *
 *   sub   Subtyp   1:1, beide Enden Pflicht. Bei mehreren Subtypen liegt das Supertyp-Ende in einem Bogen (arcNumber);
 *                  ein einziger Subtyp braucht keinen Bogen, er ist zu nichts exklusiv.
 *   role  Rolle    1:1, erbendes Ende (Rolle) Pflicht, anderes Ende optional (mit oder ohne Bogen).
 *   open  offen    alles andere mit inherits; r.kindIssue nennt den Grund.
 *
 *   FY.inherit.ends(r, a, b)          r.sub / r.super / r.subSide setzen (a, b: Einträge der Entitäten an fwd, bwd)
 *   FY.inherit.classify(rels, ents)   danach: r.kind, r.kindIssue und je Entität x.inh { subOf, superOf, roleOf, hasRoles,
 *                                     openOf, openSubs } mit Einträgen {ent, rel}
 *   FY.inherit.isFull(r)              1:1, beide Enden Pflicht, ein Ende erbt (Subtyp, sofern die Exklusivität geklärt ist)
 *   FY.inherit.LABELS                 Anzeigetexte zu x.inh
 */
window.FY = window.FY || {};

FY.inherit = (function () {
  const LABELS = { subOf: 'is Subtype of', superOf: 'is Supertype of', roleOf: 'is Role of', hasRoles: 'has Roles',
    openOf: 'erbt von (weder Subtyp noch Rolle)', openSubs: 'vererbt an (weder Subtyp noch Rolle)' };
  const LISTS = { sub: ['subOf', 'superOf'], role: ['roleOf', 'hasRoles'], open: ['openOf', 'openSubs'] };

  function ends(r, a, b) {
    const f = r.obj.fwd && r.obj.fwd.inherits === true, w = r.obj.bwd && r.obj.bwd.inherits === true;
    r.subSide = f && !w ? 'fwd' : w && !f ? 'bwd' : null;
    r.sub = r.subSide === 'fwd' ? a : r.subSide ? b : null;
    r.super = r.subSide === 'fwd' ? b : r.subSide ? a : null;
  }
  const supEnd = r => r.obj[r.subSide === 'fwd' ? 'bwd' : 'fwd'] || {};
  const oneToOne = r => r.obj.fwd.cardinality === '1' && r.obj.bwd.cardinality === '1';
  const isFull = r => !!(r.sub && r.super && r.sub !== r.super && oneToOne(r) && r.obj[r.subSide].mandatory === true && supEnd(r).mandatory === true);

  function issue(r, fulls) {
    const u = supEnd(r);
    if (r.sub === r.super) return 'die Entität erbt von sich selbst';
    if (!oneToOne(r)) return 'verlangt 1:1 (cardinality „1“ an beiden Enden)';
    if (r.obj[r.subSide].mandatory !== true) return 'das erbende Ende muss Pflicht sein';
    if (u.mandatory !== true) return u.inboxArc === true ? 'inboxArc verlangt einen Subtyp, das Supertyp-Ende ist aber optional (Rolle)' : null;
    if (!Number.isInteger(u.arcNumber) && fulls.get(r.super) > 1) return 'mehrere Subtypen, aber diese Beziehung liegt am Supertyp in keinem Bogen (arcNumber)';
    return null;
  }
  function classify(rels, ents) {
    for (const x of ents) x.inh = { subOf: [], superOf: [], roleOf: [], hasRoles: [], openOf: [], openSubs: [] };
    const fulls = new Map();
    for (const r of rels) if (isFull(r)) fulls.set(r.super, (fulls.get(r.super) || 0) + 1);
    for (const r of rels) {
      r.kind = r.kindIssue = null;
      if (!r.sub || !r.super) continue;
      r.kindIssue = issue(r, fulls);
      r.kind = r.kindIssue ? 'open' : isFull(r) ? 'sub' : 'role';
      const [up, down] = LISTS[r.kind];
      r.sub.inh[up].push({ ent: r.super, rel: r });
      r.super.inh[down].push({ ent: r.sub, rel: r });
    }
  }
  return { LABELS, ends, classify, isFull };
})();
