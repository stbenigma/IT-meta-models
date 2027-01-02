/*
 * diagrams.js – Diagramme im Dokument (Diagram-schema.json): Knoten und Kanten lesen, Layout mit verschachtelten
 * Subtypen, Geometrie der Beziehungslinien und das Nachführen abgeleiteter Zeichenangaben.
 *
 *   IM.dg.view(d)                  { attributes, examples } (Vorgabe: alle Attribute, keine Beispiele)
 *   IM.dg.nodeMap(d) / edgeMap(d)  Elementschlüssel ("#/Entities/E1") → Knoten- bzw. Kantenobjekt
 *   IM.dg.layout(dia, o)           Kästen: { boxes, head, alias, order, containers, parents, floating, members, parentOf }
 *   IM.dg.relGeoms(dia, L, o)      Linien: [{ r, edge, look, a, b, g, labels }]
 *   IM.dg.sync(d)                  abgeleitete Angaben schreiben (innerhalb von mutate): fehlende Knoten (scope all),
 *                                  size, automatische Andockpunkte (auto: true), lineEndType/lineType aus Kardinalität
 *                                  und Pflicht, fehlende labelPos, lineType der Knickpunkte. Vom Benutzer gesetzte
 *                                  Werte (Andockpunkt ohne auto, labelPos, route, setSize, position) bleiben.
 *   IM.dg.labelSnapshot() / followLabels(snap)   gespeicherte Verb-Positionen wandern mit, wenn sich die automatische
 *                                  Position ändert (Kasten verschoben, grösser geworden …)
 *
 * Positionen: oberste Kästen absolut, Subtypen relativ zur linken oberen Ecke ihres Supertyps (Schema).
 * Kanten: startPoint = fwd-Ende, endPoint = bwd-Ende. Ohne route gerade Linie, mit route rechtwinklig über die
 * Knickpunkte. Linienart: Hälfte an einem Ende gestrichelt, wenn das Ende nicht Pflicht ist (Barker).
 */
window.IM = window.IM || {};

