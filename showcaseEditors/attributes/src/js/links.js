/*
 * links.js – verknüpfte Domänen und Quellen des gewählten Attributs als Kästchen im Diagramm.
 *
 * Ist ein Attribut gewählt (Ansicht „Entität“), erscheinen rechts neben dem Diagramm:
 *   Spalte 1  die Domäne des Attributs (domain) und die Sources, auf die das Attribut verweist (sourceRefs),
 *             senkrecht um die Zeile des Attributs gruppiert, je mit Linie von der Attributzeile;
 *   Spalte 2  die Sources der Domäne (sourceRefs der Domäne), mit Linie von der Domäne.
 * Beschriftung der Linien: „domain“ bzw. derivationType. Kommt eine Source mehrfach vor, gibt es ein Kästchen mit
 * mehreren Linien.
 *
 * Verweise werden lokal (M.resolve) oder über den eingelesenen Ordner (AE.ext) aufgelöst; Verweise innerhalb einer
 * anderen Datei („#/Sources/x“ in einer fremden Domäne) gelten relativ zu dieser Datei. Nicht Auflösbares erscheint
 * gestrichelt mit der ID („Ordner nicht eingelesen“ bzw. „nicht gefunden“). Organisation einer Source wird – wenn
 * auflösbar – in der zweiten Zeile genannt.
 *
 * Kästchen-Schlüssel: 'lnk:' + Verweis. Klick darauf ändert die Auswahl nicht (app.pick), Tooltip über AE.links.tooltip.
 *
 *   AE.links.add(lay, selKey) → Anzahl Kästchen   ergänzt lay.nodes/lay.edges/lay.bounds
 *   AE.links.nodeEl(n)                             SVG eines Kästchens
 *   AE.links.tooltip(key)                          Tooltip-Inhalt
 */
window.AE = window.AE || {};

