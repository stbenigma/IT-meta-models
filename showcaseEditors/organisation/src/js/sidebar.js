/*
 * sidebar.js – linke Spalte: Org-Einheiten (Baum über parent), Stellen (Baum über reportsTo), Rollen, Personen,
 * Regeln (Rechte und Verantwortlichkeiten) – je durchsuchbar – und Befunde.
 * Klick auf einen Eintrag wählt das Element und zeigt es im Diagramm mittig.
 */
window.OE = window.OE || {};

OE.sidebar = (function () {
  const M = OE.model;
  const C = OE.config.collections;
  const { h, clear } = FY.util;
  const TABS = [
    { id: 'OrgUnits', label: 'Einheiten' },
    { id: 'Posts', label: 'Stellen' },
    { id: 'Roles', label: 'Rollen' },
    { id: 'Persons', label: 'Personen' },
    { id: 'Rules', label: 'Regeln' },
    { id: 'findings', label: 'Befunde' }
  ];
  const state = { tab: 'OrgUnits', query: '', global: '', levels: { error: true, warn: true, hint: false } };
  const P = FY.sidepanel.create({ model: M, render: () => render(), selected: () => OE.app.selected(), rootSchema: OE.config.rootSchema, build: () => OE.build });
  const { norm, highlight } = P;
  let root;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; state.global = ''; render(); };
  const tabOf = coll => (coll === 'Rights' || coll === 'Responsibilities') ? 'Rules' : coll;
  const listOf = tab => tab === 'Rules' ? [...M.list('Rights'), ...M.list('Responsibilities')] : M.list(tab);

  function render() {
    if (!root) return;
    P.keepFocus(root, draw);
  }
  function draw() {
    clear(root);
    // Suche über alle Typen (oberhalb der Reiter); solange sie Text enthält, ersetzt die Trefferliste den Reiterinhalt
    P.globalSearch(root, state, { placeholder: 'Alle Elemente durchsuchen …' });
    const findings = OE.app.findings();
    root.append(P.tabs(TABS, state, id => listOf(id).length, findings));

    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }
    if (state.global.trim()) {
      P.globalHits(root, state, { tabs: TABS, listOf, haystack, kind: e => C[e.coll].single, label: e => M.label(e) + (e.obj.alias ? ` (${e.obj.alias})` : ''),
        onPick: e => OE.app.select(e.key, { center: true }), foot: ' in allen Typen' });
      return;
    }
    if (state.tab === 'findings') {
      P.findings(root, state, { list: findings, all: findings, empty: 'Keine Befunde – Modell ist gültig gemäss Schema und semantischen Prüfungen.',
        onPick: f => OE.app.select(f.key === '#' ? null : f.key, { center: true }) });
      return;
    }

    const inp = h('input', {
      class: 'inp side-search-inp', type: 'search', 'data-f': 'side-q', value: state.query,
      placeholder: (state.tab === 'Rules' ? 'Regeln' : C[state.tab].label) + ' suchen (Name, ID' + (state.tab === 'Persons' ? ', alias, E-Mail' : '') + ')',
      oninput: ev => { state.query = ev.target.value; renderList(listEl); }
    });
    const listEl = h('div', { class: 'side-list' });
    root.append(h('div', { class: 'side-body' }, h('div', { class: 'side-search' }, inp), listEl));
    renderList(listEl);
    root.append(h('div', { class: 'side-foot side-foot-btns' }, state.tab === 'Rules'
      ? [h('button', { class: 'btn btn-p', onclick: () => OE.app.createRule('Rights') }, '+ Recht'),
        h('button', { class: 'btn btn-p', onclick: () => OE.app.createRule('Responsibilities') }, '+ Verantwortlichkeit')]
      : h('button', { class: 'btn btn-p btn-w', onclick: () => OE.app.createElement(state.tab) }, '+ ' + C[state.tab].single)));
  }

  /** Text, in dem gesucht wird */
  function haystack(e) {
    const o = e.obj;
    if (e.coll === 'Rights' || e.coll === 'Responsibilities') return [M.label(e), ...(o.elements || []).map(String), ...e.ext.map(v => OE.diagram.refLabel(v))].join(' ');
    return [o.name, e.id, o.firstName, o.alias, o.eMail].filter(Boolean).join(' ');
  }
  /** Hierarchie je Liste: Einheiten über parent, Stellen über reportsTo, sonst flach */
  function kidsOf(e) {
    if (e.coll === 'OrgUnits') return e.cyclic ? [] : e.children;
    if (e.coll === 'Posts') return e.reports;
    return [];
  }
  function parentOf(e) {
    if (e.coll === 'OrgUnits') return e.cyclic ? null : e.parent;
    if (e.coll === 'Posts') return e.reportsTo;
    return null;
  }

  function renderList(listEl) {
    clear(listEl);
    const q = state.query.trim();
    const items = listOf(state.tab);
    const match = e => !q || norm(haystack(e)).includes(norm(q));
    const visible = new Set();
    for (const e of items) if (match(e)) { visible.add(e); let p = parentOf(e); const seen = new Set([e]); while (p && !seen.has(p)) { visible.add(p); seen.add(p); p = parentOf(p); } }
    const sel = OE.app.selected();
    const findings = OE.app.findings();
    const done = new Set();
    const row = (e, depth) => {
      if (!visible.has(e) || done.has(e)) return;
      done.add(e);
      listEl.append(h('button', {
        class: 'ent-item' + (e.key === sel ? ' on' : '') + (q && !match(e) ? ' ctx' : ''),
        style: { paddingLeft: (14 + depth * 16) + 'px' }, title: e.id || '',
        onclick: () => OE.app.select(e.key, { center: true })
      },
      depth ? h('span', { class: 'ent-tree' }) : null,
      e.coll === 'Rights' || e.coll === 'Responsibilities' ? h('span', { class: 'kind kind-' + e.kind }, e.coll === 'Rights' ? 'R' : 'V') : null,
      h('span', { class: 'nm' }, highlight(M.label(e) + (e.coll === 'Persons' && e.obj.alias ? ` (${e.obj.alias})` : ''), q)),
      P.mark(e, findings),
      h('span', { class: 'ct', title: countTitle(e) }, count(e))));
      kidsOf(e).forEach(c => row(c, depth + 1));
    };
    items.filter(e => !parentOf(e)).forEach(e => row(e, 0));
    items.forEach(e => row(e, 0)); // Reste (Zyklen)
    if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, q ? 'Keine Treffer.' : 'Noch keine Einträge.'));
  }

  function count(e) {
    switch (e.coll) {
      case 'OrgUnits': return M.list('Persons').filter(p => p.units.includes(e)).length || '';
      case 'Posts': return e.holders.length || '';
      case 'Roles': return (e.heldByPosts.length + e.heldByPersons.length) || '';
      case 'Persons': return e.posts.length || '';
      default: return (e.obj.elements || []).length || '';
    }
  }
  function countTitle(e) {
    return { OrgUnits: 'Personen in dieser Einheit', Posts: 'Personen auf dieser Stelle', Roles: 'Stellen und Personen mit dieser Rolle', Persons: 'Stellen' }[e.coll] || 'Ziel-Elemente';
  }

  return { mount, render, setTab, state, tabOf };
})();
