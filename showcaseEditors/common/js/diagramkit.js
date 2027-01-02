/*
 * diagramkit.js – Bausteine der Diagramm-Spalte aller Showcase-Editoren (über FY.viewport):
 * Werkzeugleiste (Zoom, Einpassen, Schalter, Ordner-Knöpfe), Markierung der Befunde, Tooltip-Gerüst und
 * gemeinsamer Tooltip-Schluss, lesbare Verweise, Hervorheben der Linien beim Überfahren, Leer-Ansicht, Kategorie-Farbe.
 *
 *   const D = FY.diagramkit.create({ model, config, app: () => X.app, ext: () => X.ext, io: () => X.io,
 *                                     example: () => X.example, vp: () => vp, render, fit })
 *   D.chk(label, get, set, title, cls, disabled)  Schalter (zeichnet nach dem Umschalten neu)
 *   D.zoomRow(...extra)                        erste Zeile: − 100 % + Einpassen … extra … Ordner-Knöpfe
 *   D.findingLevels()                          Map key → 'error' | 'warn' (Hinweise zählen nicht)
 *   D.tip(e) → { out, row }                    Tooltip-Kopf (Typ · ID · Status); row(label, wert) fügt Zeilen an
 *   D.tipTail(out, row, e, o)                  Quellen (sourceRefs), Tags, Notizen, „verwendet in“, Befunde
 *   D.refLabel(v, long)                        Verweis lesbar (o.refStyle: 'org' = ohne ↗, „* → alle Liste“)
 *   D.hover(key, gEdges, gTop)                 Linien am Element hervorheben (data-from / data-to)
 *   D.showEmpty(on, text)                      Leer-Ansicht mit Öffnen/Ordner/Neu/Beispiel
 *   D.catColor(entry)                          Farbe aus additionalProps[config.colorProp] (#rrggbb, # optional)
 */
window.FY = window.FY || {};

