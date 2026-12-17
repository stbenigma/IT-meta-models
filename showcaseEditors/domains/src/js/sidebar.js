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
  let root;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; state.global = ''; render(); };
  const tabOf = coll => coll === 'Categories' ? 'Categories' : 'Domains';
  const listOf = tab => tab === 'Categories' ? M.list('Categories').filter(c => c.shown) : M.list('Domains').slice().sort(M.sortByName);
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function render() {
    if (!root) return;
    const act = document.activeElement;
    const focused = act && act.classList.contains('side-search-inp');
    const gFocused = act && act.classList.contains('side-global-inp');
    clear(root);
    const gInp = h('input', { class: 'inp side-global-inp', type: 'search', value: state.global, disabled: !M.state.doc,
      placeholder: 'Domänen und Kategorien durchsuchen …', oninput: ev => { state.global = ev.target.value; render(); } });
    root.append(h('div', { class: 'side-global' }, gInp));
    const refocus = () => { if (gFocused) { gInp.focus(); gInp.setSelectionRange(gInp.value.length, gInp.value.length); } };
    const findings = visibleFindings();
    const errN = findings.filter(f => f.level === 'error').length;
    const warnN = findings.filter(f => f.level === 'warn').length;
    root.append(h('div', { class: 'side-tabs' }, TABS.map(t => h('button', {
      class: 'side-tab' + (state.tab === t.id ? ' on' : ''), onclick: () => setTab(t.id),
      title: t.id === 'findings' ? `${errN} Fehler, ${warnN} Warnungen` : null
    }, t.label, t.id === 'findings'
      ? (errN ? h('span', { class: 'mk mk-error' }) : warnN ? h('span', { class: 'mk mk-warn' }) : null)
      : h('span', { class: 'n' }, M.state.doc ? listOf(t.id).length : '')))));

    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }
    if (state.global.trim()) { renderGlobal(); refocus(); return; }
    if (state.tab === 'findings') { renderFindings(); refocus(); return; }

    const inp = h('input', {
      class: 'inp side-search-inp', type: 'search', value: state.query,
      placeholder: C[state.tab].label + ' suchen (Name, ID' + (state.tab === 'Domains' ? ', Typ' : '') + ')',
      oninput: ev => { state.query = ev.target.value; renderList(listEl); }
    });
    const listEl = h('div', { class: 'side-list' });
    root.append(h('div', { class: 'side-body' }, h('div', { class: 'side-search' }, inp), listEl));
    renderList(listEl);
    root.append(h('div', { class: 'side-foot side-foot-btns' },
      h('button', { class: 'btn ' + (state.tab === 'Domains' ? 'btn-p' : 'btn-g'), onclick: () => DE.app.createDomain() }, '+ Domäne'),
      h('button', { class: 'btn ' + (state.tab === 'Categories' ? 'btn-p' : 'btn-g'), onclick: () => DE.app.createCategory() }, '+ Kategorie')));
    if (state.tab === 'Categories') root.append(h('div', { class: 'side-note small muted' }, 'Gezeigt werden nur Kategorien, die eine Domäne verwendet (mit ihren übergeordneten).'));
    if (focused) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    refocus();
  }

  /** Befunde: wahlweise nur die zu Domänen/Kategorien/Modell (Schema-Fehler in Entitäten usw. ausblenden) */
  function visibleFindings() {
    const all = DE.app.findings();
    if (!state.scope) return all;
    return all.filter(f => { const e = M.entry(f.key); return !e || M.editable(e); });
  }

  const haystack = e => [e.obj.name, e.id, e.coll === 'Domains' ? e.obj.domainType : '', e.obj.technicalName].filter(Boolean).join(' ');

  function renderGlobal() {
    const q = norm(state.global.trim());
    const body = h('div', { class: 'side-body' });
    const sel = DE.app.selected();
    let n = 0;
    for (const t of TABS) {
      if (t.id === 'findings') continue;
      const hits = listOf(t.id).filter(e => norm(haystack(e)).includes(q));
      if (!hits.length) continue;
      n += hits.length;
      body.append(h('div', { class: 'g-head' }, `${t.label} (${hits.length})`));
      for (const e of hits) body.append(h('button', {
        class: 'ent-item' + (e.key === sel ? ' on' : ''), title: e.id || '',
        onclick: () => { state.tab = t.id; DE.app.select(e.key, { center: true }); }
      }, h('span', { class: 'kind kind-' + e.kind }, C[e.coll].single), h('span', { class: 'nm' }, highlight(M.label(e), state.global.trim()))));
    }
    if (!n) body.append(h('p', { class: 'small muted pad' }, 'Keine Treffer.'));
    root.append(body);
    root.append(h('div', { class: 'side-foot small muted' }, `${n} Treffer · Feld leeren für die Reiter`));
  }

  function renderList(listEl) {
    clear(listEl);
    const q = norm(state.query.trim());
    const items = listOf(state.tab);
    const match = e => !q || norm(haystack(e)).includes(q);
    const sel = DE.app.selected();
    const findings = DE.app.findings();
    const mark = e => { const f = findings.find(x => x.key === e.key && x.level !== 'hint'); return f ? h('span', { class: 'mk mk-' + f.level }) : null; };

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

  function highlight(text, q) {
    if (!q) return text;
    const i = norm(text).indexOf(norm(q));
    if (i < 0) return text;
    return [text.slice(0, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length)];
  }

  function renderFindings() {
    const findings = visibleFindings();
    const hidden = DE.app.findings().length - findings.length;
    const counts = { error: 0, warn: 0, hint: 0 };
    findings.forEach(f => counts[f.level]++);
    const names = { error: 'Fehler', warn: 'Warnungen', hint: 'Hinweise' };
    const body = h('div', { class: 'side-body' },
      h('div', { class: 'q-sum' }, Object.keys(counts).map(l => h('button', {
        class: 'q-f' + (state.levels[l] ? ' on' : ''), onclick: () => { state.levels[l] = !state.levels[l]; render(); }
      }, h('span', { class: 'mk mk-' + l }), `${counts[l]} ${names[l]}`))),
      h('label', { class: 'q-scope small' }, h('input', { type: 'checkbox', checked: !state.scope, onchange: ev => { state.scope = !ev.target.checked; render(); } }),
        ` auch Befunde ausserhalb Domains/Categories (${state.scope ? hidden : DE.app.findings().filter(f => { const e = M.entry(f.key); return e && !M.editable(e); }).length})`));
    if (!findings.length) body.append(h('p', { class: 'small pad' }, 'Keine Befunde – gültig gemäss Schema und semantischen Prüfungen.'));
    const ul = h('ul', { class: 'issues' });
    for (const f of findings.filter(x => state.levels[x.level])) {
      const e = M.entry(f.key);
      const own = !e || M.editable(e);
      ul.append(h('li', null, h('button', { class: 'issue' + (own ? '' : ' foreign'), onclick: () => own && DE.app.select(f.key === '#' ? null : f.key, { center: true }) },
        h('span', { class: 'mk mk-' + f.level }),
        h('span', { class: 'issue-l' }, e ? M.label(e) : 'Modell'),
        h('span', { class: 'issue-m' }, f.message, f.path ? h('span', { class: 'issue-p' }, f.path + (own ? '' : ' · nicht in diesem Editor')) : null))));
    }
    body.append(h('div', { class: 'issues-wrap' }, ul));
    root.append(body);
    root.append(h('div', { class: 'side-foot small muted' }, `Schema: ${DE.config.rootSchema}` + (DE.build ? ` · Stand ${DE.build.date.slice(0, 10)}` : '')));
  }

  return { mount, render, setTab, state, tabOf, visibleFindings };
})();
