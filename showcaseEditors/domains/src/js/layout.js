/*
 * layout.js – berechnet das Diagramm aus dem Modell (wird nicht gespeichert).
 *
 *   Kategorien   Kästchen; Unterkategorien als Kästchen im Kästchen (parent). Nur Kategorien, die von einer Domäne
 *                verwendet werden, ihre Vorfahren und in dieser Sitzung angelegte.
 *                Oberste Ebene in einem Raster (Spalten: config topCols bzw. automatisch).
 *   Domänen      Kästchen in ihrer Kategorie, als Raster mit höchstens domCols Spalten, darunter die Unterkategorien
 *                (Raster mit höchstens catCols Spalten).
 *                Domänen ohne (lokal auflösbare) Kategorie stehen unterhalb der Kategorien in einem eigenen Raster.
 *   Reihenfolge  überall alphabetisch nach Name (aufsteigend, links → rechts, oben → unten; deutsch, Zahlen numerisch).
 *   Linien       Domäne → Basis-Domäne (basedOn), Pfeil mit offener Spitze an der Basis.
 *
 *   DE.layout.build({ lines }) → { nodes, edges, sections, bounds, byKey }
 *   node = { key, type:'cat'|'dom', x, y, w, h, depth, entry, lines, meta }
 */
window.DE = window.DE || {};

