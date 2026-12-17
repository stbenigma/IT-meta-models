/*
 * inspector.js – rechte Spalte: Eigenschaften der gewählten Domäne bzw. Kategorie bearbeiten.
 *
 * Domänen: Felder aus dem Schema – gemeinsame (technicalName, domainType, category, basedOn, examples) und die
 * typspezifischen des gewählten domainType (DE.types, aus Domain-schema.json). Werte, die eine abgeleitete Domäne von
 * ihrer Basis erbt, stehen als Platzhalter im Feld („geerbt: …“).
 * Eigenschaften, die das Schema für den Typ nicht kennt, werden angezeigt (nur löschbar) und nie stillschweigend entfernt.
 * Ohne Auswahl: Übersicht über die Datei (nur lesen – Modell-Eigenschaften gehören nicht zu diesem Editor).
 */
window.DE = window.DE || {};

DE.inspector = (function () {
  const M = DE.model;
  const C = DE.config.collections;
  const T = DE.types;
  const { h, clear } = FY.util;
  const F = FY.forms.create({
    model: M, rerender: () => render(), select: (k, o) => DE.app.select(k, o),
    schemas: () => DE.schemas, derivationTypes: DE.config.derivationTypes, extrefs: () => DE.ext
  });
  const META = T.META;
  let root;

  const mount = el => { root = el; };

  function render() {
    if (!root) return;
    F.keepFocus(root, () => {
      clear(root);
      const key = DE.app.selected();
      const e = key && M.entry(key);
      if (!M.state.doc) root.append(h('div', { class: 'insp-empty' }, h('h3', null, 'Kein Modell'), h('p', { class: 'small' }, 'Datei öffnen oder neues Modell anlegen.'), legend()));
      else if (e && e.coll === 'Domains') root.append(domainForm(e));
      else if (e && e.coll === 'Categories') root.append(categoryForm(e));
      else root.append(modelInfo());
    });
  }

  /* ---------------- gemeinsame Teile ---------------- */
  function head(e, placeholder, extra) {
    return h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: e.obj.name || '', placeholder, onchange: ev => M.setProp(e.key, 'name', ev.target.value) }),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind kind-' + e.kind }, C[e.coll].single), extra, h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, e.id || '–'))));
  }
  function idField(e) {
    const idErr = h('div', { class: 'fld-hint prop-err' });
    return F.fld('elementId', h('input', {
      class: 'inp', 'data-f': 'elementId', value: e.obj.elementId || '', spellcheck: 'false',
      onchange: ev => { const msg = M.rename(e.key, ev.target.value.trim()); if (msg) { idErr.textContent = msg; ev.target.classList.add('is-bad'); } }
    }), 'Änderung zieht alle lokalen Verweise in der Datei nach (auch Attributes.domain bzw. Entities.category).', idErr);
  }
  function metaTail(e, wrap, known) {
    const o = e.obj;
    wrap.append(h('div', { class: 'ed-grid2' }, F.fld('Version', F.input(e.key, 'version', typeof o.version === 'string' ? o.version : undefined)), F.fld('Status', F.statusSelect(e.key, o.status))));
    wrap.append(F.fld('Beschreibung', F.textarea('description', o.description, v => M.setProp(e.key, 'description', v))));
    wrap.append(F.fld('Tags', F.tagInput(e.key, 'tags', o.tags)));
    wrap.append(F.section('notes', 'Notizen', (o.notes || []).length, F.notesEditor(e.key, o.notes)));
    wrap.append(F.section('derivations', 'Derivationen', (o.derivations || []).length, F.derivationsEditor(e)));
    wrap.append(F.section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(o.additionalProps), F.additionalPropsEditor(e.key, o.additionalProps)));
    const unknown = Object.keys(o).filter(k => !known.has(k));
    if (unknown.length) wrap.append(F.section('unknown', 'Weitere Eigenschaften', unknown.length, h('div', null,
      e.coll === 'Domains' && unknown.some(k => T.allSpecific.has(k)) ? h('div', { class: 'fld-hint prop-err' }, `Gehört nicht zum domainType „${o.domainType}“: ${unknown.filter(k => T.allSpecific.has(k)).join(', ')}`) : null,
      F.unknownEditor(e.key, o, unknown)), true));
  }
  function tailSections(e, wrap) {
    if (DE.ext.loaded()) {
      const inc = DE.ext.incomingFor(e.key);
      wrap.append(F.section('incoming', 'Verwendet in anderen Modellen', inc.length, inc.length
        ? h('div', { class: 'props' }, inc.map(x => h('div', { class: 'ro-ref' }, h('span', { class: 'chip-pre' }, x.prop), h('span', null, `${x.ownerType} „${x.ownerName}“`), h('span', { class: 'small muted' }, x.file))))
        : h('span', { class: 'small muted' }, `Kein Modell im Ordner „${DE.ext.state.folder}“ verweist hierauf.`), true));
    }
    const fs = DE.app.findings().filter(f => f.key === e.key);
    if (fs.length) wrap.append(F.section('findings', 'Befunde', fs.length, F.findingsList(fs), true));
  }
  const chips = (list, cls) => list.length
    ? h('div', { class: 'chips' }, list.map(x => h('button', { class: 'chip chip-btn ' + (cls || ''), onclick: () => DE.app.select(x.key, { center: true, syncTab: true }) }, M.short(x))))
    : h('span', { class: 'small muted' }, '– keine –');

  /** Kategorien hierarchisch eingerückt (alle der Datei, nicht nur die gezeigten) */
  function orderedCats(filter) {
    const list = M.list('Categories').filter(x => x.id && !x.duplicate && (!filter || filter(x)));
    const out = [], seen = new Set();
    const visit = (x, d) => { if (seen.has(x) || !list.includes(x)) return; seen.add(x); out.push({ x, d }); x.children.slice().sort(M.sortByName).forEach(c => visit(c, d + 1)); };
    list.filter(x => !x.parent || !list.includes(x.parent)).sort(M.sortByName).forEach(x => visit(x, 0));
    list.forEach(x => visit(x, 0));
    return out;
  }
  /** Einzelverweis als Auswahl; unbekannte/externe Werte bleiben als Option erhalten. */
  function refSelect(e, prop, options, emptyLabel) {
    const cur = e.obj[prop];
    const sel = h('select', { class: 'inp sel', 'data-f': prop, onchange: ev => M.setProp(e.key, prop, ev.target.value || undefined) }, h('option', { value: '' }, emptyLabel));
    for (const o of options) sel.append(h('option', { value: o.value, selected: cur === o.value }, o.label));
    if (cur !== undefined && !options.some(o => o.value === cur)) {
      const t = typeof cur === 'string' ? M.resolve(cur) : null;
      sel.append(h('option', { value: cur, selected: true }, t ? `${M.label(t)} (${cur})` : `${DE.diagram.refLabel(cur)}`));
    }
    return sel;
  }

  /* ---------------- Domäne ---------------- */
  function domainForm(e) {
    const o = e.obj;
    const type = o.domainType;
    const tinfo = T.info(type);
    const known = new Set([...META, ...T.common, 'domainType', ...(tinfo ? tinfo.fields.map(f => f.prop) : [])]);
    const crumbs = e.category ? h('span', { class: 'crumbs' }, [...M.ancestors(e.category).reverse(), e.category].map((a, i) => [i ? ' › ' : '', h('button', { class: 'ent-ref', onclick: () => DE.app.select(a.key, { center: true, syncTab: true }) }, M.short(a))])) : null;
    const wrap = h('div', { class: 'ed' });
    wrap.append(head(e, 'Name', crumbs));
    wrap.append(idField(e));
    wrap.append(F.fld('technicalName', F.input(e.key, 'technicalName', o.technicalName, { spellcheck: 'false', placeholder: 'z. B. Name im Datenbankschema' })));

    // domainType
    const types = T.list();
    const tsel = h('select', { class: 'inp sel', 'data-f': 'domainType', onchange: ev => DE.app.changeType(e.key, ev.target.value) },
      types.map(t => h('option', { value: t, selected: t === type }, t)));
    if (!types.includes(type)) tsel.prepend(h('option', { value: type === undefined ? '' : type, selected: true, disabled: true }, type === undefined ? '⚠ fehlt (Pflicht)' : '⚠ ' + type));
    wrap.append(F.fld('domainType *', tsel, tinfo && tinfo.description ? tinfo.description.split('\n')[0] : null));

    // category, basedOn
    const blocked = new Set([e, ...M.derivedAll(e)]);
    wrap.append(F.fld('Kategorie', refSelect(e, 'category',
      orderedCats().map(({ x, d }) => ({ value: M.refOf('Categories', x.id), label: '  '.repeat(d) + M.short(x) + '  (' + x.id + ')' })), '– keine –'),
    e.category || !o.category ? null : 'Verweis ist nicht lokal auflösbar – die Domäne steht unter „Ohne Kategorie“.'));
    const domOpts = M.list('Domains').filter(x => x.id && !x.duplicate && !blocked.has(x)).sort(M.sortByName)
      .map(x => ({ value: M.refOf('Domains', x.id), label: `${M.short(x)} · ${x.obj.domainType || '?'}  (${x.id})` }));
    wrap.append(F.fld('Basiert auf (basedOn)', h('div', { class: 'reflist' }, refSelect(e, 'basedOn', domOpts, '– keine Basis –'), externalPick(e)),
      e.base ? `Erbt nicht gesetzte Einschränkungen von „${M.short(e.base)}“; darf sie nur weiter einschränken.` : 'Domänen, die zu einem Zyklus führten, werden nicht angeboten.'));

    // typspezifisch
    if (tinfo) wrap.append(F.section('type', `Einschränkungen (${type})`, tinfo.fields.filter(f => o[f.prop] !== undefined).length, typeFields(e, tinfo), true));
    wrap.append(F.section('examples', 'Beispielwerte (examples)', (o.examples || []).length, examplesEditor(e), true));
    metaTail(e, wrap, known);

    const usage = h('div', { class: 'props' },
      h('div', { class: 'ro-row' }, h('span', { class: 'small muted' }, 'abgeleitet'), chips(e.derived)),
      h('div', { class: 'ro-row' }, h('span', { class: 'small muted' }, 'Attribute'), e.attrs.length
        ? h('span', { class: 'small' }, e.attrs.map(a => { const p = M.resolve(a.obj.parent); return (p ? M.short(p) + '.' : '') + M.short(a); }).join(', '))
        : h('span', { class: 'small muted' }, '– keine –')),
      e.parts.length ? h('div', { class: 'ro-row' }, h('span', { class: 'small muted' }, 'Gruppen-Teile'), h('span', { class: 'small' }, e.parts.map(a => M.short(a)).join(', '))) : null,
      h('div', { class: 'fld-hint' }, 'Attribute werden in diesem Editor nicht bearbeitet.'));
    wrap.append(F.section('usage', 'Verwendet von', e.derived.length + e.attrs.length + e.parts.length, usage, true));
    tailSections(e, wrap);

    wrap.append(h('div', { class: 'ed-foot' },
      h('button', { class: 'btn btn-g btn-s', onclick: () => DE.app.createDomain(derivedInit(e)) }, '+ abgeleitete Domäne'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => DE.app.removeElement(e.key) }, 'Löschen')));
    return wrap;
  }
  function derivedInit(e) {
    const init = { basedOn: M.refOf('Domains', e.id), domainType: e.obj.domainType || DE.config.newDomainType };
    if (typeof e.obj.category === 'string') init.category = e.obj.category;
    return Object.assign(init, T.requiredStart(init.domainType));
  }

  /** basedOn aus einem anderen Modell (nur nach „Verweise auflösen …“) */
  function externalPick(e) {
    if (!DE.ext.loaded()) return null;
    const sources = [];
    for (const info of new Set(DE.ext.state.docs.values())) {
      const v = info.doc.Domains;
      if (!Array.isArray(v)) continue;
      const items = v.filter(x => x && x.elementId).map(x => ({ id: x.elementId, label: (x.name || x.elementId) + (x.domainType ? ' · ' + x.domainType : ''), sub: x.elementId }))
        .sort((a, b) => DE.config.collator.compare(a.label, b.label));
      if (items.length) sources.push({ file: info.name, label: info.modelName, sub: info.name, colls: [{ coll: 'Domains', label: 'Domänen', items }] });
    }
    if (!sources.length) return h('span', { class: 'small muted' }, `Keine Domänen in anderen Modellen im Ordner „${DE.ext.state.folder}“.`);
    return h('details', { class: 'pick-box' }, h('summary', { 'data-f': 'ext-basedOn' }, 'Basis aus anderem Modell …'),
      FY.picker.create({ id: 'domain.basedOn', sources, present: new Set([e.obj.basedOn]), onPick: v => M.setProp(e.key, 'basedOn', v) }));
  }

  /* Typspezifische Felder, aus dem Schema erzeugt */
  function typeFields(e, tinfo) {
    const o = e.obj;
    const box = h('div', { class: 'tf' });
    for (const f of tinfo.fields) {
      const desc = (f.schema.description || '').split('\n')[0];
      const label = f.prop + (f.required ? ' *' : '');
      if (f.metaClash) {
        box.append(F.fld(label, h('div', { class: 'fld-hint prop-err' },
          `Schema-Konflikt: „${f.prop}“ ist in MetaProperties ein Text, in ${tinfo.def} eine Zahl – nicht gleichzeitig erfüllbar. Wird oben unter „Version“ geführt.`)));
        continue;
      }
      const inh = o[f.prop] === undefined ? M.inherited(e, f.prop) : null;
      const ph = inh ? `geerbt: ${typeof inh.value === 'string' ? inh.value : JSON.stringify(inh.value)} (von ${M.short(inh.from)})` : '';
      let ctl;
      if (f.kind === 'enum') {
        const def = f.schema.default;
        ctl = h('select', { class: 'inp sel', 'data-f': f.prop, onchange: ev => M.setProp(e.key, f.prop, ev.target.value || undefined) },
          h('option', { value: '' }, inh ? `– ${ph} –` : def !== undefined ? `– ohne (Default ${def}) –` : '– ohne –'),
          f.schema.enum.map(v => h('option', { value: v, selected: o[f.prop] === v }, v)));
        if (o[f.prop] !== undefined && !f.schema.enum.includes(o[f.prop])) ctl.append(h('option', { value: o[f.prop], selected: true }, '⚠ ' + o[f.prop]));
      } else if (f.kind === 'integer' || f.kind === 'number') {
        ctl = numberInput(e, f, ph);
      } else if (f.kind === 'unit') {
        ctl = unitEditor(e, ph);
      } else if (f.kind === 'values') {
        ctl = valuesEditor(e, inh);
      } else if (f.kind === 'json') {
        ctl = h('textarea', { class: 'inp ta', 'data-f': f.prop, rows: 1, value: o[f.prop] === undefined ? '' : JSON.stringify(o[f.prop]), placeholder: ph || 'JSON',
          onchange: ev => { const t = ev.target.value.trim(); if (!t) M.setProp(e.key, f.prop, undefined); else try { M.setProp(e.key, f.prop, JSON.parse(t)); } catch (x) { ev.target.classList.add('is-bad'); } } });
      } else {
        ctl = h('input', { class: 'inp', 'data-f': f.prop, spellcheck: 'false', value: o[f.prop] === undefined ? '' : String(o[f.prop]),
          placeholder: ph || (f.kind === 'date' ? 'JJJJ-MM-TT oder JJJJ-MM-TTThh:mm:ssZ' : (f.schema.examples || []).slice(0, 3).join(', ')),
          onchange: ev => M.setProp(e.key, f.prop, ev.target.value.trim() || undefined) });
      }
      box.append(F.fld(label, ctl, desc));
    }
    if (!tinfo.fields.length) box.append(h('span', { class: 'small muted' }, `Der Typ ${tinfo.type} hat keine weiteren Eigenschaften.`));
    return box;
  }

  function numberInput(e, f, ph) {
    const o = e.obj, err = h('div', { class: 'fld-hint prop-err' });
    const v = o[f.prop];
    const inp = h('input', { class: 'inp', 'data-f': f.prop, inputmode: 'decimal', value: v === undefined ? '' : String(v), placeholder: ph,
      onchange: ev => {
        const t = ev.target.value.trim().replace(',', '.');
        if (!t) { M.setProp(e.key, f.prop, undefined); return; }
        const n = Number(t);
        if (!isFinite(n) || (f.kind === 'integer' && !Number.isInteger(n))) { ev.target.classList.add('is-bad'); err.textContent = f.kind === 'integer' ? 'ganze Zahl erwartet' : 'Zahl erwartet'; return; }
        M.setProp(e.key, f.prop, n);
      } });
    return h('div', null, inp, err);
  }

  /** unit: Text oder Objekt {symbol, siUnit, description} (Schema: oneOf) */
  function unitEditor(e, ph) {
    const u = e.obj.unit;
    if (u && typeof u === 'object' && !Array.isArray(u)) {
      const sub = (p, label) => F.fld(label, h('input', { class: 'inp', 'data-f': 'unit-' + p, value: u[p] || '',
        onchange: ev => M.update(e.key, o => { const v = ev.target.value.trim(); if (v) o.unit[p] = v; else delete o.unit[p]; }) }));
      return h('div', { class: 'unit-obj' }, h('div', { class: 'ed-grid2' }, sub('symbol', 'symbol *'), sub('siUnit', 'siUnit')), sub('description', 'description'),
        h('button', { class: 'btn btn-g btn-s', onclick: () => M.setProp(e.key, 'unit', u.symbol || undefined) }, 'als Text (nur symbol)'));
    }
    return h('div', { class: 'inp-row' },
      h('input', { class: 'inp', 'data-f': 'unit', value: typeof u === 'string' ? u : '', placeholder: ph || 'z. B. kg, CHF, km/h', onchange: ev => M.setProp(e.key, 'unit', ev.target.value.trim() || undefined) }),
      h('button', { class: 'btn btn-g btn-s', title: 'Einheit als Objekt {symbol, siUnit, description}', onclick: () => M.setProp(e.key, 'unit', { symbol: typeof u === 'string' && u ? u : '?' }) }, 'als Objekt'));
  }

  /** LOV-Werte: value, displayValue, description, sortOrder; weitere Eigenschaften je Wert bleiben erhalten */
  function valuesEditor(e, inh) {
    const list = Array.isArray(e.obj.values) ? e.obj.values : [];
    const box = h('div', { class: 'props lov' });
    box.append(h('div', { class: 'lov-row lov-head' }, h('span', null, 'value *'), h('span', null, 'displayValue'), h('span', null, 'description'), h('span', null, 'sort'), h('span')));
    const show = v => v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v);
    const read = t => { if (/^[{[]/.test(t.trim())) { try { return JSON.parse(t); } catch (x) { return t; } } return t; };
    list.forEach((v, i) => {
      if (!v || typeof v !== 'object') { box.append(h('div', { class: 'small prop-err' }, `Eintrag ${i + 1} ist kein Objekt: ${JSON.stringify(v)}`)); return; }
      const set = (p, val) => M.update(e.key, o => { if (val === undefined || val === '') delete o.values[i][p]; else o.values[i][p] = val; });
      box.append(h('div', { class: 'lov-row' },
        h('input', { class: 'inp', 'data-f': `lov-v-${i}`, value: show(v.value), onchange: ev => M.update(e.key, o => { o.values[i].value = ev.target.value; }) }),
        h('input', { class: 'inp', 'data-f': `lov-d-${i}`, value: show(v.displayValue), title: 'Text oder JSON-Objekt, z. B. {"de":"…","en":"…"}', onchange: ev => set('displayValue', read(ev.target.value)) }),
        h('input', { class: 'inp', 'data-f': `lov-x-${i}`, value: show(v.description), onchange: ev => set('description', ev.target.value) }),
        h('input', { class: 'inp', 'data-f': `lov-s-${i}`, value: show(v.sortOrder), inputmode: 'numeric', onchange: ev => {
          const t = ev.target.value.trim(); if (!t) { set('sortOrder', undefined); return; }
          const n = Number(t); if (Number.isInteger(n)) set('sortOrder', n); else ev.target.classList.add('is-bad');
        } }),
        h('button', { class: 'ibtn', title: 'Wert löschen', onclick: () => M.update(e.key, o => { o.values.splice(i, 1); }) }, '×')));
    });
    if (!list.length && inh) box.append(h('div', { class: 'small muted' }, `geerbt von „${M.short(inh.from)}“: ${(inh.value || []).map(v => v && v.value).join(', ')}`));
    box.append(h('button', { class: 'btn btn-g btn-s sel-add', onclick: () => M.update(e.key, (o, ins) => {
      const nv = { value: 'wert' + (list.length + 1) };
      const max = list.reduce((m, v) => v && Number.isInteger(v.sortOrder) ? Math.max(m, v.sortOrder) : m, 0);
      if (list.some(v => v && v.sortOrder !== undefined)) nv.sortOrder = max + 1;
      if (Array.isArray(o.values)) o.values.push(nv); else ins(o, 'values', [nv]);
    }) }, '+ Wert'));
    return box;
  }

  /** examples: je Zeile ein Wert; Zahl, true/false, null, [..], {..} als JSON, sonst Text */
  function examplesEditor(e) {
    const list = Array.isArray(e.obj.examples) ? e.obj.examples : [];
    const box = h('div', { class: 'props' });
    const parse = t => { try { return JSON.parse(t); } catch (x) { return t; } };
    const show = v => typeof v === 'string' ? v : JSON.stringify(v);
    list.forEach((x, i) => {
      const why = DE.checks.exampleProblem(e, e.obj.domainType, x);
      box.append(h('div', { class: 'note-row' },
        h('div', null, h('input', { class: 'inp' + (why ? ' is-bad' : ''), 'data-f': 'ex-' + i, value: show(x), title: why || '', onchange: ev => M.update(e.key, o => { o.examples[i] = parse(ev.target.value); }) }),
          why ? h('div', { class: 'fld-hint prop-err' }, why) : null),
        h('button', { class: 'ibtn', title: 'Beispiel löschen', onclick: () => M.update(e.key, o => { o.examples.splice(i, 1); if (!o.examples.length) delete o.examples; }) }, '×')));
    });
    const nv = h('input', { class: 'inp', 'data-f': 'ex-new', placeholder: 'neues Beispiel, Enter' });
    const add = () => { if (!nv.value.trim()) return; const v = parse(nv.value.trim()); M.update(e.key, (o, ins) => { if (Array.isArray(o.examples)) o.examples.push(v); else ins(o, 'examples', [v]); }); };
    nv.addEventListener('keydown', ev => { if (ev.key === 'Enter') add(); });
    box.append(h('div', { class: 'note-row' }, nv, h('button', { class: 'ibtn', title: 'hinzufügen', onclick: add }, '+')));
    box.append(h('div', { class: 'fld-hint' }, 'Zahl, true/false, null, [..] oder {..} werden als JSON gelesen, sonst als Text.'));
    return box;
  }

  /* ---------------- Kategorie ---------------- */
  function categoryForm(e) {
    const o = e.obj;
    const known = new Set([...META, 'parent']);
    const anc = M.ancestors(e).reverse();
    const crumbs = anc.length ? h('span', { class: 'crumbs' }, anc.map((a, i) => [i ? ' › ' : '', h('button', { class: 'ent-ref', onclick: () => DE.app.select(a.key, { center: true, syncTab: true }) }, M.short(a))])) : null;
    const wrap = h('div', { class: 'ed' });
    wrap.append(head(e, 'Name', crumbs));
    wrap.append(idField(e));
    const blocked = new Set([e, ...M.descendants(e)]);
    wrap.append(F.fld('Übergeordnete Kategorie (parent)', refSelect(e, 'parent',
      orderedCats(x => !blocked.has(x)).map(({ x, d }) => ({ value: M.refOf('Categories', x.id), label: '  '.repeat(d) + M.short(x) + '  (' + x.id + ')' })), '– keine (oberste Ebene) –')));
    wrap.append(F.fld('Farbe', colorField(e), `additionalProps „${DE.config.colorProp}“ (wie Informationsmodell-Editor)`));
    wrap.append(F.fld('Domänen', chips(e.domains.slice().sort(M.sortByName))));
    const kids = e.children.slice().sort(M.sortByName);
    if (kids.length) wrap.append(F.fld('Unterkategorien', chips(kids)));
    if (e.usedBy.length) wrap.append(F.fld('Entitäten', h('span', { class: 'small' }, e.usedBy.map(x => M.short(x)).join(', ')), 'Entitäten werden in diesem Editor nicht bearbeitet.'));
    metaTail(e, wrap, known);
    tailSections(e, wrap);
    wrap.append(h('div', { class: 'ed-foot' },
      h('button', { class: 'btn btn-g btn-s', onclick: () => DE.app.createDomain({ category: M.refOf('Categories', e.id) }) }, '+ Domäne hier'),
      h('button', { class: 'btn btn-g btn-s', onclick: () => DE.app.createCategory({ parent: M.refOf('Categories', e.id) }) }, '+ Unterkategorie'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => DE.app.removeElement(e.key) }, 'Löschen')));
    return wrap;
  }

  /** Farbe in additionalProps lesen/schreiben; Schreibweise (# oder nicht) des vorhandenen Werts bleibt */
  function colorField(e) {
    const P = DE.config.colorProp;
    const ap = Array.isArray(e.obj.additionalProps) ? e.obj.additionalProps : [];
    const idx = ap.findIndex(x => x && typeof x === 'object' && typeof x[P] === 'string');
    const cur = DE.diagram.catColor(e);
    return h('div', { class: 'inp-row' },
      h('input', { type: 'color', class: 'color-inp', 'data-f': 'color', value: cur || '#ffffff', onchange: ev => M.update(e.key, (o, ins) => {
        let v = ev.target.value;
        if (idx >= 0) { if (!o.additionalProps[idx][P].trim().startsWith('#')) v = v.slice(1); o.additionalProps[idx][P] = v; }
        else if (Array.isArray(o.additionalProps)) o.additionalProps.push({ [P]: v });
        else ins(o, 'additionalProps', [{ [P]: v }]);
      }) }),
      h('span', { class: 'small muted' }, cur || 'keine'),
      idx >= 0 ? h('button', { class: 'btn btn-g btn-s', onclick: () => M.update(e.key, o => {
        delete o.additionalProps[idx][P];
        if (!Object.keys(o.additionalProps[idx]).length) o.additionalProps.splice(idx, 1);
        if (!o.additionalProps.length) delete o.additionalProps;
      }) }, 'entfernen') : null);
  }

  /* ---------------- ohne Auswahl: Datei ---------------- */
  function modelInfo() {
    const d = M.state.doc;
    const wrap = h('div', { class: 'ed' });
    wrap.append(h('div', { class: 'ed-head' }, h('div', { class: 'ed-name ro' }, d.name || '(ohne Namen)'),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, 'Modell'), h('span', { class: 'small muted' }, 'nichts ausgewählt'), h('span', { class: 'ed-id' }, d.modelType || '⚠ ohne modelType'))));
    const row = (k, v) => h('div', { class: 'ro-row' }, h('span', { class: 'small muted' }, k), h('span', { class: 'small' }, v));
    const n = c => Array.isArray(d[c]) ? d[c].length : '–';
    const shownCats = M.list('Categories').filter(c => c.shown).length;
    wrap.append(h('div', { class: 'props' },
      row('Datei', M.state.fileName || '(neu)'), row('$id', d.$id || '–'), row('elementId', d.elementId || '–'), row('Version', d.version || '–'),
      row('Domänen', `${n('Domains')}`), row('Kategorien', `${shownCats} gezeigt von ${n('Categories')} (nur die von Domänen verwendeten)`),
      row('unverändert', ['Entities', 'Attributes', 'Relations', 'Diagrams'].map(c => `${c} ${n(c)}`).join(' · '))));
    wrap.append(h('p', { class: 'small muted' }, 'Dieser Editor liest und ändert nur Domains und die von ihnen verwendeten Categories. Alles andere in der Datei wird beim Speichern unverändert zurückgeschrieben (Reihenfolge und Werte). Modell-Eigenschaften bearbeitet der Informationsmodell-Editor.'));
    if (DE.ext.loaded()) wrap.append(F.section('folder', `Ordner „${DE.ext.state.folder}“`, DE.ext.state.files.length, h('div', { class: 'props' },
      DE.ext.state.files.map(f => h('div', { class: 'ro-ref' }, h('span', null, f.name), f.error ? h('span', { class: 'small prop-err' }, f.error) : h('span', { class: 'small muted' }, f.modelType || '–')))), true));
    wrap.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Legende')), legend()));
    return wrap;
  }

  function legend() {
    const sw = (style, txt) => h('div', { class: 'lg-row' }, h('span', { class: 'lg-sw', style }), txt);
    const types = Object.entries(DE.config.typeColors);
    return h('div', { class: 'legend' },
      sw({ border: '1px solid #1C1B1A', background: 'linear-gradient(180deg, #CECECC 0 4px, #fff 4px)' }, 'Kategorie (Farbe aus additionalProps „color“); Unterkategorie als Kästchen im Kästchen'),
      sw({ border: '1px solid #1C1B1A', background: 'linear-gradient(90deg, #3ECDBC 0 4px, #fff 4px)' }, 'Domäne, Balken = domainType'),
      h('div', { class: 'lg-types' }, types.map(([t, c]) => h('span', { class: 'lg-type' }, h('i', { style: { background: c } }), t))),
      sw({ height: 0, borderTop: '2px solid #5f5e5b' }, 'basiert auf (basedOn), Spitze zeigt auf die Basis'),
      h('div', { class: 'lg-row' }, h('span', { class: 'lg-sw lg-flag' }, '↗ ⚠'), 'Basis in anderem Modell bzw. nicht auflösbar'),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, 'Anordnung alphabetisch nach Name (links → rechts, oben → unten), höchstens 4 Domänen nebeneinander. Domänen ohne Kategorie stehen unterhalb. Das Diagramm wird bei jedem Laden aus der Datei erzeugt und nicht gespeichert.'));
  }

  return { mount, render };
})();
