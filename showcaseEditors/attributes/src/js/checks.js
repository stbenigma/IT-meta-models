/*
 * checks.js – Befunde des Attribute-Editors.
 *
 * Allgemein (common/js/checks.js): Schema (ganze Datei), eindeutige elementId, Verweise (lokal und – mit Ordner –
 * extern), doppelte sourceRefs, Namen je Liste und parent eindeutig, $id = Dateiname.
 * Zusätzlich hier:
 *   parent zeigt weder auf eine Entität noch auf eine Domäne; domain zeigt nicht auf eine Domäne                → Fehler
 *   parent zeigt auf eine Domäne, die keine Gruppen-Domäne ist                                                  → Warnung
 *   Schlüssel (Entities.keys) enthält ein Attribut einer fremden Entität (nicht eigen, nicht geerbt)
 *     bzw. eine Beziehung, die nicht an der Entität hängt                                                       → Fehler
 *   Schlüssel enthält ein Element doppelt; Schlüssel ohne Elemente; Schlüsselname doppelt                       → Warnung
 *   Schlüssel enthält ein mehrfaches (repeated) Attribut                                                        → Warnung
 *   calculated.elements verweist auf das Attribut selbst; Berechnung ohne formulae und description              → Warnung/Hinweis
 *   key einer Gruppen-Domäne zeigt auf ein Attribut, das kein Teil der Gruppe ist                              → Warnung
 *   displaySeq doppelt in einer Entität                                                                         → Hinweis
 *   Attribut ohne domain                                                                                        → Hinweis
 */
window.AE = window.AE || {};

AE.checks = (function () {
  const M = AE.model;
  const base = FY.checks.create({ model: M, schemas: () => AE.schemas, rootSchema: AE.config.rootSchema, extrefs: () => AE.ext });

  function run() {
    return base.run(add => {
      const P = (e, prop) => `/${e.coll}/${e.pos}` + (prop !== undefined ? '/' + prop : '');

      for (const a of M.list('Attributes')) {
        const o = a.obj;
        const p = M.resolve(o.parent);
        if (p && p.coll !== 'Entities' && p.coll !== 'Domains') add('error', a.key, `parent zeigt auf ${p.coll}, erlaubt sind Entität oder Domäne`, P(a, 'parent'));
        if (p && p.coll === 'Domains' && p.obj.domainType !== 'Group') add('warn', a.key, `parent ist die Domäne „${M.short(p)}“ vom Typ ${p.obj.domainType || '?'} – Attribute gehören nur zu Gruppen-Domänen`, P(a, 'parent'));
        const d = M.resolve(o.domain);
        if (d && d.coll !== 'Domains') add('error', a.key, `domain zeigt auf ${d.coll}, nicht auf eine Domäne`, P(a, 'domain'));
        if (o.domain === undefined) add('hint', a.key, 'ohne domain – Wertebereich nicht festgelegt', P(a));
        const c = o.calculated;
        if (c && typeof c === 'object') {
          if (Array.isArray(c.elements) && c.elements.some(r => M.resolve(r) === a)) add('warn', a.key, 'calculated.elements verweist auf das Attribut selbst', P(a, 'calculated/elements'));
          if (!c.formulae && !c.description) add('hint', a.key, 'calculated ohne formulae und description', P(a, 'calculated'));
        }
      }

      for (const x of M.list('Entities')) {
        const keys = Array.isArray(x.obj.keys) ? x.obj.keys : [];
        const names = new Map();
        keys.forEach((k, ki) => {
          if (!k || typeof k !== 'object') return;
          const kp = P(x, 'keys/' + ki);
          const kn = k.name || `Schlüssel ${ki + 1}`;
          if (typeof k.name === 'string') { if (names.has(k.name)) add('warn', x.key, `Schlüsselname „${k.name}“ doppelt in Entität „${M.short(x)}“`, kp + '/name'); else names.set(k.name, ki); }
          const els = Array.isArray(k.elements) ? k.elements : [];
          if (!els.length) add('warn', x.key, `Schlüssel „${kn}“ der Entität „${M.short(x)}“ hat keine Elemente`, kp);
          const seen = new Set();
          els.forEach((r, i) => {
            const t = M.resolve(r);
            if (!t) return;
            if (seen.has(t)) add('warn', x.key, `Schlüssel „${kn}“: ${M.short(t)} doppelt`, `${kp}/elements/${i}`);
            seen.add(t);
            if (t.coll === 'Attributes') {
              if (!M.keyMayUse(x, t.owner)) add('error', t.key, `Schlüssel „${kn}“ der Entität „${M.short(x)}“ enthält dieses Attribut, es gehört aber zu ${t.owner ? `„${M.short(t.owner)}“` : 'keiner Entität'} (weder eigen noch geerbt)`, `${kp}/elements/${i}`);
              if (t.obj.repeated === true) add('warn', t.key, `mehrfaches Attribut (repeated) im Schlüssel „${kn}“ der Entität „${M.short(x)}“`, `${kp}/elements/${i}`);
            } else if (t.coll === 'Relations') {
              if (!x.rels.some(z => z.rel === t)) add('error', x.key, `Schlüssel „${kn}“: Beziehung ${t.id} hängt nicht an „${M.short(x)}“`, `${kp}/elements/${i}`);
            }
          });
        });
        const seqs = new Map();
        for (const a of x.attrs) {
          const s = a.obj.displaySeq;
          if (!Number.isInteger(s)) continue;
          if (seqs.has(s)) add('hint', a.key, `displaySeq ${s} doppelt in „${M.short(x)}“ (wie ${M.short(seqs.get(s))})`, P(a, 'displaySeq'));
          else seqs.set(s, a);
        }
      }

      for (const d of M.list('Domains')) {
        const t = M.resolve(d.obj.key);
        if (t && t.coll === 'Attributes' && t.owner !== d) add('warn', t.key, `key der Gruppen-Domäne „${M.short(d)}“ zeigt auf dieses Attribut, es ist aber kein Teil der Gruppe`, P(d, 'key'));
      }
    });
  }

  return { run };
})();
