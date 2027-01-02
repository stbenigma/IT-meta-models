/*
 * extrefs.js – Verweise in andere Modelle (Dateien) auflösen, für alle Showcase-Editoren.
 *
 * Ein Browser darf den Ordner der geöffneten Datei nicht von sich aus lesen. Deshalb wird der Ordner einmal
 * gewählt (FY.folder); alle *.json darin werden gelesen und hier indexiert. Danach gilt:
 *
 *   resolve("test-systems.json#/Systems/SYST0001")   → Element (Name, Typ, Beschreibung, Kontext)
 *   resolve("test-systemdiagram.json")               → ganzes Modell
 *   resolve("testsources.json#/Sources")             → alle Elemente der Liste
 *   listInfo("testsources.json#/Sources")            → dasselbe mit Anzeigetext, auch für lokale Listen ("#/Roles")
 *   incomingFor("#/Posts/CEO")                       → Stellen in ANDEREN Dateien, die auf dieses Element zeigen
 *
 * Gefunden wird eine Datei über ihren Dateinamen (ohne Pfad) oder über ihr $id. Nichts davon wird gespeichert,
 * andere Dateien werden nie verändert.
 *
 *   const X = FY.extrefs.create({ model, elementTypes })
 */
window.FY = window.FY || {};

FY.extrefs = (function () {
  const basename = p => String(p || '').split(/[\\/]/).pop();
  const ptrUnesc = s => s.replace(/~1/g, '/').replace(/~0/g, '~');

  function create(opts) {
    const M = opts.model;
    const types = opts.elementTypes || {};
    const state = { folder: null, dirHandle: null, files: [], docs: new Map(), incoming: [], scannedAt: null };

    function ownNames() {
      const s = new Set();
      if (M.state.fileName) s.add(M.state.fileName);
      if (M.state.doc && M.state.doc.$id) s.add(basename(M.state.doc.$id));
      return s;
    }

    /** Ordnerinhalt übernehmen. files: [{name, text}], skipped: [{name, reason}] */
    function load(folderName, files, skipped, dirHandle) {
      state.folder = folderName;
      state.dirHandle = dirHandle || null;
      state.files = (skipped || []).map(x => ({ name: x.name, error: 'nicht lesbar – ' + x.reason }));
      state.docs = new Map();
      state.incoming = [];
      const own = ownNames();
      for (const f of files) {
        if (own.has(f.name)) continue;
        let doc;
        try { doc = JSON.parse(f.text); }
        catch (ex) { state.files.push({ name: f.name, error: 'kein gültiges JSON' }); continue; }
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { state.files.push({ name: f.name, error: 'oberste Ebene ist kein Objekt' }); continue; }
        const info = { name: f.name, modelName: doc.name || f.name, modelType: doc.modelType || '', doc, id: doc.$id ? basename(doc.$id) : null };
        state.files.push(info);
        state.docs.set(f.name, info);
      }
      for (const info of state.docs.values()) if (info.id && !state.docs.has(info.id)) state.docs.set(info.id, info);
      collectIncoming(own);
      state.scannedAt = new Date();
      FY.bus.emit('refs');
    }

    function clear() {
      Object.assign(state, { folder: null, dirHandle: null, files: [], docs: new Map(), incoming: [], scannedAt: null });
    }
    const loaded = () => !!state.scannedAt;

    /** Typbezeichnung einer Liste (z. B. Systems → System) */
    const typeOf = coll => types[coll] || coll || 'Modell';

    /**
     * Verweis auflösen. Ergebnis:
     *   { local:true }                                   lokaler Verweis (Sache des Editors)
     *   { status:'unscanned', file }                     Ordner noch nicht gelesen
     *   { status:'nofile', file }                        Datei nicht im Ordner
     *   { status:'missing', file, coll, id, model }      Datei da, Element nicht
     *   { status:'ok', kind:'model'|'element'|'all', file, model, coll, id, name, type, description, context, obj, count }
     */
    function resolve(ref) {
      if (typeof ref !== 'string') return { status: 'invalid' };
      const at = ref.indexOf('#');
      const file = at < 0 ? ref : ref.slice(0, at);
      const ptr = at < 0 ? '' : ref.slice(at + 1);
      if (!file || ownNames().has(basename(file))) return { local: true };
      if (!loaded()) return { status: 'unscanned', file };
      const info = state.docs.get(basename(file));
      if (!info) return { status: 'nofile', file };
      const model = { file: info.name, name: info.modelName, type: info.modelType };
      if (!ptr || ptr === '/') return { status: 'ok', kind: 'model', file, model, name: info.modelName, type: info.modelType || 'Modell', description: info.doc.description || '' };
      const segs = ptr.split('/').slice(1).map(ptrUnesc);
      if (segs.length === 1) {
        const l = listInfo(ref);
        if (!l || l.status !== 'ok') return { status: 'missing', file, model, coll: segs[0], id: '' };
        return { status: 'ok', kind: 'all', file, model, coll: l.coll, name: l.text, type: 'Liste', count: l.count, description: '' };
      }
      if (segs.length === 2 && Array.isArray(info.doc[segs[0]])) {
        const [coll, id] = segs;
        const arr = info.doc[coll];
        const obj = arr.find(x => x && x.elementId === id);
        if (!obj) return { status: 'missing', file, model, coll, id };
        const parent = typeof obj.parent === 'string' ? local(info.doc, obj.parent) : null;
        return { status: 'ok', kind: 'element', file, model, coll, id, obj, name: obj.name || id, type: typeOf(coll),
          description: obj.shortDescr || obj.description || '', context: parent ? 'in ' + (parent.name || parent.elementId) : '' };
      }
      // allgemeiner JSON-Pointer
      let node = info.doc;
      for (const s of segs) { if (node && typeof node === 'object' && s in node) node = node[s]; else return { status: 'missing', file, model, coll: segs[0], id: segs.slice(1).join('/') }; }
      return { status: 'ok', kind: 'element', file, model, coll: segs[0], id: segs.slice(1).join('/'), obj: node,
        name: (node && (node.name || node.elementId)) || segs[segs.length - 1], type: typeOf(segs[0]), description: (node && node.description) || '' };
    }

    /**
     * Listenverweis "[datei]#/<Liste>" = alle Elemente der Liste, lokal und extern gleich behandelt. null = kein Listenverweis.
     *   { status:'ok'|'problem'|'unscanned'|'nofile', local, file, coll, label:'alle Sources', text:'alle Sources (3)', count, problem }
     * Externe Listen heissen wie im JSON, lokale wie im Editor (config.collections).
     */
    function listInfo(ref) {
      const p = M.parseListRef(ref);
      if (!p) return null;
      const coll = ptrUnesc(p.coll);
      const isLocal = p.local || ownNames().has(basename(p.file));
      const cfg = isLocal && M.cfg.collections[coll];
      const label = 'alle ' + ((cfg && cfg.label) || coll);
      const out = { local: isLocal, file: p.file, coll, label, text: label, count: 0 };
      if (!isLocal && !loaded()) return Object.assign(out, { status: 'unscanned' });
      const info = isLocal ? null : state.docs.get(basename(p.file));
      if (!isLocal && !info) return Object.assign(out, { status: 'nofile' });
      const doc = isLocal ? M.state.doc : info.doc;
      const problem = listProblem(doc, coll);
      if (problem) return Object.assign(out, { status: 'problem', problem: problem + (isLocal ? '' : ' in ' + info.name) });
      return Object.assign(out, { status: 'ok', count: doc[coll].length, text: `${label} (${doc[coll].length})` });
    }

    /** Ist doc[coll] eine Liste von Elementen? null oder Text; leere Liste ist gültig (wie list_problem in validate_semantics.py) */
    function listProblem(doc, coll) {
      if (!doc || !Object.prototype.hasOwnProperty.call(doc, coll)) return `Liste „${coll}“ gibt es nicht`;
      const isId = v => typeof v === 'string' && v !== '' && !/^[^#\n]*#\//.test(v);
      const items = doc[coll];
      if (!Array.isArray(items) || (items.length && !items.some(x => x && typeof x === 'object' && isId(x.elementId)))) return `„${coll}“ ist keine Liste von Elementen mit elementId`;
      return null;
    }

    function local(doc, ref) {
      const m = /^#\/([^/]+)\/(.+)$/.exec(ref);
      if (!m || !Array.isArray(doc[m[1]])) return null;
      return doc[m[1]].find(x => x && x.elementId === m[2]) || null;
    }

    /** Alle Strings in anderen Dateien, die auf ein Element DIESER Datei zeigen. */
    function collectIncoming(own) {
      const seen = new Set();
      for (const info of state.docs.values()) {
        if (seen.has(info)) continue;
        seen.add(info);
        const walk = (node, path, owner) => {
          if (Array.isArray(node)) { node.forEach((x, i) => walk(x, path.concat(i), owner)); return; }
          if (typeof node === 'string') {
            const at = node.indexOf('#');
            if (at <= 0 || !own.has(basename(node.slice(0, at)))) return;
            const r = M.parseRef('#' + node.slice(at + 1));
            if (!r) return;
            const prop = [...path].reverse().find(p => typeof p === 'string') || '';
            const o = owner || { obj: info.doc, path: [] };
            const coll = [...o.path].reverse().find(p => typeof p === 'string') || '';
            state.incoming.push({
              key: r.key, ref: node, file: info.name, model: { name: info.modelName, type: info.modelType }, prop,
              ownerType: o.obj === info.doc ? 'Modell' : typeOf(coll), ownerName: o.obj.name || o.obj.elementId || (coll + '/' + o.path[o.path.length - 1]),
              pointer: '/' + path.join('/')
            });
            return;
          }
          if (!node || typeof node !== 'object') return;
          const me = (typeof node.elementId === 'string' || (path.length === 2 && typeof path[1] === 'number')) ? { obj: node, path } : owner;
          for (const k of Object.keys(node)) if (k !== '$schema' && k !== '$id') walk(node[k], path.concat(k), me);
        };
        walk(info.doc, [], null);
      }
    }
    const incomingFor = key => state.incoming.filter(x => x.key === key);

    return { state, load, clear, loaded, resolve, listInfo, incomingFor, typeOf, basename };
  }

  return { create, basename };
})();
