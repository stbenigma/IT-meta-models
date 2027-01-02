/*
 * recent.js – merkt sich die zuletzt benutzte Datei bzw. den Ordner (FileSystemHandle) in IndexedDB,
 * damit Datei- und Ordnerdialoge beim nächsten Mal dort starten (startIn). Gilt für alle Showcase-Editoren
 * gemeinsam, auch über Neuladen und Browser-Neustart hinweg.
 *
 *   await FY.recent.get()          → Handle oder null
 *   FY.recent.set(handle)          speichert (Fehler werden ignoriert)
 *   await FY.recent.pick(fn, opts) ruft fn(opts + startIn) auf; scheitert startIn (Handle veraltet, Ordner
 *                                  gelöscht, Browser lehnt ab …), wird fn(opts) ohne startIn erneut aufgerufen.
 *                                  Nur AbortError (Abbruch durch die Benutzerin) wird weitergereicht.
 *
 * Nur Chrome/Edge: Firefox und Safari haben keine File System Access API; dort bestimmt der Browser selbst,
 * wo der Dateidialog startet, und eine Webseite kann das nicht beeinflussen.
 * Zusätzlich setzen die Dialoge eine feste id – Chromium merkt sich dazu den letzten Ordner selbst (zweite Sicherung).
 */
window.FY = window.FY || {};

FY.recent = (function () {
  const DB = 'fyayc-showcase-editors', STORE = 'handles', KEY = 'lastLocation';
  const PICKER_ID = 'fyayc-json';
  let dbp = null;

  function db() {
    if (!dbp) dbp = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('kein IndexedDB')); return; }
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
    });
    return dbp;
  }
  async function get() {
    try {
      const d = await db();
      return await new Promise(res => {
        const rq = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
        rq.onsuccess = () => res(rq.result || null);
        rq.onerror = () => res(null);
      });
    } catch (e) { return null; }
  }
  async function set(handle) {
    if (!handle) return;
    try {
      const d = await db();
      d.transaction(STORE, 'readwrite').objectStore(STORE).put(handle, KEY);
    } catch (e) { /* ohne Gedächtnis weiterarbeiten */ }
  }
  /** Dialog mit startIn (zuletzt benutzt bzw. opts.startIn) öffnen, bei jedem Fehler ausser Abbruch ohne startIn. */
  async function pick(fn, opts) {
    const o = Object.assign({ id: PICKER_ID }, opts || {});
    const start = o.startIn || await get();
    delete o.startIn;
    if (start) {
      try { return await fn(Object.assign({ startIn: start }, o)); }
      catch (ex) { if (ex.name === 'AbortError') throw ex; }
    }
    try { return await fn(o); }
    catch (ex) { if (ex.name === 'AbortError' || !o.id) throw ex; const p = Object.assign({}, o); delete p.id; return fn(p); }
  }
  return { get, set, pick, PICKER_ID };
})();
