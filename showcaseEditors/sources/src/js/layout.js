/*
 * layout.js – berechnet das Diagramm aus dem Modell (wird nicht gespeichert, bei jedem Laden/Ändern neu).
 *
 * Aufbau
 *   - zwei Bänder: oben Organisationen, darunter Sources („Sources immer unterhalb der Organisationen“)
 *   - Kategorien sind Rechtecke, Unterkategorien liegen darin (Kästchen in Kästchen)
 *   - Organisationen und Sources sind Kästchen; Unterelemente (parent) liegen im Kästchen des Elternteils
 *   - eine Kategorie, die sowohl Organisationen als auch Sources enthält, erscheint in beiden Bändern
 *     (zweimal, gleicher Name); leere Kategorien stehen im Source-Band
 *   - Kanten: Source → Organisation, optional sourceRefs (sourceElement → Element)
 *   - optional drittes Band „Verwendung“: Elemente anderer Modelle im Ordner, die per sourceRefs auf
 *     Sources dieser Datei verweisen, je Modell gruppiert (siehe usage.js); Kante Source → Element
 *   - jedes Band lässt sich ausblenden (Kanten zu ausgeblendeten Bändern entfallen)
 *
 * Packen: je Container werden die Kinder zeilenweise (Shelf-Packing) mit einem angestrebten
 * Seitenverhältnis angeordnet; Reihenfolge = Reihenfolge in der Datei (deterministisch, diff-freundlich).
 */
window.SE = window.SE || {};