DE.layout = (function () {
  const M = DE.model;
  const L = DE.config.layout;
  const F = DE.config.fonts;

  /** Raster: Spaltenbreite = breitestes Element der Spalte, Zeilenhöhe = höchstes der Zeile */
  function grid(items, cols, gx, gy) {
    if (!items.length) return { w: 0, h: 0, cells: [] };
    cols = Math.max(1, Math.min(cols, items.length));
    const rows = Math.ceil(items.length / cols);
    const colW = Array(cols).fill(0), rowH = Array(rows).fill(0);
    items.forEach((it, i) => { colW[i % cols] = Math.max(colW[i % cols], it.w); rowH[Math.floor(i / cols)] = Math.max(rowH[Math.floor(i / cols)], it.h); });
    const colX = colW.map((_, j) => colW.slice(0, j).reduce((a, b) => a + b + gx, 0));
    const rowY = rowH.map((_, i) => rowH.slice(0, i).reduce((a, b) => a + b + gy, 0));
    const cells = items.map((it, i) => ({ it, dx: colX[i % cols], dy: rowY[Math.floor(i / cols)], rowH: rowH[Math.floor(i / cols)] }));
    return { w: colX[cols - 1] + colW[cols - 1], h: rowY[rows - 1] + rowH[rows - 1], cells };
  }

  function domBox(e) {
    const lines = FY.util.wrap(M.label(e), F.name, L.domW - 2 * L.domPadX - 4, L.domMaxLines);
    return { e, lines, w: L.domW, h: 2 * L.domPadY + lines.length * L.domLine + L.domMeta };
  }

  function catBox(c, seen) {
    seen.add(c);
    const doms = c.domains.slice().sort(M.sortByName).map(domBox);
    const kids = c.children.filter(k => k.shown && !seen.has(k)).sort(M.sortByName).map(k => catBox(k, seen));
    const dg = grid(doms, L.domCols, L.domGapX, L.domGapY);
    dg.cells.forEach(cl => { cl.it.h = cl.rowH; });          // gleiche Höhe je Zeile
    const kg = grid(kids, L.catCols, L.catGap, L.catGap);
    const meta = metaOf(c);
    const head = FY.util.textWidth(M.label(c), F.cat) + FY.util.textWidth(meta, F.meta) + 22;
    const inner = Math.max(dg.w, kg.w, Math.min(head, 420), L.catMinW - 2 * L.catPad);
    const content = dg.h + (dg.h && kg.h ? L.catGap : 0) + kg.h;
    return { c, dg, kg, meta, w: inner + 2 * L.catPad, h: L.catHead + content + (content ? L.catPad : 0) };
  }
  const metaOf = c => {
    const n = c.domains.length, deep = M.domainsDeep(c).length;
    return n === deep ? `${n} Domäne${n === 1 ? '' : 'n'}` : `${n} / ${deep} Domänen`;
  };

  function build(opts) {
    const nodes = [], edges = [], sections = [];
    const byKey = new Map();
    const push = n => { nodes.push(n); byKey.set(n.key, n); };

    const placeDom = (b, x, y) => push({ key: b.e.key, type: 'dom', x, y, w: b.w, h: b.h, entry: b.e, lines: b.lines });
    const placeCat = (b, x, y, depth) => {
      push({ key: b.c.key, type: 'cat', x, y, w: b.w, h: b.h, depth, entry: b.c, meta: b.meta });
      const ix = x + L.catPad, iy = y + L.catHead;
      b.dg.cells.forEach(cl => placeDom(cl.it, ix + cl.dx, iy + cl.dy));
      const ky = iy + b.dg.h + (b.dg.h && b.kg.h ? L.catGap : 0);
      b.kg.cells.forEach(cl => placeCat(cl.it, ix + cl.dx, ky + cl.dy, depth + 1));
    };

    let y = L.margin, x0 = L.margin, width = 0;
    const seen = new Set();
    const tops = M.list('Categories').filter(c => c.shown && !c.parent).sort(M.sortByName).map(c => catBox(c, seen));
    // Reste (sollten nicht vorkommen: Zyklen sind oben bereits aufgelöst)
    M.list('Categories').filter(c => c.shown && !seen.has(c)).sort(M.sortByName).forEach(c => tops.push(catBox(c, seen)));
    const loose = M.list('Domains').filter(d => !d.category).sort(M.sortByName).map(domBox);

    if (tops.length) {
      if (loose.length) { sections.push({ label: 'Kategorien', x: x0, y, n: tops.length }); y += L.sectionLabel; }
      const cols = L.topCols || Math.min(L.topMaxCols, Math.ceil(Math.sqrt(tops.length)));
      const g = grid(tops, cols, L.topGap, L.topGap);
      g.cells.forEach(cl => placeCat(cl.it, x0 + cl.dx, y + cl.dy, 0));
      y += g.h;
      width = g.w;
    }
    if (loose.length) {
      if (tops.length) y += L.sectionGap;
      sections.push({ label: 'Ohne Kategorie', x: x0, y, n: loose.length });
      y += L.sectionLabel;
      const fit = Math.floor((width + L.domGapX) / (L.domW + L.domGapX));
      const cols = L.looseFill ? Math.max(L.looseCols, fit) : L.looseCols;
      const g = grid(loose, cols, L.domGapX, L.domGapY);
      g.cells.forEach(cl => { cl.it.h = cl.rowH; placeDom(cl.it, x0 + cl.dx, y + cl.dy); });
      y += g.h;
      width = Math.max(width, g.w);
    }
    sections.forEach(s => { s.w = Math.max(width, 240); });

    if (opts.lines.based) for (const d of M.list('Domains')) {
      if (!d.base) continue;
      const a = byKey.get(d.key), b = byKey.get(d.base.key);
      if (a && b) edges.push({ type: 'based', fromKey: d.key, toKey: d.base.key, d: route(a, b) });
    }

    const bounds = nodes.length
      ? { x: 0, y: 0, w: Math.max(...nodes.map(n => n.x + n.w)) + L.margin, h: Math.max(y, ...nodes.map(n => n.y + n.h)) + L.margin }
      : { x: 0, y: 0, w: 400, h: 200 };
    return { nodes, edges, sections, bounds, byKey };
  }

  /**
   * Linie von a (abgeleitet) nach b (Basis):
   *   gleiche Zeile, benachbart → waagrecht; gleiche Zeile, weiter weg → Bogen über die Zeile
   *   gleiche Spalte, benachbart → senkrecht; gleiche Spalte, weiter weg → Bogen links daneben
   *   sonst → Kurve von der Unter-/Oberkante zur Ober-/Unterkante
   */
  function route(a, b) {
    const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const f = v => Math.round(v * 10) / 10;
    const C = (p, c1, c2, q) => `M${f(p.x)},${f(p.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(q.x)},${f(q.y)}`;
    const sameRow = Math.abs(a.y - b.y) < 1, sameCol = Math.abs(a.x - b.x) < 1;
    if (sameRow) {
      const gap = Math.abs(ca.x - cb.x) - (a.w + b.w) / 2;
      if (gap <= L.domGapX + 1) {
        const p = { x: ca.x < cb.x ? a.x + a.w : a.x, y: ca.y }, q = { x: ca.x < cb.x ? b.x : b.x + b.w, y: cb.y };
        return `M${f(p.x)},${f(p.y)} L${f(q.x)},${f(q.y)}`;
      }
      const lift = Math.min(70, 18 + Math.abs(ca.x - cb.x) * 0.18);
      const p = { x: ca.x, y: a.y }, q = { x: cb.x, y: b.y };
      return C(p, { x: p.x, y: p.y - lift }, { x: q.x, y: q.y - lift }, q);
    }
    if (sameCol) {
      const gap = Math.abs(ca.y - cb.y) - (a.h + b.h) / 2;
      if (gap <= L.domGapY + 1) {
        const p = { x: ca.x, y: ca.y < cb.y ? a.y + a.h : a.y }, q = { x: cb.x, y: ca.y < cb.y ? b.y : b.y + b.h };
        return `M${f(p.x)},${f(p.y)} L${f(q.x)},${f(q.y)}`;
      }
      const out = Math.min(70, 16 + Math.abs(ca.y - cb.y) * 0.18);
      const p = { x: a.x, y: ca.y }, q = { x: b.x, y: cb.y };
      return C(p, { x: p.x - out, y: p.y }, { x: q.x - out, y: q.y }, q);
    }
    const down = cb.y > ca.y;
    const p = { x: ca.x, y: down ? a.y + a.h : a.y }, q = { x: cb.x, y: down ? b.y : b.y + b.h };
    const k = Math.max(24, Math.min(110, Math.abs(q.y - p.y) * 0.45));
    return C(p, { x: p.x, y: p.y + (down ? k : -k) }, { x: q.x, y: q.y + (down ? -k : k) }, q);
  }

  return { build, grid, route };
})();
