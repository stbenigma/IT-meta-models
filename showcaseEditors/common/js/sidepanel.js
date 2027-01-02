/*
 * sidepanel.js – Bausteine der linken Spalte aller Showcase-Editoren: Suche (ohne Akzente/Grossschreibung),
 * Hervorhebung, Reiterleiste, Suche über alle Typen und Reiter „Befunde“.
 *
 *   const P = FY.sidepanel.create({ model, findings: () => [...], select(f), rootSchema, build: () => X.build, render })
 *   P.norm(s)                                Vergleichstext (klein, ohne Akzente)
 *   P.highlight(text, q)                     Treffer markieren
 *   P.keepFocus(root, draw)                  Fokus/Markierung von Feldern mit data-f über das Neuzeichnen retten
 *   P.tabs(tabs, state, count(id), findings) Reiterleiste; findings = die gezeigten Befunde (Marker am Reiter)
 *   P.globalSearch(root, state, o)           Feld „… durchsuchen“ oberhalb der Reiter (o.placeholder)
 *   P.globalHits(root, state, o)             Trefferliste; o: { tabs, listOf(id), haystack(e), kind(e), label(e), onPick(e, tabId), foot }
 *   P.findings(root, state, o)               Reiter „Befunde“; o: { list (gezeigt), all, inScope(f), scopeLabel, own(f), label(e, f), onPick(f) }
 *   P.mark(e, findings)                      Marker (Fehler/Warnung) für einen Listeneintrag
 *
 * state braucht: tab, global, levels { error, warn, hint }, scope (nur mit inScope)
 */
window.FY = window.FY || {};

FY.sidepanel = (function () {
  const { h } = FY.util;
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const NAMES = { error: 'Fehler', warn: 'Warnungen', hint: 'Hinweise' };

  function highlight(text, q) {
    if (!q) return text;
    const i = norm(text).indexOf(norm(q));
    if (i < 0) return text;
    return [text.slice(0, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length)];
  }

  function keepFocus(root, draw) {
    const act = document.activeElement;
    const f = act && root.contains(act) ? act.getAttribute('data-f') : null;
    const sel = f && act.selectionStart != null ? [act.selectionStart, act.selectionEnd] : null;
    draw();
    if (f) {
      const el = root.querySelector(`[data-f="${CSS.escape(f)}"]`);
      if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (x) { /* select */ } }
    }
  }

  const mark = (e, findings) => { const f = findings.find(x => x.key === e.key && x.level !== 'hint'); return f ? h('span', { class: 'mk mk-' + f.level }) : null; };

  function create(o) {
    const M = o.model;

    function tabs(list, state, count, findings) {
      const errN = findings.filter(f => f.level === 'error').length;
      const warnN = findings.filter(f => f.level === 'warn').length;
      return h('div', { class: 'side-tabs' }, list.map(t => h('button', {
        class: 'side-tab' + (state.tab === t.id ? ' on' : ''), onclick: () => { state.tab = t.id; if ('global' in state) state.global = ''; o.render(); },
        title: t.id === 'findings' ? `${errN} Fehler, ${warnN} Warnungen` : null
      }, t.label, t.id === 'findings'
        ? (errN ? h('span', { class: 'mk mk-error' }) : warnN ? h('span', { class: 'mk mk-warn' }) : null)
        : h('span', { class: 'n' }, M.state.doc ? count(t.id) : ''))));
    }

    function globalSearch(root, state, g) {
      root.append(h('div', { class: 'side-global' }, h('input', { class: 'inp side-global-inp', type: 'search', 'data-f': 'side-global', value: state.global, disabled: !M.state.doc,
        placeholder: g.placeholder, oninput: ev => { state.global = ev.target.value; o.render(); } })));
    }

    /** Treffer der Suche über alle Typen, gruppiert nach Typ (Reihenfolge der Reiter) */
    function globalHits(root, state, g) {
      const q = state.global.trim();
      const body = h('div', { class: 'side-body' });
      const sel = o.selected ? o.selected() : null;
      let n = 0;
      for (const t of g.tabs) {
        if (t.id === 'findings') continue;
        const hits = g.listOf(t.id).filter(e => norm(g.haystack(e)).includes(norm(q)));
        if (!hits.length) continue;
        n += hits.length;
        body.append(h('div', { class: 'g-head' }, `${t.label} (${hits.length})`));
        for (const e of hits) body.append(h('button', {
          class: 'ent-item' + (e.key === sel ? ' on' : ''), title: e.id || '',
          onclick: () => { state.tab = t.id; g.onPick(e, t.id); }
        }, h('span', { class: 'kind kind-' + e.kind }, g.kind(e)), h('span', { class: 'nm' }, highlight(g.label ? g.label(e) : M.label(e), q))));
      }
      if (!n) body.append(h('p', { class: 'small muted pad' }, 'Keine Treffer.'));
      root.append(body);
      root.append(h('div', { class: 'side-foot small muted' }, `${n} Treffer${g.foot || ''} · Feld leeren für die Reiter`));
    }

    function findings(root, state, f) {
      const list = f.list;
      const counts = { error: 0, warn: 0, hint: 0 };
      list.forEach(x => counts[x.level]++);
      const body = h('div', { class: 'side-body' },
        h('div', { class: 'q-sum' }, Object.keys(counts).map(l => h('button', {
          class: 'q-f' + (state.levels[l] ? ' on' : ''), onclick: () => { state.levels[l] = !state.levels[l]; o.render(); }
        }, h('span', { class: 'mk mk-' + l }), `${counts[l]} ${NAMES[l]}`))),
        f.inScope ? h('label', { class: 'q-scope small' }, h('input', { type: 'checkbox', checked: !state.scope, onchange: ev => { state.scope = !ev.target.checked; o.render(); } }),
          ` auch Befunde ausserhalb ${f.scopeLabel} (${f.all.filter(x => !f.inScope(x)).length})`) : null);
      if (!list.length) body.append(h('p', { class: 'small pad' }, f.empty || 'Keine Befunde – gültig gemäss Schema und semantischen Prüfungen.'));
      const ul = h('ul', { class: 'issues' });
      for (const x of list.filter(y => state.levels[y.level])) {
        const e = M.entry(x.key);
        const own = f.inScope ? f.inScope(x) : true;
        ul.append(h('li', null, h('button', { class: 'issue' + (own ? '' : ' foreign'), onclick: () => f.onPick(x, own) },
          h('span', { class: 'mk mk-' + x.level }),
          h('span', { class: 'issue-l' }, e ? (f.label ? f.label(e, x) : M.label(e)) : 'Modell'),
          h('span', { class: 'issue-m' }, x.message, x.path ? h('span', { class: 'issue-p' }, x.path + (own || !f.foreignNote ? '' : f.foreignNote)) : null))));
      }
      body.append(h('div', { class: 'issues-wrap' }, ul));
      root.append(body);
      const b = o.build && o.build();
      root.append(h('div', { class: 'side-foot small muted' }, `Schema: ${o.rootSchema}${buildInfo(b)}`));
    }

    return { norm, highlight, keepFocus, mark, tabs, globalSearch, globalHits, findings };
  }

  /** Fusszeile: Release-Tag (ohne Tag: lokaler Build) und Build-Datum */
  function buildInfo(b) {
    return b ? ` · ${b.release || 'lokaler Build'} · Stand ${b.date.slice(0, 10)}` : '';
  }

  return { create, norm, highlight, keepFocus, mark, buildInfo };
})();
