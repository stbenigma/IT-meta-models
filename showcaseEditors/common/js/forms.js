/*
 * forms.js – Bausteine für die rechte Spalte (Inspector) aller Showcase-Editoren.
 *
 * Eingaben werden beim Verlassen des Feldes (change) übernommen – ein Undo-Schritt je Feld.
 *
 *   const F = FY.forms.create({ model, rerender, select, schemas, extrefs, collections, findings, candidates })
 *     collections   config.collections des Editors (Beschriftung der Listen in Auswahl und Chips)
 *     findings()    aktuelle Befunde (für F.findingsSection)
 *     candidates(coll, filter) → [{ x, d }]   optional: Elemente einer Liste in Anzeige-Reihenfolge mit Tiefe d
 *
 *   Felder:     F.fld, F.section, F.textarea, F.autosize, F.input, F.tagInput, F.notesEditor, F.statusSelect,
 *               F.idField, F.refSelect, F.examplesEditor, F.additionalPropsEditor, F.unknownEditor
 *   Verweise:   F.sourceRefsEditor (sourceRefs: derivationType als Auswahl aus dem Schema-enum, sourceElement per
 *               Auswahl Modell → Sources, auch aus anderen Modellen des Ordners), F.refList, F.refChip, F.refBadge,
 *               F.pickSources, F.addBox, F.externalPick, F.chips
 *   Abschnitte: F.metaTail (Version … unbekannte Eigenschaften), F.incomingSection, F.findingsSection, F.folderSection
 *   Sonstiges:  F.findingsList, F.keepFocus, F.countProps, F.roRow
 */
window.FY = window.FY || {};

