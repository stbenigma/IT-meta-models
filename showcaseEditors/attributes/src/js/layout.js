/*
 * layout.js – berechnet das Diagramm aus dem Modell (wird nicht gespeichert).
 *
 * Zwei Ansichten:
 *   Übersicht  (keine Entität gezeigt)  alle Entitäten als Kästchen mit ihren Attributzeilen, alphabetisch im Raster;
 *              danach Gruppen-Domänen mit ihren Teilen und – falls vorhanden – „Ohne Entität“ (parent fehlt/unauflösbar).
 *   Entität    die gezeigte Entität (bzw. Gruppen-Domäne) gross in der Mitte: eigene Attribute (displaySeq, sonst
 *              Dateireihenfolge), darunter die geerbten Attribute je Obertyp (RelationEnd.inherits) und die Schlüssel.
 *              Darum herum die Nachbarn: Entitäten, von denen sie erbt, oben, erbende unten (Linie mit offener
 *              Spitze; Text und Strich nach Art: Subtyp, Rolle, weder noch),
 *              übrige Beziehungen links/rechts mit Multiplizitäten an den Enden und assocText.
 *
 *   AE.layout.build({ center }) → { mode, nodes, edges, bounds, byKey, rowByKey }
 *   node = { key, type:'ent'|'grp'|'loose'|'nb', x, y, w, h, entry, rows, focus }
 *   row  = { type:'attr'|'sub'|'key'|'more'|'empty', y, h, a?, inh?, text?, key? }
 */
window.AE = window.AE || {};

