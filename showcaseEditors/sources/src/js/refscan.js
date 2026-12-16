/*
 * refscan.js – „Verwendung“: andere Modelle im Ordner der Quelldatei, die per derivations auf
 * Sources dieser Datei verweisen (z. B. "testsources.json#/Sources/ISO-3166-1").
 *
 * Ordnerzugriff
 *   - Chrome/Edge: showDirectoryPicker (startet im Ordner der geöffneten Datei, sofern über
 *     den Dateidialog geöffnet). Der Ordner bleibt bekannt → „Verwendung neu einlesen“ ohne Dialog.
 *   - Firefox/Safari: Ordnerauswahl über <input type="file" webkitdirectory>; zum erneuten Einlesen
 *     muss der Ordner nochmals gewählt werden (der Browser gibt keinen dauerhaften Zugriff).
 * Durchsucht werden nur die *.json-Dateien direkt im gewählten Ordner (keine Unterordner).
 *
 * Ergebnis (nicht gespeichert, nur Anzeige):
 *   SE.refscan.state = { folder, files:[{name, modelName, modelType, count, error}], items:[…], broken:[…] }
 *   item = { key:'use:<datei>#<pointer>', file, model, collection, type, name, context, tip, examples, targets:[{key, derivationType}] }
 */
window.SE = window.SE || {};

