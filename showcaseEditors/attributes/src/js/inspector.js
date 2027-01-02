/*
 * inspector.js – rechte Spalte.
 *   Attribut gewählt   alle Eigenschaften gemäss InformationModel-schema.json#/$defs/Attribute (bearbeitbar), Umhängen in
 *                      eine andere Entität, darunter die Abhängigkeiten (Entität, Vererbung, Schlüssel, Domäne,
 *                      Berechnung, Quellen-Verweise (sourceRefs), Verweise aus anderen Modellen).
 *   nur Entität        Übersicht der Entität (nur lesen): Attribute, geerbte Attribute, Schlüssel, Beziehungen.
 *   nichts             Übersicht der Datei und Legende.
 * Eigenschaften, die das Schema nicht kennt, werden angezeigt (nur löschbar) und nie stillschweigend entfernt.
 * Gemeinsame Teile (MetaProperties, sourceRefs, examples, Auswahl, Ordner …): common/js/forms.js.
 */
window.AE = window.AE || {};

AE.inspector = (function () {
  const M = AE.model;
  const C = AE.config.collections;
  const { h, clear } = FY.util;
  const F = FY.forms.create({
    model: M, rerender: () => render(), select: (k, o) => AE.app.pick(k, o),
    schemas: () => AE.schemas, extrefs: () => AE.ext, collections: C, findings: () => AE.app.findings()
  });
  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', 'sourceRefs', 'additionalProps'];
  let root;

  const mount = el => { root = el; };

  /** Eigenschaften des Attributs laut Schema (ohne MetaProperties) */
  function attrProps() {
    try {
      const def = AE.schemas[AE.config.rootSchema].$defs[AE.config.attributeDef];
      const own = def.allOf.find(x => x.properties && x.properties.parent);
      return own.properties;
    } catch (e) { return {}; }
  }
  const descOf = p => ((attrProps()[p] || {}).description || '').split('\n')[0];

  function render() {
    if (!root) return;
    F.keepFocus(root, () => {
      clear(root);
      const e = AE.app.selected() && M.entry(AE.app.selected());
      const x = AE.app.entity() && M.entry(AE.app.entity());
      if (!M.state.doc) root.append(h('div', { class: 'insp-empty' }, h('h3', null, 'Kein Modell'), h('p', { class: 'small' }, 'Datei öffnen oder neues Modell anlegen.'), legend()));
      else if (e && e.coll === 'Attributes') root.append(attributeForm(e));
      else if (x) root.append(entityInfo(x));
      else root.append(modelInfo());
    });
  }

  /* ---------------- Bausteine ---------------- */
  const link = (t, text) => h('button', { class: 'ent-ref', onclick: () => AE.app.pick(t.key) }, text || (t.coll === 'Attributes' ? M.qualified(t) : M.short(t)));
  const chips = (list, label) => F.chips(list, '', label);
  const roRow = F.roRow;
  /** Art der Vererbung aus Sicht der Entität an diesem Ende */
  const kindText = r => ({ sub: ['Subtyp', 'Supertyp'], role: ['Rolle', 'hat Rolle'], open: ['erbt, weder Subtyp noch Rolle', 'vererbt, weder Subtyp noch Rolle'] })[r.rel.kind][r.me.inherits === true ? 0 : 1];
  const metaTail = (e, wrap, known) => F.metaTail(e, wrap, known);
  /** Einzelverweis als Auswahl; unbekannte/externe Werte bleiben als Option erhalten. */
  const refSelect = (e, prop, options, emptyLabel) => F.refSelect(e, prop, options, emptyLabel, cur => AE.diagram.refLabel(cur));

  /* ---------------- Attribut ---------------- */
  function attributeForm(e) {
    const o = e.obj;
    const props = attrProps();
    const known = new Set([...META, ...Object.keys(props), ...Object.keys(o).filter(k => k.startsWith('$'))]);
    const wrap = h('div', { class: 'ed' });
    const crumbs = e.owner ? h('span', { class: 'crumbs' }, link(e.owner)) : h('span', { class: 'small prop-err' }, 'ohne Entität');
    wrap.append(h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: o.name || '', placeholder: 'Name', onchange: ev => M.setProp(e.key, 'name', ev.target.value) }),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind kind-att' }, 'Attribut'), crumbs, h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, e.id || '–')))));

    wrap.append(F.idField(e, 'Änderung zieht alle lokalen Verweise in der Datei nach (Schlüssel, Berechnungen, Quellen-Verweise, key von Gruppen).'));

    wrap.append(F.fld('Entität (parent) *', moveControl(e), descOf('parent')));
    wrap.append(F.fld('Kurzbeschreibung (shortDescr)', F.input(e.key, 'shortDescr', o.shortDescr, { placeholder: 'Hilfetext für Benutzeroberflächen' })));
    wrap.append(F.fld('Domäne (domain)', h('div', { class: 'reflist' }, domainSelect(e), externalDomain(e)), e.dom ? domainSummary(e.dom) : descOf('domain')));

    // boolesche Merkmale
    const flags = h('div', { class: 'flags' });
    for (const [p, [abbr, label]] of Object.entries(AE.config.flags)) {
      flags.append(h('label', { class: 'flag', title: descOf(p) },
        h('input', { type: 'checkbox', 'data-f': 'flag-' + p, checked: o[p] === true, onchange: ev => setFlag(e, p, ev.target.checked) }),
        h('span', { class: 'flag-a' }, abbr), label.replace(/ \(.*\)$/, ''), o[p] === false ? h('span', { class: 'small muted' }, ' (false)') : null));
    }
    wrap.append(F.fld('Merkmale', flags, 'Abwählen entfernt die Eigenschaft; mandatory wird auf false gesetzt.'));

    const seqErr = h('div', { class: 'fld-hint prop-err' });
    wrap.append(h('div', { class: 'ed-grid2' },
      F.fld('displaySeq', h('div', null, h('input', { class: 'inp', 'data-f': 'displaySeq', inputmode: 'numeric', value: o.displaySeq === undefined ? '' : String(o.displaySeq), placeholder: 'Reihenfolge',
        onchange: ev => {
          const t = ev.target.value.trim();
          if (!t) { M.setProp(e.key, 'displaySeq', undefined); return; }
          const n = Number(t);
          if (!Number.isInteger(n) || n < 0) { ev.target.classList.add('is-bad'); seqErr.textContent = 'ganze Zahl ≥ 0'; return; }
          M.setProp(e.key, 'displaySeq', n);
        } }), seqErr)),
      F.fld('Default (defaultValue)', defaultInput(e))));

    wrap.append(F.section('calculated', 'Berechnung (calculated)', o.calculated ? 1 : 0, calcEditor(e), !!o.calculated));
    wrap.append(F.section('examples', 'Beispielwerte (examples)', (o.examples || []).length, F.examplesEditor(e), true));
    metaTail(e, wrap, known);
    wrap.append(F.section('deps', 'Abhängigkeiten', depCount(e), dependencies(e), true));
    wrap.append(...[F.incomingSection(e), F.findingsSection(e)].filter(Boolean));

    wrap.append(h('div', { class: 'ed-foot' },
      e.owner ? h('button', { class: 'btn btn-g btn-s', onclick: () => AE.app.createAttribute(e.owner.key) }, '+ Attribut in ' + M.short(e.owner)) : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => AE.app.removeAttribute(e.key) }, 'Löschen')));
    return wrap;
  }

  function setFlag(e, p, on) {
    if (on) M.setProp(e.key, p, true);
    else if (p === 'mandatory') M.setProp(e.key, p, false);
    else M.update(e.key, o => { delete o[p]; });
  }

  /** Entität anzeigen + Umhängen (Auswahl der Ziel-Entität, danach Rückfrage mit Liste) */
  function moveControl(e) {
    const ents = M.list('Entities').filter(x => x.id && !x.duplicate && x !== e.owner).sort(M.sortByName);
    const cur = e.owner ? h('span', { class: 'mv-cur' }, link(e.owner, M.short(e.owner) + (e.owner.coll === 'Domains' ? ' (Gruppen-Domäne)' : '')))
      : h('span', { class: 'small prop-err' }, typeof e.obj.parent === 'string' ? `⚠ ${AE.diagram.refLabel(e.obj.parent)}` : '⚠ fehlt (Pflicht)');
    const sel = h('select', { class: 'inp sel', 'data-f': 'move', onchange: ev => { const t = ev.target.value; ev.target.value = ''; if (t) AE.app.moveAttribute(e.key, t); } },
      h('option', { value: '' }, 'Umhängen nach …'),
      ents.map(x => h('option', { value: x.key }, `${M.short(x)}  (${x.id})`)));
    return h('div', { class: 'mv' }, cur, sel);
  }

  function domainSelect(e) {
    const opts = M.list('Domains').filter(d => d.id && !d.duplicate && d.obj.domainType !== 'Group' || (d.id && d === e.dom)).sort(M.sortByName)
      .map(d => ({ value: M.refOf('Domains', d.id), label: `${M.short(d)} · ${d.obj.domainType || '?'}  (${d.id})` }));
    const grp = M.list('Domains').filter(d => d.id && !d.duplicate && d.obj.domainType === 'Group' && d !== e.dom).sort(M.sortByName)
      .map(d => ({ value: M.refOf('Domains', d.id), label: `${M.short(d)} · Group  (${d.id})` }));
    return refSelect(e, 'domain', opts.concat(grp), M.list('Domains').length ? '– keine –' : '– keine (Modell hat keine Domänen) –');
  }
  function domainSummary(d) {
    const o = d.obj;
    const bits = [o.domainType || '?'];
    for (const p of ['minValue', 'maxValue', 'totalDigits', 'fractDigits', 'minLength', 'maxLength', 'granularity']) if (o[p] !== undefined) bits.push(`${p} ${o[p]}`);
    if (o.unit) bits.push(typeof o.unit === 'string' ? o.unit : o.unit.symbol);
    if (Array.isArray(o.values)) bits.push(`${o.values.length} Werte`);
    return bits.join(' · ') + ' (Domänen bearbeitet der Domains-Editor)';
  }
  /** domain aus einem anderen Modell (nur nach „Verweise auflösen …“) */
  const externalDomain = e => F.externalPick(e, 'domain', { coll: 'Domains', collLabel: 'Domänen', summary: 'Domäne aus anderem Modell …', id: 'attribute.domain',
      itemLabel: x => (x.name || x.elementId) + (x.domainType ? ' · ' + x.domainType : ''), compare: (a, b) => AE.config.collator.compare(a, b) });

  /** defaultValue: Text oder JSON (Zahl, true/false, [..], {..}); null ist laut Schema nicht erlaubt */
  function defaultInput(e) {
    const v = e.obj.defaultValue;
    return h('input', { class: 'inp', 'data-f': 'defaultValue', value: v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v),
      title: 'Zahl, true/false, [..] oder {..} werden als JSON gelesen, sonst Text',
      onchange: ev => {
        const t = ev.target.value;
        if (!t.trim()) { M.setProp(e.key, 'defaultValue', undefined); return; }
        let val = t;
        if (/^\s*([-\d[{]|true\s*$|false\s*$)/.test(t)) { try { val = JSON.parse(t); } catch (x) { val = t; } }
        if (val === null) val = t;
        M.setProp(e.key, 'defaultValue', val);
      } });
  }

  /** calculated: formulae, description, elements (lokale Verweise auf Attribute, Entitäten, Beziehungen) */
  function calcEditor(e) {
    const c = e.obj.calculated;
    if (!c || typeof c !== 'object') {
      return h('div', null, h('span', { class: 'small muted' }, 'Nicht berechnet. '),
        h('button', { class: 'btn btn-g btn-s', onclick: () => M.update(e.key, (o, ins) => ins(o, 'calculated', { formulae: '' })) }, '+ Berechnung'));
    }
    const setC = (p, v) => M.update(e.key, (o, ins) => { if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete o.calculated[p]; else if (p in o.calculated) o.calculated[p] = v; else ins(o.calculated, p, v); });
    const els = Array.isArray(c.elements) ? c.elements : [];
    const box = h('div', { class: 'props' });
    box.append(F.fld('formulae', h('input', { class: 'inp', 'data-f': 'calc-f', spellcheck: 'false', value: c.formulae || '', placeholder: 'z. B. Nettopreis * (1 + MwSt)', onchange: ev => setC('formulae', ev.target.value) })));
    box.append(F.fld('description', F.textarea('calc-d', typeof c.description === 'string' ? c.description : '', v => setC('description', v))));
    const list = h('div', { class: 'props' });
    els.forEach((r, i) => list.append(h('div', { class: 'ro-ref' },
      (() => { const t = M.resolve(r); return t ? link(t) : h('span', { class: 'small prop-err' }, '⚠ ' + r); })(),
      h('span', { class: 'grow' }),
      h('button', { class: 'ibtn', title: 'entfernen', onclick: () => setC('elements', els.filter((_, j) => j !== i)) }, '×'))));
    const present = new Set(els);
    const add = h('select', { class: 'inp sel', 'data-f': 'calc-add', onchange: ev => { if (ev.target.value) setC('elements', els.concat(ev.target.value)); } },
      h('option', { value: '' }, '+ Element …'),
      h('optgroup', { label: 'Attribute' }, M.list('Attributes').filter(a => a.id && a !== e && !present.has(M.refOf('Attributes', a.id)))
        .sort((a, b) => AE.config.collator.compare(M.qualified(a), M.qualified(b))).map(a => h('option', { value: M.refOf('Attributes', a.id) }, M.qualified(a)))),
      h('optgroup', { label: 'Entitäten' }, M.list('Entities').filter(x => x.id && !present.has(M.refOf('Entities', x.id))).sort(M.sortByName).map(x => h('option', { value: M.refOf('Entities', x.id) }, M.short(x)))),
      h('optgroup', { label: 'Beziehungen' }, M.list('Relations').filter(r => r.id && !present.has(M.refOf('Relations', r.id))).map(r => h('option', { value: M.refOf('Relations', r.id) }, relLabel(r)))));
    box.append(F.fld('elements', h('div', null, list, add), (attrProps().calculated || {}).description));
    const unknown = Object.keys(c).filter(k => !['formulae', 'description', 'elements'].includes(k));
    if (unknown.length) box.append(h('div', { class: 'fld-hint prop-err' }, 'Weitere Eigenschaften in calculated: ' + unknown.join(', ')));
    box.append(h('button', { class: 'btn btn-g btn-s btn-del sel-add', onclick: () => M.update(e.key, o => { delete o.calculated; }) }, 'Berechnung entfernen'));
    return box;
  }
  function relLabel(r) {
    const ends = [r.obj.fwd, r.obj.bwd].map(en => { const t = en && M.resolve(en.entity); return t ? M.short(t) : '?'; });
    return `${ends[0]} ${(r.obj.fwd && r.obj.fwd.assocText) || '–'} ${ends[1]}  (${r.id})`;
  }

  /* ---------------- Abhängigkeiten ---------------- */
  function depCount(e) {
    const refs = M.referencesTo(e.key);
    return (e.owner ? 1 : 0) + e.keysIn.length + (e.dom ? 1 : 0) + e.calcFrom.length + e.calcBy.length + e.groupKeyOf.length + refs.filter(r => r.prop === 'sourceElement').length;
  }
  function dependencies(e) {
    const box = h('div', { class: 'props deps' });
    const refs = M.referencesTo(e.key);
    if (e.owner && e.owner.coll === 'Entities') {
      const x = e.owner;
      box.append(roRow('Entität', h('span', null, link(x), x.category ? h('span', { class: 'small muted' }, '  ' + M.catPath(x.category).map(c => M.short(c)).join(' › ')) : null)));
      const subs = M.subsAll(x);
      if (subs.length) box.append(roRow('vererbt an', chips(subs)));
      const sups = M.supersAll(x);
      if (sups.length) box.append(roRow('Entität erbt von', chips(sups)));
    } else if (e.owner) box.append(roRow('Gruppe', link(e.owner)));
    box.append(roRow('Schlüssel', e.keysIn.length ? h('div', { class: 'dep-list' }, e.keysIn.map(z => {
      const k = (z.ent.obj.keys || [])[z.k] || {};
      const others = (Array.isArray(k.elements) ? k.elements : []).map(v => M.resolve(v)).filter(t => t && t !== e);
      return h('div', { class: 'small' + (M.keyMayUse(z.ent, e.owner) ? '' : ' prop-err') }, link(z.ent), ` · K${z.k + 1} „${z.name}“`, others.length ? ' mit ' + others.map(t => M.short(t)).join(', ') : ' (allein)');
    })) : h('span', { class: 'small muted' }, '– in keinem Schlüssel –')));
    box.append(roRow('Domäne', e.dom ? h('span', null, link(e.dom), h('span', { class: 'small muted' }, `  ${e.dom.obj.domainType || '?'} · auch von ${e.dom.attrs.length - 1} weiteren Attribut(en) verwendet`))
      : typeof e.obj.domain === 'string' ? h('span', { class: 'small' }, AE.diagram.refLabel(e.obj.domain)) : h('span', { class: 'small muted' }, '– keine –')));
    if (e.calcFrom.length) box.append(roRow('berechnet aus', chips(e.calcFrom, t => t.coll === 'Attributes' ? M.qualified(t) : C[t.coll].single + ' ' + M.short(t))));
    box.append(roRow('Grundlage für', e.calcBy.length ? chips(e.calcBy, t => M.qualified(t)) : h('span', { class: 'small muted' }, '– keine Berechnung verwendet es –')));
    if (e.groupKeyOf.length) box.append(roRow('key von', chips(e.groupKeyOf)));
    const der = refs.filter(r => r.prop === 'sourceElement');
    if (der.length) box.append(roRow('Quellen-Verweise', h('div', { class: 'dep-list' }, der.map(r => h('div', { class: 'small' }, r.from ? link(r.from) : 'Modell', ` (${r.holder.derivationType || 'ohne Typ'})`)))));
    const other = refs.filter(r => r.prop !== 'sourceElement' && !r.path.includes('keys') && !r.path.includes('calculated') && !(r.prop === 'key' && r.path[0] === 'Domains'));
    if (other.length) box.append(roRow('weitere Verweise', h('div', { class: 'dep-list' }, other.map(r => h('div', { class: 'small' }, r.from ? link(r.from) : 'Modell', ' · ' + r.path.slice(2).join('/'))))));
    box.append(h('div', { class: 'fld-hint' }, 'Beim Umhängen werden Schlüssel-Einträge ausserhalb der Ziel-Entität (und ihrer Untertypen) und ein key einer Gruppen-Domäne entfernt – mit Rückfrage. Berechnungen und Quellen-Verweise (sourceRefs) bleiben.'));
    return box;
  }

  /* ---------------- Entität (nur lesen) ---------------- */
  function entityInfo(x) {
    const o = x.obj;
    const wrap = h('div', { class: 'ed' });
    const isGrp = x.coll === 'Domains';
    wrap.append(h('div', { class: 'ed-head' }, h('div', { class: 'ed-name ro' }, M.label(x)),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind kind-' + x.kind }, isGrp ? 'Gruppen-Domäne' : 'Entität'),
        !isGrp && x.category ? h('span', { class: 'crumbs' }, M.catPath(x.category).map(c => M.short(c)).join(' › ')) : null,
        h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, x.id || '–')))));
    if (o.shortDescr) wrap.append(h('p', { class: 'small' }, o.shortDescr));
    if (o.description) wrap.append(h('p', { class: 'small muted' }, o.description));
    const attrs = isGrp ? x.parts : x.attrs;
    wrap.append(F.fld(`Attribute (${attrs.length})`, attrs.length ? h('div', { class: 'dep-list' }, attrs.map(a => h('div', { class: 'small att-line' }, link(a, M.short(a)), h('span', { class: 'muted' }, '  ' + AE.diagram.rowMeta(a, isGrp ? null : x)))))
      : h('span', { class: 'small muted' }, '– keine –')));
    if (!isGrp) {
      for (const [k, label] of Object.entries(FY.inherit.LABELS)) if (x.inh[k].length) wrap.append(F.fld(label, chips(x.inh[k].map(z => z.ent)),
        k.startsWith('open') ? 'Grund: ' + [...new Set(x.inh[k].map(z => z.rel.kindIssue))].join('; ') : undefined));
      for (const s of M.supersAll(x)) wrap.append(F.fld(`geerbt von ${M.short(s)} (${s.attrs.length})`, chips(s.attrs)));
      const keys = Array.isArray(o.keys) ? o.keys : [];
      wrap.append(F.fld(`Schlüssel (${keys.length})`, keys.length ? h('div', { class: 'dep-list' }, keys.map((k, i) => h('div', { class: 'small' }, h('b', null, `K${i + 1} ${(k && k.name) || ''}: `),
        ((k && Array.isArray(k.elements)) ? k.elements : []).map((v, j) => { const t = M.resolve(v); return [j ? ', ' : '', t ? link(t, (t.coll === 'Relations' ? 'Beziehung ' : '') + (t.coll === 'Relations' ? relLabel(t) : M.short(t))) : h('span', { class: 'prop-err' }, '⚠ ' + v)]; }))))
        : h('span', { class: 'small muted' }, '– keine –')));
      wrap.append(F.fld(`Beziehungen (${x.rels.length})`, x.rels.length ? h('div', { class: 'dep-list' }, x.rels.map(r => h('div', { class: 'small' },
        `${AE.layout.mult(r.other)} : ${AE.layout.mult(r.me)}  `, r.me.assocText ? h('i', null, r.me.assocText + ' ') : null, r.otherEnt ? link(r.otherEnt) : '⚠',
        r.rel.kind ? h('span', { class: 'muted' }, ` (${kindText(r)})`) : null)))
        : h('span', { class: 'small muted' }, '– keine –')));
    } else {
      wrap.append(F.fld('key', typeof o.key === 'string' ? h('span', { class: 'small' }, AE.diagram.refLabel(o.key)) : h('span', { class: 'small muted' }, '– keiner –')));
    }
    wrap.append(h('p', { class: 'small muted' }, `${isGrp ? 'Domänen' : 'Entitäten'} werden in diesem Editor nicht bearbeitet. Ein Attribut anklicken, um es zu bearbeiten oder umzuhängen.`));
    wrap.append(h('div', { class: 'ed-foot' }, h('button', { class: 'btn btn-p btn-s', onclick: () => AE.app.createAttribute(x.key) }, '+ Attribut hier')));
    return wrap;
  }

  /* ---------------- ohne Auswahl: Datei ---------------- */
  function modelInfo() {
    const d = M.state.doc;
    const wrap = h('div', { class: 'ed' });
    wrap.append(h('div', { class: 'ed-head' }, h('div', { class: 'ed-name ro' }, d.name || '(ohne Namen)'),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, 'Modell'), h('span', { class: 'small muted' }, 'nichts ausgewählt'), h('span', { class: 'ed-id' }, d.modelType || '⚠ ohne modelType'))));
    const n = c => Array.isArray(d[c]) ? d[c].length : '–';
    const loose = M.list('Attributes').filter(a => !a.owner).length;
    wrap.append(h('div', { class: 'props' },
      roRow('Datei', M.state.fileName || '(neu)'), roRow('$id', d.$id || '–'), roRow('elementId', d.elementId || '–'), roRow('Version', d.version || '–'),
      roRow('Attribute', `${n('Attributes')}` + (loose ? ` (${loose} ohne Entität)` : '')), roRow('Entitäten', `${n('Entities')}`),
      roRow('unverändert', ['Domains', 'Categories', 'Relations', 'Diagrams'].map(c => `${c} ${n(c)}`).join(' · '))));
    wrap.append(h('p', { class: 'small muted' }, 'Dieser Editor bearbeitet die Attribute. Entitäten, Domänen, Beziehungen und Diagramme werden nur gelesen; beim Speichern bleibt alles andere unverändert (Reihenfolge und Werte). Ausnahmen, jeweils mit Rückfrage: Verweise beim Umbenennen nachziehen, entitätsgebundene Verweise beim Umhängen bzw. Löschen entfernen.'));
    const folder = F.folderSection();
    if (folder) wrap.append(folder);
    wrap.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Legende')), legend()));
    return wrap;
  }

  function legend() {
    const sw = (style, txt) => h('div', { class: 'lg-row' }, h('span', { class: 'lg-sw', style }), txt);
    return h('div', { class: 'legend' },
      sw({ border: '1px solid #1C1B1A', background: 'linear-gradient(180deg, #CECECC 0 5px, #fff 5px)' }, 'Entität mit Attributzeilen; Balken = Farbe der Kategorie'),
      sw({ border: '1px solid #1C1B1A', background: 'linear-gradient(180deg, #C0504D 0 5px, #fff 5px)' }, 'Gruppen-Domäne mit ihren Teil-Attributen'),
      h('div', { class: 'lg-row' }, h('span', { class: 'lg-sw lg-txt' }, '* D H T R V'), Object.values(AE.config.flags).map(v => `${v[0]} ${v[1].replace(/ \(.*\)$/, '')}`).join(', ')),
      h('div', { class: 'lg-row' }, h('span', { class: 'lg-sw lg-txt' }, 'K1 ƒ'), 'Teil von Schlüssel 1 der Entität; berechnet (calculated)'),
      sw({ height: 0, borderTop: '2px solid #5f5e5b' }, 'Subtyp: Spitze zeigt auf den Supertyp'),
      sw({ height: 0, borderTop: '2px dashed #5f5e5b' }, 'Rolle: Spitze zeigt auf die Entität, deren Rolle sie ist'),
      sw({ height: 0, borderTop: '2px dotted #5f5e5b' }, 'erbt (inherits), aber weder Subtyp noch Rolle'),
      sw({ height: 0, borderTop: '1px solid #1C1B1A' }, 'Beziehung: Multiplizität am jeweiligen Ende (0..1, 1, 0..M, 1..M), assocText'),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, 'Reihenfolge der Attribute: displaySeq, sonst wie in der Datei. Das Diagramm wird bei jedem Laden aus der Datei erzeugt und nicht gespeichert.'));
  }

  return { mount, render };
})();
