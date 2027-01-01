/*
 * diagram.js – das Barker-Diagramm des gewählten Diagramms (Diagrams[]): Zeichnen und direktes Bearbeiten.
 * Pan/Zoom/Einpassen/Tooltip: common/js/viewport.js; Werkzeugleiste, Befund-Marker, Leer-Ansicht: common/js/diagramkit.js.
 *
 * Bedienung (wie im bisherigen Editor):
 *   Kasten ziehen                  verschieben; auf einen anderen Kasten ziehen = wird dessen Subtyp,
 *                                  aus dem Supertyp heraus ziehen = Vererbung aufheben
 *   ■ am Kasten ziehen             neue Beziehung zu der Entität, auf der man loslässt (auch zu sich selbst)
 *   Doppelklick ins Leere          neue Entität
 *   Ecke ◢ des gewählten Kastens   Grösse (setSize; nie kleiner als der Inhalt)
 *   −/+ am Supertyp                Subtypen ein-/ausklappen (collapsed)
 *   Linienende ○ ziehen            Andockpunkt am Rand verschieben oder auf eine andere Entität umhängen
 *   Verb ziehen                    Beschriftung verschieben (labelPos)
 *   Balken auf rechtwinkliger Linie  Segment quer verschieben (route)
 * Alle Änderungen sind ein Undo-Schritt; danach werden die abgeleiteten Zeichenangaben des Diagramms nachgeführt.
 */
window.IM = window.IM || {};

