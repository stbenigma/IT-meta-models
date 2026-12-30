/*
 * usage.js – „Verwendung“: Elemente anderer Modelle im eingelesenen Ordner, die per sourceRefs auf Sources dieser
 * Datei verweisen (z. B. "testsources.json#/Sources/ISO-3166-1").
 *
 * Der Ordner wird gemeinsam gelesen (Menü bzw. „Verweise auflösen …“, common/js/folder.js + extrefs.js); hier werden
 * nur dessen Dateien ausgewertet. Erkannt wird auch der alte Name „derivations“, damit ältere Modelle sichtbar bleiben.
 * Nichts davon wird gespeichert.
 *
 *   SE.usage.state = { items:[…], byKey: Map, counts: Map(datei → Anzahl Elemente) }
 *   item = { key:'use:<datei>#<pointer>', file, model{file,name,type}, collection, type, name, id, context, tip, examples,
 *            targets:[{ key, derivationType, ref }] }
 *   SE.usage.loaded(), itemsFor(sourceKey), folder()
 */
window.SE = window.SE || {};

SE.usage = (function () {
  const M = SE.model;
  const PROPS = [FY.docmodel.SOURCE_REFS, FY.docmodel.LEGACY_SOURCE_REFS];
  const state = { items: [], byKey: new Map(), counts: new Map() };
  let stamp;

  const X = () => SE.ext;
  const basename = p => String(p || '').split(/[\\/]/).pop();

  /** Bei jedem Zugriff prüfen, ob der Ordner neu gelesen (oder verworfen) wurde. */
  function sync() {
    const x = X();
    const s = x && x.loaded() ? x.state.scannedAt : null;
    if (s === stamp) return state;
    stamp = s;
    state.items = [];
    state.byKey = new Map();
    state.counts = new Map();
    if (!s) return state;
    const own = new Set();
    if (M.state.fileName) own.add(M.state.fileName);
    if (M.state.doc && M.state.doc.$id) own.add(basename(M.state.doc.$id));
    for (const info of new Set(x.state.docs.values())) {
      const before = state.items.length;
      collect(info.name, info.doc, own);
      state.counts.set(info.name, state.items.length - before);
    }
    return state;
  }

  function collect(fileName, doc, own) {
    const model = { file: fileName, name: doc.name || fileName, type: doc.modelType || '' };
    const items = new Map(); // pointer -> item
    const walk = (node, path, owner) => {
      if (Array.isArray(node)) { node.forEach((x, i) => walk(x, path.concat(i), owner)); return; }
      if (!node || typeof node !== 'object') return;
      const me = typeof node.elementId === 'string' ? { obj: node, path } : owner;
      for (const prop of PROPS) {
        if (!Array.isArray(node[prop])) continue;
        node[prop].forEach(d => {
          if (!d || typeof d.sourceElement !== 'string') return;
          const at = d.sourceElement.indexOf('#');
          if (at <= 0 || !own.has(basename(d.sourceElement.slice(0, at)))) return;
          const r = M.parseRef('#' + d.sourceElement.slice(at + 1));
          if (!r || r.coll !== 'Sources') return;
          const el = me || { obj: node, path };
          const ptr = '/' + el.path.join('/');
          let it = items.get(ptr);
          if (!it) { it = describe(fileName, doc, model, el.obj, el.path); items.set(ptr, it); }
          it.targets.push({ key: r.key, derivationType: d.derivationType || '', ref: d.sourceElement });
        });
      }
      for (const k of Object.keys(node)) if (!PROPS.includes(k)) walk(node[k], path.concat(k), me);
    };
    walk(doc, [], null);
    for (const it of items.values()) { state.items.push(it); state.byKey.set(it.key, it); }
  }

  /** Typ, Name, Kontext und Tooltip eines referenzierenden Elements. */
  function describe(fileName, doc, model, obj, path) {
    const collKey = [...path].reverse().find(p => typeof p === 'string') || '';
    const type = X().typeOf(collKey);
    const local = ref => {
      if (typeof ref !== 'string') return null;
      const m = /^#\/([^/]+)\/(.+)$/.exec(ref);
      if (!m || !Array.isArray(doc[m[1]])) return null;
      return doc[m[1]].find(x => x && x.elementId === m[2]) || null;
    };
    const nm = x => x && (x.name || x.elementId);
    let name = obj.name;
    if (!name && obj.fwd && obj.bwd) {
      const a = nm(local(obj.fwd.entity)) || '?', b = nm(local(obj.bwd.entity)) || '?';
      name = `${a} ${obj.fwd.assocText || '–'} ${b}`;
    }
    if (!name) name = obj.elementId || path.join('/');
    const parent = local(obj.parent);
    const ex = Array.isArray(obj.examples) ? obj.examples : [];
    return {
      key: `use:${fileName}#/${path.join('/')}`,
      file: fileName, model, collection: collKey, type, name,
      id: obj.elementId || '',
      context: parent ? 'in ' + nm(parent) : '',
      tip: obj.shortDescr || obj.description || '',
      examples: ex.map(e => typeof e === 'string' ? e : JSON.stringify(e)),
      targets: []
    };
  }

  const loaded = () => !!(X() && X().loaded());
  const items = () => sync().items;
  const item = key => sync().byKey.get(key) || null;
  const itemsFor = key => items().filter(it => it.targets.some(t => t.key === key));
  const filesWithUse = () => [...sync().counts.values()].filter(n => n).length;
  const folder = () => X().state.folder;
  /** Schlüssel aus dem Verwendungs-Band: 'use:…' (Element) bzw. 'model:<datei>' (Modell) */
  const isKey = key => typeof key === 'string' && (key.startsWith('use:') ? !!item(key) : key.startsWith('model:') ? items().some(it => 'model:' + it.file === key) : false);

  return { state, loaded, items, item, itemsFor, filesWithUse, folder, isKey };
})();
