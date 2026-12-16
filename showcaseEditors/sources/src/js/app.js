/*
 * app.js – Einstieg: Kopfzeile, Datei-Menü, Auswahl, Tastatur, Zusammenspiel der Teile.
 *
 * Datenfluss: Modell ändert sich (SE.model.mutate) → 'change' → Befunde neu berechnen →
 * Seitenleiste, Diagramm (Layout neu), Inspector und Kopfzeile neu zeichnen.
 */
window.SE = window.SE || {};

SE.app = (function () {
  const M = SE.model;
  const C = SE.config.collections;
  const { h, clear } = SE.util;
  let selectedKey = null;
  let findingsCache = [];
  let topEl, noteTimer = null;

  /* ---------------- Auswahl ---------------- */
  const selected = () => selectedKey;
  function select(key, opts) {
    selectedKey = key && (M.entry(key) || isRefKey(key)) ? key : null;
    const e = selectedKey && M.entry(selectedKey);
    if (e && opts && opts.syncTab && SE.sidebar.state.tab !== 'findings') SE.sidebar.state.tab = e.coll;
    renderAll(false);
    if (e && opts && opts.center) SE.diagram.centerOn(selectedKey);
  }

  const findings = () => findingsCache;
  /** Schlüssel aus dem Verwendungs-Band (Elemente bzw. Modelle anderer Dateien) */
  function isRefKey(key) {
    if (key.startsWith('use:')) return SE.refscan.state.byKey.has(key);
    if (key.startsWith('model:')) return SE.refscan.state.items.some(it => 'model:' + it.file === key);
    return false;
  }

  function renderAll(recheck) {
    if (recheck !== false) findingsCache = SE.checks.run();
    SE.sidebar.render();
    SE.diagram.render();
    SE.inspector.render();
    renderTop();
  }

  /* ---------------- Kopfzeile ---------------- */
  function renderTop() {
    clear(topEl);
    const d = M.state.doc;
    const st = M.state;
    topEl.append(
      h('span', { class: 'logo' }, SE.config.brand),
      h('span', { class: 'top-sep' }),
      h('span', { class: 'top-app' }, SE.config.appName),
      menu(),
      h('span', { class: 'grow' }),
      d ? h('span', { class: 'saved' + (st.dirty ? ' dirty' : '') }, st.dirty ? '● ungespeicherte Änderungen' : (st.fileName ? 'gespeichert' : '')) : null,
      d ? h('span', { class: 'histb' },
        h('button', { class: 'ibtn', title: 'Rückgängig (Ctrl+Z)', disabled: !st.undo.length, onclick: () => M.undo() }, '↶'),
        h('button', { class: 'ibtn', title: 'Wiederholen (Ctrl+Shift+Z)', disabled: !st.redo.length, onclick: () => M.redo() }, '↷')) : null,
      h('div', { class: 'seg' },
        h('button', { onclick: () => SE.fileio.open(), title: 'Ctrl+O' }, 'Öffnen'),
        h('button', { class: d ? 'on' : '', disabled: !d, onclick: () => SE.fileio.save(), title: 'Ctrl+S' }, 'Speichern')));
    document.title = (d ? (st.dirty ? '● ' : '') + (d.name || st.fileName || 'Modell') + ' – ' : '') + SE.config.appName;
  }

  function menu() {
    const d = M.state.doc;
    const wrap = h('div', { class: 'mm' });
    const btn = h('button', { class: 'mm-btn', onclick: () => toggle() },
      h('span', { class: 'nm' }, d ? (d.name || '(ohne Namen)') : 'Kein Modell'),
      M.state.fileName ? h('span', { class: 'dm-badge' }, M.state.fileName) : null,
      h('span', { class: 'chev' }));
    wrap.append(btn);
    let pop = null, scrim = null;
    const close = () => { if (pop) { pop.remove(); scrim.remove(); pop = null; } };
    const item = (label, kbd, fn, disabled) => h('button', { class: 'mm-item', disabled, onclick: () => { close(); fn(); } },
      h('span', { class: 'nm' }, label), kbd ? h('span', { class: 'kbd' }, kbd) : null);
    function toggle() {
      if (pop) { close(); return; }
      scrim = h('div', { class: 'mm-scrim', onclick: close });
      pop = h('div', { class: 'mm-pop' },
        h('div', { class: 'mm-hint' }, 'Datei'),
        item('Öffnen …', 'Ctrl+O', () => SE.fileio.open()),
        item('Ordner öffnen …', '', () => SE.refscan.openFolder()),
        item('Speichern', 'Ctrl+S', () => SE.fileio.save(), !d),
        item('Speichern unter …', 'Ctrl+Shift+S', () => SE.fileio.saveAs(), !d),
        h('div', { class: 'mm-div' }),
        item('+ Neues Modell', '', () => newModel()),
        SE.example ? item('Beispiel laden (' + SE.example.fileName + ')', '', () => loadExample()) : null,
        h('div', { class: 'mm-div' }),
        item('Modell-Eigenschaften', '', () => select(null), !d),
        h('div', { class: 'mm-div' }),
        h('div', { class: 'mm-hint' }, 'Verwendung in anderen Modellen'),
        item('Ordner durchsuchen …', '', () => SE.refscan.chooseAndScan(), !d),
        item('Neu einlesen', '', () => SE.refscan.rescan(), !SE.refscan.state.dirHandle),
        h('div', { class: 'mm-hint' }, SE.fileio.hasFS
          ? 'Speichern schreibt direkt in die geöffnete Datei.'
          : 'Dieser Browser speichert als Download (direktes Schreiben nur in Chrome/Edge).'));
      wrap.append(scrim, pop); // gleicher Stapelkontext wie die Kopfzeile, sonst verdeckt der Scrim das Menü
    }
    return wrap;
  }

  /* ---------------- Meldungen ---------------- */
  function note(kind, title, lines) {
    document.querySelectorAll('.note').forEach(n => n.remove());
    clearTimeout(noteTimer);
    const el = h('div', { class: 'note note-' + (kind === 'ok' ? 'ok' : 'error') },
      h('div', null, h('p', null, h('b', null, title)), lines && lines.length ? h('ul', null, lines.map(l => h('li', null, l))) : null),
      h('button', { class: 'ibtn', onclick: () => el.remove() }, '×'));
    document.body.append(el);
    if (kind === 'ok') noteTimer = setTimeout(() => el.remove(), 3500);
  }

  /** Auswahl aus einer kurzen Liste (Modal). Liefert den gewählten Text oder null. */
  function choose(title, text, options) {
    return new Promise(resolve => {
      const done = v => { scrim.remove(); resolve(v); };
      const scrim = h('div', { class: 'modal-scrim', onclick: ev => { if (ev.target === scrim) done(null); } },
        h('div', { class: 'modal' },
          h('h2', null, title), h('p', { class: 'small' }, text),
          h('div', { class: 'modal-list' }, options.map(o => h('button', { class: 'mm-item', onclick: () => done(o) }, h('span', { class: 'nm' }, o)))),
          h('div', { class: 'modal-foot' }, h('button', { class: 'btn btn-g btn-s', onclick: () => done(null) }, 'Abbrechen'))));
      document.body.append(scrim);
    });
  }

  function confirmDiscard() {
    return !M.state.dirty || window.confirm('Ungespeicherte Änderungen verwerfen?');
  }

  /* ---------------- Aktionen ---------------- */
  function newModel() {
    if (!confirmDiscard()) return;
    M.load(M.newModel(), null, null);
  }
  function loadExample() {
    if (!SE.example || !confirmDiscard()) return;
    M.load(SE.util.clone(SE.example.data), SE.example.fileName, null);
  }

  function createElement(coll) {
    const sel = selectedKey && M.entry(selectedKey);
    const init = {};
    if (sel && sel.coll === 'Categories' && coll !== 'Categories') init.category = sel.key;
    if (sel && sel.coll === 'Categories' && coll === 'Categories') init.parent = sel.key;
    if (sel && sel.coll === 'Organisations' && coll === 'Sources') init.organisation = sel.key;
    afterCreate(M.create(coll, init));
  }
  function createChild(key) {
    const e = M.entry(key);
    if (!e || !e.id) return;
    afterCreate(M.create(e.coll, { parent: M.refOf(e.coll, e.id) }));
  }
  function createInCategory(catKey, coll) { afterCreate(M.create(coll, { category: catKey })); }
  function createSourceFor(orgKey) { afterCreate(M.create('Sources', { organisation: orgKey })); }
  function afterCreate(key) {
    select(key, { center: true });
    setTimeout(() => { const n = document.querySelector('.ed-name'); if (n) { n.focus(); n.select(); } }, 30);
  }

  function removeElement(key) {
    const e = M.entry(key);
    if (!e) return;
    const refs = M.referencesTo(key);
    const kids = refs.filter(r => r.prop === 'parent' || (r.prop === 'category' && e.coll === 'Categories')).length;
    const others = refs.length - kids;
    const lines = [`${C[e.coll].single} „${M.label(e)}“ (${e.id}) löschen?`];
    if (kids) lines.push(`${kids} untergeordnete Element(e) rücken eine Ebene nach oben.`);
    if (others) lines.push(`${others} weitere Verweis(e) (organisation, derivations) werden entfernt.`);
    if (!window.confirm(lines.join('\n'))) return;
    const parentKey = e.parent ? e.parent.key : (e.category ? e.category.key : null);
    M.remove(key);
    select(parentKey && M.entry(parentKey) ? parentKey : null);
  }

  /* ---------------- Tastatur ---------------- */
  function bindKeys() {
    window.addEventListener('keydown', ev => {
      const mod = ev.ctrlKey || ev.metaKey;
      const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName);
      if (mod && ev.key.toLowerCase() === 's') { ev.preventDefault(); if (document.activeElement) document.activeElement.blur(); setTimeout(() => ev.shiftKey ? SE.fileio.saveAs() : SE.fileio.save(), 0); }
      else if (mod && ev.key.toLowerCase() === 'o') { ev.preventDefault(); SE.fileio.open(); }
      else if (mod && ev.key.toLowerCase() === 'z' && !inField) { ev.preventDefault(); ev.shiftKey ? M.redo() : M.undo(); }
      else if (mod && ev.key.toLowerCase() === 'y' && !inField) { ev.preventDefault(); M.redo(); }
      else if (ev.key === 'Escape' && !inField) select(null);
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && !inField && selectedKey) { ev.preventDefault(); removeElement(selectedKey); }
      else if (ev.key === 'f' && !inField && !mod && selectedKey) SE.diagram.centerOn(selectedKey);
    });
    window.addEventListener('beforeunload', ev => { if (M.state.dirty) { ev.preventDefault(); ev.returnValue = ''; } });
  }

  /* ---------------- Start ---------------- */
  function init() {
    topEl = document.getElementById('top');
    SE.sidebar.mount(document.getElementById('side'));
    SE.diagram.mount(document.getElementById('canvas'));
    SE.inspector.mount(document.getElementById('insp'));
    SE.bus.on('load', () => { selectedKey = null; SE.refscan.clear(); SE.diagram.resetFit(); renderAll(); });
    SE.bus.on('refs', () => { if (selectedKey && !M.entry(selectedKey) && !isRefKey(selectedKey)) selectedKey = null; SE.diagram.resetFit(); renderAll(); });
    // Neu zeichnen erst nach dem laufenden Ereignis: bei Tab ist der Fokus dann schon im nächsten Feld
    // und wird vom Inspector wiederhergestellt; mehrere Änderungen in Folge werden zusammengefasst.
    let pending = null;
    SE.bus.on('change', opts => {
      if (opts.renamed && selectedKey === opts.renamed.from) selectedKey = opts.renamed.to;
      if (selectedKey && !M.entry(selectedKey) && !isRefKey(selectedKey)) selectedKey = null;
      clearTimeout(pending);
      pending = setTimeout(() => renderAll(), 0);
    });
    SE.bus.on('saved', () => renderAll(true));
    SE.fileio.bindDrop();
    bindKeys();
    renderAll();
  }

  return {
    init, select, selected, findings, note, choose, confirmDiscard, newModel, loadExample,
    createElement, createChild, createInCategory, createSourceFor, removeElement, renderAll
  };
})();

/* Schrift vor dem ersten Layout laden – Textbreiten im Diagramm werden damit gemessen. */
(document.fonts && document.fonts.load
  ? Promise.all(Object.values(SE.config.fonts).map(f => document.fonts.load(f))).catch(() => null)
  : Promise.resolve()
).then(() => SE.app.init());