IM.dg = (function () {
  const M = IM.model;
  const C = IM.config.diagram;
  const G = IM.geom;
  const CROW = "crow's foot";

  const view = d => {
    const v = d && d.view && typeof d.view === 'object' ? d.view : {};
    return { attributes: ['none', 'descriptive', 'mandatory', 'all'].includes(v.attributes) ? v.attributes : 'all', examples: v.examples === true };
  };
  const keyOfRef = v => { const r = M.parseRef(v); return r && r.local ? r.key : null; };
  function nodeMap(d) {
    const m = new Map();
    for (const n of Array.isArray(d.nodes) ? d.nodes : []) if (n && typeof n === 'object') { const k = keyOfRef(n.elementRef); if (k && !m.has(k)) m.set(k, n); }
    return m;
  }
  function edgeMap(d) {
    const m = new Map();
    for (const e of Array.isArray(d.edges) ? d.edges : []) if (e && typeof e === 'object') { const k = keyOfRef(e.elementRef); if (k && !m.has(k)) m.set(k, e); }
    return m;
  }
  const isPt = p => p && typeof p.x === 'number' && typeof p.y === 'number';
  const isSize = s => s && typeof s.w === 'number' && typeof s.h === 'number';

  /** Entitäten des Diagramms: scope all = alle, sonst die mit Knoten */
  function members(d) {
    const nm = nodeMap(d);
    return d.scope === 'all' ? M.list('Entities').filter(x => x.id) : M.list('Entities').filter(x => nm.has(x.key));
  }
  const inDiagram = (d, x) => d.scope === 'all' ? !!x.id : nodeMap(d).has(x.key);

  /* ---------------- Kasteninhalt und -grösse ---------------- */
  const exText = v => (Array.isArray(v) ? v : []).map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(', ');
  function boxContent(x, v) {
    const keys = x.keyAttrs;
    const attrs = v.attributes === 'none' ? [] : x.attrs.filter(a => v.attributes === 'all' || keys.has(a)
      || (v.attributes === 'mandatory' && a.obj.mandatory === true) || (v.attributes === 'descriptive' && a.obj.descriptive === true));
    const lines = attrs.map(a => ({ a, key: keys.has(a), pre: keys.has(a) ? '#' : a.obj.mandatory === true ? '*' : 'o', name: a.obj.name || '…', ex: v.examples ? exText(a.obj.examples) : '' }));
    return { lines, examples: v.examples ? exText(x.obj.examples) : '' };
  }
  function entSize(x, v) {
    const { lines, examples } = boxContent(x, v);
    const nameW = (x.obj.name || '?').length * C.chName;
    const lineW = lines.reduce((mx, l) => Math.max(mx, l.name.length * C.chText + 22 + (l.ex ? (l.ex.length + 3) * C.chSmall : 0)), 0);
    const exW = examples ? (examples.length + 6) * C.chSmall : 0;
    const w = Math.round(Math.min(C.maxW, Math.max(C.minW, nameW, lineW, exW) + 28));
    const body = lines.length * C.attrH + (examples ? C.exH : 0);
    return { w, h: body ? C.headH + body + 10 : C.headH + 6 };
  }

  /* ---------------- Layout ---------------- */
  /**
   * o.drag { key, x, y }: Kasten (mit Inhalt) an dieser absoluten Stelle zeichnen (schwebend)
   * o.resize { key, w, h }: vorläufige Grösse
   */
  function layout(dia, o) {
    const opt = o || {};
    const d = dia.obj, v = view(d), nm = nodeMap(d);
    const mem = members(d), memSet = new Set(mem);
    const parentOf = x => (x.sup && memSet.has(x.sup) ? x.sup : null);
    const kidsOf = x => x.kids.filter(k => memSet.has(k) && parentOf(k) === x);
    const L = { boxes: new Map(), head: new Map(), alias: new Map(), order: [], containers: new Set(), parents: new Set(), floating: new Set(),
      members: memSet, parentOf, kidsOf, view: v, nodes: nm, autoPlaced: new Set() };
    const sizes = new Map();
    const measure = x => {
      if (sizes.has(x)) return sizes.get(x);
      sizes.set(x, { w: 0, h: 0, head: 0, slots: [] }); // Schutz gegen Zyklen
      const own = entSize(x, v);
      const ch = kidsOf(x);
      const node = nm.get(x.key);
      if (ch.length) L.parents.add(x.key);
      const w0 = ch.length ? own.w + C.toggleW : own.w;
      let s = { w: w0, h: own.h, head: own.h, slots: [] };
      if (ch.length && !(node && node.collapsed === true)) {
        const ox = C.nestPad, oy = own.h + C.nestTop;
        let right = 0, bottom = oy;
        const fits = (c, cz, dx, dy) => { s.slots.push({ x: c, dx, dy }); right = Math.max(right, dx + cz.w); bottom = Math.max(bottom, dy + cz.h); };
        const placed = ch.filter(c => { const n = nm.get(c.key); return n && isPt(n.position); });
        const auto = ch.filter(c => !placed.includes(c));
        placed.forEach(c => { const p = nm.get(c.key).position; fits(c, measure(c), Math.max(ox, p.x), Math.max(oy, p.y)); });
        let y = placed.length ? bottom + C.nestGap : oy;
        for (let i = 0; i < auto.length; i += C.nestCols) {
          const row = auto.slice(i, i + C.nestCols).map(c => ({ c, cz: measure(c) }));
          let xx = ox;
          row.forEach(({ c, cz }) => { fits(c, cz, xx, y); L.autoPlaced.add(c.key); xx += cz.w + C.nestGap; });
          y += Math.max(...row.map(r => r.cz.h)) + C.nestGap;
        }
        s = { w: Math.max(w0, right + C.nestPad), h: bottom + C.nestPad, head: own.h, slots: s.slots };
      } else ch.forEach(measure);
      const rs = opt.resize && opt.resize.key === x.key ? opt.resize : node && isSize(node.setSize) ? node.setSize : null;
      if (rs) s = Object.assign({}, s, { w: Math.max(s.w, Math.round(rs.w)), h: Math.max(s.h, Math.round(rs.h)) });
      sizes.set(x, s);
      return s;
    };
    const place = (x, X, Y, standIn, floating) => {
      if (opt.drag && x.key === opt.drag.key && !floating) return;
      const s = sizes.get(x);
      const visible = standIn === null;
      L.alias.set(x.key, visible ? x.key : standIn);
      if (visible) {
        L.boxes.set(x.key, { x: X, y: Y, w: s.w, h: s.h });
        L.head.set(x.key, s.head);
        L.order.push(x.key);
        if (s.slots.length) L.containers.add(x.key);
        if (floating) L.floating.add(x.key);
      }
      if (!visible) kidsOf(x).forEach(c => place(c, X, Y, standIn, floating));
      else if (s.slots.length) s.slots.forEach(sl => place(sl.x, X + sl.dx, Y + sl.dy, null, floating));
      else kidsOf(x).forEach(c => place(c, X, Y, x.key, floating));
    };
    const roots = mem.filter(x => !parentOf(x));
    roots.forEach(measure);
    // oberste Kästen ohne Position: in Reihen unter die übrigen
    const withPos = roots.filter(x => { const n = nm.get(x.key); return n && isPt(n.position); });
    const without = roots.filter(x => !withPos.includes(x));
    let minX = Infinity, maxY = -Infinity;
    withPos.forEach(x => { const p = nm.get(x.key).position; minX = Math.min(minX, p.x); maxY = Math.max(maxY, p.y + sizes.get(x).h); });
    if (!withPos.length) { minX = 40; maxY = 40 - C.gridGapY; }
    let gx = minX, gy = maxY + C.gridGapY, rowH = 0, col = 0;
    const autoPos = new Map();
    for (const x of without) {
      const s = sizes.get(x);
      if (col === C.gridCols) { col = 0; gx = minX; gy += rowH + C.gridGapY; rowH = 0; }
      autoPos.set(x, { x: gx, y: gy });
      L.autoPlaced.add(x.key);
      gx += s.w + C.gridGapX; rowH = Math.max(rowH, s.h); col++;
    }
    roots.forEach(x => { const n = nm.get(x.key); const p = n && isPt(n.position) ? n.position : autoPos.get(x); place(x, p.x, p.y, null, false); });
    if (opt.drag) { const x = M.entry(opt.drag.key); if (x && sizes.has(x)) place(x, opt.drag.x, opt.drag.y, null, true); }
    return L;
  }
  /** Tiefster sichtbarer Kasten unter p (ohne exclude und schwebende) */
  function entityAt(L, p, exclude) {
    for (let i = L.order.length - 1; i >= 0; i--) {
      const k = L.order[i];
      if ((exclude && exclude.has(k)) || L.floating.has(k)) continue;
      const b = L.boxes.get(k);
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return k;
    }
    return null;
  }
  /** Ursprung relativer Positionen in einem Supertyp (seine linke obere Ecke) */
  const originOf = (L, key) => { const b = L.boxes.get(key); return b ? { x: b.x, y: b.y } : null; };

  /* ---------------- Linien ---------------- */
  /** Zeichenangaben einer Kante (intern) */
  function look(edge) {
    const e = edge || {};
    const sp = e.startPoint || {}, ep = e.endPoint || {};
    const fix = a => a && a.auto !== true ? G.fromCompass(a) : null;
    const route = Array.isArray(e.route) ? e.route.filter(r => r && isPt(r.point)).map(r => ({ x: r.point.x, y: r.point.y })) : [];
    return { ortho: route.length > 0, anchorA: fix(sp.anchor), anchorB: fix(ep.anchor), bends: route, labelA: isPt(sp.labelPos) ? sp.labelPos : null, labelB: isPt(ep.labelPos) ? ep.labelPos : null };
  }
  /** Beziehungen, die im Diagramm gezeichnet werden (beide Enden sichtbar, keine verschachtelte Vererbung) */
  function drawnRels(L) {
    const out = [];
    for (const r of M.list('Relations')) {
      if (!r.a || !r.b || !L.members.has(r.a) || !L.members.has(r.b)) continue;
      if (r.sub && L.parentOf(r.sub) === r.super) continue;
      out.push(r);
    }
    return out;
  }
  /**
   * Geometrie aller sichtbaren Beziehungen. o.patch(r, look) → look während des Ziehens; o.cache/o.frozen wie im
   * bisherigen Editor (beim Verschieben werden unbeteiligte rechtwinklige Linien nicht neu berechnet).
   */
  function relGeoms(dia, L, o) {
    const opt = o || {};
    const em = edgeMap(dia.obj);
    const groups = new Map();
    for (const r of drawnRels(L)) {
      const a = L.alias.get(r.a.key), b = L.alias.get(r.b.key);
      if (!a || !b || (a === b && r.a !== r.b)) continue;
      const k = [a, b].sort().join('|');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ r, a, b });
    }
    const out = [];
    const obstacles = [...L.boxes.values()];
    for (const list of groups.values()) list.forEach(({ r, a, b }, i) => {
      const A = L.boxes.get(a), B = L.boxes.get(b);
      if (!A || !B) return;
      const edge = em.get(r.key) || null;
      let lk = look(edge);
      if (opt.patch) lk = opt.patch(r, lk);
      const off = (i - (list.length - 1) / 2) * C.fan * (a < b ? 1 : -1);
      let anchorA = a === r.a.key ? lk.anchorA : null, anchorB = b === r.b.key ? lk.anchorB : null;
      let g;
      if (a === b) {
        const [la, lb] = G.loopAnchors(i);
        anchorA = anchorA || la; anchorB = anchorB || lb;
        if (!lk.ortho) g = G.curveGeom(A, anchorA, anchorB, i);
      }
      if (!g) {
        const reuse = opt.frozen && lk.ortho && !L.floating.has(a) && !L.floating.has(b) && opt.cache && opt.cache.get(r.key);
        g = reuse || G.routeGeom(A, B, { ortho: lk.ortho, off, anchorA, anchorB, obstacles, bends: lk.bends.length ? lk.bends : null });
        if (!opt.frozen && opt.cache) opt.cache.set(r.key, g);
      }
      const auto = G.labelPos(g);
      const ends = [M.end(r, 'fwd'), M.end(r, 'bwd')];
      const labels = [0, 1].map(j => {
        const text = typeof ends[j].assocText === 'string' ? ends[j].assocText.trim() : '';
        const st = j ? lk.labelB : lk.labelA;
        const p = st || auto[j];
        return Object.assign({ x: p.x, y: p.y, a: auto[j].a, text, auto: auto[j], stored: !!st }, G.arrowFor(j ? g.uB : g.uA));
      });
      out.push({ r, edge, look: lk, a, b, g, labels, ownA: a === r.a.key, ownB: b === r.b.key });
    });
    return out;
  }

  /* ---------------- Dokument ändern ---------------- */
  const ins = (o, p, v, order) => M.insertOrdered(o, p, v, order);
  const cfg = IM.config;
  function addNode(d, ref, pos, extra) {
    if (!Array.isArray(d.nodes)) ins(d, 'nodes', [], cfg.propertyOrder);
    const n = { elementRef: ref };
    if (!d.nodeTypeDefault) n.nodeType = C.nodeType;
    if (pos) n.position = { x: Math.round(pos.x), y: Math.round(pos.y) };
    Object.assign(n, extra || {});
    d.nodes.push(n);
    return n;
  }
  /** Kanten zu den Beziehungen refs in allen Diagrammen entfernen */
  function dropEdges(doc, refs) {
    const keys = new Set(refs.map(keyOfRef));
    for (const d of doc.Diagrams || []) if (Array.isArray(d.edges)) {
      d.edges = d.edges.filter(e => !(e && keys.has(keyOfRef(e.elementRef))));
      if (!d.edges.length) delete d.edges;
    }
  }
  function ensureEdge(d, r) {
    const em = edgeMap(d);
    let e = em.get(r.key);
    if (!e) {
      if (!Array.isArray(d.edges)) ins(d, 'edges', [], cfg.propertyOrder);
      e = { elementRef: M.ref(r), startPoint: { anchor: { side: 'E', pos: 50, auto: true }, lineEndType: 'none' }, endPoint: { anchor: { side: 'W', pos: 50, auto: true }, lineEndType: 'none' } };
      d.edges.push(e);
    }
    for (const p of ['startPoint', 'endPoint']) if (!e[p] || typeof e[p] !== 'object') ins(e, p, { anchor: { side: 'E', pos: 50, auto: true }, lineEndType: 'none' }, cfg.edgeOrder);
    return e;
  }
  const setIf = (o, p, v, order) => { if (JSON.stringify(o[p]) !== JSON.stringify(v)) ins(o, p, v, order); };
  const derivedEnd = en => ({ lineEndType: en.cardinality === 'M' ? CROW : 'none', lineType: en.mandatory === true ? 'solid' : 'dashed' });
  const ownLineEnd = v => v === undefined || v === 'none' || v === CROW;
  const ownLineType = v => v === undefined || v === 'solid' || v === 'dashed';
  const round1 = v => Math.round(v * 10) / 10;

  /** Abgeleitete Zeichenangaben eines Diagramms schreiben (innerhalb von mutate, Index muss aktuell sein). */
  function sync(dia) {
    const d = dia.obj;
    const L = layout(dia);
    const nm = L.nodes;
    // Knoten: fehlende (scope all) anlegen, Position nur wenn fehlend, size immer
    for (const key of L.order) {
      const x = M.entry(key);
      const b = L.boxes.get(key);
      const par = L.parentOf(x);
      const org = par ? originOf(L, par.key) : { x: 0, y: 0 };
      let n = nm.get(key);
      if (!n) n = addNode(d, M.ref(x), null);
      if (!isPt(n.position)) ins(n, 'position', { x: Math.round(b.x - org.x), y: Math.round(b.y - org.y) }, cfg.nodeOrder);
      const size = { w: Math.round(b.w), h: Math.round(b.h) };
      if (!isSize(n.size) || n.size.w !== size.w || n.size.h !== size.h) ins(n, 'size', size, cfg.nodeOrder);
    }
    // Kanten
    const rgs = relGeoms(dia, L);
    for (const rg of rgs) {
      const e = ensureEdge(d, rg.r);
      const ends = [['startPoint', M.end(rg.r, 'fwd'), rg.g.pa, rg.a, rg.ownA, rg.look.anchorA, 0], ['endPoint', M.end(rg.r, 'bwd'), rg.g.pb, rg.b, rg.ownB, rg.look.anchorB, 1]];
      for (const [p, en, pt, boxKey, own, fixed, j] of ends) {
        const ap = e[p];
        if (own && !fixed) {
          const c = G.compassOf(L.boxes.get(boxKey), pt);
          const cur = ap.anchor;
          if (!cur || cur.auto !== true || cur.side !== c.side || Math.abs(cur.pos - c.pos) > 0.5) ins(ap, 'anchor', { side: c.side, pos: c.pos, auto: true }, cfg.attachOrder);
        }
        const dv = derivedEnd(en);
        if (ownLineEnd(ap.lineEndType)) setIf(ap, 'lineEndType', dv.lineEndType, cfg.attachOrder);
        if (ownLineType(ap.lineType)) setIf(ap, 'lineType', dv.lineType, cfg.attachOrder);
        const lb = rg.labels[j];
        if (lb.text && !isPt(ap.labelPos)) ins(ap, 'labelPos', { x: Math.round(lb.x), y: Math.round(lb.y) }, cfg.attachOrder);
      }
      // Linienart der Knickpunkte: Hälfte, in der das Segment ab dem Knickpunkt beginnt
      if (rg.look.ortho && Array.isArray(e.route)) {
        const pts = rg.g.pts;
        const seg = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
        const half = seg.reduce((s, l) => s + l, 0) / 2;
        const t0 = derivedEnd(M.end(rg.r, 'fwd')).lineType, t1 = derivedEnd(M.end(rg.r, 'bwd')).lineType;
        for (const rp of e.route) {
          if (!rp || !isPt(rp.point) || !ownLineType(rp.lineType)) continue;
          let acc = 0, at = -1;
          for (let i = 0; i < pts.length; i++) {
            if (Math.abs(pts[i].x - rp.point.x) < 0.6 && Math.abs(pts[i].y - rp.point.y) < 0.6) { at = acc; break; }
            if (i < seg.length) acc += seg[i];
          }
          if (at >= 0) setIf(rp, 'lineType', at < half ? t0 : t1);
        }
      }
    }
  }

  /* ---------------- Verb-Positionen mitführen ---------------- */
  function labelSnapshot() {
    const snap = new Map();
    for (const dia of M.list('Diagrams')) {
      try {
        const L = layout(dia);
        for (const rg of relGeoms(dia, L)) if (rg.edge) snap.set(rg.edge, rg.labels.map(l => l.auto));
      } catch (ex) { /* kaputtes Diagramm: nichts mitführen */ }
    }
    return snap;
  }
  function followLabels(snap) {
    for (const dia of M.list('Diagrams')) {
      let rgs;
      try { rgs = relGeoms(dia, layout(dia)); } catch (ex) { continue; }
      for (const rg of rgs) {
        const before = rg.edge && snap.get(rg.edge);
        if (!before) continue;
        ['startPoint', 'endPoint'].forEach((p, j) => {
          const ap = rg.edge[p];
          if (!ap || !isPt(ap.labelPos)) return;
          const dx = rg.labels[j].auto.x - before[j].x, dy = rg.labels[j].auto.y - before[j].y;
          if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
          ap.labelPos = { x: Math.round(ap.labelPos.x + dx), y: Math.round(ap.labelPos.y + dy) };
        });
      }
    }
  }

  return { view, nodeMap, edgeMap, members, inDiagram, boxContent, entSize, layout, entityAt, originOf, look, relGeoms, drawnRels,
    addNode, dropEdges, ensureEdge, sync, labelSnapshot, followLabels, keyOfRef, isPt, round1, CROW };
})();
