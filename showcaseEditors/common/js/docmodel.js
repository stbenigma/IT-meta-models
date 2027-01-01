/*
 * docmodel.js – fachneutraler Kern für ein geladenes JSON-Modell mit Element-Listen (Collections).
 *
 *   FY.bus                          einfacher Ereignisbus (load, change, saved, refs)
 *   FY.docmodel.create(cfg)         liefert das Modell-Objekt eines Editors
 *
 * cfg = {
 *   collections: { <Liste>: { kind, label, single, idPrefix } },   Reihenfolge = Reihenfolge im Index
 *   propertyOrder: [...],            Reihenfolge der Eigenschaften neuer Elemente
 *   noRefKeys: [...],                Eigenschaften, deren Text nie ein Verweis ist (zusätzlich zu den Standards)
 *   link(model),                     nach jedem Reindex: Beziehungen auflösen (parent, children, …)
 *   newModel()                       Gerüst eines leeren Modells
 * }
 *
 * Das JSON-Dokument wird direkt (in place) bearbeitet, damit unbekannte Eigenschaften und die
 * Reihenfolge der Eigenschaften erhalten bleiben. Jede Änderung läuft über mutate(): Undo-Schnappschuss,
 * Reindex, Ereignis 'change'.
 *
 * Schlüssel eines Elements = sein lokaler Verweis, z. B. "#/Posts/CEO". Doppelte oder fehlende elementIds
 * erhalten einen eindeutigen Ersatzschlüssel ("…§<pos>").
 *
 * Quellen-Verweise: MetaProperties.sourceRefs = [{ derivationType, sourceElement, additionalProps }]
 * (GeneralStructures-schema.json, früher „derivations“). FY.docmodel.SOURCE_REFS nennt den Namen;
 * M.legacySourceRefs() zählt Objekte mit dem alten Namen, M.migrateSourceRefs() benennt sie um (ein Undo-Schritt,
 * Position der Eigenschaft bleibt).
 */
window.FY = window.FY || {};

FY.bus = (function () {
  const handlers = {};
  return {
    on(evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); },
    emit(evt, payload) { (handlers[evt] || []).forEach(fn => fn(payload)); }
  };
})();

