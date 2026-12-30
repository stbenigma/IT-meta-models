/*
 * diagram.js – die System-Landschaft als Kästen in Kästen: Zeichnen und direktes Bearbeiten.
 * Pan/Zoom/Einpassen/Tooltip: common/js/viewport.js; Werkzeugleiste, Leer-Ansicht: common/js/diagramkit.js;
 * Layout und Linien: diagrams.js; Formen: shapes.js; Änderungen am Modell: app.js.
 *
 * Bedienung:
 *   Kasten ziehen                  verschieben; in einen anderen Kasten ziehen = parent bzw. category ändern
 *                                  (Kategorien am Kopf ziehen, ihre Fläche verschiebt die Ansicht)
 *   ■ am Kasten ziehen             Verbindung zu dem Kasten, auf dem man loslässt (Datenfluss, runsOn, uses, …)
 *   Doppelklick                    neues System / neue Kategorie an dieser Stelle; auf einen Kasten: Fokus auf ihn
 *   Ecke ◢ des gewählten Kastens   Mindestgrösse (setSize; nie kleiner als der Inhalt)
 *   −/+ am Kasten                  Inhalt ein-/ausklappen (collapsed)
 *   Linienende ○ ziehen            Andockpunkt am Rand verschieben oder auf einen anderen Kasten umhängen
 *   Beschriftung oder Balken einer rechtwinkligen Linie ziehen: am gewählten Datenfluss (siehe diagrams.js)
 */
window.SL = window.SL || {};

