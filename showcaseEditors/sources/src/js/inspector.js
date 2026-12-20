/*
 * inspector.js – rechte Spalte: Eigenschaften des gewählten Elements bzw. des Modells bearbeiten.
 *
 * Eingaben werden beim Verlassen des Feldes (change) übernommen – ein Undo-Schritt je Feld.
 * Welche Felder es gibt, folgt dem Schema (MetaProperties + typspezifische Eigenschaften);
 * Eigenschaften, die das Schema nicht kennt, werden angezeigt (nur löschbar) und nie stillschweigend entfernt.
 * Gemeinsame Teile (MetaProperties, Verweis-Auswahl, Ordner …): common/js/forms.js.
 * sourceRefs sind in einem SourceModel nicht vorgesehen (Sources-schema): kein Abschnitt dafür; noch vorhandene
 * erscheinen unter „Weitere Eigenschaften“ (löschbar, Menü → „sourceRefs entfernen“ für alle).
 */
window.SE = window.SE || {};

SE.inspector = (function () {
  const M = SE.model;
  const C = SE.config.collections;
  const { h, clear } = FY.util;
  const F = FY.forms.create({
    model: M, rerender: () => render(), select: (k, o) => SE.app.select(k, o),
    schemas: () => SE.schemas, extrefs: () => SE.ext, collections: C, findings: () => SE.app.findings()
  });

  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', 'additionalProps'];
  const SR_NOTE = keys => keys.some(k => k === FY.docmodel.SOURCE_REFS || k === FY.docmodel.LEGACY_SOURCE_REFS)
    ? h('div', { class: 'fld-hint prop-err' }, 'sourceRefs sind in einem SourceModel nicht vorgesehen: Quellen sind Ziel von sourceRefs anderer Modelle. Bitte löschen.')
    : null;
  const SPECIFIC = {
    Categories: ['categoryType', 'parent'],
    Organisations: ['webpage', 'category', 'parent'],
    Sources: ['externalReference', 'category', 'organisation', 'parent']
  };
  /** categoryType, die in einem SourceModel vorkommen; Kategorie-Auswahl nur mit passendem Typ */
  const CAT_TYPES = ['Source', 'Organisation'];
  const sameType = t => x => x.obj.categoryType === t;
  const ROOT_KNOWN = META.concat(['modelType', ...Object.keys(C)]);
  let root;

  const mount = el => { root = el; };

  function render() {
    if (!root) return;
    F.keepFocus(root, () => {
      clear(root);
      const key = SE.app.selected();
      const e = key && M.entry(key);
      if (!M.state.doc) root.append(h('div', { class: 'insp-empty' }, h('h3', null, 'Kein Modell'), h('p', { class: 'small' }, 'Öffnen Sie eine Datei oder legen Sie ein neues Modell an.'), legend()));
      else if (e) root.append(elementForm(e));
      else if (key && key.startsWith('use:')) root.append(useView(SE.usage.item(key)));
      else if (key && key.startsWith('model:')) root.append(modelUseView(key.slice(6)));
      else root.append(modelForm());
    });
  }

  /* ---------------- Formular: Element ---------------- */
  function elementForm(e) {
    const coll = e.coll;
    const o = e.obj;
    const known = new Set(META.concat(SPECIFIC[coll]));
    const wrap = h('div', { class: 'ed' });

    wrap.append(h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: o.name || '', placeholder: 'Name', onchange: ev => M.setProp(e.key, 'name', ev.target.value) }),
      h('div', { class: 'ed-sup' },
        h('span', { class: 'kind kind-' + e.kind }, C[coll].single),
        breadcrumb(e),
        h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, e.id || '–')))));

    wrap.append(F.idField(e));
    if (coll === 'Categories') {
      wrap.append(F.fld('Kategorie-Typ', F.categoryTypeSelect(e.key, o.categoryType, CAT_TYPES), 'welche Elemente die Kategorie aufnehmen darf (categoryType)'));
      wrap.append(F.fld('Übergeordnete Kategorie', refSelect(e, 'parent', 'Categories', '– keine (oberste Ebene) –', sameType(o.categoryType)), 'nur Kategorien gleichen Typs'));
    } else {
      wrap.append(placementFields(e));
      if (coll === 'Sources') wrap.append(F.fld('Organisation', refSelect(e, 'organisation', 'Organisations', '– keine –'), 'verantwortliche Organisation (Verbindungslinie im Diagramm)'));
    }
    if (coll === 'Sources') wrap.append(uriField(e, 'externalReference', 'Externe Referenz (URI)', 'Dokument, Webseite … (http(s)://, urn:, file://)'));
    if (coll === 'Organisations') wrap.append(uriField(e, 'webpage', 'Webseite (URI)', 'elektronischer Einstiegspunkt der Organisation'));

    F.metaTail(e, wrap, known, SR_NOTE, { sourceRefs: false });

    // Beziehungen und Befunde
    wrap.append(F.section('usage', 'Verwendet von', M.referencesTo(e.key).length, usageList(e), true));
    if (coll === 'Sources' && SE.usage.loaded()) {
      const its = SE.usage.itemsFor(e.key);
      wrap.append(F.section('usedIn', 'Verwendet in Modellen', its.length, its.length
        ? h('div', { class: 'chips' }, its.map(it => h('button', { class: 'chip chip-btn chip-rel', title: it.file, onclick: () => SE.app.select(it.key, { center: true }) },
          h('span', { class: 'chip-pre' }, it.type), it.name)))
        : h('span', { class: 'small muted' }, `Kein Modell im Ordner „${SE.usage.folder()}“ verweist per sourceRefs auf diese Source.`), true));
    } else if (coll !== 'Sources') {
      const inc = F.incomingSection(e);
      if (inc) wrap.append(inc);
    }
    const fs = F.findingsSection(e);
    if (fs) wrap.append(fs);

    wrap.append(h('div', { class: 'ed-foot' },
      h('button', { class: 'btn btn-g btn-s', onclick: () => SE.app.createChild(e.key) }, coll === 'Categories' ? '+ Unterkategorie' : '+ Unterelement'),
      coll === 'Categories' && o.categoryType === 'Source' ? h('button', { class: 'btn btn-g btn-s', onclick: () => SE.app.createInCategory(e.key, 'Sources') }, '+ Source hier') : null,
      coll === 'Categories' && o.categoryType === 'Organisation' ? h('button', { class: 'btn btn-g btn-s', onclick: () => SE.app.createInCategory(e.key, 'Organisations') }, '+ Organisation hier') : null,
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
      ? refSelect(e, 'category', 'Categories', '– keine –', sameType(FY.checks.categoryTypeOf(e.coll)))
      : refSelect(e, 'parent', e.coll, '– keine (oberste Ebene) –');
    return h('div', { class: 'fld' },
      h('div', { class: 'lbl-row' }, h('span', { class: 'lbl' }, 'Einordnung'), seg),
      control,
      h('div', { class: 'fld-hint' }, 'category und parent schliessen sich gemäss Schema aus.'));
  }
  /** Kandidaten einer Liste ohne das Element selbst und seine Nachfahren (gleiche Liste) */
  const excluding = (e, coll) => { const ex = new Set(coll === e.coll ? [e, ...M.descendants(e)] : []); return x => !ex.has(x); };
  function firstCandidate(e) {
    const c = F.candidates(e.coll, excluding(e, e.coll))[0];
    return c ? M.refOf(c.x.coll, c.x.id) : undefined;
  }

  /** Auswahl eines lokalen Verweises (hierarchisch eingerückt); unbekannte/externe Werte bleiben als Option erhalten. */
  const refSelect = (e, prop, coll, emptyLabel, filter) => F.refSelect(e, prop,
    F.candidates(coll, x => excluding(e, coll)(x) && (!filter || filter(x))).map(({ x, d }) => ({ value: M.refOf(coll, x.id), label: '  '.repeat(d) + M.label(x) + '  (' + x.id + ')' })), emptyLabel);

  function uriField(e, prop, label, hint) {
    const v = e.obj[prop] || '';
    const isLink = /^(https?|file):\/\//.test(v);
    return F.fld(label, h('div', { class: 'inp-row' },
      h('input', { class: 'inp', 'data-f': prop, value: v, spellcheck: 'false', placeholder: 'https://…', onchange: ev => M.setProp(e.key, prop, ev.target.value.trim()) }),
      h('a', { class: 'ibtn' + (isLink ? '' : ' disabled'), href: isLink ? v : null, target: '_blank', rel: 'noopener', title: 'Öffnen' }, '↗')), hint);
  }

  function uriField(e, prop, label, hint) {
    const v = e.obj[prop] || '';
    const isLink = /^(https?|file):\/\//.test(v);
    return F.fld(label, h('div', { class: 'inp-row' },
      h('input', { class: 'inp', 'data-f': prop, value: v, spellcheck: 'false', placeholder: 'https://…', onchange: ev => M.setProp(e.key, prop, ev.target.value.trim()) }),
      h('a', { class: 'ibtn' + (isLink ? '' : ' disabled'), href: isLink ? v : null, target: '_blank', rel: 'noopener', title: 'Öffnen' }, '↗')), hint);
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
          return h('div', { class: 'ro-ref' }, h('span', { class: 'chip-pre' }, t.derivationType || 'sourceRefs'),
            e ? h('button', { class: 'ent-ref', onclick: () => SE.app.select(e.key, { center: true, syncTab: true }) }, M.label(e))
              : h('span', { class: 'prop-err small' }, t.ref + ' – nicht vorhanden'));
        }))),
      h('p', { class: 'small muted', style: { marginTop: '18px' } }, 'Änderungen an diesem Element bitte im Editor des jeweiligen Modells. Das Band „Verwendung“ wird nicht gespeichert.'));
  }

  function modelUseView(file) {
    const its = SE.usage.items().filter(it => it.file === file);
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
      F.fld('elementId', F.input('#', 'elementId', d.elementId)),
      F.fld('$id', F.input('#', '$id', d.$id, { placeholder: 'Dateiname' }))));
    wrap.append(h('div', { class: 'ed-grid2' },
      F.fld('Version', h('input', { class: 'inp', 'data-f': 'version', value: d.version || '', onchange: ev => M.setProp('#', 'version', ev.target.value) })),
      F.fld('Status', F.statusSelect('#', d.status))));
    wrap.append(F.fld('Beschreibung', F.textarea('description', d.description, v => M.setProp('#', 'description', v))));
    wrap.append(F.fld('Tags', F.tagInput('#', 'tags', d.tags)));
    wrap.append(F.section('notes', 'Notizen', (d.notes || []).length, F.notesEditor('#', d.notes)));
    wrap.append(F.section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(d.additionalProps), F.additionalPropsEditor('#', d.additionalProps)));
    const unknown = Object.keys(d).filter(k => !ROOT_KNOWN.includes(k) && !k.startsWith('$'));
    if (unknown.length) wrap.append(F.section('unknown', 'Weitere Eigenschaften', unknown.length, h('div', null, SR_NOTE(unknown), F.unknownEditor('#', d, unknown)), true));
    const folder = F.folderSection();
    if (folder) wrap.append(folder);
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
      sw('lg-use', 'Verwendung: Source → Element eines anderen Modells im Ordner'),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, 'Organisationen stehen immer oberhalb der Sources. Eine Kategorie mit beiden Arten erscheint in beiden Bändern. Das Diagramm wird bei jedem Laden aus der Datei erzeugt und nicht gespeichert.'));
  }

  /** Elemente dieser Datei, die auf das Element verweisen (je Element und Eigenschaft einmal) */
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
        h('span', { class: 'chip-pre' }, r.prop === 'sourceElement' ? 'sourceRefs' : r.prop), from ? M.label(from) : 'Modell'));
    }
    if (!refs.length) box.append(h('span', { class: 'small muted' }, 'Kein Element verweist hierauf.'));
    return box;
  }

  return { mount, render };
})();
