/*
 * folder.js – Ordner wählen und die *.json-Dateien darin lesen (für alle Showcase-Editoren).
 *
 *   FY.folder.pick({ startIn, write })  → { name, dirHandle|null, files:[{name, text, handle, lastModified}], skipped:[{name, reason}] }
 *   FY.folder.read(dirHandle)           → { files, skipped }   (erneut einlesen ohne Dialog, nur Chrome/Edge)
 *
 * Chrome/Edge: showDirectoryPicker. startIn (Handle der geöffneten Datei, sonst zuletzt benutzter Ort) ist nur ein Komfort: wirft der Browser
 * damit irgendeinen Fehler (TypeMismatchError, NotFoundError, SecurityError, TypeError …), wird der Dialog ohne
 * startIn erneut geöffnet. Nur ein Abbruch durch die Benutzerin (AbortError) beendet die Auswahl.
 * Firefox/Safari: <input type="file" webkitdirectory>; zum erneuten Einlesen muss der Ordner nochmals gewählt werden.
 *
 * Gelesen werden nur *.json direkt im Ordner (keine Unterordner). Ein einzelner Eintrag, der sich nicht lesen
 * lässt (Alias/Symlink, Paket, laufender Download, fehlende Rechte …), wird übersprungen und in skipped gemeldet –
 * er bricht nie das Einlesen des ganzen Ordners ab.
 */
window.FY = window.FY || {};

FY.folder = (function () {
  const hasPicker = typeof window.showDirectoryPicker === 'function';

  async function pick(opts) {
    const o = opts || {};
    if (hasPicker) {
      const mode = { mode: o.write ? 'readwrite' : 'read' };
      // startIn: übergebener Handle (geöffnete Datei) oder zuletzt benutzter Ort; Fallback in FY.recent.pick
      const dir = await FY.recent.pick(x => window.showDirectoryPicker(x), Object.assign({ startIn: o.startIn || undefined }, mode));
      FY.recent.set(dir);
      const r = await read(dir);
      return { name: dir.name, dirHandle: dir, files: r.files, skipped: r.skipped };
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
        const name = (all[0].webkitRelativePath || '').split('/')[0] || '(Ordner)';
        const files = [], skipped = [];
        for (const f of top) {
          try { files.push({ name: f.name, text: await f.text(), handle: null, lastModified: f.lastModified }); }
          catch (ex) { skipped.push({ name: f.name, reason: ex.name + ': ' + ex.message }); }
        }
        files.sort((a, b) => a.name.localeCompare(b.name));
        resolve({ name, dirHandle: null, files, skipped });
      };
      inp.click();
    });
  }

  async function read(dir) {
    const files = [], skipped = [];
    let it;
    try { it = dir.entries(); }
    catch (ex) { skipped.push({ name: '(Ordnerliste)', reason: ex.name + ': ' + ex.message }); return { files, skipped }; }
    while (true) {
      let step;
      try { step = await it.next(); }
      catch (ex) { skipped.push({ name: '(Ordnerliste)', reason: ex.name + ': ' + ex.message }); break; }
      if (step.done) break;
      const [name, h] = step.value;
      if (!/\.json$/i.test(name)) continue;
      if (h.kind !== 'file') { skipped.push({ name, reason: 'keine normale Datei (' + h.kind + ')' }); continue; }
      try {
        const f = await h.getFile();
        files.push({ name, text: await f.text(), handle: h, lastModified: f.lastModified });
      } catch (ex) { skipped.push({ name, reason: ex.name + ': ' + ex.message }); }
    }
    files.sort((a, b) => a.name.localeCompare(b.name));
    return { files, skipped };
  }

  return { pick, read, hasPicker };
})();
