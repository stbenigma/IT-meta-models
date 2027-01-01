/*
 * checks.js – allgemeine Befunde für alle Showcase-Editoren (Schema + modellübergreifende Semantik).
 *
 * Regeln (Nummern wie metamodel-spec/validation/validate_semantics.py, soweit in einer Datei prüfbar):
 *   (1) Schema-Validierung gegen die eingebetteten Schemas                → Fehler
 *   (2) elementId je Liste eindeutig                                      → Fehler
 *   (3) lokale Verweise auflösbar                                         → Fehler
 *       externe Verweise: ohne Ordner Hinweis; mit Ordner Warnung, wenn Datei/Element fehlt
 *       Listenverweis "[datei]#/Liste" (alle Elemente), lokal und extern gleich: nur an den Stellen LIST_REF_AT, Liste muss
 *       es geben                                                           → Fehler; leere Liste → Warnung
 *       früherer Platzhalter "#/Liste/*"                                   → Fehler
 *   (5) doppelte Verweise in sourceRefs                                   → Warnung
 *       noch „derivations“ (alter Name von sourceRefs)                     → Hinweis (Schema meldet den Fehler)
 *   (6) name je Liste und Elternteil eindeutig (Categories: je categoryType und Elternteil; Personen: name + firstName),
 *       auch in Unterlisten ohne elementId (keys, dataRelations, constraints …) innerhalb ihres Elements;
 *       verglichen ohne Gross/Klein und überzählige Leerzeichen; parent "eigeneDatei.json#/…" = "#/…";
 *       nur innerhalb der Datei (eines Modells)                              → Fehler
 *   (7) $id entspricht dem Dateinamen                                     → Warnung
 *  (10) category (lokal) zeigt auf eine Category mit passendem categoryType (CATEGORY_TYPE_OF),
 *       parent einer Category auf eine Category gleichen categoryType       → Fehler
 *       fehlender categoryType meldet die Schema-Validierung.
 *  (12) Numeric-Domäne mit totalDigits/fractDigits ohne eigenes exact, die über basedOn (mehrstufig, extern nur mit
 *       gelesenem Ordner) exact = false erbt                                → Fehler
 *       (das Schema prüft basedOn nicht; ein eigenes, abweichendes exact wird nicht gemeldet)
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
  /** Stellen, an denen ein Listenverweis "[datei]#/Liste" erlaubt ist (wie LIST_REF_AT in validate_semantics.py) */
  const LIST_REF_AT = /^\/(Rights|Responsibilities)\/\d+\/elements\/\d+$/;
  const categoryTypeOf = coll => CATEGORY_TYPE_OF[coll];
  /** Vergleichsform eines Namens (wie norm_name in validate_semantics.py): NFC, ohne Gross/Klein, Leerzeichen zusammengefasst */
  const normName = s => String(s).normalize('NFC').trim().split(/\s+/).join(' ').toLowerCase();
  /** Eigenschaften, deren Inhalt keine Elemente sind (wie SKIP_KEYS in validate_semantics.py) */
  const NAME_SKIP = new Set(['examples', 'description', 'notes', 'expression', 'syntaxRule', 'defaultValue', 'displayValue',
    'toolTip', 'shortDescr', 'default', 'const', 'pattern']);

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
      const addNoWildcard = (owner, v, p) => add('error', owner, `Verweis ${v}: Platzhalter „/*“ gibt es nicht mehr; alle Elemente einer Liste: ${v.slice(0, -2)}`, p);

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
        if (v.endsWith('/*')) { addNoWildcard(owner, v, p); return; }
        if (!hit.ref.local) {
          if (!X || !X.loaded()) { add('hint', owner, `Externer Verweis ${v} – Ordner nicht gelesen, nicht geprüft`, p, 'Verweise'); return; }
          const r = X.resolve(v);
          if (r.status === 'nofile') add('warn', owner, `Verweis ${v}: Datei „${r.file}“ gibt es im Ordner „${X.state.folder}“ nicht`, p, 'Verweise');
          else if (r.status === 'missing') add('warn', owner, `Verweis ${v}: ${r.coll}/${r.id} gibt es in ${r.model.file} nicht`, p, 'Verweise');
          return;
        }
        if (!M.COLLS.includes(hit.ref.coll)) { add('error', owner, `Verweis ${v}: Liste „${hit.ref.coll}“ gibt es in diesem Modell nicht`, p); return; }
        if (!M.state.entries.has(hit.ref.key)) add('error', owner, `Verweis ${v} zeigt ins Leere`, p);
      });
      // Listenverweise (alle Elemente einer Liste)
      M.walkRefs(hit => {
        const p = '/' + hit.path.join('/');
        const owner = keyForPath(p);
        const v = hit.holder[hit.prop];
        if (v.endsWith('/*')) { addNoWildcard(owner, v, p); return; }
        if (!LIST_REF_AT.test(p)) {
          // Web-Adressen mit "#/…" in freien Eigenschaften sind keine Verweise
          if (!/^https?:/i.test(v)) add('error', owner, `Verweis ${v} meint eine ganze Liste, hier ist nur ein einzelnes Element erlaubt (#/Liste/elementId)`, p);
          return;
        }
        const l = X && X.listInfo(v);
        if (!l || l.status === 'unscanned') add('hint', owner, `Externer Verweis ${v} – Ordner nicht gelesen, nicht geprüft`, p, 'Verweise');
        else if (l.status === 'nofile') add('warn', owner, `Verweis ${v}: Datei „${l.file}“ gibt es im Ordner „${X.state.folder}“ nicht`, p, 'Verweise');
        else if (l.status === 'problem') add('error', owner, `Verweis ${v}: ${l.problem}`, p);
        else if (!l.count) add('warn', owner, `Verweis ${v}: Liste ist leer, der Verweis meint zurzeit kein Element`, p);
      }, M.parseListRef);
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

      // (6) Namen eindeutig je Liste und Elternteil (normalisiert), auch in Unterlisten ohne elementId
      const parentKey = p => { if (typeof p !== 'string') return ''; const r = M.parseRef(p); return r && r.local ? r.key : p; };
      const groupKey = o => [o.categoryType || '', parentKey(o.parent || o.parentId), normName(o.name),
        typeof o.firstName === 'string' ? normName(o.firstName) : ''].join('\u0000');
      const hasName = o => o && typeof o === 'object' && !Array.isArray(o) && typeof o.name === 'string' && o.name.trim() !== '';
      for (const coll of M.COLLS) {
        const groups = new Map();
        for (const e of M.list(coll)) {
          if (!hasName(e.obj)) continue;
          const g = groupKey(e.obj);
          if (groups.has(g)) { const f = groups.get(g); add('error', e.key, `Name „${e.obj.name}“ doppelt (wie ${f.id || 'Eintrag ' + (f.pos + 1)}${f.obj.name !== e.obj.name ? ` „${f.obj.name}“` : ''})`, `/${coll}/${e.pos}/name`); }
          else groups.set(g, e);
        }
        // Unterlisten (keys, dataRelations, constraints …): Namen innerhalb des umgebenden Elements eindeutig
        for (const e of M.list(coll)) {
          const walk = (node, path) => {
            if (Array.isArray(node)) {
              const seen = new Map();
              node.forEach((x, i) => {
                if (!hasName(x)) return;
                const g = groupKey(x);
                if (seen.has(g)) add('error', e.key, `${M.label(e)}: Name „${x.name}“ doppelt in ${path[path.length - 1]} (Einträge ${seen.get(g) + 1} und ${i + 1})`, `/${coll}/${e.pos}/${path.join('/')}/${i}/name`);
                else seen.set(g, i);
              });
              node.forEach((x, i) => walk(x, path.concat(i)));
            } else if (node && typeof node === 'object') {
              for (const k of Object.keys(node)) if (!NAME_SKIP.has(k)) walk(node[k], path.concat(k));
            }
          };
          walk(e.obj, []);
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

      // (12) totalDigits/fractDigits gegen geerbtes exact = false (wie check_inherited_exact in validate_semantics.py)
      if (M.COLLS.includes('Domains')) for (const e of M.list('Domains')) {
        const o = e.obj;
        if (o.domainType !== 'Numeric' || 'exact' in o || typeof o.basedOn !== 'string') continue;
        const digits = ['totalDigits', 'fractDigits'].filter(p => p in o);
        if (!digits.length) continue;
        const inh = inheritedProp(o, 'exact', X);
        if (inh && inh.value === false)
          add('error', e.key, `Domäne ${e.id || M.label(e)}: ${digits.join(', ')} gesetzt, erbt aber exact = false von ${inh.id}${inh.file ? ' in ' + inh.file : ''} (exact hier nicht angegeben; das Schema prüft basedOn nicht) – ${digits.join(', ')} entfernen oder exact in dieser Domäne angeben`, `/Domains/${e.pos}/${digits[0]}`);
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

    /** Basis-Domäne von obj (basedOn), file = Datei, in der obj steht (null = eigene). Externe nur mit gelesenem Ordner. */
    function baseOf(obj, file, X) {
      const ref = obj && obj.basedOn;
      if (typeof ref !== 'string' || !ref.includes('#')) return null;
      const full = file && ref.startsWith('#') ? file + ref : ref;
      const r = M.parseRef(full);
      if (r && r.local) { const t = M.resolve(r.key); return t ? { obj: t.obj, id: t.id, file: null } : null; }
      if (!X || !X.loaded()) return null;
      const x = X.resolve(full);
      if (x.local) { const t = M.resolve('#' + full.split('#')[1]); return t ? { obj: t.obj, id: t.id, file: null } : null; }
      return x.status === 'ok' && x.kind === 'element' ? { obj: x.obj, id: x.id, file: x.file } : null;
    }
    /** Wert von prop entlang basedOn (ohne obj selbst), zyklenfest → { value, id, file } oder null */
    function inheritedProp(obj, prop, X) {
      const seen = new Set([obj]);
      let cur = { obj, file: null };
      for (;;) {
        cur = baseOf(cur.obj, cur.file, X);
        if (!cur || seen.has(cur.obj)) return null;
        seen.add(cur.obj);
        if (prop in cur.obj) return { value: cur.obj[prop], id: cur.id, file: cur.file };
      }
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

  return { create, cycles, CATEGORY_TYPE_OF, categoryTypeOf, normName };
})();
