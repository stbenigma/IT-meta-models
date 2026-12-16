/*
 * checks.js – Befunde: Schema-Validierung + semantische Prüfungen.
 *
 * Die semantischen Regeln folgen metamodel-spec/validation/validate_semantics.py (Nummern in Klammern),
 * beschränkt auf das, was innerhalb EINER Datei prüfbar ist:
 *   (2) elementId je Liste eindeutig                          → Fehler
 *   (3) lokale Verweise auflösbar                              → Fehler (externe Verweise: Hinweis)
 *   (4) Zyklen über parent                                     → Fehler; über derivations → Warnung
 *   (5) doppelte Verweise in einer Liste (derivations)         → Warnung
 *   (6) name je Liste und Elternteil eindeutig                  → Warnung
 *   (7) $id entspricht dem Dateinamen                           → Warnung
 */
window.SE = window.SE || {};

SE.checks = (function () {
  const M = SE.model;
  let validator = null;

  function getValidator() {
    if (!validator) validator = SE.schemaValidator.create(Object.values(SE.schemas || {}));
    return validator;
  }

  /** Pfad (JSON-Pointer) → Elementschlüssel */
  function keyForPath(path) {
    const segs = path.split('/').slice(1);
    if (segs.length >= 2 && M.COLLS.includes(segs[0])) {
      const pos = Number(segs[1]);
      const e = M.list(segs[0]).find(x => x.pos === pos);
      if (e) return e.key;
    }
    return '#';
  }

  function run() {
    const doc = M.state.doc;
    const out = [];
    if (!doc) return out;
    const add = (level, key, message, path, source) => out.push({ level, key, message, path: path || '', source });

    // ---- 1. Schema ----
    try {
      for (const e of getValidator().validate(doc, SE.config.rootSchema))
        add('error', keyForPath(e.path), e.message, e.path, 'Schema');
    } catch (ex) {
      add('error', '#', 'Schema-Prüfung nicht möglich: ' + ex.message, '', 'Schema');
    }

    // ---- (2) eindeutige elementId ----
    for (const coll of M.COLLS) for (const e of M.list(coll)) {
      if (e.duplicate) add('error', e.key, `elementId „${e.id}“ kommt in ${coll} mehrfach vor`, `/${coll}/${e.pos}/elementId`, 'Semantik');
    }

    // ---- (3) Verweise ----
    M.walkRefs(h => {
      const p = '/' + h.path.join('/');
      const owner = keyForPath(p);
      if (!h.ref.local) { add('hint', owner, `Externer Verweis ${h.holder[h.prop]} wird hier nicht geprüft`, p, 'Semantik'); return; }
      if (!M.COLLS.includes(h.ref.coll)) { add('error', owner, `Verweis ${h.holder[h.prop]}: Liste „${h.ref.coll}“ gibt es in diesem Modell nicht`, p, 'Semantik'); return; }
      if (!M.state.entries.has(h.ref.key)) add('error', owner, `Verweis ${h.holder[h.prop]} zeigt ins Leere`, p, 'Semantik');
    });

    // ---- (4) Zyklen ----
    for (const e of M.state.entries.values()) {
      if (typeof e.obj.parent === 'string' && M.resolve(e.obj.parent) === e)
        add('error', e.key, 'parent verweist auf das Element selbst', `/${e.coll}/${e.pos}/parent`, 'Semantik');
      else if (e.cyclic) add('error', e.key, 'Zyklus in der parent-Hierarchie', `/${e.coll}/${e.pos}/parent`, 'Semantik');
    }
    derivationCycles().forEach(cyc => add('warn', cyc[0].key, 'Zyklus über derivations: ' + cyc.map(x => x.id).join(' → ') + ' → ' + cyc[0].id, '', 'Semantik'));

    // ---- (5) doppelte Verweise ----
    for (const e of M.state.entries.values()) {
      const ders = Array.isArray(e.obj.derivations) ? e.obj.derivations : [];
      const seen = new Map();
      ders.forEach((d, i) => {
        if (!d || typeof d.sourceElement !== 'string') return;
        const r = M.parseRef(d.sourceElement);
        const k = r && r.local ? r.key : d.sourceElement;
        if (seen.has(k)) add('warn', e.key, `derivations: Verweis ${d.sourceElement} doppelt (Einträge ${seen.get(k) + 1} und ${i + 1})`, `/${e.coll}/${e.pos}/derivations/${i}`, 'Semantik');
        else seen.set(k, i);
      });
    }

    // ---- (6) Namen eindeutig je Liste und Elternteil ----
    for (const coll of M.COLLS) {
      const groups = new Map();
      for (const e of M.list(coll)) {
        if (typeof e.obj.name !== 'string') continue;
        const g = (e.obj.parent || '') + '\u0000' + e.obj.name;
        if (groups.has(g)) add('warn', e.key, `Name „${e.obj.name}“ doppelt (wie ${groups.get(g).id})`, `/${coll}/${e.pos}/name`, 'Semantik');
        else groups.set(g, e);
      }
    }

    // ---- Verweise aus anderen Modellen im Ordner (nur wenn „Verwendung“ eingelesen) ----
    if (SE.refscan && SE.refscan.loaded()) {
      for (const f of SE.refscan.state.files) if (f.error) add('hint', '#', `Ordner „${SE.refscan.state.folder}“: ${f.name} – ${f.error}, übersprungen`, '', 'Verwendung');
      for (const it of SE.refscan.state.items) for (const t of it.targets)
        if (!M.state.entries.has(t.key))
          add('warn', '#', `${it.file}: ${it.type} „${it.name}“ verweist auf ${t.key} – diese Source gibt es hier nicht`, '', 'Verwendung');
    }

    // ---- (7) $id = Dateiname ----
    if (doc.$id && M.state.fileName && doc.$id !== M.state.fileName)
      add('warn', '#', `$id „${doc.$id}“ entspricht nicht dem Dateinamen „${M.state.fileName}“`, '/$id', 'Semantik');

    // gleiche Meldung an gleicher Stelle nur einmal (z. B. type-Fehler aus mehreren allOf-Zweigen)
    const seen = new Set();
    const unique = out.filter(f => { const k = f.level + f.path + f.message; if (seen.has(k)) return false; seen.add(k); return true; });
    const rank = { error: 0, warn: 1, hint: 2 };
    unique.sort((a, b) => rank[a.level] - rank[b.level]);
    return unique;
  }

  /** Zyklen im Graph der derivations (nur lokale, auflösbare Verweise, ohne Selbstverweise). */
  function derivationCycles() {
    const nodes = [...M.state.entries.values()];
    const adj = new Map(nodes.map(n => [n, (n.obj.derivations || []).map(d => d && M.resolve(d.sourceElement)).filter(t => t && t !== n)]));
    const color = new Map();
    const stack = [];
    const cycles = [];
    const seenSig = new Set();
    const dfs = n => {
      color.set(n, 1); stack.push(n);
      for (const t of adj.get(n)) {
        if (color.get(t) === 1) {
          const cyc = stack.slice(stack.indexOf(t));
          const sig = cyc.map(x => x.key).sort().join('|');
          if (!seenSig.has(sig)) { seenSig.add(sig); cycles.push(cyc); }
        } else if (!color.get(t)) dfs(t);
      }
      stack.pop(); color.set(n, 2);
    };
    nodes.forEach(n => { if (!color.get(n)) dfs(n); });
    return cycles;
  }

  return { run, keyForPath };
})();
