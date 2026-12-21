/*
 * checks.js – Befunde des Informationsmodell-Editors.
 *
 * Allgemein (common/js/checks.js): Schema (ganze Datei), eindeutige elementId, Verweise (lokal und – mit Ordner –
 * extern), doppelte sourceRefs, Namen je Liste und parent eindeutig, Kategorie-Typ, $id = Dateiname.
 * Modellierungsregeln (wie im bisherigen Editor, Whitepaper):
 *   Entitätsname doppelt (ohne Gross/klein)                                     → Fehler
 *   Attributname in einer Entität doppelt; Attribut ohne Name                    → Fehler
 *   Beziehung ohne Verb (assocText) in beiden Leserichtungen                    → Fehler
 *   Beziehung mit nur einem Verb (eine Leserichtung ohne assocText)             → Warnung
 *   schwaches Verb (config.weakVerbs)                                            → Warnung
 *   Entität ohne Beschreibung; „Lonely wolf“ (keine Beziehung, kein Sub-/Supertyp) → Warnung
 *   „Egomaniac“ (mehr als egoMaxRels Beziehungen oder egoMaxAttrs Attribute)     → Warnung
 *   Entität ohne Beispiele; ohne fachlichen Schlüssel (ausser Subtypen)          → Hinweis
 * Zusätzlich aus dem Schema-Text:
 *   Attribut-parent zeigt nicht auf eine Entität bzw. Gruppen-Domäne; domain nicht auf eine Domäne → Fehler
 *   Beziehungsende zeigt nicht auf eine Entität; beide Enden inherits            → Fehler
 *   Vererbung nicht 1:1 bzw. Supertyp-Ende nicht Pflicht (inboxArc)              → Warnung
 *   Supertyp-Zyklus; mehrere Supertypen (nur im ersten verschachtelt)          → Fehler / Hinweis
 *   Bogen (arcNumber) mit nur einem Ende; Enden eines Bogens teils Pflicht, teils optional → Warnung
 *   Schlüssel ohne Elemente; Schlüssel mit fremdem Attribut / nicht anhängender Beziehung → Warnung / Fehler
 *   Diagramm: Knoten/Kante zeigt auf etwas anderes als Entität/Beziehung; doppelter Knoten → Fehler / Warnung
 *
 * Befunde der Modellierungsregeln tragen eine id (Regel + elementIds + betroffener Text). Warnungen und Hinweise
 * lassen sich quittieren; quittierte ids stehen in additionalProps des Modells unter config.acceptedProp.
 */
window.IM = window.IM || {};

