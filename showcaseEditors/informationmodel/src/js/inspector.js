/*
 * inspector.js – rechte Spalte.
 *   Entität gewählt     Name, ID, Kategorie, Subtyp/Supertyp/Rolle (Information aus den Beziehungen), Diagramm (zeigen, in Ausschnitt aufnehmen/entfernen,
 *                       Grösse zurücksetzen), Kurzbeschreibung, Beschreibung, Synonyme, Beispiele; Attribute direkt in
 *                       Zeilen (Pflicht, Name, Schlüssel, Domäne, aufklappbar: Details); geerbte Attribute; Schlüssel
 *                       (Attribute und funktionale Beziehungen); Beziehungen in beiden Leserichtungen; Bögen;
 *                       Version, Status, Tags, Notizen, Quellen, zusätzliche Eigenschaften; Befunde; Löschen.
 *   Beziehung gewählt   Vorschau, Enden (umhängen), beide Leserichtungen, Vererbung, Darstellung im Diagramm
 *                       (gerade/rechtwinklig, Andockpunkte/Knicke/Verben zurücksetzen), Beschreibung, Beispiele …
 *   nichts              Modell-Eigenschaften, gezeigtes Diagramm, Zahlen, Legende.
 * Eigenschaften, die das Schema nicht kennt, werden angezeigt (nur löschbar) und nie stillschweigend entfernt.
 * Gemeinsame Teile (Felder, sourceRefs, examples, additionalProps …): common/js/forms.js.
 */
window.IM = window.IM || {};

