/*
 * inspector.js – rechte Spalte.
 *   System        Name, Typ, ID, parent, category, variantOf; alle weiteren Eigenschaften, die das Schema für den systemType
 *                 kennt (schemafields.js), geerbte Werte als Platzhalter; Inhalt, Datenflüsse, Beziehungen, Daten (implements) …
 *   Kategorie     Name, ID, Oberkategorie, Farbe, Inhalt
 *   Datenfluss    Quelle, Ziel, Richtung, Protokoll, Daten, Umformungen, Darstellung im Diagramm
 *   Beziehung     Eintrag aus systemRelations: Typ, Ziel, Beschreibung
 *   nichts        Modell-Eigenschaften, gezeigtes Diagramm, Zahlen, Legende
 * Eigenschaften, die das Schema nicht kennt, werden angezeigt (nur löschbar) und nie stillschweigend entfernt.
 * Neue Eigenschaften im Schema erscheinen nach build.py von selbst: Text, Auswahl, ja/nein, Zahl, Textliste, Verweis und
 * Objekte mit Feldern als Formular, alles andere als JSON.
 */
window.SL = window.SL || {};

SL.inspector = (function () {
  const M = SL.model, DG = SL.dg, S = SL.shapes, CFG = SL.config;
  const { h, clear } = FY.util;
  const F = FY.forms.create({ model: M, rerender: () => render(), select: k => SL.app.pick(k), schemas: () => SL.schemas, extrefs: () => SL.ext, collections: CFG.collections, findings: () => SL.app.findings() });
  const fld = F.fld, section = F.section, SR = FY.docmodel.SOURCE_REFS;
  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', SR, 'additionalProps'];
  const ins = M.insertOrdered;
  let root;
  const mount = el => { root = el; };

  function render() {
    if (!root) return;
    F.keepFocus(root, () => {
      clear(root);
      const e = SL.app.selected() && M.entry(SL.app.selected());
      const form = !M.state.doc ? () => h('div', { class: 'insp-empty' }, h('h3', null, 'Kein Modell'), h('p', { class: 'small' }, 'Datei öffnen, neues Modell anlegen oder das Beispiel laden.'), legend())
        : !e ? modelForm : { Systems: systemForm, Categories: categoryForm, DataFlows: flowForm, [M.REL]: relationForm }[e.coll];
      const body = form(e);
      if (SL.app.readOnly) { body.classList.add('ro-body'); body.querySelectorAll('input, select, textarea').forEach(el => { el.disabled = true; }); }   // Navigation bleibt bedienbar
      root.append(body);
    });
  }

  /* ---------------- Bausteine ---------------- */
  const link = (t, text) => h('button', { class: 'ent-ref', type: 'button', onclick: () => SL.app.pick(t.key), onmouseenter: () => SL.app.highlight(t.key), onmouseleave: () => SL.app.highlight(null) }, text || M.short(t));
  const refOr = (t, v) => (t ? link(t) : h('span', { class: 'small prop-err' }, '⚠ ' + (v === undefined ? 'fehlt' : SL.diagram.refLabel(v).replace(/^⚠ /, ''))));
  const area = (key, prop, val, ph) => { const t = F.textarea(prop, val, v => M.setProp(key, prop, v)); if (ph) t.placeholder = ph; return t; };
  const labelOf = k => CFG.fieldLabels[k] || k;
  const byName = list => list.filter(y => y.id && !y.duplicate).sort(M.sortByName);
  const optionsOf = (list, sub) => byName(list).map(y => ({ value: M.ref(y), label: M.short(y) + (sub ? sub(y) : '') }));
  const typeSub = y => ` · ${y.type || 'Kategorie'}${y.type && M.eff(y, 'environment') ? ' · ' + M.eff(y, 'environment') : ''}`;
  function head(e, kind, extra) {
    return h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: e.obj.name || '', placeholder: 'Name', onchange: ev => M.setProp(e.key, 'name', ev.target.value.trim() || undefined) }),
      h('div', { class: 'ed-sup' }, kind, extra || null, h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, e.id || '–'))),
      e.container ? h('div', { class: 'small muted ed-path' }, 'in ', M.outer(e).reverse().flatMap((c, i) => [i ? ' › ' : null, link(c)])) : null);
  }
  /** Schluss: Version, Status, Tags, Notizen, Quellen, additionalProps, unbekannte Eigenschaften, Befunde */
  function tail(e, wrap, known, inherited) {
    const o = e.obj, ph = p => (inherited && !(p in o) && M.eff(e, p) !== undefined ? 'geerbt: ' + M.eff(e, p) : '');
    wrap.append(h('div', { class: 'ed-grid2' }, fld('Version', F.input(e.key, 'version', typeof o.version === 'string' ? o.version : undefined, { placeholder: ph('version') })), fld('Status', F.statusSelect(e.key, o.status))));
    wrap.append(fld('Tags', F.tagInput(e.key, 'tags', o.tags)),
      section('notes', 'Notizen', (o.notes || []).length, F.notesEditor(e.key, o.notes)),
      section(SR, 'Quellen (sourceRefs)', (Array.isArray(o[SR]) ? o[SR] : []).length, F.sourceRefsEditor(e)));
    ending(e, wrap, known);
  }
  function ending(e, wrap, known) {
    const o = e.obj;
    wrap.append(section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(o.additionalProps), F.additionalPropsEditor(e.key, o.additionalProps)));
    const unknown = Object.keys(o).filter(k => !known.has(k));
    if (unknown.length) wrap.append(section('unknown', 'Weitere Eigenschaften', unknown.length, F.unknownEditor(e.key, o, unknown), true));
    wrap.append(...[e.coll === M.REL ? null : F.incomingSection(e), F.findingsSection(e)].filter(Boolean));
  }
  const foot = (e, label, extra) => h('div', { class: 'ed-foot' }, extra || null, h('span', { class: 'grow' }), h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => SL.app.removeElement(e.key) }, label));

  /* ---------------- Felder aus dem Schema ---------------- */
  /**
   * Eingabe für einen Wert gemäss Beschreibung d (schemafields.describe).
   *   set(v)   neuer Wert, undefined = entfernen;  inh: geerbter Wert (Platzhalter)
   */
  function valueEditor(id, d, val, set, inh) {
    const show = v => (v === true ? 'ja' : v === false ? 'nein' : typeof v === 'string' ? v : JSON.stringify(v));
    const none = inh === undefined ? '–' : `geerbt: ${show(inh)}`;
    const wrong = t => val !== undefined && typeof val !== t;
    const type = Array.isArray(d.type) ? d.type.find(t => t !== 'null') : d.type;
    if (Array.isArray(d.enum) || type === 'boolean') {
      const vals = type === 'boolean' ? [true, false] : d.enum;
      const sel = h('select', { class: 'inp sel', 'data-f': id, onchange: ev => { const i = ev.target.value; if (i !== 'x') set(i === '' ? undefined : vals[Number(i)]); } }, h('option', { value: '' }, none),
        vals.map((v, i) => h('option', { value: String(i), selected: val === v }, show(v))));
      if (val !== undefined && !vals.includes(val)) sel.append(h('option', { value: 'x', selected: true }, '⚠ ' + show(val)));
      return sel;
    }
    if ((type === 'integer' || type === 'number') && !wrong('number')) return h('input', { class: 'inp', 'data-f': id, inputmode: 'decimal', value: val === undefined ? '' : String(val), placeholder: inh === undefined ? '' : none,
      onchange: ev => { const t = ev.target.value.trim(), n = Number(t.replace(',', '.')); if (!t) set(undefined); else if (Number.isFinite(n) && (type === 'number' || Number.isInteger(n))) set(n); else ev.target.classList.add('is-bad'); } });
    if (type === 'object' && d.properties && (val === undefined || FY.util.isPlainObject(val))) {
      const cur = val || {};
      return h('div', { class: 'sub-fields' }, Object.entries(d.properties).map(([k, p]) => fld(labelOf(k), valueEditor(`${id}.${k}`, SL.fields.describe(p.schema, p.base), cur[k], v => {
        const o = Object.assign({}, cur); if (v === undefined) delete o[k]; else o[k] = v;
        set(Object.keys(o).length ? o : undefined);
      }))));
    }
    const text = ['string', undefined].includes(type) && !d.items && !d.properties && !wrong('string');
    if (text) {
      const list = Array.isArray(d.examples) && d.examples.length ? h('datalist', { id: 'dl-' + id }, d.examples.filter(x => typeof x === 'string').map(x => h('option', { value: x }))) : null;
      const inp = h('input', { class: 'inp', 'data-f': id, value: val || '', placeholder: inh === undefined ? '' : none, list: list ? 'dl-' + id : null, onchange: ev => set(ev.target.value.trim() || undefined) });
      return h('div', null, inp, list, typeof val === 'string' && /#\//.test(val) ? F.refBadge(val) : null);
    }
    // alles Übrige: JSON
    const err = h('div', { class: 'fld-hint prop-err' });
    return h('div', null, h('textarea', { class: 'inp ta mono', rows: 2, 'data-f': id, value: val === undefined ? '' : JSON.stringify(val, null, 2), placeholder: inh === undefined ? 'JSON' : none, oninput: ev => F.autosize(ev.target),
      onchange: ev => { const t = ev.target.value.trim(); if (!t) { set(undefined); return; } try { set(JSON.parse(t)); } catch (x) { err.textContent = 'Kein gültiges JSON: ' + x.message; ev.target.classList.add('is-bad'); } } }), err);
  }
  /** Liste von Texten → Tags, Liste von Verweisen → Auswahl, sonst Einzelwert */
  function propField(e, k, d) {
    const inh = e.coll === 'Systems' && !(k in e.obj) && e.base ? M.eff(e, k) : undefined, val = e.obj[k];
    const hint = d.description ? firstLine(d.description) : null;
    if (d.type === 'array' && d.items && (val === undefined || Array.isArray(val))) {
      const it = SL.fields.describe(d.items.schema, d.items.base);
      const refTo = SL.fields.refTargets(it);
      if (it.type === 'string' && refTo.length) return section('p-' + k, labelOf(k), (val || []).length, h('div', null, F.refList(e, k, refTo), hint ? h('div', { class: 'fld-hint' }, hint) : null));
      if (it.type === 'string' && !Array.isArray(it.enum)) return fld(labelOf(k), F.tagInput(e.key, k, val), hint);
    }
    const refTo = d.type === 'string' ? SL.fields.refTargets(d) : [];
    if (refTo.length && (val === undefined || typeof val === 'string')) {
      return fld(labelOf(k), h('div', null, val ? h('div', { class: 'chips' }, F.refChip(val, true, () => M.update(e.key, o => { delete o[k]; }))) : h('span', { class: 'small muted' }, inh === undefined ? '– kein Verweis –' : `geerbt: ${SL.diagram.refLabel(inh)}`),
        F.addBox(e, k, FY.picker.create({ id: e.coll + '.' + k, sources: F.pickSources({ colls: refTo, filter: x => x !== e }), present: new Set([val]), onPick: v => M.update(e.key, o => ins(o, k, v)) }), 'wählen …')), hint);
    }
    return fld(labelOf(k), valueEditor(k, d, val, v => { if (v === undefined) M.update(e.key, o => { delete o[k]; }); else M.update(e.key, o => ins(o, k, v)); }, inh), hint);
  }
  const firstLine = t => { const s = String(t).split('\n')[0].replace(/\*\*|`/g, '').replace(/^(.{20,}?[.:])\s.*$/, '$1'); return s.length > 110 ? s.slice(0, 109) + '…' : s; };
  /** Felder in zwei Spalten, breite Felder über die ganze Zeile */
  function fieldGrid(e, fields, done) {
    const box = h('div', { class: 'ed-grid2 ed-props' });
    for (const [k, d] of fields) if (!done.has(k) && !k.startsWith('$')) { const el = propField(e, k, d); if (['array', 'object'].includes(d.type) || el.classList.contains('sec')) el.classList.add('span2'); box.append(el); }
    return box.firstChild ? box : null;
  }

  /* ---------------- System ---------------- */
  function systemForm(x) {
    const o = x.obj, T = S.type(x.type), fields = SL.fields.system(x.type);
    const known = new Set([...META, ...fields.keys()]);
    const wrap = h('div', { class: 'ed' });
    wrap.append(head(x, h('span', { class: 'kind kind-sys', title: T.hint }, S.iconSvg(x.type), T.label), x.base ? h('span', { class: 'chip' }, 'Variante von ', link(x.base)) : null));
    wrap.append(h('div', { class: 'ed-grid2' }, fld('Systemtyp', typeSelect(x)), F.idField(x, 'Lokale Verweise werden nachgezogen.')));
    wrap.append(h('div', { class: 'ed-grid2' }, fields.has('parent') || 'parent' in o ? parentField(x, fields) : h('div', { class: 'fld' }, h('span', { class: 'lbl' }, 'Teil von (parent)'), h('div', { class: 'fld-hint' }, `${T.label} hat laut Schema kein übergeordnetes System.`)), categoryField(x)));
    wrap.append(...[diagramRow(x)].filter(Boolean));
    wrap.append(fld('Beschreibung', area(x.key, 'description', o.description, M.eff(x, 'description') && !o.description ? 'geerbt: ' + M.eff(x, 'description') : 'Wozu dient das System?')));
    const grid = fieldGrid(x, fields, new Set([...META, 'systemType', 'parent', 'category', 'variantOf', 'systemRelations', 'implements']));
    if (grid) wrap.append(grid);
    wrap.append(section('flows', 'Datenflüsse', x.flows.length, flowsEditor(x), true));
    wrap.append(section('rels', 'Beziehungen (systemRelations)', x.srels.length + x.srelsIn.length, relationsEditor(x), true));
    wrap.append(section('implements', 'Daten (implements)', (Array.isArray(o.implements) ? o.implements : []).length, implementsEditor(x), (o.implements || []).length > 0));
    wrap.append(section('kids', 'Enthält', x.kids.length, contents(x), x.kids.length > 0));
    wrap.append(section('variant', 'Variante', x.base ? 1 : x.variants.length, variantEditor(x), !!x.base || x.variants.length > 0));
    tail(x, wrap, known, true);
    wrap.append(foot(x, 'System löschen', h('button', { class: 'btn btn-g btn-s', onclick: () => SL.app.newDiagram('around', x.key) }, 'Ausschnitt um dieses System')));
    return wrap;
  }
  function typeSelect(x) {
    const types = SL.fields.systemTypes();
    return h('select', { class: 'inp sel', 'data-f': 'systemType', onchange: ev => SL.app.changeType(x.key, ev.target.value) },
      types.includes(x.type) ? null : h('option', { value: '', selected: true }, '⚠ ' + (x.type || 'fehlt')), types.map(t => h('option', { value: t, selected: t === x.type }, t)));
  }
  function parentField(x, fields) {
    const T = S.type(x.type), inner = new Set([x, ...M.inner(x)]), f = fields.get('parent');
    const list = M.list('Systems').filter(y => !inner.has(y) && T.parents.includes(y.type));
    const sel = F.refSelect(x, 'parent', optionsOf(list, typeSub), f && f.required ? '⚠ Pflicht' : x.base && M.eff(x, 'parent') ? 'geerbt' : '– keines –', v => SL.diagram.refLabel(v));
    return fld('Teil von (parent)', sel);
  }
  function categoryField(x) {
    const cats = byName(M.shownCats()).map(c => ({ value: M.ref(c), label: [...M.outer(c).reverse(), c].map(M.short).join(' › ') })).sort((a, b) => CFG.collator.compare(a.label, b.label));
    const inh = x.base && !('category' in x.obj) ? M.resolve(M.eff(x, 'category')) : null;
    const hint = x.parentSys && x.cat ? 'Gezeichnet wird das System im Kasten von parent.' : null;
    return fld('Kategorie', F.refSelect(x, 'category', cats, inh ? `geerbt: ${M.short(inh)}` : x.parentSys ? '– wie übergeordnetes System –' : '– keine –', v => SL.diagram.refLabel(v)), hint);
  }
  function diagramRow(x) {
    const dia = SL.app.diagram();
    if (dia.focus) return null;
    const inDia = DG.inDiagram(dia.obj, x), node = DG.nodeMap(dia.obj).get(x.key), sel = !dia.virtual && dia.obj.scope !== 'all';
    return h('div', { class: 'dia-row' },
      inDia ? h('button', { class: 'btn btn-g btn-s nav', onclick: () => SL.diagram.centerOn(x.key) }, 'Im Diagramm zeigen') : h('span', { class: 'small' }, `nicht in „${M.short(dia)}“ `),
      h('button', { class: 'btn btn-g btn-s nav', onclick: () => SL.app.focusOn(x.key) }, 'Fokus'),
      sel ? (inDia ? h('button', { class: 'btn btn-g btn-s', onclick: () => SL.app.removeFromDiagram(x.key) }, 'aus Ausschnitt entfernen') : h('button', { class: 'btn btn-p btn-s', onclick: () => SL.app.addToDiagram(x.key) }, 'in Ausschnitt aufnehmen')) : null,
      node && node.setSize ? h('button', { class: 'btn btn-g btn-s', onclick: () => SL.app.resetSize(x.key) }, 'Grösse automatisch') : null);
  }
  const rowBtns = e => h('span', { class: 'lk-a' }, FY.sidepanel.mark(e, SL.app.findings()),
    h('button', { class: 'ibtn nav', type: 'button', title: 'öffnen', onclick: () => SL.app.pick(e.key) }, '›'),
    h('button', { class: 'ibtn', type: 'button', title: 'löschen', onclick: () => SL.app.removeElement(e.key) }, '×'));
  const addSelect = (id, label, list, run) => h('select', { class: 'inp sel sel-add', 'data-f': id, onchange: ev => { if (ev.target.value) run(ev.target.value); } }, h('option', { value: '' }, label), byName(list).map(y => h('option', { value: y.key }, M.short(y) + typeSub(y))));

  function flowsEditor(x) {
    const box = h('div', null);
    for (const { flow: f, dir, other } of x.flows) box.append(h('div', { class: 'lk' }, h('span', { class: 'lk-d', title: dir === 'out' ? 'hinaus' : 'hinein' }, f.obj.bidirectional === true ? '↔' : dir === 'out' ? '→' : '←'),
      h('span', { class: 'lk-m' }, refOr(other, dir === 'out' ? f.obj.to : f.obj.from), h('span', { class: 'sub' }, link(f))), rowBtns(f)));
    const nested = M.inner(x).filter(y => y.flows.length);
    if (nested.length) box.append(h('p', { class: 'small muted' }, 'Weitere über Enthaltenes: ', nested.flatMap((y, i) => [i ? ', ' : null, link(y), ` (${y.flows.length})`])));
    const all = [...M.list('Systems'), ...M.shownCats()].filter(y => y !== x);
    if (x.id) box.append(h('div', { class: 'add2' }, addSelect('fl-out', '+ Datenfluss nach …', all, k => SL.app.connect(x.key, k, 'flow')), addSelect('fl-in', '+ Datenfluss von …', all, k => SL.app.connect(k, x.key, 'flow'))));
    return box;
  }
  function relationsEditor(x) {
    const box = h('div', null);
    for (const r of x.srels) box.append(h('div', { class: 'lk' }, h('span', { class: 'lk-t' }, S.line(r.type).text), h('span', { class: 'lk-m' }, refOr(r.target, r.obj.to), r.obj.description ? h('span', { class: 'sub' }, firstLine(r.obj.description)) : null), rowBtns(r)));
    for (const r of x.srelsIn) box.append(h('div', { class: 'lk lk-in' }, h('span', { class: 'lk-m' }, link(r.owner), h('span', { class: 'lk-t' }, ` ${S.line(r.type).text} dieses System`)), rowBtns(r)));
    if (!x.srels.length && !x.srelsIn.length) box.append(h('p', { class: 'small muted' }, 'Keine.'));
    let kind = SL.fields.relationTypes()[0];
    const targets = h('span', { class: 'grow' });
    const fill = () => clear(targets).append(addSelect('rl-to', '+ Ziel wählen …', M.list('Systems').filter(y => y !== x && (kind !== 'runsOn' || ['Platform', 'Host'].includes(y.type))), k => SL.app.connect(x.key, k, kind)));
    fill();
    if (x.id) box.append(h('div', { class: 'add2' }, h('select', { class: 'inp sel', 'data-f': 'rl-kind', onchange: ev => { kind = ev.target.value; fill(); } }, SL.fields.relationTypes().map(t => h('option', { value: t }, S.line(t).text))), targets));
    return box;
  }
  function implementsEditor(x) {
    const list = Array.isArray(x.obj.implements) ? x.obj.implements : [], box = h('div', null);
    const items = SL.fields.system(x.type).get('implements'), it = items && items.items ? SL.fields.describe(items.items.schema, items.items.base) : { properties: {} };
    const roles = it.properties.dataRole ? SL.fields.describe(it.properties.dataRole.schema, it.properties.dataRole.base).enum || [] : [];
    if (x.base && !('implements' in x.obj) && M.eff(x, 'implements')) box.append(h('p', { class: 'small muted' }, `${M.eff(x, 'implements').length} Eintrag/Einträge geerbt von „${M.short(x.base)}“. Ein eigener Eintrag ersetzt die ganze Liste.`));
    list.forEach((d, i) => {
      if (!d || typeof d !== 'object') { box.append(h('code', { class: 'small' }, JSON.stringify(d))); return; }
      const upd = fn => M.update(x.key, o => fn(o.implements[i]));
      box.append(h('div', { class: 'impl' }, h('div', { class: 'chips' }, F.refChip(typeof d.data === 'string' ? d.data : JSON.stringify(d.data), true, () => M.update(x.key, o => { o.implements.splice(i, 1); if (!o.implements.length) delete o.implements; }))),
        h('div', { class: 'impl-r' }, h('select', { class: 'inp sel', 'data-f': 'im-r-' + i, title: 'dataRole: wie kommen die Daten in das System', onchange: ev => upd(q => { const v = ev.target.value; if (v) ins(q, 'dataRole', v, CFG.implementsOrder); else delete q.dataRole; if (v === 'transient' && q.authoritative === true) delete q.authoritative; }) },
          h('option', { value: '' }, '– Rolle –'), roles.map(r => h('option', { value: r, selected: d.dataRole === r }, r)), d.dataRole && !roles.includes(d.dataRole) ? h('option', { value: d.dataRole, selected: true }, '⚠ ' + d.dataRole) : null),
        h('label', { class: 'flag', title: 'authoritative: massgebende Fassung der Daten (nicht bei transient)' }, h('input', { type: 'checkbox', 'data-f': 'im-a-' + i, checked: d.authoritative === true, disabled: d.dataRole === 'transient', onchange: ev => upd(q => { if (ev.target.checked) ins(q, 'authoritative', true, CFG.implementsOrder); else delete q.authoritative; }) }), 'führend'),
        d.authoritative === false ? h('span', { class: 'small muted' }, 'ausdrücklich nicht führend') : null)));
    });
    box.append(F.addBox(x, 'implements', FY.picker.create({ id: 'Systems.implements', sources: F.pickSources({ colls: CFG.dataColls, wholeModel: true }), present: new Set(list.map(d => d && d.data)),
      onPick: v => M.update(x.key, o => { const n = { data: v }; if (Array.isArray(o.implements)) o.implements.push(n); else ins(o, 'implements', [n]); }) }), '+ Daten hinzufügen …'), folderHint() || '');
    return box;
  }
  const folderHint = () => (SL.ext.loaded() ? null : h('div', { class: 'fld-hint' }, 'Daten stehen meist in anderen Modellen: zuerst „Verweise auflösen …“ (Ordner wählen).'));
  function contents(x) {
    const box = h('div', null, F.chips(x.kids.filter(k => k.coll === 'Systems' || k.shown).sort(M.sortByName), 'chip-sub', M.short));
    const opts = [...SL.fields.systemTypes().map(t => ['Systems', t]), ['Categories', null]].filter(([coll, t]) => { const r = M.containerFor({ coll, type: t }, x); return r.ok && r.target === x; });
    if (opts.length && x.id) box.append(h('select', { class: 'inp sel sel-add', 'data-f': 'kid-add', onchange: ev => { const v = opts[Number(ev.target.value)]; if (ev.target.value !== '') SL.app.createBox(v[0], v[1], x.key, null); } },
      h('option', { value: '' }, '+ Neu darin …'), opts.map(([, t], i) => h('option', { value: String(i) }, t || 'Kategorie'))));
    return box;
  }
  function variantEditor(x) {
    if (x.variants.length) return h('div', null, h('div', { class: 'small muted' }, 'Varianten dieses Systems:'), F.chips(x.variants, '', M.short));
    const list = M.list('Systems').filter(y => y !== x && y.type === x.type && !y.obj.variantOf);
    const inh = M.inherited(x);
    return h('div', null, F.refSelect(x, 'variantOf', optionsOf(list, typeSub), '– keine Variante –', v => SL.diagram.refLabel(v)),
      x.base ? h('div', { class: 'fld-hint' }, inh.length ? `Geerbt von „${M.short(x.base)}“: ${inh.map(([k]) => k).join(', ')}.` : `Nichts geerbt: alles, was „${M.short(x.base)}“ angibt, steht auch hier.`) : null,
      h('div', { class: 'fld-hint' }, `Nie geerbt: ${CFG.neverInherited.join(', ')}.`));
  }

  /* ---------------- Kategorie ---------------- */
  function categoryForm(c) {
    const o = c.obj, wrap = h('div', { class: 'ed' }), inner = new Set([c, ...M.inner(c)]);
    const fields = SL.fields.category(), known = new Set([...META, ...fields.keys(), 'categoryType', 'parent']);
    const parents = M.list('Categories').filter(y => !inner.has(y) && y.obj.categoryType === o.categoryType);
    wrap.append(head(c, h('span', { class: 'kind' }, 'Kategorie')));
    wrap.append(h('div', { class: 'ed-grid2' }, F.idField(c, 'Lokale Verweise werden nachgezogen.'), fld('Oberkategorie (parent)', F.refSelect(c, 'parent', optionsOf(parents), '– keine –', v => SL.diagram.refLabel(v)))));
    const own = M.ownColor(c), col = M.catColor(c);
    wrap.append(fld('Farbe', h('div', { class: 'col-row' }, h('input', { type: 'color', class: 'cat-color', 'data-f': 'color', value: col || '#ffffff', onchange: ev => setColor(c, ev.target.value) }),
      h('span', { class: 'small muted' }, own ? own : col ? 'von der Oberkategorie' : 'keine'), own ? h('button', { class: 'btn btn-g btn-s', onclick: () => setColor(c, null) }, 'entfernen') : null), 'steht in additionalProps.color'));
    if (o.categoryType !== 'System') wrap.append(fld('categoryType', F.categoryTypeSelect(c.key, o.categoryType, ['System'])));
    wrap.append(...[diagramRow(c)].filter(Boolean), fld('Beschreibung', area(c.key, 'description', o.description)));
    const grid = fieldGrid(c, fields, new Set([...META, 'categoryType', 'parent']));
    if (grid) wrap.append(grid);
    wrap.append(section('kids', 'Enthält', c.kids.length, contents(c), true));
    if (c.flows.length) wrap.append(section('flows', 'Datenflüsse', c.flows.length, flowsEditor(c), true));
    tail(c, wrap, known);
    wrap.append(foot(c, 'Kategorie löschen'));
    return wrap;
  }
  function setColor(c, value) {
    M.update(c.key, o => {
      const p = CFG.colorProp, ap = Array.isArray(o.additionalProps) ? o.additionalProps : null;
      const holder = ap && ap.find(q => q && typeof q === 'object' && typeof q[p] === 'string');
      if (value) { if (holder) holder[p] = value; else if (ap) ap.push({ [p]: value }); else ins(o, 'additionalProps', [{ [p]: value }]); return; }
      if (!holder) return;
      delete holder[p];
      if (!Object.keys(holder).length) ap.splice(ap.indexOf(holder), 1);
      if (!ap.length) delete o.additionalProps;
    });
  }

  /* ---------------- Datenfluss ---------------- */
  function flowForm(f) {
    const o = f.obj, wrap = h('div', { class: 'ed' }), fields = SL.fields.flow(), known = new Set([...META, ...fields.keys()]);
    const itf = [f.a, f.b].find(e => e && e.type === 'Interface');
    wrap.append(head(f, h('span', { class: 'kind' }, 'Datenfluss')));
    wrap.append(h('div', { class: 'flow-ends' }, refOr(f.a, o.from), h('span', null, o.bidirectional === true ? '↔' : '→'), refOr(f.b, o.to)));
    wrap.append(F.idField(f, 'Lokale Verweise werden nachgezogen.'));
    const ends = byName([...M.list('Systems'), ...M.shownCats()]);
    const endSel = (prop, cur, end) => {
      const sel = h('select', { class: 'inp sel', 'data-f': prop, onchange: ev => { if (ev.target.value) SL.app.setLineEnd(f.key, end, ev.target.value, null); } }, ends.map(y => h('option', { value: y.key, selected: y === cur }, M.short(y) + typeSub(y))));
      if (!cur) sel.prepend(h('option', { value: '', selected: true }, SL.diagram.refLabel(o[prop])));
      return sel;
    };
    wrap.append(h('div', { class: 'ed-grid2' }, fld('von (from)', endSel('from', f.a, 'a')), fld('nach (to)', endSel('to', f.b, 'b'))));
    wrap.append(h('div', { class: 'dia-row' },
      h('label', { class: 'flag' }, h('input', { type: 'checkbox', 'data-f': 'bidirectional', checked: o.bidirectional === true, onchange: ev => { if (ev.target.checked) M.setProp(f.key, 'bidirectional', true); else M.update(f.key, q => { delete q.bidirectional; }); } }), 'in beide Richtungen'),
      h('button', { class: 'btn btn-g btn-s', onclick: () => { M.update(f.key, q => { const t = q.from; q.from = q.to; q.to = t; }); } }, 'Richtung umkehren')));
    wrap.append(fld('Beschreibung', area(f.key, 'description', o.description)));
    const done = new Set([...META, 'from', 'to', 'bidirectional']);
    if (itf) {
      done.add('protocol');
      wrap.append(fld('Protokoll', h('div', { class: 'small' }, `${M.eff(itf, 'protocol') || 'nicht angegeben'} `, h('span', { class: 'muted' }, 'gemäss Interface '), link(itf)),
        'protocol' in o ? h('span', { class: 'prop-err' }, `Eigenes protocol „${o.protocol}“ ist hier nicht erlaubt. `, h('button', { class: 'btn btn-g btn-s', onclick: () => M.update(f.key, q => { delete q.protocol; }) }, 'entfernen')) : null));
    }
    if (!('bwdtransformations' in o) && o.bidirectional !== true) done.add('bwdtransformations');
    const grid = fieldGrid(f, fields, done);
    if (grid) wrap.append(grid, ...[folderHint()].filter(Boolean));
    wrap.append(section('look', 'Darstellung im Diagramm', 0, lookEditor(f), true));
    tail(f, wrap, known);
    wrap.append(foot(f, 'Datenfluss löschen'));
    return wrap;
  }
  function lookEditor(f) {
    const it = SL.diagram.geoms().find(z => z.key === f.key), dia = SL.app.diagram();
    if (dia.focus) return h('span', { class: 'small muted' }, 'In der Fokus-Ansicht wird die Linie automatisch geführt.');
    if (!it) return h('span', { class: 'small muted' }, 'In diesem Diagramm nicht einzeln sichtbar.');
    return h('div', null, h('div', { class: 'dia-row' },
      h('div', { class: 'seg seg-s' }, h('button', { class: it.look.ortho ? '' : 'on', onclick: () => { if (it.look.ortho) SL.app.setRouteMode(f.key, false); } }, 'Gerade'), h('button', { class: it.look.ortho ? 'on' : '', onclick: () => SL.app.setRouteMode(f.key, true) }, 'Rechtwinklig')),
      it.edge ? h('button', { class: 'btn btn-g btn-s', onclick: () => SL.app.resetEdge(f.key) }, 'Linie automatisch') : null),
    h('p', { class: 'fld-hint' }, 'Im Diagramm: Linienende ○ entlang des Rands oder auf einen anderen Kasten ziehen, Beschriftung ziehen.'));
  }

  /* ---------------- Beziehung (systemRelations) ---------------- */
  function relationForm(r) {
    const o = r.obj, wrap = h('div', { class: 'ed' }), fields = SL.fields.relation(), known = new Set(fields.keys());
    const upd = (p, v) => M.update(r.key, q => { if (v === undefined || v === '') delete q[p]; else ins(q, p, v, CFG.relationOrder); });
    const types = SL.fields.relationTypes(), idErr = h('div', { class: 'fld-hint prop-err' });
    wrap.append(h('div', { class: 'ed-head' }, h('h2', { class: 'rel-title' }, link(r.owner), h('span', { class: 'muted' }, ` ${S.line(r.type).text} `), refOr(r.target, o.to)),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, 'Beziehung'), h('span', { class: 'small muted' }, 'steht in systemRelations von ', link(r.owner)))));
    const targets = byName(M.list('Systems').filter(y => y !== r.owner));
    const toSel = h('select', { class: 'inp sel', 'data-f': 'to', onchange: ev => { if (ev.target.value) upd('to', ev.target.value); } }, targets.map(y => h('option', { value: M.ref(y), selected: y === r.target }, M.short(y) + typeSub(y))));
    if (!r.target || r.target === r.owner) toSel.prepend(h('option', { value: '', selected: true }, SL.diagram.refLabel(o.to)));
    wrap.append(h('div', { class: 'ed-grid2' }, fld('Art (relationType)', h('select', { class: 'inp sel', 'data-f': 'relationType', onchange: ev => { if (ev.target.value) upd('relationType', ev.target.value); } },
      types.includes(o.relationType) ? null : h('option', { value: '', selected: true }, '⚠ ' + o.relationType), types.map(t => h('option', { value: t, selected: t === o.relationType }, `${S.line(t).text} (${t})`)))), fld('Ziel (to)', toSel)));
    wrap.append(fld('elementId', h('input', { class: 'inp', 'data-f': 'elementId', value: o.elementId || '', placeholder: 'freiwillig', spellcheck: 'false', onchange: ev => { const m = M.renameRelation(r.key, ev.target.value.trim()); if (m) { idErr.textContent = m; ev.target.classList.add('is-bad'); } } }), 'Nur nötig, wenn anderswo auf die Beziehung verwiesen wird; eindeutig innerhalb des Systems.', idErr));
    wrap.append(fld('Beschreibung', F.textarea('description', o.description, v => upd('description', v))));
    const grid = fieldGrid(r, fields, new Set(['elementId', 'relationType', 'to', 'description', 'notes', 'additionalProps']));
    if (grid) wrap.append(grid);
    wrap.append(section('notes', 'Notizen', (o.notes || []).length, F.notesEditor(r.key, o.notes)));
    ending(r, wrap, known);
    wrap.append(foot(r, 'Beziehung löschen'));
    return wrap;
  }

  /* ---------------- Modell, Diagramm, Legende ---------------- */
  function modelForm() {
    const d = M.state.doc, wrap = h('div', { class: 'ed' }), idErr = h('div', { class: 'fld-hint prop-err' }), dia = SL.app.diagram(), n = c => M.list(c).length;
    wrap.append(h('div', { class: 'ed-head' }, h('input', { class: 'ed-name', 'data-f': 'm-name', value: d.name || '', placeholder: 'Name des Modells', onchange: ev => M.setProp('#', 'name', ev.target.value.trim() || undefined) }),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, 'System-Landschaft'), M.state.fileName ? h('span', { class: 'ed-id muted' }, M.state.fileName) : null)));
    wrap.append(h('div', { class: 'ed-grid2' },
      fld('elementId', h('div', null, h('input', { class: 'inp', 'data-f': 'm-id', value: d.elementId || '', spellcheck: 'false', onchange: ev => { const v = ev.target.value.trim(); if (FY.docmodel.ID_RE.test(v)) M.setProp('#', 'elementId', v); else { idErr.textContent = 'ungültige elementId'; ev.target.classList.add('is-bad'); } } }), idErr)),
      fld('$id', h('input', { class: 'inp', 'data-f': 'm-$id', value: d.$id || '', placeholder: 'Dateiname', onchange: ev => M.setProp('#', '$id', ev.target.value.trim() || undefined) }))));
    wrap.append(fld('Beschreibung', area('#', 'description', d.description, 'Welche Umgebung beschreibt dieses Modell?')));
    wrap.append(h('div', { class: 'ed-grid2' }, fld('Version', F.input('#', 'version', typeof d.version === 'string' ? d.version : undefined)), fld('Status', F.statusSelect('#', d.status))), fld('Tags', F.tagInput('#', 'tags', d.tags)));
    if (!dia.focus) wrap.append(section('dia', `Diagramm „${M.short(dia)}“`, 0, dia.virtual
      ? h('p', { class: 'small muted' }, 'Automatisch angeordnet und nicht im Modell gespeichert. Sobald ein Kasten verschoben wird, entsteht daraus ein gespeichertes Diagramm.')
      : h('div', null, fld('Name', h('input', { class: 'inp', 'data-f': 'd-name', value: dia.obj.name || '', onchange: ev => M.setProp(dia.key, 'name', ev.target.value.trim() || dia.obj.name) })),
        fld('Umfang (scope)', h('select', { class: 'inp sel', 'data-f': 'd-scope', onchange: ev => M.setProp(dia.key, 'scope', ev.target.value) }, h('option', { value: 'all', selected: dia.obj.scope === 'all' }, 'alle Systeme'), h('option', { value: 'selection', selected: dia.obj.scope !== 'all' }, 'Ausschnitt'))),
        fld('Beschreibung', area(dia.key, 'description', dia.obj.description)),
        h('div', { class: 'small muted' }, `${(dia.obj.nodes || []).length} Knoten, ${(dia.obj.edges || []).length} Kanten · ID ${dia.id}`)), true));
    wrap.append(section('stats', 'Inhalt', 0, h('div', { class: 'small' },
      SL.fields.systemTypes().map(t => [t, M.list('Systems').filter(x => x.type === t).length]).filter(z => z[1]).map(([t, c]) => h('div', { class: 'st-row' }, S.iconSvg(t), `${c} ${S.type(t).plural}`)),
      h('div', null, `${n('Categories')} Kategorien, ${n('DataFlows')} Datenflüsse, ${n(M.REL)} Beziehungen, ${n('Diagrams')} Diagramme`)), true));
    wrap.append(section('legend', 'Legende', 0, legend(), true));
    wrap.append(section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(d.additionalProps), F.additionalPropsEditor('#', d.additionalProps)));
    const fs = F.folderSection();
    if (fs) wrap.append(fs);
    return wrap;
  }
  function legend() {
    const row = (svg, a, b) => h('div', { class: 'lg-row' }, svg, h('span', null, h('b', null, a), b ? h('span', { class: 'muted' }, ' ' + b) : null));
    return h('div', { class: 'legend' }, row(S.sample('Category'), 'Kategorie', 'Rechteck, abgerundete Ecken'), SL.fields.systemTypes().map(t => row(S.sample(t), S.type(t).label, S.type(t).hint)), SL.diagram.lineKinds().map(k => row(S.lineSample(k), S.line(k).label)));
  }

  return { mount, render };
})();