FY.docmodel = (function () {
  const SOURCE_REFS = 'sourceRefs', LEGACY_SOURCE_REFS = 'derivations';
  const BASE_NO_REF = ['$schema', '$id', 'description', 'notes', 'examples', 'name', 'version', 'status', 'tags', 'elementId',
    'firstName', 'alias', 'eMail', 'phone'];
  const ID_RE = /^[^\s/#~](?:[^/#~]*[^\s/#~])?$/;
  const isEmpty = v => v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

  function create(cfg) {
    const COLLS = Object.keys(cfg.collections);
    const NO_REF_KEYS = new Set(BASE_NO_REF.concat(cfg.noRefKeys || []));
    const state = { doc: null, fileName: null, fileHandle: null, dirty: false, undo: [], redo: [], entries: new Map(), byColl: {} };
    const M = { state, COLLS, cfg };

    /* ---------------- Verweise ---------------- */
    /** "<datei>#/<Liste>/<id>" zerlegen. local = ohne Datei oder Datei = eigenes $id. */
    M.parseRef = function (str) {
      if (typeof str !== 'string') return null;
      const m = /^([^#]*)#\/([^/]+)\/(.+)$/.exec(str);
      if (!m) return null;
      const file = m[1];
      const local = !file || (state.doc && (file === state.doc.$id || file === state.fileName));
      return { file, coll: m[2], id: m[3], local, key: `#/${m[2]}/${m[3]}` };
    };
    /** Listenverweis "<datei>#/<Liste>" (alle Elemente der Liste) zerlegen, sonst null. Wo er erlaubt ist, prüft checks.js. */
    M.parseListRef = function (str) {
      const m = typeof str === 'string' ? /^([^#]*)#\/([^/]+)$/.exec(str) : null;
      if (!m) return null;
      const file = m[1];
      return { file, coll: m[2], local: !file || !!(state.doc && (file === state.doc.$id || file === state.fileName)) };
    };
    M.refOf = (coll, id) => `#/${coll}/${id}`;
    /** Löst einen Verweis lokal auf; externe Verweise und Unauflösbares → null */
    M.resolve = str => { const r = M.parseRef(str); return r && r.local ? state.entries.get(r.key) || null : null; };

    /* ---------------- Index ---------------- */
    M.reindex = function () {
      state.entries = new Map();
      state.byColl = {};
      if (!state.doc) return;
      for (const coll of COLLS) {
        const arr = Array.isArray(state.doc[coll]) ? state.doc[coll] : [];
        state.byColl[coll] = [];
        arr.forEach((obj, pos) => {
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
          const id = typeof obj.elementId === 'string' && obj.elementId ? obj.elementId : null;
          let key = id ? M.refOf(coll, id) : `#/${coll}/§${pos}`;
          const duplicate = state.entries.has(key);
          if (duplicate) key = `${key}§${pos}`;
          const entry = { key, coll, kind: cfg.collections[coll].kind, obj, pos, id, duplicate };
          state.entries.set(key, entry);
          state.byColl[coll].push(entry);
        });
      }
      if (cfg.link) cfg.link(M);
    };
    M.entry = key => state.entries.get(key) || null;
    M.list = coll => state.byColl[coll] || [];
    M.label = e => (e && (e.obj.name || e.id)) || '(ohne Namen)';

    /** Elternkette über e.parent (zyklenfest). */
    M.ancestors = function (e) {
      const out = [], seen = new Set([e]);
      let p = e.parent;
      while (p && !seen.has(p)) { out.push(p); seen.add(p); p = p.parent; }
      return out;
    };
    M.descendants = function (e) {
      const out = [], seen = new Set([e]);
      const visit = x => (x.children || []).forEach(c => { if (!seen.has(c)) { seen.add(c); out.push(c); visit(c); } });
      visit(e);
      return out;
    };

    /* ---------------- Verweise im ganzen Dokument ---------------- */
    /** fn({holder, prop, index?, ref, path}) für jeden String, der wie ein Verweis auf ein Element aussieht
     *  (mit parse = M.parseListRef: auf eine ganze Liste). */
    M.walkRefs = function (fn, parse) {
      const parseFn = parse || M.parseRef;
      const walk = (node, path) => {
        if (Array.isArray(node)) {
          node.forEach((x, i) => {
            if (typeof x === 'string') { const r = parseFn(x); if (r) fn({ holder: node, prop: i, ref: r, path: path.concat(i), list: path[path.length - 1] }); }
            else walk(x, path.concat(i));
          });
        } else if (node && typeof node === 'object') {
          for (const k of Object.keys(node)) {
            const val = node[k];
            if (NO_REF_KEYS.has(k)) continue;
            if (typeof val === 'string') { const r = parseFn(val); if (r) fn({ holder: node, prop: k, ref: r, path: path.concat(k), list: k }); }
            else walk(val, path.concat(k));
          }
        }
      };
      if (state.doc) walk(state.doc, []);
    };
    /** Alle Stellen, die auf das Element zeigen: [{holder, prop, ref, path, list, from: entry|null}] */
    M.referencesTo = function (key) {
      const hits = [];
      M.walkRefs(h => { if (h.ref.local && h.ref.key === key) hits.push(Object.assign(h, { from: M.ownerOf(h.path) })); });
      return hits;
    };
    /** Element, zu dem ein Pfad gehört (oder null) */
    M.ownerOf = function (path) {
      if (path.length >= 2 && COLLS.includes(path[0])) {
        const obj = state.doc[path[0]] && state.doc[path[0]][path[1]];
        return M.list(path[0]).find(e => e.obj === obj) || null;
      }
      return null;
    };

    /* ---------------- Änderungen, Undo/Redo ---------------- */
    M.mutate = function (fn, opts) {
      const before = JSON.stringify(state.doc);
      const result = fn(state.doc);
      const after = JSON.stringify(state.doc);
      if (before !== after) {
        state.undo.push(before);
        if (state.undo.length > 200) state.undo.shift();
        state.redo = [];
        state.dirty = true;
        M.reindex();
        FY.bus.emit('change', opts || {});
      }
      return result;
    };
    function step(from, to) {
      if (!from.length) return;
      to.push(JSON.stringify(state.doc));
      state.doc = JSON.parse(from.pop());
      state.dirty = true;
      M.reindex();
      FY.bus.emit('change', { history: true });
    }
    M.undo = () => step(state.undo, state.redo);
    M.redo = () => step(state.redo, state.undo);

    M.load = function (doc, fileName, handle) {
      Object.assign(state, { doc, fileName: fileName || null, fileHandle: handle || null, dirty: false, undo: [], redo: [] });
      M.reindex();
      FY.bus.emit('load');
    };
    M.newModel = () => cfg.newModel();

    M.uniqueId = function (coll) {
      const ids = new Set(M.list(coll).map(e => e.id));
      let n = M.list(coll).length + 1;
      let id = cfg.collections[coll].idPrefix + n;
      while (ids.has(id)) id = cfg.collections[coll].idPrefix + (++n);
      return id;
    };
    function ordered(obj) {
      const out = {};
      for (const k of cfg.propertyOrder) if (k in obj) out[k] = obj[k];
      for (const k of Object.keys(obj)) if (!(k in out)) out[k] = obj[k];
      return out;
    }
    /** Neues Element anlegen. Gibt den Schlüssel zurück. */
    M.create = function (coll, init) {
      const id = M.uniqueId(coll);
      const obj = ordered(Object.assign({ elementId: id, name: cfg.collections[coll].newName || ('Neu ' + cfg.collections[coll].single) }, init || {}));
      M.mutate(doc => { if (!Array.isArray(doc[coll])) doc[coll] = []; doc[coll].push(obj); }, { created: M.refOf(coll, id) });
      return M.refOf(coll, id);
    };

    /** Neue Eigenschaft einfügen, ohne bestehende umzusortieren: nach dem letzten Vorgänger gemäss propertyOrder. */
    function insertProp(target, prop, value) {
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
    M.insertProp = insertProp;
    function assign(target, prop, value) {
      if (isEmpty(value)) delete target[prop];
      else if (prop in target) target[prop] = value;
      else insertProp(target, prop, value);
    }
    const targetOf = key => { const e = M.entry(key); return e ? e.obj : (key === '#' ? state.doc : null); };
    /** Eigenschaft setzen; undefined, '' oder leeres Array entfernt sie. key '#' = Modell selbst. */
    M.setProp = (key, prop, value) => { const t = targetOf(key); if (t) M.mutate(() => assign(t, prop, value)); };
    /** Mehrere Eigenschaften in einem Undo-Schritt. */
    M.setProps = (key, values) => { const t = targetOf(key); if (t) M.mutate(() => { for (const [p, v] of Object.entries(values)) assign(t, p, v); }); };
    /** Beliebige Änderung am Objekt als ein Undo-Schritt: fn(obj, insertProp) */
    M.update = (key, fn) => { const t = targetOf(key); if (t) M.mutate(() => fn(t, insertProp)); };
    /** Wert für eine Verweisliste setzen (Array von Strings), leere Liste wird entfernt, null-Werte bleiben. */
    M.setList = (key, prop, arr) => M.setProp(key, prop, arr);

    /** elementId ändern und alle lokalen Verweise nachziehen. Gibt Fehlermeldung oder null zurück. */
    M.rename = function (key, newId) {
      const e = M.entry(key);
      if (!e) return 'Element nicht gefunden';
      if (!ID_RE.test(newId)) return 'Ungültige elementId (keine / # ~, kein Leerzeichen am Rand)';
      if (newId === e.id) return null;
      if (state.entries.has(M.refOf(e.coll, newId))) return `elementId „${newId}“ existiert bereits in ${e.coll}`;
      const oldKey = e.id ? M.refOf(e.coll, e.id) : null;
      M.mutate(() => {
        if (oldKey && !e.duplicate) {
          M.walkRefs(h => {
            if (h.ref.local && h.ref.key === oldKey) {
              const v = h.holder[h.prop];
              h.holder[h.prop] = v.slice(0, v.length - e.id.length) + newId;
            }
          });
        }
        e.obj.elementId = newId;
      }, { renamed: { from: key, to: M.refOf(e.coll, newId) } });
      return null;
    };

    /**
     * Element löschen. Verweise darauf: in Listen (z. B. hasRoles) wird der Eintrag entfernt, Einzelwerte
     * (z. B. parent) übernimmt opts.onSingleRef(ref, e) oder sie werden gelöscht. Quellen-Verweise (sourceRefs, auch unter
     * dem alten Namen derivations) auf das Element werden ganz gelöscht. opts.afterRemove(doc) für weitere Aufräumarbeiten (z. B. leer gewordene Regeln).
     */
    M.remove = function (key, opts) {
      const e = M.entry(key);
      if (!e) return;
      const o = opts || {};
      const refs = e.duplicate ? [] : M.referencesTo(key);
      M.mutate(doc => {
        const listHits = new Map(); // Array -> Set(index)
        const derivs = new Set();
        for (const r of refs) {
          if (Array.isArray(r.holder)) { if (!listHits.has(r.holder)) listHits.set(r.holder, new Set()); listHits.get(r.holder).add(r.prop); }
          else if (r.prop === 'sourceElement' && (r.path.includes(SOURCE_REFS) || r.path.includes(LEGACY_SOURCE_REFS))) derivs.add(r.holder);
          else if (!(o.onSingleRef && o.onSingleRef(r, e))) delete r.holder[r.prop];
        }
        for (const [arr, idx] of listHits) [...idx].sort((a, b) => b - a).forEach(i => arr.splice(i, 1));
        if (derivs.size) {
          const strip = node => {
            if (Array.isArray(node)) node.forEach(strip);
            else if (node && typeof node === 'object') {
              for (const p of [SOURCE_REFS, LEGACY_SOURCE_REFS]) if (Array.isArray(node[p])) {
                node[p] = node[p].filter(d => !derivs.has(d));
                if (!node[p].length) delete node[p];
              }
              Object.values(node).forEach(strip);
            }
          };
          strip(doc);
        }
        doc[e.coll].splice(doc[e.coll].indexOf(e.obj), 1);
        if (o.afterRemove) o.afterRemove(doc);
      }, { removed: key });
    };

    /* ---------------- alter Name „derivations“ → sourceRefs ---------------- */
    function legacyHolders() {
      const out = [];
      const walk = node => {
        if (Array.isArray(node)) node.forEach(walk);
        else if (node && typeof node === 'object') {
          if (Array.isArray(node[LEGACY_SOURCE_REFS]) && !(SOURCE_REFS in node)) out.push(node);
          Object.values(node).forEach(walk);
        }
      };
      if (state.doc) walk(state.doc);
      return out;
    }
    /** Anzahl Objekte, die noch „derivations“ statt „sourceRefs“ haben */
    M.legacySourceRefs = () => legacyHolders().length;
    /** „derivations“ in „sourceRefs“ umbenennen; target: ein Objekt (sonst das ganze Dokument). Position bleibt. */
    M.migrateSourceRefs = function (target) {
      const nodes = (target ? [target] : legacyHolders()).filter(n => Array.isArray(n[LEGACY_SOURCE_REFS]) && !(SOURCE_REFS in n));
      if (!nodes.length) return 0;
      M.mutate(() => {
        for (const node of nodes) {
          const copy = {};
          for (const k of Object.keys(node)) copy[k === LEGACY_SOURCE_REFS ? SOURCE_REFS : k] = node[k];
          for (const k of Object.keys(node)) delete node[k];
          Object.assign(node, copy);
        }
      });
      return nodes.length;
    };

    return M;
  }

  return { create, ID_RE, SOURCE_REFS, LEGACY_SOURCE_REFS };
})();
