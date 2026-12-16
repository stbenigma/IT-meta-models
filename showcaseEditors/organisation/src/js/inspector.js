/*
 * inspector.js – rechte Spalte: Eigenschaften des gewählten Elements bzw. des Modells bearbeiten.
 *
 * Felder folgen dem Schema (MetaProperties + typspezifische Eigenschaften). Eigenschaften, die das Schema
 * nicht kennt, werden angezeigt (nur löschbar) und nie stillschweigend entfernt.
 * Verweislisten (hasRoles, worksIn, fillsPosts, roles, actors, elements) behalten beim Entfernen des letzten
 * Eintrags ein leeres Array, statt die Eigenschaft zu löschen – so bleibt „[]“ in der Datei erhalten.
 */
window.OE = window.OE || {};

OE.inspector = (function () {
  const M = OE.model;
  const C = OE.config.collections;
  const { h, clear } = FY.util;
  const F = FY.forms.create({
    model: M, rerender: () => render(), select: (k, o) => OE.app.select(k, o),
    schemas: () => OE.schemas, derivationTypes: OE.config.derivationTypes, extrefs: () => OE.ext
  });

  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', 'derivations', 'additionalProps'];
  const SPECIFIC = {
    OrgUnits: ['parent'],
    Posts: ['eMail', 'phone', 'reportsTo', 'hasRoles'],
    Roles: ['hasRoles'],
    Persons: ['firstName', 'alias', 'eMail', 'phone', 'worksIn', 'fillsPosts', 'hasRoles'],
    Rights: ['roles', 'elements', 'access'],
    Responsibilities: ['actors', 'elements', 'responsibilities']
  };
  const ROOT_KNOWN = META.concat(['modelType', ...Object.keys(C)]);
  let root;

  const mount = el => { root = el; };

  function enumOf(def, prop) {
    try { return OE.schemas['Organisation-schema.json'].$defs[def].properties[prop].items.enum; }
    catch (e) { return def === 'RightRule' ? Object.keys(OE.config.accessText) : Object.keys(OE.config.raciText); }
  }

  function render() {
    if (!root) return;
    F.keepFocus(root, () => {
      clear(root);
      const key = OE.app.selected();
      const e = key && M.entry(key);
      if (!M.state.doc) root.append(h('div', { class: 'insp-empty' }, h('h3', null, 'Kein Modell'), h('p', { class: 'small' }, 'Datei öffnen oder neues Modell anlegen.'), legend()));
      else if (e && (e.coll === 'Rights' || e.coll === 'Responsibilities')) root.append(ruleForm(e));
      else if (e) root.append(elementForm(e));
      else root.append(modelForm());
    });
  }

  /* ---------------- Formular: Element ---------------- */
  function elementForm(e) {
    const o = e.obj, coll = e.coll;
    const known = new Set(META.concat(SPECIFIC[coll]));
    const wrap = h('div', { class: 'ed' });
    wrap.append(h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: o.name || '', placeholder: coll === 'Persons' ? 'Nachname' : 'Name', onchange: ev => M.setProp(e.key, 'name', ev.target.value) }),
      h('div', { class: 'ed-sup' },
        h('span', { class: 'kind kind-' + e.kind }, C[coll].single),
        breadcrumb(e),
        h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, e.id || '–')))));

    const idErr = h('div', { class: 'fld-hint prop-err' });
    wrap.append(F.fld('elementId', h('input', {
      class: 'inp', 'data-f': 'elementId', value: o.elementId || '', spellcheck: 'false',
      onchange: ev => { const msg = M.rename(e.key, ev.target.value.trim()); if (msg) { idErr.textContent = msg; ev.target.classList.add('is-bad'); } }
    }), 'Änderung zieht alle lokalen Verweise in dieser Datei nach.', idErr));

    if (coll === 'Persons') wrap.append(h('div', { class: 'ed-grid2' },
      F.fld('Vorname', F.input(e.key, 'firstName', o.firstName)),
      F.fld('Alias (Kurzname)', F.input(e.key, 'alias', o.alias, { placeholder: 'im Diagramm' }))));
    if (coll === 'Posts' || coll === 'Persons') wrap.append(h('div', { class: 'ed-grid2' },
      F.fld('E-Mail', F.input(e.key, 'eMail', o.eMail, { spellcheck: 'false' })),
      F.fld('Telefon', F.input(e.key, 'phone', o.phone))));

    if (coll === 'OrgUnits') wrap.append(F.fld('Übergeordnete Einheit', refSelect(e, 'parent', 'OrgUnits', '– keine (oberste Ebene) –', excl(e, [e, ...M.descendants(e)]))));
    if (coll === 'Posts') wrap.append(F.fld('Berichtet an', reportsSelect(e), 'reportsTo: fehlt, null (ausdrücklich niemand) oder eine Stelle.'));
    if (coll === 'Persons') {
      wrap.append(F.fld('Arbeitet in', refList(e, 'worksIn', ['OrgUnits'])));
      wrap.append(F.fld('Besetzt Stellen', refList(e, 'fillsPosts', ['Posts'])));
    }
    if (coll === 'Posts' || coll === 'Roles' || coll === 'Persons') {
      const blocked = coll === 'Roles' ? new Set([e, ...M.list('Roles').filter(r => M.roleClosure(r.roles).includes(e))]) : new Set();
      wrap.append(F.fld(coll === 'Roles' ? 'Enthält Rollen' : 'Rollen', refList(e, 'hasRoles', ['Roles'], x => !blocked.has(x)),
        coll === 'Roles' ? 'Wer diese Rolle hat, hat auch alle enthaltenen (Rollen, die zu einem Zyklus führten, werden nicht angeboten).' : null));
      const eff = coll === 'Roles' ? M.roleClosure(e.roles).filter(r => !e.roles.includes(r)) : M.effectiveRoles(e).filter(r => !e.roles.includes(r));
      if (eff.length) wrap.append(h('div', { class: 'fld' }, h('span', { class: 'lbl' }, coll === 'Roles' ? 'Indirekt enthalten' : 'Zusätzlich wirksam (geerbt)'), chips(eff, 'chip-rel')));
    }

    wrap.append(h('div', { class: 'ed-grid2' },
      F.fld('Version', F.input(e.key, 'version', o.version)),
      F.fld('Status', F.statusSelect(e.key, o.status))));
    wrap.append(F.fld('Beschreibung', F.textarea('description', o.description, v => M.setProp(e.key, 'description', v))));
    wrap.append(F.fld('Tags', F.tagInput(e.key, 'tags', o.tags)));
    wrap.append(F.section('notes', 'Notizen', (o.notes || []).length, F.notesEditor(e.key, o.notes)));
    wrap.append(F.section('derivations', 'Derivationen', (o.derivations || []).length, F.derivationsEditor(e)));
    wrap.append(F.section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(o.additionalProps), F.additionalPropsEditor(e.key, o.additionalProps)));
    const unknown = Object.keys(o).filter(k => !known.has(k));
    if (unknown.length) wrap.append(F.section('unknown', 'Weitere Eigenschaften', unknown.length, F.unknownEditor(e.key, o, unknown), true));

    wrap.append(F.section('usage', 'Verwendet von', M.referencesTo(e.key).length, usageList(e), true));
    if (OE.ext.loaded()) {
      const inc = OE.ext.incomingFor(e.key);
      wrap.append(F.section('incoming', 'Verwendet in anderen Modellen', inc.length, inc.length
        ? h('div', { class: 'props' }, inc.map(x => h('div', { class: 'ro-ref' }, h('span', { class: 'chip-pre' }, x.prop), h('span', null, `${x.ownerType} „${x.ownerName}“`), h('span', { class: 'small muted' }, x.file))))
        : h('span', { class: 'small muted' }, `Kein Modell im Ordner „${OE.ext.state.folder}“ verweist hierauf.`), true));
    }
    const fs = OE.app.findings().filter(f => f.key === e.key);
    if (fs.length) wrap.append(F.section('findings', 'Befunde', fs.length, F.findingsList(fs), true));

    wrap.append(h('div', { class: 'ed-foot' },
      coll === 'OrgUnits' ? h('button', { class: 'btn btn-g btn-s', onclick: () => OE.app.createElement('OrgUnits', { parent: M.refOf('OrgUnits', e.id) }) }, '+ Untereinheit') : null,
      coll === 'OrgUnits' ? h('button', { class: 'btn btn-g btn-s', onclick: () => OE.app.createElement('Persons', { worksIn: [M.refOf('OrgUnits', e.id)] }) }, '+ Person hier') : null,
      coll === 'Posts' ? h('button', { class: 'btn btn-g btn-s', onclick: () => OE.app.createElement('Posts', { reportsTo: M.refOf('Posts', e.id) }) }, '+ unterstellte Stelle') : null,
      coll === 'Roles' ? h('button', { class: 'btn btn-g btn-s', onclick: () => OE.app.createRule('Rights', { roles: [M.refOf('Roles', e.id)] }) }, '+ Recht für diese Rolle') : null,
      coll !== 'Roles' ? h('button', { class: 'btn btn-g btn-s', onclick: () => OE.app.createRule('Responsibilities', { actors: [M.refOf(coll, e.id)] }) }, '+ Verantwortlichkeit') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => OE.app.removeElement(e.key) }, 'Löschen')));
    return wrap;
  }

  const excl = (e, list) => { const s = new Set(list); return x => !s.has(x); };

  function breadcrumb(e) {
    const anc = e.coll === 'OrgUnits' ? M.ancestors(e).reverse() : e.coll === 'Posts' ? M.reportChain(e).reverse() : [];
    if (!anc.length) return null;
    return h('span', { class: 'crumbs' }, anc.map((a, i) => [i ? ' › ' : '', h('button', { class: 'ent-ref', onclick: () => OE.app.select(a.key, { center: true, syncTab: true }) }, M.short(a))]));
  }

  const chips = (list, cls) => h('div', { class: 'chips' }, list.map(x => h('button', { class: 'chip chip-btn ' + (cls || ''), onclick: () => OE.app.select(x.key, { center: true, syncTab: true }) }, M.short(x))));

  function optionLabel(x) { return `${M.short(x)}  (${x.id})`; }
  /** hierarchisch eingerückte Optionen (Einheiten nach parent, Stellen nach reportsTo) */
  function orderedCandidates(coll, filter) {
    const list = M.list(coll).filter(x => x.id && !x.duplicate && (!filter || filter(x)));
    const kids = x => coll === 'OrgUnits' ? x.children : coll === 'Posts' ? x.reports : [];
    const par = x => coll === 'OrgUnits' ? x.parent : coll === 'Posts' ? x.reportsTo : null;
    const out = [], seen = new Set();
    const visit = (x, d) => { if (seen.has(x) || !list.includes(x)) return; seen.add(x); out.push({ x, d }); kids(x).forEach(c => visit(c, d + 1)); };
    list.filter(x => !par(x) || !list.includes(par(x))).forEach(x => visit(x, 0));
    list.forEach(x => visit(x, 0));
    return out;
  }

  /** Einzelverweis als Auswahl; unbekannte/externe Werte bleiben als Option erhalten. */
  function refSelect(e, prop, coll, emptyLabel, filter) {
    const cur = e.obj[prop];
    const sel = h('select', { class: 'inp sel', 'data-f': prop, onchange: ev => M.setProp(e.key, prop, ev.target.value || undefined) },
      h('option', { value: '' }, emptyLabel));
    const opts = orderedCandidates(coll, filter);
    for (const { x, d } of opts) { const v = M.refOf(coll, x.id); sel.append(h('option', { value: v, selected: cur === v }, '  '.repeat(d) + optionLabel(x))); }
    if (cur && !opts.some(({ x }) => M.refOf(coll, x.id) === cur)) sel.append(h('option', { value: cur, selected: true }, M.resolve(cur) ? `${M.label(M.resolve(cur))} (${cur})` : `⚠ ${cur} (nicht auflösbar)`));
    return sel;
  }

  function reportsSelect(e) {
    const cur = e.obj.reportsTo;
    const has = 'reportsTo' in e.obj;
    const sel = h('select', { class: 'inp sel', 'data-f': 'reportsTo', onchange: ev => {
      const v = ev.target.value;
      if (v === '') M.update(e.key, o => { delete o.reportsTo; });
      else if (v === '\u0000null') M.update(e.key, (o, ins) => { if ('reportsTo' in o) o.reportsTo = null; else ins(o, 'reportsTo', null); });
      else M.setProp(e.key, 'reportsTo', v);
    } },
    h('option', { value: '', selected: !has }, '– fehlt –'),
    h('option', { value: '\u0000null', selected: has && cur === null }, 'null (ausdrücklich niemand)'));
    const blocked = new Set([e, ...collectReports(e)]);
    const opts = orderedCandidates('Posts', x => !blocked.has(x));
    for (const { x, d } of opts) { const v = M.refOf('Posts', x.id); sel.append(h('option', { value: v, selected: cur === v }, '  '.repeat(d) + optionLabel(x))); }
    if (typeof cur === 'string' && !opts.some(({ x }) => M.refOf('Posts', x.id) === cur)) sel.append(h('option', { value: cur, selected: true }, `⚠ ${cur}`));
    return sel;
  }
  function collectReports(e) { const out = [], seen = new Set([e]); const v = x => x.reports.forEach(c => { if (!seen.has(c)) { seen.add(c); out.push(c); v(c); } }); v(e); return out; }

  /**
   * Auswahlquellen für FY.picker: dieses Modell und (nach dem Einlesen des Ordners) die anderen Modelle, je mit
   * den Listen aus colls (null = alle Listen mit elementId). filter(x) schränkt die lokalen Kandidaten ein.
   */
  function pickSources(colls, filter) {
    const local = { file: '', label: 'Dieses Modell', sub: M.state.doc && M.state.doc.name || M.state.fileName || '',
      colls: (colls || M.COLLS.filter(c => !C[c].noId)).map(coll => ({ coll, label: C[coll].label,
        items: orderedCandidates(coll, filter).map(({ x, d }) => ({ id: x.id, label: M.short(x), sub: x.id, depth: d })) })) };
    const out = [local];
    if (OE.ext.loaded()) for (const info of new Set(OE.ext.state.docs.values())) {
      const cs = [];
      for (const [k, v] of Object.entries(info.doc)) {
        if (!Array.isArray(v) || (colls && !colls.includes(k))) continue;
        const items = v.filter(x => x && typeof x === 'object' && x.elementId).map(x => ({ id: x.elementId, label: x.name || x.elementId, sub: x.elementId }));
        if (items.length) cs.push({ coll: k, label: C[k] ? C[k].label : OE.ext.typeOf(k), items });
      }
      if (cs.length || !colls) out.push({ file: info.name, label: info.modelName, sub: info.name + (info.modelType ? ' · ' + info.modelType : ''), colls: cs });
    }
    return out;
  }

  /** Chip für einen Verweis: lokal → Name (klickbar), extern → über den Ordner aufgelöst, sonst ⚠ */
  function refChip(v, multiType, onRemove) {
    const t = M.resolve(v);
    let body, bad = false;
    if (t) body = h('button', { class: 'ent-ref', title: v, onclick: () => OE.app.select(t.key, { center: true, syncTab: true }) },
      multiType ? h('span', { class: 'chip-pre' }, C[t.coll].single + ' ') : null, M.short(t));
    else {
      const r = M.parseRef(v);
      const x = r && !r.local ? OE.ext.resolve(v) : null;
      if (x && x.status === 'ok') body = h('span', { title: v, class: 'ext-ok' }, '↗ ', h('span', { class: 'chip-pre' }, x.type + ' '), x.name, h('span', { class: 'chip-pre' }, '  ' + x.file));
      else if (x && x.status === 'unscanned') body = h('span', { title: 'Ordner nicht gelesen' }, '↗ ' + v);
      else { body = h('span', { title: 'nicht auflösbar' }, '⚠ ' + v); bad = true; }
    }
    return h('span', { class: 'chip' + (bad ? ' chip-bad' : '') }, body, h('button', { class: 'tag-x', title: 'entfernen', onclick: onRemove }, '×'));
  }

  /**
   * Verweisliste: Chips mit × und darunter die Auswahl (Modell → Elementtyp → Element, je mit Suchfeld).
   * colls: erlaubte Listen; filter(x): weitere Einschränkung (lokal).
   */
  function refList(e, prop, colls, filter) {
    const arr = Array.isArray(e.obj[prop]) ? e.obj[prop] : [];
    const box = h('div', { class: 'reflist' });
    const chipsEl = h('div', { class: 'chips' });
    arr.forEach((v, i) => chipsEl.append(refChip(v, colls.length > 1, () => M.update(e.key, o => { o[prop].splice(i, 1); }))));
    if (!arr.length) chipsEl.append(h('span', { class: 'small muted' }, '– keine –'));
    box.append(chipsEl, addBox(e, prop, FY.picker.create({
      id: e.coll + '.' + prop, sources: pickSources(colls, filter), present: new Set(arr),
      onPick: v => M.update(e.key, (o, ins) => { if (Array.isArray(o[prop])) o[prop].push(v); else ins(o, prop, [v]); })
    })));
    return box;
  }

  /** Auswahl auf-/zuklappbar (Zustand je Feld), damit das Formular kurz bleibt */
  const openAdd = {};
  function addBox(e, prop, picker) {
    const k = e.coll + '.' + prop;
    const det = h('details', { class: 'pick-box', open: !!openAdd[k] }, h('summary', { 'data-f': 'add-' + prop }, '+ hinzufügen …'), picker);
    det.addEventListener('toggle', () => { openAdd[k] = det.open; });
    return det;
  }

  /* ---------------- Formular: Regel ---------------- */
  function ruleForm(e) {
    const o = e.obj, isR = e.coll === 'Rights';
    const relProp = isR ? 'roles' : 'actors', letterProp = isR ? 'access' : 'responsibilities';
    const known = new Set(SPECIFIC[e.coll]);
    const wrap = h('div', { class: 'ed' });
    wrap.append(h('div', { class: 'ed-head' },
      h('div', { class: 'ed-name ro' }, isR ? 'Recht' : 'Verantwortlichkeit'),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind kind-' + e.kind }, isR ? 'RightRule' : 'ResponsibilityRule'),
        h('span', { class: 'small muted' }, `Eintrag ${e.pos + 1} in ${e.coll} (ohne elementId)`))));
    wrap.append(F.fld(isR ? 'Rollen' : 'Akteure', refList(e, relProp, isR ? ['Roles'] : ['OrgUnits', 'Posts', 'Persons']),
      isR ? 'Rechte gelten nur für Rollen; Rechte einer einzelnen Person über eine Rolle vergeben.' : 'Org-Einheiten, Stellen oder Personen.'));
    const texts = isR ? OE.config.accessText : OE.config.raciText;
    const cur = Array.isArray(o[letterProp]) ? o[letterProp] : [];
    const allowed = enumOf(isR ? 'RightRule' : 'ResponsibilityRule', letterProp);
    wrap.append(F.fld(isR ? 'Zugriff (access)' : 'Aufgaben (RACI+)', h('div', { class: 'letters' }, allowed.map(l => h('label', { class: 'letter' + (cur.includes(l) ? ' on' : ''), title: texts[l] || '' },
      h('input', { type: 'checkbox', 'data-f': 'l-' + l, checked: cur.includes(l), onchange: ev => M.update(e.key, (ob, ins) => {
        const a = Array.isArray(ob[letterProp]) ? ob[letterProp] : null;
        if (ev.target.checked) { if (a) { if (!a.includes(l)) a.push(l); a.sort((x, y) => allowed.indexOf(x) - allowed.indexOf(y)); } else ins(ob, letterProp, [l]); }
        else if (a) a.splice(a.indexOf(l), 1);
      }) }), h('b', null, l), ' ', texts[l] || '')))));
    wrap.append(F.fld('Elemente', elementsEditor(e), 'Auswahl: Modell → Elementtyp → Element (oder „* alle“, „ganzes Modell“). Jede Liste hat ein Suchfeld; Enter übernimmt den ersten Treffer.'));
    const unknown = Object.keys(o).filter(k => !known.has(k));
    if (unknown.length) wrap.append(F.section('unknown', 'Weitere Eigenschaften', unknown.length, F.unknownEditor(e.key, o, unknown), true));
    const fs = OE.app.findings().filter(f => f.key === e.key);
    if (fs.length) wrap.append(F.section('findings', 'Befunde', fs.length, F.findingsList(fs), true));
    wrap.append(h('div', { class: 'ed-foot' }, h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => OE.app.removeElement(e.key) }, 'Löschen')));
    return wrap;
  }

  function elementsEditor(e) {
    const arr = Array.isArray(e.obj.elements) ? e.obj.elements : [];
    const box = h('div', { class: 'reflist' });
    const list = h('div', { class: 'props' });
    arr.forEach((v, i) => list.append(h('div', { class: 'el-row' },
      h('div', { class: 'der-ref' }, h('code', { class: 'el-ref', title: v }, v), F.refBadge(v) || modelBadge(v)),
      h('button', { class: 'ibtn', title: 'entfernen', onclick: () => M.update(e.key, o => { o.elements.splice(i, 1); }) }, '×'))));
    if (!arr.length) list.append(h('span', { class: 'small muted' }, '– keine –'));
    box.append(list);
    const push = v => M.update(e.key, (o, ins) => { if (Array.isArray(o.elements)) o.elements.push(v); else ins(o, 'elements', [v]); });
    const picker = FY.picker.create({ id: 'rule.elements', sources: pickSources(null), present: new Set(arr), wildcard: true, wholeModel: true, onPick: push });
    // Freitext nur noch als Ausweg (z. B. Datei, die nicht im gelesenen Ordner liegt)
    const nv = h('input', { class: 'inp', 'data-f': 'el-new', spellcheck: 'false', placeholder: 'datei.json#/Liste/ID, Enter' });
    nv.addEventListener('keydown', ev => { if (ev.key === 'Enter' && nv.value.trim()) push(nv.value.trim()); });
    const manual = h('details', { class: 'pick-manual' }, h('summary', null, 'Verweis von Hand eingeben'), nv);
    const det = addBox(e, 'elements', picker);
    if (!OE.ext.loaded()) det.append(h('div', { class: 'small muted pick-hint' }, 'Andere Modelle erscheinen nach „Ordner wählen …“ in der Auswahl.'));
    det.append(manual);
    box.append(det);
    return box;
  }
  /** Verweis auf eine ganze Datei (ohne #) */
  function modelBadge(v) {
    const x = OE.ext.resolve(v);
    if (x.local) return null;
    if (x.status === 'ok') return h('span', { class: 'small ext-ok' }, `↗ ${x.type}: ${x.name}`);
    if (x.status === 'nofile') return h('span', { class: 'small prop-err' }, `⚠ Datei „${x.file}“ nicht im Ordner`);
    return h('span', { class: 'small muted' }, 'externes Modell (Ordner nicht gelesen)');
  }

  function usageList(e) {
    const refs = M.referencesTo(e.key);
    const box = h('div', { class: 'chips' });
    const seen = new Set();
    for (const r of refs) {
      const id = (r.from ? r.from.key : '#') + r.list;
      if (seen.has(id)) continue;
      seen.add(id);
      box.append(h('button', { class: 'chip chip-btn', onclick: () => r.from && OE.app.select(r.from.key, { center: true, syncTab: true }) },
        h('span', { class: 'chip-pre' }, r.list === 'sourceElement' ? 'derivation' : r.list), r.from ? M.short(r.from) : 'Modell'));
    }
    if (!refs.length) box.append(h('span', { class: 'small muted' }, 'Kein Element verweist hierauf.'));
    return box;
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
      F.fld('Version', F.input('#', 'version', d.version)),
      F.fld('Status', F.statusSelect('#', d.status))));
    wrap.append(F.fld('Beschreibung', F.textarea('description', d.description, v => M.setProp('#', 'description', v))));
    wrap.append(F.fld('Tags', F.tagInput('#', 'tags', d.tags)));
    wrap.append(F.section('notes', 'Notizen', (d.notes || []).length, F.notesEditor('#', d.notes)));
    wrap.append(F.section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(d.additionalProps), F.additionalPropsEditor('#', d.additionalProps)));
    const unknown = Object.keys(d).filter(k => !ROOT_KNOWN.includes(k) && !k.startsWith('$'));
    if (unknown.length) wrap.append(F.section('unknown', 'Weitere Eigenschaften', unknown.length, F.unknownEditor('#', d, unknown), true));
    if (OE.ext.loaded()) wrap.append(F.section('folder', `Ordner „${OE.ext.state.folder}“`, OE.ext.state.files.length, h('div', { class: 'props' },
      OE.ext.state.files.map(f => h('div', { class: 'ro-ref' }, h('span', null, f.name), f.error ? h('span', { class: 'small prop-err' }, f.error) : h('span', { class: 'small muted' }, f.modelType || '–')))), true));
    wrap.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Legende')), legend()));
    return wrap;
  }

  function legend() {
    const sw = (cls, txt) => h('div', { class: 'lg-row' }, h('span', { class: 'lg-sw ' + cls }), txt);
    return h('div', { class: 'legend' },
      sw('lg-ou', 'Org-Einheit (oberste Stufe mit Balken)'),
      sw('lg-tree', 'Organigramm: Stufe 2 nebeneinander, ab Stufe 3 untereinander'),
      sw('lg-reports', 'Stelle berichtet an Stelle (unterstellte Stelle steht darunter)'),
      sw('lg-fills', 'Person besetzt Stelle'),
      sw('lg-hasrole', 'hat Rolle (Stelle/Person → Rolle; enthaltene Rolle steht unter der Vaterrolle)'),
      sw('lg-x', 'zweiter Vater bzw. Zyklus (Stellen/Rollen), gestrichelt'),
      sw('lg-works', 'Person arbeitet in Org-Einheit'),
      sw('lg-right', 'Recht ↔ Rolle'),
      sw('lg-resp', 'Verantwortlichkeit ↔ Akteur'),
      sw('lg-target', 'Regel → lokales Ziel-Element (optional)'),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, 'Bereiche: 1 Org-Einheiten, 2 Stellen (Schreibtisch), 3 Rollen (Hut), 4 Personen (alias); Verantwortlichkeiten links, Rechte rechts daneben. Mouseover zeigt Details. Das Diagramm wird bei jedem Laden aus der Datei erzeugt und nicht gespeichert.'));
  }

  return { mount, render };
})();