AE.layout = (function () {
  const M = AE.model;
  const L = AE.config.layout;

  function grid(items, cols, gx, gy) {
    if (!items.length) return { w: 0, h: 0, cells: [] };
    cols = Math.max(1, Math.min(cols, items.length));
    const rows = Math.ceil(items.length / cols);
    const colW = Array(cols).fill(0), rowH = Array(rows).fill(0);
    items.forEach((it, i) => { colW[i % cols] = Math.max(colW[i % cols], it.w); rowH[Math.floor(i / cols)] = Math.max(rowH[Math.floor(i / cols)], it.h); });
    const colX = colW.map((_, j) => colW.slice(0, j).reduce((a, b) => a + b + gx, 0));
    const rowY = rowH.map((_, i) => rowH.slice(0, i).reduce((a, b) => a + b + gy, 0));
    return { w: colX[cols - 1] + colW[cols - 1], h: rowY[rows - 1] + rowH[rows - 1], cells: items.map((it, i) => ({ it, dx: colX[i % cols], dy: rowY[Math.floor(i / cols)] })) };
  }

  /** Kästchen einer Entität/Gruppe mit Zeilen. focus: geerbte Attribute und Schlüssel zeigen, keine Kürzung. */
  function box(type, entry, attrs, focus) {
    const rows = [];
    const push = r => rows.push(Object.assign({ h: r.type === 'sub' ? L.subHead : L.rowH }, r));
    const own = focus ? attrs : attrs.slice(0, L.maxRowsOverview);
    own.forEach(a => push({ type: 'attr', a, inh: false }));
    if (!focus && attrs.length > own.length) push({ type: 'more', text: `… ${attrs.length - own.length} weitere` });
    if (!attrs.length) push({ type: 'empty', text: 'keine Attribute' });
    if (focus && type === 'ent') {
      for (const s of M.supersAll(entry)) {
        push({ type: 'sub', text: `geerbt von ${M.short(s)}`, key: s.key });
        if (!s.attrs.length) push({ type: 'empty', text: 'keine Attribute' });
        s.attrs.forEach(a => push({ type: 'attr', a, inh: true }));
      }
    }
    if (focus) {
      const keys = type === 'ent' ? (Array.isArray(entry.obj.keys) ? entry.obj.keys : []) : (typeof entry.obj.key === 'string' ? [{ name: 'key', elements: [entry.obj.key] }] : []);
      if (keys.length) push({ type: 'sub', text: type === 'ent' ? 'Schlüssel' : 'Schlüssel der Gruppe' });
      keys.forEach((k, i) => push({ type: 'key', k: i, name: (k && k.name) || `Schlüssel ${i + 1}`, elements: k && Array.isArray(k.elements) ? k.elements : [] }));
    }
    let y = L.entHead;
    for (const r of rows) { r.y = y; y += r.h; }
    return { type, entry, key: entry ? entry.key : '#loose', rows, w: focus ? L.entWFocus : L.entW, h: y + L.boxPadB, focus };
  }

  /** Zeilen-y sind relativ zum Kästchen */
  function place(n, x, y) { n.x = x; n.y = y; return n; }

  function build(opts) {
    const nodes = [], edges = [];
    const center = opts && opts.center ? M.entry(opts.center) : null;
    const loose = M.list('Attributes').filter(a => !a.owner).sort(M.sortByName);

    if (!center && !(opts && opts.center === '#loose')) {
      const items = M.list('Entities').slice().sort(M.sortByName).map(x => box('ent', x, x.attrs, false))
        .concat(M.list('Domains').filter(d => d.parts.length || d.obj.domainType === 'Group').sort(M.sortByName).map(d => box('grp', d, d.parts, false)));
      if (loose.length) items.push(box('loose', null, loose, false));
      const cols = L.cols || Math.min(L.maxCols, Math.max(1, Math.ceil(Math.sqrt(items.length))));
      const g = grid(items, cols, L.gapX, L.gapY);
      g.cells.forEach(c => nodes.push(place(c.it, L.margin + c.dx, L.margin + c.dy)));
      return finish('overview', nodes, edges);
    }

    // Entität (oder Gruppe / ohne Entität) in der Mitte
    const main = center
      ? (center.coll === 'Entities' ? box('ent', center, center.attrs, true) : box('grp', center, center.parts || [], true))
      : box('loose', null, loose, true);
    place(main, 0, 0);
    nodes.push(main);
    if (main.type !== 'ent') return finish('entity', nodes, edges, main);

    const x = center;
    const nb = (e, meta) => ({ type: 'nb', entry: e, key: e.key, w: L.nbW, h: L.nbH, rows: [], meta });
    const metaOf = e => `${e.attrs.length} Attribut${e.attrs.length === 1 ? '' : 'e'}`;
    const row = (list, y) => {
      const w = list.length * L.nbW + (list.length - 1) * 24;
      list.forEach((n, i) => { place(n, main.w / 2 - w / 2 + i * (L.nbW + 24), y); nodes.push(n); });
    };
    const supers = x.supers.filter(s => s !== x).sort(M.sortByName).map(s => nb(s, metaOf(s)));
    const subs = x.subs.filter(s => s !== x).sort(M.sortByName).map(s => nb(s, metaOf(s)));
    row(supers, -L.supDist - L.nbH);
    row(subs, main.h + L.supDist);
    const relOf = (sub, sup) => M.list('Relations').find(r => r.sub === sub && r.super === sup);
    for (const s of supers) edges.push(genEdge(main, s, relOf(x, s.entry), s, 1));
    for (const s of subs) edges.push(genEdge(s, main, relOf(s.entry, x), s, -1));

    // übrige Beziehungen: je Nachbar ein Kästchen, links/rechts abwechselnd
    const inh = new Set([...x.supers, ...x.subs]);
    const others = [], byEnt = new Map(), selfRels = [];
    for (const r of x.rels) {
      if (!r.otherEnt) continue;
      if (r.otherEnt === x) { if (!selfRels.some(z => z.rel === r.rel)) selfRels.push(r); continue; }
      if (inh.has(r.otherEnt) && (r.me.inherits === true || r.other.inherits === true)) continue;
      if (!byEnt.has(r.otherEnt)) { byEnt.set(r.otherEnt, []); others.push(r.otherEnt); }
      byEnt.get(r.otherEnt).push(r);
    }
    others.sort(M.sortByName);
    const right = others.filter((_, i) => i % 2 === 0), left = others.filter((_, i) => i % 2 === 1);
    const column = (list, side) => {
      const tot = list.length * L.nbH + (list.length - 1) * L.nbGapY;
      let y = Math.max(0, main.h / 2 - tot / 2);
      for (const e of list) {
        const n = place(nb(e, metaOf(e)), side > 0 ? main.w + L.nbDist : -L.nbDist - L.nbW, y);
        nodes.push(n);
        const rels = byEnt.get(e);
        rels.forEach((r, i) => edges.push(relEdge(main, n, r, side, (i - (rels.length - 1) / 2) * 12)));
        y += L.nbH + L.nbGapY;
      }
    };
    column(right, 1);
    column(left, -1);
    selfRels.forEach((r, i) => edges.push(selfEdge(main, r, i)));
    return finish('entity', nodes, edges, main);
  }

  /** Multiplizität am Ende „bei“ der Entität, deren Anzahl sie beschreibt: aus Sicht von end (cardinality/mandatory) */
  const mult = end => end ? (end.mandatory === true ? '1' : '0') + (end.cardinality === 'M' ? '..M' : end.mandatory === true ? '' : '..1') : '';

  function relEdge(main, n, r, side, off) {
    const y1 = Math.min(main.h - 10, Math.max(10, n.y + n.h / 2 - main.y)) + main.y + off;
    const x1 = side > 0 ? main.x + main.w : main.x;
    const x2 = side > 0 ? n.x : n.x + n.w;
    const y2 = n.y + n.h / 2 + off;
    const dx = (x2 - x1) / 2;
    const d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
    const a = side > 0 ? 'start' : 'end';
    const b = side > 0 ? 'end' : 'start';
    return {
      type: 'rel', d, fromKey: main.key, toKey: n.key, relKey: r.rel.key,
      labels: [
        { x: x1 + 6 * side, y: y1 - 5, text: mult(r.other), anchor: a, cls: 'd-mult' },
        { x: x2 - 6 * side, y: y2 - 5, text: mult(r.me), anchor: b, cls: 'd-mult' },
        { x: (x1 + x2) / 2, y: (y1 + y2) / 2 + 14, text: r.me.assocText || '', anchor: 'middle', cls: 'd-assoc' }
      ]
    };
  }
  function selfEdge(main, r, i) {
    const x = main.x + main.w, y = main.y + 16 + i * 26;
    const d = `M${x},${y} C${x + 60},${y - 20} ${x + 60},${y + 34} ${x},${y + 14}`;
    return { type: 'rel', d, fromKey: main.key, toKey: main.key, relKey: r.rel.key,
      labels: [{ x: x + 50, y: y + 8, text: `${mult(r.me)} : ${mult(r.other)} ${r.me.assocText || ''}`.trim(), anchor: 'start', cls: 'd-assoc' }] };
  }
  /** Vererbung: von der erbenden Entität nach oben, Spitze oben. Text am Nachbarn nb (dir: 1 = darunter, -1 = darüber) */
  function genEdge(sub, sup, rel, nb, dir) {
    const x1 = sub.x + sub.w / 2, x2 = sup.x + sup.w / 2;
    const y1 = sub.y, y2 = sup.y + sup.h;
    const my = (y1 + y2) / 2;
    const kind = (rel && rel.kind) || 'open';
    return { type: 'gen', kind, d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`, fromKey: sub.key, toKey: sup.key,
      labels: [{ x: nb.x + nb.w / 2 + 10, y: dir > 0 ? nb.y + nb.h + 24 : nb.y - 12, text: { sub: FY.inherit.LABELS.subOf, role: FY.inherit.LABELS.roleOf, open: 'erbt, weder noch' }[kind], anchor: 'start', cls: 'd-assoc' }] };
  }

  function finish(mode, nodes, edges, main) {
    const byKey = new Map(), rowByKey = new Map();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) {
      if (n.entry && !byKey.has(n.key)) byKey.set(n.key, n);
      for (const r of n.rows) if (r.type === 'attr' && !r.inh && !rowByKey.has(r.a.key)) rowByKey.set(r.a.key, { n, r });
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h);
    }
    for (const n of nodes) for (const r of n.rows) if (r.type === 'attr' && r.inh && !rowByKey.has(r.a.key)) rowByKey.set(r.a.key, { n, r });
    if (!nodes.length) { x0 = y0 = 0; x1 = y1 = 100; }
    return { mode, nodes, edges, main: main || null, byKey, rowByKey, bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  }

  return { build, mult };
})();
