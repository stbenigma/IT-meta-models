/*
 * diagrams.js – Layout (Kasten im Kasten) und Liniengeometrie; Diagramme im Dokument lesen und nachführen.
 *
 *   SL.dg.layout(dia, o)        { boxes, head, alias, order, containers, parents, floating, members, parentOf, kidsOf, nodes, auto }
 *                               o.auto: gespeicherte Positionen nicht beachten; o.drag { key, x, y }; o.resize { key, w, h }
 *   SL.dg.lineGeoms(dia, L, o)  Linien [{ key, kind, a, b, g, label, lines, … }]; o.show(line) → bool, o.patch(line, look)
 *   SL.dg.sync(dia, o)          fehlende Knoten, Positionen und Grössen schreiben (innerhalb von mutate)
 *   SL.dg.settle(dia, e)        nach dem Wachsen eines Kastens überlappende Nachbarn wegschieben (alle Ebenen nach aussen)
 *   SL.dg.snapshot()/follow(s)  Positionen beim Wechsel des umgebenden Kastens umrechnen, Beschriftungen mitführen
 *
 * Gespeichert wird nach Diagram-schema.json: Position der obersten Kästen absolut, sonst relativ zum umgebenden Kasten.
 * edges[] enthält nur Datenflüsse, deren Linie von Hand geformt wurde. systemRelations und variantOf werden immer
 * automatisch geführt: ihre elementId ist optional, und validate_semantics.py kann Verweise in ein System hinein
 * (#/Systems/X/systemRelations/Y) nicht auflösen.
 */
window.SL = window.SL || {};

