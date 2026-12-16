/*
 * sidebar.js – linke Spalte: Kategorien, Organisationen, Sources (je als Baum, durchsuchbar) und Befunde.
 * Klick auf einen Eintrag wählt das Element und zeigt es im Diagramm mittig.
 */
window.SE = window.SE || {};

SE.sidebar = (function () {
  const M = SE.model;
  const C = SE.config.collections;
  const { h, clear } = SE.util;
  const TABS = [
    { id: 'Categories', label: 'Kategorien' },
    { id: 'Organisations', label: 'Organisationen' },
    { id: 'Sources', label: 'Sources' },
    { id: 'findings', label: 'Befunde' }
  ];
  const state = { tab: 'Sources', query: '', levels: { error: true, warn: true, hint: false } };
  let root;

  function mount(el) { root = el; }

  function setTab(t) { state.tab = t; render(); }

  function render() {
    if (!root) return;
    const focused = document.activeElement && document.activeElement.classList.contains('side-search-inp');
    clear(root);
    const findings = SE.app.findings();
    const errN = findings.filter(f => f.level === 'error').length;
    const warnN = findings.filter(f => f.level === 'warn').length;
    root.append(h('div', { class: 'side-tabs' }, TABS.map(t => h('button', {
      class: 'side-tab' + (state.tab === t.id ? ' on' : ''), onclick: () => setTab(t.id),
      title: t.id === 'findings' ? `${errN} Fehler, ${warnN} Warnungen` : null
    }, t.label, t.id === 'findings'
      ? (errN ? h('span', { class: 'mk mk-error' }) : warnN ? h('span', { class: 'mk mk-warn' }) : null)
      : h('span', { class: 'n' }, M.list(t.id).length)))));

    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }

    if (state.tab === 'findings') { renderFindings(findings); return; }

    const inp = h('input', {
      class: 'inp side-search-inp', type: 'search', placeholder: C[state.tab].label + ' suchen (Name, ID)', value: state.query,
      oninput: ev => { state.query = ev.target.value; renderList(listEl); }
    });
    const listEl = h('div', { class: 'side-list' });
    root.append(h('div', { class: 'side-body' }, h('div', { class: 'side-search' }, inp), listEl));
    renderList(listEl);
    root.append(h('div', { class: 'side-foot' },
      h('button', { class: 'btn btn-p btn-w', onclick: () => SE.app.createElement(state.tab) }, '+ ' + C[state.tab].single)));
    if (focused) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }

  /** Baum der gewählten Collection; bei Suche: Treffer samt Vorfahren. */
  function renderList(listEl) {
    clear(listEl);
    const coll = state.tab;
    const q = state.query.trim().toLowerCase();
    const items = M.list(coll);
    const match = e => !q || (e.obj.name || '').toLowerCase().includes(q) || (e.id || '').toLowerCase().includes(q);
    const visible = new Set();
    for (const e of items) if (match(e)) { visible.add(e); let p = e.parent; const seen = new Set(); while (p && !seen.has(p)) { visible.add(p); seen.add(p); p = p.parent; } }
    const sel = SE.app.selected();
    const roots = items.filter(e => !e.parent || e.cyclic);
    const findings = SE.app.findings();
    const row = (e, depth) => {
      if (!visible.has(e)) return;
      const f = findings.find(x => x.key === e.key && x.level !== 'hint');
      listEl.append(h('button', {
        class: 'ent-item' + (e.key === sel ? ' on' : '') + (q && !match(e) ? ' ctx' : ''),
        style: { paddingLeft: (14 + depth * 16) + 'px' },
        title: e.id || '', onclick: () => SE.app.select(e.key, { center: true })
      },
      depth ? h('span', { class: 'ent-tree' }) : null,
      h('span', { class: 'nm' }, highlight(M.label(e), q)),
      f ? h('span', { class: 'mk mk-' + f.level }) : null,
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
    const shown = findings.filter(f => state.levels[f.level]);
    if (!findings.length) body.append(h('p', { class: 'small pad' }, 'Keine Befunde – Modell ist gültig gemäss Schema und semantischen Prüfungen.'));
    const ul = h('ul', { class: 'issues' });
    for (const f of shown) {
      const e = M.entry(f.key);
      ul.append(h('li', null, h('button', { class: 'issue', onclick: () => SE.app.select(f.key === '#' ? null : f.key, { center: true }) },
        h('span', { class: 'mk mk-' + f.level }),
        h('span', { class: 'issue-l' }, e ? M.label(e) : 'Modell'),
        h('span', { class: 'issue-m' }, f.message, f.path ? h('span', { class: 'issue-p' }, f.path) : null))));
    }
    body.append(h('div', { class: 'issues-wrap' }, ul));
    root.append(body);
    root.append(h('div', { class: 'side-foot small muted' }, `Schema: ${SE.config.rootSchema}` + (SE.build ? ` · Stand ${SE.build.date.slice(0, 10)}` : '')));
  }

  return { mount, render, setTab, state };
})();
