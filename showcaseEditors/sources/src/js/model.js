/*
 * model.js – das geladene SourceModel: Index, Verweise, Änderungen, Undo/Redo.
 *
 * Das JSON-Dokument wird direkt (in place) bearbeitet, damit unbekannte Eigenschaften und die
 * Reihenfolge der Eigenschaften erhalten bleiben. Jede Änderung läuft über mutate(), das einen
 * Undo-Schnappschuss anlegt, den Index neu aufbaut und 'change' meldet.
 *
 * Schlüssel eines Elements = sein lokaler Verweis, z. B. "#/Sources/ISO-4217".
 * Bei doppelten oder fehlenden elementIds wird ein eindeutiger Ersatzschlüssel gebildet ("…§<pos>").
 */
window.SE = window.SE || {};

SE.bus = (function () {
  const handlers = {};
  return {
    on(evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); },
    emit(evt, payload) { (handlers[evt] || []).forEach(fn => fn(payload)); }
  };
})();

SE.model = (function () {
  const cfg = SE.config;
  const COLLS = Object.keys(cfg.collections);
  const KIND2COLL = Object.fromEntries(COLLS.map(c => [cfg.collections[c].kind, c]));
  /* Eigenschaften, deren Text nie ein Verweis ist */
  const NO_REF_KEYS = new Set(['$schema', '$id', 'description', 'notes', 'examples', 'name', 'version', 'status', 'tags', 'elementId']);
  /* Eigenschaften mit Hierarchie-Bedeutung (Enthaltensein im Diagramm) */
  const HIERARCHY = new Set(['parent', 'category']);

  const state = {
    doc: null,
    fileName: null,
    fileHandle: null,
    dirty: false,
    undo: [],
    redo: [],
    entries: new Map(),     // key -> entry
    byColl: {}              // coll -> [entry]
  };

  /* ---------------- Verweise ---------------- */
  function parseRef(str) {
    if (typeof str !== 'string') return null;
    const m = /^([^#]*)#\/([^/]+)\/(.+)$/.exec(str);
    if (!m) return null;
    const file = m[1];
    const local = !file || (state.doc && file === state.doc.$id);
    return { file, coll: m[2], id: m[3], local, key: `#/${m[2]}/${m[3]}` };
  }
  const refOf = (coll, id) => `#/${coll}/${id}`;

  /** Löst einen Verweis lokal auf; externe Verweise und Unauflösbares → null */
  function resolve(str) {
    const r = parseRef(str);
    if (!r || !r.local) return null;
    return state.entries.get(r.key) || null;
  }

  /* ---------------- Index ---------------- */
  function reindex() {
    state.entries = new Map();
    state.byColl = {};
    if (!state.doc) return;
    for (const coll of COLLS) {
      const arr = Array.isArray(state.doc[coll]) ? state.doc[coll] : [];
      state.byColl[coll] = [];
      arr.forEach((obj, pos) => {
        if (!obj || typeof obj !== 'object') return;
        const id = typeof obj.elementId === 'string' && obj.elementId ? obj.elementId : null;
        let key = id ? refOf(coll, id) : `#/${coll}/§${pos}`;
        const duplicate = state.entries.has(key);
        if (duplicate) key = `${key}§${pos}`;
        const entry = { key, coll, kind: cfg.collections[coll].kind, obj, pos, id, duplicate };
        state.entries.set(key, entry);
        state.byColl[coll].push(entry);
      });
    }
    // Hierarchie auflösen (mit Zyklenschutz)
    for (const e of state.entries.values()) {
      const p = resolve(e.obj.parent);
      e.parent = p && p.coll === e.coll && p !== e ? p : null;
      const c = resolve(e.obj.category);
      e.category = c && c.coll === 'Categories' ? c : null;
      const o = e.coll === 'Sources' ? resolve(e.obj.organisation) : null;
      e.organisation = o && o.coll === 'Organisations' ? o : null;
      e.children = [];
      e.cyclic = false;
    }
    for (const e of state.entries.values()) {
      const seen = new Set([e]);
      let p = e.parent;
      while (p) { if (seen.has(p)) { e.cyclic = true; break; } seen.add(p); p = p.parent; }
    }
    for (const e of state.entries.values()) {
      if (e.cyclic) continue;
      if (e.parent && !e.parent.cyclic) e.parent.children.push(e);
    }
  }

  const entry = key => state.entries.get(key) || null;
  const list = coll => state.byColl[coll] || [];
  const label = e => (e && (e.obj.name || e.id)) || '(ohne Namen)';

  function ancestors(e) {
    const out = [];
    const seen = new Set();
    let p = e.parent;
    while (p && !seen.has(p)) { out.push(p); seen.add(p); p = p.parent; }
    // Kategorie: am obersten Element der Elternkette (oder am Element selbst)
    const top = out.length ? out[out.length - 1] : e;
    let c = e.coll === 'Categories' ? null : top.category;
    while (c && !seen.has(c)) { out.push(c); seen.add(c); c = c.parent; }
    return out;
  }
  function descendants(e) {
    const out = [];
    const visit = x => x.children.forEach(c => { out.push(c); visit(c); });
    visit(e);
    if (e.coll === 'Categories') {
      for (const x of state.entries.values()) if (x.category === e) { out.push(x); visit(x); }
      const subs = out.filter(x => x.coll === 'Categories');
      for (const sub of subs) for (const x of state.entries.values()) if (x.category === sub) { out.push(x); visit(x); }
    }
    return [...new Set(out)];
  }

  /* ---------------- Verweise finden (generisch über das ganze Dokument) ---------------- */
  function walkRefs(fn) {
    const walk = (node, path, parentKey) => {
      if (Array.isArray(node)) node.forEach((x, i) => walk(x, path.concat(i), parentKey));
      else if (node && typeof node === 'object') {
        for (const k of Object.keys(node)) {
          const val = node[k];
          if (typeof val === 'string') { if (!NO_REF_KEYS.has(k)) { const r = parseRef(val); if (r) fn({ holder: node, prop: k, ref: r, path: path.concat(k) }); } }
          else walk(val, path.concat(k), k);
        }
      }
    };
    if (state.doc) walk(state.doc, [], null);
  }

  /** Alle Stellen, die auf das Element zeigen: [{holder, prop, ref, path, from: entry|null}] */
  function referencesTo(key) {
    const hits = [];
    walkRefs(h => { if (h.ref.local && h.ref.key === key) hits.push(Object.assign(h, { from: ownerOf(h.path) })); });
    return hits;
  }
  function ownerOf(path) {
    if (path.length >= 2 && COLLS.includes(path[0])) {
      const obj = state.doc[path[0]][path[1]];
      for (const e of state.entries.values()) if (e.obj === obj) return e;
    }
    return null;
  }

  /* ---------------- Änderungen ---------------- */
  function mutate(fn, opts) {
    const before = JSON.stringify(state.doc);
    const result = fn(state.doc);
    const after = JSON.stringify(state.doc);
    if (before !== after) {
      state.undo.push(before);
      if (state.undo.length > 200) state.undo.shift();
      state.redo = [];
      state.dirty = true;
      reindex();
      SE.bus.emit('change', opts || {});
    }
    return result;
  }
  function undo() { step(state.undo, state.redo); }
  function redo() { step(state.redo, state.undo); }
  function step(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(state.doc));
    state.doc = JSON.parse(from.pop());
    state.dirty = true;
    reindex();
    SE.bus.emit('change', { history: true });
  }

  function load(doc, fileName, handle) {
    state.doc = doc;
    state.fileName = fileName || null;
    state.fileHandle = handle || null;
    state.dirty = false;
    state.undo = [];
    state.redo = [];
    reindex();
    SE.bus.emit('load');
  }

  function newModel() {
    return {
      $schema: 'Sources-schema.json',
      elementId: 'NewSources',
      name: 'Neues SourceModel',
      modelType: cfg.modelType,
      version: '0.1',
      status: 'working',
      Categories: [],
      Organisations: [],
      Sources: []
    };
  }

  function uniqueId(coll, base) {
    const ids = new Set(list(coll).map(e => e.id));
    let n = list(coll).length + 1;
    let id = base || cfg.collections[coll].idPrefix + n;
    while (ids.has(id)) id = cfg.collections[coll].idPrefix + (++n);
    return id;
  }

  function ordered(obj) {
    const out = {};
    for (const k of cfg.propertyOrder) if (k in obj) out[k] = obj[k];
    for (const k of Object.keys(obj)) if (!(k in out)) out[k] = obj[k];
    return out;
  }

  /** Neues Element anlegen; init kann category/parent/organisation enthalten. Gibt den Schlüssel zurück. */
  function create(coll, init) {
    const id = uniqueId(coll);
    const obj = ordered(Object.assign({ elementId: id, name: 'Neue ' + cfg.collections[coll].single }, init || {}));
    mutate(doc => { if (!Array.isArray(doc[coll])) doc[coll] = []; doc[coll].push(obj); });
    return refOf(coll, id);
  }

  /** Eigenschaft setzen; undefined, '' oder leeres Array entfernt sie. */
  function setProp(key, prop, value) {
    const e = entry(key);
    const target = e ? e.obj : (key === '#' ? state.doc : null);
    if (!target) return;
    mutate(() => {
      const empty = value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
      if (empty) delete target[prop];
      else if (prop in target) target[prop] = value;
      else reorderInPlace(target, prop, value);
    });
  }
  /** Neue Eigenschaft einfügen, ohne bestehende umzusortieren: nach dem letzten Vorgänger gemäss propertyOrder. */
  function reorderInPlace(target, prop, value) {
    const order = cfg.propertyOrder;
    const idx = order.indexOf(prop);
    const keys = Object.keys(target);
    let after = null;
    if (idx < 0) after = keys[keys.length - 1] || null;
    else {
      for (const k of keys) { const i = order.indexOf(k); if (i >= 0 && i < idx) after = k; }
      if (after === null) for (const k of keys) if (k.startsWith('$')) after = k;
    }
    const copy = {};
    if (after === null) copy[prop] = value;
    for (const k of keys) { copy[k] = target[k]; if (k === after) copy[prop] = value; }
    for (const k of keys) delete target[k];
    Object.assign(target, copy);
  }

  /** Mehrere Eigenschaften in einem Undo-Schritt (z. B. Einordnung category ↔ parent). */
  function setProps(key, values) {
    const e = entry(key);
    if (!e) return;
    mutate(() => {
      for (const [prop, value] of Object.entries(values)) {
        const empty = value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
        if (empty) delete e.obj[prop];
        else if (prop in e.obj) e.obj[prop] = value;
        else reorderInPlace(e.obj, prop, value);
      }
    });
  }

  /** Beliebige Änderung an einem Element-Objekt (z. B. Listen bearbeiten) als ein Undo-Schritt. */
  function update(key, fn) {
    const e = entry(key);
    const target = e ? e.obj : (key === '#' ? state.doc : null);
    if (target) mutate(() => fn(target, reorderInPlace));
  }

  /** elementId ändern und alle lokalen Verweise nachziehen. Gibt Fehlermeldung oder null zurück. */
  function rename(key, newId) {
    const e = entry(key);
    if (!e) return 'Element nicht gefunden';
    if (!/^[^\s/#~](?:[^/#~]*[^\s/#~])?$/.test(newId)) return 'Ungültige elementId (keine / # ~, kein Leerzeichen am Rand)';
    if (newId === e.id) return null;
    if (state.entries.has(refOf(e.coll, newId))) return `elementId „${newId}“ existiert bereits in ${e.coll}`;
    const oldKey = e.id ? refOf(e.coll, e.id) : null;
    mutate(() => {
      if (oldKey && !e.duplicate) {
        walkRefs(h => { if (h.ref.local && h.ref.key === oldKey) h.holder[h.prop] = h.holder[h.prop].replace(/[^/]+$/, newId); });
      }
      e.obj.elementId = newId;
    }, { renamed: { from: key, to: refOf(e.coll, newId) } });
    return null;
  }

  /**
   * Element löschen. Unterelemente rücken eine Ebene hoch (erhalten parent bzw. category des
   * gelöschten Elements), organisation-Verweise werden entfernt, Derivationen auf das Element gelöscht.
   */
  function remove(key) {
    const e = entry(key);
    if (!e) return;
    const refs = e.duplicate ? [] : referencesTo(key);
    mutate(doc => {
      const derivationHolders = new Set();
      for (const r of refs) {
        if (r.prop === 'parent' && r.from && r.from.coll === e.coll) {
          if (e.obj.parent) r.holder.parent = e.obj.parent;
          else { delete r.holder.parent; if (e.obj.category && e.coll !== 'Categories') r.holder.category = e.obj.category; }
        } else if (r.prop === 'category' && e.coll === 'Categories') {
          if (e.obj.parent) r.holder.category = e.obj.parent; else delete r.holder.category;
        } else if (r.prop === 'sourceElement' && r.path.includes('derivations')) {
          derivationHolders.add(r.holder);
        } else {
          delete r.holder[r.prop];
        }
      }
      if (derivationHolders.size) {
        const strip = node => {
          if (Array.isArray(node)) node.forEach(strip);
          else if (node && typeof node === 'object') {
            if (Array.isArray(node.derivations)) {
              node.derivations = node.derivations.filter(d => !derivationHolders.has(d));
              if (!node.derivations.length) delete node.derivations;
            }
            Object.values(node).forEach(strip);
          }
        };
        strip(doc);
      }
      doc[e.coll].splice(doc[e.coll].indexOf(e.obj), 1);
    }, { removed: key });
  }

  return {
    state, COLLS, KIND2COLL, HIERARCHY,
    parseRef, refOf, resolve, reindex, entry, list, label, ancestors, descendants,
    walkRefs, referencesTo, mutate, undo, redo, load, newModel, create, setProp, setProps, update, rename, remove
  };
})();
