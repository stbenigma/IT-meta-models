/*
 * ui.js – Kopfzeile, Modellmenü, Meldungen und Auswahl-Dialog (für alle Showcase-Editoren).
 *
 *   FY.ui.renderTop(el, { brand, appName, model, io, items: () => [menu entries] })
 *     menu entry: { label, kbd, run, disabled } | { hint: 'Text' } | { divider: true }
 *   FY.ui.note(kind, title, lines)        kind 'ok' (verschwindet nach 3,5 s) oder 'error'
 *   FY.ui.choose(title, text, options)     → Promise<gewählter Text | null>
 *   FY.ui.confirmList(title, intro, sections, okLabel, danger) → Promise<boolean>
 *     Rückfrage mit gegliederter Liste; sections: [{ head, tone: 'del'|'chg'|'keep', items: [Text] }]
 */
window.FY = window.FY || {};

FY.ui = (function () {
  const { h, clear } = FY.util;
  let noteTimer = null;

  function renderTop(topEl, o) {
    const M = o.model;
    const d = M.state.doc, st = M.state;
    clear(topEl);
    topEl.append(   // natives append: null erschiene als Text „null“, daher ''
      h('span', { class: 'logo' }, o.brand),
      h('span', { class: 'top-sep' }),
      h('span', { class: 'top-app' }, o.appName),
      menu(o),
      h('span', { class: 'grow' }),
      d ? h('span', { class: 'saved' + (st.dirty ? ' dirty' : '') }, st.dirty ? '● ungespeicherte Änderungen' : (st.fileName ? 'gespeichert' : '')) : '',
      d ? h('span', { class: 'histb' },
        h('button', { class: 'ibtn', title: 'Rückgängig (Ctrl+Z)', disabled: !st.undo.length, onclick: () => M.undo() }, '↶'),
        h('button', { class: 'ibtn', title: 'Wiederholen (Ctrl+Shift+Z)', disabled: !st.redo.length, onclick: () => M.redo() }, '↷')) : '',
      h('div', { class: 'seg' },
        h('button', { onclick: () => o.io.open(), title: 'Ctrl+O' }, 'Öffnen'),
        h('button', { class: d ? 'on' : '', disabled: !d, onclick: () => o.io.save(), title: 'Ctrl+S' }, 'Speichern')));
    document.title = (d ? (st.dirty ? '● ' : '') + (d.name || st.fileName || 'Modell') + ' – ' : '') + o.appName;
  }

  function menu(o) {
    const M = o.model;
    const d = M.state.doc;
    const wrap = h('div', { class: 'mm' });
    let pop = null, scrim = null;
    const close = () => { if (pop) { pop.remove(); scrim.remove(); pop = null; } };
    const toggle = () => {
      if (pop) { close(); return; }
      scrim = h('div', { class: 'mm-scrim', onclick: close });
      pop = h('div', { class: 'mm-pop' }, o.items().filter(Boolean).map(it =>
        it.divider ? h('div', { class: 'mm-div' })
          : it.hint ? h('div', { class: 'mm-hint' }, it.hint)
            : h('button', { class: 'mm-item', disabled: it.disabled, onclick: () => { close(); it.run(); } },
              h('span', { class: 'nm' }, it.label), it.kbd ? h('span', { class: 'kbd' }, it.kbd) : null)));
      wrap.append(scrim, pop); // gleicher Stapelkontext wie die Kopfzeile, sonst verdeckt der Scrim das Menü
    };
    wrap.append(h('button', { class: 'mm-btn', onclick: toggle },
      h('span', { class: 'nm' }, d ? (d.name || '(ohne Namen)') : 'Kein Modell'),
      M.state.fileName ? h('span', { class: 'dm-badge' }, M.state.fileName) : null,
      h('span', { class: 'chev' })));
    return wrap;
  }

  function note(kind, title, lines) {
    document.querySelectorAll('.note').forEach(n => n.remove());
    clearTimeout(noteTimer);
    const el = h('div', { class: 'note note-' + (kind === 'ok' ? 'ok' : 'error') },
      h('div', null, h('p', null, h('b', null, title)), lines && lines.length ? h('ul', null, lines.map(l => h('li', null, l))) : null),
      h('button', { class: 'ibtn', onclick: () => el.remove() }, '×'));
    document.body.append(el);
    if (kind === 'ok') noteTimer = setTimeout(() => el.remove(), 3500);
  }

  function choose(title, text, options) {
    return new Promise(resolve => {
      const done = v => { scrim.remove(); resolve(v); };
      const scrim = h('div', { class: 'modal-scrim', onclick: ev => { if (ev.target === scrim) done(null); } },
        h('div', { class: 'modal' },
          h('h2', null, title), h('p', { class: 'small' }, text),
          h('div', { class: 'modal-list' }, options.map(o => h('button', { class: 'mm-item', onclick: () => done(o) }, h('span', { class: 'nm' }, o)))),
          h('div', { class: 'modal-foot' }, h('button', { class: 'btn btn-g btn-s', onclick: () => done(null) }, 'Abbrechen'))));
      document.body.append(scrim);
    });
  }

  /** Rückfrage mit gegliederter Liste (statt window.confirm, damit die Liste lesbar bleibt). */
  function confirmList(title, intro, sections, okLabel, danger) {
    return new Promise(resolve => {
      const done = v => { document.removeEventListener('keydown', onKey, true); scrim.remove(); resolve(v); };
      const onKey = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); done(false); } };
      const ok = h('button', { class: 'btn btn-s ' + (danger ? 'btn-danger' : 'btn-p'), 'data-act': 'ok', onclick: () => done(true) }, okLabel);
      const scrim = h('div', { class: 'modal-scrim', onclick: ev => { if (ev.target === scrim) done(false); } },
        h('div', { class: 'modal modal-wide', role: 'dialog' },
          h('h2', null, title),
          intro ? h('p', { class: 'small' }, intro) : null,
          sections.filter(s => s.items.length).map(s => h('div', { class: 'cf-sec cf-' + s.tone },
            h('div', { class: 'cf-head' }, s.head), h('ul', null, s.items.map(t => h('li', null, t))))),
          h('div', { class: 'modal-foot' },
            h('button', { class: 'btn btn-g btn-s', 'data-act': 'cancel', onclick: () => done(false) }, 'Abbrechen'), ok)));
      document.addEventListener('keydown', onKey, true);
      document.body.append(scrim);
      ok.focus();
    });
  }

  return { renderTop, note, choose, confirmList };
})();
