/*
 * diagram.js – SVG-Darstellung des Layouts, Auswahl, Fokus, Tooltips.
 * Pan/Zoom/Einpassen/Tooltip-Positionierung: common/js/viewport.js.
 *
 * Fokus (Schalter): Ist ein Element gewählt, bleiben voll sichtbar: das Element, seine umhüllenden bzw.
 * eingeschlossenen Elemente (Org-Hierarchie, Berichtslinie, enthaltene Rollen) und alle direkt verknüpften
 * Elemente samt Regeln. Alles andere wird abgeblendet.
 */
window.OE = window.OE || {};

OE.diagram = (function () {
  const M = OE.model;
  const L = OE.config.layout;
  const { h, s, clear } = FY.util;

  const opts = {
    focus: true, findings: true,
    bands: { ou: true, post: true, role: true, person: true, rule: true },
    lines: { reports: true, fills: true, roles: true, works: true, targets: false }
  };
  let vp, gEdges, gTop, lay = null, fitted = false, hoverKey = null;

  function mount(container) {
    vp = FY.viewport.create(container, {
      zoomMin: L.zoomMin, zoomMax: L.zoomMax,
      onSelect: key => OE.app.select(key, { syncTab: true }),
      onHover: key => hover(key),
      tooltip: key => tooltipContent(key)
    });
    vp.defs.append(
      marker('arrowReports', 'd-ah-reports'), marker('arrowRole', 'd-ah-role'),
      s('marker', { id: 'dot', viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 5, markerHeight: 5 }, s('circle', { cx: 5, cy: 5, r: 4, class: 'd-dot' })));
  }
  const marker = (id, cls) => s('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
    s('path', { d: 'M0,0 L10,5 L0,10 z', class: cls }));

  /* ---------------- Werkzeugleiste ---------------- */
  function toolbar() {
    const chk = (label, get, set, title, cls) => h('label', { class: 'chk' + (cls ? ' ' + cls : ''), title },
      h('input', { type: 'checkbox', checked: get(), onchange: ev => { set(ev.target.checked); render(); } }), label);
    const opt = k => [() => opts[k], v => { opts[k] = v; }];
    const band = k => [() => opts.bands[k], v => { opts.bands[k] = v; fitted = false; }];
    const line = k => [() => opts.lines[k], v => { opts.lines[k] = v; }];
    const X = OE.ext;
    clear(vp.tools).append(
      h('div', { class: 'cv-row' },
        h('button', { class: 'ibtn', title: 'Verkleinern', onclick: () => vp.zoomBy(1 / 1.2) }, '−'),
        vp.zoomLabel(),
        h('button', { class: 'ibtn', title: 'Vergrössern', onclick: () => vp.zoomBy(1.2) }, '+'),
        h('button', { class: 'btn btn-g btn-s', onclick: fit }, 'Einpassen'),
        chk('Fokus', ...opt('focus'), 'Nur Ausgewähltes und Verknüpftes hervorheben'),
        chk('Befunde markieren', ...opt('findings'), 'Elemente mit Fehlern/Warnungen markieren'),
        h('button', { class: 'btn btn-g btn-s cv-folder', title: 'Ordner mit den anderen Modellen wählen: Verweise in andere Dateien auflösen', onclick: () => OE.app.chooseFolder() },
          X.loaded() ? `Ordner „${X.state.folder}“ …` : 'Verweise auflösen …'),
        X.state.dirHandle ? h('button', { class: 'ibtn', title: 'Ordner neu einlesen', onclick: () => OE.app.rescan() }, '↻') : null),
      h('div', { class: 'cv-row' },
        h('span', { class: 'cv-lbl' }, 'Bereiche'),
        chk('Org-Einheiten', ...band('ou'), 'Bereich 1 ein-/ausblenden'),
        chk('Stellen', ...band('post'), 'Bereich 2 ein-/ausblenden'),
        chk('Rollen', ...band('role'), 'Bereich 3 ein-/ausblenden'),
        chk('Personen', ...band('person'), 'Bereich 4 ein-/ausblenden'),
        chk('Rechte/Verantw.', ...band('rule'), 'Rechte (rechts) und Verantwortlichkeiten (links) ein-/ausblenden')),
      h('div', { class: 'cv-row' },
        h('span', { class: 'cv-lbl' }, 'Linien'),
        chk('berichtet an', ...line('reports'), 'Post.reportsTo (Linie zur Oberstelle)', 'ln ln-reports'),
        chk('besetzt', ...line('fills'), 'Person.fillsPosts', 'ln ln-fills'),
        chk('hat Rolle', ...line('roles'), 'hasRoles von Stellen, Personen und Rollen', 'ln ln-hasrole'),
        chk('arbeitet in', ...line('works'), 'Person.worksIn', 'ln ln-works'),
        chk('Regel → Ziel', ...line('targets'), 'Regeln zu lokalen Ziel-Elementen (elements)', 'ln ln-target')));
  }

  /* ---------------- Rendern ---------------- */
  function render() {
    if (!vp) return;
    clear(vp.world);
    vp.hideTip();
    if (!M.state.doc) { lay = null; showEmpty(true); return; }
    showEmpty(false);
    toolbar();
    lay = OE.layout.build({ bands: opts.bands, lines: opts.lines });
    const sel = OE.app.selected();
    const rel = sel && opts.focus ? related(sel) : null;
    const fl = opts.findings ? findingLevels() : new Map();

    const gBands = s('g', { class: 'd-bands' });
    gEdges = s('g', { class: 'd-edges' });
    const gItems = s('g', { class: 'd-items' });
    gTop = s('g', { class: 'd-edges d-edges-top' });
    vp.world.append(gBands, gEdges, gItems, gTop);

    for (const b of lay.bands) {
      gBands.append(
        s('text', { x: b.x, y: b.labelY + 18, class: 'd-band' }, b.label),
        s('line', { x1: b.x, x2: b.x + b.w, y1: b.labelY + 25, y2: b.labelY + 25, class: 'd-band-rule' }));
      if (b.empty) gBands.append(s('text', { x: b.x, y: b.y + 18, class: 'd-meta' }, 'keine Einträge'));
    }
    for (const gr of lay.groups) gBands.append(
      s('text', { x: gr.x, y: gr.y + 16, class: 'd-sub d-sub-' + gr.kind }, gr.label),
      s('line', { x1: gr.x, x2: gr.x + gr.w, y1: gr.y + 21, y2: gr.y + 21, class: 'd-sub-rule d-sub-' + gr.kind }));

    for (const n of lay.nodes) gItems.append(nodeEl(n, sel, rel, fl));
    for (const e of lay.edges) {
      const on = !rel || (rel.has(e.fromKey) && rel.has(e.toKey));
      const hot = sel && (e.fromKey === sel || e.toKey === sel);
      const g = s('g', { class: `d-edge d-edge-${e.type}${hot ? ' hot' : ''}`, opacity: on ? 1 : OE.config.dimOpacity, 'data-from': e.fromKey, 'data-to': e.toKey });
      const end = e.type === 'reports' ? 'url(#arrowReports)' : e.type === 'rolerole' ? 'url(#arrowRole)' : null;
      g.append(s('path', { d: e.d, class: 'd-edge-hit' }), s('path', { d: e.d, class: 'd-edge-line', 'marker-end': end }));
      (hot || (rel && on && e.type !== 'tree') ? gTop : gEdges).append(g);
    }
    vp.apply();
    if (!fitted) { fitted = true; requestAnimationFrame(fit); }
  }

  function nodeEl(n, sel, rel, fl) {
    const isSel = n.key === sel;
    const g = s('g', { class: `d-node d-${n.type}${n.kind ? ' d-' + n.kind : ''}${isSel ? ' sel' : ''}`, 'data-key': n.key, opacity: rel && !rel.has(n.key) ? OE.config.dimOpacity : 1 });
    if (n.type === 'ou') {
      g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box' }));
      if (!n.entry.parent) g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: 4, class: 'd-ou-bar' }));
      let ty = n.y + L.ouPadY + 12;
      for (const line of n.lines) { g.append(s('text', { x: n.x + L.ouPadX, y: ty, class: 'd-name' }, line)); ty += L.ouLine; }
      g.append(s('text', { x: n.x + L.ouPadX, y: ty, class: 'd-meta' }, n.meta));
    } else if (n.type === 'rule') {
      g.append(s('rect', { x: n.x, y: n.y, width: n.w, height: n.h, class: 'd-box' }),
        s('rect', { x: n.x, y: n.y, width: 4, height: n.h, class: 'd-rule-bar' }),
        s('text', { x: n.x + L.rulePad + 4, y: n.y + L.rulePad + 11, class: 'd-type' }, n.kind === 'right' ? 'Recht' : 'Verantwortung'));
      // Buchstaben als kleine Kästchen rechts im Kopf
      const letters = n.entry.letters || [];
      letters.slice().reverse().forEach((l, i) => {
        const x = n.x + n.w - L.rulePad - 13 - i * 14;
        g.append(s('rect', { x, y: n.y + L.rulePad - 1, width: 13, height: 14, class: 'd-letter-box' }),
          s('text', { x: x + 6.5, y: n.y + L.rulePad + 10, class: 'd-letter', 'text-anchor': 'middle' }, l));
      });
      let ty = n.y + L.rulePad + L.ruleHead + 11;
      for (const it of n.items) {
        g.append(s('text', { x: n.x + L.rulePad + 4, y: ty, class: 'd-rule-item' + (it.ok ? '' : ' bad') + (it.ext ? ' ext' : '') + (it.more ? ' more' : '') }, it.text));
        ty += L.ruleLine;
      }
    } else {
      const cx = n.x + n.w / 2;
      g.append(s('rect', { x: n.x, y: n.y - 2, width: n.w, height: n.h + 4, class: 'd-hit' }));
      g.append(icon(n.type, cx - 22, n.y));
      let ty = n.y + L.iconH + 6 + 10;
      for (const line of n.lines) { g.append(s('text', { x: cx, y: ty, class: 'd-icon-label', 'text-anchor': 'middle' }, line)); ty += L.iconLabelLine; }
    }
    const lvl = fl.get(n.key);
    if (lvl) g.append(s('rect', { x: n.x + n.w - (n.type === 'ou' || n.type === 'rule' ? 12 : 30), y: n.y + 4, width: 8, height: 8, class: `d-mk d-mk-${lvl}` }));
    return g;
  }

  /** Stilisierte Symbole, 44 × 44, links oben bei (x, y) */
  function icon(type, x, y) {
    const g = s('g', { class: 'd-icon d-icon-' + type, transform: `translate(${x},${y})` });
    if (type === 'post') {          // Schreibtisch mit Bildschirm
      g.append(
        s('rect', { x: 13, y: 5, width: 18, height: 12, rx: 1, class: 'ic-fill' }),
        s('path', { d: 'M22,17 V22 M18,22 H26', class: 'ic-line' }),
        s('rect', { x: 2, y: 22, width: 40, height: 4, class: 'ic-solid' }),
        s('path', { d: 'M5,26 V43 M39,26 V43', class: 'ic-line ic-thick' }),
        s('rect', { x: 26, y: 26, width: 11, height: 9, class: 'ic-fill' }),
        s('path', { d: 'M29.5,30.5 H33.5', class: 'ic-line' }));
    } else if (type === 'role') {   // Hut
      g.append(
        s('path', { d: 'M11,35 L13,11 Q22,6 31,11 L33,35 Z', class: 'ic-fill' }),
        s('rect', { x: 12, y: 27, width: 20, height: 5, class: 'ic-band' }),
        s('ellipse', { cx: 22, cy: 36, rx: 20, ry: 5, class: 'ic-fill' }),
        s('path', { d: 'M11,35 Q22,39 33,35', class: 'ic-line' }));
    } else {                        // Strichmännchen
      g.append(
        s('circle', { cx: 22, cy: 8, r: 6, class: 'ic-fill' }),
        s('path', { d: 'M22,14 V29 M11,20 L22,18 L33,20 M22,29 L13,43 M22,29 L31,43', class: 'ic-line ic-thick' }));
    }
    return g;
  }

  /* ---------------- Fokus ---------------- */
  function related(key) {
    const e = M.entry(key);
    const out = new Set([key]);
    if (!e) return out;
    const addAll = list => list.forEach(x => out.add(x.key));
    const ouWithAnc = u => { out.add(u.key); addAll(M.ancestors(u)); };
    const rules = x => { addAll(x.rules); addAll(x.ruleTargets); };
    switch (e.coll) {
      case 'OrgUnits':
        addAll(M.ancestors(e)); addAll(M.descendants(e));
        for (const p of M.list('Persons')) if (p.units.includes(e)) out.add(p.key);
        rules(e); break;
      case 'Posts':
        addAll(M.reportChain(e)); addAll(e.reports); addAll(e.holders); addAll(M.roleClosure(e.roles)); rules(e); break;
      case 'Roles':
        addAll(M.roleClosure(e.roles)); addAll(e.heldByRoles); addAll(e.heldByPosts); addAll(e.heldByPersons); rules(e); break;
      case 'Persons':
        e.units.forEach(ouWithAnc); addAll(e.posts); addAll(M.roleClosure(e.roles)); e.posts.forEach(p => addAll(p.roles)); rules(e); break;
      default: // Regeln
        e.rel.forEach(x => { out.add(x.key); if (x.coll === 'OrgUnits') addAll(M.ancestors(x)); });
        e.targets.forEach(x => out.add(x.key));
    }
    return out;
  }

  function findingLevels() {
    const m = new Map();
    for (const f of OE.app.findings()) { if (f.level === 'hint') continue; if (m.get(f.key) !== 'error') m.set(f.key, f.level); }
    return m;
  }

  /* ---------------- Tooltip ---------------- */
  function tooltipContent(key) {
    const e = M.entry(key);
    if (!e) return null;
    const o = e.obj;
    const C = OE.config.collections;
    const out = [h('div', { class: 'tip-k' }, C[e.coll].single + (e.id ? ' · ' + e.id : '') + (o.status ? ' · ' + o.status : ''))];
    const row = (label, val) => val ? out.push(h('div', { class: 'tip-r' }, h('span', { class: 'tip-l' }, label), h('span', null, val))) : null;
    const names = list => list.length ? list.map(x => M.short(x)).join(', ') : null;
    const refs = arr => Array.isArray(arr) && arr.length ? arr.map(v => refLabel(v)).join(', ') : null;
    if (e.coll === 'Rights' || e.coll === 'Responsibilities') {
      const isR = e.coll === 'Rights';
      out.push(h('div', { class: 'tip-n' }, isR ? 'Recht' : 'Verantwortlichkeit (RACI+)'));
      row(isR ? 'Rollen' : 'Akteure', refs(isR ? o.roles : o.actors));
      row(isR ? 'Zugriff' : 'Aufgaben', e.letters.map(l => `${l} = ${(isR ? OE.config.accessText : OE.config.raciText)[l] || '?'}`).join(', '));
      out.push(h('div', { class: 'tip-l', style: { marginTop: '6px' } }, 'Elemente'));
      out.push(h('ul', { class: 'tip-ul' }, (o.elements || []).map(v => h('li', null, refLabel(v, true)))));
    } else {
      out.push(h('div', { class: 'tip-n' }, e.coll === 'Persons' ? M.label(e) + (o.alias ? ` (${o.alias})` : '') : (o.name || '')));
      if (o.description) out.push(h('p', null, o.description));
      row('E-Mail', o.eMail); row('Telefon', o.phone);
      if (e.coll === 'OrgUnits') {
        row('übergeordnet', e.parent ? M.short(e.parent) : null);
        row('Untereinheiten', names(e.children));
        row('Personen', names(M.list('Persons').filter(p => p.units.includes(e))));
      } else if (e.coll === 'Posts') {
        row('berichtet an', o.reportsTo === null ? '– (null)' : e.reportsTo ? M.short(e.reportsTo) : (o.reportsTo ? '⚠ ' + o.reportsTo : null));
        row('unterstellt', names(e.reports));
        row('besetzt von', names(e.holders) || '– niemand –');
        row('Rollen', names(e.roles));
        const inh = M.roleClosure(e.roles).filter(r => !e.roles.includes(r));
        row('geerbt', names(inh));
      } else if (e.coll === 'Roles') {
        row('enthält', names(e.roles));
        const inh = M.roleClosure(e.roles).filter(r => !e.roles.includes(r));
        row('indirekt', names(inh));
        row('in Rollen', names(e.heldByRoles));
        row('Stellen', names(e.heldByPosts));
        row('Personen', names(e.heldByPersons));
        row('Rechte', e.rights.length ? e.rights.map(r => `[${r.letters.join('')}] ${(r.obj.elements || []).length} Element(e)`).join('; ') : null);
      } else if (e.coll === 'Persons') {
        row('arbeitet in', names(e.units));
        row('Stellen', names(e.posts));
        row('Rollen direkt', names(e.roles));
        const eff = M.effectiveRoles(e);
        row('Rollen wirksam', eff.length ? names(eff) : null);
      }
      if (e.rules.length) row('Regeln', e.rules.map(r => (r.coll === 'Rights' ? 'Recht' : 'Verantw.') + ' [' + r.letters.join('') + ']').join(', '));
      if (Array.isArray(o.derivations) && o.derivations.length) row('Derivationen', o.derivations.map(d => (d.derivationType ? d.derivationType + ': ' : '') + refLabel(d.sourceElement)).join('; '));
      if (Array.isArray(o.tags) && o.tags.length) row('Tags', o.tags.join(', '));
      if (Array.isArray(o.notes) && o.notes.length) out.push(h('div', { class: 'tip-m' }, o.notes.map(n => h('div', null, '✎ ' + n))));
      const inc = OE.ext.incomingFor(e.key);
      if (inc.length) row('verwendet in', inc.map(x => `${x.file} (${x.ownerType} ${x.ownerName})`).join(', '));
    }
    const fs = OE.app.findings().filter(f => f.key === key && f.level !== 'hint');
    if (fs.length) out.push(h('div', { class: 'tip-f' }, fs.map(f => h('div', null, '■ ' + f.message))));
    return out;
  }

  /** Lesbare Bezeichnung eines Verweises (lokal oder über den Ordner aufgelöst) */
  function refLabel(v, long) {
    if (typeof v !== 'string') return String(v);
    const t = M.resolve(v);
    if (t) return OE.config.collections[t.coll].single + ' ' + M.short(t);
    const r = M.parseRef(v);
    if (r && r.local) return r.id === '*' ? 'alle ' + r.coll : '⚠ ' + v;
    const x = OE.ext.resolve(v);
    if (x.status === 'ok') return `${x.type} ${x.name}` + (long ? ` (${x.model.file})` + (x.description ? ' – ' + x.description : '') : '');
    return (x.status === 'unscanned' ? '' : '⚠ ') + v;
  }

  /* ---------------- Sonstiges ---------------- */
  function hover(key) {
    if (key === hoverKey) return;
    hoverKey = key;
    vp.world.querySelectorAll('.d-edge.hover').forEach(el => { el.classList.remove('hover'); if (el.dataset.moved) { delete el.dataset.moved; gEdges.append(el); } });
    if (key) vp.world.querySelectorAll('.d-edge').forEach(el => {
      if (el.getAttribute('data-from') === key || el.getAttribute('data-to') === key) {
        el.classList.add('hover');
        if (el.parentNode === gEdges) { el.dataset.moved = '1'; gTop.append(el); }
      }
    });
  }

  function showEmpty(on) {
    const root = vp.svg.parentNode;
    let el = root.querySelector('.cv-empty');
    if (on && !el) {
      el = h('div', { class: 'cv-empty' },
        h('div', { class: 'cv-empty-box' },
          h('h2', null, 'Kein Modell geladen'),
          h('p', { class: 'small' }, 'JSON-Datei (OrganisationModel gemäss Organisation-schema.json) öffnen oder hierher ziehen.'),
          h('div', { class: 'cv-empty-btns' },
            h('button', { class: 'btn btn-p', onclick: () => OE.io.open() }, 'Datei öffnen …'),
            h('button', { class: 'btn btn-g', onclick: () => OE.app.openFolder() }, 'Ordner öffnen …'),
            h('button', { class: 'btn btn-g', onclick: () => OE.app.newModel() }, 'Neues Modell'),
            OE.example ? h('button', { class: 'btn btn-g', onclick: () => OE.app.loadExample() }, 'Beispiel laden') : null)));
      root.append(el);
    } else if (!on && el) el.remove();
    vp.tools.style.display = on ? 'none' : '';
  }

  const fit = () => { if (lay) vp.fit(lay.bounds, 120); };
  function centerOn(key) { const n = lay && lay.byKey.get(key); if (n) vp.centerOn(n); }
  const resetFit = () => { fitted = false; };
  const isShown = key => !!(lay && lay.byKey.get(key));

  return { mount, render, centerOn, fit, resetFit, opts, isShown, refLabel };
})();
