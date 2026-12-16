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
  let root;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; state.global = ''; render(); };
  const tabOf = coll => (coll === 'Rights' || coll === 'Responsibilities') ? 'Rules' : coll;
  const listOf = tab => tab === 'Rules' ? [...M.list('Rights'), ...M.list('Responsibilities')] : M.list(tab);

  function render() {
    if (!root) return;
    const act = document.activeElement;
    const focused = act && act.classList.contains('side-search-inp');
    const gFocused = act && act.classList.contains('side-global-inp');
    clear(root);
    // Suche über alle Typen (oberhalb der Reiter); solange sie Text enthält, ersetzt die Trefferliste den Reiterinhalt
    const gInp = h('input', { class: 'inp side-global-inp', type: 'search', value: state.global, disabled: !M.state.doc,
      placeholder: 'Alle Elemente durchsuchen …', oninput: ev => { state.global = ev.target.value; render(); } });
    root.append(h('div', { class: 'side-global' }, gInp));
    const refocus = () => { if (gFocused) { gInp.focus(); gInp.setSelectionRange(gInp.value.length, gInp.value.length); } };
    const findings = OE.app.findings();
    const errN = findings.filter(f => f.level === 'error').length;
    const warnN = findings.filter(f => f.level === 'warn').length;
    root.append(h('div', { class: 'side-tabs' }, TABS.map(t => h('button', {
      class: 'side-tab' + (state.tab === t.id ? ' on' : ''), onclick: () => setTab(t.id),
      title: t.id === 'findings' ? `${errN} Fehler, ${warnN} Warnungen` : null
    }, t.label, t.id === 'findings'
      ? (errN ? h('span', { class: 'mk mk-error' }) : warnN ? h('span', { class: 'mk mk-warn' }) : null)
      : h('span', { class: 'n' }, listOf(t.id).length)))));

    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }
    if (state.global.trim()) { renderGlobal(); refocus(); return; }
    if (state.tab === 'findings') { renderFindings(findings); refocus(); return; }

    const inp = h('input', {
      class: 'inp side-search-inp', type: 'search', value: state.query,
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
    if (focused) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    refocus();
  }

  /** Treffer der Suche über alle Typen, gruppiert nach Typ (Reihenfolge der Reiter) */
  function renderGlobal() {
    const q = state.global.trim().toLowerCase();
    const body = h('div', { class: 'side-body' });
    const sel = OE.app.selected();
    let n = 0;
    for (const t of TABS) {
      if (t.id === 'findings') continue;
      const hits = listOf(t.id).filter(e => haystack(e).toLowerCase().includes(q));
      if (!hits.length) continue;
      n += hits.length;
      body.append(h('div', { class: 'g-head' }, `${t.label} (${hits.length})`));
      for (const e of hits) body.append(h('button', {
        class: 'ent-item' + (e.key === sel ? ' on' : ''), title: e.id || '',
        onclick: () => { state.tab = t.id; OE.app.select(e.key, { center: true }); }
      }, h('span', { class: 'kind kind-' + e.kind }, C[e.coll].single), h('span', { class: 'nm' }, highlight(M.label(e) + (e.obj.alias ? ` (${e.obj.alias})` : ''), q))));
    }
    if (!n) body.append(h('p', { class: 'small muted pad' }, 'Keine Treffer.'));
    root.append(body);
    root.append(h('div', { class: 'side-foot small muted' }, `${n} Treffer in allen Typen · Feld leeren für die Reiter`));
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
    const q = state.query.trim().toLowerCase();
    const items = listOf(state.tab);
    const match = e => !q || haystack(e).toLowerCase().includes(q);
    const visible = new Set();
    for (const e of items) if (match(e)) { visible.add(e); let p = parentOf(e); const seen = new Set([e]); while (p && !seen.has(p)) { visible.add(p); seen.add(p); p = parentOf(p); } }
    const sel = OE.app.selected();
    const findings = OE.app.findings();
    const done = new Set();
    const row = (e, depth) => {
      if (!visible.has(e) || done.has(e)) return;
      done.add(e);
      const f = findings.find(x => x.key === e.key && x.level !== 'hint');
      listEl.append(h('button', {
        class: 'ent-item' + (e.key === sel ? ' on' : '') + (q && !match(e) ? ' ctx' : ''),
        style: { paddingLeft: (14 + depth * 16) + 'px' }, title: e.id || '',
        onclick: () => OE.app.select(e.key, { center: true })
      },
      depth ? h('span', { class: 'ent-tree' }) : null,
      e.coll === 'Rights' || e.coll === 'Responsibilities' ? h('span', { class: 'kind kind-' + e.kind }, e.coll === 'Rights' ? 'R' : 'V') : null,
      h('span', { class: 'nm' }, highlight(M.label(e) + (e.coll === 'Persons' && e.obj.alias ? ` (${e.obj.alias})` : ''), q)),
      f ? h('span', { class: 'mk mk-' + f.level }) : null,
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

  function highlight(text, q) {
    if (!q) return text;
    const i = text.toLowerCase().indexOf(q);
    if (i < 0) return text;
    return [text.slice(0, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length)];
  }

  function renderFindings(findings) {
    const counts = { error: 0, warn: 0, hint: 0 };
    findings.forEach(f => counts[f.level]++);
    const names = { error: 'Fehler', warn: 'Warnungen', hint: 'Hinweise' };
    const body = h('div', { class: 'side-body' },
      h('div', { class: 'q-sum' }, Object.keys(counts).map(l => h('button', {
        class: 'q-f' + (state.levels[l] ? ' on' : ''), onclick: () => { state.levels[l] = !state.levels[l]; render(); }
      }, h('span', { class: 'mk mk-' + l }), `${counts[l]} ${names[l]}`))));
    if (!findings.length) body.append(h('p', { class: 'small pad' }, 'Keine Befunde – Modell ist gültig gemäss Schema und semantischen Prüfungen.'));
    const ul = h('ul', { class: 'issues' });
    for (const f of findings.filter(x => state.levels[x.level])) {
      const e = M.entry(f.key);
      ul.append(h('li', null, h('button', { class: 'issue', onclick: () => OE.app.select(f.key === '#' ? null : f.key, { center: true }) },
        h('span', { class: 'mk mk-' + f.level }),
        h('span', { class: 'issue-l' }, e ? M.label(e) : 'Modell'),
        h('span', { class: 'issue-m' }, f.message, f.path ? h('span', { class: 'issue-p' }, f.path) : null))));
    }
    body.append(h('div', { class: 'issues-wrap' }, ul));
    root.append(body);
    root.append(h('div', { class: 'side-foot small muted' }, `Schema: ${OE.config.rootSchema}` + (OE.build ? ` · Stand ${OE.build.date.slice(0, 10)}` : '')));
  }

  return { mount, render, setTab, state, tabOf };
})();