IM.inspector = (function () {
  const M = IM.model, DG = IM.dg;
  const CFG = IM.config;
  const { h, s, clear } = FY.util;
  const F = FY.forms.create({
    model: M, rerender: () => render(), select: k => IM.app.pick(k),
    schemas: () => IM.schemas, extrefs: () => IM.ext, collections: CFG.collections, findings: () => IM.app.findings()
  });
  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', 'sourceRefs', 'additionalProps'];
  const SR = FY.docmodel.SOURCE_REFS;
  let root;

  const mount = el => { root = el; };

  function render() {
    if (!root) return;
    F.keepFocus(root, () => {
      clear(root);
      const e = IM.app.selected() && M.entry(IM.app.selected());
      let body;
      if (!M.state.doc) body = h('div', { class: 'insp-empty' }, h('h3', null, 'Kein Modell'), h('p', { class: 'small' }, 'Datei öffnen, neues Modell anlegen oder das Beispiel laden.'), legend());
      else if (e && e.coll === 'Entities') body = entityForm(e);
      else if (e && e.coll === 'Relations') body = relationForm(e);
      else body = modelForm();
      // schreibgeschützt: alle Felder gesperrt (fieldset disabled)
      root.append(IM.app.readOnly ? h('fieldset', { class: 'ro-fs', disabled: true }, body) : body);
    });
  }

  /* ---------------- Bausteine ---------------- */
  const link = (t, text) => h('button', { class: 'ent-ref', type: 'button', onclick: () => IM.app.pick(t.key) }, text || M.short(t));
  const fld = F.fld, section = F.section;
  const setEnd = (r, side, prop, value) => M.update(r.key, o => {
    const en = o[side];
    if (value === undefined) delete en[prop];
    else M.insertOrdered(en, prop, value, CFG.endOrder);
  });
  /** eigener Schluss ohne Beschreibung (die steht oben): Version, Status, Tags, Notizen, Quellen, additionalProps, Unbekanntes */
  function tail(e, wrap, known, opt) {
    const o = e.obj, p = opt || {};
    if (p.meta !== false) wrap.append(h('div', { class: 'ed-grid2' }, fld('Version', F.input(e.key, 'version', typeof o.version === 'string' ? o.version : undefined)), fld('Status', F.statusSelect(e.key, o.status))));
    wrap.append(fld('Tags', F.tagInput(e.key, 'tags', o.tags)));
    wrap.append(section('notes', 'Notizen', (o.notes || []).length, F.notesEditor(e.key, o.notes)));
    if (p.sourceRefs !== false) wrap.append(section(SR, 'Quellen (sourceRefs)', (Array.isArray(o[SR]) ? o[SR] : []).length, F.sourceRefsEditor(e)));
    wrap.append(section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(o.additionalProps), F.additionalPropsEditor(e.key, o.additionalProps)));
    const unknown = Object.keys(o).filter(k => !known.has(k) && !k.startsWith('$'));
    if (unknown.length) wrap.append(section('unknown', 'Weitere Eigenschaften', unknown.length, F.unknownEditor(e.key, o, unknown), true));
  }
  const textarea = (key, prop, val, ph) => { const t = F.textarea(prop, val, v => M.setProp(key, prop, v)); if (ph) t.placeholder = ph; return t; };

  /* ---------------- Entität ---------------- */
  function entityForm(x) {
    const o = x.obj;
    const known = new Set([...META, 'category', 'shortDescr', 'synonyms', 'examples', 'keys']);
    const wrap = h('div', { class: 'ed' });
    wrap.append(h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'name', value: o.name || '', placeholder: 'Name der Entität', onchange: ev => M.setProp(x.key, 'name', ev.target.value.trim() || undefined) }),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind kind-ent' }, 'Entität'),
        x.category ? h('span', { class: 'chip', style: { background: IM.diagram.tint(M.catColor(x.category), 0.35) } }, M.short(x.category)) : null,
        h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, x.id || '–')))));
    wrap.append(F.idField(x, 'Änderung zieht alle lokalen Verweise nach (Attribute, Beziehungen, Diagramme, Schlüssel).'));
    wrap.append(fld('Kategorie', categorySelect(x)));
    const inhInfo = inheritInfo(x);
    if (inhInfo) wrap.append(inhInfo);
    wrap.append(diagramRow(x));
    wrap.append(fld('Beschreibung', textarea(x.key, 'description', o.description, 'Was ist das? Wann gehört etwas dazu, wann nicht?')));
    wrap.append(fld('Kurzbeschreibung (shortDescr)', F.input(x.key, 'shortDescr', o.shortDescr, { placeholder: 'ein Satz, z. B. für Tooltips und Listen' })));
    wrap.append(fld('Synonyme', F.tagInput(x.key, 'synonyms', o.synonyms)));
    wrap.append(section('ent-examples', 'Beispiele', (o.examples || []).length, F.examplesEditor(x), true));
    wrap.append(section('attrs', 'Attribute', x.attrs.length, attributesEditor(x), true));
    const inh = M.inherited(x).filter(z => z.attrs.length);
    if (inh.length) wrap.append(section('inherited', 'Geerbte Attribute', inh.reduce((n, z) => n + z.attrs.length, 0), h('div', null, inh.map(z => h('div', { class: 'inh' },
      h('span', { class: 'small muted' }, 'von '), link(z.from), h('span', { class: 'small' }, ': ' + z.attrs.map(a => (x.keyAttrs.has(a) ? '#' : a.obj.mandatory === true ? '*' : '') + M.short(a)).join(', ')))))));
    wrap.append(section('keys', 'Schlüssel', (o.keys || []).length, keysEditor(x), true));
    wrap.append(section('rels', 'Beziehungen', x.rels.length, relationsEditor(x), true));
    const arcs = M.arcsAt(x);
    wrap.append(section('arcs', 'Bögen (exklusives Oder)', arcs.length, arcsEditor(x, arcs), arcs.length > 0));
    tail(x, wrap, known);
    wrap.append(...[F.incomingSection(x), F.findingsSection(x)].filter(Boolean));
    wrap.append(h('div', { class: 'ed-foot' },
      h('button', { class: 'btn btn-g btn-s', onclick: () => IM.app.newDiagram('around', x.key) }, 'Ausschnitt um diese Entität'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => IM.app.removeElement(x.key) }, 'Entität löschen')));
    return wrap;
  }

  /** Subtyp, Supertyp, Rolle: reine Information, abgeleitet aus den Beziehungen. Name wählt die Entität, → die Beziehung. */
  function inheritInfo(x) {
    const rows = Object.entries(CFG.inheritLabels).filter(([k]) => x.inh[k].length);
    if (!rows.length) return null;
    return h('div', { class: 'inh-info', 'data-f': 'inherit-info' }, rows.map(([k, label]) => h('div', { class: 'fld inh-row' + (k.startsWith('open') ? ' inh-open' : ''), 'data-kind': k },
      h('span', { class: 'lbl' }, label),
      h('div', { class: 'chips' }, x.inh[k].map(z => h('span', { class: 'inh-chip' }, F.chips([z.ent], 'chip-sub', M.short),
        h('button', { class: 'ibtn', type: 'button', title: 'Beziehung wählen' + (k.startsWith('open') ? ' – ' + M.inheritIssue(z.rel) : ''), onclick: () => IM.app.select(z.rel.key, { center: true }) }, '→')))))));
  }
  function categorySelect(x) {
    const opts = M.entityCats().filter(c => c.id).sort(M.sortByName).map(c => ({ value: M.ref(c), label: M.short(c) }));
    return F.refSelect(x, 'category', opts, opts.length ? '– keine –' : '– keine Kategorien –', v => IM.diagram.refLabel(v));
  }
  function diagramRow(x) {
    const dia = IM.app.diagram();
    if (!dia) return null;
    const inDia = DG.inDiagram(dia.obj, x);
    const node = DG.nodeMap(dia.obj).get(x.key);
    return h('div', { class: 'dia-row' },
      h('span', { class: 'small muted' }, `Diagramm „${M.short(dia)}“: `),
      inDia ? h('button', { class: 'btn btn-g btn-s', onclick: () => IM.diagram.centerOn(x.key) }, 'zeigen') : h('span', { class: 'small' }, 'nicht enthalten '),
      dia.obj.scope === 'selection' ? (inDia
        ? h('button', { class: 'btn btn-g btn-s', onclick: () => IM.app.removeFromDiagram(x.key) }, 'aus Ausschnitt entfernen')
        : h('button', { class: 'btn btn-p btn-s', onclick: () => IM.app.addToDiagram(x.key) }, 'in Ausschnitt aufnehmen')) : null,
      node && node.setSize ? h('button', { class: 'btn btn-g btn-s', onclick: () => IM.app.resetSize(x.key) }, 'Grösse zurücksetzen') : null);
  }

  /* ---------------- Attribute ---------------- */
  function attributesEditor(x) {
    const box = h('div', { class: 'attrs' });
    const open = IM.app.openAttribute();
    box.append(h('div', { class: 'attr-head' }, h('span', { title: 'Pflicht' }, '*'), h('span', null, 'Name'), h('span', { title: 'Schlüssel' }, '#'), h('span', null, 'Domäne'), h('span'), h('span')));
    for (const a of x.attrs) {
      const o = a.obj, isOpen = open === a.key;
      const key = x.keyAttrs.has(a);
      box.append(h('div', { class: 'attr' + (isOpen ? ' is-open' : '') },
        h('div', { class: 'attr-line' },
          h('button', { class: 'attr-m', type: 'button', title: o.mandatory === true ? 'Pflicht – klicken: optional' : 'optional – klicken: Pflicht', onclick: () => M.setProp(a.key, 'mandatory', o.mandatory !== true) }, o.mandatory === true ? '*' : 'o'),
          h('input', { class: 'inp attr-n', 'data-f': 'an-' + a.key, value: o.name || '', placeholder: 'Attributname', onchange: ev => M.setProp(a.key, 'name', ev.target.value.trim() || undefined) }),
          h('span', { class: 'attr-k', title: key ? 'Teil eines Schlüssels' : '' }, key ? '#' : ''),
          domainSelect(a),
          h('button', { class: 'ibtn attr-tg', type: 'button', title: isOpen ? 'zuklappen' : 'Details', onclick: () => { IM.app.setOpenAttr(isOpen ? null : a.key); render(); } }, isOpen ? '▾' : '▸'),
          h('button', { class: 'ibtn', type: 'button', title: 'Attribut löschen', onclick: () => IM.app.removeElement(a.key) }, '×')),
        isOpen ? attrDetails(a) : null));
    }
    if (!x.attrs.length) box.append(h('p', { class: 'small muted' }, 'Noch keine Attribute.'));
    box.append(h('button', { class: 'btn btn-g btn-s sel-add', onclick: () => { const k = M.createAttribute(x.key); IM.app.setOpenAttr(k); render(); setTimeout(() => { const n = root.querySelector(`[data-f="an-${CSS.escape(k)}"]`); if (n) { n.focus(); n.select(); } }, 30); } }, '+ Attribut'));
    return box;
  }
  function domainSelect(a) {
    const opts = M.list('Domains').filter(d => d.id && !d.duplicate).sort(M.sortByName).map(d => ({ value: M.ref(d), label: `${M.short(d)}${d.obj.domainType ? ' · ' + d.obj.domainType : ''}` }));
    const sel = F.refSelect(a, 'domain', opts, '– ohne –', v => IM.diagram.refLabel(v));
    sel.classList.add('attr-d');
    sel.setAttribute('data-f', 'ad-' + a.key);
    return sel;
  }
  function attrDetails(a) {
    const o = a.obj;
    const flags = h('div', { class: 'flags' });
    for (const [p, [abbr, label]] of Object.entries(CFG.flags)) {
      if (p === 'mandatory') continue;
      flags.append(h('label', { class: 'flag' }, h('input', { type: 'checkbox', 'data-f': `fl-${p}-${a.key}`, checked: o[p] === true,
        onchange: ev => { if (ev.target.checked) M.setProp(a.key, p, true); else M.update(a.key, ob => { delete ob[p]; }); } }), h('span', { class: 'flag-a' }, abbr), label));
    }
    const seq = h('input', { class: 'inp', 'data-f': 'seq-' + a.key, inputmode: 'numeric', value: o.displaySeq === undefined ? '' : String(o.displaySeq), placeholder: 'Reihenfolge',
      onchange: ev => { const t = ev.target.value.trim(); const n = Number(t); if (!t) M.setProp(a.key, 'displaySeq', undefined); else if (Number.isInteger(n) && n >= 0) M.setProp(a.key, 'displaySeq', n); else ev.target.classList.add('is-bad'); } });
    return h('div', { class: 'attr-more' },
      fld('Kurzbeschreibung', F.input(a.key, 'shortDescr', o.shortDescr)),
      fld('Beschreibung', F.textarea('ades-' + a.key, o.description, v => M.setProp(a.key, 'description', v))),
      fld('Merkmale', flags),
      h('div', { class: 'ed-grid2' }, fld('displaySeq', seq), fld('elementId', h('span', { class: 'small' }, a.id || '–'))),
      fld('Beispielwerte', F.examplesEditor(a)),
      h('div', { class: 'fld-hint' }, 'Berechnung, Default, Quellen und alle weiteren Attribut-Eigenschaften bearbeitet der Attribute-Editor; sie bleiben hier unverändert erhalten.'));
  }

  /* ---------------- Schlüssel ---------------- */
  function keysEditor(x) {
    const keys = Array.isArray(x.obj.keys) ? x.obj.keys : [];
    const box = h('div', { class: 'keys' });
    const own = [...x.attrs, ...M.inherited(x).flatMap(z => z.attrs)];
    const functional = M.plainRels(x).filter(z => z.other.cardinality !== 'M');
    keys.forEach((k, ki) => {
      if (!k || typeof k !== 'object') return;
      const els = Array.isArray(k.elements) ? k.elements : [];
      const setEls = v => M.update(x.key, o => { o.keys[ki].elements = v; });
      const parts = h('div', { class: 'key-parts' }, els.map((v, i) => {
        const t = M.resolve(v);
        const label = t ? (t.coll === 'Attributes' ? M.short(t) : `→ ${t.coll === 'Relations' ? relOther(t, x) : M.short(t)}`) : '⚠ ' + v;
        return h('span', { class: 'chip' }, label, h('button', { class: 'tag-x', type: 'button', title: 'entfernen', onclick: () => setEls(els.filter((_, j) => j !== i)) }, '×'));
      }));
      const present = new Set(els);
      const addSel = h('select', { class: 'inp sel sel-mini', 'data-f': 'kadd-' + ki, onchange: ev => { if (ev.target.value) setEls(els.concat(ev.target.value)); } },
        h('option', { value: '' }, '+ Element …'),
        h('optgroup', { label: 'Attribute' }, own.filter(a => a.id && !present.has(M.ref(a))).map(a => h('option', { value: M.ref(a) }, a.owner === x ? M.short(a) : M.qualified(a)))),
        functional.length ? h('optgroup', { label: 'Beziehungen (funktional)' }, functional.filter(z => z.rel.id && !present.has(M.ref(z.rel))).map(z => h('option', { value: M.ref(z.rel) }, `${z.me.assocText || '…'} ${z.otherEnt ? M.short(z.otherEnt) : '?'}`))) : null);
      parts.append(addSel);
      box.append(h('div', { class: 'key' },
        h('input', { class: 'inp key-l', 'data-f': 'kn-' + ki, value: k.name || '', placeholder: `Schlüssel ${ki + 1}`, onchange: ev => M.update(x.key, o => { const v = ev.target.value.trim(); if (v) o.keys[ki].name = v; else delete o.keys[ki].name; }) }),
        parts,
        h('button', { class: 'ibtn', type: 'button', title: 'Schlüssel löschen', onclick: () => M.update(x.key, o => { o.keys.splice(ki, 1); if (!o.keys.length) delete o.keys; }) }, '×')));
    });
    box.append(h('button', { class: 'btn btn-g btn-s sel-add', onclick: () => M.update(x.key, (o, ins) => {
      const k = { name: `${x.id || 'key'}-key${keys.length ? keys.length + 1 : ''}`, elements: [] };
      if (Array.isArray(o.keys)) o.keys.push(k); else ins(o, 'keys', [k]);
    }) }, '+ Schlüssel'));
    box.append(h('div', { class: 'fld-hint' }, 'Attribute (eigene und geerbte) und funktionale Beziehungen (höchstens ein Gegenüber), deren Werte zusammen eindeutig sind.'));
    return box;
  }
  const relOther = (r, x) => { const o = r.a === x ? r.b : r.a; return o ? M.short(o) : '?'; };

  /* ---------------- Beziehungen ---------------- */
  /** Eine Leserichtung: „<dieses Ende> <Verb> <Quantor> <anderes Ende>“ */
  function sentence(r, side, focusKey) {
    const me = M.end(r, side), other = M.end(r, M.otherSide(side));
    const subj = M.endEnt(r, side), obj = M.endEnt(r, M.otherSide(side));
    const verb = typeof me.assocText === 'string' ? me.assocText : '';
    const q = M.quant(me, other);
    return h('div', { class: 'sent' },
      subj ? link(subj) : h('span', { class: 'prop-err small' }, '?'),
      h('input', { class: 'verb' + (verb.trim() ? '' : ' verb-empty'), 'data-f': `v-${r.key}-${side}${focusKey || ''}`, value: verb, placeholder: 'Verb', size: Math.max(5, verb.length + 1),
        oninput: ev => { ev.target.size = Math.max(5, ev.target.value.length + 1); },
        onchange: ev => setEnd(r, side, 'assocText', ev.target.value.trim() || null) }),
      h('select', { class: 'q', 'data-f': `q-${r.key}-${side}${focusKey || ''}`, onchange: ev => {
        const p = M.quantParse(ev.target.value);
        M.update(r.key, o => {
          M.insertOrdered(o[side], 'mandatory', p.mandatory, CFG.endOrder);
          M.insertOrdered(o[M.otherSide(side)], 'cardinality', p.many ? 'M' : '1', CFG.endOrder);
        });
      } }, Object.entries(CFG.quants).map(([k, l]) => h('option', { value: k, selected: k === q }, l))),
      obj ? link(obj) : h('span', { class: 'prop-err small' }, '?'));
  }
  function relationsEditor(x) {
    const box = h('div', null);
    const open = IM.app.openFindings();
    // Vererbungen gehören dazu (mit Kennzeichen), nach den übrigen Beziehungen
    for (const z of [...M.plainRels(x), ...x.rels.filter(y => y.rel.sub)]) {
      const r = z.rel;
      const first = z.side, second = M.otherSide(first);
      // rekursive Beziehung erscheint zweimal in x.rels – nur einmal zeigen
      if (r.a === r.b && first === 'bwd') continue;
      box.append(h('div', { class: 'relc' + (IM.app.selected() === r.key ? ' is-sel' : '') },
        h('div', { class: 'relc-s' },
          r.kind ? h('div', { class: 'small muted' }, CFG.inheritLabels[{ sub: ['subOf', 'superOf'], role: ['roleOf', 'hasRoles'], open: ['openOf', 'openSubs'] }[r.kind][first === r.subSide ? 0 : 1]]) : null,
          sentence(r, first, '-c'), sentence(r, second, '-c')),
        h('div', { class: 'relc-a' }, P.mark(r, open),
          h('button', { class: 'ibtn', type: 'button', title: 'Beziehung wählen (Darstellung, Beschreibung …)', onclick: () => IM.app.select(r.key, { center: true }) }, '→'),
          h('button', { class: 'ibtn', type: 'button', title: 'Beziehung löschen', onclick: () => IM.app.removeElement(r.key) }, '×'))));
    }
    if (!x.rels.length) box.append(h('p', { class: 'small muted' }, 'Keine Beziehungen. Im Diagramm das ■ am Kasten auf eine andere Entität ziehen.'));
    const add = h('select', { class: 'inp sel sel-add', 'data-f': 'rel-add', onchange: ev => { if (ev.target.value) IM.app.createRelation(x.key, ev.target.value); } },
      h('option', { value: '' }, '+ Beziehung zu …'),
      M.list('Entities').filter(y => y.id).sort(M.sortByName).map(y => h('option', { value: y.key }, M.short(y) + (y === x ? ' (rekursiv)' : ''))));
    box.append(add);
    return box;
  }
  const P = FY.sidepanel;

  /* ---------------- Bögen ---------------- */
  function arcsEditor(x, arcs) {
    const box = h('div', null);
    const endLabel = z => { const me = M.end(z.rel, z.side); const ot = M.endEnt(z.rel, M.otherSide(z.side)); return `${me.assocText || '…'} ${ot ? M.short(ot) : '?'}`; };
    // frei = in keinem Bogen; Vererbungen gehören dazu, ausser die Hauptgruppe (inboxArc = Kasten im Kasten)
    const free = x.rels.filter(z => z.me.inboxArc !== true && !Number.isInteger(z.me.arcNumber));
    for (const arc of arcs) {
      box.append(h('div', { class: 'arc-row' }, h('span', { class: 'arc-no' }, String(arc.no)),
        h('span', { class: 'arc-rels' }, arc.ends.map(endLabel).join(' · oder · ')),
        h('button', { class: 'ibtn', type: 'button', title: `Ganzen Bogen auflösen (arcNumber an allen ${arc.ends.length} Enden entfernen)`, onclick: () => M.mutate(() => { for (const z of arc.ends) { const en = z.rel.obj[z.side]; delete en.arcNumber; delete en.inboxArc; } }) }, '×')));
      if (free.length) box.append(h('select', { class: 'inp sel', 'data-f': 'arc-add-' + arc.no, onchange: ev => {
        const z = ev.target.value === '' ? null : free[Number(ev.target.value)];
        if (z) M.mutate(() => M.insertOrdered(z.rel.obj[z.side], 'arcNumber', arc.no, CFG.endOrder));
      } }, h('option', { value: '', selected: true }, `+ in Bogen ${arc.no} aufnehmen …`), free.map((z, i) => h('option', { value: String(i) }, endLabel(z)))));
    }
    if (free.length >= 2) {
      const chosen = new Set();
      const btn = h('button', { class: 'btn btn-g btn-s', disabled: true, onclick: () => {
        const no = M.nextArcNo(x);
        M.mutate(() => { for (const z of free) if (chosen.has(z)) M.insertOrdered(z.rel.obj[z.side], 'arcNumber', no, CFG.endOrder); });
      } }, 'Bogen bilden');
      box.append(h('div', { class: 'arc-pick' }, free.map(z => h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: ev => { if (ev.target.checked) chosen.add(z); else chosen.delete(z); btn.disabled = chosen.size < 2; } }), endLabel(z)))), btn);
    }
    box.append(h('div', { class: 'fld-hint' }, 'Ein Bogen fasst Beziehungen zusammen, von denen jede Instanz genau eine hat (arcNumber an den Enden dieser Entität). Die Hauptgruppe der Subtypen (inboxArc) erscheint als Kasten im Kasten.'));
    return box;
  }

  /* ---------------- Beziehung ---------------- */
  function relationForm(r) {
    const o = r.obj;
    const known = new Set(['elementId', 'description', 'fwd', 'bwd', 'tags', 'notes', 'examples', 'additionalProps']);
    const wrap = h('div', { class: 'ed' });
    wrap.append(h('div', { class: 'ed-head' },
      h('span', { class: 'lbl' }, { sub: 'Subtyp', role: 'Rolle', open: 'Vererbung' }[r.kind] || 'Beziehung'),
      h('h2', { class: 'rel-title' }, r.a ? M.short(r.a) : '?', h('span', { class: 'muted' }, ' — '), r.b ? M.short(r.b) : '?'),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind kind-rel' }, 'Beziehung'), h('span', { class: 'ed-id' }, 'ID ', h('span', { class: 'muted' }, r.id || '–')))));
    wrap.append(preview(r));
    wrap.append(F.idField(r, 'Änderung zieht alle lokalen Verweise nach (Schlüssel, Diagramme).'));
    const nested = !!r.sub && r.sub.sup === r.super;
    if (r.kind) {
      const L = CFG.inheritLabels, why = M.inheritIssue(r);
      wrap.append(fld('Vererbung', h('div', { class: 'small', 'data-f': 'rel-kind' }, link(r.sub), ` ${{ sub: L.subOf, role: L.roleOf, open: L.openOf }[r.kind]} `, link(r.super)),
        why ? 'Grund: ' + why : undefined));
    }
    if (nested) wrap.append(h('div', { class: 'fld-hint' }, 'Kasten im Kasten (inboxArc). Anderer Supertyp: Kasten im Diagramm in einen anderen ziehen.'));
    else {
      const ents = M.list('Entities').filter(y => y.id).sort(M.sortByName);
      const endSel = side => {
        const cur = M.endEnt(r, side);
        const sel = h('select', { class: 'inp sel', 'data-f': 'end-' + side, onchange: ev => IM.app.reattach(r.key, side, ev.target.value) },
          ents.map(y => h('option', { value: y.key, selected: y === cur }, M.short(y))));
        if (!cur) sel.prepend(h('option', { value: '', selected: true }, '⚠ ' + (M.end(r, side).entity || 'fehlt')));
        return sel;
      };
      wrap.append(fld('Enden (fwd — bwd)', h('div', { class: 'rel-ends' }, endSel('fwd'), h('span', null, '—'), endSel('bwd')), 'Umhängen geht auch im Diagramm: Linienende ○ auf eine andere Entität ziehen.'));
    }
    wrap.append(section('read', 'Gelesen in beide Richtungen', 2, h('div', { class: 'relc-s rel-big' }, sentence(r, 'fwd'), sentence(r, 'bwd')), true));
    wrap.append(section('ends', 'Enden: weitere Merkmale', 0, h('div', null, ['fwd', 'bwd'].map(side => {
      const en = M.end(r, side), ent = M.endEnt(r, side);
      return h('div', { class: 'end-flags' }, h('span', { class: 'small' }, (ent ? M.short(ent) : '?') + ': '),
        h('label', { class: 'flag' }, h('input', { type: 'checkbox', checked: en.historicised === true, onchange: ev => setEnd(r, side, 'historicised', ev.target.checked ? true : undefined) }), 'historisiert'),
        inheritsFlag(r, side),
        boxFlag(r, side),
        Number.isInteger(en.arcNumber) ? h('span', { class: 'small muted' }, ` Bogen ${en.arcNumber}${en.inboxArc ? ' (inboxArc)' : ''}`) : null);
    })), r.sub || (M.end(r, 'fwd').cardinality === '1' && M.end(r, 'bwd').cardinality === '1')));
    if (!nested) wrap.append(section('look', 'Darstellung im Diagramm', 0, lookEditor(r), true));
    wrap.append(fld('Beschreibung', textarea(r.key, 'description', o.description)));
    wrap.append(section('rel-examples', 'Beispiele', (o.examples || []).length, F.examplesEditor(r), (o.examples || []).length > 0));
    tail(r, wrap, known, { meta: false, sourceRefs: false });
    wrap.append(...[F.incomingSection(r), F.findingsSection(r)].filter(Boolean));
    wrap.append(h('div', { class: 'ed-foot' }, h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-g btn-s btn-del', onclick: () => IM.app.removeElement(r.key) }, r.sub ? 'Vererbung löschen' : 'Beziehung löschen')));
    return wrap;
  }
  /** „erbt“ (inherits) an einem Ende: nur bei 1:1-Beziehungen (oder zum Entfernen an einer bestehenden Vererbung);
   *  nur ein Ende kann erben. Entfernen nimmt inboxArc am Gegenende mit (inboxArc verlangt inherits). */
  function inheritsFlag(r, side) {
    const en = M.end(r, side), ot = M.end(r, M.otherSide(side));
    const oneToOne = en.cardinality === '1' && ot.cardinality === '1';
    if (!oneToOne && en.inherits !== true) return null;
    const ent = M.endEnt(r, side), sup = M.endEnt(r, M.otherSide(side));
    return h('label', { class: 'flag', title: `${ent ? M.short(ent) : '?'} erbt Attribute, Schlüssel und Beziehungen von ${sup ? M.short(sup) : '?'} (Subtyp)` },
      h('input', { type: 'checkbox', checked: en.inherits === true, disabled: ot.inherits === true && en.inherits !== true, onchange: ev => M.update(r.key, o => {
        if (ev.target.checked) M.insertOrdered(o[side], 'inherits', true, CFG.endOrder);
        else { delete o[side].inherits; delete o[M.otherSide(side)].inboxArc; }
      }) }), 'erbt (inherits)');
  }
  /** „im Kasten“ (inboxArc) am Supertyp-Ende eines Subtyps. Aus: Beziehung und Bogen bleiben, gezeichnet wird eine Linie. */
  function boxFlag(r, side) {
    const on = M.end(r, side).inboxArc === true;
    if (!r.sub || !r.super || side === r.subSide || !(on || M.end(r, side).mandatory === true)) return null;
    const elsewhere = !on && r.sub.sup && r.sub.sup !== r.super;
    return h('label', { class: 'flag', title: elsewhere ? `${M.short(r.sub)} steht schon im Kasten von ${M.short(r.sub.sup)}` : 'Subtyp im Diagramm im Kasten des Supertyps zeichnen' },
      h('input', { type: 'checkbox', 'data-f': 'boxed', checked: on, disabled: !!elsewhere, onchange: ev => IM.app.setBoxed(r.key, ev.target.checked) }), 'im Kasten (inboxArc)');
  }
  function lookEditor(r) {
    const dia = IM.app.diagram();
    if (!dia) return h('span', { class: 'small muted' }, 'Kein Diagramm.');
    const rg = IM.diagram.geoms().find(x => x.r === r);
    if (!rg) return h('span', { class: 'small muted' }, `Im Diagramm „${M.short(dia)}“ nicht sichtbar (beide Entitäten müssen enthalten sein).`);
    const lk = rg.look;
    return h('div', null,
      h('div', { class: 'rel-look' },
        h('div', { class: 'seg seg-s' },
          h('button', { class: lk.ortho ? '' : 'on', onclick: () => IM.app.setRouteMode(r.key, false) }, 'Gerade'),
          h('button', { class: lk.ortho ? 'on' : '', onclick: () => IM.app.setRouteMode(r.key, true) }, 'Rechtwinklig')),
        lk.anchorA || lk.anchorB ? h('button', { class: 'btn btn-g btn-s', onclick: () => IM.app.resetEdge(r.key, 'anchors') }, 'Andockpunkte automatisch') : null,
        lk.ortho ? h('button', { class: 'btn btn-g btn-s', onclick: () => IM.app.resetEdge(r.key, 'route') }, 'Knicke neu berechnen') : null,
        lk.labelA || lk.labelB ? h('button', { class: 'btn btn-g btn-s', onclick: () => IM.app.resetEdge(r.key, 'labels') }, 'Verben automatisch') : null),
      h('p', { class: 'fld-hint' }, 'Im Diagramm: Linienende ○ entlang des Rands ziehen (fester Andockpunkt), Verb ziehen, Balken einer rechtwinkligen Linie quer ziehen.'));
  }
  /** kleine Vorschau zweier Kästen mit der Linie (ohne Diagramm-Lage) */
  function preview(r) {
    const C = CFG.diagram, COL = C.colors, G = IM.geom;
    const nm = x => { const t = x ? M.short(x) : '?'; return t.length > 16 ? t.slice(0, 15) + '…' : t; };
    const self = r.a && r.a === r.b;
    const A = { x: 2, y: 34, w: 118, h: 36 }, B = { x: 250, y: 34, w: 118, h: 36 };
    const g = self ? G.curveGeom({ x: 120, y: 44, w: 130, h: 36 }, ...G.loopAnchors(0), 0) : G.lineGeom(A, B, 0);
    const f = M.end(r, 'fwd'), b = M.end(r, 'bwd');
    const box = (bx, t) => [s('rect', { x: bx.x, y: bx.y, width: bx.w, height: bx.h, rx: C.rx, fill: '#fff', stroke: COL.ink }), s('text', { x: bx.x + bx.w / 2, y: bx.y + 23, 'text-anchor': 'middle', class: 'd-name' }, t)];
    return s('svg', { class: 'relprev', viewBox: '0 0 370 100' },
      self ? box({ x: 120, y: 44, w: 130, h: 36 }, nm(r.a)) : [box(A, nm(r.a)), box(B, nm(r.b))],
      s('path', { d: g.halfA, stroke: COL.ink, 'stroke-width': 1.2, fill: 'none', 'stroke-dasharray': f.mandatory === true ? null : '6 4' }),
      s('path', { d: g.halfB, stroke: COL.ink, 'stroke-width': 1.2, fill: 'none', 'stroke-dasharray': b.mandatory === true ? null : '6 4' }),
      f.cardinality === 'M' ? s('path', { d: G.crowPath(g.pa, g.uA), stroke: COL.ink, 'stroke-width': 1.2, fill: 'none' }) : null,
      b.cardinality === 'M' ? s('path', { d: G.crowPath(g.pb, g.uB), stroke: COL.ink, 'stroke-width': 1.2, fill: 'none' }) : null);
  }

  /* ---------------- Modell ---------------- */
  function modelForm() {
    const d = M.state.doc;
    const wrap = h('div', { class: 'ed' });
    const idErr = h('div', { class: 'fld-hint prop-err' });
    wrap.append(h('div', { class: 'ed-head' },
      h('input', { class: 'ed-name', 'data-f': 'm-name', value: d.name || '', placeholder: 'Name des Modells', onchange: ev => M.setProp('#', 'name', ev.target.value.trim() || undefined) }),
      h('div', { class: 'ed-sup' }, h('span', { class: 'kind' }, 'Informationsmodell'), M.state.fileName ? h('span', { class: 'ed-id' }, h('span', { class: 'muted' }, M.state.fileName)) : null)));
    wrap.append(h('div', { class: 'ed-grid2' },
      fld('elementId', h('div', null, h('input', { class: 'inp', 'data-f': 'm-id', value: d.elementId || '', spellcheck: 'false',
        onchange: ev => { const v = ev.target.value.trim(); if (FY.docmodel.ID_RE.test(v)) M.setProp('#', 'elementId', v); else { idErr.textContent = 'ungültige elementId'; ev.target.classList.add('is-bad'); } } }), idErr)),
      fld('$id', h('input', { class: 'inp', 'data-f': 'm-$id', value: d.$id || '', placeholder: 'Dateiname', onchange: ev => M.setProp('#', '$id', ev.target.value.trim() || undefined) }))));
    wrap.append(fld('Miniwelt (description)', textarea('#', 'description', d.description, 'Welche Umgebung beschreibt dieses Modell? Was gehört dazu, was nicht?')));
    wrap.append(h('div', { class: 'ed-grid2' }, fld('Version', F.input('#', 'version', typeof d.version === 'string' ? d.version : undefined)), fld('Status', F.statusSelect('#', d.status))));
    wrap.append(fld('Tags', F.tagInput('#', 'tags', d.tags)));
    const dia = IM.app.diagram();
    if (dia) {
      const types = (() => { try { return IM.schemas['Diagram-schema.json'].allOf[1].properties.diagramType.enum; } catch (x) { return [CFG.diagram.diagramType]; } })();
      wrap.append(section('dia', `Diagramm „${M.short(dia)}“`, 0, h('div', null,
        fld('Name', h('input', { class: 'inp', 'data-f': 'd-name', value: dia.obj.name || '', onchange: ev => M.setProp(dia.key, 'name', ev.target.value.trim() || dia.obj.name) })),
        h('div', { class: 'ed-grid2' },
          fld('Umfang (scope)', h('select', { class: 'inp sel', 'data-f': 'd-scope', onchange: ev => M.setProp(dia.key, 'scope', ev.target.value) },
            h('option', { value: 'all', selected: dia.obj.scope === 'all' }, 'alle Entitäten'), h('option', { value: 'selection', selected: dia.obj.scope !== 'all' }, 'Ausschnitt'))),
          fld('Typ', h('select', { class: 'inp sel', 'data-f': 'd-type', onchange: ev => M.setProp(dia.key, 'diagramType', ev.target.value || undefined) },
            h('option', { value: '' }, '–'), types.map(t => h('option', { value: t, selected: dia.obj.diagramType === t }, t))))),
        fld('Beschreibung', textarea(dia.key, 'description', dia.obj.description)),
        h('div', { class: 'small muted' }, `${(dia.obj.nodes || []).length} Knoten, ${(dia.obj.edges || []).length} Kanten · ID ${dia.id}`)), true));
    }
    const n = c => M.list(c).length;
    wrap.append(section('stats', 'Inhalt', 0, h('div', { class: 'small' },
      h('div', null, `${n('Entities')} Entitäten, ${n('Attributes')} Attribute, ${n('Relations')} Beziehungen (davon ${M.list('Relations').filter(r => r.sub).length} Vererbungen)`),
      h('div', null, `${n('Domains')} Domänen, ${n('Categories')} Kategorien, ${n('Diagrams')} Diagramme`)), true));
    wrap.append(section('legend', 'Legende', 0, legend(), true));
    wrap.append(section('additionalProps', 'Zusätzliche Eigenschaften', F.countProps(d.additionalProps), F.additionalPropsEditor('#', d.additionalProps)));
    wrap.append(F.folderSection() || '');   // null ohne offenen Ordner
    return wrap;
  }

  function legend() {
    const COL = CFG.diagram.colors, G = IM.geom;
    const row = (svg, label) => h('div', { class: 'lg-row' }, s('svg', { viewBox: '0 0 64 24', class: 'lg-svg' }, svg), h('span', null, label));
    return h('div', { class: 'legend' },
      row(s('path', { d: 'M4,12H60', stroke: COL.ink, 'stroke-width': 1.2 }), 'Pflicht – muss (mandatory)'),
      row(s('path', { d: 'M4,12H60', stroke: COL.ink, 'stroke-width': 1.2, 'stroke-dasharray': '6 4' }), 'optional – kann'),
      row(s('g', null, s('path', { d: 'M4,12H60', stroke: COL.ink, 'stroke-width': 1.2 }), s('path', { d: G.crowPath({ x: 60, y: 12 }, { x: -1, y: 0 }), stroke: COL.ink, 'stroke-width': 1.2, fill: 'none' })), 'viele (cardinality M)'),
      row(s('g', null, s('rect', { x: 4, y: 1, width: 56, height: 22, rx: 4, fill: '#fff', stroke: COL.ink }), s('rect', { x: 18, y: 10, width: 28, height: 10, rx: 3, fill: '#fff', stroke: COL.ink })), 'Subtyp im Supertyp'),
      row(s('g', null, s('path', { d: 'M8,4L56,4M8,20L56,20', stroke: COL.ink, 'stroke-width': 1.2 }), s('path', { d: 'M24,4Q16,12 24,20', stroke: COL.ink, 'stroke-width': 1.2, fill: 'none' }),
        s('circle', { cx: 12, cy: 12, r: 5, fill: '#fff', stroke: COL.ink }), s('text', { x: 12, y: 14.5, 'text-anchor': 'middle', class: 'd-arcno' }, '1')), 'Bogen: genau eine der Beziehungen'),
      row(s('text', { x: 4, y: 16, class: 'd-verb' }, 'schrieb ', s('tspan', { class: 'd-arrow' }, '►')), 'Leserichtung des Verbs'),
      h('div', { class: 'lg-attrs' }, h('span', null, h('b', null, '#'), ' Schlüsselattribut'), h('span', null, h('b', null, '*'), ' Pflichtattribut'), h('span', null, h('b', null, 'o'), ' optionales Attribut')));
  }

  return { mount, render };
})();
