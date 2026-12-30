/*
 * sidebar.js – linke Spalte.
 *   Struktur      Baum der Kategorien und Systeme (Kasten im Kasten), Suche (Name, ID, Tags, Beschreibung), Filter nach Typ.
 *                 Klick: wählen und im Diagramm einmitten; Überfahren hebt den Kasten hervor; „+“ setzt ein fehlendes
 *                 Element in den gezeigten Ausschnitt.
 *   Datenflüsse   Liste mit Quelle und Ziel, Suche.
 *   Befunde       Fehler, Warnungen, Hinweise.
 * Reiterleiste, Suche und Hervorhebung: common/js/sidepanel.js.
 */
window.SL = window.SL || {};

SL.sidebar = (function () {
  const M = SL.model, S = SL.shapes;
  const { h, clear } = FY.util;
  const TABS = [{ id: 'tree', label: 'Struktur' }, { id: 'flows', label: 'Datenflüsse' }, { id: 'findings', label: 'Befunde' }];
  const state = { tab: 'tree', q: { tree: '', flows: '' }, type: '', levels: { error: true, warn: true, hint: true } };
  const folded = new Set();
  const P = FY.sidepanel.create({ model: M, render: () => render(), selected: () => SL.app.selected(), rootSchema: SL.config.rootSchema, build: () => SL.build });
  const { norm, highlight } = P;
  let root, lastSel = null;

  const mount = el => { root = el; };
  const setTab = t => { state.tab = t; render(); };
  function reset() { folded.clear(); state.q.tree = state.q.flows = ''; state.type = ''; }

  function render() {
    if (!root) return;
    const scroll = root.querySelector('.side-list, .side-body'), top = scroll ? scroll.scrollTop : 0, tab = root.dataset.tab;
    P.keepFocus(root, draw);
    root.dataset.tab = state.tab;
    const el = root.querySelector('.side-list, .side-body');
    if (el && tab === state.tab) el.scrollTop = top;
    // neu gewähltes Element in der Liste sichtbar machen
    const sel = SL.app.selected();
    if (sel !== lastSel) { lastSel = sel; const on = root.querySelector('.ent-row.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }
  }
  function draw() {
    clear(root);
    const found = SL.app.findings();
    root.append(P.tabs(TABS, state, t => (t === 'tree' ? M.list('Systems').length : M.list('DataFlows').length), found));
    if (!M.state.doc) { root.append(h('div', { class: 'side-body' }, h('p', { class: 'small muted pad' }, 'Kein Modell geladen.'))); return; }
    if (state.tab === 'findings') P.findings(root, state, { list: found, label: e => (e.coll === M.REL ? M.relLabel(e) : M.short(e)), onPick: f => SL.app.pick(f.key === '#' ? null : f.key) });
    else listTab(state.tab === 'tree' ? tree : flows);
  }
  function listTab(def) {
    const listEl = h('div', { class: 'side-list ent-list' });
    const id = state.tab;
    root.append(h('div', { class: 'side-body side-col' }, h('div', { class: 'side-search' },
      h('input', { class: 'inp side-search-inp', type: 'search', 'data-f': 'side-q-' + id, value: state.q[id], placeholder: def.placeholder, oninput: ev => { state.q[id] = ev.target.value; def.fill(listEl); } }),
      def.filter ? def.filter() : null), listEl));
    def.fill(listEl);
    root.append(def.foot());
  }
  const inText = (parts, q) => norm(parts.filter(v => typeof v === 'string').join(' ')).includes(norm(q));

  /* ---------------- Struktur ---------------- */
  const tree = {
    placeholder: 'System oder Kategorie suchen',
    filter: () => h('select', { class: 'inp sel side-type', 'data-f': 'side-type', title: 'nur diesen Typ', onchange: ev => { state.type = ev.target.value; render(); } },
      h('option', { value: '' }, 'alle Typen'),
      SL.fields.systemTypes().map(t => [t, M.list('Systems').filter(x => x.type === t).length]).filter(z => z[1]).map(([t, n]) => h('option', { value: t, selected: state.type === t }, `${S.type(t).label} (${n})`)),
      h('option', { value: 'Category', selected: state.type === 'Category' }, `Kategorie (${M.shownCats().length})`)),
    fill(listEl) {
      clear(listEl);
      const q = state.q.tree.trim(), sel = SL.app.selected(), found = SL.app.findings(), dia = SL.app.diagram();
      const all = [...M.shownCats(), ...M.list('Systems')];
      const order = (a, b) => (a.coll === b.coll ? M.sortByName(a, b) : a.coll === 'Categories' ? -1 : 1);
      const kidsOf = x => x.kids.filter(k => k.coll === 'Systems' || k.shown).sort(order);
      const selE = sel && M.entry(sel);
      if (selE && M.isBox(selE)) M.outer(selE).forEach(y => folded.delete(y.key));
      const row = (x, depth, isTree) => {
        const kids = isTree ? kidsOf(x) : [], inDia = !dia || SL.dg.inDiagram(dia.obj, x), color = x.coll === 'Categories' ? M.catColor(x) : null;
        listEl.append(h('div', { class: 'ent-row' + (x.key === sel ? ' on' : '') + (inDia ? '' : ' off-dia') },
          kids.length ? h('button', { class: 'tw', style: { marginLeft: (4 + depth * 14) + 'px' }, title: folded.has(x.key) ? 'aufklappen' : 'zuklappen', onclick: () => { if (!folded.delete(x.key)) folded.add(x.key); tree.fill(listEl); } }, folded.has(x.key) ? '▸' : '▾')
            : h('span', { class: 'tw', style: { marginLeft: (4 + depth * 14) + 'px' } }),
          h('button', { class: 'ent-item' + (x.key === sel ? ' on' : ''), title: `${x.id || ''}${isTree ? '' : ' · ' + (M.path(x) || 'oberste Ebene')}${inDia ? '' : ' · nicht im Diagramm'}`,
            onclick: () => SL.app.pick(x.key), onmouseenter: () => SL.app.highlight(x.key), onmouseleave: () => SL.app.highlight(null) },
          x.coll === 'Categories' ? h('span', { class: 'csw', style: color ? { background: color } : null }) : S.iconSvg(x.type),
          h('span', { class: 'nm' }, highlight(M.short(x), q), !isTree && x.container ? h('span', { class: 'sub' }, M.path(x)) : null),
          P.mark(x, found),
          x.coll === 'Systems' && M.eff(x, 'environment') ? h('span', { class: 'ct' }, String(M.eff(x, 'environment'))) : null),
          !inDia && dia && !dia.virtual && !SL.app.readOnly && x.id ? h('button', { class: 'ibtn ent-add', title: 'in den Ausschnitt setzen', onclick: () => SL.app.addToDiagram(x.key) }, '+') : null));
      };
      if (q || state.type) {
        all.filter(x => (!state.type || (x.coll === 'Categories' ? 'Category' : x.type) === state.type) && (!q || inText([x.obj.name, x.id, x.obj.description, ...(Array.isArray(x.obj.tags) ? x.obj.tags : [])], q)))
          .sort((a, b) => (q ? !norm(M.short(a)).includes(norm(q)) - !norm(M.short(b)).includes(norm(q)) : 0) || M.sortByName(a, b)).forEach(x => row(x, 0, false));
      } else {
        const walk = (x, d) => { row(x, d, true); if (!folded.has(x.key)) kidsOf(x).forEach(k => walk(k, d + 1)); };
        all.filter(x => !x.container).sort(order).forEach(x => walk(x, 0));
      }
      if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, q || state.type ? 'Keine Treffer.' : 'Noch keine Systeme – Doppelklick ins Diagramm.'));
    },
    foot: () => h('div', { class: 'side-foot small muted' }, `${M.list('Systems').length} Systeme · ${M.shownCats().length} Kategorien`,
      M.list('Categories').length > M.shownCats().length ? h('div', null, `${M.list('Categories').length - M.shownCats().length} Kategorie(n) anderer Typen sind nicht gezeigt.`) : null)
  };

  /* ---------------- Datenflüsse ---------------- */
  const flows = {
    placeholder: 'Datenfluss suchen (Name, Quelle, Ziel)',
    fill(listEl) {
      clear(listEl);
      const q = state.q.flows.trim(), sel = SL.app.selected(), found = SL.app.findings();
      const nm = e => (e ? M.short(e) : '?');
      M.list('DataFlows').filter(f => !q || inText([f.obj.name, f.id, nm(f.a), nm(f.b), f.obj.description, f.obj.protocol], q)).sort(M.sortByName).forEach(f => listEl.append(
        h('div', { class: 'ent-row' + (f.key === sel ? ' on' : '') }, h('button', { class: 'ent-item flow-item' + (f.key === sel ? ' on' : ''), title: f.id || '', onclick: () => SL.app.pick(f.key) },
          h('span', { class: 'nm' }, highlight(M.short(f), q), h('span', { class: 'sub' }, highlight(`${nm(f.a)} ${f.obj.bidirectional === true ? '↔' : '→'} ${nm(f.b)}`, q))), P.mark(f, found)))));
      if (!listEl.firstChild) listEl.append(h('p', { class: 'small muted pad' }, q ? 'Keine Treffer.' : 'Noch keine Datenflüsse – im Diagramm das ■ eines Kastens auf einen anderen ziehen.'));
    },
    foot: () => h('div', { class: 'side-foot small muted' }, `${M.list('DataFlows').length} Datenflüsse · ${M.list(M.REL).length} andere Beziehungen`)
  };

  return { mount, render, setTab, reset, state };
})();
