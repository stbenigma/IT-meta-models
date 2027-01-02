/*
 * sidebar.js – linke Spalte: Kategorien, Organisationen, Sources (je als Baum, durchsuchbar), Suche über alle
 * Typen und Befunde. Klick auf einen Eintrag wählt das Element und zeigt es im Diagramm mittig.
 * Suche, Reiter und Befunde: common/js/sidepanel.js.
 */
window.SE = window.SE || {};

SE.sidebar = (function () {
  const M = SE.model;
  const C = SE.config.collections;
  const { h, clear } = FY.util;
  const TABS = [
    { id: 'Categories', label: 'Kategorien' },
    { id: 'Organisations', label: 'Organisationen' },
    { id: 'Sources', label: 'Sources' },
    { id: 'findings', label: 'Befunde' }
  ];
  const state = { tab: 'Sources', query: '', global: '', levels: { error: true, warn: true, hint: false } };
  const P = FY.sidepanel.create({ model: M, render: () => render(), selected: () => SE.app.selected(), rootSchema: SE.config.rootSchema, build: () => SE.build });
  const { norm, highlight } = P;
  let root;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; state.global = ''; render(); };
  const haystack = e => [e.obj.name, e.id].filter(Boolean).join(' ');

  function render() {
    if (!root) return;
    P.keepFocus(root, draw);
  }
  function draw() {
    clear(root);
    P.globalSearch(root, state, { placeholder: 'Alle Elemente durchsuchen …' });
    const findings = SE.app.findings();
    root.append(P.tabs(TABS, state, id => M.list(id).length, findings));

    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }
    if (state.global.trim()) {
      P.globalHits(root, state, { tabs: TABS, listOf: id => M.list(id), haystack, kind: e => C[e.coll].single,
        onPick: e => SE.app.select(e.key, { center: true }), foot: ' in allen Typen' });
      return;
    }
    if (state.tab === 'findings') {
      P.findings(root, state, { list: findings, all: findings, empty: 'Keine Befunde – Modell ist gültig gemäss Schema und semantischen Prüfungen.',
        onPick: f => SE.app.select(f.key === '#' ? null : f.key, { center: true }) });
      return;
    }

    const inp = h('input', {
      class: 'inp side-search-inp', type: 'search', 'data-f': 'side-q', placeholder: C[state.tab].label + ' suchen (Name, ID)', value: state.query,
      oninput: ev => { state.query = ev.target.value; renderList(listEl); }
    });
    const listEl = h('div', { class: 'side-list' });
    root.append(h('div', { class: 'side-body' }, h('div', { class: 'side-search' }, inp), listEl));
    renderList(listEl);
    root.append(h('div', { class: 'side-foot' },
      h('button', { class: 'btn btn-p btn-w', onclick: () => SE.app.createElement(state.tab) }, '+ ' + C[state.tab].single)));
  }

  /** Baum der gewählten Liste; bei Suche: Treffer samt Vorfahren. */
  function renderList(listEl) {
    clear(listEl);
    const coll = state.tab;
    const q = state.query.trim();
    const items = M.list(coll);
    const match = e => !q || norm(haystack(e)).includes(norm(q));
    const visible = new Set();
    for (const e of items) if (match(e)) { visible.add(e); let p = e.parent; const seen = new Set(); while (p && !seen.has(p)) { visible.add(p); seen.add(p); p = p.parent; } }
    const sel = SE.app.selected();
    const roots = items.filter(e => !e.parent || e.cyclic);
    const findings = SE.app.findings();
    const row = (e, depth) => {
      if (!visible.has(e)) return;
      listEl.append(h('button', {
        class: 'ent-item' + (e.key === sel ? ' on' : '') + (q && !match(e) ? ' ctx' : ''),
        style: { paddingLeft: (14 + depth * 16) + 'px' },
        title: e.id || '', onclick: () => SE.app.select(e.key, { center: true })
      },
      depth ? h('span', { class: 'ent-tree' }) : null,
      h('span', { class: 'nm' }, highlight(M.label(e), q)),
      P.mark(e, findings),
      h('span', { class: 'ct', title: countTitle(e) }, count(e))));
      if (!e.cyclic) e.children.forEach(c => row(c, depth + 1));
    };
    roots.forEach(e => row(e, 0));
    if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, q ? 'Keine Treffer.' : `Noch keine ${C[coll].label}.`));
  }

  function count(e) {
    if (e.coll === 'Categories') return [...M.state.entries.values()].filter(x => x.category === e).length;
    if (e.coll === 'Organisations') return M.list('Sources').filter(x => x.organisation === e).length;
    return e.children.length || '';
  }
  function countTitle(e) {
    if (e.coll === 'Categories') return 'direkt zugeordnete Elemente und Unterkategorien';
    if (e.coll === 'Organisations') return 'zugeordnete Sources';
    return 'Unterquellen';
  }

  return { mount, render, setTab, state };
})();
