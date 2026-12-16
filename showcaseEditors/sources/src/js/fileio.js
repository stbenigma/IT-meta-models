/*
 * fileio.js – Öffnen und Speichern.
 *
 * Chromium-Browser (Chrome, Edge): File System Access API – „Speichern“ schreibt in die geöffnete Datei.
 * Andere Browser (Firefox, Safari): Öffnen über Dateiauswahl, Speichern als Download.
 * Zusätzlich: Datei per Drag & Drop auf das Fenster ziehen.
 */
window.SE = window.SE || {};

SE.fileio = (function () {
  const M = SE.model;
  const hasFS = typeof window.showOpenFilePicker === 'function';
  const pickerTypes = [{ description: 'JSON', accept: { 'application/json': ['.json'] } }];

  function serialize() {
    const j = SE.config.json;
    return JSON.stringify(M.state.doc, null, j.indent) + (j.finalNewline ? '\n' : '');
  }

  function parse(text, name, handle) {
    let doc;
    try { doc = JSON.parse(text); }
    catch (ex) { SE.app.note('error', `„${name}“ ist kein gültiges JSON`, [ex.message]); return; }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) { SE.app.note('error', `„${name}“: oberste Ebene muss ein Objekt sein`); return; }
    M.load(doc, name, handle);
    if (doc.modelType !== SE.config.modelType)
      SE.app.note('error', `Achtung: modelType ist „${doc.modelType}“, erwartet „${SE.config.modelType}“`, ['Die Datei wird trotzdem angezeigt; Befunde siehe links.']);
  }

  async function open() {
    if (!SE.app.confirmDiscard()) return;
    if (hasFS) {
      try {
        const [handle] = await window.showOpenFilePicker({ types: pickerTypes, multiple: false });
        const file = await handle.getFile();
        parse(await file.text(), file.name, handle);
      } catch (ex) { if (ex.name !== 'AbortError') SE.app.note('error', 'Öffnen fehlgeschlagen', [ex.message]); }
      return;
    }
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = async () => { const f = inp.files[0]; if (f) parse(await f.text(), f.name, null); };
    inp.click();
  }

  async function openDropped(file) {
    if (!SE.app.confirmDiscard()) return;
    parse(await file.text(), file.name, null);
  }

  function checkBeforeSave() {
    const errs = SE.app.findings().filter(f => f.level === 'error').length;
    return !errs || window.confirm(`Das Modell hat ${errs} Fehler (Schema/Semantik). Trotzdem speichern?`);
  }

  async function save() {
    if (!M.state.doc || !checkBeforeSave()) return;
    const h = M.state.fileHandle;
    if (h && h.createWritable) {
      try { await write(h); return; }
      catch (ex) { if (ex.name === 'AbortError') return; SE.app.note('error', 'Speichern fehlgeschlagen', [ex.message]); return; }
    }
    await saveAs(true);
  }

  async function saveAs(checked) {
    if (!M.state.doc || (!checked && !checkBeforeSave())) return;
    const name = M.state.fileName || ((M.state.doc.elementId || 'sources') + '.json');
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: name, types: pickerTypes });
        await write(h);
        M.state.fileHandle = h;
        M.state.fileName = h.name;
        SE.bus.emit('saved');
      } catch (ex) { if (ex.name !== 'AbortError') SE.app.note('error', 'Speichern fehlgeschlagen', [ex.message]); }
      return;
    }
    const url = URL.createObjectURL(new Blob([serialize()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    M.state.fileName = name;
    M.state.dirty = false;
    SE.bus.emit('saved');
    SE.app.note('ok', `„${name}“ als Download gespeichert`, ['Dieser Browser kann nicht direkt in die Datei schreiben (nur Chrome/Edge).']);
  }

  async function write(handle) {
    const w = await handle.createWritable();
    await w.write(serialize());
    await w.close();
    M.state.dirty = false;
    SE.bus.emit('saved');
    SE.app.note('ok', `Gespeichert: ${handle.name}`);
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
})();
