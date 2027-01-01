/*
 * shell.js – gemeinsames Gerüst der Showcase-Editoren: Menü, Meldungen, Neues Modell/Beispiel, Ordner (öffnen,
 * wählen, neu einlesen, Bericht), Tastatur, Verdrahtung der Ereignisse und Start nach dem Laden der Schrift.
 *
 *   const S = FY.shell.create({
 *     config, model, ext: () => X.ext, example: () => X.example, app: () => X.app,
 *     fallbackName,                     Dateiname für „Speichern unter“ ohne geöffnete Datei
 *     fileHint,                         Überschrift des Datei-Menüs (Standard „Datei“)
 *     overview: { label, run },         Menüeintrag „Modell-Eigenschaften“ bzw. „Übersicht der Datei“
 *     extraItems: () => [...],          weitere Menüeinträge (vor „Verweise in andere Modelle“)
 *     folderChoice: { title, text },    Auswahl im „Ordner öffnen …“, wenn mehrere Dateien des modelType vorliegen
 *     report: { scope(h) → bool, what, none },  Bericht nach dem Einlesen: welche Verweise zählen
 *     keys: { selected(), escape(), remove(key), focus(key) },
 *     render(recheck),                  alles neu zeichnen
 *     onLoad(), onChange(o), onRefs()   zusätzlich zu den Standard-Reaktionen (onRefs: Ordner neu gelesen)
 *     mount: { side: () => part, … }    Teile mit mount(el), je Element-id
 *     setIo(io)                         erhält das FY.fileio-Objekt, bevor die Teile gezeichnet werden
 *   })
 *   S.io, S.note, S.confirmDiscard, S.newModel, S.loadExample, S.migrate, S.chooseFolder, S.rescan, S.openFolder,
 *   S.report, S.renderTop, S.init()
 *   FY.shell.start(config, run)         Schrift laden, dann run()
 *
 * Menü: Ist im Modell noch der alte Name „derivations“ (heute MetaProperties.sourceRefs) in Gebrauch, bietet das
 * Menü „derivations → sourceRefs umbenennen“ an (ein Undo-Schritt).
 */
window.FY = window.FY || {};

