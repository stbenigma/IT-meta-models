/*
 * fileio.js – Öffnen und Speichern (für alle Showcase-Editoren).
 *
 * Chromium-Browser (Chrome, Edge): File System Access API – „Speichern“ schreibt in die geöffnete Datei.
 * Andere Browser (Firefox, Safari): Öffnen über Dateiauswahl, Speichern als Download.
 * Zusätzlich: Datei per Drag & Drop auf das Fenster ziehen.
 * Datei- und Speicherdialog starten im zuletzt benutzten Ordner (FY.recent, nur Chrome/Edge).
 * Externe Änderungen (Chrome/Edge): Wird die geöffnete Datei von einem anderen Editor oder von Hand geändert,
 * lädt der Editor sie beim Zurückkehren ins Fenster neu (ohne eigene Änderungen automatisch, sonst nach Rückfrage);
 * „Speichern“ fragt nach, bevor es eine extern geänderte Datei überschreibt.
 *
 *   const io = FY.fileio.create({ model, app, modelType, json: {indent, finalNewline}, fallbackName })
 *   app muss note(kind, title, lines), confirmDiscard() und findings() bieten.
 */
window.FY = window.FY || {};

FY.fileio = (function () {
  const hasFS = typeof window.showOpenFilePicker === 'function';
  const pickerTypes = [{ description: 'JSON', accept: { 'application/json': ['.json'] } }];

  function create(opts) {
    const M = opts.model;
    const app = () => opts.app();
    const j = opts.json || { indent: 2, finalNewline: true };

    const serialize = () => JSON.stringify(M.state.doc, null, j.indent) + (j.finalNewline ? '\n' : '');

    function parse(text, name, handle) {
      let doc;
      try { doc = JSON.parse(text); }
      catch (ex) { app().note('error', `„${name}“ ist kein gültiges JSON`, [ex.message]); return false; }
      if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { app().note('error', `„${name}“: oberste Ebene muss ein Objekt sein`); return false; }
      M.load(doc, name, handle);
      M.state.fileMtime = null;   // setzt open()/reload() nach dem Lesen
      M.state.externalChange = false;
      if (doc.modelType !== opts.modelType)
        app().note('error', `Achtung: modelType ist „${doc.modelType}“, erwartet „${opts.modelType}“`, ['Die Datei wird trotzdem angezeigt; Befunde siehe links.']);
      return true;
    }

    /** Änderungszeit der Datei auf der Platte (nur mit Handle); null, wenn nicht lesbar */
    async function diskTime(handle) {
      try { return (await handle.getFile()).lastModified; } catch (ex) { return null; }
    }
    /** true, wenn die geöffnete Datei seit dem Laden/Speichern ausserhalb geändert wurde */
    async function changedOnDisk() {
      const h = M.state.fileHandle;
      if (!h || !h.getFile || !M.state.fileMtime) return false;
      const t = await diskTime(h);
      return t !== null && t > M.state.fileMtime;
    }
    /** geöffnete Datei neu einlesen; bei ungültigem JSON bleibt der bisherige Stand erhalten */
    async function reload(handle) {
      const file = await handle.getFile();
      if (parse(await file.text(), file.name, handle)) { M.state.fileMtime = file.lastModified; return true; }
      M.state.fileMtime = file.lastModified;   // dieselbe kaputte Fassung nicht bei jedem Fokus erneut melden
      return false;
    }
    let checking = false;
    async function checkExternal() {
      if (checking || !(await changedOnDisk())) return;
      checking = true;
      try {
        const h = M.state.fileHandle;
        if (M.state.dirty && !window.confirm(`„${h.name}“ wurde ausserhalb dieses Editors geändert.\n\nNeu laden? Deine ungespeicherten Änderungen gehen dabei verloren.\n(Abbrechen: weiterarbeiten; beim Speichern wird nochmals gefragt.)`)) {
          M.state.fileMtime = await diskTime(h);
          M.state.externalChange = true;
          return;
        }
        if (await reload(h)) app().note('ok', `„${h.name}“ wurde ausserhalb geändert und neu geladen`);
      } catch (ex) { app().note('error', 'Neu laden fehlgeschlagen', [ex.message]); }
      finally { checking = false; }
    }
    window.addEventListener('focus', checkExternal);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkExternal(); });

    async function open() {
      if (!app().confirmDiscard()) return;
      if (hasFS) {
        try {
          const [handle] = await FY.recent.pick(o => window.showOpenFilePicker(o), { types: pickerTypes, multiple: false });
          const file = await handle.getFile();
          if (parse(await file.text(), file.name, handle)) { M.state.fileMtime = file.lastModified; FY.recent.set(handle); }
        } catch (ex) { if (ex.name !== 'AbortError') app().note('error', 'Öffnen fehlgeschlagen', [ex.message]); }
        return;
      }
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json,application/json';
      inp.onchange = async () => { const f = inp.files[0]; if (f) parse(await f.text(), f.name, null); };
      inp.click();
    }

    async function openDropped(file) {
      if (!app().confirmDiscard()) return;
      parse(await file.text(), file.name, null);
    }

    function checkBeforeSave() {
      const errs = app().findings().filter(f => f.level === 'error').length;
      return !errs || window.confirm(`Das Modell hat ${errs} Fehler (Schema/Semantik). Trotzdem speichern?`);
    }

    async function save() {
      if (!M.state.doc || !checkBeforeSave()) return;
      const h = M.state.fileHandle;
      if (h && h.createWritable) {
        try {
          if ((M.state.externalChange || await changedOnDisk()) &&
              !window.confirm(`„${h.name}“ wurde ausserhalb dieses Editors geändert (z. B. von einem anderen Editor).\n\nTrotzdem überschreiben? Die fremden Änderungen gehen dabei verloren.`)) return;
          await write(h); return;
        }
        catch (ex) { if (ex.name === 'AbortError') return; app().note('error', 'Speichern fehlgeschlagen', [ex.message]); return; }
      }
      await saveAs(true);
    }

    async function saveAs(checked) {
      if (!M.state.doc || (checked !== true && !checkBeforeSave())) return;
      const name = M.state.fileName || ((M.state.doc.elementId || opts.fallbackName || 'model') + '.json');
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          const h = await FY.recent.pick(o => window.showSaveFilePicker(o), { suggestedName: name, types: pickerTypes, startIn: M.state.fileHandle || undefined });
          await write(h);
          FY.recent.set(h);
          M.state.fileHandle = h;
          M.state.fileName = h.name;
          FY.bus.emit('saved');
        } catch (ex) { if (ex.name !== 'AbortError') app().note('error', 'Speichern fehlgeschlagen', [ex.message]); }
        return;
      }
      const url = URL.createObjectURL(new Blob([serialize()], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      M.state.fileName = name;
      M.state.dirty = false;
      FY.bus.emit('saved');
      app().note('ok', `„${name}“ als Download gespeichert`, ['Dieser Browser kann nicht direkt in die Datei schreiben (nur Chrome/Edge).']);
    }

    async function write(handle) {
      const w = await handle.createWritable();
      await w.write(serialize());
      await w.close();
      M.state.fileMtime = await diskTime(handle);
      M.state.externalChange = false;
      M.state.dirty = false;
      FY.bus.emit('saved');
      app().note('ok', `Gespeichert: ${handle.name}`);
    }

    function bindDrop() {
      let depth = 0;
      const overlay = document.createElement('div');
      overlay.className = 'drop';
      overlay.innerHTML = '<p>JSON-Datei hier ablegen</p>';
      window.addEventListener('dragenter', ev => { if (ev.dataTransfer && [...ev.dataTransfer.types].includes('Files')) { depth++; document.body.appendChild(overlay); } });
      window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) overlay.remove(); });
      window.addEventListener('dragover', ev => ev.preventDefault());
      window.addEventListener('drop', ev => {
        ev.preventDefault(); depth = 0; overlay.remove();
        const f = ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (f) openDropped(f);
      });
    }

    return { open, save, saveAs, serialize, parse, bindDrop, hasFS };
  }

  return { create, hasFS };
})();
