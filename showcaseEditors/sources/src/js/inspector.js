/*
 * inspector.js – rechte Spalte: Eigenschaften des gewählten Elements bzw. des Modells bearbeiten.
 *
 * Eingaben werden beim Verlassen des Feldes (change) übernommen – ein Undo-Schritt je Feld.
 * Welche Felder es gibt, folgt dem Schema (MetaProperties + typspezifische Eigenschaften);
 * Eigenschaften, die das Schema nicht kennt, werden angezeigt (nur löschbar) und nie stillschweigend entfernt.
 */
window.SE = window.SE || {};

SE.inspector = (function () {
  const M = SE.model;
  const C = SE.config.collections;
  const { h, clear } = SE.util;

  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', 'derivations', 'additionalProps'];
  const SPECIFIC = {
    Categories: ['parent'],
    Organisations: ['webpage', 'category', 'parent'],
    Sources: ['externalReference', 'category', 'organisation', 'parent']
  };
  const ROOT_KNOWN = META.concat(['modelType', 'Categories', 'Sources', 'Organisations']);
  const folded = {};
  let root;

  function mount(el) { root = el; }

  function statusValues() {
    try { return SE.schemas['GeneralStructures-schema.json'].$defs.MetaProperties.properties.status.enum; }
    catch (e) { return ['working', 'commited', 'accepted', 'published']; }
  }

  /* ---------------- Rendern mit Fokus-Erhalt ---------------- */
  function render() {
    if (!root) return;
    const act = document.activeElement;
    const f = act && root.contains(act) ? act.getAttribute('data-f') : null;
    const sel = f && act.selectionStart !== undefined ? [act.selectionStart, act.selectionEnd] : null;
    const scroll = root.scrollTop;
    clear(root);
    const key = SE.app.selected();
    const e = key && M.entry(key);
    if (!M.state.doc) root.append(h('div', { class: 'insp-empty' }, h('h3', null, 'Kein Modell'), h('p', { class: 'small' }, 'Öffnen Sie eine Datei oder legen Sie ein neues Modell an.'), legend()));
    else if (e) root.append(elementForm(e));
    else if (key && key.startsWith('use:')) root.append(useView(SE.refscan.state.byKey.get(key)));
    else if (key && key.startsWith('model:')) root.append(modelUseView(key.slice(6)));
    else root.append(modelForm());
    // Fokus-Schlüssel für Bedienelemente ohne eigenes data-f (Position in Dokumentreihenfolge)
    root.querySelectorAll('input, select, textarea, button, a').forEach((el, i) => { if (!el.hasAttribute('data-f')) el.setAttribute('data-f', 'auto-' + i); });
    root.scrollTop = scroll;
    if (f) {
      const el = root.querySelector(`[data-f="${CSS.escape(f)}"]`);
      if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (x) { /* select */ } }
    }
    root.querySelectorAll('textarea.ta').forEach(autosize);
  }

  /* ---------------- Formular: Element ---------------- */
  function elementForm(e) {
    const o = e.obj;
    const coll = e.coll;
    const known = new Set(META.concat(SPECIFIC[coll]));
    const wrap = h('div', { class: 'ed' });

    // Kopf
    wrap.append(h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: o.name || '', placeholder: 'Name', onchange: ev => M.setProp(e.key, 'name', ev.target.value) }),
      h('div', { class: 'ed-sup' },
        h('span', { class: 'kind kind-' + e.kind }, C[coll].single),
        breadcrumb(e),
        h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, e.id || '–')))));

    // Identität und Einordnung
    const idErr = h('div', { class: 'fld-hint prop-err' });
    wrap.append(fld('elementId', h('input', {
      class: 'inp', 'data-f': 'elementId', value: o.elementId || '', spellcheck: 'false',
      onchange: ev => { const msg = M.rename(e.key, ev.target.value.trim()); if (msg) { idErr.textContent = msg; ev.target.classList.add('is-bad'); } }
    }), 'Änderung zieht alle lokalen Verweise in dieser Datei nach.', idErr));

    if (coll === 'Categories') {
      wrap.append(fld('Übergeordnete Kategorie', refSelect(e, 'parent', 'Categories', '– keine (oberste Ebene) –')));
    } else {
      wrap.append(placementFields(e));
      if (coll === 'Sources') wrap.append(fld('Organisation', refSelect(e, 'organisation', 'Organisations', '– keine –'), 'verantwortliche Organisation (Verbindungslinie im Diagramm)'));
    }
    if (coll === 'Sources') wrap.append(uriField(e, 'externalReference', 'Externe Referenz (URI)', 'Dokument, Webseite … (http(s)://, urn:, file://)'));
    if (coll === 'Organisations') wrap.append(uriField(e, 'webpage', 'Webseite (URI)', 'elektronischer Einstiegspunkt der Organisation'));

    // Allgemein
    wrap.append(h('div', { class: 'ed-grid2' },
      fld('Version', h('input', { class: 'inp', 'data-f': 'version', value: o.version || '', onchange: ev => M.setProp(e.key, 'version', ev.target.value) })),
      fld('Status', statusSelect(e.key, o.status))));
    wrap.append(fld('Beschreibung', textarea('description', o.description, v => M.setProp(e.key, 'description', v))));
    wrap.append(fld('Tags', tagInput(e.key, 'tags', o.tags)));

    wrap.append(section('notes', 'Notizen', (o.notes || []).length, notesEditor(e.key, o.notes)));
    wrap.append(section('derivations', 'Derivationen', (o.derivations || []).length, derivationsEditor(e)));
    wrap.append(section('additionalProps', 'Zusätzliche Eigenschaften', countProps(o.additionalProps), additionalPropsEditor(e.key, o.additionalProps)));

    const unknown = Object.keys(o).filter(k => !known.has(k) && !k.startsWith('$'));
    const dollar = Object.keys(o).filter(k => k.startsWith('$'));
    if (unknown.length || dollar.length) wrap.append(section('unknown', 'Weitere Eigenschaften', unknown.length + dollar.length, unknownEditor(e.key, o, unknown.concat(dollar))));

    // Beziehungen und Befunde
    wrap.append(section('usage', 'Verwendet von', usageCount(e), usageList(e)));
    if (coll === 'Sources' && SE.refscan.loaded()) {
      const its = SE.refscan.itemsFor(e.key);
      wrap.append(section('usedIn', 'Verwendet in Modellen', its.length, its.length
        ? h('div', { class: 'chips' }, its.map(it => h('button', { class: 'chip chip-btn chip-rel', title: it.file, onclick: () => SE.app.select(it.key, { center: true }) },
          h('span', { class: 'chip-pre' }, it.type), it.name)))
        : h('span', { class: 'small muted' }, `Kein Modell im Ordner „${SE.refscan.state.folder}“ verweist auf diese Source.`)));
    }
    const fs = SE.app.findings().filter(f => f.key === e.key);
    if (fs.length) wrap.append(section('findings', 'Befunde', fs.length, findingsList(fs)));

    wrap.append(h('div', { class: 'ed-foot' },
      h('button', { class: 'btn btn-g btn-s', onclick: () => SE.app.createChild(e.key) }, coll === 'Categories' ? '+ Unterkategorie' : '+ Unterelement'),
      coll === 'Categories' ? h('button', { class: 'btn btn-g btn-s', onclick: () => SE.app.createInCategory(e.key, 'Sources') }, '+ Source hier') : null,
      coll === 'Organisations' ? h('button', { class: 'btn btn-g btn-s', onclick: () => SE.app.createSourceFor(e.key) }, '+ Source dieser Organisation') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => SE.app.removeElement(e.key) }, 'Löschen')));
    return wrap;
  }

  function breadcrumb(e) {
    const anc = M.ancestors(e).reverse();
    if (!anc.length) return null;
    return h('span', { class: 'crumbs' }, anc.map((a, i) => [i ? ' › ' : '', h('button', { class: 'ent-ref', onclick: () => SE.app.select(a.key, { center: true, syncTab: true }) }, M.label(a))]));
  }

  /** category und parent schliessen sich laut Schema aus (not: required [category, parent]). */
  function placementFields(e) {
    const o = e.obj;
    const mode = o.parent !== undefined ? 'parent' : 'category';
    const single = C[e.coll].single;
    const seg = h('div', { class: 'seg seg-s' },
      h('button', { class: mode === 'category' ? 'on' : '', onclick: () => { if (mode !== 'category') M.setProps(e.key, { parent: undefined }); } }, 'Kategorie'),
      h('button', { class: mode === 'parent' ? 'on' : '', onclick: () => { if (mode !== 'parent') { M.setProps(e.key, { category: undefined, parent: firstCandidate(e) }); } } }, 'Übergeordnete ' + single));
    const control = mode === 'category'
      ? refSelect(e, 'category', 'Categories', '– keine –')
      : refSelect(e, 'parent', e.coll, '– keine (oberste Ebene) –');
    return h('div', { class: 'fld' },
      h('div', { class: 'lbl-row' }, h('span', { class: 'lbl' }, 'Einordnung'), seg),
      control,
      h('div', { class: 'fld-hint' }, 'category und parent schliessen sich gemäss Schema aus.'));
  }
  function firstCandidate(e) {
    const c = candidates(e, e.coll)[0];
    return c ? M.refOf(c.coll, c.id) : undefined;
  }
  function candidates(e, coll) {
    const excluded = new Set(coll === e.coll ? [e, ...M.descendants(e)] : []);
    return M.list(coll).filter(x => x.id && !x.duplicate && !excluded.has(x));
  }

  /** Auswahl eines lokalen Verweises; unbekannte/externe Werte bleiben als Option erhalten. */
  function refSelect(e, prop, coll, emptyLabel) {
    const cur = e.obj[prop];
    const sel = h('select', { class: 'inp sel', 'data-f': prop, onchange: ev => M.setProp(e.key, prop, ev.target.value || undefined) });
    sel.append(h('option', { value: '' }, emptyLabel));
    const opts = candidates(e, coll);
    const depthOf = x => { let d = 0, p = x.parent; const s = new Set(); while (p && !s.has(p)) { d++; s.add(p); p = p.parent; } return d; };
    const ordered = [];
    const visit = x => { ordered.push(x); x.children.forEach(c => { if (opts.includes(c)) visit(c); }); };
    opts.filter(x => !x.parent || !opts.includes(x.parent)).forEach(visit);
    for (const x of ordered) {
      const v = M.refOf(x.coll, x.id);
      sel.append(h('option', { value: v, selected: cur === v }, '  '.repeat(depthOf(x)) + M.label(x) + '  (' + x.id + ')'));
    }
    if (cur && !ordered.some(x => M.refOf(x.coll, x.id) === cur)) {
      const r = M.resolve(cur);
      sel.append(h('option', { value: cur, selected: true }, r ? `${M.label(r)} (${cur})` : `⚠ ${cur} (nicht auflösbar)`));
    }
    return sel;
  }

  function uriField(e, prop, label, hint) {
    const v = e.obj[prop] || '';
    const isLink = /^(https?|file):\/\//.test(v);
    return fld(label, h('div', { class: 'inp-row' },
      h('input', { class: 'inp', 'data-f': prop, value: v, spellcheck: 'false', placeholder: 'https://…', onchange: ev => M.setProp(e.key, prop, ev.target.value.trim()) }),
      h('a', { class: 'ibtn' + (isLink ? '' : ' disabled'), href: isLink ? v : null, target: '_blank', rel: 'noopener', title: 'Öffnen' }, '↗')), hint);
  }

  function statusSelect(key, cur) {
    const sel = h('select', { class: 'inp sel', 'data-f': 'status', onchange: ev => M.setProp(key, 'status', ev.target.value || undefined) },
      h('option', { value: '' }, '– ohne –'),
      statusValues().map(s => h('option', { value: s, selected: cur === s }, s)));
    if (cur && !statusValues().includes(cur)) sel.append(h('option', { value: cur, selected: true }, '⚠ ' + cur));
    return sel;
  }

  /* ---------------- Verwendung (nur lesen: gehört zu einer anderen Datei) ---------------- */
  function useView(it) {
    if (!it) return h('div', { class: 'ed' });
    const row = (l, v) => v ? h('div', { class: 'ro-row' }, h('span', { class: 'lbl' }, l), h('span', null, v)) : null;
    return h('div', { class: 'ed' },
      h('div', { class: 'ed-head' },
        h('div', { class: 'ed-name ro' }, it.name),
        h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, it.type), h('span', { class: 'small muted' }, 'aus anderem Modell – nur Anzeige'),
          h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, it.id || '–')))),
      row('Modell', `${it.model.name}${it.model.type ? ' (' + it.model.type + ')' : ''}`),
      row('Datei', it.file),
      row('Kontext', it.context),
      row('Beschreibung', it.tip),
      it.examples.length ? h('div', { class: 'ro-row' }, h('span', { class: 'lbl' }, 'Beispiele'), h('div', { class: 'chips' }, it.examples.map(x => h('span', { class: 'tag' }, x)))) : null,
      h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Verweist auf', h('span', { class: 'sec-n' }, it.targets.length))),
        h('div', { class: 'props' }, it.targets.map(t => {
          const e = M.entry(t.key);
          return h('div', { class: 'ro-ref' }, h('span', { class: 'chip-pre' }, t.derivationType || 'derivation'),
            e ? h('button', { class: 'ent-ref', onclick: () => SE.app.select(e.key, { center: true, syncTab: true }) }, M.label(e))
              : h('span', { class: 'prop-err small' }, t.ref + ' – nicht vorhanden'));
        }))),
      h('p', { class: 'small muted', style: { marginTop: '18px' } }, 'Änderungen an diesem Element bitte im Editor des jeweiligen Modells. Das Band „Verwendung“ wird nicht gespeichert.'));
  }

  function modelUseView(file) {
    const its = SE.refscan.state.items.filter(it => it.file === file);
    const m = its[0] ? its[0].model : { name: file, type: '' };
    return h('div', { class: 'ed' },
      h('div', { class: 'ed-head' }, h('div', { class: 'ed-name ro' }, m.name),
        h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, 'Modell'), h('span', { class: 'small muted' }, [m.type, file].filter(Boolean).join(' · ')))),
      h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Elemente mit Verweisen auf diese Datei', h('span', { class: 'sec-n' }, its.length))),
        h('div', { class: 'chips' }, its.map(it => h('button', { class: 'chip chip-btn', onclick: () => SE.app.select(it.key, { center: true }) }, h('span', { class: 'chip-pre' }, it.type), it.name)))));
  }

  /* ---------------- Formular: Modell ---------------- */
  function modelForm() {
    const d = M.state.doc;
    const wrap = h('div', { class: 'ed' });
    wrap.append(h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: d.name || '', placeholder: 'Modellname', onchange: ev => M.setProp('#', 'name', ev.target.value) }),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, 'Modell'), h('span', { class: 'small muted' }, 'nichts ausgewählt – Eigenschaften der Datei'),
        h('span', { class: 'ed-id' }, d.modelType || ''))));
    wrap.append(h('div', { class: 'ed-grid2' },
      fld('elementId', h('input', { class: 'inp', 'data-f': 'elementId', value: d.elementId || '', onchange: ev => M.setProp('#', 'elementId', ev.target.value.trim()) })),
      fld('$id', h('input', { class: 'inp', 'data-f': '$id', value: d.$id || '', placeholder: 'Dateiname', onchange: ev => M.setProp('#', '$id', ev.target.value.trim()) }))));
    wrap.append(h('div', { class: 'ed-grid2' },
      fld('Version', h('input', { class: 'inp', 'data-f': 'version', value: d.version || '', onchange: ev => M.setProp('#', 'version', ev.target.value) })),
      fld('Status', statusSelect('#', d.status))));
    wrap.append(fld('Beschreibung', textarea('description', d.description, v => M.setProp('#', 'description', v))));
    wrap.append(fld('Tags', tagInput('#', 'tags', d.tags)));
    wrap.append(section('notes', 'Notizen', (d.notes || []).length, notesEditor('#', d.notes)));
    wrap.append(section('additionalProps', 'Zusätzliche Eigenschaften', countProps(d.additionalProps), additionalPropsEditor('#', d.additionalProps)));
    const unknown = Object.keys(d).filter(k => !ROOT_KNOWN.includes(k) && !k.startsWith('$'));
    if (unknown.length) wrap.append(section('unknown', 'Weitere Eigenschaften', unknown.length, unknownEditor('#', d, unknown)));
    wrap.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Legende')), legend()));
    return wrap;
  }

  function legend() {
    const sw = (cls, txt) => h('div', { class: 'lg-row' }, h('span', { class: 'lg-sw ' + cls }), txt);
    return h('div', { class: 'legend' },
      sw('lg-cat', 'Kategorie (Unterkategorien liegen darin)'),
      sw('lg-org', 'Organisation'),
      sw('lg-src', 'Source'),
      sw('lg-line', 'Source → verantwortliche Organisation'),
      sw('lg-der', 'Derivation: sourceElement → Element (Pfeil), Beschriftung = derivationType'),
      sw('lg-use', 'Verwendung: Source → Element eines anderen Modells im Ordner'),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, 'Organisationen stehen immer oberhalb der Sources. Eine Kategorie mit beiden Arten erscheint in beiden Bändern. Das Diagramm wird bei jedem Laden aus der Datei erzeugt und nicht gespeichert.'));
  }

  /* ---------------- Bausteine ---------------- */
  function fld(label, control, hint, extra) {
    return h('div', { class: 'fld' }, h('span', { class: 'lbl' }, label), control, hint ? h('div', { class: 'fld-hint' }, hint) : null, extra || null);
  }

  function section(id, title, n, body) {
    const isFolded = folded[id] === undefined ? (id === 'unknown' ? false : (id !== 'usage' && !n)) : folded[id];
    return h('div', { class: 'sec' + (isFolded ? ' is-folded' : '') },
      h('div', { class: 'sec-h' }, h('button', { class: 'sec-tg', onclick: () => { folded[id] = !isFolded; render(); } },
        h('span', { class: 'chev' + (isFolded ? '' : ' up') }), h('h3', null, title, h('span', { class: 'sec-n' }, n || '')))),
      isFolded ? null : body);
  }

  function textarea(f, value, onCommit) {
    return h('textarea', { class: 'inp ta', 'data-f': f, rows: 2, value: value || '', oninput: ev => autosize(ev.target), onchange: ev => onCommit(ev.target.value) });
  }
  function autosize(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }

  function tagInput(key, prop, tags) {
    const list = Array.isArray(tags) ? tags : [];
    const box = h('div', { class: 'tags', onclick: ev => { if (ev.target === box) box.querySelector('input').focus(); } });
    list.forEach((t, i) => box.append(h('span', { class: 'tag' }, String(t),
      h('button', { class: 'tag-x', title: 'entfernen', onclick: () => M.setProp(key, prop, list.filter((_, j) => j !== i)) }, '×'))));
    const commit = inp => { const v = inp.value.trim(); if (v && !list.includes(v)) M.setProp(key, prop, list.concat(v)); else inp.value = ''; };
    box.append(h('input', { class: 'tag-inp', 'data-f': 'tag-' + prop, placeholder: list.length ? '' : 'Tag eingeben, Enter',
      onkeydown: ev => {
        if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); commit(ev.target); }
        else if (ev.key === 'Backspace' && !ev.target.value && list.length) M.setProp(key, prop, list.slice(0, -1));
      },
      onchange: ev => commit(ev.target) }));
    return box;
  }

  function notesEditor(key, notes) {
    const list = Array.isArray(notes) ? notes : [];
    const box = h('div', { class: 'props' });
    list.forEach((n, i) => box.append(h('div', { class: 'note-row' },
      h('textarea', { class: 'inp ta', rows: 1, 'data-f': 'note-' + i, value: typeof n === 'string' ? n : JSON.stringify(n), oninput: ev => autosize(ev.target),
        onchange: ev => M.update(key, o => { o.notes[i] = ev.target.value; }) }),
      h('button', { class: 'ibtn', title: 'Notiz löschen', onclick: () => M.update(key, o => { o.notes.splice(i, 1); }) }, '×'))));
    box.append(h('button', { class: 'btn btn-g btn-s sel-add', onclick: () => M.update(key, (o, ins) => { if (Array.isArray(o.notes)) o.notes.push(''); else ins(o, 'notes', ['']); }) }, '+ Notiz'));
    return box;
  }

  function derivationsEditor(e) {
    const list = Array.isArray(e.obj.derivations) ? e.obj.derivations : [];
    const box = h('div', { class: 'props' });
    const dlTypes = 'dl-dertypes', dlRefs = 'dl-refs';
    box.append(h('datalist', { id: dlTypes }, SE.config.derivationTypes.map(t => h('option', { value: t }))));
    box.append(h('datalist', { id: dlRefs }, M.COLLS.flatMap(c => M.list(c).filter(x => x.id && x !== e).map(x => h('option', { value: M.refOf(c, x.id) }, M.label(x))))));
    box.append(h('div', { class: 'der-row der-head' }, h('span', null, 'derivationType'), h('span', null, 'sourceElement'), h('span')));
    list.forEach((d, i) => {
      const t = d && M.resolve(d.sourceElement);
      const r = d && M.parseRef(d.sourceElement);
      box.append(h('div', { class: 'der-row' },
        h('input', { class: 'inp', list: dlTypes, 'data-f': 'dt-' + i, value: (d && d.derivationType) || '', placeholder: 'z. B. defines',
          onchange: ev => M.update(e.key, o => { if (ev.target.value) o.derivations[i].derivationType = ev.target.value; else delete o.derivations[i].derivationType; }) }),
        h('div', { class: 'der-ref' },
          h('input', { class: 'inp', list: dlRefs, 'data-f': 'ds-' + i, spellcheck: 'false', value: (d && d.sourceElement) || '', placeholder: '#/Sources/ID oder datei.json#/…',
            onchange: ev => M.update(e.key, o => { o.derivations[i].sourceElement = ev.target.value.trim(); }) }),
          t ? h('button', { class: 'ent-ref small', onclick: () => SE.app.select(t.key, { center: true, syncTab: true }) }, '→ ' + M.label(t))
            : h('span', { class: 'small muted' }, r && !r.local ? 'externer Verweis' : (d && d.sourceElement ? '⚠ nicht auflösbar' : ''))),
        h('button', { class: 'ibtn', title: 'Derivation löschen', onclick: () => M.update(e.key, o => { o.derivations.splice(i, 1); if (!o.derivations.length) delete o.derivations; }) }, '×')));
    });
    box.append(h('button', { class: 'btn btn-g btn-s sel-add', onclick: () => M.update(e.key, (o, ins) => {
      const nd = { derivationType: SE.config.derivationTypes[0], sourceElement: '' };
      if (Array.isArray(o.derivations)) o.derivations.push(nd); else ins(o, 'derivations', [nd]);
    }) }, '+ Derivation'));
    box.append(h('div', { class: 'fld-hint' }, 'Gemäss Schema liefert sourceElement Information für dieses Element („sourceElement defines/restricts/explains Element“).'));
    return box;
  }

  function countProps(ap) { return Array.isArray(ap) ? ap.reduce((n, x) => n + (x && typeof x === 'object' ? Object.keys(x).length : 1), 0) : 0; }

  /** additionalProps: Array von Objekten. Je Zeile ein Schlüssel; Wert als JSON-Literal oder Text. */
  function additionalPropsEditor(key, ap) {
    const list = Array.isArray(ap) ? ap : [];
    const box = h('div', { class: 'props' });
    const parseVal = s => { try { const v = JSON.parse(s); return v; } catch (x) { return s; } };
    const showVal = v => typeof v === 'string' ? v : JSON.stringify(v);
    list.forEach((obj, i) => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        box.append(h('div', { class: 'prop' }, h('span', { class: 'small prop-err' }, `Eintrag ${i + 1} ist kein Objekt: ${JSON.stringify(obj)}`), h('span'),
          h('button', { class: 'ibtn', onclick: () => M.update(key, o => { o.additionalProps.splice(i, 1); }) }, '×')));
        return;
      }
      Object.keys(obj).forEach(k => box.append(h('div', { class: 'prop' + (Object.keys(obj).length > 1 ? ' prop-grp' : '') },
        h('input', { class: 'inp prop-k', 'data-f': `apk-${i}-${k}`, value: k, onchange: ev => M.update(key, o => {
          const nk = ev.target.value.trim(); if (!nk || nk === k) return;
          const src = o.additionalProps[i]; const out = {};
          for (const kk of Object.keys(src)) out[kk === k ? nk : kk] = src[kk];
          o.additionalProps[i] = out;
        }) }),
        h('input', { class: 'inp', 'data-f': `apv-${i}-${k}`, value: showVal(obj[k]), title: 'Zahl, true/false, null, [..] oder {..} werden als JSON gelesen, sonst Text',
          onchange: ev => M.update(key, o => { o.additionalProps[i][k] = parseVal(ev.target.value); }) }),
        h('button', { class: 'ibtn', title: 'entfernen', onclick: () => M.update(key, o => {
          delete o.additionalProps[i][k];
          if (!Object.keys(o.additionalProps[i]).length) o.additionalProps.splice(i, 1);
          if (!o.additionalProps.length) delete o.additionalProps;
        }) }, '×'))));
    });
    const nk = h('input', { class: 'inp prop-k', placeholder: 'neuer Schlüssel', 'data-f': 'apk-new' });
    const nv = h('input', { class: 'inp', placeholder: 'Wert', 'data-f': 'apv-new' });
    const add = () => {
      const k = nk.value.trim(); if (!k) return;
      M.update(key, (o, ins) => { const entry = { [k]: parseVal(nv.value) }; if (Array.isArray(o.additionalProps)) o.additionalProps.push(entry); else ins(o, 'additionalProps', [entry]); });
    };
    nv.addEventListener('keydown', ev => { if (ev.key === 'Enter') add(); });
    box.append(h('div', { class: 'prop prop-new' }, nk, nv, h('button', { class: 'ibtn', title: 'hinzufügen', onclick: add }, '+')));
    return box;
  }

  function unknownEditor(key, o, keys) {
    return h('div', { class: 'props' },
      h('div', { class: 'fld-hint' }, 'Nicht im Schema vorgesehene bzw. $-Eigenschaften. Werden unverändert gespeichert.'),
      keys.map(k => h('div', { class: 'prop' },
        h('span', { class: 'prop-k' + (k.startsWith('$') ? '' : ' prop-err') }, k),
        h('code', { class: 'small prop-val' }, JSON.stringify(o[k]).slice(0, 120)),
        h('button', { class: 'ibtn', title: 'Eigenschaft löschen', onclick: () => M.update(key, t => { delete t[k]; }) }, '×'))));
  }

  function usageList(e) {
    const refs = M.referencesTo(e.key);
    const box = h('div', { class: 'chips' });
    const seen = new Set();
    for (const r of refs) {
      const from = r.from;
      const id = (from ? from.key : '#') + r.prop;
      if (seen.has(id)) continue;
      seen.add(id);
      box.append(h('button', { class: 'chip chip-btn' + (r.prop === 'sourceElement' ? ' chip-rel' : ''), onclick: () => from && SE.app.select(from.key, { center: true, syncTab: true }) },
        h('span', { class: 'chip-pre' }, r.prop === 'sourceElement' ? 'derivation' : r.prop), from ? M.label(from) : 'Modell'));
    }
    if (!refs.length) box.append(h('span', { class: 'small muted' }, 'Kein Element verweist hierauf.'));
    return box;
  }
  function usageCount(e) { return M.referencesTo(e.key).length; }

  function findingsList(fs) {
    return h('ul', { class: 'issues' }, fs.map(f => h('li', null, h('div', { class: 'issue' },
      h('span', { class: 'mk mk-' + f.level }), h('span', { class: 'issue-l' }, f.source), h('span', { class: 'issue-m' }, f.message, f.path ? h('span', { class: 'issue-p' }, f.path) : null)))));
  }

  return { mount, render };
})();