SL.dg = (function () {
  const M = SL.model, S = SL.shapes, cfg = SL.config, C = cfg.diagram;
  const G = FY.geom.create(C);
  const { textWidth, wrap } = FY.util;
  const ins = M.insertOrdered;

  const isPt = p => !!p && typeof p.x === 'number' && typeof p.y === 'number';
  const isSize = z => !!z && typeof z.w === 'number' && typeof z.h === 'number';
  const keyOfRef = v => { const r = M.parseRef(v); return r && r.local ? r.key : null; };
  const mapOf = list => { const m = new Map(); for (const n of Array.isArray(list) ? list : []) if (n && typeof n === 'object') { const k = keyOfRef(n.elementRef); if (k && !m.has(k)) m.set(k, n); } return m; };
  const nodeMap = d => mapOf(d.nodes), edgeMap = d => mapOf(d.edges);

  const allBoxes = () => [...M.shownCats(), ...M.list('Systems')].filter(x => x.id && !x.duplicate);
  function members(d) { const all = allBoxes(); if (d.scope === 'all') return all; const nm = nodeMap(d); return all.filter(x => nm.has(x.key)); }
  const inDiagram = (d, x) => d.scope === 'all' ? !!x.id && !x.duplicate && (x.coll === 'Systems' || x.shown) : nodeMap(d).has(x.key);

  /* ---------------- Inhalt und Grösse eines Kastens ---------------- */
  const PLATFORM = { database: 'DBMS', application: 'App-Server', webapp: 'Web-Server', SAAS: 'SaaS' };
  function meta(x) {
    if (x.coll === 'Categories') return '';
    const v = S.type(x.type).meta.map(p => { const t = M.eff(x, p); return typeof t !== 'string' || !t ? null : p === 'platformType' ? PLATFORM[t] || t : p === 'version' ? 'v' + t.replace(/^v/i, '') : t; });
    if (x.base) v.unshift('Variante');
    return v.filter(Boolean).join(' · ');
  }
  const textCache = new Map();
  const nameLines = (name, w) => { const k = w + '|' + name; if (!textCache.has(k)) { if (textCache.size > 5000) textCache.clear(); textCache.set(k, wrap(name, cfg.fonts.name, w, 3)); } return textCache.get(k); };
  const shapeOf = x => x.coll === 'Categories' ? 'cat' : S.type(x.type).shape;
  /** Kasten ohne (sichtbaren) Inhalt: { w, h, lines, meta } */
  function leaf(x, badge) {
    const i = S.inset(shapeOf(x));
    const lines = nameLines(x.obj.name || x.id || '?', C.leafW - i.l - i.r - 12 - 26 - (badge ? C.toggleW : 0));
    return { w: C.leafW, h: C.leafH + Math.max(0, lines.length - 2) * C.lineH, lines, meta: meta(x) };
  }
  /** Kopf eines Kastens mit Inhalt */
  function headOf(x) {
    const i = S.inset(shapeOf(x)), mt = meta(x);
    const nameW = textWidth(x.obj.name || x.id || '?', x.coll === 'Categories' ? cfg.fonts.cat : cfg.fonts.name);
    const w = Math.min(C.maxHeadW, Math.ceil(nameW) + 24 + C.toggleW + (x.coll === 'Categories' ? 0 : 20) + i.l + i.r);
    return { w, h: i.t + (x.coll === 'Categories' ? C.catHead : C.sysHead + (mt ? C.metaH : 0)), meta: mt };
  }

  /* ---------------- Automatische Anordnung ---------------- */
  /** Kästen dicht packen (Skyline, unten-links): items [{ w, h }] in dieser Reihenfolge → { pos: [{x, y}], w, h } */
  function packInto(items, W, gap) {
    let sky = [{ x: 0, w: W + gap, y: 0 }];
    const pos = [];
    let maxW = 0, maxH = 0;
    for (const it of items) {
      const w = it.w + gap, h = it.h + gap;
      let best = null;
      for (let i = 0; i < sky.length; i++) {
        const x = sky[i].x;
        if (x + w > W + gap + 0.01) break;
        let y = 0;
        for (let j = i; j < sky.length && sky[j].x < x + w - 0.01; j++) y = Math.max(y, sky[j].y);
        if (!best || y < best.y - 0.01) best = { x, y };
      }
      pos.push(best);
      const next = [];
      for (const z of sky) {
        const x1 = z.x + z.w, b1 = best.x + w;
        if (x1 <= best.x + 0.01 || z.x >= b1 - 0.01) { next.push(z); continue; }
        if (z.x < best.x) next.push({ x: z.x, w: best.x - z.x, y: z.y });
        if (x1 > b1) next.push({ x: b1, w: x1 - b1, y: z.y });
      }
      next.push({ x: best.x, w, y: best.y + h });
      sky = next.sort((p, q) => p.x - q.x);
      maxW = Math.max(maxW, best.x + it.w); maxH = Math.max(maxH, best.y + it.h);
    }
    return { pos, w: maxW, h: maxH };
  }
  function pack(items, gap, minW) {
    if (!items.length) return { pos: [], w: 0, h: 0 };
    const widest = Math.max(minW || 0, ...items.map(i => i.w));
    const total = items.reduce((n, i) => n + i.w + gap, -gap);
    let best = null, bestScore = Infinity;
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const W = widest + (Math.max(widest, total) - widest) * Math.pow(i / steps, 1.6);
      const r = packInto(items, W, gap);
      const score = r.w * r.h * (1 + 0.35 * Math.abs(Math.log(r.w / r.h / C.aspect)));
      if (score < bestScore - 1) { best = r; bestScore = score; }
    }
    return best;
  }
  /** Schicht eines Kastens: Applikationen oben, Infrastruktur unten (bei Kategorien das Mittel des Inhalts) */
  function layerOf(x) {
    if (x.coll === 'Systems') return S.type(x.type).layer;
    const sys = M.inner(x).filter(y => y.coll === 'Systems' && !(y.container && y.container.coll === 'Systems'));
    return sys.length ? Math.round(sys.reduce((n, y) => n + S.type(y.type).layer, 0) / sys.length) : 0;
  }
  const autoOrder = size => (p, q) => layerOf(p) - layerOf(q) || size(q).h - size(p).h || size(q).w - size(p).w || M.sortByName(p, q);

  /* ---------------- Layout ---------------- */
  function layout(dia, o) {
    const opt = o || {};
    const d = dia.obj, nm = nodeMap(d);
    const auto = !!(opt.auto || dia.virtual);
    const mem = members(d), memSet = new Set(mem);
    const parentOf = x => (x.container && memSet.has(x.container) ? x.container : null);
    const kidMap = new Map();
    for (const x of mem) { const p = parentOf(x); if (p) { if (!kidMap.has(p)) kidMap.set(p, []); kidMap.get(p).push(x); } }
    const kidsOf = x => kidMap.get(x) || [];
    const posOf = x => { const n = auto ? null : nm.get(x.key); return n && isPt(n.position) ? n.position : null; };
    const L = { boxes: new Map(), head: new Map(), alias: new Map(), order: [], containers: new Set(), parents: new Set(), floating: new Set(),
      members: memSet, parentOf, kidsOf, nodes: nm, auto };
    const sizes = new Map();
    const measure = x => {
      if (sizes.has(x)) return sizes.get(x);
      const ch = kidsOf(x), node = nm.get(x.key), ist = S.inset(shapeOf(x));
      let z;
      if (ch.length) L.parents.add(x.key);
      if (ch.length && !(node && node.collapsed === true)) {
        const hd = headOf(x);
        const ox = C.pad + ist.l, oy = hd.h + (x.coll === 'Categories' ? 2 : 6);
        const slots = [];
        let right = 0, bottom = oy;
        const put = (c, dx, dy) => { const cz = measure(c); slots.push({ x: c, dx, dy }); right = Math.max(right, dx + cz.w); bottom = Math.max(bottom, dy + cz.h); };
        const placed = ch.filter(posOf), rest = ch.filter(c => !posOf(c));
        placed.forEach(c => { const p = posOf(c); put(c, Math.max(ox, p.x), Math.max(oy, p.y)); });
        if (rest.length) {
          rest.forEach(measure);
          rest.sort(autoOrder(c => sizes.get(c)));
          const pk = pack(rest.map(c => sizes.get(c)), C.gap, placed.length ? right - ox : hd.w - 2 * C.pad);
          const y0 = placed.length ? bottom + C.gap : oy;
          rest.forEach((c, i) => put(c, ox + pk.pos[i].x, y0 + pk.pos[i].y));
        }
        z = { w: Math.max(hd.w, right + C.pad + ist.r), h: bottom + C.pad + ist.b, head: hd.h, slots };
      } else {
        const lf = leaf(x, ch.length > 0);
        z = { w: lf.w, h: lf.h, head: lf.h, slots: [] };
        ch.forEach(measure);
      }
      const rs = opt.resize && opt.resize.key === x.key ? opt.resize : !auto && node && isSize(node.setSize) ? node.setSize : null;
      if (rs) z = Object.assign({}, z, { w: Math.max(z.w, Math.round(rs.w)), h: Math.max(z.h, Math.round(rs.h)) });
      sizes.set(x, z);
      return z;
    };
    const place = (x, X, Y, standIn, floating) => {
      if (opt.drag && x.key === opt.drag.key && !floating) return;
      const z = sizes.get(x), visible = standIn === null;
      L.alias.set(x.key, visible ? x.key : standIn);
      if (visible) {
        L.boxes.set(x.key, { x: X, y: Y, w: z.w, h: z.h });
        L.head.set(x.key, z.head);
        L.order.push(x.key);
        if (z.slots.length) L.containers.add(x.key);
        if (floating) L.floating.add(x.key);
        if (z.slots.length) z.slots.forEach(sl => place(sl.x, X + sl.dx, Y + sl.dy, null, floating));
        else kidsOf(x).forEach(c => place(c, X, Y, x.key, floating));
      } else kidsOf(x).forEach(c => place(c, X, Y, standIn, floating));
    };
    const roots = mem.filter(x => !parentOf(x));
    roots.forEach(measure);
    const withPos = roots.filter(posOf), without = roots.filter(x => !posOf(x));
    let x0 = 40, y0 = 40;
    if (withPos.length) {
      x0 = Math.min(...withPos.map(x => posOf(x).x));
      y0 = Math.max(...withPos.map(x => posOf(x).y + sizes.get(x).h)) + C.rootGap;
    }
    if (without.length) {
      without.sort(autoOrder(c => sizes.get(c)));
      const pk = pack(without.map(c => sizes.get(c)), C.rootGap);
      without.forEach((x, i) => place(x, x0 + pk.pos[i].x, y0 + pk.pos[i].y, null, false));
    }
    withPos.forEach(x => { const p = posOf(x); place(x, p.x, p.y, null, false); });
    if (opt.drag) { const x = M.entry(opt.drag.key); if (x && sizes.has(x)) place(x, opt.drag.x, opt.drag.y, null, true); }
    return L;
  }
  /** Innerster sichtbarer Kasten unter p (ohne exclude und schwebende) */
  function boxAt(L, p, exclude) {
    for (let i = L.order.length - 1; i >= 0; i--) {
      const k = L.order[i];
      if ((exclude && exclude.has(k)) || L.floating.has(k)) continue;
      const b = L.boxes.get(k);
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return k;
    }
    return null;
  }

  /* ---------------- Linien ---------------- */
  /** gespeicherte Zeichenangaben einer Kante (intern) */
  function look(edge) {
    const e = edge || {}, sp = e.startPoint || {}, ep = e.endPoint || {};
    const fix = a => a && a.auto !== true ? G.fromCompass(a) : null;
    const bends = Array.isArray(e.route) ? e.route.filter(r => r && isPt(r.point)).map(r => ({ x: r.point.x, y: r.point.y })) : [];
    return { ortho: bends.length > 0, bends, anchorA: fix(sp.anchor), anchorB: fix(ep.anchor), label: isPt(sp.labelPos) ? sp.labelPos : null };
  }
  const encloses = (p, q) => p.x <= q.x && p.y <= q.y && p.x + p.w >= q.x + q.w && p.y + p.h >= q.y + q.h;
  /**
   * Geometrie der sichtbaren Linien. Endet eine Linie in einem zugeklappten Kasten, wird sie an diesen gezeichnet;
   * mehrere gleichartige zwischen denselben Kästen werden dann zu einer Linie gebündelt (lines.length > 1).
   */
  function lineGeoms(dia, L, o) {
    const opt = o || {};
    const em = edgeMap(dia.obj);
    const items = [], bundles = new Map();
    for (const ln of M.lines()) {
      if (opt.show && !opt.show(ln)) continue;
      const a = L.alias.get(ln.a.key), b = L.alias.get(ln.b.key);
      if (!a || !b || (a === b && ln.a !== ln.b)) continue;
      const own = a === ln.a.key && b === ln.b.key;
      if (own) { items.push({ key: ln.key, kind: ln.kind, a, b, ownA: true, ownB: true, both: ln.both, lines: [ln] }); continue; }
      const k = [ln.kind, a, b].join('|'), back = bundles.get([ln.kind, b, a].join('|'));
      if (back && ln.kind === 'flow') { back.lines.push(ln); back.both = true; back.key = back.bkey; continue; }
      const it = bundles.get(k);
      if (it) { it.lines.push(ln); it.both = it.both || ln.both; it.key = it.bkey; continue; }
      const n = { key: ln.key, bkey: 'bundle:' + k, kind: ln.kind, a, b, ownA: a === ln.a.key, ownB: b === ln.b.key, both: ln.both, lines: [ln] };
      bundles.set(k, n); items.push(n);
    }
    const groups = new Map();
    for (const it of items) { const k = it.a < it.b ? it.a + '|' + it.b : it.b + '|' + it.a; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
    const obstacles = [...L.boxes.values()];
    for (const list of groups.values()) list.forEach((it, i) => {
      const A = L.boxes.get(it.a), B = L.boxes.get(it.b);
      const single = it.lines.length === 1 ? it.lines[0] : null;
      const edge = single && single.kind === 'flow' ? em.get(single.key) || null : null;
      let lk = look(edge);
      if (opt.patch && single) lk = opt.patch(it, lk);
      const off = (i - (list.length - 1) / 2) * C.fan * (it.a < it.b ? 1 : -1);
      const anchorA = it.ownA ? lk.anchorA : null, anchorB = it.ownB ? lk.anchorB : null;
      let g;
      if (it.a === it.b) { const [la, lb] = G.loopAnchors(i); g = G.curveGeom(A, anchorA || la, anchorB || lb, i); }
      else if (encloses(A, B) && !anchorA && !anchorB && !lk.ortho) g = G.nestedGeom(A, B, false, off);
      else if (encloses(B, A) && !anchorA && !anchorB && !lk.ortho) g = G.nestedGeom(B, A, true, off);
      else g = G.routeGeom(A, B, { ortho: lk.ortho, off, anchorA, anchorB, obstacles, bends: lk.bends.length ? lk.bends : null });
      const text = it.lines.length > 1 ? `${it.lines.length} ${it.kind === 'flow' ? 'Datenflüsse' : '× ' + S.line(it.kind).label}`
        : it.kind === 'flow' ? M.short(single.e) : S.line(it.kind).text;
      const autoLabel = { x: g.m.x, y: g.m.y - 5 };
      Object.assign(it, { edge, look: lk, g, label: Object.assign({ text, auto: autoLabel, stored: !!lk.label }, lk.label || autoLabel) });
    });
    placeLabels(L, items);
    return items;
  }
  /** Beschriftungen ohne gespeicherte Lage entlang ihrer Linie an eine freie Stelle rücken (Text der Kästen freihalten) */
  function placeLabels(L, items) {
    const busy = [];
    for (const [k, b] of L.boxes) busy.push(L.containers.has(k) ? { x: b.x, y: b.y, w: b.w, h: L.head.get(k) } : b);
    const rect = (p, w) => ({ x: p.x - w / 2, y: p.y - 11, w, h: 14 });
    const over = (r, b) => Math.max(0, Math.min(r.x + r.w, b.x + b.w) - Math.max(r.x, b.x)) * Math.max(0, Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y));
    const width = it => textWidth(it.label.text, cfg.fonts.label) + 4;
    items.forEach(it => { if (it.label.stored) busy.push(rect(it.label, width(it))); });
    for (const it of items) {
      if (it.label.stored || it.g.loop) continue;
      const pts = it.g.pts, seg = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y)), total = seg.reduce((n, l) => n + l, 0), w = width(it);
      const at = f => { let d = f * total; for (let i = 0; i < seg.length; i++) { if (d <= seg[i] || i === seg.length - 1) { const t = seg[i] ? d / seg[i] : 0; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t - 5 }; } d -= seg[i]; } return it.label.auto; };
      let best = null, cost = Infinity;
      for (const f of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.1, 0.9]) {
        for (const dy of [0, 16]) {
          const p = at(f), r = rect({ x: p.x, y: p.y + dy }, w), c = busy.reduce((n, b) => n + over(r, b), 0) + Math.abs(f - 0.5) * 60 + dy / 4;
          if (c < cost) { cost = c; best = { x: p.x, y: p.y + dy }; }
        }
      }
      Object.assign(it.label, best);
      busy.push(rect(best, w));
    }
  }

  /* ---------------- Dokument ändern (innerhalb von mutate, Index aktuell) ---------------- */
  const nodeTypeOf = x => x.coll === 'Categories' ? cfg.categoryNodeType : S.type(x.type).nodeType;
  function addNode(d, x, pos) {
    if (!Array.isArray(d.nodes)) ins(d, 'nodes', []);
    const n = { elementRef: M.ref(x) };
    if (pos) n.position = { x: Math.round(pos.x), y: Math.round(pos.y) };
    n.nodeType = nodeTypeOf(x);
    d.nodes.push(n);
    return n;
  }
  const newPoint = side => ({ anchor: { side, pos: 50, auto: true }, lineEndType: 'none' });
  function ensureEdge(d, f) {
    let e = edgeMap(d).get(f.key);
    if (!e) {
      if (!Array.isArray(d.edges)) ins(d, 'edges', []);
      e = { elementRef: M.ref(f), startPoint: newPoint('E'), endPoint: newPoint('W') };
      d.edges.push(e);
    }
    if (!e.startPoint || typeof e.startPoint !== 'object') ins(e, 'startPoint', newPoint('E'), cfg.edgeOrder);
    if (!e.endPoint || typeof e.endPoint !== 'object') ins(e, 'endPoint', newPoint('W'), cfg.edgeOrder);
    return e;
  }
  const ARROW = 'filled triangle arrow';
  const relPos = (L, x) => { const b = L.boxes.get(x.key), p = L.parentOf(x), pb = p && L.boxes.get(p.key); return { x: Math.round(b.x - (pb ? pb.x : 0)), y: Math.round(b.y - (pb ? pb.y : 0)) }; };

  function sync(dia, o) {
    const d = dia.obj, L = layout(dia, o);
    for (const key of L.order) {
      const x = M.entry(key), b = L.boxes.get(key);
      const n = L.nodes.get(key) || addNode(d, x, null);
      if (!isPt(n.position) || (o && o.auto)) ins(n, 'position', relPos(L, x), cfg.nodeOrder);
      const size = { w: Math.round(b.w), h: Math.round(b.h) };
      if (!isSize(n.size) || n.size.w !== size.w || n.size.h !== size.h) ins(n, 'size', size, cfg.nodeOrder);
    }
    if (!Array.isArray(d.edges)) return;
    for (const it of lineGeoms(dia, layout(dia), { show: l => l.kind === 'flow' })) {
      if (!it.edge) continue;
      const LL = L.boxes;
      for (const [p, pt, box, own, fixed, arrow] of [['startPoint', it.g.pa, it.a, it.ownA, it.look.anchorA, it.both], ['endPoint', it.g.pb, it.b, it.ownB, it.look.anchorB, true]]) {
        const ap = it.edge[p];
        if (!ap) continue;
        if (own && !fixed && LL.get(box)) {
          const c = G.compassOf(LL.get(box), pt), cur = ap.anchor;
          if (!cur || cur.side !== c.side || Math.abs(cur.pos - c.pos) > 0.5) ins(ap, 'anchor', { side: c.side, pos: c.pos, auto: true }, cfg.attachOrder);
        }
        const want = arrow ? ARROW : 'none';
        if ((ap.lineEndType === undefined || ap.lineEndType === 'none' || ap.lineEndType === ARROW) && ap.lineEndType !== want) ins(ap, 'lineEndType', want, cfg.attachOrder);
      }
    }
  }

  /** Nachbarn von e, die sein Kasten (nach dem Wachsen) überdeckt, nach rechts bzw. unten schieben; dann eine Ebene nach aussen */
  function settle(dia, e) {
    for (let x = e, n = 0; x && n < 50; n++) {
      const L = layout(dia);
      if (!L.boxes.has(x.key)) { x = L.parentOf(x); continue; }
      const par = L.parentOf(x);
      const sib = (par ? L.kidsOf(par) : [...L.members].filter(y => !L.parentOf(y))).filter(y => y !== x && L.boxes.has(y.key));
      const pos = new Map(sib.map(y => [y, Object.assign({}, L.boxes.get(y.key))]));
      const moved = new Set(), gap = par ? C.gap : C.rootGap / 2;
      const queue = [Object.assign({}, L.boxes.get(x.key))];
      for (let i = 0; queue.length && i < 2000; i++) {
        const b = queue.shift();
        for (const y of sib) {
          const q = pos.get(y);
          if (q === b || q.x >= b.x + b.w || q.x + q.w <= b.x || q.y >= b.y + b.h || q.y + q.h <= b.y) continue;
          const dx = b.x + b.w + gap - q.x, dy = b.y + b.h + gap - q.y;
          if (dx <= dy) q.x += dx; else q.y += dy;
          moved.add(y); queue.push(q);
        }
      }
      const pb = par ? L.boxes.get(par.key) : { x: 0, y: 0 };
      for (const y of moved) { const q = pos.get(y), nd = L.nodes.get(y.key); if (nd) ins(nd, 'position', { x: Math.round(q.x - pb.x), y: Math.round(q.y - pb.y) }, cfg.nodeOrder); }
      x = par;
    }
  }

  /* ---------------- Mitführen bei Änderungen ---------------- */
  function snapshot() {
    return M.list('Diagrams').map(dia => {
      const L = layout(dia), at = new Map();
      for (const x of L.members) { const p = L.parentOf(x); at.set(x.obj, { par: p ? p.obj : null, box: L.boxes.get(x.key) || null }); }
      const lab = new Map();
      if ((dia.obj.edges || []).some(e => e && e.startPoint && isPt(e.startPoint.labelPos)))
        for (const it of lineGeoms(dia, L, { show: l => l.kind === 'flow' })) if (it.edge && it.label.stored) lab.set(it.edge, it.label.auto);
      return { obj: dia.obj, at, lab };
    });
  }
  /**
   * true, wenn etwas geschrieben wurde. Neue und umgehängte Kästen werden eingereiht, Nachbarn weichen aus;
   * im Diagramm drawn nicht (dort setzt der Aufrufer die Lage selbst).
   */
  function follow(snap, drawn) {
    let any = false;
    for (const z of snap) {
      const dia = M.list('Diagrams').find(d => d.obj === z.obj);
      if (!dia) continue;
      const nm = nodeMap(dia.obj), mem = new Set(members(dia.obj)), fresh = [];
      for (const x of mem) {
        const was = z.at.get(x.obj), n = nm.get(x.key);
        if (!was) fresh.push(x);
        if (!was || !n || !isPt(n.position)) continue;
        const p = x.container && mem.has(x.container) ? x.container : null;
        if ((p ? p.obj : null) === was.par) continue;
        if (!p && was.box) n.position = { x: Math.round(was.box.x), y: Math.round(was.box.y) };
        else { delete n.position; fresh.push(x); }   // im neuen Kasten automatisch einreihen
        any = true;
      }
      if (fresh.length && dia.obj !== drawn) { sync(dia); fresh.forEach(x => settle(dia, x)); any = true; }
      if (z.lab.size) for (const it of lineGeoms(dia, layout(dia), { show: l => l.kind === 'flow' })) {
        const b = it.edge && z.lab.get(it.edge);
        if (!b || !it.label.stored) continue;
        const dx = Math.round(it.label.auto.x - b.x), dy = Math.round(it.label.auto.y - b.y);
        if (dx || dy) { const lp = it.edge.startPoint.labelPos; it.edge.startPoint.labelPos = { x: lp.x + dx, y: lp.y + dy }; any = true; }
      }
    }
    return any;
  }

  return { G, layout, leaf, meta, boxAt, lineGeoms, nodeMap, edgeMap, members, inDiagram, addNode, ensureEdge, sync, settle, snapshot, follow, relPos, shapeOf, isPt, encloses };
})();
