/*
 * sidebar.js – linke Spalte.
 *   Entitäten   Baum nach Supertyp, Suche (Name, ID, Synonyme), Zahl Attribute · Beziehungen, Befund-Marker.
 *               Klick: wählen und im Diagramm zeigen; Überfahren hebt den Kasten hervor. Ist das gezeigte Diagramm
 *               ein Ausschnitt, setzt „+“ eine fehlende Entität hinein.
 *   Kategorien  Kategorien der Entitäten (categoryType Entity): Farbe, Name, Beschreibung, Auge (abblenden),
 *               neu/löschen.
 *   Befunde     Fehler, Warnungen, Hinweise; Warnungen/Hinweise der Modellierungsregeln lassen sich quittieren (✓)
 *               und wieder öffnen (↺); quittierte stehen im Modell (additionalProps.acceptedFindings).
 * Reiterleiste, Suche und Hervorhebung: common/js/sidepanel.js.
 */
window.IM = window.IM || {};

IM.sidebar = (function () {
  const M = IM.model;
  const { h, clear } = FY.util;
  const TABS = [
    { id: 'ents', label: 'Entitäten' },
    { id: 'cats', label: 'Kategorien' },
    { id: 'findings', label: 'Befunde' }
  ];
  const state = { tab: 'ents', query: '', levels: { error: true, warn: true, hint: true }, accepted: false };
  const P = FY.sidepanel.create({ model: M, render: () => render(), selected: () => IM.app.selected(), rootSchema: IM.config.rootSchema, build: () => IM.build });
  const { norm, highlight } = P;
  let root;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; render(); };

  function render() { if (root) P.keepFocus(root, draw); }
  function draw() {
    clear(root);
    const open = IM.app.openFindings();
    root.append(P.tabs(TABS, state, t => t === 'ents' ? M.list('Entities').length : M.entityCats().length, open));
    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }
    if (state.tab === 'findings') renderFindings();
    else if (state.tab === 'cats') renderCats();
    else renderEntities();
  }

  /* ---------------- Entitäten ---------------- */
  function renderEntities() {
    const listEl = h('div', { class: 'side-list ent-list' });
    const inp = h('input', { class: 'inp side-search-inp', type: 'search', 'data-f': 'side-q', value: state.query, placeholder: 'Entität suchen (Name, ID, Synonym)',
      oninput: ev => { state.query = ev.target.value; fill(listEl); } });
    root.append(h('div', { class: 'side-body' }, h('div', { class: 'side-search' }, inp), listEl));
    fill(listEl);
    root.append(h('div', { class: 'side-foot side-foot-btns' },
      h('span', { class: 'small muted' }, `${M.list('Entities').length} Entitäten · ${M.list('Relations').length} Beziehungen`),
      h('span', { class: 'grow' }),
      IM.app.readOnly ? null : h('button', { class: 'btn btn-p btn-s', disabled: !IM.app.diagram(), onclick: () => { const c = IM.diagram.center(); IM.app.createEntityAt({ x: c.x - 90, y: c.y - 30 }); } }, '+ Entität')));
  }
  function fill(listEl) {
    clear(listEl);
    const q = state.query.trim();
    const sel = IM.app.selected();
    const open = IM.app.openFindings();
    const dia = IM.app.diagram();
    const selection = dia && dia.obj.scope === 'selection';
    const hit = x => !q || norm([x.obj.name, x.id, ...(Array.isArray(x.obj.synonyms) ? x.obj.synonyms : [])].filter(Boolean).join(' ')).includes(norm(q));
    const item = (x, depth) => {
      const inDia = !dia || IM.dg.inDiagram(dia.obj, x);
      const color = x.category ? M.catColor(x.category) : null;
      const row = h('div', { class: 'ent-row' + (x.key === sel ? ' on' : '') + (inDia ? '' : ' off-dia') },
        h('button', { class: 'ent-item' + (x.key === sel ? ' on' : ''), style: { paddingLeft: (14 + depth * 16) + 'px' }, title: (x.id || '') + (inDia ? '' : ' · nicht im Diagramm'),
          onclick: () => IM.app.pick(x.key), onmouseenter: () => IM.app.highlight(x.key), onmouseleave: () => IM.app.highlight(null) },
        h('span', { class: 'csw', style: color ? { background: color } : null }),
        h('span', { class: 'nm' }, highlight(M.short(x), q)),
        P.mark(x, open),
        h('span', { class: 'ct', title: 'Attribute · Beziehungen' }, `${x.attrs.length} · ${M.plainRels(x).length}`)),
        selection && !inDia && !IM.app.readOnly ? h('button', { class: 'ibtn ent-add', title: 'ins Diagramm setzen', onclick: () => IM.app.addToDiagram(x.key) }, '+') : null);
      listEl.append(row);
    };
    if (q) {
      M.list('Entities').filter(hit).sort(M.sortByName).forEach(x => item(x, 0));
    } else {
      const seen = new Set();
      const walk = (x, d) => { if (seen.has(x)) return; seen.add(x); item(x, d); x.kids.slice().sort(M.sortByName).forEach(k => walk(k, d + 1)); };
      M.list('Entities').filter(x => !x.sup).sort(M.sortByName).forEach(x => walk(x, 0));
      M.list('Entities').filter(x => !seen.has(x)).forEach(x => item(x, 0));
    }
    if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, q ? 'Keine Treffer.' : 'Noch keine Entitäten – Doppelklick ins Diagramm.'));
  }

  /* ---------------- Kategorien ---------------- */
  function renderCats() {
    const body = h('div', { class: 'side-body' });
    const hidden = IM.diagram.opts.hiddenCats;
    const ro = IM.app.readOnly;
    const cats = M.entityCats();
    const count = c => M.list('Entities').filter(x => x.category === c).length;
    for (const c of cats) {
      const color = M.catColor(c);
      const own = (Array.isArray(c.obj.additionalProps) ? c.obj.additionalProps : []).some(p => p && typeof p[IM.config.colorProp] === 'string');
      body.append(h('div', { class: 'cat' + (hidden.has(c.key) ? ' off' : '') },
        h('div', { class: 'cat-row' },
          h('input', { type: 'color', class: 'cat-color', value: color || '#ffffff', title: own ? 'Farbe' : color ? 'Farbe der Oberkategorie – ändern setzt eine eigene' : 'Farbe setzen',
            disabled: ro, onchange: ev => setColor(c, ev.target.value) }),
          h('input', { class: 'inp cat-name', 'data-f': 'cat-n-' + c.key, value: c.obj.name || '', disabled: ro, onchange: ev => M.setProp(c.key, 'name', ev.target.value.trim() || c.obj.name) }),
          h('span', { class: 'ct', title: 'Entitäten' }, String(count(c))),
          h('button', { class: 'ibtn', title: hidden.has(c.key) ? 'zeigen' : 'im Diagramm abblenden', onclick: () => { if (hidden.has(c.key)) hidden.delete(c.key); else hidden.add(c.key); IM.app.renderAll(false); } }, hidden.has(c.key) ? '◌' : '◉'),
          ro ? null : h('button', { class: 'ibtn cat-del', title: 'Kategorie löschen', onclick: () => IM.app.removeElement(c.key) }, '×')),
        h('textarea', { class: 'inp ta cat-desc', rows: 1, 'data-f': 'cat-d-' + c.key, value: c.obj.description || '', placeholder: 'Beschreibung', disabled: ro,
          onchange: ev => M.setProp(c.key, 'description', ev.target.value) }),
        c.parent ? h('div', { class: 'small muted' }, 'in ' + M.short(c.parent)) : null));
    }
    if (!cats.length) body.append(h('p', { class: 'small muted pad' }, 'Keine Kategorien für Entitäten (categoryType „Entity“).'));
    const others = M.list('Categories').length - cats.length;
    if (others) body.append(h('p', { class: 'small muted pad' }, `${others} weitere Kategorie(n) anderer Typen (z. B. Domain) – hier nicht gezeigt.`));
    root.append(body);
    root.append(h('div', { class: 'side-foot side-foot-btns' }, h('span', { class: 'small muted' }, 'Farbe: additionalProps.color'), h('span', { class: 'grow' }),
      ro ? null : h('button', { class: 'btn btn-p btn-s', onclick: () => M.create('Categories', { categoryType: 'Entity', additionalProps: [{ [IM.config.colorProp]: '#3ecdbc' }] }) }, '+ Kategorie')));
  }
  function setColor(c, value) {
    M.update(c.key, (o, ins) => {
      const ap = Array.isArray(o.additionalProps) ? o.additionalProps : null;
      const holder = ap && ap.find(p => p && typeof p[IM.config.colorProp] === 'string');
      if (holder) holder[IM.config.colorProp] = value;
      else if (ap) ap.push({ [IM.config.colorProp]: value });
      else ins(o, 'additionalProps', [{ [IM.config.colorProp]: value }]);
    });
  }

  /* ---------------- Befunde ---------------- */
  const NAMES = { error: 'Fehler', warn: 'Warnungen', hint: 'Hinweise' };
  function renderFindings() {
    const all = IM.app.findings();
    const acc = f => IM.checks.isAccepted(f);
    const counts = { error: 0, warn: 0, hint: 0 };
    let nAcc = 0;
    all.forEach(f => { if (acc(f)) nAcc++; else counts[f.level]++; });
    const body = h('div', { class: 'side-body' },
      h('div', { class: 'q-sum' }, Object.keys(counts).map(l => h('button', { class: 'q-f' + (state.levels[l] ? ' on' : ''), onclick: () => { state.levels[l] = !state.levels[l]; render(); } },
        h('span', { class: 'mk mk-' + l }), `${counts[l]} ${NAMES[l]}`))),
      nAcc ? h('label', { class: 'q-scope small' }, h('input', { type: 'checkbox', checked: state.accepted, onchange: ev => { state.accepted = ev.target.checked; render(); } }), ` quittierte zeigen (${nAcc})`) : null);
    const list = all.filter(f => state.levels[f.level] && (state.accepted || !acc(f)));
    if (!all.length) body.append(h('p', { class: 'small pad' }, 'Keine Befunde – gültig gemäss Schema und Modellierungsregeln.'));
    const ul = h('ul', { class: 'issues' });
    for (const f of list) {
      const e = M.entry(f.key);
      const a = acc(f);
      ul.append(h('li', { class: 'issue-li' + (a ? ' accepted' : '') },
        h('button', { class: 'issue', onclick: () => IM.app.pick(f.key === '#' ? null : f.key) },
          h('span', { class: 'mk mk-' + f.level }),
          h('span', { class: 'issue-l' }, e ? M.label(e) : 'Modell'),
          h('span', { class: 'issue-m' }, f.message, f.path ? h('span', { class: 'issue-p' }, `${f.source} · ${f.path}`) : null)),
        f.id && f.level !== 'error' && !IM.app.readOnly ? h('button', { class: 'ibtn issue-acc', title: a ? 'wieder öffnen' : 'quittieren (bewusst so gewollt)', onclick: () => IM.checks.setAccepted(f, !a) }, a ? '↺' : '✓') : null));
    }
    body.append(h('div', { class: 'issues-wrap' }, ul));
    root.append(body);
    const b = IM.build;
    root.append(h('div', { class: 'side-foot small muted' }, `Schema: ${IM.config.rootSchema}` + (b ? ` · Stand ${b.date.slice(0, 10)}` : '')));
  }

  return { mount, render, setTab, state };
})();