AE.links = (function () {
  const M = AE.model;
  const L = AE.config.layout;
  const F = AE.config.fonts;
  const { h, s } = FY.util;
  const isLink = key => typeof key === 'string' && key.startsWith('lnk:');
  let byKey = new Map();          // zuletzt gezeigte Kästchen (für Tooltip)

  const srcRefs = o => { const v = o && (o[FY.docmodel.SOURCE_REFS] || o.derivations); return Array.isArray(v) ? v : []; };
  /** Verweis absolut machen: „#/…“ in einer fremden Datei gilt relativ zu dieser */
  const abs = (ref, file) => file && ref.startsWith('#') ? file + ref : ref;

  /** Verweis auflösen → { key, ref, kind:'dom'|'src'|'other', name, type, obj, file, status, entry } */
  function res(ref, baseFile) {
    const a = abs(ref, baseFile);
    const t = !baseFile || M.parseRef(a)?.local ? M.resolve(a) : null;
    const r = M.parseRef(a);
    const coll = t ? t.coll : r ? r.coll : '';
    const kind = coll === 'Domains' ? 'dom' : coll === 'Sources' ? 'src' : 'other';
    if (t) return { key: 'lnk:' + t.key, ref: a, kind, entry: t, obj: t.obj, name: M.short(t), type: AE.config.collections[t.coll].single, file: null, status: 'ok' };
    const x = AE.ext.resolve(a);
    if (x.status === 'ok' && x.kind === 'element') return { key: 'lnk:' + a, ref: a, kind, obj: x.obj, name: x.name, type: x.type, file: x.file, status: 'ok', model: x.model };
    const typeOf = AE.ext.typeOf ? AE.ext.typeOf(coll) : coll;
    return { key: 'lnk:' + a, ref: a, kind, obj: null, name: r ? r.id : a, type: typeOf || 'Verweis', file: r ? r.file : null,
      status: x.status === 'unscanned' ? 'unscanned' : r && r.local ? 'missing' : (x.status || 'missing') };
  }

  /** Organisation einer Source (Verweis in derselben Datei) */
  function orgName(it) {
    const v = it.obj && it.obj.organisation;
    if (typeof v !== 'string' || !v) return null;
    const o = res(v, it.file);
    return o.status === 'ok' ? o.name : null;
  }

  /** Was am Attribut hängt: domain, eigene Sources, Sources der Domäne */
  function collect(a) {
    const items = new Map(), edges = [];
    const get = (ref, base) => { const it = res(ref, base); if (!items.has(it.key)) items.set(it.key, Object.assign(it, { col: 0, from: [] })); return items.get(it.key); };
    let dom = null;
    if (typeof a.obj.domain === 'string' && a.obj.domain) {
      dom = get(a.obj.domain, null);
      dom.viaDomain = true;
      edges.push({ from: 'attr', to: dom, label: 'domain' });
    }
    for (const d of srcRefs(a.obj)) {
      if (!d || typeof d.sourceElement !== 'string' || !d.sourceElement) continue;
      const it = get(d.sourceElement, null);
      it.viaAttr = true;
      edges.push({ from: 'attr', to: it, label: d.derivationType || '' });
    }
    if (dom && dom.obj) for (const d of srcRefs(dom.obj)) {
      if (!d || typeof d.sourceElement !== 'string' || !d.sourceElement) continue;
      const it = get(d.sourceElement, dom.file);
      if (it === dom) continue;
      if (!it.viaAttr) it.col = 1;
      edges.push({ from: dom, to: it, label: d.derivationType || '' });
    }
    return { items: [...items.values()], edges, dom };
  }

  function add(lay, selKey) {
    byKey = new Map();
    const a = M.entry(selKey);
    if (!lay || lay.mode !== 'entity' || !a || a.coll !== 'Attributes') return 0;
    const rr = lay.rowByKey.get(selKey);
    if (!rr) return 0;
    const { items, edges } = collect(a);
    if (!items.length) return 0;

    const main = lay.main;
    const right = main.x + main.w;
    const xR = Math.max(right, ...lay.nodes.filter(n => n.x >= right).map(n => n.x + n.w));
    const x0 = xR + (xR > right ? L.lnkGapNb : L.lnkDist);
    const yc = rr.n.y + rr.r.y + rr.r.h / 2;

    const stack = (list, x, cy) => {
      const tot = list.length * L.lnkH + (list.length - 1) * L.lnkGapY;
      let y = cy - tot / 2;
      for (const it of list) {
        const n = { type: 'lnk', key: it.key, it, x, y, w: L.lnkW, h: L.lnkH, rows: [] };
        lay.nodes.push(n); byKey.set(it.key, n); it.node = n;
        y += L.lnkH + L.lnkGapY;
      }
    };
    // Spalte 1: Domäne zuerst, dann Sources des Attributs; Spalte 2: Sources (nur) der Domäne
    const col0 = items.filter(it => it.col === 0).sort((p, q) => (q.viaDomain ? 1 : 0) - (p.viaDomain ? 1 : 0));
    const col1 = items.filter(it => it.col === 1);
    stack(col0, x0, yc);
    const domNode = col0.find(it => it.viaDomain);
    if (col1.length) stack(col1, x0 + L.lnkW + L.lnkDist2, domNode ? domNode.node.y + L.lnkH / 2 : yc);

    for (const e of edges) {
      const t = e.to.node;
      const x1 = e.from === 'attr' ? right : e.from.node.x + e.from.node.w;
      const y1 = e.from === 'attr' ? yc : e.from.node.y + e.from.node.h / 2;
      const x2 = t.x, y2 = t.y + t.h / 2;
      let d, lb;
      if (e.from !== 'attr' && x2 < x1) {
        // Source der Domäne steht in derselben Spalte (das Attribut verweist auch darauf): Bogen rechts aussen
        const xe = t.x + t.w, bx = Math.max(x1, xe) + 45;
        d = `M${x1},${y1} C${bx},${y1} ${bx},${y2} ${xe},${y2}`;
        lb = { x: bx - 8, y: (y1 + y2) / 2 + 4, anchor: 'start' };
      } else {
        const dx = Math.max(40, (x2 - x1) / 2);
        d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
        lb = e.from === 'attr' ? { x: x2 - 8, y: y2 - 6, anchor: 'end' } : { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 6, anchor: 'middle' };
      }
      lay.edges.push({ type: 'lnk', d, fromKey: e.from === 'attr' ? selKey : e.from.key, toKey: t.key,
        labels: e.label ? [Object.assign(lb, { text: e.label, cls: 'd-lnk-lbl' })] : [] });
    }
    // Rahmen neu berechnen
    const b = lay.bounds;
    let bx0 = b.x, by0 = b.y, bx1 = b.x + b.w, by1 = b.y + b.h;
    for (const n of byKey.values()) { bx0 = Math.min(bx0, n.x); by0 = Math.min(by0, n.y); bx1 = Math.max(bx1, n.x + n.w + 60); by1 = Math.max(by1, n.y + n.h); }
    lay.bounds = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
    lay.links = [...byKey.values()];
    return byKey.size;
  }

  function nodeEl(n) {
    const it = n.it;
    const ok = it.status === 'ok';
    const col = it.kind === 'dom' ? (ok && it.obj && AE.config.typeColors[it.obj.domainType]) || AE.config.typeColors.Group
      : it.kind === 'src' ? AE.config.linkColors.source : AE.config.linkColors.other;
    const g = s('g', { class: `d-node d-lnk d-lnk-${it.kind}` + (ok ? '' : ' unres'), 'data-key': n.key, transform: `translate(${n.x},${n.y})` });
    let meta;
    if (it.kind === 'dom') meta = 'Domäne' + (ok && it.obj && it.obj.domainType ? ' · ' + it.obj.domainType : '');
    else if (it.kind === 'src') { const o = ok ? orgName(it) : null; meta = 'Source' + (o ? ' · ' + o : ''); }
    else meta = it.type;
    if (!ok) meta += it.status === 'unscanned' ? ' · Ordner nicht eingelesen' : ' · ⚠ nicht gefunden';
    else if (it.file) meta += ' · ↗ ' + it.file;
    g.append(s('rect', { x: 0, y: 0, width: n.w, height: n.h, class: 'd-ebox' }),
      s('rect', { x: 0, y: 0, width: 4, height: n.h, class: 'd-ebar', style: `fill:${col}` }),
      s('text', { x: 12, y: 21, class: 'd-name' }, FY.util.wrap(it.name, F.nb, n.w - 22, 1)[0]),
      s('text', { x: 12, y: 38, class: 'd-meta' }, FY.util.wrap(meta, F.meta, n.w - 22, 1)[0]));
    return g;
  }

  function tooltip(key) {
    const n = byKey.get(key);
    if (!n) return null;
    const it = n.it, o = it.obj || {}, out = [];
    const row = (l, v) => v ? out.push(h('div', { class: 'tip-r' }, h('span', { class: 'tip-l' }, l), h('span', null, v))) : null;
    out.push(h('div', { class: 'tip-k' }, [it.type, it.file ? '↗ ' + it.file : null].filter(Boolean).join(' · ')));
    out.push(h('div', { class: 'tip-n' }, it.name));
    if (o.shortDescr) out.push(h('p', null, o.shortDescr));
    else if (typeof o.description === 'string' && o.description) out.push(h('p', null, o.description.length > 240 ? o.description.slice(0, 240) + ' …' : o.description));
    row('Verweis', it.ref);
    if (it.kind === 'dom') row('Typ', o.domainType);
    if (it.kind === 'src') { row('Organisation', orgName(it)); row('Version', o.version); row('Link', o.externalReference); }
    row('Status', o.status);
    if (it.status === 'unscanned') row('Hinweis', 'Ordner mit den anderen Modellen wählen („Verweise auflösen …“)');
    else if (it.status !== 'ok') row('Hinweis', 'Verweis nicht auflösbar');
    return out;
  }

  /** Nach dem Rendern: liegen die Kästchen ausserhalb der Ansicht, das Ganze einpassen */
  function ensureVisible(vp, lay) {
    if (!lay || !lay.links || !lay.links.length) return;
    const r = vp.svg.getBoundingClientRect(), v = vp.view;
    const out = lay.links.some(n => {
      const x0 = n.x * v.k + v.x, y0 = n.y * v.k + v.y, x1 = (n.x + n.w) * v.k + v.x, y1 = (n.y + n.h) * v.k + v.y;
      return x0 < 0 || y0 < 60 || x1 > r.width || y1 > r.height;
    });
    if (out) vp.fit(lay.bounds, 70);
  }

  return { add, nodeEl, tooltip, ensureVisible, isLink, collect };
})();
