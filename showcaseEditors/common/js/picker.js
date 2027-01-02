/*
 * picker.js – Verweis per Auswahl statt Freitext, für alle Showcase-Editoren.
 *
 * Drei Schritte, je eine Liste mit Such-/Filterfeld (schränkt beim Tippen ein, Enter wählt den ersten Treffer):
 *   1 Modell      – dieses Modell und die Modelle aus dem eingelesenen Ordner
 *   2 Elementtyp  – die Listen des Modells (z. B. Rollen, Systeme)
 *   3 Element     – die Elemente der Liste; optional „alle …“ (ganze Liste)
 * Ein Schritt mit nur einer Möglichkeit wird übersprungen (z. B. nur dieses Modell, nur ein Typ).
 * Optional „ganzes Modell“ (Verweis nur auf die Datei).
 *
 *   FY.picker.create({
 *     id,                       Schlüssel, unter dem Auswahl und Filter über das Neuzeichnen hinweg erhalten bleiben
 *     sources: [{ file, label, sub, colls: [{ coll, label, items: [{ id, label, sub, depth }] }] }],
 *                               file '' = dieses Modell (Verweis „#/Liste/ID“), sonst „datei.json#/Liste/ID“
 *     wholeList, wholeModel,    „alle …“ (Verweis „#/Liste“) bzw. „ganzes Modell“ anbieten
 *     present: Set,             bereits enthaltene Verweise (werden als ✓ gezeigt, nicht erneut angeboten)
 *     onPick(ref)
 *   }) → HTMLElement
 */
window.FY = window.FY || {};

FY.picker = (function () {
  const { h } = FY.util;
  const memory = new Map();   // id → { file, coll, q: ['', '', ''] }

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const refOf = (file, coll, id) => `${file}#/${coll}/${id}`;   // wie M.refOf, ohne Escaping

  function create(o) {
    const st = memory.get(o.id) || { file: '', coll: null, q: ['', '', ''] };
    memory.set(o.id, st);
    const present = o.present || new Set();
    const sources = o.sources.filter(s => s.colls.some(c => c.items.length) || (o.wholeModel && s.file));
    const root = h('div', { class: 'pick' });
    if (!sources.length) { root.append(h('div', { class: 'small muted' }, 'keine Elemente zur Auswahl')); return root; }

    let src = sources.find(s => s.file === st.file) || sources[0];
    st.file = src.file;
    const colls = () => src.colls.filter(c => c.items.length);
    let coll = colls().find(c => c.coll === st.coll) || colls()[0] || null;
    st.coll = coll && coll.coll;

    const pick = ref => { if (!present.has(ref)) o.onPick(ref); };

    /** eine Liste mit Filterfeld; rows: [{ text, sub, depth, on, done, act }] */
    function step(n, title, current, rows, placeholder) {
      const list = h('div', { class: 'pick-list' });
      const inp = h('input', { class: 'inp pick-q', 'data-f': `pick-${o.id}-${n}`, spellcheck: 'false', placeholder, value: st.q[n] });
      const draw = () => {
        const q = norm(inp.value);
        list.textContent = '';
        let shown = 0;
        for (const r of rows) {
          if (q && !norm(r.text + ' ' + (r.sub || '')).includes(q)) continue;
          shown++;
          list.append(h('button', { type: 'button', class: 'pick-row' + (r.on ? ' on' : '') + (r.done ? ' done' : '') + (r.special ? ' special' : ''),
            style: r.depth && !q ? { paddingLeft: 8 + 12 * r.depth + 'px' } : null, title: r.title || '', onclick: r.act },
          h('span', { class: 'pick-t' }, r.done ? '✓ ' : '', r.text), r.sub ? h('span', { class: 'pick-s' }, r.sub) : null));
        }
        if (!shown) list.append(h('div', { class: 'pick-none' }, 'keine Treffer'));
      };
      inp.addEventListener('input', () => { st.q[n] = inp.value; draw(); });
      inp.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); const b = list.querySelector('.pick-row:not(.done)'); if (b) b.click(); }
        if (ev.key === 'Escape' && inp.value) { ev.stopPropagation(); inp.value = ''; st.q[n] = ''; draw(); }
      });
      draw();
      return h('div', { class: 'pick-step' },
        h('div', { class: 'pick-h' }, h('span', { class: 'pick-n' }, String(n + 1)), title, current ? h('b', null, current) : null),
        inp, list);
    }

    const reset = () => { root.replaceWith(create(o)); };
    if (sources.length > 1) {
      root.append(step(0, 'Modell', src.label, sources.map(s => ({
        text: s.label, sub: s.sub, on: s === src,
        act: () => { st.file = s.file; st.q[1] = ''; st.q[2] = ''; reset(); }
      })), 'Modell suchen …'));
    }
    if (o.wholeModel && src.file) {
      const ref = src.file;
      root.append(h('button', { type: 'button', class: 'pick-row pick-whole special' + (present.has(ref) ? ' done' : ''), onclick: () => pick(ref) },
        h('span', { class: 'pick-t' }, present.has(ref) ? '✓ ' : '', '▣ ganzes Modell „' + src.label + '“'), h('span', { class: 'pick-s' }, ref)));
    }
    if (!coll) return root;
    if (colls().length > 1) {
      root.append(step(1, 'Elementtyp', coll.label, colls().map(c => ({
        text: c.label, sub: c.items.length + '', on: c === coll,
        act: () => { st.coll = c.coll; st.q[2] = ''; reset(); }
      })), 'Typ suchen …'));
    }
    const rows = [];
    if (o.wholeList) {
      const ref = `${src.file}#/${coll.coll}`;
      rows.push({ text: `alle ${coll.label}`, sub: `${coll.items.length} Elemente`, special: true, title: ref, done: present.has(ref), act: () => pick(ref) });
    }
    for (const it of coll.items) {
      const ref = refOf(src.file, coll.coll, it.id);
      rows.push({ text: it.label, sub: it.sub || it.id, depth: it.depth, done: present.has(ref), title: ref, act: () => pick(ref) });
    }
    root.append(step(2, 'Element', null, rows, `${coll.label} suchen (Name, ID) …`));
    return root;
  }

  /** Auswahl/Filter vergessen (z. B. nach dem Laden einer anderen Datei) */
  const forget = () => memory.clear();

  return { create, forget, refOf };
})();