IM.checks = (function () {
  const M = IM.model;
  const cfg = IM.config;
  const base = FY.checks.create({ model: M, schemas: () => IM.schemas, rootSchema: cfg.rootSchema, extrefs: () => IM.ext });

  let ids = new Map();
  function run() {
    return base.run(add0 => {
      ids = new Map();
      const addR = (level, key, message, path, id) => {
        add0(level, key, message, path, id ? 'Modellierung' : 'Semantik');
        if (id) ids.set(level + path + message, id);
      };
      const P = (e, prop) => `/${e.coll}/${e.pos}` + (prop !== undefined ? '/' + prop : '');
      const ents = M.list('Entities');

      // Namen der Entitäten
      const names = new Map();
      for (const x of ents) {
        const n = (x.obj.name || '').trim().toLowerCase();
        if (!n) { addR('error', x.key, 'Entität ohne Name', P(x, 'name'), 'noName:' + x.id); continue; }
        if (!names.has(n)) names.set(n, []);
        names.get(n).push(x);
      }
      for (const list of names.values()) if (list.length > 1) list.forEach(x => addR('error', x.key, `Der Name „${x.obj.name}“ ist mehrfach vergeben`, P(x, 'name'), 'dupEnt:' + x.id));

      for (const x of ents) {
        const en = M.short(x);
        const an = new Map();
        for (const a of x.attrs) {
          const n = (a.obj.name || '').trim().toLowerCase();
          if (!n) { addR('error', a.key, `${en}: Attribut ohne Name`, P(a, 'name'), 'attrNoName:' + a.id); continue; }
          if (!an.has(n)) an.set(n, []);
          an.get(n).push(a);
        }
        for (const list of an.values()) if (list.length > 1) addR('error', x.key, `${en}: Attributname „${list[0].obj.name}“ kommt ${list.length}× vor`, P(list[1], 'name'), 'dupAttr:' + x.id + ':' + list[0].obj.name.toLowerCase());
        if (!(x.obj.description || '').trim()) addR('warn', x.key, `${en}: Beschreibung fehlt`, P(x), 'noDesc:' + x.id);
        const nr = M.plainRels(x).length;
        if (nr + x.subs.length + x.supers.length === 0) addR('warn', x.key, `${en}: „Lonely wolf“ – keine Beziehung zu anderen Entitäten`, P(x), 'lonely:' + x.id);
        if (nr > cfg.egoMaxRels || x.attrs.length > cfg.egoMaxAttrs)
          addR('warn', x.key, `${en}: „Egomaniac“ – ${nr} Beziehungen, ${x.attrs.length} Attribute (gut: 2–${cfg.egoMaxRels} / 5–${cfg.egoMaxAttrs})`, P(x), 'ego:' + x.id);
        if (!(Array.isArray(x.obj.examples) && x.obj.examples.length)) addR('hint', x.key, `${en}: keine Beispiele`, P(x), 'noEx:' + x.id);
        if (!x.supers.length && !(Array.isArray(x.obj.keys) && x.obj.keys.some(k => k && Array.isArray(k.elements) && k.elements.length)))
          addR('hint', x.key, `${en}: kein fachlicher Schlüssel definiert`, P(x), 'noKey:' + x.id);
        if (x.supers.length > 1) addR('hint', x.key, `${en}: ${x.supers.length} Supertypen (${x.supers.map(M.short).join(', ')}) – im Diagramm nur in „${x.sup ? M.short(x.sup) : '?'}“ verschachtelt`, P(x));
        if (x.supers.length && !x.sup) addR('error', x.key, `${en}: Supertyp-Zyklus (${M.supersAll(x).map(M.short).join(' → ')})`, P(x));

        // Schlüssel
        (Array.isArray(x.obj.keys) ? x.obj.keys : []).forEach((k, ki) => {
          if (!k || typeof k !== 'object') return;
          const kn = k.name || `Schlüssel ${ki + 1}`;
          const els = Array.isArray(k.elements) ? k.elements : [];
          if (!els.length) addR('warn', x.key, `${en}: Schlüssel „${kn}“ hat keine Elemente`, P(x, 'keys/' + ki));
          els.forEach((v, i) => {
            const t = M.resolve(v);
            if (!t) return;
            if (t.coll === 'Attributes' && t.owner !== x && !M.supersAll(x).includes(t.owner))
              addR('error', x.key, `${en}: Schlüssel „${kn}“ enthält „${M.qualified(t)}“ – weder eigenes noch geerbtes Attribut`, P(x, `keys/${ki}/elements/${i}`));
            if (t.coll === 'Relations' && !x.rels.some(z => z.rel === t))
              addR('error', x.key, `${en}: Schlüssel „${kn}“ enthält Beziehung ${t.id}, die nicht an der Entität hängt`, P(x, `keys/${ki}/elements/${i}`));
          });
        });

        // Bögen
        for (const arc of M.arcsAt(x)) {
          if (arc.ends.length < 2) addR('warn', x.key, `${en}: Bogen ${arc.no} hat nur eine Beziehung`, P(x), 'arc1:' + x.id + ':' + arc.no);
          const mand = new Set(arc.ends.map(z => M.end(z.rel, z.side).mandatory === true));
          if (mand.size > 1) addR('warn', x.key, `${en}: Bogen ${arc.no} – Enden teils Pflicht, teils optional (alle gleich verlangt)`, P(x), 'arcMix:' + x.id + ':' + arc.no);
        }
      }

      for (const a of M.list('Attributes')) {
        const p = M.resolve(a.obj.parent);
        if (p && p.coll !== 'Entities' && !(p.coll === 'Domains')) addR('error', a.key, `parent zeigt auf ${p.coll}, erlaubt sind Entität oder Gruppen-Domäne`, P(a, 'parent'));
        const d = M.resolve(a.obj.domain);
        if (d && d.coll !== 'Domains') addR('error', a.key, `domain zeigt auf ${d.coll}, nicht auf eine Domäne`, P(a, 'domain'));
      }

      for (const r of M.list('Relations')) {
        const o = r.obj;
        for (const side of ['fwd', 'bwd']) {
          const en = M.end(r, side);
          const t = M.resolve(en.entity);
          if (t && t.coll !== 'Entities') addR('error', r.key, `${side}.entity zeigt auf ${t.coll}, nicht auf eine Entität`, P(r, side + '/entity'));
        }
        if (o.fwd && o.bwd && o.fwd.inherits === true && o.bwd.inherits === true) addR('error', r.key, 'beide Enden mit inherits – nur ein Ende kann erben', P(r));
        if (r.sub) {
          const s = M.end(r, r.subSide), u = M.end(r, M.otherSide(r.subSide));
          if (s.cardinality !== '1' || u.cardinality !== '1') addR('warn', r.key, `Vererbung ${M.relLabel(r)}: verlangt 1:1 (cardinality „1“ an beiden Enden)`, P(r));
          if (u.inboxArc === true && s.mandatory !== true) addR('warn', r.key, `Vererbung ${M.relLabel(r)}: der Subtyp ist immer ein Supertyp – Subtyp-Ende muss Pflicht sein`, P(r, r.subSide + '/mandatory'));
          continue;
        }
        if (!r.a || !r.b) continue;
        const verbs = { fwd: (M.end(r, 'fwd').assocText || '').trim(), bwd: (M.end(r, 'bwd').assocText || '').trim() };
        if (!verbs.fwd && !verbs.bwd) addR('error', r.key, `${M.short(r.a)} — ${M.short(r.b)}: Beziehung ohne Verb ist sinnlos`, P(r, 'fwd/assocText'), 'relNoVerb:' + r.id);
        for (const [side, x, y] of [['fwd', r.a, r.b], ['bwd', r.b, r.a]]) {
          const v = verbs[side];
          if (!v) { if (verbs[M.otherSide(side)]) addR('warn', r.key, `${M.short(x)} → ${M.short(y)}: nur ein Verb – Leserichtung ${side} ohne Verb`, P(r, side + '/assocText'), 'relOneVerb:' + r.id + ':' + side); }
          else if (cfg.weakVerbs.includes(v.toLowerCase()))
            addR('warn', r.key, `${M.short(x)} „${v}“ ${M.short(y)}: schwaches Verb – einen präzisen Zustand beschreiben, z. B. „besteht aus“, „basiert auf“`, P(r, side + '/assocText'), 'relWeak:' + r.id + ':' + side + ':' + v.toLowerCase());
        }
      }

      for (const dia of M.list('Diagrams')) {
        const seen = new Set();
        (Array.isArray(dia.obj.nodes) ? dia.obj.nodes : []).forEach((n, i) => {
          const t = n && M.resolve(n.elementRef);
          if (t && t.coll !== 'Entities') addR('error', dia.key, `Knoten ${i + 1} zeigt auf ${t.coll}, nicht auf eine Entität`, P(dia, `nodes/${i}/elementRef`));
          if (t) { if (seen.has(t)) addR('warn', dia.key, `„${M.short(t)}“ hat mehrere Knoten – der erste gilt`, P(dia, `nodes/${i}`)); seen.add(t); }
        });
        (Array.isArray(dia.obj.edges) ? dia.obj.edges : []).forEach((e, i) => {
          const t = e && M.resolve(e.elementRef);
          if (t && t.coll !== 'Relations') addR('error', dia.key, `Kante ${i + 1} zeigt auf ${t.coll}, nicht auf eine Beziehung`, P(dia, `edges/${i}/elementRef`));
        });
      }
    }).map(f => { const id = ids.get(f.level + f.path + f.message); return id ? Object.assign(f, { id }) : f; });
  }

  /* ---------------- Quittieren ---------------- */
  function acceptedList() {
    const ap = M.state.doc && Array.isArray(M.state.doc.additionalProps) ? M.state.doc.additionalProps : [];
    for (const p of ap) if (p && Array.isArray(p[cfg.acceptedProp])) return p[cfg.acceptedProp];
    return [];
  }
  const isAccepted = f => !!f.id && f.level !== 'error' && acceptedList().includes(f.id);
  function setAccepted(f, on) {
    if (!f.id || f.level === 'error') return;
    M.update('#', (doc, ins) => {
      let holder = (Array.isArray(doc.additionalProps) ? doc.additionalProps : []).find(p => p && Array.isArray(p[cfg.acceptedProp]));
      if (on) {
        if (!holder) { holder = { [cfg.acceptedProp]: [] }; if (Array.isArray(doc.additionalProps)) doc.additionalProps.push(holder); else ins(doc, 'additionalProps', [holder]); }
        if (!holder[cfg.acceptedProp].includes(f.id)) holder[cfg.acceptedProp].push(f.id);
      } else if (holder) {
        holder[cfg.acceptedProp] = holder[cfg.acceptedProp].filter(x => x !== f.id);
        if (!holder[cfg.acceptedProp].length) {
          delete holder[cfg.acceptedProp];
          if (!Object.keys(holder).length) doc.additionalProps.splice(doc.additionalProps.indexOf(holder), 1);
          if (!doc.additionalProps.length) delete doc.additionalProps;
        }
      }
    });
  }

  return { run, isAccepted, setAccepted, acceptedList };
})();
