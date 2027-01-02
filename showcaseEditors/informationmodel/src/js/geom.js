/*
 * geom.js – Liniengeometrie des Barker-Diagramms (aus dem bisherigen Editor übernommen, fachneutral):
 * gerade Linien zwischen Kästen, Schleifen (rekursive Beziehung), rechtwinklige Linien mit Umfahren von Kästen
 * (A* auf einem dünnen Raster), Andockpunkte, Lage der Verb-Beschriftung, Bögen (exklusives Oder).
 *
 * Seiten intern: 't' 'r' 'b' 'l'; in der Datei (Diagram-schema.json, Anchor.side): 'N' 'E' 'S' 'W', pos in Prozent.
 */
window.IM = window.IM || {};

IM.geom = (function () {
  const C = IM.config.diagram;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const NORMAL = { t: { x: 0, y: -1 }, r: { x: 1, y: 0 }, b: { x: 0, y: 1 }, l: { x: -1, y: 0 } };
  const TO_COMPASS = { t: 'N', r: 'E', b: 'S', l: 'W' }, FROM_COMPASS = { N: 't', E: 'r', S: 'b', W: 'l' };

  /** Wo der Strahl von c in Richtung (ux,uy) den Kasten b verlässt */
  function edgePoint(c, b, ux, uy) {
    let tx = Infinity, ty = Infinity;
    if (ux > 1e-6) tx = (b.x + b.w - c.x) / ux; else if (ux < -1e-6) tx = (b.x - c.x) / ux;
    if (uy > 1e-6) ty = (b.y + b.h - c.y) / uy; else if (uy < -1e-6) ty = (b.y - c.y) / uy;
    const tt = Math.max(0, Math.min(tx, ty));
    return { x: c.x + ux * tt, y: c.y + uy * tt };
  }

  /** Krähenfuss an P, öffnet sich von der Linie weg (u zeigt entlang der Linie) */
  function crowPath(P, u) {
    const n = { x: -u.y, y: u.x }, Q = { x: P.x + u.x * 15, y: P.y + u.y * 15 };
    return `M${Q.x},${Q.y}L${P.x + n.x * 8},${P.y + n.y * 8}M${Q.x},${Q.y}L${P.x},${P.y}M${Q.x},${Q.y}L${P.x - n.x * 8},${P.y - n.y * 8}`;
  }

  const pathOf = pts => pts.map((p, i) => (i ? 'L' : 'M') + r2(p.x) + ',' + r2(p.y)).join('');
  const r2 = v => Math.round(v * 100) / 100;
  const unit = (p, q) => { const L = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: (q.x - p.x) / L, y: (q.y - p.y) / L }; };

  /** Gerade Linie zwischen zwei Kästen, seitlich um off verschoben (parallele Beziehungen) */
  function lineGeom(A, B, off) {
    const ca = { x: A.x + A.w / 2, y: A.y + A.h / 2 }, cb = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
    const dx = cb.x - ca.x, dy = cb.y - ca.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, n = { x: -uy, y: ux };
    const oa = clamp(off, -Math.min(A.w, A.h) / 3, Math.min(A.w, A.h) / 3);
    const ob = clamp(off, -Math.min(B.w, B.h) / 3, Math.min(B.w, B.h) / 3);
    const pa = edgePoint({ x: ca.x + n.x * oa, y: ca.y + n.y * oa }, A, ux, uy);
    const pb = edgePoint({ x: cb.x + n.x * ob, y: cb.y + n.y * ob }, B, -ux, -uy);
    return geomOf([pa, pb], { x: ux, y: uy }, { x: -ux, y: -uy });
  }

  /** Andockpunkte einer rekursiven Beziehung: über der rechten oberen Ecke, je Index aufgefächert */
  const loopAnchors = i => [{ side: 't', t: clamp(0.82 - i * 0.12, 0.1, 0.9) }, { side: 'r', t: clamp(0.25 + i * 0.15, 0.1, 0.9) }];

  /** Rekursive Beziehung als Kurve */
  function curveGeom(A, aA, aB, i) {
    const s = anchorPoint(A, aA), e = anchorPoint(A, aB);
    const reach = 60 + (i || 0) * 14;
    const c1 = { x: s.p.x + s.n.x * reach, y: s.p.y + s.n.y * reach }, c2 = { x: e.p.x + e.n.x * reach, y: e.p.y + e.n.y * reach };
    const p01 = mid(s.p, c1), p12 = mid(c1, c2), p23 = mid(c2, e.p), p012 = mid(p01, p12), p123 = mid(p12, p23), m = mid(p012, p123);
    const f = p => r2(p.x) + ',' + r2(p.y);
    return {
      pa: s.p, pb: e.p, m, uA: s.n, uB: e.n,
      halfA: `M${f(s.p)}C${f(p01)} ${f(p012)} ${f(m)}`, halfB: `M${f(m)}C${f(p123)} ${f(p23)} ${f(e.p)}`,
      full: `M${f(s.p)}C${f(c1)} ${f(c2)} ${f(e.p)}`, loop: true, pts: [s.p, e.p]
    };
  }

  /** Automatische Lage der Verben nahe an beiden Enden: [{x, y, a}] (a = text-anchor) */
  function labelPos(g) {
    const { pa, pb, uA, uB } = g;
    if (Math.abs(uA.x) >= Math.abs(uA.y)) {
      return [
        { x: pa.x + uA.x * 20, y: pa.y + uA.y * 20 - 8, a: uA.x > 0 ? 'start' : 'end' },
        { x: pb.x + uB.x * 20, y: pb.y + uB.y * 20 + 16, a: uB.x > 0 ? 'start' : 'end' }
      ];
    }
    return [
      { x: pa.x + uA.x * 20 + 10, y: pa.y + uA.y * 24 + (uA.y > 0 ? 9 : 0), a: 'start' },
      { x: pb.x + uB.x * 20 - 10, y: pb.y + uB.y * 24 + (uB.y > 0 ? 9 : 0), a: 'end' }
    ];
  }
  /** Pfeil der Leserichtung (die Linie verlässt dieses Ende in Richtung u) */
  function arrowFor(u) {
    if (Math.abs(u.x) >= Math.abs(u.y)) return u.x >= 0 ? { arrow: '►', first: false } : { arrow: '◄', first: true };
    return u.y >= 0 ? { arrow: '▼', first: false } : { arrow: '▲', first: false };
  }

  /* ---------- Andockpunkte ---------- */
  function anchorPoint(b, a) {
    const t = clamp(a.t, 0, 1);
    const p = a.side === 't' ? { x: b.x + b.w * t, y: b.y } : a.side === 'b' ? { x: b.x + b.w * t, y: b.y + b.h }
      : a.side === 'l' ? { x: b.x, y: b.y + b.h * t } : { x: b.x + b.w, y: b.y + b.h * t };
    return { p, n: NORMAL[a.side] };
  }
  /** Andockpunkt am Rand von b, der p am nächsten liegt */
  function nearestAnchor(b, p) {
    const tx = clamp((p.x - b.x) / b.w, 0, 1), ty = clamp((p.y - b.y) / b.h, 0, 1);
    const cx = b.x + tx * b.w, cy = b.y + ty * b.h;
    const dist = (x, y) => Math.hypot(p.x - x, p.y - y);
    const d = [['t', dist(cx, b.y)], ['b', dist(cx, b.y + b.h)], ['l', dist(b.x, cy)], ['r', dist(b.x + b.w, cy)]];
    const side = d.sort((u, v) => u[1] - v[1])[0][0];
    return { side, t: Math.round((side === 't' || side === 'b' ? tx : ty) * 1000) / 1000 };
  }
  /** Seite und Lage in Prozent eines Randpunkts (für die Datei) */
  function compassOf(b, p) {
    const d = [['t', Math.abs(p.y - b.y)], ['b', Math.abs(p.y - b.y - b.h)], ['l', Math.abs(p.x - b.x)], ['r', Math.abs(p.x - b.x - b.w)]];
    const side = d.sort((u, v) => u[1] - v[1])[0][0];
    const t = side === 't' || side === 'b' ? (p.x - b.x) / b.w : (p.y - b.y) / b.h;
    return { side: TO_COMPASS[side], pos: Math.round(Math.min(1, Math.max(0, t)) * 1000) / 10 };
  }
  const fromCompass = a => a && FROM_COMPASS[a.side] && typeof a.pos === 'number' ? { side: FROM_COMPASS[a.side], t: clamp(a.pos, 0, 100) / 100 } : null;
  const toCompass = a => ({ side: TO_COMPASS[a.side], pos: Math.round(a.t * 1000) / 10 });

  function autoSides(A, B) {
    const dx = B.x + B.w / 2 - (A.x + A.w / 2), dy = B.y + B.h / 2 - (A.y + A.h / 2);
    const gapX = Math.max(B.x - (A.x + A.w), A.x - (B.x + B.w));
    const gapY = Math.max(B.y - (A.y + A.h), A.y - (B.y + B.h));
    if (gapX > 0 && (gapX >= gapY || Math.abs(dx) >= Math.abs(dy))) return dx > 0 ? ['r', 'l'] : ['l', 'r'];
    return dy > 0 ? ['b', 't'] : ['t', 'b'];
  }

  /* ---------- Polylinien ---------- */
  function simplify(pts) {
    const out = [];
    pts.forEach(p => {
      const q = out[out.length - 1];
      if (q && Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) < 0.5) return;
      const r = out[out.length - 2];
      if (q && r && ((Math.abs(r.x - q.x) < 0.5 && Math.abs(q.x - p.x) < 0.5) || (Math.abs(r.y - q.y) < 0.5 && Math.abs(q.y - p.y) < 0.5))) out[out.length - 1] = p;
      else out.push(p);
    });
    return out;
  }
  /** Polylinie in der Mitte (halbe Länge) teilen */
  function splitHalf(pts) {
    const seg = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    let rest = seg.reduce((s, l) => s + l, 0) / 2;
    for (let i = 0; i < seg.length; i++) {
      if (rest <= seg[i] || i === seg.length - 1) {
        const f = seg[i] ? Math.min(1, rest / seg[i]) : 0;
        const m = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f };
        return { a: [...pts.slice(0, i + 1), m], b: [m, ...pts.slice(i + 1)], m, seg: i };
      }
      rest -= seg[i];
    }
    return { a: pts, b: pts, m: pts[0], seg: 0 };
  }
  function geomOf(pts, uA, uB) {
    const h = splitHalf(pts);
    return { pa: pts[0], pb: pts[pts.length - 1], m: h.m, uA, uB, halfA: pathOf(h.a), halfB: pathOf(h.b), full: pathOf(pts), loop: false, pts, midSeg: h.seg };
  }

  function crosses(p, q, b) {
    const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    return x1 > b.x + 1 && x0 < b.x + b.w - 1 && y1 > b.y + 1 && y0 < b.y + b.h - 1;
  }

  function bestElbow(p1, p2, nA, nB, boxes, others) {
    const STUB = C.stub;
    const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
    const x0 = Math.min(p1.x, p2.x), x1 = Math.max(p1.x, p2.x), y0 = Math.min(p1.y, p2.y), y1 = Math.max(p1.y, p2.y);
    const between = others.filter(b => b.x < x1 && b.x + b.w > x0 && b.y < y1 + STUB && b.y + b.h > y0 - STUB);
    const all = [...boxes, ...between];
    const left = Math.min(...all.map(b => b.x)) - STUB, right = Math.max(...all.map(b => b.x + b.w)) + STUB;
    const top = Math.min(...all.map(b => b.y)) - STUB, bottom = Math.max(...all.map(b => b.y + b.h)) + STUB;
    const cands = [
      [{ x: p2.x, y: p1.y }], [{ x: p1.x, y: p2.y }],
      [{ x: mx, y: p1.y }, { x: mx, y: p2.y }], [{ x: p1.x, y: my }, { x: p2.x, y: my }],
      ...[left, right].map(x => [{ x, y: p1.y }, { x, y: p2.y }]),
      ...[top, bottom].map(y => [{ x: p1.x, y }, { x: p2.x, y }])
    ];
    const score = inner => {
      const path = [p1, ...inner, p2];
      let cost = 0;
      for (let i = 1; i < path.length; i++) {
        const p = path[i - 1], q = path[i];
        cost += Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
        if (boxes.some(b => crosses(p, q, b))) cost += 1e5;
        cost += 1e4 * others.filter(b => crosses(p, q, b)).length;
      }
      const first = unit(p1, path[1]), last = unit(path[path.length - 2], p2);
      if (first.x * nA.x + first.y * nA.y < -0.5) cost += 1e4;
      if (last.x * nB.x + last.y * nB.y > 0.5) cost += 1e4;
      return cost + inner.length * 8;
    };
    return cands.reduce((best, c) => (score(c) < score(best) ? c : best));
  }

  /* ---------- Umfahren von Kästen (A* auf dünnem Raster) ---------- */
  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(k, v) {
      const a = this.a; a.push({ k, v });
      for (let i = a.length - 1; i > 0;) { const p = (i - 1) >> 1; if (a[p].k <= a[i].k) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        for (let i = 0; ;) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < a.length && a[l].k < a[m].k) m = l;
          if (r < a.length && a[r].k < a[m].k) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]]; i = m;
        }
      }
      return top;
    }
  }
  const DIRS = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  const dirOf = n => DIRS.findIndex(d => d.x === Math.sign(n.x) && d.y === Math.sign(n.y));

  function routeAround(p1, nA, p2, nB, obstacles) {
    const MARGIN = C.routeMargin, BEND = C.bendCost;
    const solve = obs => {
      const xs = [...new Set([p1.x, p2.x, (p1.x + p2.x) / 2, ...obs.flatMap(b => [b.x - MARGIN, b.x + b.w + MARGIN])])].sort((a, b) => a - b);
      const ys = [...new Set([p1.y, p2.y, (p1.y + p2.y) / 2, ...obs.flatMap(b => [b.y - MARGIN, b.y + b.h + MARGIN])])].sort((a, b) => a - b);
      const W = xs.length, H = ys.length;
      const inside = (x, y) => obs.some(b => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
      const free = (p, q) => !obs.some(b => crosses(p, q, b));
      const xi = xs.indexOf(p1.x), yi = ys.indexOf(p1.y), xt = xs.indexOf(p2.x), yt = ys.indexOf(p2.y);
      const d0 = dirOf(nA), dEnd = dirOf({ x: -nB.x, y: -nB.y });
      const key = (i, j, d) => (j * W + i) * 4 + d;
      const best = new Map(), prev = new Map();
      const heap = new Heap();
      const start = key(xi, yi, d0);
      best.set(start, 0); heap.push(0, start);
      const bestEnd = () => best.has(-1) ? best.get(-1) : Infinity;
      while (heap.size) {
        const { k: cost, v: s } = heap.pop();
        if (cost >= bestEnd()) break;
        if (cost > (best.has(s) ? best.get(s) : Infinity)) continue;
        const d = s % 4, cell = (s - d) / 4, i = cell % W, j = (cell - i) / W;
        if (i === xt && j === yt) {
          const total = cost + (d === dEnd ? 0 : BEND);
          if (total < bestEnd()) { best.set(-1, total); prev.set(-1, s); }
          continue;
        }
        for (let nd = 0; nd < 4; nd++) {
          if (nd === (d + 2) % 4) continue;
          const ni = i + DIRS[nd].x, nj = j + DIRS[nd].y;
          if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
          const p = { x: xs[i], y: ys[j] }, q = { x: xs[ni], y: ys[nj] };
          if (inside(q.x, q.y) || !free(p, q)) continue;
          const c = cost + Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + (nd === d ? 0 : BEND);
          const nk = key(ni, nj, nd);
          if (c < (best.has(nk) ? best.get(nk) : Infinity)) { best.set(nk, c); prev.set(nk, s); heap.push(c, nk); }
        }
      }
      if (!prev.has(-1)) return null;
      const cells = [];
      for (let s = prev.get(-1); s !== undefined; s = prev.get(s)) {
        const d = s % 4, cell = (s - d) / 4, i = cell % W;
        cells.push({ x: xs[i], y: ys[(cell - i) / W] });
        if (s === start) break;
      }
      return simplify(cells.reverse()).slice(1, -1);
    };
    const pad = 160;
    const x0 = Math.min(p1.x, p2.x) - pad, x1 = Math.max(p1.x, p2.x) + pad, y0 = Math.min(p1.y, p2.y) - pad, y1 = Math.max(p1.y, p2.y) + pad;
    const near = obstacles.filter(b => b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0);
    if (near.length === obstacles.length) return solve(obstacles);
    const quick = solve(near);
    const path = quick && [p1, ...quick, p2];
    const ok = path && path.slice(1).every((q, i) => !obstacles.some(b => crosses(path[i], q, b)));
    return ok ? quick : solve(obstacles);
  }

  function joint(p, q, leaveHoriz) {
    if (Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5) return [];
    return [leaveHoriz ? { x: q.x, y: p.y } : { x: p.x, y: q.y }];
  }

  /**
   * Linie zwischen zwei Kästen: gerade (ortho false) oder rechtwinklig; an Andockpunkten des Benutzers (anchorA/B)
   * oder automatisch. Rechtwinklige Linien folgen den gespeicherten Knickpunkten (bends) oder umfahren die Kästen.
   */
  function routeGeom(A, B, o) {
    const off = o.off || 0;
    if (!o.ortho) {
      if (!o.anchorA && !o.anchorB) return lineGeom(A, B, off);
      const ca = { x: A.x + A.w / 2, y: A.y + A.h / 2 }, cb = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
      const fixedA = o.anchorA && anchorPoint(A, o.anchorA).p, fixedB = o.anchorB && anchorPoint(B, o.anchorB).p;
      const toward = (from, b, target) => { const u = unit(from, target); return edgePoint(from, b, u.x, u.y); };
      const pa = fixedA || toward(ca, A, fixedB || cb);
      const pb = fixedB || toward(cb, B, pa);
      return geomOf([pa, pb], unit(pa, pb), unit(pb, pa));
    }
    const [sa, sb] = autoSides(A, B);
    const end = (b, anchor, side, shift) => {
      if (anchor) return anchorPoint(b, anchor);
      const span = side === 't' || side === 'b' ? b.w : b.h;
      return anchorPoint(b, { side, t: 0.5 + clamp(shift, -span / 3, span / 3) / span });
    };
    const a = end(A, o.anchorA, sa, off), b = end(B, o.anchorB, sb, -off);
    const p1 = { x: a.p.x + a.n.x * C.stub, y: a.p.y + a.n.y * C.stub };
    const p2 = { x: b.p.x + b.n.x * C.stub, y: b.p.y + b.n.y * C.stub };
    let inner;
    if (o.bends && o.bends.length) {
      const first = o.bends[0], last = o.bends[o.bends.length - 1];
      inner = [...joint(p1, first, a.n.x !== 0), ...o.bends, ...joint(last, p2, b.n.x === 0)];
    } else {
      const encloses = (x, bb) => x !== bb && x.x <= bb.x && x.y <= bb.y && x.x + x.w >= bb.x + bb.w && x.y + x.h >= bb.y + bb.h;
      const obs = [A, B, ...(o.obstacles || []).filter(x => x !== A && x !== B)].filter(x => !encloses(x, A) && !encloses(x, B));
      inner = routeAround(p1, a.n, p2, b.n, obs) || bestElbow(p1, p2, a.n, b.n, [A, B], obs.slice(2));
    }
    const g = geomOf(simplify([a.p, p1, ...inner, p2, b.p]), a.n, b.n);
    g.stubs = [p1, p2];
    g.corners = simplify([p1, ...inner, p2]).slice(1, -1);
    return g;
  }

  /** Segment i einer Polylinie quer verschieben */
  function shiftSegment(pts, i, d) {
    const out = pts.map(p => ({ x: p.x, y: p.y }));
    const horiz = Math.abs(pts[i].y - pts[i + 1].y) < 0.5;
    for (const k of [i, i + 1]) { if (horiz) out[k].y = Math.round(pts[k].y + d); else out[k].x = Math.round(pts[k].x + d); }
    return out;
  }

  /* ---------- Bögen ---------- */
  function along(pts, d) {
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], L = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= L || i === pts.length - 1) { const f = L ? Math.min(1, d / L) : 0; return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }; }
      d -= L;
    }
    return pts[0];
  }
  function smooth(p) {
    let d = `M${r2(p[0].x)},${r2(p[0].y)}`;
    for (let i = 0; i < p.length - 1; i++) {
      const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      d += `C${r2(c1.x)},${r2(c1.y)} ${r2(c2.x)},${r2(c2.y)} ${r2(p2.x)},${r2(p2.y)}`;
    }
    return d;
  }
  /**
   * Bogen um die Enden ends [{g, atA}] am Kasten box: Kurve, die jede Linie nahe am Kasten kreuzt, mit Nummer.
   * null, wenn weniger als zwei Enden sichtbar sind.
   */
  function arcGeom(box, ends) {
    const D = C.arcDist;
    const c = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const pts = ends.map(({ g, atA }) => {
      const line = g.loop ? [atA ? g.pa : g.pb, { x: (atA ? g.pa : g.pb).x + (atA ? g.uA : g.uB).x * 100, y: (atA ? g.pa : g.pb).y + (atA ? g.uA : g.uB).y * 100 }]
        : atA ? g.pts : [...g.pts].reverse();
      return along(line, D);
    });
    if (pts.length < 2) return null;
    const withAng = pts.map(p => ({ p, a: Math.atan2(p.y - c.y, p.x - c.x) })).sort((u, v) => u.a - v.a);
    let gapAt = 0, gap = -1;
    withAng.forEach((w, i) => {
      const next = i + 1 < withAng.length ? withAng[i + 1].a : withAng[0].a + 2 * Math.PI;
      if (next - w.a > gap) { gap = next - w.a; gapAt = i + 1; }
    });
    const ordered = [...withAng.slice(gapAt), ...withAng.slice(0, gapAt)];
    for (let i = 1; i < ordered.length; i++) while (ordered[i].a < ordered[i - 1].a) ordered[i] = { p: ordered[i].p, a: ordered[i].a + 2 * Math.PI };
    const ring = { x: box.x - D, y: box.y - D, w: box.w + 2 * D, h: box.h + 2 * D };
    const onRing = a => edgePoint(c, ring, Math.cos(a), Math.sin(a));
    const STEP = Math.PI / 14;
    const path = [ordered[0].p];
    for (let i = 1; i < ordered.length; i++) {
      for (let a = ordered[i - 1].a + STEP; a < ordered[i].a - STEP / 2; a += STEP) path.push(onRing(a));
      path.push(ordered[i].p);
    }
    const midA = (ordered[0].a + ordered[ordered.length - 1].a) / 2;
    const m = onRing(midA);
    return { d: smooth(path), label: { x: m.x + Math.cos(midA) * 14, y: m.y + Math.sin(midA) * 14 }, pts: ordered.map(o => o.p) };
  }

  const distToBox = (b, p) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));

  return { clamp, edgePoint, crowPath, lineGeom, loopAnchors, curveGeom, labelPos, arrowFor, anchorPoint, nearestAnchor, compassOf,
    fromCompass, toCompass, routeGeom, shiftSegment, arcGeom, splitHalf, distToBox, simplify };
})();