IM.diagram = (function () {
  const M = IM.model;
  const C = IM.config.diagram;
  const COL = C.colors;
  const G = IM.geom, DG = IM.dg;
  const { h, s, clear } = FY.util;

  const opts = { markers: true, focus: false, legend: true, hiddenCats: new Set() };
  let vp, root, legendEl;
  let L = null, rgs = [], drag = null, hover = null, hoverRel = null, hoverTimer = null, relTimer = null;
  let fittedFor = null;
  const routeCache = new Map();
  const D = FY.diagramkit.create({ model: M, config: IM.config, app: () => IM.app, ext: () => IM.ext, io: () => IM.io, example: () => IM.example,
    vp: () => vp, render: () => render(), fit: () => fit(), localLabel: t => M.label(t) });

  /* ---------------- Aufbau ---------------- */
  function mount(container) {
    root = container;
    vp = FY.viewport.create(container, {
      zoomMin: C.zoomMin, zoomMax: C.zoomMax,
      onSelect: key => { if (!key) IM.app.select(null); },
      tooltip: key => tooltip(key),
      hint: 'Doppelklick: neue Entität · ■ ziehen: Beziehung · in einen Kasten ziehen: Subtyp · Entf: löschen · F: zeigen'
    });
    legendEl = h('div', { class: 'cv-legend' });
    container.append(legendEl);
    vp.svg.addEventListener('dblclick', ev => {
      if (ev.target.closest('.d-ent, .d-rel') || !cur() || IM.app.readOnly) return;
      const w = toWorld(ev.clientX, ev.clientY);
      IM.app.createEntityAt({ x: w.x - 90, y: w.y - 20 });
    });
  }
  const cur = () => IM.app.diagram();
  const toWorld = (cx, cy) => {
    const r = vp.svg.getBoundingClientRect();
    return { x: (cx - r.left - vp.view.x) / vp.view.k, y: (cy - r.top - vp.view.y) / vp.view.k };
  };
  /** Mitte der sichtbaren Fläche in Weltkoordinaten */
  function center() {
    const r = vp.svg.getBoundingClientRect();
    return { x: (r.width / 2 - vp.view.x) / vp.view.k, y: (r.height / 2 - vp.view.y) / vp.view.k };
  }

  /* ---------------- Hilfen ---------------- */
  /** #rrggbb mit Weiss mischen (0 = weiss, 1 = Farbe) */
  function tint(hex, amount) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#fff';
    const n = parseInt(m[1], 16);
    const ch = v => Math.round(255 + (v - 255) * amount);
    return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
  }
  const fitText = (t, n) => (t.length > n ? t.slice(0, Math.max(1, n - 1)) + '…' : t);
  const fitChars = (w, offset) => Math.max(4, Math.floor((w - offset - 12) / C.chSmall));
  const catKey = x => (x.category && M.catColor(x.category) ? x.category.key : '');

  /** Entität und alles, was mit ihr zusammenhängt (Fokus) */
  function relatedTo(key) {
    const x = M.entry(key);
    if (!x || x.coll !== 'Entities') return null;
    const set = new Set([x.key]);
    M.supersAll(x).forEach(y => set.add(y.key));
    M.nestedAll(x).forEach(y => set.add(y.key));
    x.subs.forEach(y => set.add(y.key));
    x.rels.forEach(z => { if (z.otherEnt) set.add(z.otherEnt.key); });
    return set;
  }

  /* ---------------- Rendern ---------------- */
  function render() {
    if (!vp) return;
    clear(vp.world);
    vp.hideTip();
    const dia = cur();
    if (!M.state.doc) { L = null; rgs = []; D.showEmpty(true, 'Informationsmodell öffnen (JSON gemäss InformationModel-schema.json), neu anlegen oder das Beispiel laden.'); clear(legendEl); return; }
    D.showEmpty(false);
    toolbar();
    renderLegend();
    if (!dia) {
      L = null; rgs = [];
      vp.world.append(s('text', { x: 40, y: 60, class: 'd-band' }, 'Kein Diagramm – oben „+ Diagramm“ anlegen'));
      vp.apply();
      return;
    }
    const mv = drag && drag.kind === 'move' && drag.started ? drag : null;
    const rs = drag && drag.kind === 'resize' ? drag : null;
    L = DG.layout(dia, { drag: mv ? { key: mv.key, x: mv.x, y: mv.y } : null, resize: rs ? { key: rs.key, w: rs.w, h: rs.h } : null });
    rgs = DG.relGeoms(dia, L, { cache: routeCache, frozen: !!(mv || rs), patch });
    // Beim Verschieben folgen gespeicherte Verb-Positionen der automatischen Lage
    if ((mv || rs) && drag.baseAuto) for (const rg of rgs) {
      const b = drag.baseAuto.get(rg.r.key);
      if (b) rg.labels.forEach((l, j) => { if (l.stored) { l.x += l.auto.x - b[j].x; l.y += l.auto.y - b[j].y; } });
    }
    const sel = IM.app.selected();
    const selE = sel && M.entry(sel);
    const focusKey = opts.focus && selE && selE.coll === 'Entities' ? sel : null;
    const related = focusKey ? relatedTo(focusKey) : null;
    const hiddenCat = x => opts.hiddenCats.has(catKey(x));
    const dimEnt = key => { const x = M.entry(key); return (related ? !related.has(key) : false) || (x && hiddenCat(x)); };
    const dimRel = r => (focusKey ? !(r.a && r.a.key === focusKey) && !(r.b && r.b.key === focusKey) : false) || hiddenCat(r.a) || hiddenCat(r.b);
    const lv = opts.markers ? levels() : new Map();

    const still = L.order.filter(k => !L.floating.has(k)), floating = L.order.filter(k => L.floating.has(k));
    const W = vp.world;
    const highlight = IM.app.highlighted && IM.app.highlighted();
    const shape = (key, layer) => entityShape(key, layer, { sel: sel === key, hover: hover === key && !drag, drop: dropInto() === key, hi: highlight === key, dim: dimEnt(key), lvl: lv.get(key) });
    still.filter(k => L.containers.has(k)).forEach(k => W.append(shape(k, 'bg')));
    for (const rg of rgs) W.append(relShape(rg, { sel: sel === rg.r.key, dim: dimRel(rg.r), lvl: lv.get(rg.r.key) }));
    for (const a of arcs()) W.append(a.el(dimEnt(a.host)));
    still.forEach(k => W.append(shape(k, L.containers.has(k) ? 'fg' : 'full')));
    if (floating.length) W.append(s('g', { opacity: 0.92 }, floating.map(k => shape(k, 'full'))));
    if (!IM.app.readOnly) for (const rg of rgs) {
      if (sel === rg.r.key || (!drag && hoverRel === rg.r.key) || (drag && drag.kind === 'anchor' && drag.rel === rg.r.key)) W.append(endHandles(rg, sel === rg.r.key));
    }
    overlays();
    vp.apply();
    if (fittedFor !== dia.key + '|' + (M.state.fileName || '')) { fittedFor = dia.key + '|' + (M.state.fileName || ''); requestAnimationFrame(() => fit()); }
  }

  /** Markierungen: offene Fehler/Warnungen je Element (quittierte nicht) */
  function levels() {
    const m = new Map();
    for (const f of IM.app.openFindings()) { if (f.level === 'hint') continue; if (m.get(f.key) !== 'error') m.set(f.key, f.level); }
    return m;
  }

  /** vorläufige Änderung einer Linie während des Ziehens */
  function patch(r, lk) {
    if (!drag || drag.rel !== r.key) return lk;
    const o = Object.assign({}, lk);
    if (drag.kind === 'anchor' && drag.anchor && !drag.free) {
      if (drag.to) { /* Umhängen: Vorschau als gestrichelte Linie (overlays) */ }
      else o[drag.end === 'a' ? 'anchorA' : 'anchorB'] = drag.anchor;
    }
    if (drag.kind === 'label' && drag.pos) o[drag.end === 'a' ? 'labelA' : 'labelB'] = drag.pos;
    if (drag.kind === 'seg' && drag.bends) o.bends = drag.bends;
    return o;
  }
  const dropInto = () => drag && drag.kind === 'move' && drag.started ? drag.into : drag && drag.kind === 'anchor' ? drag.to : null;

  /* ---------------- Entität ---------------- */
  function entityShape(key, layer, st) {
    const x = M.entry(key);
    const b = L.boxes.get(key), head = L.head.get(key);
    const { lines, examples } = DG.boxContent(x, L.view);
    const node = L.nodes.get(key);
    const parent = L.parents.has(key), container = L.containers.has(key);
    const collapsed = !!(node && node.collapsed === true);
    const stroke = st.drop || st.sel || st.hi ? COL.teal : COL.ink;
    const sw = st.drop || st.sel ? 2 : st.hi ? 3 : 1;
    const bg = layer !== 'fg', fg = layer !== 'bg';
    const color = x.category ? M.catColor(x.category) : null;
    const fill = color ? tint(color, container ? 0.12 : 0.26) : '#fff';
    const right = parent ? C.toggleW : 0;
    const g = s('g', { transform: `translate(${b.x},${b.y})`, class: 'd-ent' + (fg ? ' d-node' : ''), 'data-key': fg ? key : null, opacity: st.dim ? C.dim : null });
    g.addEventListener('pointerenter', () => { clearTimeout(hoverTimer); if (hover !== key && !drag) { hover = key; render(); } });
    g.addEventListener('pointerleave', () => { hoverTimer = setTimeout(() => { if (hover === key) { hover = null; if (!drag) render(); } }, 120); });
    if (bg) {
      const r = s('rect', { width: b.w, height: b.h, rx: C.rx, fill, stroke: fg ? stroke : 'none', 'stroke-width': sw, 'stroke-dasharray': st.drop ? '6 4' : null, class: 'd-box' });
      r.addEventListener('pointerdown', ev => startMove(ev, key));
      g.append(r);
    }
    if (fg) {
      if (!bg) g.append(s('rect', { width: b.w, height: b.h, rx: C.rx, fill: 'none', stroke, 'stroke-width': sw, 'stroke-dasharray': st.drop ? '6 4' : null, 'pointer-events': 'none' }));
      const nameMax = Math.max(4, Math.floor((b.w - 24 - right * 2) / C.chName));
      g.append(s('text', { x: b.w / 2, y: 23, 'text-anchor': 'middle', class: 'd-name', 'pointer-events': 'none' }, fitText(x.obj.name || '?', nameMax)));
      if (lines.length || examples) g.append(s('line', { x1: 0, x2: b.w, y1: C.headH, y2: C.headH, stroke: COL.line, 'pointer-events': 'none' }));
      if (container) g.append(s('line', { x1: 0, x2: b.w, y1: head, y2: head, stroke: COL.line, 'pointer-events': 'none' }));
      lines.forEach((l, i) => {
        const y = C.headH + 14 + i * C.attrH;
        const nameW = l.name.length * C.chText;
        g.append(s('g', { 'pointer-events': 'none' },
          s('text', { x: 12, y, class: 'd-pre' }, l.pre),
          s('text', { x: 26, y, class: 'd-attr' + (l.key ? ' d-key' : '') }, fitText(l.name, Math.floor((b.w - 38) / C.chText))),
          l.ex ? s('text', { x: 26 + nameW + 8, y, class: 'd-ex' }, fitText(l.ex, fitChars(b.w, 26 + nameW + 8))) : null));
      });
      if (examples) g.append(s('text', { x: 12, y: C.headH + 14 + lines.length * C.attrH + (C.exH - C.attrH), class: 'd-ex d-ex-ent', 'pointer-events': 'none' }, fitText('z. B. ' + examples, fitChars(b.w, 12))));
      if (st.lvl === 'error' || st.lvl === 'warn') g.append(s('rect', { x: b.w - 16 - right, y: 8, width: 8, height: 8, fill: st.lvl === 'error' ? COL.orange : COL.yellow, stroke: COL.ink, 'stroke-width': 0.8, 'pointer-events': 'none' }));
      if (parent) {
        const n = L.kidsOf(x).length;
        const t = s('g', { class: 'd-toggle' }, s('title', null, collapsed ? `${n} Subtyp(en) zeigen` : 'Subtypen einklappen'),
          s('rect', { x: b.w - 26, y: 6, width: 18, height: 18, rx: 3, fill: '#fff', stroke: COL.ink, 'stroke-width': 1 }),
          s('path', { d: collapsed ? `M${b.w - 21},15H${b.w - 13}M${b.w - 17},11V19` : `M${b.w - 21},15H${b.w - 13}`, stroke: COL.ink, 'stroke-width': 1.4 }),
          collapsed ? s('text', { x: b.w - 30, y: 19.5, 'text-anchor': 'end', class: 'd-sub' }, String(n)) : null);
        t.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (ev.button === 0) IM.app.toggleCollapsed(key); });
        g.append(t);
      }
      if ((st.sel || st.hover) && !IM.app.readOnly) {
        const hy = Math.min(b.h, head) / 2;
        const hd = s('g', { class: 'd-link' }, s('title', null, 'Ziehen: neue Beziehung'),
          s('rect', { x: b.w, y: hy - 12, width: 26, height: 24, fill: 'transparent' }),
          s('rect', { x: b.w + 7, y: hy - 6, width: 12, height: 12, rx: 2, fill: COL.teal, stroke: COL.ink, 'stroke-width': 1 }));
        hd.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (ev.button !== 0) return; const w = toWorld(ev.clientX, ev.clientY); begin({ kind: 'link', from: key, x: w.x, y: w.y }); });
        g.append(hd);
      }
      if (st.sel && !IM.app.readOnly) {
        const rz = s('path', { d: `M${b.w - 3},${b.h - 13}L${b.w - 13},${b.h - 3}M${b.w - 3},${b.h - 8}L${b.w - 8},${b.h - 3}`, stroke: COL.teal, 'stroke-width': 2, class: 'd-resize' });
        rz.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (ev.button !== 0) return; begin({ kind: 'resize', key, sx: ev.clientX, sy: ev.clientY, w0: b.w, h0: b.h, w: b.w, h: b.h, baseAuto: autoMap() }); });
        g.append(rz);
      }
    }
    return g;
  }

  /* ---------------- Beziehung ---------------- */
  function relShape(rg, st) {
    const { r, g } = rg;
    const col = st.sel ? COL.teal : COL.ink, sw = st.sel ? 2 : 1.2;
    const fwd = M.end(r, 'fwd'), bwd = M.end(r, 'bwd');
    const el = s('g', { class: 'd-rel d-node', 'data-key': r.key, opacity: st.dim ? C.dim : null });
    el.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (ev.button === 0) IM.app.select(r.key); });
    el.addEventListener('pointerenter', () => { clearTimeout(relTimer); if (hoverRel !== r.key && !drag) { hoverRel = r.key; render(); } });
    el.addEventListener('pointerleave', () => { relTimer = setTimeout(() => { if (hoverRel === r.key) { hoverRel = null; if (!drag) render(); } }, 250); });
    el.append(s('path', { d: g.full, stroke: 'transparent', 'stroke-width': 14, fill: 'none', class: 'd-rel-hit' }),
      s('path', { d: g.halfA, stroke: col, 'stroke-width': sw, fill: 'none', 'stroke-dasharray': fwd.mandatory === true ? null : '6 4', 'stroke-linejoin': 'round' }),
      s('path', { d: g.halfB, stroke: col, 'stroke-width': sw, fill: 'none', 'stroke-dasharray': bwd.mandatory === true ? null : '6 4', 'stroke-linejoin': 'round' }));
    if (fwd.cardinality === 'M') el.append(s('path', { d: G.crowPath(g.pa, g.uA), stroke: col, 'stroke-width': sw, fill: 'none' }));
    if (bwd.cardinality === 'M') el.append(s('path', { d: G.crowPath(g.pb, g.uB), stroke: col, 'stroke-width': sw, fill: 'none' }));
    rg.labels.forEach((l, j) => {
      if (!l.text) return;
      const t = s('text', { x: Math.round(l.x * 10) / 10, y: Math.round(l.y * 10) / 10, 'text-anchor': l.a, class: 'd-verb' + (IM.app.readOnly ? '' : ' d-verb-drag') },
        l.first ? s('tspan', { class: 'd-arrow' }, l.arrow + ' ') : null, l.text, l.first ? null : s('tspan', { class: 'd-arrow' }, ' ' + l.arrow));
      if (!IM.app.readOnly) t.addEventListener('pointerdown', ev => {
        ev.stopPropagation(); if (ev.button !== 0) return;
        IM.app.select(r.key);
        begin({ kind: 'label', rel: r.key, end: j ? 'b' : 'a', sx: ev.clientX, sy: ev.clientY, base: { x: l.x, y: l.y }, pos: null });
      });
      el.append(t);
    });
    if (st.lvl === 'error' || st.lvl === 'warn') el.append(s('rect', { x: g.m.x - 4, y: g.m.y - 4, width: 8, height: 8, fill: st.lvl === 'error' ? COL.orange : COL.yellow, stroke: COL.ink, 'stroke-width': 0.8 }));
    return el;
  }

  function endHandles(rg, selected) {
    const { r, g } = rg;
    const p = g.pts;
    const el = s('g', { class: 'd-ends' });
    el.addEventListener('pointerenter', () => clearTimeout(relTimer));
    if (rg.look.ortho && selected) p.slice(1, -2).forEach((q, k) => {
      const i = k + 1, nx = p[i + 1];
      const horiz = Math.abs(q.y - nx.y) < 0.5;
      if (Math.abs(q.x - nx.x) + Math.abs(q.y - nx.y) < 16) return;
      const cx = (q.x + nx.x) / 2, cy = (q.y + nx.y) / 2;
      const seg = s('rect', { x: cx - (horiz ? 9 : 3.5), y: cy - (horiz ? 3.5 : 9), width: horiz ? 18 : 7, height: horiz ? 7 : 18, fill: '#fff', stroke: COL.teal, 'stroke-width': 2, class: 'd-seg ' + (horiz ? 'd-seg-h' : 'd-seg-v') });
      seg.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (ev.button !== 0) return; begin({ kind: 'seg', rel: r.key, i, sx: ev.clientX, sy: ev.clientY, pts: p, bends: null }); });
      el.append(seg);
    });
    [['a', g.pa], ['b', g.pb]].forEach(([end, q]) => {
      const c = s('circle', { cx: q.x, cy: q.y, r: 5.5, fill: '#fff', stroke: COL.teal, 'stroke-width': 2, class: 'd-end' }, s('title', null, 'Ziehen: Andockpunkt verschieben oder auf eine andere Entität umhängen'));
      c.addEventListener('pointerdown', ev => {
        ev.stopPropagation(); if (ev.button !== 0) return;
        IM.app.select(r.key);
        begin({ kind: 'anchor', rel: r.key, end, box: end === 'a' ? rg.a : rg.b, own: end === 'a' ? rg.ownA : rg.ownB, anchor: null, to: null, free: null });
      });
      el.append(c);
    });
    return el;
  }

  /* ---------------- Bögen ---------------- */
  function arcs() {
    const out = [];
    const byKey = new Map(rgs.map(rg => [rg.r.key, rg]));
    for (const key of L.members ? [...L.members].map(x => x.key) : []) {
      const x = M.entry(key);
      const host = L.alias.get(key);
      const box = host && L.boxes.get(host);
      if (!box) continue;
      for (const arc of M.arcsAt(x)) {
        const ends = arc.ends.map(z => { const rg = byKey.get(z.rel.key); return rg ? { g: rg.g, atA: z.side === 'fwd' } : null; }).filter(Boolean);
        const ag = G.arcGeom(box, ends);
        if (!ag) continue;
        out.push({ host: key, el: dim => s('g', { class: 'd-arc', opacity: dim ? C.dim : null, 'pointer-events': 'none' },
          s('path', { d: ag.d, fill: 'none', stroke: COL.ink, 'stroke-width': 1.3 }),
          ag.pts.map(p => s('circle', { cx: p.x, cy: p.y, r: 2, fill: COL.ink })),
          s('circle', { cx: ag.label.x, cy: ag.label.y, r: 8, fill: '#fff', stroke: COL.ink, 'stroke-width': 1 }),
          s('text', { x: ag.label.x, y: ag.label.y + 3.5, 'text-anchor': 'middle', class: 'd-arcno' }, String(arc.no))) });
      }
    }
    return out;
  }

  /* ---------------- Überlagerungen beim Ziehen ---------------- */
  function overlays() {
    const W = vp.world;
    if (!drag) return;
    if (drag.kind === 'link') {
      const b = L.boxes.get(drag.from);
      if (b) W.append(s('line', { x1: b.x + b.w / 2, y1: b.y + Math.min(b.h, 60) / 2, x2: drag.x, y2: drag.y, stroke: COL.teal, 'stroke-width': 2, 'stroke-dasharray': '6 4', 'pointer-events': 'none' }));
    }
    if (drag.kind === 'anchor') {
      const rg = rgs.find(x => x.r.key === drag.rel);
      const p = drag.free || (drag.to && drag.anchor ? G.anchorPoint(L.boxes.get(drag.to), drag.anchor).p : null);
      if (rg && p) {
        const fixed = drag.end === 'a' ? rg.g.pb : rg.g.pa;
        W.append(s('g', { 'pointer-events': 'none' },
          s('line', { x1: fixed.x, y1: fixed.y, x2: p.x, y2: p.y, stroke: COL.teal, 'stroke-width': 2, 'stroke-dasharray': '6 4' }),
          s('circle', { cx: p.x, cy: p.y, r: 6, fill: '#fff', stroke: COL.teal, 'stroke-width': 2 })));
      }
    }
    let label = null, at = null;
    if (drag.kind === 'move' && drag.started) {
      const x = M.entry(drag.key);
      at = L.boxes.get(drag.key);
      if (drag.into) label = `Subtyp von „${M.short(M.entry(drag.into))}“`;
      else if (x && L.parentOf(x)) label = 'kein Supertyp mehr';
    }
    if (drag.kind === 'anchor' && drag.to) { label = `umhängen an „${M.short(M.entry(drag.to))}“`; at = L.boxes.get(drag.to); }
    if (label && at) W.append(s('text', { x: at.x, y: at.y - 8, class: 'd-drop' }, label));
  }

  /* ---------------- Ziehen ---------------- */
  function autoMap() { return new Map(rgs.map(rg => [rg.r.key, rg.labels.map(l => l.auto)])); }
  function begin(d) {
    drag = d;
    vp.hideTip();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
  function startMove(ev, key) {
    ev.stopPropagation();
    if (ev.button !== 0) return;
    IM.app.select(key);
    if (IM.app.readOnly) return;
    const w = toWorld(ev.clientX, ev.clientY);
    const b = L.boxes.get(key);
    const x = M.entry(key);
    const skip = new Set([key, ...M.nestedAll(x).map(y => y.key)]);
    begin({ kind: 'move', key, dx: w.x - b.x, dy: w.y - b.y, sx: ev.clientX, sy: ev.clientY, started: false, x: b.x, y: b.y, into: null, skip, baseAuto: autoMap() });
  }

  /** Ziel beim Ablegen: Kasten unter dem Zeiger bzw. unter der Mitte; knapp ausserhalb des Supertyps bleibt man drin. */
  function dropTarget(key, w, c, skip) {
    const hit = DG.entityAt(L, w, skip) || DG.entityAt(L, c, skip);
    if (hit) return hit;
    const x = M.entry(key), par = x && L.parentOf(x);
    const pb = par && L.boxes.get(par.key);
    const K = C.keepMargin;
    if (pb && w.x >= pb.x - K && w.x <= pb.x + pb.w + K && w.y >= pb.y - K && w.y <= pb.y + pb.h + K) return par.key;
    return null;
  }
  /** Wohin ein gezogenes Linienende käme */
  function endTarget(ownKey, w) {
    const own = L.boxes.get(ownKey);
    const atOwn = !!own && G.distToBox(own, w) <= C.ownMargin;
    const around = new Set(M.supersAll(M.entry(ownKey)).map(y => y.key));
    const usable = k => k !== ownKey && !(atOwn && around.has(k));
    const hit = DG.entityAt(L, w);
    if (hit && usable(hit)) return hit;
    if (atOwn) return null;
    let best = null, bestD = C.snapPx / vp.view.k;
    for (let i = L.order.length - 1; i >= 0; i--) {
      const k = L.order[i];
      if (!usable(k) || L.floating.has(k)) continue;
      const d = G.distToBox(L.boxes.get(k), w);
      if (d < bestD) { best = k; bestD = d; }
    }
    return best;
  }

  function onMove(ev) {
    const d = drag;
    if (!d) return;
    if (d.kind === 'move') {
      if (!d.started && Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 3) return;
      const w = toWorld(ev.clientX, ev.clientY);
      d.x = Math.round(w.x - d.dx); d.y = Math.round(w.y - d.dy);
      const b = L.boxes.get(d.key);
      const c = b ? { x: d.x + b.w / 2, y: d.y + b.h / 2 } : w;
      d.started = true;
      d.into = dropTarget(d.key, w, c, d.skip);
    } else if (d.kind === 'anchor') {
      const w = toWorld(ev.clientX, ev.clientY);
      const own = L.boxes.get(d.box);
      const to = endTarget(d.box, w);
      const inOwn = !!own && G.distToBox(own, w) <= C.ownMargin;
      if (to) Object.assign(d, { to, free: null, anchor: G.nearestAnchor(L.boxes.get(to), w) });
      else if (inOwn && d.own) Object.assign(d, { to: null, free: null, anchor: G.nearestAnchor(own, w) });
      else Object.assign(d, { to: null, free: w, anchor: null });
    } else if (d.kind === 'seg') {
      const p = d.pts, horiz = Math.abs(p[d.i].y - p[d.i + 1].y) < 0.5;
      const dd = (horiz ? ev.clientY - d.sy : ev.clientX - d.sx) / vp.view.k;
      if (Math.abs(dd) >= 1) d.bends = G.shiftSegment(p, d.i, dd).slice(1, -1);
    } else if (d.kind === 'label') {
      const dx = (ev.clientX - d.sx) / vp.view.k, dy = (ev.clientY - d.sy) / vp.view.k;
      if (d.pos || Math.hypot(dx, dy) > 2) d.pos = { x: Math.round(d.base.x + dx), y: Math.round(d.base.y + dy) };
    } else if (d.kind === 'resize') {
      d.w = Math.round(d.w0 + (ev.clientX - d.sx) / vp.view.k); d.h = Math.round(d.h0 + (ev.clientY - d.sy) / vp.view.k);
    } else if (d.kind === 'link') {
      const w = toWorld(ev.clientX, ev.clientY); d.x = w.x; d.y = w.y;
    }
    render();
  }

  function onUp(ev) {
    const d = drag;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    if (!d) return;
    const dia = cur();
    const Lnow = L;
    drag = null;
    if (!dia) { render(); return; }
    if (d.kind === 'move' && d.started) IM.app.dropEntity(d.key, { x: d.x, y: d.y, into: d.into }, Lnow);
    else if (d.kind === 'anchor' && d.anchor) IM.app.setRelEnd(d.rel, d.end, d.to, d.anchor);
    else if (d.kind === 'seg' && d.bends) IM.app.setRoute(d.rel, d.bends);
    else if (d.kind === 'label' && d.pos) IM.app.setLabel(d.rel, d.end, d.pos);
    else if (d.kind === 'resize' && (d.w !== d.w0 || d.h !== d.h0)) { const b = Lnow.boxes.get(d.key); if (b) IM.app.setSize(d.key, { w: b.w, h: b.h }); else render(); }
    else if (d.kind === 'link') {
      const hit = DG.entityAt(Lnow, toWorld(ev.clientX, ev.clientY));
      if (hit) IM.app.createRelation(d.from, hit); else render();
    } else render();
  }

  /* ---------------- Werkzeugleiste ---------------- */
  function toolbar() {
    const dia = cur();
    const ro = IM.app.readOnly;
    const diaSel = h('select', { class: 'inp sel sel-mini', title: 'Diagramm wählen', onchange: ev => IM.app.showDiagram(ev.target.value) },
      M.list('Diagrams').map(d => h('option', { value: d.key, selected: dia && d.key === dia.key }, `${M.short(d)}${d.obj.scope === 'selection' ? ' (Ausschnitt)' : ''}`)));
    const v = dia ? DG.view(dia.obj) : { attributes: 'all', examples: false };
    const attrSel = h('select', { class: 'inp sel sel-mini', disabled: !dia || ro, onchange: ev => IM.app.setView({ attributes: ev.target.value }) },
      IM.config.viewModes.map(([k, l]) => h('option', { value: k, selected: v.attributes === k }, l)));
    D.setTools(
      D.zoomRow(
        ro ? null : h('button', { class: 'btn btn-p btn-s', disabled: !dia, onclick: () => { const c = center(); IM.app.createEntityAt({ x: c.x - 90, y: c.y - 30 }); } }, '+ Entität'),
        h('button', { class: 'btn btn-g btn-s', disabled: !dia, title: 'Diagramm drucken bzw. als PDF speichern', onclick: () => pdfDialog() }, 'PDF')),
      h('div', { class: 'cv-row' }, h('span', { class: 'cv-lbl' }, 'Diagramm'), M.list('Diagrams').length ? diaSel : h('span', { class: 'small muted' }, '– keins –'),
        ro ? null : h('button', { class: 'btn btn-g btn-s', title: 'Diagramme: neu, duplizieren, umbenennen, löschen', onclick: ev => diagramMenu(ev.currentTarget) }, 'Diagramm …')),
      h('div', { class: 'cv-row' }, h('span', { class: 'cv-lbl' }, 'Ansicht'),
        h('label', { class: 'chk' }, 'Attribute', attrSel),
        D.chk('Beispiele', () => v.examples, on => IM.app.setView({ examples: on }), 'Beispiele in den Kästen zeigen (view.examples)', null, !dia || ro),
        D.chk('Befunde', () => opts.markers, on => { opts.markers = on; }, 'Fehler/Warnungen markieren'),
        D.chk('Fokus', () => opts.focus, on => { opts.focus = on; }, 'Gewählte Entität: alles ohne Beziehung zu ihr abblenden'),
        M.entityCats().length ? D.chk('Legende', () => opts.legend, on => { opts.legend = on; }, 'Kategorien-Legende (Klick blendet ab)') : null));
  }

  function diagramMenu(anchor) {
    const dia = cur();
    const sel = IM.app.selected();
    const selE = sel && M.entry(sel);
    const items = [
      { label: '+ Gesamtdiagramm (alle Entitäten)', run: () => IM.app.newDiagram('all') },
      { label: '+ Ausschnitt (leer)', run: () => IM.app.newDiagram('selection') },
      selE && selE.coll === 'Entities' ? { label: `+ Ausschnitt um „${M.short(selE)}“`, run: () => IM.app.newDiagram('around', selE.key) } : null,
      { divider: true },
      { label: 'Duplizieren', run: () => IM.app.duplicateDiagram(), disabled: !dia },
      { label: 'Umbenennen …', run: () => IM.app.renameDiagram(), disabled: !dia },
      { label: 'Linien begradigen (alle Andockpunkte, Knicke, Verben automatisch)', run: () => IM.app.resetDrawing(), disabled: !dia },
      { label: 'Löschen', run: () => IM.app.removeDiagram(), disabled: !dia }
    ].filter(Boolean);
    const r = anchor.getBoundingClientRect(), rr = root.getBoundingClientRect();
    const scrim = h('div', { class: 'mm-scrim', onclick: () => { scrim.remove(); pop.remove(); } });
    const pop = h('div', { class: 'mm-pop cv-pop', style: { left: (r.left - rr.left) + 'px', top: (r.bottom - rr.top + 4) + 'px' } },
      items.map(it => it.divider ? h('div', { class: 'mm-div' }) : h('button', { class: 'mm-item', disabled: it.disabled, onclick: () => { scrim.remove(); pop.remove(); it.run(); } }, h('span', { class: 'nm' }, it.label))));
    root.append(scrim, pop);
  }

  /* ---------------- Legende ---------------- */
  function renderLegend() {
    clear(legendEl);
    const cats = M.entityCats();
    legendEl.style.display = cats.length && opts.legend && cur() ? '' : 'none';
    if (!cats.length) return;
    legendEl.append(h('div', { class: 'lbl' }, 'Kategorien'));
    const row = (k, name, color, title) => legendEl.append(h('button', { class: 'lg-cat' + (opts.hiddenCats.has(k) ? ' off' : ''), title: title || 'Klick: abblenden / zeigen',
      onclick: () => { if (opts.hiddenCats.has(k)) opts.hiddenCats.delete(k); else opts.hiddenCats.add(k); render(); } },
    h('span', { class: 'sw', style: { background: color ? tint(color, 0.6) : '#fff', borderColor: color || '' } }), name));
    cats.forEach(c => row(c.key, M.short(c), M.catColor(c), c.obj.description));
    row('', 'ohne Kategorie', null);
  }

  /* ---------------- Tooltip ---------------- */
  function tooltip(key) {
    const e = M.entry(key);
    if (!e) return null;
    const { out, row } = D.tip(e);
    out.push(h('div', { class: 'tip-n' }, M.label(e)));
    if (e.coll === 'Entities') {
      if (e.obj.shortDescr) out.push(h('p', null, e.obj.shortDescr));
      else if (e.obj.description) out.push(h('p', null, e.obj.description.length > 220 ? e.obj.description.slice(0, 219) + '…' : e.obj.description));
      row('Kategorie', e.category ? M.short(e.category) : null);
      row('Attribute', String(e.attrs.length));
      row('Beziehungen', String(e.rels.length));
      for (const [k, label] of Object.entries(IM.config.inheritLabels)) row(label, e.inh[k].map(z => M.short(z.ent)).join(', ') || null);
      row('Beispiele', Array.isArray(e.obj.examples) ? e.obj.examples.join(', ') : null);
    } else if (e.coll === 'Relations') {
      for (const side of ['fwd', 'bwd']) {
        const me = M.end(e, side), ot = M.end(e, M.otherSide(side));
        const x = M.endEnt(e, side), y = M.endEnt(e, M.otherSide(side));
        out.push(h('p', null, `Jede(r) ${x ? M.short(x) : '?'} ${me.assocText || '…'} ${IM.config.quants[M.quant(me, ot)]} ${y ? M.short(y) : '?'}`));
      }
    }
    return D.tipTail(out, row, e);
  }

  /* ---------------- Einpassen, Zentrieren ---------------- */
  function bounds() {
    if (!L || !L.boxes.size) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    L.boxes.forEach(b => { add(b.x, b.y - 20); add(b.x + b.w, b.y + b.h); });
    rgs.forEach(rg => {
      rg.g.pts.forEach(p => add(p.x, p.y));
      if (rg.g.loop) [rg.g.pa, rg.g.pb].forEach(p => { add(p.x - 70, p.y - 70); add(p.x + 70, p.y + 70); });
      rg.labels.forEach(l => { if (l.text) { add(l.x - (l.a === 'end' ? l.text.length * 6 + 12 : 0), l.y - 12); add(l.x + (l.a === 'start' ? l.text.length * 6 + 12 : 0), l.y + 4); } });
    });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function fit() { const b = bounds(); if (b) vp.fit({ x: b.x - 20, y: b.y - 20, w: b.w + 40, h: b.h + 40 }, vp.tools.offsetHeight + 24); }
  function centerOn(key) {
    if (!L) return;
    const e = M.entry(key);
    let b = null;
    if (e && e.coll === 'Entities') b = L.boxes.get(L.alias.get(key) || key);
    else if (e && e.coll === 'Relations') { const rg = rgs.find(x => x.r.key === key); if (rg) { const p = rg.g.m; b = { x: p.x - 80, y: p.y - 40, w: 160, h: 80 }; } }
    if (b) vp.centerOn(b);
  }
  function resetFit() { fittedFor = null; }

  /* ---------------- PDF (Drucken) ---------------- */
  function pdfDialog() {
    const dia = cur();
    if (!dia) return;
    const today = new Date();
    const dd = n => String(n).padStart(2, '0');
    const vals = { company: '', diagram: `${M.state.doc.name || ''} – ${M.short(dia)}`, date: `${dd(today.getDate())}.${dd(today.getMonth() + 1)}.${today.getFullYear()}`, file: M.state.fileName || '' };
    const inp = k => h('input', { class: 'inp', value: vals[k], oninput: ev => { vals[k] = ev.target.value; } });
    const done = ok => { scrim.remove(); if (ok) print(vals); };
    const scrim = h('div', { class: 'modal-scrim', onclick: ev => { if (ev.target === scrim) done(false); } },
      h('div', { class: 'modal' }, h('h2', null, 'Diagramm als PDF'),
        h('p', { class: 'small' }, 'Öffnet den Druckdialog des Browsers; dort „Als PDF speichern“ wählen. Leere Felder werden weggelassen.'),
        h('div', { class: 'pdf-form' },
          h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Firma'), inp('company')),
          h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Titel'), inp('diagram')),
          h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Datum'), inp('date')),
          h('label', { class: 'fld' }, h('span', { class: 'lbl' }, 'Datei'), inp('file'))),
        h('div', { class: 'modal-foot' }, h('button', { class: 'btn btn-g btn-s', onclick: () => done(false) }, 'Abbrechen'), h('button', { class: 'btn btn-p btn-s', onclick: () => done(true) }, 'Drucken …'))));
    document.body.append(scrim);
  }
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function print(info) {
    const b = bounds();
    if (!b) return;
    const cats = M.entityCats().filter(c => M.catColor(c));
    const head = (info.company ? 20 : 0) + (info.diagram ? 30 : 0) + (info.date || info.file ? 18 : 0) + 18;
    const pad = 24, legendW = cats.length ? 200 : 0;
    const vb = { x: b.x - pad, y: b.y - pad - head, w: Math.max(b.w + 2 * pad + legendW, 420), h: Math.max(b.h + 2 * pad, cats.length * 20 + 60) + head };
    const clone = vp.svg.cloneNode(true);
    clone.querySelectorAll('.d-ends, .d-drop, .d-resize, .d-toggle, .d-link').forEach(n => n.remove());
    clone.querySelector('.world').setAttribute('transform', '');
    clone.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    clone.setAttribute('class', 'print-svg');
    if (cats.length) {
      const x = b.x + b.w + pad + 16, y = b.y;
      clone.insertAdjacentHTML('beforeend', `<g><text x="${x}" y="${y + 8}" class="d-name">Kategorien</text>${cats.map((c, i) =>
        `<rect x="${x}" y="${y + 18 + i * 20}" width="14" height="14" rx="3" fill="${tint(M.catColor(c), 0.6)}" stroke="${M.catColor(c)}"/><text x="${x + 22}" y="${y + 29 + i * 20}" class="d-attr">${esc(M.short(c))}</text>`).join('')}</g>`);
    }
    const rows = [];
    let yy = vb.y + pad / 2;
    const x0 = vb.x + pad;
    if (info.company) { rows.push(`<text x="${x0}" y="${yy + 12}" class="pdf-co">${esc(info.company)}</text>`); yy += 20; }
    if (info.diagram) { rows.push(`<text x="${x0}" y="${yy + 20}" class="pdf-ti">${esc(info.diagram)}</text>`); yy += 30; }
    const meta = [info.date && `Datum: ${info.date}`, info.file && `Datei: ${info.file}`].filter(Boolean).join('   ·   ');
    if (meta) { rows.push(`<text x="${x0}" y="${yy + 12}" class="pdf-me">${esc(meta)}</text>`); yy += 18; }
    clone.insertAdjacentHTML('beforeend', `<g class="pdf-info">${rows.join('')}<line x1="${x0}" x2="${x0 + 360}" y1="${yy + 6}" y2="${yy + 6}" stroke="#CECECC"/></g>`);
    const pr = h('div', { id: 'print-root' }, clone);
    const page = h('style', null, `@page { size: A4 ${vb.w >= vb.h ? 'landscape' : 'portrait'}; margin: 10mm; }`);
    document.body.append(pr, page);
    document.body.classList.add('printing');
    const title = document.title;
    document.title = info.diagram || title;
    const done = () => { pr.remove(); page.remove(); document.body.classList.remove('printing'); document.title = title; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);
  }

  return { mount, render, fit, centerOn, resetFit, center, opts, tint, layout: () => L, geoms: () => rgs, catColor: c => M.catColor(c), refLabel: v => D.refLabel(v) };
})();
