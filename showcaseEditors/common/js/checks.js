/*
 * checks.js – allgemeine Befunde für alle Showcase-Editoren (Schema + modellübergreifende Semantik).
 *
 * Regeln (Nummern wie metamodel-spec/validation/validate_semantics.py, soweit in einer Datei prüfbar):
 *   (1) Schema-Validierung gegen die eingebetteten Schemas                → Fehler
 *   (2) elementId je Liste eindeutig                                      → Fehler
 *   (3) lokale Verweise auflösbar                                         → Fehler
 *       externe Verweise: ohne Ordner Hinweis; mit Ordner Warnung, wenn Datei/Element fehlt
 *   (5) doppelte Verweise in sourceRefs                                   → Warnung
 *       noch „derivations“ (alter Name von sourceRefs)                     → Hinweis (Schema meldet den Fehler)
 *   (6) name je Liste und Elternteil eindeutig (Categories: je categoryType und Elternteil) → Warnung
 *   (7) $id entspricht dem Dateinamen                                     → Warnung
 *  (10) category (lokal) zeigt auf eine Category mit passendem categoryType (CATEGORY_TYPE_OF),
 *       parent einer Category auf eine Category gleichen categoryType       → Fehler
 *       fehlender categoryType meldet die Schema-Validierung.
 * Editorspezifische Regeln (Zyklen, Typ der Verweisziele …) ergänzt der jeweilige Editor.
 *
 *   const C = FY.checks.create({ model, schemas, rootSchema, extrefs })
 *   C.run(extra)   extra(add) fügt eigene Befunde hinzu; Ergebnis sortiert, ohne Dubletten
 *   Befund = { level: 'error'|'warn'|'hint', key, message, path, source }
 */
window.FY = window.FY || {};