FY.diagramkit = (function () {
  const { h, clear } = FY.util;

  function create(o) {
    const M = o.model;
    const X = () => o.ext();
    const vp = () => o.vp();
    let hoverKey = null;

    const chk = (label, get, set, title, cls, disabled) => h('label', { class: 'chk' + (cls ? ' ' + cls : '') + (disabled ? ' off' : ''), title },
      h('input', { type: 'checkbox', checked: get(), disabled: !!disabled, onchange: ev => { set(ev.target.checked); o.render(); } }), label);

    function folderButtons() {
      const x = X();
      return [h('button', { class: 'btn btn-g btn-s cv-folder', title: 'Ordner mit den anderen Modellen wählen: Verweise in andere Dateien auflösen', onclick: () => o.app().chooseFolder() },
        x.loaded() ? `Ordner „${x.state.folder}“ …` : 'Verweise auflösen …'),
      x.state.dirHandle ? h('button', { class: 'ibtn', title: 'Ordner neu einlesen', onclick: () => o.app().rescan() }, '↻') : null];
    }

    function zoomRow(...extra) {
      const v = vp();
      return h('div', { class: 'cv-row' },
        h('button', { class: 'ibtn', title: 'Verkleinern', onclick: () => v.zoomBy(1 / 1.2) }, '−'),
        v.zoomLabel(),
        h('button', { class: 'ibtn', title: 'Vergrössern', onclick: () => v.zoomBy(1.2) }, '+'),
        h('button', { class: 'btn btn-g btn-s', onclick: () => o.fit() }, 'Einpassen'),
        ...extra,
        ...folderButtons());
    }

    function findingLevels() {
      const m = new Map();
      for (const f of o.app().findings()) { if (f.level === 'hint') continue; if (m.get(f.key) !== 'error') m.set(f.key, f.level); }
      return m;
    }

    function tip(e) {
      const ob = e.obj;
      const C = o.config.collections;
      const out = [h('div', { class: 'tip-k' }, C[e.coll].single + (e.id ? ' · ' + e.id : '') + (ob.status ? ' · ' + ob.status : ''))];
      const row = (label, val) => val ? out.push(h('div', { class: 'tip-r' }, h('span', { class: 'tip-l' }, label), h('span', null, val))) : null;
      return { out, row };
    }

    /** Gemeinsamer Schluss: Quellen-Verweise, Tags, Notizen, Verwendung in anderen Modellen, Befunde */
    function tipTail(out, row, e, opt) {
      const ob = e.obj, p = opt || {};
      const sr = ob[FY.docmodel.SOURCE_REFS];
      if (Array.isArray(sr) && sr.length) row('Quellen', sr.map(d => d && typeof d === 'object' ? (d.derivationType ? d.derivationType + ': ' : '') + refLabel(d.sourceElement) : String(d)).join('; '));
      if (Array.isArray(ob.tags) && ob.tags.length) row('Tags', ob.tags.join(', '));
      if (Array.isArray(ob.notes) && ob.notes.length) out.push(h('div', { class: 'tip-m' }, ob.notes.map(n => h('div', null, '✎ ' + n))));
      if (p.incoming !== false) {
        const inc = X().incomingFor(e.key);
        if (inc.length) row('verwendet in', inc.map(x => `${x.file} (${x.ownerType} ${x.ownerName})`).join(', '));
      }
      if (p.findings !== false) findingsTail(out, e.key);
      return out;
    }
    function findingsTail(out, key) {
      const fs = o.app().findings().filter(f => f.key === key && f.level !== 'hint');
      if (fs.length) out.push(h('div', { class: 'tip-f' }, fs.map(f => h('div', null, '■ ' + f.message))));
      return out;
    }

    /** Lesbare Bezeichnung eines Verweises (lokal oder über den Ordner aufgelöst) */
    function refLabel(v, long) {
      if (typeof v !== 'string') return String(v);
      const org = o.refStyle === 'org';
      const t = M.resolve(v);
      if (t) return o.localLabel ? o.localLabel(t) : o.config.collections[t.coll].single + ' ' + M.short(t);
      const l = X().listInfo(v);
      if (l) return l.status === 'problem' || l.status === 'nofile' ? '⚠ ' + v : l.text + (l.local ? '' : ` (${l.file})`);
      const r = M.parseRef(v);
      if (r && r.local) return '⚠ ' + v;
      const x = X().resolve(v);
      if (x.status === 'ok') return org
        ? `${x.type} ${x.name}` + (long ? ` (${x.model.file})` + (x.description ? ' – ' + x.description : '') : '')
        : `↗ ${x.type} ${x.name}` + (long ? ` (${x.model.file})` : ` (${x.file})`);
      return (x.status === 'unscanned' ? (org ? '' : '↗ ') : '⚠ ') + v;
    }

    function hover(key, gEdges, gTop) {
      if (key === hoverKey) return;
      hoverKey = key;
      const w = vp().world;
      w.querySelectorAll('.d-edge.hover').forEach(el => { el.classList.remove('hover'); if (el.dataset.moved) { delete el.dataset.moved; gEdges.append(el); } });
      if (key) w.querySelectorAll('.d-edge').forEach(el => {
        if (el.getAttribute('data-from') === key || el.getAttribute('data-to') === key) {
          el.classList.add('hover');
          if (el.parentNode === gEdges) { el.dataset.moved = '1'; gTop.append(el); }
        }
      });
    }

    function showEmpty(on, text) {
      const v = vp();
      const root = v.svg.parentNode;
      let el = root.querySelector('.cv-empty');
      if (on && !el) {
        const ex = o.example && o.example();
        el = h('div', { class: 'cv-empty' },
          h('div', { class: 'cv-empty-box' },
            h('h2', null, 'Kein Modell geladen'),
            h('p', { class: 'small' }, text),
            h('div', { class: 'cv-empty-btns' },
              h('button', { class: 'btn btn-p', onclick: () => o.io().open() }, 'Datei öffnen …'),
              h('button', { class: 'btn btn-g', onclick: () => o.app().openFolder() }, 'Ordner öffnen …'),
              h('button', { class: 'btn btn-g', onclick: () => o.app().newModel() }, 'Neues Modell'),
              ex ? h('button', { class: 'btn btn-g', onclick: () => o.app().loadExample() }, 'Beispiel laden') : null)));
        root.append(el);
      } else if (!on && el) el.remove();
      v.tools.style.display = on ? 'none' : '';
    }

    function catColor(c) {
      const ap = c && Array.isArray(c.obj.additionalProps) ? c.obj.additionalProps : [];
      const prop = o.config.colorProp;
      for (const x of ap) if (x && typeof x === 'object' && typeof x[prop] === 'string') {
        const v = x[prop].trim();
        if (/^#?[0-9a-f]{6}$/i.test(v)) return v.startsWith('#') ? v : '#' + v;
      }
      return null;
    }

    const setTools = (...rows) => clear(vp().tools).append(...rows);

    return { chk, zoomRow, folderButtons, findingLevels, tip, tipTail, findingsTail, refLabel, hover, showEmpty, catColor, setTools };
  }
  return { create };
})();