SE.refscan = (function () {
  const M = SE.model;
  const state = { folder: null, dirHandle: null, files: [], items: [], broken: [], skipped: [], byKey: new Map(), scannedAt: null };

  const basename = p => String(p || '').split(/[\\/]/).pop();

  /* ---------------- Ordner wählen und lesen ---------------- */
  async function pickFolder(opts) {
    if (typeof window.showDirectoryPicker === 'function') {
      const o = { mode: (opts && opts.write) ? 'readwrite' : 'read' };
      let dir;
      // startIn = Handle der geöffneten Datei → Dialog beginnt in deren Ordner. Chromium wirft dabei je nach
      // Version/Ort TypeMismatchError („…not an entry of requested type“); dann ohne startIn erneut.
      if (M.state.fileHandle) {
        try { dir = await window.showDirectoryPicker(Object.assign({ startIn: M.state.fileHandle }, o)); }
        catch (ex) { if (ex.name !== 'TypeMismatchError' && ex.name !== 'TypeError') throw ex; }
      }
      if (!dir) dir = await window.showDirectoryPicker(o);
      return { name: dir.name, dirHandle: dir, files: await readDir(dir) };
    }
    return new Promise((resolve, reject) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.webkitdirectory = true;
      inp.multiple = true;
      inp.onchange = async () => {
        const all = [...inp.files];
        if (!all.length) { reject(Object.assign(new Error('abgebrochen'), { name: 'AbortError' })); return; }
        const top = all.filter(f => (f.webkitRelativePath || f.name).split('/').length <= 2 && /\.json$/i.test(f.name));
        const folder = (all[0].webkitRelativePath || '').split('/')[0] || '(Ordner)';
        state.skipped = [];
        const files = [];
        for (const f of top) {
          try { files.push({ name: f.name, text: await f.text(), handle: null }); }
          catch (ex) { state.skipped.push({ name: f.name, reason: ex.name + ': ' + ex.message }); }
        }
        resolve({ name: folder, dirHandle: null, files });
      };
      inp.click();
    });
  }

  /**
   * Liest *.json direkt im Ordner. Einzelne Einträge, die sich nicht lesen lassen (Alias/Symlink, Paket,
   * gerade laufender Download, fehlende Rechte …), werden übersprungen und als Hinweis gemeldet –
   * statt dass der ganze Ordner scheitert.
   */
  async function readDir(dir) {
    const out = [];
    state.skipped = [];
    const it = dir.entries();
    while (true) {
      let step;
      try { step = await it.next(); }
      catch (ex) { state.skipped.push({ name: '(Ordnerliste)', reason: ex.name + ': ' + ex.message }); break; }
      if (step.done) break;
      const [name, h] = step.value;
      if (!/\.json$/i.test(name)) continue;
      if (h.kind !== 'file') { state.skipped.push({ name, reason: 'keine normale Datei (' + h.kind + ')' }); continue; }
      try {
        const f = await h.getFile();
        out.push({ name, text: await f.text(), handle: h });
      } catch (ex) { state.skipped.push({ name, reason: ex.name + ': ' + ex.message }); }
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
  }

  /* ---------------- Auswerten ---------------- */
  function ownNames() {
    const s = new Set();
    if (M.state.fileName) s.add(M.state.fileName);
    if (M.state.doc && M.state.doc.$id) s.add(basename(M.state.doc.$id));
    return s;
  }

  /** Liest die Dateien (ohne die Quelldatei selbst) und sammelt Elemente mit derivations auf diese Datei. */
  function scan(folderName, files, dirHandle) {
    state.folder = folderName;
    state.dirHandle = dirHandle || null;
    state.files = (state.skipped || []).map(x => ({ name: x.name, error: 'nicht lesbar – ' + x.reason }));
    state.items = [];
    state.broken = [];
    state.byKey = new Map();
    const own = ownNames();
    for (const f of files) {
      if (own.has(f.name)) continue;
      let doc;
      try { doc = JSON.parse(f.text); }
      catch (ex) { state.files.push({ name: f.name, error: 'kein gültiges JSON' }); continue; }
      if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { state.files.push({ name: f.name, error: 'oberste Ebene ist kein Objekt' }); continue; }
      const before = state.items.length;
      collect(f.name, doc, own);
      state.files.push({ name: f.name, modelName: doc.name || f.name, modelType: doc.modelType || '', count: state.items.length - before });
    }
    state.scannedAt = new Date();
    SE.bus.emit('refs');
  }

  function collect(fileName, doc, own) {
    const model = { file: fileName, name: doc.name || fileName, type: doc.modelType || '' };
    const items = new Map(); // pointer -> item
    const walk = (node, path, owner) => {
      if (Array.isArray(node)) { node.forEach((x, i) => walk(x, path.concat(i), owner)); return; }
      if (!node || typeof node !== 'object') return;
      const me = typeof node.elementId === 'string' ? { obj: node, path } : owner;
      if (Array.isArray(node.derivations)) {
        node.derivations.forEach(d => {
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
      for (const k of Object.keys(node)) if (k !== 'derivations') walk(node[k], path.concat(k), me);
    };
    walk(doc, [], null);
    for (const it of items.values()) { state.items.push(it); state.byKey.set(it.key, it); }
  }

  /** Typ, Name, Kontext und Tooltip eines referenzierenden Elements. */
  function describe(fileName, doc, model, obj, path) {
    const types = SE.config.elementTypes;
    const collKey = [...path].reverse().find(p => typeof p === 'string') || '';
    const type = types[collKey] || collKey || 'Modell';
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

  /* ---------------- Aktionen ---------------- */
  async function chooseAndScan() {
    if (!M.state.doc) return;
    try {
      const r = await pickFolder();
      scan(r.name, r.files, r.dirHandle);
      report();
    } catch (ex) { if (ex.name !== 'AbortError') SE.app.note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); }
  }

  async function rescan() {
    if (!state.dirHandle) { chooseAndScan(); return; }
    try { scan(state.folder, await readDir(state.dirHandle), state.dirHandle); report(); }
    catch (ex) { SE.app.note('error', 'Neu einlesen fehlgeschlagen', [ex.message]); }
  }

  /** Ordner öffnen: Source-Datei darin wählen, öffnen und die übrigen Dateien auswerten. */
  async function openFolder() {
    if (!SE.app.confirmDiscard()) return;
    let r;
    try { r = await pickFolder({ write: true }); }
    catch (ex) { if (ex.name !== 'AbortError') SE.app.note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); return; }
    const candidates = r.files.filter(f => { try { return JSON.parse(f.text).modelType === SE.config.modelType; } catch (x) { return false; } });
    if (!candidates.length) { SE.app.note('error', `Im Ordner „${r.name}“ gibt es keine Datei mit modelType „${SE.config.modelType}“.`); return; }
    const pick = candidates.length === 1 ? candidates[0] : await SE.app.choose('Source-Datei wählen', `Ordner „${r.name}“ enthält mehrere SourceModels.`, candidates.map(c => c.name));
    const f = typeof pick === 'string' ? candidates.find(c => c.name === pick) : pick;
    if (!f) return;
    SE.fileio.parse(f.text, f.name, f.handle);
    scan(r.name, r.files, r.dirHandle);
    report();
  }

  function report() {
    const n = state.items.length;
    const files = state.files.filter(f => f.count).length;
    const bad = state.files.filter(f => f.error).length;
    SE.app.note('ok', `Ordner „${state.folder}“: ${state.files.length - bad} weitere JSON-Datei(en) gelesen`,
      [n ? `${n} Element(e) in ${files} Modell(en) verweisen auf Sources dieser Datei.` : 'Keine Verweise auf Sources dieser Datei gefunden.',
        bad ? `${bad} Datei(en) übersprungen – Details im Reiter „Befunde“ (Hinweise).` : null].filter(Boolean));
  }

  function clear() {
    Object.assign(state, { folder: null, dirHandle: null, files: [], items: [], broken: [], skipped: [], byKey: new Map(), scannedAt: null });
  }

  const loaded = () => !!state.scannedAt;
  const itemsFor = key => state.items.filter(it => it.targets.some(t => t.key === key));

  return { state, scan, chooseAndScan, rescan, openFolder, clear, loaded, itemsFor };
})();
