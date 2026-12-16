/*
 * forms.js – Bausteine für die rechte Spalte (Inspector) aller Showcase-Editoren.
 *
 * Eingaben werden beim Verlassen des Feldes (change) übernommen – ein Undo-Schritt je Feld.
 *
 *   const F = FY.forms.create({ model, rerender, select, schemas, derivationTypes, extrefs })
 *   F.fld, F.section, F.textarea, F.autosize, F.tagInput, F.notesEditor, F.statusSelect,
 *   F.derivationsEditor, F.additionalPropsEditor, F.unknownEditor, F.findingsList, F.refBadge, F.restoreFocus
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

    /** Kurzbeschreibung eines Verweises: lokal → Name (anklickbar), extern → aufgelöst über den Ordner. */
    function refBadge(ref) {
      if (!ref) return null;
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

    function derivationsEditor(e) {
      const list = Array.isArray(e.obj.derivations) ? e.obj.derivations : [];
      const box = h('div', { class: 'props' });
      const dlTypes = 'dl-dertypes', dlRefs = 'dl-refs';
      box.append(h('datalist', { id: dlTypes }, (opts.derivationTypes || []).map(t => h('option', { value: t }))));
      box.append(h('datalist', { id: dlRefs }, M.COLLS.flatMap(c => M.list(c).filter(x => x.id && x !== e).map(x => h('option', { value: M.refOf(c, x.id) }, M.label(x))))));
      box.append(h('div', { class: 'der-row der-head' }, h('span', null, 'derivationType'), h('span', null, 'sourceElement'), h('span')));
      list.forEach((d, i) => {
        box.append(h('div', { class: 'der-row' },
          h('input', { class: 'inp', list: dlTypes, 'data-f': 'dt-' + i, value: (d && d.derivationType) || '', placeholder: 'z. B. defines',
            onchange: ev => M.update(e.key, o => { if (ev.target.value) o.derivations[i].derivationType = ev.target.value; else delete o.derivations[i].derivationType; }) }),
          h('div', { class: 'der-ref' },
            h('input', { class: 'inp', list: dlRefs, 'data-f': 'ds-' + i, spellcheck: 'false', value: (d && d.sourceElement) || '', placeholder: '#/Liste/ID oder datei.json#/…',
              onchange: ev => M.update(e.key, o => { o.derivations[i].sourceElement = ev.target.value.trim(); }) }),
            refBadge(d && d.sourceElement)),
          h('button', { class: 'ibtn', title: 'Derivation löschen', onclick: () => M.update(e.key, o => { o.derivations.splice(i, 1); if (!o.derivations.length) delete o.derivations; }) }, '×')));
      });
      box.append(h('button', { class: 'btn btn-g btn-s sel-add', onclick: () => M.update(e.key, (o, ins) => {
        const nd = { derivationType: (opts.derivationTypes || ['defines'])[0], sourceElement: '' };
        if (Array.isArray(o.derivations)) o.derivations.push(nd); else ins(o, 'derivations', [nd]);
      }) }, '+ Derivation'));
      box.append(h('div', { class: 'fld-hint' }, 'sourceElement liefert Information für dieses Element („sourceElement defines/restricts/explains Element“).'));
      return box;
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
      return h('div', { class: 'props' },
        h('div', { class: 'fld-hint' }, 'Nicht im Schema vorgesehene bzw. $-Eigenschaften. Werden unverändert gespeichert.'),
        keys.map(k => h('div', { class: 'prop' },
          h('span', { class: 'prop-k' + (k.startsWith('$') ? '' : ' prop-err') }, k),
          h('code', { class: 'small prop-val' }, JSON.stringify(o[k]).slice(0, 120)),
          h('button', { class: 'ibtn', title: 'Eigenschaft löschen', onclick: () => M.update(key, t => { delete t[k]; }) }, '×'))));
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

    return { fld, section, textarea, input, autosize, tagInput, notesEditor, statusSelect, statusValues, refBadge,
      derivationsEditor, additionalPropsEditor, countProps, unknownEditor, findingsList, keepFocus, folded };
  }

  return { create };
})();