SL.diagram = (function () {
  const M = SL.model, S = SL.shapes, DG = SL.dg, G = DG.G;
  const CFG = SL.config, C = CFG.diagram, COL = C.colors;
  const { h, s, clear } = FY.util;

  const opts = { markers: true, focus: false, legend: true, names: true, lines: {}, hiddenTypes: new Set() };
  const lineKinds = () => ['flow', ...SL.fields.relationTypes(), 'variant'];
  const lineOn = k => (k in opts.lines ? opts.lines[k] : S.line(k).on);
  let vp, root, legendEl, gOver;
  let L = null, geoms = [], drag = null, hover = null, hoverLine = null, overTimer = null, fittedFor = null;
  const D = FY.diagramkit.create({ model: M, config: CFG, app: () => SL.app, ext: () => SL.ext, io: () => SL.io, example: () => SL.example,
    vp: () => vp, render: () => render(), fit: () => fit(), localLabel: t => M.label(t) });

  const cur = () => SL.app.diagram();
  const ro = () => SL.app.readOnly;
  /** Lage und Zeichnung änderbar (nicht schreibgeschützt, nicht in der Fokus-Ansicht) */
  const editable = () => !ro() && !!cur() && !cur().focus;

  /* ---------------- Aufbau ---------------- */
  function mount(container) {
    root = container;
    vp = FY.viewport.create(container, {
      zoomMin: C.zoomMin, zoomMax: C.zoomMax,
      onSelect: (key, ev) => { const bg = ev.target.closest('.d-cbg'), k = bg ? bg.getAttribute('data-key') : null; if (SL.app.selected() !== k) SL.app.select(k); },
      tooltip: key => tooltip(key),
      hint: 'Doppelklick: neues System · ■ ziehen: Verbindung · in einen Kasten ziehen: Teil davon · Entf: löschen · F: zeigen'
    });
    legendEl = h('div', { class: 'cv-legend' });
    container.append(legendEl);
    vp.svg.addEventListener('dblclick', ev => {
      if (!cur() || ev.target.closest('.d-line, .d-toggle, .d-link, .d-verb')) return;
      const w = toWorld(ev.clientX, ev.clientY);
      const box = ev.target.closest('.d-node');
      if (box) { SL.app.focusOn(box.getAttribute('data-key')); return; }
      if (ro()) return;
      createMenu(ev.clientX, ev.clientY, w, DG.boxAt(L, w));
    });
  }
  const toWorld = (cx, cy) => {
    const r = vp.svg.getBoundingClientRect();
    return { x: (cx - r.left - vp.view.x) / vp.view.k, y: (cy - r.top - vp.view.y) / vp.view.k };
  };
  function center() {
    const r = vp.svg.getBoundingClientRect();
    return { x: (r.width / 2 - vp.view.x) / vp.view.k, y: (r.height / 2 - vp.view.y) / vp.view.k };
  }
  /** Kleines Menü an einer Bildschirmposition; items: [{ label, icon, run, disabled, title } | { divider } | { hint }] */
  function popup(cx, cy, items) {
    const rr = root.getBoundingClientRect();
    const close = () => { scrim.remove(); pop.remove(); window.removeEventListener('keydown', esc, true); };
    const esc = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
    const scrim = h('div', { class: 'mm-scrim', onclick: close });
    const pop = h('div', { class: 'mm-pop cv-pop' }, items.filter(Boolean).map(it => it.divider ? h('div', { class: 'mm-div' }) : it.hint ? h('div', { class: 'mm-hint' }, it.hint)
      : h('button', { class: 'mm-item', disabled: it.disabled, title: it.title, onclick: () => { close(); it.run(); } }, it.icon || null, h('span', { class: 'nm' }, it.label))));
    root.append(scrim, pop);
    window.addEventListener('keydown', esc, true);
    pop.style.left = Math.max(4, Math.min(cx - rr.left, rr.width - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(4, Math.min(cy - rr.top, rr.height - pop.offsetHeight - 8)) + 'px';
  }
  /** Auswahl des Typs für ein neues Element im Kasten hit (Schlüssel oder null) an der Stelle w */
  function createMenu(cx, cy, w, hit) {
    const at = hit ? M.entry(hit) : null;
    const item = (coll, t) => {
      const r = M.containerFor({ coll, type: t }, at);
      return { label: t || CFG.collections.Categories.single, icon: h('span', { class: 'mm-ic' }, t ? S.iconSvg(t) : S.sample('Category')), disabled: !r.ok, title: r.ok ? (r.target ? `in „${M.short(r.target)}“` : 'oberste Ebene') : r.why,
        run: () => SL.app.createBox(coll, t, r.target ? r.target.key : null, w) };
    };
    popup(cx, cy, [{ hint: at ? `Neu in „${M.short(at)}“` : 'Neu' }, ...SL.fields.systemTypes().map(t => item('Systems', t)), { divider: true }, item('Categories', null)]);
  }

  /* ---------------- Hilfen ---------------- */
  /** #rrggbb mit Weiss mischen (0 = weiss, 1 = Farbe) */
  function tint(hex, amount) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#fff';
    const n = parseInt(m[1], 16), ch = v => Math.round(255 + (v - 255) * amount);
    return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
  }
  const depth = x => { let n = 0; for (let p = L.parentOf(x); p; p = L.parentOf(p)) n++; return n; };
  function fillOf(x) {
    if (x.coll !== 'Categories') return '#fff';
    const c = M.catColor(x);
    return c ? tint(c, Math.min(0.42, 0.16 + 0.07 * depth(x))) : depth(x) % 2 ? '#F1F1EF' : '#FAFAF8';
  }
  const typeKey = x => (x.coll === 'Categories' ? 'Category' : x.type);
  const touches = (ln, e) => ln.a === e || ln.b === e || ln.e === e;

  /* ---------------- Zeichnen ---------------- */
  function render() {
    if (!vp) return;
    vp.hideTip();
    clear(vp.world);
    const dia = cur();
    if (!M.state.doc) { L = null; geoms = []; D.showEmpty(true, 'System-Landschaft öffnen (JSON gemäss SystemLandscape-schema.json), neu anlegen oder das Beispiel laden.'); clear(legendEl); legendEl.style.display = 'none'; return; }
    D.showEmpty(false);
    toolbar();
    draw(dia);
    renderLegend();
    vp.apply();
    const id = dia.key + '|' + (M.state.fileName || '');
    if (fittedFor !== id) { fittedFor = id; requestAnimationFrame(() => (dia.focus ? centerFocus(dia) : fit())); }
  }
  function draw(dia) {
    const W = vp.world;
    clear(W);
    const mv = drag && drag.kind === 'move' && drag.started ? drag : null;
    const rs = drag && drag.kind === 'resize' ? drag : null;
    L = DG.layout(dia, { drag: mv ? { key: mv.key, x: mv.x, y: mv.y } : null, resize: rs ? { key: rs.key, w: rs.w, h: rs.h } : null });
    const selKey = SL.app.selected(), sel = selKey && M.entry(selKey);
    const core = dia.focus ? dia.core : null;
    const show = ln => lineOn(ln.kind) || (!!sel && touches(ln, sel)) || (!!core && (core.has(ln.a) || core.has(ln.b)));
    geoms = DG.lineGeoms(dia, L, { show, patch });
    if ((mv || rs) && drag.baseAuto) for (const it of geoms) {
      const b = drag.baseAuto.get(it.key);
      if (b && it.label.stored) { it.label.x += it.label.auto.x - b.x; it.label.y += it.label.auto.y - b.y; }
    }
    const lv = opts.markers ? levels() : new Map();
    const drop = drag && (drag.kind === 'move' ? drag.started && drag.to && drag.to.target && drag.to.target.key : drag.to) || null;
    const st = k => { const x = M.entry(k); return { sel: selKey === k, drop: drop === k, dim: opts.hiddenTypes.has(typeKey(x)), lvl: lv.get(k) }; };
    const still = L.order.filter(k => !L.floating.has(k)), floating = L.order.filter(k => L.floating.has(k));
    still.filter(k => L.containers.has(k)).forEach(k => W.append(boxShape(k, 'bg', st(k))));
    const names = opts.names && geoms.length <= C.maxAutoLabels;
    const gLines = s('g');
    const dimLine = it => it.lines.every(ln => opts.hiddenTypes.has(typeKey(ln.a)) || opts.hiddenTypes.has(typeKey(ln.b)));
    const isHot = it => !!sel && it.lines.some(ln => touches(ln, sel));
    for (const hot of [false, true]) for (const it of geoms) if (isHot(it) === hot) gLines.append(lineShape(it, { hot, sel: it.lines.length === 1 && it.lines[0].e === sel && it.kind !== 'variant', lvl: lv.get(it.key), dim: dimLine(it) }));
    W.append(gLines);
    const gLabels = s('g');
    for (const it of geoms) {
      const hot = isHot(it);
      if (!(names || (hot && opts.names))) continue;
      const t = labelShape(it);
      if (hot) t.classList.add('hot');
      if (dimLine(it)) t.setAttribute('opacity', C.dim);
      gLabels.append(t);
    }
    still.forEach(k => W.append(boxShape(k, L.containers.has(k) ? 'fg' : 'full', st(k))));
    W.append(gLabels);
    if (floating.length) W.append(s('g', { opacity: 0.9, 'pointer-events': 'none' }, floating.map(k => boxShape(k, 'full', st(k)))));
    gOver = s('g');
    W.append(gOver);
    overlay();
  }

  /** offene Fehler/Warnungen je Element (Hinweise zählen nicht) */
  function levels() {
    const m = new Map();
    for (const f of SL.app.findings()) { if (f.level === 'hint') continue; if (m.get(f.key) !== 'error') m.set(f.key, f.level); }
    return m;
  }
  const marker = (lvl, x, y) => s('rect', { x, y, width: 8, height: 8, fill: lvl === 'error' ? COL.orange : COL.yellow, stroke: COL.ink, 'stroke-width': 0.8, 'pointer-events': 'none' });

  /* ---------------- Kasten ---------------- */
  /** layer: 'bg' Fläche eines Kastens mit Inhalt, 'fg' dessen Rand und Kopf, 'full' Kasten ohne sichtbaren Inhalt */
  function boxShape(key, layer, st) {
    const x = M.entry(key), b = L.boxes.get(key);
    const isCat = x.coll === 'Categories', T = isCat ? null : S.type(x.type);
    const shape = DG.shapeOf(x), i = S.inset(shape);
    const container = L.containers.has(key), parent = L.parents.has(key);
    const hot = st.sel || st.drop;
    const stroke = hot ? COL.teal : isCat ? COL.cat : COL.ink;
    const sw = (isCat ? 1 : T.sw) + (hot ? 1.2 : 0);
    const dash = st.drop ? '6 4' : isCat ? null : T.dash;
    const at = { transform: `translate(${b.x},${b.y})`, opacity: st.dim ? C.dim : null };
    if (layer === 'bg') {
      const g = s('g', Object.assign(at, { class: 'd-cbg' + (isCat ? '' : ' d-node'), 'data-key': key }), S.outline(shape, b.w, b.h, { fill: fillOf(x), stroke: 'none', sw: 0 }));
      if (!isCat) hook(g, key);
      return g;
    }
    const g = s('g', Object.assign(at, { class: 'd-node d-sys', 'data-key': key }));
    const head = L.head.get(key);
    if (layer === 'fg') {
      g.append(s('g', { 'pointer-events': 'none' }, S.outline(shape, b.w, b.h, { fill: 'none', stroke, sw, dash })));
      if (isCat) g.append(s('rect', { width: b.w, height: head, rx: C.catRx, fill: 'transparent', class: 'd-box' }));
      else g.append(s('rect', { x: i.l, y: i.t, width: b.w - i.l - i.r, height: head - i.t, fill: 'transparent', class: 'd-box' }));
    } else g.append(...S.outline(shape, b.w, b.h, { fill: fillOf(x), stroke, sw, dash }));
    hook(g, key);

    const x0 = i.l + 12, right = b.w - i.r - 8, tog = parent ? C.toggleW : 0;
    const text = (t, y, cls) => s('text', { x: x0, y, class: cls, 'pointer-events': 'none' }, t);
    if (layer === 'fg') {
      const name = FY.util.wrap(x.obj.name || x.id || '?', isCat ? CFG.fonts.cat : CFG.fonts.name, right - x0 - tog - (isCat ? 0 : 20), 1)[0];
      g.append(text(name, i.t + 20, isCat ? 'd-cat' : 'd-name'));
      const mt = DG.meta(x);
      if (mt) g.append(text(FY.util.wrap(mt, CFG.fonts.meta, right - x0 - tog, 1)[0], i.t + 34, 'd-meta'));
    } else {
      const lf = DG.leaf(x, parent);
      const inner = b.h - i.t - i.b;
      const block = lf.lines.length * C.lineH + (lf.meta ? C.metaH : 0);
      let y = i.t + (inner - block) / 2 + 12;
      if (b.h > lf.h + 20) y = i.t + 20;
      lf.lines.forEach(t => { g.append(text(t, y, isCat ? 'd-cat' : 'd-name')); y += C.lineH; });
      if (lf.meta) g.append(text(FY.util.wrap(lf.meta, CFG.fonts.meta, right - x0 - 4, 1)[0], y, 'd-meta'));
    }
    if (!isCat) g.append(S.icon(x.type, right - 14 - tog, i.t + 7));
    if (st.lvl) g.append(marker(st.lvl, right - (isCat ? 10 : 26) - tog, i.t + 10));
    if (parent) {
      const n = L.kidsOf(x).length, tx = right - 16, ty = i.t + 6;
      const t = s('g', { class: 'd-toggle' }, s('title', null, container ? 'Inhalt einklappen' : `Inhalt zeigen (${n})`),
        s('rect', { x: tx, y: ty, width: 16, height: 16, rx: 3, fill: '#fff', stroke: COL.ink, 'stroke-width': 1 }),
        s('path', { d: container ? `M${tx + 4},${ty + 8}H${tx + 12}` : `M${tx + 4},${ty + 8}H${tx + 12}M${tx + 8},${ty + 4}V${ty + 12}`, stroke: COL.ink, 'stroke-width': 1.4 }),
        container ? null : s('text', { x: tx + 8, y: ty + 28, 'text-anchor': 'middle', class: 'd-meta' }, String(M.inner(x).filter(y => L.members.has(y)).length)));
      t.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (ev.button === 0) SL.app.toggleCollapsed(key); });
      g.append(t);
    }
    return g;
  }
  function hook(g, key) {
    g.addEventListener('pointerdown', ev => startMove(ev, key));
    g.addEventListener('pointerenter', () => { clearTimeout(overTimer); if (!drag && hover !== key) { hover = key; hoverLine = null; overlay(); } });
    g.addEventListener('pointerleave', leave);
  }
  const leave = () => { clearTimeout(overTimer); overTimer = setTimeout(() => { if (!drag) { hover = null; hoverLine = null; overlay(); } }, 200); };

  /* ---------------- Linie ---------------- */
  function lineShape(it, st) {
    const style = S.line(it.kind), g = it.g;
    const col = st.sel ? COL.teal : style.color, sw = st.sel ? 2.4 : st.hot ? 2 : 1.2;
    const el = s('g', { class: 'd-line d-node' + (st.hot || st.sel ? ' hot' : ''), 'data-key': it.key, opacity: st.dim ? C.dim : null });
    el.append(s('path', { d: g.full, stroke: 'transparent', 'stroke-width': 12, fill: 'none', class: 'd-line-hit' }),
      s('path', { d: g.full, stroke: col, 'stroke-width': it.lines.length > 1 ? sw + 1 : sw, 'stroke-dasharray': style.dash, fill: 'none', 'stroke-linejoin': 'round', class: 'd-line-l' }),
      S.end(style.end, g.pb, g.uB, col));
    if (it.both) el.append(S.end(style.end, g.pa, g.uA, col));
    el.addEventListener('pointerdown', ev => { if (ev.button !== 0) return; ev.stopPropagation(); SL.app.select(it.lines.length === 1 ? it.lines[0].e.key : null); });
    el.addEventListener('pointerenter', () => { clearTimeout(overTimer); if (!drag && hoverLine !== it.key) { hoverLine = it.key; hover = null; overlay(); } });
    el.addEventListener('pointerleave', leave);
    if (st.lvl) el.append(marker(st.lvl, g.m.x - 4, g.m.y - 4));
    return el;
  }
  function labelShape(it) {
    const l = it.label, movable = it.kind === 'flow' && it.lines.length === 1 && editable() && SL.app.selected() === it.key;   // sonst verdeckt der Text die Kästen
    const t = s('text', { x: Math.round(l.x * 10) / 10, y: Math.round(l.y * 10) / 10, 'text-anchor': 'middle', class: 'd-verb' + (movable ? ' d-verb-drag' : '') }, l.text);
    if (movable) t.addEventListener('pointerdown', ev => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      begin({ kind: 'label', line: it.key, sx: ev.clientX, sy: ev.clientY, base: { x: l.x, y: l.y }, pos: null });
    });
    return t;
  }

  /* ---------------- Überlagerung: Griffe, Hervorhebung, Vorschau beim Ziehen (ohne Neuzeichnen des Rests) ---------------- */
  function overlay() {
    if (!gOver || !L) return;
    clear(gOver);
    const selKey = SL.app.selected();
    const hi = SL.app.highlighted();
    if (hi) { const b = L.boxes.get(L.alias.get(hi) || hi); if (b) gOver.append(s('rect', { x: b.x - 3, y: b.y - 3, width: b.w + 6, height: b.h + 6, rx: 6, fill: 'none', stroke: COL.teal, 'stroke-width': 3, 'pointer-events': 'none' })); }
    if (!drag) {
      if (editable() || (!ro() && cur())) for (const k of new Set([selKey, hover])) if (k && L.boxes.has(k)) handles(k, k === selKey);
      for (const it of geoms) {
        const own = it.lines.length === 1 && it.lines[0].e.key === selKey && it.kind !== 'variant';
        if (hoverLine === it.key && !own) {
          const st = S.line(it.kind);
          gOver.append(s('path', { d: it.g.full, stroke: st.color, 'stroke-width': 3, fill: 'none', opacity: 0.35, 'pointer-events': 'none' }));
          if (!(opts.names && geoms.length <= C.maxAutoLabels)) { const t = labelShape(it); t.setAttribute('pointer-events', 'none'); gOver.append(t); }
        }
        if (own && !ro()) gOver.append(lineHandles(it));
      }
      return;
    }
    const dashLine = (p, q) => s('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, stroke: COL.teal, 'stroke-width': 2, 'stroke-dasharray': '6 4', 'pointer-events': 'none' });
    let label = null, at = null;
    if (drag.kind === 'link') {
      const b = L.boxes.get(drag.from);
      if (b) gOver.append(dashLine({ x: b.x + b.w, y: b.y + Math.min(b.h, L.head.get(drag.from)) / 2 }, drag));
      if (drag.to) { label = `verbinden mit „${M.short(M.entry(drag.to))}“`; at = L.boxes.get(drag.to); }
    }
    if (drag.kind === 'anchor') {
      const it = geoms.find(z => z.key === drag.line);
      const p = drag.free || (drag.to && drag.anchor ? G.anchorPoint(L.boxes.get(drag.to), drag.anchor).p : null);
      if (it && p) gOver.append(dashLine(drag.end === 'a' ? it.g.pb : it.g.pa, p), s('circle', { cx: p.x, cy: p.y, r: 6, fill: '#fff', stroke: COL.teal, 'stroke-width': 2, 'pointer-events': 'none' }));
      if (drag.to) { label = `umhängen an „${M.short(M.entry(drag.to))}“`; at = L.boxes.get(drag.to); }
    }
    if (drag.kind === 'move' && drag.started && drag.to) {
      at = L.boxes.get(drag.key);
      const t = drag.to;
      label = t.deny ? t.deny : t.change ? (t.target ? `${t.target.coll === 'Systems' ? 'Teil von' : 'in Kategorie'} „${M.short(t.target)}“` : 'oberste Ebene') : null;
    }
    if (label && at) gOver.append(s('text', { x: at.x, y: at.y - 8, class: 'd-drop' + (drag.to && drag.to.deny ? ' d-deny' : '') }, label));
  }
  function handles(key, selected) {
    const b = L.boxes.get(key), hy = b.y + Math.min(b.h, L.head.get(key)) / 2;
    const hd = s('g', { class: 'd-link' }, s('title', null, 'Ziehen: Verbindung zu einem anderen Kasten'),
      s('rect', { x: b.x + b.w, y: hy - 12, width: 26, height: 24, fill: 'transparent' }),
      s('rect', { x: b.x + b.w + 7, y: hy - 6, width: 12, height: 12, rx: 2, fill: COL.teal, stroke: COL.ink, 'stroke-width': 1 }));
    hd.addEventListener('pointerenter', () => clearTimeout(overTimer));
    hd.addEventListener('pointerleave', leave);
    hd.addEventListener('pointerdown', ev => { if (ev.button !== 0) return; ev.stopPropagation(); const w = toWorld(ev.clientX, ev.clientY); begin({ kind: 'link', from: key, to: null, x: w.x, y: w.y }); });
    gOver.append(hd);
    if (!selected || !editable()) return;
    const X = b.x + b.w, Y = b.y + b.h;
    const rz = s('g', { class: 'd-resize' }, s('rect', { x: X - 14, y: Y - 14, width: 14, height: 14, fill: 'transparent' }),
      s('path', { d: `M${X - 3},${Y - 13}L${X - 13},${Y - 3}M${X - 3},${Y - 8}L${X - 8},${Y - 3}`, stroke: COL.teal, 'stroke-width': 2 }));
    rz.addEventListener('pointerdown', ev => { if (ev.button !== 0) return; ev.stopPropagation(); begin({ kind: 'resize', key, sx: ev.clientX, sy: ev.clientY, w0: b.w, h0: b.h, w: b.w, h: b.h, baseAuto: autoMap() }); });
    gOver.append(rz);
  }
  function lineHandles(it) {
    const p = it.g.pts, el = s('g', { class: 'd-ends' }), flow = it.kind === 'flow';
    if (flow && it.look.ortho && editable()) p.slice(1, -2).forEach((q, k) => {
      const i = k + 1, nx = p[i + 1], horiz = Math.abs(q.y - nx.y) < 0.5;
      if (Math.abs(q.x - nx.x) + Math.abs(q.y - nx.y) < 16) return;
      const cx = (q.x + nx.x) / 2, cy = (q.y + nx.y) / 2;
      const seg = s('rect', { x: cx - (horiz ? 9 : 3.5), y: cy - (horiz ? 3.5 : 9), width: horiz ? 18 : 7, height: horiz ? 7 : 18, fill: '#fff', stroke: COL.teal, 'stroke-width': 2, class: 'd-seg ' + (horiz ? 'd-seg-h' : 'd-seg-v') });
      seg.addEventListener('pointerdown', ev => { if (ev.button !== 0) return; ev.stopPropagation(); begin({ kind: 'seg', line: it.key, i, sx: ev.clientX, sy: ev.clientY, pts: p, bends: null }); });
      el.append(seg);
    });
    // Beziehungen gehören dem Ausgangssystem: umhängen geht nur am Ziel
    for (const [end, q] of flow ? [['a', it.g.pa], ['b', it.g.pb]] : [['b', it.g.pb]]) {
      const c = s('circle', { cx: q.x, cy: q.y, r: 5.5, fill: '#fff', stroke: COL.teal, 'stroke-width': 2, class: 'd-end' },
        s('title', null, flow ? 'Ziehen: Andockpunkt verschieben oder auf einen anderen Kasten umhängen' : 'Ziehen: auf ein anderes System umhängen'));
      c.addEventListener('pointerdown', ev => {
        if (ev.button !== 0) return;
        ev.stopPropagation();
        begin({ kind: 'anchor', line: it.key, end, box: end === 'a' ? it.a : it.b, own: flow && editable() && (end === 'a' ? it.ownA : it.ownB), anchor: null, to: null, free: null });
      });
      el.append(c);
    }
    return el;
  }
  /** vorläufige Änderung einer Linie während des Ziehens */
  function patch(it, lk) {
    if (!drag || drag.line !== it.key) return lk;
    const o = Object.assign({}, lk);
    if (drag.kind === 'anchor' && drag.anchor && !drag.to) o[drag.end === 'a' ? 'anchorA' : 'anchorB'] = drag.anchor;
    if (drag.kind === 'label' && drag.pos) o.label = drag.pos;
    if (drag.kind === 'seg' && drag.bends) o.bends = drag.bends;
    return o;
  }

  /* ---------------- Ziehen ---------------- */
  const autoMap = () => new Map(geoms.map(it => [it.key, it.label.auto]));
  function begin(d) {
    drag = d;
    vp.hideTip();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onEsc, true);
    overlay();
  }
  function end() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('keydown', onEsc, true);
    const d = drag; drag = null; return d;
  }
  const onEsc = ev => { if (ev.key === 'Escape' && drag) { ev.preventDefault(); ev.stopPropagation(); end(); render(); } };
  function startMove(ev, key) {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const w = toWorld(ev.clientX, ev.clientY), b = L.boxes.get(key), x = M.entry(key);
    // Auswahl zeichnet nur neu, wenn sie sich ändert – sonst ginge der Doppelklick verloren
    if (SL.app.selected() !== key) SL.app.select(key);
    if (!editable()) return;
    begin({ kind: 'move', key, dx: w.x - b.x, dy: w.y - b.y, sx: ev.clientX, sy: ev.clientY, started: false, x: b.x, y: b.y, to: null, skip: new Set([key, ...M.inner(x).map(y => y.key)]), baseAuto: autoMap() });
  }
  /**
   * Was das Ablegen von x an der Stelle w bewirkt: { target, change } (target null = oberste Ebene) oder { deny }.
   * Knapp ausserhalb seines Kastens bleibt x drin; ist sein Kasten nicht im Diagramm, ändert Ablegen im Leeren nichts.
   */
  function dropTarget(x, w, c, skip) {
    const hit = DG.boxAt(L, w, skip) || DG.boxAt(L, c, skip);
    const par = L.parentOf(x), pb = par && L.boxes.get(par.key), K = C.keepMargin;
    const r = M.containerFor(x, hit ? M.entry(hit) : null);
    if (r.ok && r.target) return { target: r.target, change: r.target !== x.container };
    if (!hit && pb && w.x >= pb.x - K && w.x <= pb.x + pb.w + K && w.y >= pb.y - K && w.y <= pb.y + pb.h + K) return { target: par, change: false };
    if (x.container && !L.members.has(x.container)) return { target: null, change: false };
    if (!r.ok) return x.container ? { deny: r.why } : { target: null, change: false };
    return { target: null, change: !!x.container };
  }
  /** Kasten, an den ein gezogenes Linienende käme */
  function endTarget(d, w) {
    const it = geoms.find(z => z.key === d.line), own = L.boxes.get(d.box);
    const atOwn = !!own && G.distToBox(own, w) <= C.ownMargin;
    const around = new Set(M.outer(M.entry(d.box)).map(y => y.key));
    const ok = k => k !== d.box && !(atOwn && around.has(k)) && (it.kind === 'flow' || M.entry(k).coll === 'Systems');
    const hit = DG.boxAt(L, w);
    if (hit && ok(hit)) return hit;
    if (atOwn) return null;
    let best = null, bestD = C.snapPx / vp.view.k;
    for (let i = L.order.length - 1; i >= 0; i--) { const k = L.order[i]; if (!ok(k)) continue; const dd = G.distToBox(L.boxes.get(k), w); if (dd > 0 && dd < bestD) { best = k; bestD = dd; } }
    return best;
  }
  function onMove(ev) {
    const d = drag;
    if (!d) return;
    const w = toWorld(ev.clientX, ev.clientY), k = vp.view.k;
    if (d.kind === 'move') {
      if (!d.started && Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 4) return;
      d.x = Math.round(w.x - d.dx); d.y = Math.round(w.y - d.dy); d.started = true;
      const b = L.boxes.get(d.key);
      d.to = dropTarget(M.entry(d.key), w, b ? { x: d.x + b.w / 2, y: d.y + b.h / 2 } : w, d.skip);
    } else if (d.kind === 'link') {
      const hit = DG.boxAt(L, w);
      Object.assign(d, { x: w.x, y: w.y, to: hit && hit !== d.from ? hit : null });
      overlay(); return;
    } else if (d.kind === 'anchor') {
      const own = L.boxes.get(d.box), to = endTarget(d, w);
      if (to) Object.assign(d, { to, free: null, anchor: G.nearestAnchor(L.boxes.get(to), w) });
      else if (d.own && own && G.distToBox(own, w) <= C.ownMargin) Object.assign(d, { to: null, free: null, anchor: G.nearestAnchor(own, w) });
      else Object.assign(d, { to: null, free: w, anchor: null });
    } else if (d.kind === 'seg') {
      const horiz = Math.abs(d.pts[d.i].y - d.pts[d.i + 1].y) < 0.5, dd = (horiz ? ev.clientY - d.sy : ev.clientX - d.sx) / k;
      if (Math.abs(dd) >= 1) d.bends = G.shiftSegment(d.pts, d.i, dd).slice(1, -1);
    } else if (d.kind === 'label') {
      const dx = (ev.clientX - d.sx) / k, dy = (ev.clientY - d.sy) / k;
      if (d.pos || Math.hypot(dx, dy) > 2) d.pos = { x: Math.round(d.base.x + dx), y: Math.round(d.base.y + dy) };
    } else if (d.kind === 'resize') { d.w = Math.round(d.w0 + (ev.clientX - d.sx) / k); d.h = Math.round(d.h0 + (ev.clientY - d.sy) / k); }
    draw(cur());
  }
  function onUp(ev) {
    const d = end();
    if (!d) return;
    if (d.kind === 'move' && !d.started) { overlay(); return; }
    if (d.kind === 'move') SL.app.dropBox(d.key, { x: d.x, y: d.y, to: d.to });
    else if (d.kind === 'anchor' && (d.to || d.anchor)) SL.app.setLineEnd(d.line, d.end, d.to, d.anchor);
    else if (d.kind === 'seg' && d.bends) SL.app.setRoute(d.line, d.bends);
    else if (d.kind === 'label' && d.pos) SL.app.setLabel(d.line, d.pos);
    else if (d.kind === 'resize' && (d.w !== d.w0 || d.h !== d.h0)) { const b = L.boxes.get(d.key); SL.app.setSize(d.key, { w: b.w, h: b.h }); }
    else if (d.kind === 'link' && d.to) { render(); connectMenu(ev.clientX, ev.clientY, d.from, d.to); }
    else render();
  }
  function connectMenu(cx, cy, from, to) {
    const list = SL.app.connections(from, to);
    if (list.length === 1) { list[0].run(); return; }
    popup(cx, cy, [{ hint: `„${M.short(M.entry(from))}“ →` }, ...list.map(c => ({ label: c.label, icon: h('span', { class: 'mm-ic' }, S.lineSample(c.kind)), run: c.run }))]);
  }

  /* ---------------- Werkzeugleiste ---------------- */
  function toolbar() {
    const dia = cur(), all = M.list('Diagrams');
    const diaSel = h('select', { class: 'inp sel sel-mini', title: 'Diagramm wählen', onchange: ev => SL.app.showDiagram(ev.target.value) },
      h('option', { value: '', selected: dia.virtual }, 'Gesamtlandschaft (automatisch)'),
      all.map(d => h('option', { value: d.key, selected: d.key === dia.key }, `${M.short(d)}${d.obj.scope === 'all' ? '' : ' (Ausschnitt)'}`)));
    const focusE = opts.focus && dia.focus ? M.entry(dia.focusKey) : null;
    const lineChk = k => { const l = D.chk(S.line(k).label, () => lineOn(k), on => { opts.lines[k] = on; }, `Linien „${S.line(k).label}“ zeigen (am gewählten Kasten immer sichtbar)`, 'chk-line'); l.append(S.lineSample(k)); return l; };
    D.setTools(
      D.zoomRow(
        ro() ? null : h('button', { class: 'btn btn-p btn-s', onclick: ev => { const r = ev.currentTarget.getBoundingClientRect(); const sel = SL.app.selected(); const e = sel && M.entry(sel); createMenu(r.left, r.bottom + 4, null, M.isBox(e) ? sel : null); } }, '+ System'),
        h('button', { class: 'btn btn-g btn-s', title: 'Diagramm drucken bzw. als PDF speichern', onclick: () => pdfDialog() }, 'PDF')),
      h('div', { class: 'cv-row' }, h('span', { class: 'cv-lbl' }, 'Diagramm'),
        focusE ? h('span', { class: 'focus-tag' }, `Fokus: ${M.short(focusE)}`, h('button', { class: 'tag-x', title: 'Fokus beenden', onclick: () => SL.app.setFocus(false) }, '×')) : diaSel,
        ro() ? null : h('button', { class: 'btn btn-g btn-s', title: 'Diagramme: neu, duplizieren, umbenennen, löschen', onclick: ev => diagramMenu(ev.currentTarget) }, 'Diagramm …'),
        h('button', { class: 'ibtn', title: 'alles einklappen', onclick: () => SL.app.collapseAll(true) }, '⊟'),
        h('button', { class: 'ibtn', title: 'alles ausklappen', onclick: () => SL.app.collapseAll(false) }, '⊞'),
        h('label', { class: 'chk', title: 'Nur das gewählte Kästchen mit allem, was damit verknüpft ist, es umhüllt oder darin liegt' },
          h('input', { type: 'checkbox', checked: opts.focus, onchange: ev => SL.app.setFocus(ev.target.checked) }), 'Fokus'),
        D.chk('Befunde', () => opts.markers, on => { opts.markers = on; }, 'Fehler/Warnungen markieren'),
        D.chk('Legende', () => opts.legend, on => { opts.legend = on; }, 'Legende der Formen (Klick blendet einen Typ ab)')),
      h('div', { class: 'cv-row' }, h('span', { class: 'cv-lbl' }, 'Linien'), lineKinds().map(lineChk),
        D.chk('Namen', () => opts.names, on => { opts.names = on; }, `Linien beschriften (bei mehr als ${C.maxAutoLabels} Linien nur am gewählten Kasten)`)));
  }
  function diagramMenu(anchor) {
    const dia = cur(), sel = SL.app.selected(), e = sel && M.entry(sel), none = dia.virtual || dia.focus;
    const r = anchor.getBoundingClientRect();
    popup(r.left, r.bottom + 4, [
      { label: '+ Gesamtdiagramm (alle Systeme)', run: () => SL.app.newDiagram('all') },
      { label: '+ Ausschnitt (leer)', run: () => SL.app.newDiagram('selection') },
      M.isBox(e) ? { label: `+ Ausschnitt um „${M.short(e)}“`, run: () => SL.app.newDiagram('around', e.key) } : null,
      { divider: true },
      { label: 'Duplizieren', run: () => SL.app.duplicateDiagram(), disabled: none },
      { label: 'Umbenennen …', run: () => SL.app.renameDiagram(), disabled: none },
      { label: 'Kästen automatisch anordnen', run: () => SL.app.arrange(), disabled: none },
      { label: 'Linien wieder automatisch führen', run: () => SL.app.resetDrawing(), disabled: none },
      { label: 'Löschen …', run: () => SL.app.removeDiagram(), disabled: none }
    ]);
  }

  /* ---------------- Legende ---------------- */
  function legendTypes() {
    const n = new Map();
    if (L) for (const k of L.order) { const t = typeKey(M.entry(k)); n.set(t, (n.get(t) || 0) + 1); }
    return ['Category', ...SL.fields.systemTypes()].filter(t => n.has(t)).map(t => [t, n.get(t)]);
  }
  function renderLegend() {
    clear(legendEl);
    const types = legendTypes();
    legendEl.style.display = opts.legend && types.length ? '' : 'none';
    for (const [t, n] of types) legendEl.append(h('button', { class: 'lg-cat' + (opts.hiddenTypes.has(t) ? ' off' : ''), title: (t === 'Category' ? 'Rechteck mit abgerundeten Ecken' : S.type(t).hint) + ' – Klick: abblenden / zeigen',
      onclick: () => { if (opts.hiddenTypes.has(t)) opts.hiddenTypes.delete(t); else opts.hiddenTypes.add(t); render(); } }, S.sample(t), h('span', { class: 'nm' }, t === 'Category' ? 'Kategorie' : S.type(t).label), h('span', { class: 'ct' }, String(n))));
  }

  /* ---------------- Tooltip ---------------- */
  function tooltip(key) {
    if (drag) return null;
    const it = geoms.find(z => z.key === key);
    if (it && it.lines.length > 1) return [h('div', { class: 'tip-n' }, it.label.text), ...it.lines.slice(0, 12).map(ln => h('div', { class: 'small' }, ln.kind === 'flow' ? `${M.short(ln.a)} → ${M.short(ln.b)}: ${M.short(ln.e)}` : `${M.short(ln.a)} ${S.line(ln.kind).text} ${M.short(ln.b)}`)),
      it.lines.length > 12 ? h('div', { class: 'small muted' }, `… und ${it.lines.length - 12} weitere`) : null].filter(Boolean);
    if (it && it.kind === 'variant') return [h('div', { class: 'tip-n' }, `${M.short(it.lines[0].a)} ist Variante von ${M.short(it.lines[0].b)}`)];
    const e = M.entry(key);
    if (!e) return null;
    const cut = t => (t.length > 260 ? t.slice(0, 259) + '…' : t);
    if (e.coll === M.REL) return [h('div', { class: 'tip-n' }, M.relLabel(e)), typeof e.obj.description === 'string' ? h('p', null, cut(e.obj.description)) : null].filter(Boolean);
    const { out, row } = D.tip(e);
    if (e.coll === 'Systems') out[0].textContent = `${e.type} · ${e.id || ''}` + (e.obj.status ? ' · ' + e.obj.status : '');
    out.push(h('div', { class: 'tip-n' }, M.label(e)));
    const descr = e.coll === 'Systems' ? M.eff(e, 'description') : e.obj.description;
    if (typeof descr === 'string' && descr) out.push(h('p', null, cut(descr)));
    if (e.coll === 'Systems') {
      row('liegt in', M.path(e) || null);
      row('Variante von', e.base ? M.short(e.base) : null);
      for (const [k, d] of SL.fields.system(e.type)) if (CFG.fieldLabels[k] || ['string', 'boolean'].includes(d.type)) {
        if (['elementId', 'name', 'description', 'systemType', 'version', 'status', 'parent', 'category', 'variantOf'].includes(k) || k.startsWith('$')) continue;
        const v = M.eff(e, k);
        if (['string', 'number', 'boolean'].includes(typeof v)) row(k, String(v === true ? 'ja' : v === false ? 'nein' : v) + (k in e.obj ? '' : ' (geerbt)'));
      }
      row('Version', M.eff(e, 'version'));
      row('Datenflüsse', e.flows.length ? `${e.flows.filter(f => f.dir === 'in').length} hinein, ${e.flows.filter(f => f.dir === 'out').length} hinaus` : null);
      for (const t of SL.fields.relationTypes()) row(S.line(t).label, e.srels.filter(r => r.type === t).map(r => (r.target ? M.short(r.target) : D.refLabel(r.obj.to))).join(', ') || null);
      const im = M.eff(e, 'implements');
      if (Array.isArray(im) && im.length) row('Daten', im.map(d => D.refLabel(d && d.data) + (d && d.dataRole ? ` (${d.dataRole}${d.authoritative ? ', führend' : ''})` : '')).join(', '));
    } else if (e.coll === 'Categories') row('Inhalt', `${M.inner(e).filter(y => y.coll === 'Systems').length} Systeme`);
    else if (e.coll === 'DataFlows') {
      row(e.obj.bidirectional === true ? 'zwischen' : 'von', e.a ? M.short(e.a) : D.refLabel(e.obj.from));
      row(e.obj.bidirectional === true ? 'und' : 'nach', e.b ? M.short(e.b) : D.refLabel(e.obj.to));
      const itf = [e.a, e.b].find(y => y && y.type === 'Interface');
      row('Protokoll', e.obj.protocol || (itf && M.eff(itf, 'protocol')));
      row('Daten', Array.isArray(e.obj.dataelements) ? e.obj.dataelements.map(v => D.refLabel(v)).join(', ') : null);
      row('Umformungen', Array.isArray(e.obj.transformations) && e.obj.transformations.length ? String(e.obj.transformations.length) : null);
    }
    return D.tipTail(out, row, e);
  }

  /* ---------------- Einpassen, Zentrieren ---------------- */
  function bounds() {
    if (!L || !L.boxes.size) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    L.boxes.forEach(b => { add(b.x, b.y); add(b.x + b.w, b.y + b.h); });
    geoms.forEach(it => it.g.pts.forEach(p => add(p.x, p.y)));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const topReserve = () => vp.tools.offsetHeight + 24;
  function fit() { const b = bounds(); if (b) vp.fit({ x: b.x - 16, y: b.y - 16, w: b.w + 32, h: b.h + 32 }, topReserve()); }
  function centerFocus(dia) {
    const b = bounds(), f = L.boxes.get(L.alias.get(dia.focusKey) || dia.focusKey), r = vp.svg.getBoundingClientRect();
    if (b && f && Math.min((r.width - 20) / b.w, (r.height - topReserve()) / b.h) < 0.5) vp.centerOn(f); else fit();
  }
  function centerOn(key) {
    if (!L) return;
    const e = M.entry(key);
    let b = null;
    if (M.isBox(e)) b = L.boxes.get(L.alias.get(key) || key);
    else if (e) { const it = geoms.find(z => z.lines.some(ln => ln.e === e && ln.kind !== 'variant')); if (it) { const q = [L.boxes.get(it.a), L.boxes.get(it.b)]; const x = Math.min(q[0].x, q[1].x), y = Math.min(q[0].y, q[1].y); b = { x, y, w: Math.max(q[0].x + q[0].w, q[1].x + q[1].w) - x, h: Math.max(q[0].y + q[0].h, q[1].y + q[1].h) - y }; } }
    if (b) vp.centerOn(b);
  }
  const resetFit = () => { fittedFor = null; };
  const keepFit = dia => { fittedFor = dia.key + '|' + (M.state.fileName || ''); };

  /* ---------------- PDF (Drucken) ---------------- */
  function pdfDialog() {
    const dia = cur(), t = new Date(), dd = n => String(n).padStart(2, '0');
    const vals = { company: '', diagram: `${M.state.doc.name || ''} – ${M.short(dia)}`, date: `${dd(t.getDate())}.${dd(t.getMonth() + 1)}.${t.getFullYear()}`, file: M.state.fileName || '' };
    const fld = (k, l) => h('label', { class: 'fld' }, h('span', { class: 'lbl' }, l), h('input', { class: 'inp', value: vals[k], oninput: ev => { vals[k] = ev.target.value; } }));
    const done = ok => { scrim.remove(); if (ok) print(vals); };
    const scrim = h('div', { class: 'modal-scrim', onclick: ev => { if (ev.target === scrim) done(false); } },
      h('div', { class: 'modal' }, h('h2', null, 'Diagramm als PDF'),
        h('p', { class: 'small' }, 'Öffnet den Druckdialog des Browsers; dort „Als PDF speichern“ wählen. Leere Felder werden weggelassen.'),
        h('div', { class: 'pdf-form' }, fld('company', 'Firma'), fld('diagram', 'Titel'), fld('date', 'Datum'), fld('file', 'Datei')),
        h('div', { class: 'modal-foot' }, h('button', { class: 'btn btn-g btn-s', onclick: () => done(false) }, 'Abbrechen'), h('button', { class: 'btn btn-p btn-s', onclick: () => done(true) }, 'Drucken …'))));
    document.body.append(scrim);
  }
  function print(info) {
    const b = bounds();
    if (!b) return;
    const types = legendTypes(), kinds = [...new Set(geoms.map(it => it.kind))], pad = 24, legendW = 190;
    const text = (t, x, y, cls) => s('text', { x, y, class: cls }, t);
    const heads = [[info.company, 20, 12, 'pdf-co'], [info.diagram, 30, 20, 'pdf-ti'], [[info.date && `Datum: ${info.date}`, info.file && `Datei: ${info.file}`].filter(Boolean).join('   ·   '), 18, 12, 'pdf-me']].filter(z => z[0]);
    const headH = heads.reduce((n, z) => n + z[1], 18);
    const vb = { x: b.x - pad, y: b.y - pad - headH, w: Math.max(b.w + 2 * pad + legendW, 460), h: Math.max(b.h + 2 * pad, (types.length + kinds.length) * 32 + 40) + headH };
    const clone = vp.svg.cloneNode(true);
    clone.querySelector('.world').setAttribute('transform', '');
    if (clone.querySelector('.world').lastChild) clone.querySelector('.world').lastChild.remove();   // Griffe
    clone.querySelectorAll('.d-toggle').forEach(n => n.remove());
    clone.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    clone.setAttribute('class', 'print-svg');
    const g = s('g');
    let y = vb.y + pad / 2;
    for (const [t, dh, dy, cls] of heads) { g.append(text(t, vb.x + pad, y + dy, cls)); y += dh; }
    let ly = b.y;
    const lx = vb.x + vb.w - legendW + 10;
    const put = (svg, w, hh, label) => { svg.setAttribute('x', lx); svg.setAttribute('y', ly); svg.setAttribute('width', w); svg.setAttribute('height', hh); g.append(svg, text(label, lx + 60, ly + hh / 2 + 4, 'pdf-me')); ly += hh + 6; };
    types.forEach(([t]) => put(S.sample(t), 50, 28, t === 'Category' ? 'Kategorie' : S.type(t).label));
    kinds.forEach(k => put(S.lineSample(k), 50, 14, S.line(k).label));
    clone.append(g);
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

  return { mount, render, overlay, fit, centerOn, resetFit, keepFit, center, opts, lineOn, tint, layout: () => L, geoms: () => geoms, refLabel: v => D.refLabel(v), lineKinds };
})();