FY.forms = (function () {
  function create(opts) {
    const M = opts.model;
    const { h } = FY.util;
    const folded = {};
    const X = () => opts.extrefs && opts.extrefs();

    function statusValues() {
      try { return opts.schemas()['GeneralStructures-schema.json'].$defs.MetaProperties.properties.status.enum; }
      catch (e) { return ['working', 'commited', 'accepted', 'published']; }
    }

    function fld(label, control, hint, extra) {
      return h('div', { class: 'fld' }, h('span', { class: 'lbl' }, label), control, hint ? h('div', { class: 'fld-hint' }, hint) : null, extra || null);
    }

    /** Aufklappbarer Abschnitt; Zustand bleibt je id erhalten. Standard: zu, wenn leer. */
    function section(id, title, n, body, openByDefault) {
      const isFolded = folded[id] === undefined ? (openByDefault ? false : !n) : folded[id];
      return h('div', { class: 'sec' + (isFolded ? ' is-folded' : '') },
        h('div', { class: 'sec-h' }, h('button', { class: 'sec-tg', onclick: () => { folded[id] = !isFolded; opts.rerender(); } },
          h('span', { class: 'chev' + (isFolded ? '' : ' up') }), h('h3', null, title, h('span', { class: 'sec-n' }, n || '')))),
        isFolded ? null : body);
    }

    function autosize(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
    function textarea(f, value, onCommit) {
      return h('textarea', { class: 'inp ta', 'data-f': f, rows: 2, value: value || '', oninput: ev => autosize(ev.target), onchange: ev => onCommit(ev.target.value) });
    }
    function input(key, prop, value, attrs) {
      return h('input', Object.assign({ class: 'inp', 'data-f': prop, value: value == null ? '' : value, onchange: ev => M.setProp(key, prop, ev.target.value.trim()) }, attrs || {}));
    }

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
        h('button', { class: 'ibtn', title: 'Notiz löschen', onclick: () => M.update(key, o => { o.notes.splice(i, 1); if (!o.notes.length) delete o.notes; }) }, '×'))));
      box.append(h('button', { class: 'btn btn-g btn-s sel-add', onclick: () => M.update(key, (o, ins) => { if (Array.isArray(o.notes)) o.notes.push(''); else ins(o, 'notes', ['']); }) }, '+ Notiz'));
      return box;
    }

    function statusSelect(key, cur) {
      const vals = statusValues();
      const sel = h('select', { class: 'inp sel', 'data-f': 'status', onchange: ev => M.setProp(key, 'status', ev.target.value || undefined) },
        h('option', { value: '' }, '– ohne –'),
        vals.map(s => h('option', { value: s, selected: cur === s }, s)));
      if (cur && !vals.includes(cur)) sel.append(h('option', { value: cur, selected: true }, '⚠ ' + cur));
      return sel;
    }

    /** Kurzbeschreibung eines Verweises: lokal → Name (anklickbar), extern → aufgelöst über den Ordner.
     *  listOk: an dieser Stelle darf der Verweis eine ganze Liste meinen („alle Sources“). */
    function refBadge(ref, listOk) {
      if (!ref) return null;
      const l = X() ? X().listInfo(ref) : null;
      if (l && !listOk) return h('span', { class: 'small prop-err' }, '⚠ ganze Liste – hier nur ein einzelnes Element erlaubt');
      if (l && l.status === 'problem') return h('span', { class: 'small prop-err' }, '⚠ ' + l.problem);
      if (l && l.status === 'nofile') return h('span', { class: 'small prop-err' }, `⚠ ${l.label}: Datei „${l.file}“ nicht im Ordner`);
      if (l) return h('span', { class: 'small ref-all', title: 'Der Verweis meint alle Elemente der Liste, auch künftige' }, l.text + (l.status === 'unscanned' ? ' – Ordner nicht gelesen' : ''));
      const t = M.resolve(ref);
      if (t) return h('button', { class: 'ent-ref small', onclick: () => opts.select(t.key, { center: true, syncTab: true }) }, '→ ' + M.label(t));
      const r = M.parseRef(ref);
      if (r && r.local) return h('span', { class: 'small prop-err' }, '⚠ nicht auflösbar');
      const x = X() ? X().resolve(ref) : { status: 'unscanned' };
      if (x.local) return h('span', { class: 'small prop-err' }, '⚠ nicht auflösbar');
      if (x.status === 'ok') return h('span', { class: 'small ext-ok', title: x.description || '' }, `↗ ${x.type}: ${x.name}` + (x.context ? ' ' + x.context : ''));
      if (x.status === 'unscanned') return h('span', { class: 'small muted' }, 'externer Verweis (Ordner nicht gelesen)');
      if (x.status === 'nofile') return h('span', { class: 'small prop-err' }, `⚠ Datei „${x.file}“ nicht im Ordner`);
      if (x.status === 'missing') return h('span', { class: 'small prop-err' }, `⚠ ${x.coll}/${x.id} fehlt in ${x.model.file}`);
      return h('span', { class: 'small prop-err' }, '⚠ ungültiger Verweis');
    }

    /* ---------------- Quellen-Verweise (MetaProperties.sourceRefs) ---------------- */
    const SR = FY.docmodel.SOURCE_REFS;
    /** derivationType-Werte aus dem Schema (GeneralStructures-schema.json#/$defs/SourceRef, enum) */
    function derivationTypes() {
      try {
        const p = opts.schemas()['GeneralStructures-schema.json'].$defs.SourceRef.properties.derivationType;
        if (Array.isArray(p.enum) && p.enum.length) return p.enum;
      } catch (e) { /* Rückfall unten */ }
      return ['defines', 'restricts', 'explains', 'supplements'];
    }
    /** Auswahlquellen für sourceElement: dieses Modell (alle Listen) und die Sources der anderen Modelle im Ordner */
    function sourceRefSources(e) {
      return pickSources({ extColls: ['Sources'], filter: x => x !== e });
    }

    function sourceRefsEditor(e) {
      const list = Array.isArray(e.obj[SR]) ? e.obj[SR] : [];
      const types = derivationTypes();
      const box = h('div', { class: 'props' });
      box.append(h('div', { class: 'der-row der-head' }, h('span', null, 'derivationType'), h('span', null, 'sourceElement'), h('span')));
      list.forEach((d, i) => {
        if (!d || typeof d !== 'object' || Array.isArray(d)) {
          box.append(h('div', { class: 'der-row' }, h('span', { class: 'small prop-err' }, `Eintrag ${i + 1} ist kein Objekt`), h('code', { class: 'small prop-val' }, JSON.stringify(d)),
            h('button', { class: 'ibtn', title: 'Eintrag löschen', onclick: () => M.update(e.key, o => { o[SR].splice(i, 1); if (!o[SR].length) delete o[SR]; }) }, '×')));
          return;
        }
        const cur = d.derivationType;
        const sel = h('select', { class: 'inp sel', 'data-f': 'dt-' + i, title: 'derivationType (Auswahl gemäss Schema)',
          onchange: ev => M.update(e.key, (o, ins) => { const v = ev.target.value; if (!v) delete o[SR][i].derivationType; else if ('derivationType' in o[SR][i]) o[SR][i].derivationType = v; else ins(o[SR][i], 'derivationType', v); }) },
        h('option', { value: '' }, '– ohne –'),
        types.map(t => h('option', { value: t, selected: cur === t }, t)));
        if (cur !== undefined && !types.includes(cur)) sel.append(h('option', { value: typeof cur === 'string' ? cur : JSON.stringify(cur), selected: true }, '⚠ ' + (typeof cur === 'string' ? cur : JSON.stringify(cur))));
        box.append(h('div', { class: 'der-row' }, sel,
          h('div', { class: 'der-ref' },
            h('input', { class: 'inp', 'data-f': 'ds-' + i, spellcheck: 'false', value: typeof d.sourceElement === 'string' ? d.sourceElement : '', placeholder: '#/Liste/ID oder datei.json#/Sources/ID',
              title: 'Verweis von Hand ändern; neue Verweise unten per Auswahl', onchange: ev => M.update(e.key, o => { o[SR][i].sourceElement = ev.target.value.trim(); }) }),
            refBadge(d.sourceElement) || h('span', { class: 'small prop-err' }, typeof d.sourceElement === 'string' ? '⚠ kein Verweis' : '⚠ sourceElement fehlt (Pflicht)')),
          h('button', { class: 'ibtn', title: 'Verweis löschen', onclick: () => M.update(e.key, o => { o[SR].splice(i, 1); if (!o[SR].length) delete o[SR]; }) }, '×')));
      });
      if (!list.length) box.append(h('span', { class: 'small muted' }, '– keine –'));
      const add = v => M.update(e.key, (o, ins) => {
        const nd = { derivationType: types[0], sourceElement: v };
        if (Array.isArray(o[SR])) o[SR].push(nd); else ins(o, SR, [nd]);
      });
      const picker = FY.picker.create({ id: e.coll + '.' + SR, sources: sourceRefSources(e), present: new Set(list.map(d => d && d.sourceElement)), onPick: add });
      const det = addBox(e, SR, picker, '+ Quelle hinzufügen …');
      if (!(X() && X().loaded())) det.append(h('div', { class: 'small muted pick-hint' }, 'Sources anderer Modelle erscheinen nach „Ordner wählen …“ (Menü) in der Auswahl.'));
      const nv = h('input', { class: 'inp', 'data-f': 'ds-new', spellcheck: 'false', placeholder: 'datei.json#/Sources/ID, Enter' });
      nv.addEventListener('keydown', ev => { if (ev.key === 'Enter' && nv.value.trim()) add(nv.value.trim()); });
      det.append(h('details', { class: 'pick-manual' }, h('summary', null, 'Verweis von Hand eingeben'), nv));
      box.append(det);
      box.append(h('div', { class: 'fld-hint' }, `sourceElement liefert Information für dieses Element („sourceElement ${types.join('/')} Element“). Neuer Eintrag mit derivationType „${types[0]}“.`));
      return box;
    }

    /* ---------------- Verweise per Auswahl (FY.picker) ---------------- */
    const collLabel = coll => (opts.collections && opts.collections[coll] && opts.collections[coll].label) || (X() ? X().typeOf(coll) : coll);
    /** Elemente einer lokalen Liste in Anzeige-Reihenfolge (Tiefe über e.parent bzw. opts.candidates) */
    function candidates(coll, filter) {
      if (opts.candidates) { const r = opts.candidates(coll, filter); if (r) return r; }
      const list = M.list(coll).filter(x => x.id && !x.duplicate && (!filter || filter(x)));
      const out = [], seen = new Set();
      const kids = x => (x.children || []).filter(c => c.coll === coll);
      const visit = (x, d) => { if (seen.has(x) || !list.includes(x)) return; seen.add(x); out.push({ x, d }); kids(x).forEach(c => visit(c, d + 1)); };
      list.filter(x => !x.parent || !list.includes(x.parent)).forEach(x => visit(x, 0));
      list.forEach(x => visit(x, 0));
      return out;
    }
    /**
     * Auswahlquellen für FY.picker: dieses Modell und (nach dem Einlesen des Ordners) die anderen Modelle.
     *   colls     lokale Listen (Standard: alle Listen mit elementId)
     *   extColls  Listen in anderen Modellen (Standard: wie colls; null bei colls = alle Listen)
     *   filter(x) schränkt die lokalen Kandidaten ein
     */
    function pickSources(o) {
      const p = o || {};
      const localColls = p.colls || M.COLLS.filter(c => !(opts.collections && opts.collections[c] && opts.collections[c].noId));
      const local = { file: '', label: 'Dieses Modell', sub: (M.state.doc && M.state.doc.name) || M.state.fileName || '',
        colls: localColls.map(coll => ({ coll, label: collLabel(coll),
          items: candidates(coll, p.filter).map(({ x, d }) => ({ id: x.id, label: M.short ? M.short(x) : M.label(x), sub: x.id, depth: d })) })) };
      const out = [local];
      const extColls = p.extColls !== undefined ? p.extColls : (p.colls || null);
      const Xs = X();
      if (Xs && Xs.loaded()) for (const info of new Set(Xs.state.docs.values())) {
        const cs = [];
        for (const [k, v] of Object.entries(info.doc)) {
          if (!Array.isArray(v) || (extColls && !extColls.includes(k))) continue;
          const items = v.filter(x => x && typeof x === 'object' && x.elementId).map(x => ({ id: x.elementId, label: x.name || x.elementId, sub: x.elementId }));
          if (items.length) cs.push({ coll: k, label: collLabel(k), items });
        }
        if (cs.length || p.wholeModel) out.push({ file: info.name, label: info.modelName, sub: info.name + (info.modelType ? ' · ' + info.modelType : ''), colls: cs });
      }
      return out;
    }

    /** Auswahl auf-/zuklappbar (Zustand je Feld), damit das Formular kurz bleibt */
    const openAdd = {};
    function addBox(e, prop, picker, summary) {
      const k = e.coll + '.' + prop;
      const det = h('details', { class: 'pick-box', open: !!openAdd[k] }, h('summary', { 'data-f': 'add-' + prop }, summary || '+ hinzufügen …'), picker);
      det.addEventListener('toggle', () => { openAdd[k] = det.open; });
      return det;
    }

    /** Chip für einen Verweis: lokal → Name (klickbar), extern → über den Ordner aufgelöst, sonst ⚠ */
    function refChip(v, multiType, onRemove) {
      const t = M.resolve(v);
      let body, bad = false;
      if (t) body = h('button', { class: 'ent-ref', title: v, onclick: () => opts.select(t.key, { center: true, syncTab: true }) },
        multiType ? h('span', { class: 'chip-pre' }, ((opts.collections && opts.collections[t.coll]) || {}).single + ' ') : null, M.short ? M.short(t) : M.label(t));
      else {
        const r = M.parseRef(v);
        const x = r && !r.local && X() ? X().resolve(v) : null;
        if (x && x.status === 'ok') body = h('span', { title: v, class: 'ext-ok' }, '↗ ', h('span', { class: 'chip-pre' }, x.type + ' '), x.name, h('span', { class: 'chip-pre' }, '  ' + x.file));
        else if (x && x.status === 'unscanned') body = h('span', { title: 'Ordner nicht gelesen' }, '↗ ' + v);
        else { body = h('span', { title: 'nicht auflösbar' }, '⚠ ' + v); bad = true; }
      }
      return h('span', { class: 'chip' + (bad ? ' chip-bad' : '') }, body, h('button', { class: 'tag-x', title: 'entfernen', onclick: onRemove }, '×'));
    }

    /**
     * Verweisliste: Chips mit × und darunter die Auswahl (Modell → Elementtyp → Element, je mit Suchfeld).
     * colls: erlaubte Listen; filter(x): weitere Einschränkung (lokal). Leere Liste bleibt als [] erhalten.
     */
    function refList(e, prop, colls, filter) {
      const arr = Array.isArray(e.obj[prop]) ? e.obj[prop] : [];
      const box = h('div', { class: 'reflist' });
      const chipsEl = h('div', { class: 'chips' });
      arr.forEach((v, i) => chipsEl.append(refChip(v, colls.length > 1, () => M.update(e.key, o => { o[prop].splice(i, 1); }))));
      if (!arr.length) chipsEl.append(h('span', { class: 'small muted' }, '– keine –'));
      box.append(chipsEl, addBox(e, prop, FY.picker.create({
        id: e.coll + '.' + prop, sources: pickSources({ colls, filter }), present: new Set(arr),
        onPick: v => M.update(e.key, (o, ins) => { if (Array.isArray(o[prop])) o[prop].push(v); else ins(o, prop, [v]); })
      })));
      return box;
    }

    /** Einzelverweis als Auswahl; unbekannte/externe Werte bleiben als Option erhalten. options: [{value, label}] */
    function refSelect(e, prop, options, emptyLabel, unknownLabel) {
      const cur = e.obj[prop];
      const sel = h('select', { class: 'inp sel', 'data-f': prop, onchange: ev => M.setProp(e.key, prop, ev.target.value || undefined) }, h('option', { value: '' }, emptyLabel));
      for (const o of options) sel.append(h('option', { value: o.value, selected: cur === o.value }, o.label));
      if (cur !== undefined && cur !== '' && !options.some(o => o.value === cur)) {
        const t = typeof cur === 'string' ? M.resolve(cur) : null;
        sel.append(h('option', { value: typeof cur === 'string' ? cur : JSON.stringify(cur), selected: true },
          t ? `${M.label(t)} (${cur})` : unknownLabel ? unknownLabel(cur) : `⚠ ${typeof cur === 'string' ? cur : JSON.stringify(cur)} (nicht auflösbar)`));
      }
      return sel;
    }

    /**
     * Einzelverweis aus einem anderen Modell des Ordners (nur nach „Verweise auflösen …“), z. B. basedOn oder domain.
     * o: { coll, collLabel, summary, id, itemLabel(x), compare(a, b) }
     */
    function externalPick(e, prop, o) {
      const Xs = X();
      if (!Xs || !Xs.loaded()) return null;
      const sources = [];
      for (const info of new Set(Xs.state.docs.values())) {
        const v = info.doc[o.coll];
        if (!Array.isArray(v)) continue;
        const items = v.filter(x => x && x.elementId).map(x => ({ id: x.elementId, label: o.itemLabel ? o.itemLabel(x) : (x.name || x.elementId), sub: x.elementId }));
        if (o.compare) items.sort((a, b) => o.compare(a.label, b.label));
        if (items.length) sources.push({ file: info.name, label: info.modelName, sub: info.name, colls: [{ coll: o.coll, label: o.collLabel, items }] });
      }
      if (!sources.length) return h('span', { class: 'small muted' }, `Keine ${o.collLabel} in anderen Modellen im Ordner „${Xs.state.folder}“.`);
      return h('details', { class: 'pick-box' }, h('summary', { 'data-f': 'ext-' + prop }, o.summary),
        FY.picker.create({ id: o.id, sources, present: new Set([e.obj[prop]]), onPick: v => M.setProp(e.key, prop, v) }));
    }

    /** Chips, die ein Element wählen; leer → „– keine –“ */
    function chips(list, cls, label) {
      return list.length
        ? h('div', { class: 'chips' }, list.map(x => h('button', { class: 'chip chip-btn ' + (cls || ''), onclick: () => opts.select(x.key, { center: true, syncTab: true }) }, label ? label(x) : (M.short ? M.short(x) : M.label(x)))))
        : h('span', { class: 'small muted' }, '– keine –');
    }
    const roRow = (k, v) => h('div', { class: 'ro-row' }, h('span', { class: 'small muted' }, k), typeof v === 'string' ? h('span', { class: 'small' }, v) : v);

    /** elementId mit Umbenennen (zieht lokale Verweise nach) */
    function idField(e, hint) {
      const idErr = h('div', { class: 'fld-hint prop-err' });
      return fld('elementId', h('input', {
        class: 'inp', 'data-f': 'elementId', value: e.obj.elementId || '', spellcheck: 'false',
        onchange: ev => { const msg = M.rename(e.key, ev.target.value.trim()); if (msg) { idErr.textContent = msg; ev.target.classList.add('is-bad'); } }
      }), hint || 'Änderung zieht alle lokalen Verweise in dieser Datei nach.', idErr);
    }

    /** examples: je Zeile ein Wert; Zahl, true/false, null, [..], {..} als JSON, sonst Text. problem(x) → Text | null */
    function examplesEditor(e, problem) {
      const list = Array.isArray(e.obj.examples) ? e.obj.examples : [];
      const box = h('div', { class: 'props' });
      const parse = t => { try { return JSON.parse(t); } catch (x) { return t; } };
      const show = v => typeof v === 'string' ? v : JSON.stringify(v);
      list.forEach((x, i) => {
        const why = problem ? problem(x) : null;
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

    /**
     * Gemeinsamer Schluss jedes Element-Formulars: Version, Status, Beschreibung, Tags, Notizen, Quellen-Verweise,
     * additionalProps und nicht vorgesehene Eigenschaften (known: Set der bekannten Eigenschaften; unknownNote(keys) →
     * Zusatzhinweis oder null; opt.sourceRefs === false: ohne Abschnitt Quellen-Verweise, z. B. im SourceModel).
     */
    function metaTail(e, wrap, known, unknownNote, opt) {
      const o = e.obj;
      wrap.append(h('div', { class: 'ed-grid2' }, fld('Version', input(e.key, 'version', typeof o.version === 'string' ? o.version : undefined)), fld('Status', statusSelect(e.key, o.status))));
      wrap.append(fld('Beschreibung', textarea('description', o.description, v => M.setProp(e.key, 'description', v))));
      wrap.append(fld('Tags', tagInput(e.key, 'tags', o.tags)));
      wrap.append(section('notes', 'Notizen', (o.notes || []).length, notesEditor(e.key, o.notes)));
      if (!opt || opt.sourceRefs !== false) wrap.append(section(SR, 'Quellen (sourceRefs)', (Array.isArray(o[SR]) ? o[SR] : []).length, sourceRefsEditor(e)));
      wrap.append(section('additionalProps', 'Zusätzliche Eigenschaften', countProps(o.additionalProps), additionalPropsEditor(e.key, o.additionalProps)));
      const unknown = Object.keys(o).filter(k => !known.has(k));
      if (unknown.length) {
        const extra = unknownNote ? unknownNote(unknown) : null;
        wrap.append(section('unknown', 'Weitere Eigenschaften', unknown.length, h('div', null, extra, unknownEditor(e.key, o, unknown)), true));
      }
    }

    /** Verweise aus anderen Modellen des Ordners auf dieses Element */
    function incomingSection(e) {
      const Xs = X();
      if (!Xs || !Xs.loaded()) return null;
      const inc = Xs.incomingFor(e.key);
      return section('incoming', 'Verwendet in anderen Modellen', inc.length, inc.length
        ? h('div', { class: 'props' }, inc.map(x => h('div', { class: 'ro-ref' }, h('span', { class: 'chip-pre' }, x.prop), h('span', null, `${x.ownerType} „${x.ownerName}“`), h('span', { class: 'small muted' }, x.file))))
        : h('span', { class: 'small muted' }, `Kein Modell im Ordner „${Xs.state.folder}“ verweist hierauf.`), true);
    }
    function findingsSection(e) {
      const fs = (opts.findings ? opts.findings() : []).filter(f => f.key === e.key);
      return fs.length ? section('findings', 'Befunde', fs.length, findingsList(fs), true) : null;
    }
    /** Dateien des eingelesenen Ordners (Übersicht ohne Auswahl) */
    function folderSection() {
      const Xs = X();
      if (!Xs || !Xs.loaded()) return null;
      return section('folder', `Ordner „${Xs.state.folder}“`, Xs.state.files.length, h('div', { class: 'props' },
        Xs.state.files.map(f => h('div', { class: 'ro-ref' }, h('span', null, f.name), f.error ? h('span', { class: 'small prop-err' }, f.error) : h('span', { class: 'small muted' }, f.modelType || '–')))), true);
    }

    const countProps = ap => Array.isArray(ap) ? ap.reduce((n, x) => n + (x && typeof x === 'object' ? Object.keys(x).length : 1), 0) : 0;

    /** additionalProps: Array von Objekten. Je Zeile ein Schlüssel; Wert als JSON-Literal oder Text. */
    function additionalPropsEditor(key, ap) {
      const list = Array.isArray(ap) ? ap : [];
      const box = h('div', { class: 'props' });
      const parseVal = s => { try { return JSON.parse(s); } catch (x) { return s; } };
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
      const legacy = FY.docmodel.LEGACY_SOURCE_REFS;
      return h('div', { class: 'props' },
        h('div', { class: 'fld-hint' }, 'Nicht im Schema vorgesehene bzw. $-Eigenschaften. Werden unverändert gespeichert.'),
        keys.map(k => h('div', { class: 'prop' },
          h('span', { class: 'prop-k' + (k.startsWith('$') ? '' : ' prop-err') }, k),
          h('code', { class: 'small prop-val' }, JSON.stringify(o[k]).slice(0, 120)),
          h('button', { class: 'ibtn', title: 'Eigenschaft löschen', onclick: () => M.update(key, t => { delete t[k]; }) }, '×'))),
        keys.includes(legacy) && !(SR in o) && M.migrateSourceRefs
          ? h('button', { class: 'btn btn-g btn-s sel-add', title: `„${legacy}“ ist der alte Name von „${SR}“`, onclick: () => M.migrateSourceRefs(o) }, `„${legacy}“ in „${SR}“ umbenennen`)
          : null);
    }

    function findingsList(fs) {
      return h('ul', { class: 'issues' }, fs.map(f => h('li', null, h('div', { class: 'issue' },
        h('span', { class: 'mk mk-' + f.level }), h('span', { class: 'issue-l' }, f.source), h('span', { class: 'issue-m' }, f.message, f.path ? h('span', { class: 'issue-p' }, f.path) : null)))));
    }

    /** Vor dem Neuzeichnen Fokus/Selektion merken und danach wiederherstellen. */
    function keepFocus(root, draw) {
      const act = document.activeElement;
      const f = act && root.contains(act) ? act.getAttribute('data-f') : null;
      const sel = f && act.selectionStart !== undefined && act.selectionStart !== null ? [act.selectionStart, act.selectionEnd] : null;
      const scroll = root.scrollTop;
      draw();
      root.querySelectorAll('input, select, textarea, button, a').forEach((el, i) => { if (!el.hasAttribute('data-f')) el.setAttribute('data-f', 'auto-' + i); });
      root.scrollTop = scroll;
      if (f) {
        const el = root.querySelector(`[data-f="${CSS.escape(f)}"]`);
        if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (x) { /* select */ } }
      }
      root.querySelectorAll('textarea.ta').forEach(autosize);
    }

    /** Auswahl des categoryType einer Category; values = erlaubte Typen dieses Editors (andere Werte bleiben sichtbar). */
    function categoryTypeSelect(key, cur, values) {
      const sel = h('select', { class: 'inp sel', 'data-f': 'categoryType', onchange: ev => M.setProp(key, 'categoryType', ev.target.value || undefined) },
        cur ? null : h('option', { value: '', selected: true }, '⚠ fehlt (Pflicht)'),
        values.map(v => h('option', { value: v, selected: cur === v }, v)));
      if (cur && !values.includes(cur)) sel.append(h('option', { value: cur, selected: true }, '⚠ ' + cur + ' (in diesem Editor nicht verwendet)'));
      return sel;
    }

    return { fld, section, textarea, input, autosize, tagInput, notesEditor, statusSelect, statusValues, refBadge, categoryTypeSelect,
      sourceRefsEditor, derivationTypes, additionalPropsEditor, countProps, unknownEditor, findingsList, keepFocus, folded,
      pickSources, candidates, addBox, refChip, refList, refSelect, externalPick, chips, roRow, idField, examplesEditor, metaTail,
      incomingSection, findingsSection, folderSection };
  }

  return { create };
})();