FY.shell = (function () {
  function create(o) {
    const M = o.model;
    const X = () => o.ext();
    let topEl;
    const S = {};

    const note = (k, t, l) => FY.ui.note(k, t, l);
    const confirmDiscard = () => !M.state.dirty || window.confirm('Ungespeicherte Änderungen verwerfen?');

    function newModel() { if (confirmDiscard()) M.load(M.newModel(), null, null); }
    function loadExample() { const ex = o.example && o.example(); if (ex && confirmDiscard()) M.load(FY.util.clone(ex.data), ex.fileName, null); }

    function migrate() {
      const n = M.migrateSourceRefs();
      if (n) note('ok', `${n}× „${FY.docmodel.LEGACY_SOURCE_REFS}“ in „${FY.docmodel.SOURCE_REFS}“ umbenannt`, ['Rückgängig: Ctrl+Z']);
    }

    function renderTop() {
      const d = M.state.doc, x = X(), ex = o.example && o.example();
      const legacy = d && M.legacySourceRefs ? M.legacySourceRefs() : 0;
      FY.ui.renderTop(topEl, {
        brand: o.config.brand, appName: o.config.appName, model: M, io: S.io,
        items: () => [
          { hint: o.fileHint || 'Datei' },
          { label: 'Öffnen …', kbd: 'Ctrl+O', run: () => S.io.open() },
          { label: 'Ordner öffnen …', run: () => openFolder() },
          { label: 'Speichern', kbd: 'Ctrl+S', run: () => S.io.save(), disabled: !d },
          { label: 'Speichern unter …', kbd: 'Ctrl+Shift+S', run: () => S.io.saveAs(), disabled: !d },
          { divider: true },
          { label: '+ Neues Modell', run: () => newModel() },
          ex ? { label: 'Beispiel laden (' + ex.fileName + ')', run: () => loadExample() } : null,
          { divider: true },
          o.overview ? { label: o.overview.label, run: () => o.overview.run(), disabled: !d } : null,
          ...(o.extraItems ? o.extraItems() : []),
          legacy ? { label: `derivations → sourceRefs umbenennen (${legacy})`, run: () => migrate() } : null,
          { divider: true },
          { hint: 'Verweise in andere Modelle' },
          { label: x.loaded() ? `Anderen Ordner wählen … (jetzt „${x.state.folder}“)` : 'Ordner wählen …', run: () => chooseFolder(), disabled: !d },
          { label: 'Neu einlesen', run: () => rescan(), disabled: !x.state.dirHandle },
          { hint: S.io.hasFS ? 'Speichern schreibt direkt in die geöffnete Datei.' : 'Dieser Browser speichert als Download (direktes Schreiben nur in Chrome/Edge).' }
        ]
      });
    }

    /* ---------------- Ordner: externe Verweise ---------------- */
    async function chooseFolder() {
      if (!M.state.doc) return;
      try {
        const r = await FY.folder.pick({ startIn: M.state.fileHandle });
        X().load(r.name, r.files, r.skipped, r.dirHandle);
        report();
      } catch (ex) { if (ex.name !== 'AbortError') note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); }
    }
    async function rescan() {
      const x = X();
      if (!x.state.dirHandle) { chooseFolder(); return; }
      try { const r = await FY.folder.read(x.state.dirHandle); x.load(x.state.folder, r.files, r.skipped, x.state.dirHandle); report(); }
      catch (ex) { note('error', 'Neu einlesen fehlgeschlagen', [ex.name + ': ' + ex.message]); }
    }
    /** Ordner öffnen: Datei des eigenen modelType darin wählen, öffnen und die übrigen Dateien für Verweise lesen. */
    async function openFolder() {
      if (!confirmDiscard()) return;
      let r;
      try { r = await FY.folder.pick({ write: true }); }
      catch (ex) { if (ex.name !== 'AbortError') note('error', 'Ordner konnte nicht gelesen werden', [ex.name + ': ' + ex.message]); return; }
      const mt = o.config.modelType;
      const candidates = r.files.filter(f => { try { return JSON.parse(f.text).modelType === mt; } catch (x) { return false; } });
      if (!candidates.length) { note('error', `Im Ordner „${r.name}“ gibt es keine Datei mit modelType „${mt}“.`); return; }
      const fc = o.folderChoice || { title: 'Datei wählen', text: `mehrere ${mt}s` };
      const pick = candidates.length === 1 ? candidates[0].name : await FY.ui.choose(fc.title, `Ordner „${r.name}“ enthält ${fc.text}.`, candidates.map(c => c.name));
      const f = candidates.find(c => c.name === pick);
      if (!f) return;
      if (!S.io.parse(f.text, f.name, f.handle)) return;
      M.state.fileMtime = f.lastModified || null;   // für die Erkennung externer Änderungen (fileio.js)
      X().load(r.name, r.files, r.skipped, r.dirHandle);
      report();
    }
    function report() {
      const x = X();
      const rp = o.report || {};
      const ok = x.state.files.filter(f => !f.error).length, bad = x.state.files.length - ok;
      let ext = 0, unresolved = 0;
      const count = hh => {
        if (hh.ref.local || (rp.scope && !rp.scope(hh))) return;
        ext++; if (x.resolve(hh.holder[hh.prop]).status !== 'ok') unresolved++;
      };
      M.walkRefs(count);
      M.walkRefs(count, M.parseListRef);   // Listenverweise „datei#/Liste“
      note(unresolved ? 'error' : 'ok', `Ordner „${x.state.folder}“: ${ok} weitere JSON-Datei(en) gelesen`, [
        ext ? `${ext - unresolved} von ${ext} Verweis(en)${rp.what ? ' ' + rp.what : ''} in andere Modelle aufgelöst.` : (rp.none || 'Dieses Modell verweist auf keine anderen Modelle.'),
        unresolved ? `${unresolved} Verweis(e) nicht auflösbar – siehe Reiter „Befunde“.` : null,
        x.state.incoming.length ? `${x.state.incoming.length} Verweis(e) aus anderen Modellen zeigen auf Elemente dieser Datei.` : null,
        bad ? `${bad} Datei(en) übersprungen – Details unter „Befunde“ (Hinweise).` : null].filter(Boolean));
    }

    /* ---------------- Tastatur ---------------- */
    function bindKeys() {
      const k0 = o.keys || {};
      window.addEventListener('keydown', ev => {
        if (document.querySelector('.modal-scrim')) return;
        const mod = ev.ctrlKey || ev.metaKey;
        const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName);
        const k = ev.key.toLowerCase();
        const sel = k0.selected ? k0.selected() : null;
        if (mod && k === 's') { ev.preventDefault(); if (document.activeElement) document.activeElement.blur(); setTimeout(() => ev.shiftKey ? S.io.saveAs() : S.io.save(), 0); }
        else if (mod && k === 'o') { ev.preventDefault(); S.io.open(); }
        else if (mod && k === 'z' && !inField) { ev.preventDefault(); ev.shiftKey ? M.redo() : M.undo(); }
        else if (mod && k === 'y' && !inField) { ev.preventDefault(); M.redo(); }
        else if (ev.key === 'Escape' && !inField) { if (k0.escape) k0.escape(); }
        else if ((ev.key === 'Delete' || ev.key === 'Backspace') && !inField && sel && k0.remove) { ev.preventDefault(); k0.remove(sel); }
        else if (k === 'f' && !inField && !mod && sel && k0.focus) k0.focus(sel);
      });
      window.addEventListener('beforeunload', ev => { if (M.state.dirty) { ev.preventDefault(); ev.returnValue = ''; } });
    }

    /* ---------------- Start ---------------- */
    function init() {
      topEl = document.getElementById('top');
      S.io = FY.fileio.create({ model: M, app: o.app, modelType: o.config.modelType, json: o.config.json, fallbackName: o.fallbackName });
      if (o.setIo) o.setIo(S.io);
      const mt = o.mount || {};
      for (const [id, part] of Object.entries(mt)) part().mount(document.getElementById(id));
      FY.bus.on('load', () => { X().clear(); FY.picker.forget(); if (o.onLoad) o.onLoad(); o.render(); });
      FY.bus.on('refs', () => { if (o.onRefs) o.onRefs(); o.render(); });
      let pending = null;
      FY.bus.on('change', ev => {
        if (o.onChange) o.onChange(ev);
        clearTimeout(pending);
        pending = setTimeout(() => o.render(), 0);
      });
      FY.bus.on('saved', () => o.render(true));
      S.io.bindDrop();
      bindKeys();
      o.render();
    }

    Object.assign(S, { note, confirmDiscard, newModel, loadExample, migrate, renderTop, chooseFolder, rescan, openFolder, report, init });
    return S;
  }
  /** Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen –, dann run() */
  function start(config, run) {
    const fonts = Object.values(config.fonts || {});
    (document.fonts && document.fonts.load && fonts.length
      ? Promise.all(fonts.map(f => document.fonts.load(f))).catch(() => null)
      : Promise.resolve()
    ).then(run);
  }

  return { create, start };
})();