FY.checks = (function () {
  /** Liste der Elemente → categoryType der Categories, auf die ihr „category“ zeigen darf (wie validate_semantics.py). */
  const CATEGORY_TYPE_OF = {
    Entities: 'Entity', Domains: 'Domain', DataObjects: 'DataObject',
    Sources: 'Source', Organisations: 'Organisation', Systems: 'System'
  };
  const categoryTypeOf = coll => CATEGORY_TYPE_OF[coll];

  function create(opts) {
    const M = opts.model;
    let validator = null;
    const getValidator = () => validator || (validator = FY.schemaValidator.create(Object.values(opts.schemas() || {})));

    /** JSON-Pointer → Elementschlüssel (oder '#') */
    function keyForPath(path) {
      const segs = String(path).split('/').slice(1);
      if (segs.length >= 2 && M.COLLS.includes(segs[0])) {
        const pos = Number(segs[1]);
        const e = M.list(segs[0]).find(x => x.pos === pos);
        if (e) return e.key;
      }
      return '#';
    }

    function run(extra) {
      const doc = M.state.doc;
      const out = [];
      if (!doc) return out;
      const add = (level, key, message, path, source) => out.push({ level, key, message, path: path || '', source: source || 'Semantik' });
      const X = opts.extrefs && opts.extrefs();

      // (1) Schema
      try {
        for (const e of getValidator().validate(doc, opts.rootSchema)) add('error', keyForPath(e.path), e.message, e.path, 'Schema');
      } catch (ex) { add('error', '#', 'Schema-Prüfung nicht möglich: ' + ex.message, '', 'Schema'); }

      // (2) eindeutige elementId
      for (const coll of M.COLLS) for (const e of M.list(coll))
        if (e.duplicate) add('error', e.key, `elementId „${e.id}“ kommt in ${coll} mehrfach vor`, `/${coll}/${e.pos}/elementId`);

      // (3) Verweise
      M.walkRefs(hit => {
        const p = '/' + hit.path.join('/');
        const owner = keyForPath(p);
        const v = hit.holder[hit.prop];
        if (!hit.ref.local) {
          if (!X || !X.loaded()) { add('hint', owner, `Externer Verweis ${v} – Ordner nicht gelesen, nicht geprüft`, p, 'Verweise'); return; }
          const r = X.resolve(v);
          if (r.status === 'nofile') add('warn', owner, `Verweis ${v}: Datei „${r.file}“ gibt es im Ordner „${X.state.folder}“ nicht`, p, 'Verweise');
          else if (r.status === 'missing') add('warn', owner, `Verweis ${v}: ${r.coll}/${r.id} gibt es in ${r.model.file} nicht`, p, 'Verweise');
          return;
        }
        if (hit.ref.id === '*') return; // Platzhalter „alle“
        if (!M.COLLS.includes(hit.ref.coll)) { add('error', owner, `Verweis ${v}: Liste „${hit.ref.coll}“ gibt es in diesem Modell nicht`, p); return; }
        if (!M.state.entries.has(hit.ref.key)) add('error', owner, `Verweis ${v} zeigt ins Leere`, p);
      });
      // nicht lesbare Dateien im Ordner
      if (X && X.loaded()) for (const f of X.state.files) if (f.error) add('hint', '#', `Ordner „${X.state.folder}“: ${f.name} – ${f.error}, übersprungen`, '', 'Verweise');
      // Verweise auf ganze Modelle (ohne #), z. B. "test-systemdiagram.json" – walkRefs erfasst nur "…#/…"
      if (X && X.loaded()) walkModelRefs(doc, (v, path) => {
        const r = X.resolve(v);
        if (r.status === 'nofile') add('warn', keyForPath('/' + path.join('/')), `Verweis ${v}: Datei gibt es im Ordner „${X.state.folder}“ nicht`, '/' + path.join('/'), 'Verweise');
      });

      // (5) doppelte Verweise in sourceRefs
      const SR = FY.docmodel.SOURCE_REFS;
      for (const e of M.state.entries.values()) {
        const seen = new Map();
        (Array.isArray(e.obj[SR]) ? e.obj[SR] : []).forEach((d, i) => {
          if (!d || typeof d.sourceElement !== 'string') return;
          const r = M.parseRef(d.sourceElement);
          const k = r && r.local ? r.key : d.sourceElement;
          if (seen.has(k)) add('warn', e.key, `${SR}: Verweis ${d.sourceElement} doppelt (Einträge ${seen.get(k) + 1} und ${i + 1})`, `/${e.coll}/${e.pos}/${SR}/${i}`);
          else seen.set(k, i);
        });
      }
      const legacy = M.legacySourceRefs ? M.legacySourceRefs() : 0;
      if (legacy) add('hint', '#', `${legacy} Objekt(e) verwenden noch „${FY.docmodel.LEGACY_SOURCE_REFS}“ – heisst jetzt „${SR}“. Umbenennen: Menü → „derivations → sourceRefs umbenennen“`, '', 'Schema');

      // (6) Namen eindeutig je Liste und Elternteil
      for (const coll of M.COLLS) {
        const groups = new Map();
        for (const e of M.list(coll)) {
          if (typeof e.obj.name !== 'string') continue;
          const g = (e.obj.parent || '') + '\u0000' + e.obj.name + '\u0000' + (e.obj.firstName || '') + '\u0000' + (e.obj.categoryType || '');
          if (groups.has(g)) add('warn', e.key, `Name „${e.obj.name}“ doppelt (wie ${groups.get(g).id})`, `/${coll}/${e.pos}/name`);
          else groups.set(g, e);
        }
      }

      // (10) Category-Typ: ein Element referenziert nur Categories seines Typs (nur lokale Verweise)
      for (const e of M.state.entries.values()) {
        const prop = e.coll === 'Categories' ? 'parent' : 'category';
        const want = e.coll === 'Categories' ? e.obj.categoryType : CATEGORY_TYPE_OF[e.coll];
        if (typeof want !== 'string' || typeof e.obj[prop] !== 'string') continue;
        const t = M.resolve(e.obj[prop]);
        if (!t || t.coll !== 'Categories' || typeof t.obj.categoryType !== 'string' || t.obj.categoryType === want) continue;
        add('error', e.key, `${prop} zeigt auf Kategorie „${M.label(t)}“ mit categoryType ${t.obj.categoryType}, erwartet ${want}`, `/${e.coll}/${e.pos}/${prop}`);
      }

      // (7) $id = Dateiname
      if (doc.$id && M.state.fileName && doc.$id !== M.state.fileName)
        add('warn', '#', `$id „${doc.$id}“ entspricht nicht dem Dateinamen „${M.state.fileName}“`, '/$id');

      if (extra) extra(add);

      const seen = new Set();
      const unique = out.filter(f => { const k = f.level + f.path + f.message; if (seen.has(k)) return false; seen.add(k); return true; });
      const rank = { error: 0, warn: 1, hint: 2 };
      unique.sort((a, b) => rank[a.level] - rank[b.level]);
      return unique;
    }

    /** Strings in Verweislisten, die eine ganze Datei meinen ("x.json") – nur in Listen namens elements. */
    function walkModelRefs(doc, fn) {
      const walk = (node, path) => {
        if (Array.isArray(node)) node.forEach((x, i) => {
          if (typeof x === 'string' && path[path.length - 1] === 'elements' && !x.includes('#')) fn(x, path.concat(i));
          else walk(x, path.concat(i));
        });
        else if (node && typeof node === 'object') for (const k of Object.keys(node)) walk(node[k], path.concat(k));
      };
      walk(doc, []);
    }

    return { run, keyForPath };
  }

  /** Zyklen in einem gerichteten Graphen: nodes [{key}], next(node) → [node]. Liefert Listen von Knoten. */
  function cycles(nodes, next) {
    const color = new Map(), stack = [], out = [], sigs = new Set();
    const dfs = n => {
      color.set(n, 1); stack.push(n);
      for (const t of next(n)) {
        if (color.get(t) === 1) {
          const cyc = stack.slice(stack.indexOf(t));
          const sig = cyc.map(x => x.key).sort().join('|');
          if (!sigs.has(sig)) { sigs.add(sig); out.push(cyc); }
        } else if (!color.get(t)) dfs(t);
      }
      stack.pop(); color.set(n, 2);
    };
    nodes.forEach(n => { if (!color.get(n)) dfs(n); });
    return out;
  }

  return { create, cycles, CATEGORY_TYPE_OF, categoryTypeOf };
})();