SE.layout = (function () {
  const M = SE.model;
  const L = SE.config.layout;
  const F = SE.config.fonts;
  const { wrap, textWidth } = FY.util;
  const SR = FY.docmodel.SOURCE_REFS;

  function build(opts) {
    const options = Object.assign({ sourceRefs: true, bands: { org: true, src: true, use: true } }, opts);
    const show = options.bands;
    const cats = M.list('Categories');
    const orgs = M.list('Organisations');
    const srcs = M.list('Sources');

    // ---- Inhalt je Kategorie und Band ----
    const topLevel = e => !e.parent; // Zyklen: parent ist bereits null bzw. e.cyclic
    const placeable = e => topLevel(e) || e.cyclic;
    const memo = new Map();
    function hasContent(cat, coll, seen = new Set()) {
      const k = cat.key + '|' + coll;
      if (memo.has(k)) return memo.get(k);
      if (seen.has(cat)) return false;
      seen.add(cat);
      const direct = M.list(coll).some(e => placeable(e) && e.category === cat);
      const r = direct || subCats(cat).some(c => hasContent(c, coll, seen));
      memo.set(k, r);
      return r;
    }
    const subCats = cat => cats.filter(c => c.parent === cat && !c.cyclic);
    const inBand = (cat, band) => band === 'org'
      ? hasContent(cat, 'Organisations')
      : hasContent(cat, 'Sources') || !hasContent(cat, 'Organisations');

    // ---- Baum aufbauen ----
    const nodes = [];
    let seq = 0;
    function itemNode(e, depth) {
      const n = { nid: 'n' + (seq++), key: e.key, type: e.kind, entry: e, depth, children: [] };
      nodes.push(n);
      e.children.forEach(c => n.children.push(itemNode(c, depth + 1)));
      return n;
    }
    function catNode(cat, band, depth) {
      const n = { nid: 'n' + (seq++), key: cat.key, type: 'cat', entry: cat, band, depth, children: [] };
      nodes.push(n);
      const coll = band === 'org' ? orgs : srcs;
      coll.filter(e => placeable(e) && e.category === cat).forEach(e => n.children.push(itemNode(e, depth + 1)));
      subCats(cat).filter(c => inBand(c, band)).forEach(c => n.children.push(catNode(c, band, depth + 1)));
      return n;
    }
    function band(name, coll) {
      const n = { nid: 'band-' + name, key: null, type: 'band', band: name, depth: -1, children: [] };
      const rootCats = cats.filter(c => (!c.parent || c.cyclic) && inBand(c, name));
      coll.filter(e => placeable(e) && !e.category).forEach(e => n.children.push(itemNode(e, 0)));
      rootCats.forEach(c => n.children.push(catNode(c, name, 0)));
      return n;
    }
    const bandOrg = show.org ? band('org', orgs) : null;
    const bandSrc = show.src ? band('src', srcs) : null;
    const bandUse = show.use && SE.usage.loaded() ? useBand() : null;

    /** Verwendung: referenzierende Elemente anderer Modelle, je Modell (Datei) gruppiert */
    function useBand() {
      const n = { nid: 'band-use', key: null, type: 'band', band: 'use', depth: -1, children: [] };
      const groups = new Map();
      for (const it of SE.usage.items()) {
        if (!groups.has(it.file)) {
          const g = { nid: 'n' + (seq++), key: 'model:' + it.file, type: 'model', model: it.model, depth: 0, children: [] };
          groups.set(it.file, g); nodes.push(g); n.children.push(g);
        }
        const u = { nid: 'n' + (seq++), key: it.key, type: 'use', item: it, depth: 1, children: [] };
        nodes.push(u); groups.get(it.file).children.push(u);
      }
      return n;
    }

    // ---- Grössen (bottom-up) ----
    function headerOf(n, width) {
      const e = n.entry;
      const lines = wrap(e.obj.name || e.id || '(ohne Namen)', F.name, width - 2 * L.leafPadX, L.maxNameLines);
      const meta = [e.id || '(ohne elementId)', e.obj.version ? 'v ' + e.obj.version : null].filter(Boolean).join(' · ');
      return { lines, meta, h: 2 * L.leafPadY + lines.length * L.nameLine + L.metaLine };
    }
    function measure(n, aspect) {
      n.children.forEach(c => measure(c, aspect));
      if (n.type === 'use') {
        const it = n.item;
        const lines = wrap(it.name, F.name, L.leafWidth - 2 * L.leafPadX, 2);
        Object.assign(n, { w: L.leafWidth, lines, typeLabel: it.type, meta: it.context,
          h: 2 * L.leafPadY + 14 + lines.length * L.nameLine + (it.context ? L.metaLine : 0) });
      } else if (n.type === 'model') {
        const title = n.model.name;
        const sub = [n.model.type, n.model.file].filter(Boolean).join(' · ');
        const p = pack(n.children, aspect);
        n.packed = p;
        n.headerH = L.catHeader + 14;
        n.title = title; n.sub = sub;
        n.w = Math.max(Math.min(Math.max(textWidth(title, F.cat), textWidth(sub, F.meta)), 360) + 2 * L.containerPad + 16, 170, p.w + 2 * L.containerPad);
        n.h = n.headerH + p.h + L.containerPad;
      } else if (n.type === 'cat') {
        const title = n.entry.obj.name || n.entry.id || '(ohne Namen)';
        const titleW = Math.min(textWidth(title, F.cat), 360) + 2 * L.containerPad + 16;
        const p = pack(n.children, aspect);
        n.packed = p;
        n.headerH = L.catHeader;
        n.w = Math.max(titleW, 170, p.w + 2 * L.containerPad);
        n.h = L.catHeader + (n.children.length ? p.h + L.containerPad : 26);
        n.title = title;
      } else if (n.type === 'org' || n.type === 'src') {
        if (!n.children.length) {
          const hd = headerOf(n, L.leafWidth);
          Object.assign(n, { w: L.leafWidth, h: hd.h, lines: hd.lines, meta: hd.meta, headerH: hd.h });
        } else {
          const p = pack(n.children, aspect);
          const w = Math.max(L.leafWidth, p.w + 2 * L.containerPad);
          const hd = headerOf(n, w);
          Object.assign(n, { w, h: hd.h + p.h + L.containerPad, lines: hd.lines, meta: hd.meta, headerH: hd.h, packed: p });
        }
      }
    }
    const bandList = [bandOrg, bandSrc, bandUse].filter(Boolean);
    if (bandOrg) bandOrg.children.forEach(c => measure(c, L.aspectOrg));
    if (bandSrc) bandSrc.children.forEach(c => measure(c, L.aspectSrc));
    if (bandUse) bandUse.children.forEach(c => measure(c, L.aspectUse));

    // Bänder: gleiche Zielbreite, damit alle bündig übereinander stehen
    const bandW = Math.max(300, ...bandList.map(b => pack(b.children, L.bandAspect).w));
    bandList.forEach(b => { b.packed = pack(b.children, null, bandW); });

    // ---- Positionen (top-down) ----
    function place(n, x, y) {
      n.x = x; n.y = y;
      if (!n.packed) return;
      const ox = n.type === 'band' ? x : x + L.containerPad;
      const oy = n.type === 'band' ? y : y + n.headerH + (n.type === 'cat' || n.type === 'model' ? 0 : L.containerPad * 0.6);
      n.packed.pos.forEach((p, i) => place(n.children[i], ox + p.x, oy + p.y));
    }
    let y = L.margin;
    const bandsOut = [];
    for (const b of bandList) {
      if (b === bandOrg && !b.children.length) continue;
      b.labelY = y;
      y += L.bandLabel;
      place(b, L.margin, y);
      b.w = Math.max(bandW, 300);
      b.h = b.packed.h;
      y += Math.max(b.h, 40) + L.bandGap;
      bandsOut.push(b);
    }

    // ---- Kanten ----
    const byKey = new Map();
    for (const n of nodes) { if (!byKey.has(n.key)) byKey.set(n.key, []); byKey.get(n.key).push(n); }
    const first = key => (byKey.get(key) || [])[0] || null;
    const edges = [];
    for (const n of nodes) {
      if (n.type !== 'src' || !n.entry.organisation) continue;
      const o = first(n.entry.organisation.key);
      if (o) edges.push({ type: 'org', from: n, to: o, fromKey: n.key, toKey: o.key });
    }
    for (const n of nodes) {
      if (n.type !== 'use') continue;
      for (const t of n.item.targets) {
        const sn = first(t.key);
        if (sn && !edges.some(e => e.type === 'use' && e.from === sn && e.to === n))
          edges.push({ type: 'use', from: sn, to: n, fromKey: sn.key, toKey: n.key, label: t.derivationType });
      }
    }
    if (options.sourceRefs) {
      for (const n of nodes) {
        if (n.type !== 'org' && n.type !== 'src') continue;
        (Array.isArray(n.entry.obj[SR]) ? n.entry.obj[SR] : []).forEach(d => {
          const t = d && M.resolve(d.sourceElement);
          if (!t || t === n.entry) return;
          const tn = first(t.key);
          // Richtung gemäss Schema: sourceElement liefert Information für das Element
          if (tn) edges.push({ type: 'der', from: tn, to: n, fromKey: t.key, toKey: n.key, label: d.derivationType || '' });
        });
      }
    }
    routeOrgEdges(edges.filter(e => e.type === 'org'));
    edges.filter(e => e.type === 'der').forEach(routeSourceRef);
    routeUseEdges(edges.filter(e => e.type === 'use'));

    const all = nodes.concat(bandsOut);
    const maxX = Math.max(L.margin + 300, ...all.map(n => n.x + n.w));
    const maxY = Math.max(...bandsOut.map(b => b.y + b.h), L.margin + 100);
    return { nodes, bands: bandsOut, edges, byKey, bounds: { x: 0, y: 0, w: maxX + L.margin, h: maxY + L.margin } };
  }

  /** Shelf-Packing. aspect: angestrebtes Breite/Höhe-Verhältnis; fixedW: feste Maximalbreite. */
  function pack(children, aspect, fixedW) {
    if (!children.length) return { w: 0, h: 0, pos: [] };
    const maxW = Math.max(...children.map(c => c.w));
    const area = children.reduce((s, c) => s + (c.w + L.gap) * (c.h + L.gap), 0);
    const target = fixedW || Math.max(maxW, Math.sqrt(area * aspect));
    const pos = [];
    let x = 0, y = 0, rowH = 0, w = 0;
    for (const c of children) {
      if (x > 0 && x + c.w > target + 0.5) { x = 0; y += rowH + L.gap; rowH = 0; }
      pos.push({ x, y });
      x += c.w + L.gap;
      rowH = Math.max(rowH, c.h);
      w = Math.max(w, x - L.gap);
    }
    return { w, h: y + rowH, pos };
  }

  /** Source (unten, Ankerpunkte nach x der Ziele verteilt) → verwendendes Element (oben Mitte) */
  function routeUseEdges(edges) {
    const bySrc = new Map();
    edges.forEach(e => { if (!bySrc.has(e.from)) bySrc.set(e.from, []); bySrc.get(e.from).push(e); });
    for (const [s, list] of bySrc) {
      list.sort((a, b) => (a.to.x + a.to.w / 2) - (b.to.x + b.to.w / 2));
      list.forEach((e, i) => {
        const sx = s.x + s.w * (i + 1) / (list.length + 1);
        const sy = s.y + s.h;
        const tx = e.to.x + e.to.w / 2;
        const ty = e.to.y;
        const bend = Math.max(30, Math.min(L.edgeBend * 2.5, Math.abs(ty - sy) / 2));
        e.d = `M${sx},${sy} C${sx},${sy + bend} ${tx},${ty - bend} ${tx},${ty}`;
      });
    }
  }

  /** Source (oben Mitte) → Organisation (unten, Ankerpunkte nach x der Sources verteilt) */
  function routeOrgEdges(edges) {
    const byOrg = new Map();
    edges.forEach(e => { if (!byOrg.has(e.to)) byOrg.set(e.to, []); byOrg.get(e.to).push(e); });
    for (const [o, list] of byOrg) {
      list.sort((a, b) => (a.from.x + a.from.w / 2) - (b.from.x + b.from.w / 2));
      list.forEach((e, i) => {
        const ox = o.x + o.w * (i + 1) / (list.length + 1);
        const oy = o.y + o.h;
        const sx = e.from.x + e.from.w / 2;
        const sy = e.from.y;
        const bend = Math.max(30, Math.min(L.edgeBend * 2.5, Math.abs(sy - oy) / 2));
        e.d = `M${sx},${sy} C${sx},${sy - bend} ${ox},${oy + bend} ${ox},${oy}`;
        e.end = { x: ox, y: oy };
        e.start = { x: sx, y: sy };
      });
    }
  }

  /** Quellen-Verweis (sourceRefs): Seite zu Seite, gekrümmt; Pfeil am Element (to). */
  function routeSourceRef(e) {
    const a = e.from, b = e.to;
    let p1, p2, c1, c2;
    const k = L.edgeBend;
    if (a.x + a.w < b.x) { p1 = { x: a.x + a.w, y: a.y + 18 }; p2 = { x: b.x, y: b.y + 18 }; c1 = { x: p1.x + k, y: p1.y }; c2 = { x: p2.x - k, y: p2.y }; }
    else if (b.x + b.w < a.x) { p1 = { x: a.x, y: a.y + 18 }; p2 = { x: b.x + b.w, y: b.y + 18 }; c1 = { x: p1.x - k, y: p1.y }; c2 = { x: p2.x + k, y: p2.y }; }
    else { // horizontal überlappend: aussen rechts herum
      p1 = { x: a.x + a.w, y: a.y + 18 }; p2 = { x: b.x + b.w, y: b.y + 18 };
      const rx = Math.max(p1.x, p2.x) + k;
      c1 = { x: rx, y: p1.y }; c2 = { x: rx, y: p2.y };
    }
    e.d = `M${p1.x},${p1.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`;
    // Mittelpunkt der Bézierkurve (t = 0.5)
    e.mid = { x: (p1.x + 3 * c1.x + 3 * c2.x + p2.x) / 8, y: (p1.y + 3 * c1.y + 3 * c2.y + p2.y) / 8 };
  }

  return { build };
})();
