/*
 * sidebar.js – linke Spalte.
 *   Attribute   alle Attribute der Datei, filterbar nach (Teil-)Namen und nach Entität (Teil des Namens oder Auswahl);
 *               wahlweise nach Entität gruppiert. Klick → Attribut wählen, Entität erscheint in der Mitte.
 *   Entitäten   alle Entitäten (und Gruppen-Domänen mit Teilen), Klick → Entität in der Mitte zeigen.
 *   Befunde     wie in den anderen Showcase-Editoren.
 *
 * Reiterleiste, Befunde, Suche und Hervorhebung kommen aus common/js/sidepanel.js (FY.sidepanel).
 */
window.AE = window.AE || {};

AE.sidebar = (function () {
  const M = AE.model;
  const { h, clear } = FY.util;
  const TABS = [
    { id: 'attrs', label: 'Attribute' },
    { id: 'ents', label: 'Entitäten' },
    { id: 'findings', label: 'Befunde' }
  ];
  const state = { tab: 'attrs', query: '', ent: '', group: true, entQuery: '', levels: { error: true, warn: true, hint: false }, scope: true };
  const P = FY.sidepanel.create({ model: M, render: () => render(), selected: () => AE.app.selected(), rootSchema: AE.config.rootSchema, build: () => AE.build });
  const { norm, highlight } = P;
  let root;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; render(); };
  const ownerName = a => a.owner ? M.label(a.owner) : '(ohne Entität)';

  function render() {
    if (!root) return;
    P.keepFocus(root, draw);
  }
  function draw() {
    clear(root);
    const findings = visibleFindings();
    root.append(P.tabs(TABS, state, t => t === 'attrs' ? M.list('Attributes').length : M.list('Entities').length, findings));
    if (!M.state.doc) root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.')));
    else if (state.tab === 'findings') P.findings(root, state, { list: findings, all: AE.app.findings(), inScope, scopeLabel: 'Attribute/Schlüssel',
      label: (e) => e.coll === 'Attributes' ? M.qualified(e) : M.label(e), onPick: f => AE.app.pick(f.key === '#' ? null : f.key) });
    else if (state.tab === 'ents') renderEntities();
    else renderAttributes();
  }

  /* ---------------- Attribute ---------------- */
  /** Filter: Name/ID/shortDescr enthält query; Entität: exakter Schlüssel (Auswahl) oder Teil des Entitätsnamens */
  function filtered() {
    const q = norm(state.query.trim()), eq = state.ent.trim();
    const exact = eq && M.entry(eq);
    return M.list('Attributes').filter(a => {
      if (q && !norm([a.obj.name, a.id, a.obj.shortDescr].filter(Boolean).join(' ')).includes(q)) return false;
      if (!eq) return true;
      if (exact) return a.owner === exact;
      return norm(ownerName(a)).includes(norm(eq));
    });
  }

  function renderAttributes() {
    const ents = M.list('Entities').slice().sort(M.sortByName);
    const grps = M.list('Domains').filter(d => d.parts.length).sort(M.sortByName);
    const exact = state.ent && M.entry(state.ent);
    const entSel = h('select', { class: 'inp sel side-ent-sel', 'data-f': 'side-ent-sel', title: 'Nach Entität filtern',
      onchange: ev => { state.ent = ev.target.value; render(); } },
    h('option', { value: '' }, '– alle Entitäten –'),
    ents.map(x => h('option', { value: x.key, selected: state.ent === x.key }, `${M.label(x)} (${x.attrs.length})`)),
    grps.length ? h('optgroup', { label: 'Gruppen-Domänen' }, grps.map(d => h('option', { value: d.key, selected: state.ent === d.key }, `${M.label(d)} (${d.parts.length})`))) : null);
    const entTxt = h('input', { class: 'inp side-ent-inp', type: 'search', 'data-f': 'side-ent-inp', value: exact ? '' : state.ent,
      placeholder: 'oder Entität enthält …', oninput: ev => { state.ent = ev.target.value; renderList(listEl, foot); } });
    const inp = h('input', { class: 'inp side-search-inp', type: 'search', 'data-f': 'side-q', value: state.query,
      placeholder: 'Attribut suchen (Name, ID, shortDescr)', oninput: ev => { state.query = ev.target.value; renderList(listEl, foot); } });
    const listEl = h('div', { class: 'side-list' });
    const foot = h('span', { class: 'small muted' });
    root.append(h('div', { class: 'side-body' },
      h('div', { class: 'side-search side-filters' }, inp, h('div', { class: 'side-ent' }, entSel, entTxt),
        h('label', { class: 'side-grp small' }, h('input', { type: 'checkbox', checked: state.group, onchange: ev => { state.group = ev.target.checked; render(); } }), ' nach Entität gruppieren')),
      listEl));
    renderList(listEl, foot);
    const cur = AE.app.entity() && M.entry(AE.app.entity());
    root.append(h('div', { class: 'side-foot side-foot-btns' },
      foot,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn btn-p btn-s', disabled: !(cur && (cur.coll === 'Entities' || cur.coll === 'Domains')), title: cur ? `neues Attribut in „${M.label(cur)}“` : 'erst eine Entität zeigen',
        onclick: () => AE.app.createAttribute() }, '+ Attribut')));
  }

  function renderList(listEl, foot) {
    clear(listEl);
    const items = filtered();
    const sel = AE.app.selected();
    const findings = AE.app.findings();
    const q = state.query.trim();
    const mark = e => P.mark(e, findings);
    const item = (a, showOwner) => h('button', {
      class: 'ent-item att-item' + (a.key === sel ? ' on' : ''), title: `${M.qualified(a)}${a.id ? ' · ' + a.id : ''}`,
      onclick: () => AE.app.select(a.key, { center: true })
    },
    h('span', { class: 'nm' }, highlight(M.label(a), q)),
    a.obj.mandatory === true ? h('span', { class: 'att-m', title: 'mandatory' }, '*') : null,
    a.keysIn.some(z => z.ent === a.owner) ? h('span', { class: 'att-k', title: 'Teil eines Schlüssels' }, 'K') : null,
    mark(a),
    showOwner ? h('span', { class: 'ty' }, ownerName(a)) : null);

    if (state.group) {
      const groups = new Map();
      for (const a of items) { const k = a.owner ? a.owner.key : ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
      const order = [...groups.keys()].sort((x, y) => !x ? 1 : !y ? -1 : M.sortByName(M.entry(x), M.entry(y)));
      for (const k of order) {
        const owner = k && M.entry(k);
        listEl.append(h('button', { class: 'g-head g-head-btn', title: 'Entität in der Mitte zeigen', onclick: () => owner && AE.app.showEntity(owner.key) },
          owner ? M.label(owner) + (owner.coll === 'Domains' ? ' (Gruppe)' : '') : '(ohne Entität)', h('span', { class: 'n' }, ` ${groups.get(k).length}`)));
        groups.get(k).slice().sort(M.bySeq).forEach(a => listEl.append(item(a, false)));
      }
    } else {
      items.slice().sort((a, b) => M.sortByName(a, b) || ownerName(a).localeCompare(ownerName(b))).forEach(a => listEl.append(item(a, true)));
    }
    if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, M.list('Attributes').length ? 'Keine Treffer.' : 'Noch keine Attribute.'));
    foot.textContent = `${items.length} von ${M.list('Attributes').length}`;
  }

  /* ---------------- Entitäten ---------------- */
  /** „⊂ Supertyp · Rolle von … · erbt von …“ */
  const inheritText = e => [['subOf', '⊂ '], ['roleOf', 'Rolle von '], ['openOf', 'erbt von ']]
    .filter(([k]) => e.inh[k].length).map(([k, t]) => t + e.inh[k].map(z => M.short(z.ent)).join(', ')).join(' · ');
  function renderEntities() {
    const cur = AE.app.entity();
    const inp = h('input', { class: 'inp side-search-inp', type: 'search', 'data-f': 'side-eq', value: state.entQuery, placeholder: 'Entität suchen (Name, ID)',
      oninput: ev => { state.entQuery = ev.target.value; fill(); } });
    const listEl = h('div', { class: 'side-list' });
    const fill = () => {
      clear(listEl);
      const q = norm(state.entQuery.trim());
      const m = e => !q || norm(`${e.obj.name || ''} ${e.id || ''}`).includes(q);
      const row = (e, n, sub) => listEl.append(h('button', { class: 'ent-item' + (e.key === cur ? ' on' : ''), title: e.id || '', onclick: () => AE.app.showEntity(e.key) },
        h('span', { class: 'csw', style: AE.diagram.catColor(e.category) ? { background: AE.diagram.catColor(e.category) } : null }),
        h('span', { class: 'nm' }, highlight(M.label(e), state.entQuery.trim())), sub ? h('span', { class: 'ty' }, sub) : null, h('span', { class: 'ct', title: 'Attribute' }, n || '')));
      M.list('Entities').filter(m).sort(M.sortByName).forEach(e => row(e, e.attrs.length, inheritText(e)));
      const grps = M.list('Domains').filter(d => d.parts.length && m(d)).sort(M.sortByName);
      if (grps.length) { listEl.append(h('div', { class: 'g-head' }, 'Gruppen-Domänen')); grps.forEach(d => row(d, d.parts.length, d.obj.domainType)); }
      if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, q ? 'Keine Treffer.' : 'Keine Entitäten.'));
    };
    root.append(h('div', { class: 'side-body' }, h('div', { class: 'side-search' }, inp), listEl));
    fill();
    root.append(h('div', { class: 'side-foot small muted' }, 'Entitäten werden hier nicht bearbeitet.'));
  }

  /* ---------------- Befunde ---------------- */
  const inScope = f => { const e = M.entry(f.key); return !e || e.coll === 'Attributes' || (e.coll === 'Entities' && /\/keys/.test(f.path)); };
  function visibleFindings() {
    const all = AE.app.findings();
    return state.scope ? all.filter(inScope) : all;
  }

  return { mount, render, setTab, state, visibleFindings, filtered };
})();
