/*
 * sidebar.js – linke Spalte: Suche über alles, Reiter Domänen (alphabetisch), Kategorien (Baum über parent, nur die
 * im Diagramm gezeigten) und Befunde. Klick auf einen Eintrag wählt das Element und zeigt es im Diagramm mittig.
 */
window.DE = window.DE || {};

DE.sidebar = (function () {
  const M = DE.model;
  const C = DE.config.collections;
  const { h, clear } = FY.util;
  const TABS = [
    { id: 'Domains', label: 'Domänen' },
    { id: 'Categories', label: 'Kategorien' },
    { id: 'findings', label: 'Befunde' }
  ];
  const state = { tab: 'Domains', query: '', global: '', levels: { error: true, warn: true, hint: false }, scope: true };
  const P = FY.sidepanel.create({ model: M, render: () => render(), selected: () => DE.app.selected(), rootSchema: DE.config.rootSchema, build: () => DE.build });
  const { norm, highlight } = P;
  let root;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; state.global = ''; render(); };
  const tabOf = coll => coll === 'Categories' ? 'Categories' : 'Domains';
  const listOf = tab => tab === 'Categories' ? M.list('Categories').filter(c => c.shown) : M.list('Domains').slice().sort(M.sortByName);

  function render() {
    if (!root) return;
    P.keepFocus(root, draw);
  }
  function draw() {
    clear(root);
    P.globalSearch(root, state, { placeholder: 'Domänen und Kategorien durchsuchen …' });
    const findings = visibleFindings();
    root.append(P.tabs(TABS, state, id => listOf(id).length, findings));

    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }
    if (state.global.trim()) {
      P.globalHits(root, state, { tabs: TABS, listOf, haystack, kind: e => C[e.coll].single, onPick: e => DE.app.select(e.key, { center: true }) });
      return;
    }
    if (state.tab === 'findings') {
      P.findings(root, state, { list: findings, all: DE.app.findings(), inScope, scopeLabel: 'Domains/Categories', foreignNote: ' · nicht in diesem Editor',
        onPick: (f, own) => own && DE.app.select(f.key === '#' ? null : f.key, { center: true }) });
      return;
    }

    const inp = h('input', {
      class: 'inp side-search-inp', type: 'search', 'data-f': 'side-q', value: state.query,
      placeholder: C[state.tab].label + ' suchen (Name, ID' + (state.tab === 'Domains' ? ', Typ' : '') + ')',
      oninput: ev => { state.query = ev.target.value; renderList(listEl); }
    });
    const listEl = h('div', { class: 'side-list' });
    root.append(h('div', { class: 'side-body' }, h('div', { class: 'side-search' }, inp), listEl));
    renderList(listEl);
    root.append(h('div', { class: 'side-foot side-foot-btns' },
      h('button', { class: 'btn ' + (state.tab === 'Domains' ? 'btn-p' : 'btn-g'), onclick: () => DE.app.createDomain() }, '+ Domäne'),
      h('button', { class: 'btn ' + (state.tab === 'Categories' ? 'btn-p' : 'btn-g'), onclick: () => DE.app.createCategory() }, '+ Kategorie')));
    if (state.tab === 'Categories') root.append(h('div', { class: 'side-note small muted' }, 'Gezeigt werden Kategorien vom Typ Domain und solche, die eine Domäne verwendet (mit ihren übergeordneten).'));
  }

  /** Befunde: wahlweise nur die zu Domänen/Kategorien/Modell (Schema-Fehler in Entitäten usw. ausblenden) */
  const inScope = f => { const e = M.entry(f.key); return !e || M.editable(e); };
  const visibleFindings = () => state.scope ? DE.app.findings().filter(inScope) : DE.app.findings();

  const haystack = e => [e.obj.name, e.id, e.coll === 'Domains' ? e.obj.domainType : '', e.obj.technicalName].filter(Boolean).join(' ');

  function renderList(listEl) {
    clear(listEl);
    const q = norm(state.query.trim());
    const items = listOf(state.tab);
    const match = e => !q || norm(haystack(e)).includes(q);
    const sel = DE.app.selected();
    const findings = DE.app.findings();
    const mark = e => P.mark(e, findings);

    if (state.tab === 'Domains') {
      for (const e of items) {
        if (!match(e)) continue;
        listEl.append(h('button', { class: 'ent-item' + (e.key === sel ? ' on' : ''), title: e.id || '', onclick: () => DE.app.select(e.key, { center: true }) },
          h('span', { class: 'tbar', style: { background: DE.config.typeColors[e.obj.domainType] || '#CECECC' } }),
          h('span', { class: 'nm' }, highlight(M.label(e), state.query.trim())),
          h('span', { class: 'ty' }, e.obj.domainType || '?'),
          mark(e),
          h('span', { class: 'ct', title: 'Attribute mit dieser Domäne' }, e.attrs.length || '')));
      }
    } else {
      // Baum; bei Suche bleiben die Vorfahren eines Treffers als Kontext sichtbar
      const visible = new Set();
      for (const e of items) if (match(e)) { visible.add(e); M.ancestors(e).forEach(a => visible.add(a)); }
      const done = new Set();
      const row = (e, depth) => {
        if (!visible.has(e) || done.has(e)) return;
        done.add(e);
        const col = DE.diagram.catColor(e);
        listEl.append(h('button', {
          class: 'ent-item' + (e.key === sel ? ' on' : '') + (q && !match(e) ? ' ctx' : ''),
          style: { paddingLeft: (14 + depth * 16) + 'px' }, title: e.id || '', onclick: () => DE.app.select(e.key, { center: true })
        },
        depth ? h('span', { class: 'ent-tree' }) : null,
        h('span', { class: 'csw', style: col ? { background: col } : null }),
        h('span', { class: 'nm' }, highlight(M.label(e), state.query.trim())),
        mark(e),
        h('span', { class: 'ct', title: 'Domänen (mit Unterkategorien)' }, M.domainsDeep(e).length || '')));
        e.children.slice().sort(M.sortByName).forEach(c => row(c, depth + 1));
      };
      items.filter(e => !e.parent).sort(M.sortByName).forEach(e => row(e, 0));
      items.slice().sort(M.sortByName).forEach(e => row(e, 0));
    }
    if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, q ? 'Keine Treffer.' : 'Noch keine Einträge.'));
  }

  return { mount, render, setTab, state, tabOf, visibleFindings };
})();
