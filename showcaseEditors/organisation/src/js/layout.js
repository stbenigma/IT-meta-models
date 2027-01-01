/*
 * layout.js – berechnet das Diagramm aus dem Modell (wird nicht gespeichert, bei jedem Laden/Ändern neu).
 *
 * Bereiche von oben nach unten (jeder einzeln ausblendbar):
 *   1  Org-Einheiten   Organigramm: Stufe 1 oben, Stufe 2 als Reihe nebeneinander, mit dem Vater über eine
 *                      Sammellinie verbunden; ab Stufe 3 untereinander unter dem Vater, verbunden mit einer
 *                      vertikalen Linie ganz links und kurzen Querstrichen zu den Kindern.
 *   2  Stellen         Schreibtisch-Symbole, Name darunter; unterstellte Stellen (reportsTo) unter der Oberstelle.
 *   3  Rollen          Hut-Symbole, Name darunter; enthaltene Rollen (hasRoles) unter der Vaterrolle. Mehrere Väter
 *                      oder Zyklen: erster gefundener Vater gilt, weitere Beziehungen als gestrichelte Zusatzlinie.
 *   4  Personen        Strichmännchen, alias darunter.
 *   Rechte und Verantwortlichkeiten (Karten) – nicht als Bereich, sondern neben dem ganzen Block: Verantwortlichkeiten
 *   links, Rechte rechts, je als Raster n×m (Zeilen nach Höhe des Blocks), Linien seitlich.
 *   Quellen (sourceRefs aller gezeigten Elemente) – eigene Spalte rechts neben dem Block, oben auf Höhe der
 *   Org-Einheiten; je Quelle eine Karte, auch wenn mehrere Elemente auf sie zeigen. Die Rechte stehen darunter
 *   (gleiche Spalte), damit sich ihre Linien und die der Quellen nicht kreuzen. Linie Element → Quelle mit derivationType.
 *
 * Horizontale Anordnung der Bereiche 2–4: Barycenter-Verfahren. Jeder Baum (bzw. jede Person) strebt als Block zum Mittel der x-Positionen
 * seiner Partner (Org-Einheiten sind fest, Stellen/Rollen/Personen werden einige Runden abwechselnd nachgeführt),
 * danach werden Überlappungen mit minimaler Verschiebung aufgelöst (isotone Regression, Blöcke mitteln).
 * Regel-Karten: im Raster nach der mittleren Höhe ihrer Rollen bzw. Akteure geordnet → möglichst waagrechte Verbindungen.
 * Deterministisch: gleiche Datei → gleiches Bild; Gleichstand entscheidet die Reihenfolge in der Datei.
 */
window.OE = window.OE || {};

OE.layout = (function () {
  const M = OE.model;
  const L = OE.config.layout;
  const F = OE.config.fonts;
  const { wrap } = FY.util;
  /** Quellen-Verweise eines Objekts (sourceRefs, auch noch unter dem alten Namen derivations) */
  const srcRefsOf = o => { const v = o && (o[FY.docmodel.SOURCE_REFS] || o[FY.docmodel.LEGACY_SOURCE_REFS]); return Array.isArray(v) ? v : []; };

  const BANDS = [
    { band: 'ou', coll: 'OrgUnits', label: '1  Organisationseinheiten' },
    { band: 'post', coll: 'Posts', label: '2  Stellen' },
    { band: 'role', coll: 'Roles', label: '3  Rollen' },
    { band: 'person', coll: 'Persons', label: '4  Personen' }
  ];

  function build(opts) {
    const show = opts.bands;
    const lines = opts.lines;
    const nodes = [];
    const byKey = new Map();
    const edges = [];
    const bands = [];
    const add = n => { nodes.push(n); byKey.set(n.key, n); return n; };

    /* ---------------- Bereich 1: Org-Einheiten ---------------- */
    const ouTree = [];   // Verbindungslinien des Organigramms
    let ouBox = null;
    if (show.ou) {
      const units = M.list('OrgUnits');
      const N = new Map();
      for (const e of units) {
        const ls = wrap(e.obj.name || e.id || '(ohne Namen)', F.name, L.ouW - 2 * L.ouPadX, L.ouMaxLines);
        N.set(e, add({ key: e.key, type: 'ou', entry: e, w: L.ouW, h: 2 * L.ouPadY + ls.length * L.ouLine + L.ouMeta, lines: ls, meta: e.id || '(ohne elementId)', x: 0, y: 0 }));
      }
      const kids = e => e.children.filter(c => !c.cyclic);
      const sub = new Map();
      const size = e => {
        if (sub.has(e)) return sub.get(e);
        const n = N.get(e);
        let w = n.w, h = n.h;
        for (const c of kids(e)) { const s = size(c); w = Math.max(w, L.ouIndent + s.w); h += L.ouRowGap + s.h; }
        const r = { w, h }; sub.set(e, r); return r;
      };
      // ab Stufe 3: untereinander, Linie links
      const placeV = (e, x, y) => {
        const n = N.get(e);
        n.x = x; n.y = y;
        let cy = y + n.h + L.ouRowGap;
        for (const c of kids(e)) {
          placeV(c, x + L.ouIndent, cy);
          const cn = N.get(c);
          // Positionen erst beim Zeichnen lesen (nach dem Verschieben des Bereichs)
          ouTree.push({ from: e.key, to: c.key, pts: () => `M${n.x + L.ouIndent / 2},${n.y + n.h} V${cn.y + cn.h / 2} H${cn.x}` });
          cy += size(c).h + L.ouRowGap;
        }
      };
      const roots = units.filter(e => !e.parent || e.cyclic);
      let x0 = 0, maxH = 0;
      for (const r of roots) {
        const rn = N.get(r);
        const ks = kids(r);
        if (!ks.length) { rn.x = x0; rn.y = 0; x0 += rn.w + L.ouTreeGap; maxH = Math.max(maxH, rn.h); continue; }
        // Stufe 2: Reihe
        const cols = []; let cx = 0;
        for (const k of ks) { cols.push(cx); cx += size(k).w + L.ouColGap; }
        const rowW = cx - L.ouColGap;
        const firstC = cols[0] + L.ouW / 2, lastC = cols[cols.length - 1] + L.ouW / 2;
        let rootX = (firstC + lastC) / 2 - rn.w / 2;
        const shift = rootX < 0 ? -rootX : 0;
        rootX += shift;
        const treeW = Math.max(rowW + shift, rootX + rn.w);
        rn.x = x0 + rootX; rn.y = 0;
        const y2 = rn.h + L.ouLevelGap;
        let h = 0;
        ks.forEach((k, i) => {
          placeV(k, x0 + shift + cols[i], y2);
          const kn = N.get(k);
          ouTree.push({ from: r.key, to: k.key, pts: () => `M${rn.x + rn.w / 2},${rn.y + rn.h} V${rn.y + rn.h + L.ouLevelGap / 2} H${kn.x + kn.w / 2} V${kn.y}` });
          h = Math.max(h, size(k).h);
        });
        maxH = Math.max(maxH, y2 + h);
        x0 += treeW + L.ouTreeGap;
      }
      ouBox = { w: Math.max(0, x0 - L.ouTreeGap), h: maxH, nodes: units.map(e => N.get(e)) };
    }

    /* ---------------- Bereiche 2–4: Symbole ---------------- */
    const iconNode = (e, type) => {
      const ls = wrap(M.short(e), F.icon, L.iconW, L.iconMaxLines);
      return add({ key: e.key, type, entry: e, w: L.iconW, h: L.iconH + 6 + ls.length * L.iconLabelLine, lines: ls, x: 0, y: 0, cx: 0 });
    };
    const posts = show.post ? M.list('Posts').map(e => iconNode(e, 'post')) : [];
    const roles = show.role ? M.list('Roles').map(e => iconNode(e, 'role')) : [];
    const persons = show.person ? M.list('Persons').map(e => iconNode(e, 'person')) : [];

    // Hierarchien innerhalb der Reihen: Stellen unter der Oberstelle (reportsTo), Rollen unter der Vaterrolle
    // (die Rolle, deren hasRoles sie enthält). Mehrere Väter oder Zyklen: der zuerst gefundene Vater gilt (Reihenfolge
    // in der Datei), weitere Beziehungen werden als Zusatzlinie gezeichnet.
    const postForest = forest(posts, e => e.reportsTo ? [e.reportsTo] : []);
    const roleForest = forest(roles, e => e.heldByRoles);
    const personForest = forest(persons, () => []);

    const cxOf = e => { const n = byKey.get(e.key); return n ? (n.type === 'ou' ? n.x + n.w / 2 : n.cx) : null; };
    const mean = (vals, fallback) => { const v = vals.filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : fallback; };
    const partners = {
      post: e => [...e.holders, ...e.roles],
      role: e => [...e.heldByPosts, ...e.heldByPersons],
      person: e => [...e.units, ...e.units, ...e.posts, ...e.roles]   // Org-Einheiten doppelt gewichtet (fest)
    };
    // Startwerte: Bäume in Dateireihenfolge nebeneinander
    const width0 = Math.max(ouBox ? ouBox.w : 0, L.iconCell * Math.max(posts.length, roles.length, persons.length, 1));
    for (const fo of [postForest, roleForest, personForest]) {
      let x = Math.max(0, (width0 - fo.width) / 2);
      for (const t of fo.trees) { t.start = x; x += t.w; setTree(t); }
    }
    /** Jeder Baum (bei Personen: jede Person) strebt als Block zum Schwerpunkt der Partner seiner Mitglieder. */
    const relax = fo => {
      if (!fo.trees.length) return;
      const want = fo.trees.map((t, i) => {
        const d = t.members.map(n => { const m = mean(partners[n.type](n.entry).map(cxOf), null); return m === null ? null : m - n.cx; }).filter(x => x !== null);
        return { t, i, x: t.start + t.w / 2 + (d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0), w: t.w };
      });
      want.sort((a, b) => a.x - b.x || a.i - b.i);
      removeOverlap(want, 0).forEach((x, j) => { want[j].t.start = x - want[j].w / 2; setTree(want[j].t); });
    };
    for (let it = 0; it < 8; it++) { relax(personForest); relax(postForest); relax(roleForest); }

    /* ---------------- Regel-Karten (Platz folgt nach den Bereichen) ---------------- */
    const rules = [];
    if (show.rule) {
      for (const e of [...M.list('Rights'), ...M.list('Responsibilities')]) {
        const items = (Array.isArray(e.obj.elements) ? e.obj.elements : []).map(refText);
        const shown = items.length > L.ruleMaxLines ? items.slice(0, L.ruleMaxLines - 1) : items;
        const more = items.length - shown.length;
        const ls = shown.map(it => ({ text: wrap(it.text, it.all ? F.ruleAll : F.rule, L.ruleW - 2 * L.rulePad - 4, 1)[0], ok: it.ok, ext: it.ext, all: it.all }));
        if (more) ls.push({ text: `+ ${more} weitere`, ok: true, more: true });
        if (!ls.length) ls.push({ text: '(keine Elemente)', ok: false });
        rules.push(add({ key: e.key, type: 'rule', entry: e, kind: e.coll === 'Rights' ? 'right' : 'resp', w: L.ruleW, h: 2 * L.rulePad + L.ruleHead + ls.length * L.ruleLine, items: ls, x: 0, y: 0, cx: 0 }));
      }
    }

    /* ---------------- Bereiche 1–4 übereinander, x normalisieren ---------------- */
    const icons = [...posts, ...roles, ...persons];
    icons.forEach(n => { n.x = n.cx - n.w / 2; });
    const block = nodes.filter(n => n.type !== 'rule');
    const minX0 = block.length ? Math.min(0, ...block.map(n => n.x)) : 0;
    block.forEach(n => { n.x += L.margin - minX0; if (n.cx !== undefined) n.cx = n.x + n.w / 2; });
    const maxX = Math.max(L.margin + 400, ...block.map(n => n.x + n.w));

    let y = L.margin;
    for (const b of BANDS) {
      if (!show[b.band]) continue;
      const band = { band: b.band, label: b.label, x: L.margin, labelY: y, w: maxX - L.margin };
      y += L.bandLabel;
      if (b.band === 'ou') {
        if (ouBox) ouBox.nodes.forEach(n => { n.y += y; });
        band.y = y; band.h = ouBox && ouBox.nodes.length ? ouBox.h : 30;
        band.empty = !(ouBox && ouBox.nodes.length);
      } else {
        const list = { post: posts, role: roles, person: persons }[b.band];
        const top = y + 8;
        const rowH = (list.length ? Math.max(...list.map(n => n.h)) : 30) + L.treeRowGap;
        list.forEach(n => { n.y = top + (n.depth || 0) * rowH; });
        band.y = y; band.h = 8 + (list.length ? Math.max(...list.map(n => n.y + n.h)) - top : 30);
        band.empty = !list.length;
      }
      y = band.y + band.h + L.bandGap;
      bands.push(band);
    }
    const blockTop = L.margin;
    const blockBottom = bands.length ? bands[bands.length - 1].y + bands[bands.length - 1].h : L.margin;

    /* ---------------- Regeln: Verantwortlichkeiten links, Rechte rechts vom Block, je als Raster ---------------- */
    // Raster n×m: so viele Zeilen, wie in die Höhe des Blocks passen; daraus die Spaltenzahl, dann die Zeilen
    // ausgeglichen. Reihenfolge nach der mittleren Höhe der verbundenen Elemente (zeilenweise), damit die Linien
    // möglichst waagrecht und kurz bleiben. Das Raster steht senkrecht beim Schwerpunkt, innerhalb des Blocks.
    const groups = [];

    /* ---------------- Quellen: Spalte rechts neben dem Block, oben ---------------- */
    // Eine Karte je sourceElement (Verweis-Text). Raster wie bei den Regeln, aber oben bündig auf Höhe der
    // Org-Einheiten; Reihenfolge nach der mittleren Höhe der verweisenden Elemente.
    const sources = [];
    let srcBottom = null;
    if (show.src) {
      const bySrc = new Map();
      const elY = n => n.type === 'rule' ? null : n.type === 'ou' ? n.y + n.h / 2 : n.y + L.iconH / 2;   // Regeln: noch ohne Platz
      for (const n of nodes) {
        if (n.type === 'src') continue;
        for (const r of srcRefsOf(n.entry.obj)) {
          const ref = r && typeof r === 'object' ? r.sourceElement : null;
          if (typeof ref !== 'string' || !ref) continue;
          if (!bySrc.has(ref)) bySrc.set(ref, { ref, links: [], i: bySrc.size });
          bySrc.get(ref).links.push({ node: n, type: r.derivationType || '' });
        }
      }
      const items = [...bySrc.values()].map(it => {
        const info = srcInfo(it.ref);
        const ls = wrap(info.name, F.name, L.srcW - 2 * L.srcPad - 4, L.srcMaxLines);
        const n = add({ key: 'src:' + it.ref, type: 'src', kind: 'src', ref: it.ref, info, links: it.links, lines: ls,
          w: L.srcW, h: 2 * L.srcPad + L.srcHead + ls.length * L.srcLine + (info.sub ? L.srcLine : 0), x: 0, y: 0, cx: 0 });
        sources.push(n);
        return { n, i: it.i, y: mean(it.links.map(l => elY(l.node)), null) };
      });
      if (items.length) {
        const cardH = Math.max(...items.map(it => it.n.h));
        const ouBand = bands.find(b => b.band === 'ou');
        const top = blockTop;
        // Höhe: die der Org-Einheiten (mindestens drei Karten), mehr Quellen → weitere Spalten
        const avail = Math.max(ouBand ? ouBand.y + ouBand.h - top : 0, 3 * (cardH + L.srcGap));
        let rows = Math.max(1, Math.floor((avail - L.ruleSubLabel + L.srcGap) / (cardH + L.srcGap)));
        const cols = Math.ceil(items.length / rows);
        rows = Math.ceil(items.length / cols);
        items.forEach(it => { if (it.y === null) it.y = blockBottom; });
        items.sort((p, q) => p.y - q.y || p.i - q.i);
        const rowH = [];
        items.forEach((it, k) => { const r = Math.floor(k / cols); rowH[r] = Math.max(rowH[r] || 0, it.n.h); });
        const gridH = L.ruleSubLabel + rowH.reduce((a, b) => a + b, 0) + L.srcGap * (rows - 1);
        const gridW = cols * L.srcW + (cols - 1) * L.srcGap;
        const x0 = maxX + L.ruleSideGap;
        let yy = top + L.ruleSubLabel;
        for (let r = 0; r < rows; r++) {
          items.slice(r * cols, (r + 1) * cols).forEach((it, c) => {
            it.n.x = x0 + c * (L.srcW + L.srcGap); it.n.cx = it.n.x + L.srcW / 2; it.n.y = yy;
          });
          yy += rowH[r] + L.srcGap;
        }
        groups.push({ kind: 'src', x: x0, y: top, w: gridW, h: gridH, rows, cols,
          label: 'Quellen (' + items.length + ')' + (cols > 1 ? `  ${rows}×${cols}` : '') + (OE.ext.loaded() ? '' : '  – Namen nach „Ordner wählen …“') });
        srcBottom = top + gridH;
      }
    }

    if (rules.length) {
      const cyOf = e => { const n = byKey.get(e.key); return n && n.type !== 'rule' ? (n.type === 'ou' ? n.y + n.h / 2 : n.y + L.iconH / 2) : null; };
      const blockH = Math.max(blockBottom - blockTop, 3 * (Math.max(...rules.map(n => n.h)) + L.ruleGap));
      let leftEdge = L.margin - L.ruleSideGap, rightEdge = maxX + L.ruleSideGap;
      for (const kind of ['resp', 'right']) {
        const list = rules.filter(n => n.kind === kind).map((n, i) => {
          const rel = n.entry.rel.map(cyOf).filter(v => v !== null);
          const tg = n.entry.targets.map(cyOf).filter(v => v !== null);
          return { n, i, y: mean(rel.length ? rel.concat(rel, tg) : tg, null) };
        });
        if (!list.length) continue;
        const cardH = Math.max(...list.map(it => it.n.h));
        let rows = Math.max(1, Math.floor((blockH - L.ruleSubLabel + L.ruleGap) / (cardH + L.ruleGap)));
        const cols = Math.ceil(list.length / rows);
        rows = Math.ceil(list.length / cols);
        const known = list.filter(it => it.y !== null);
        const avg = known.length ? known.reduce((s2, it) => s2 + it.y, 0) / known.length : (blockTop + blockBottom) / 2;
        list.forEach(it => { if (it.y === null) it.y = avg; });
        list.sort((p, q) => p.y - q.y || p.i - q.i);
        // Zeilenhöhen
        const rowH = [];
        list.forEach((it, k) => { const r = Math.floor(k / cols); rowH[r] = Math.max(rowH[r] || 0, it.n.h); });
        const gridH = L.ruleSubLabel + rowH.reduce((s2, h) => s2 + h, 0) + L.ruleGap * (rows - 1);
        const gridW = cols * L.ruleW + (cols - 1) * L.ruleGap;
        let top = avg - gridH / 2;
        top = Math.max(blockTop, Math.min(top, Math.max(blockTop, blockBottom - gridH)));
        // Rechte stehen in derselben Spalte wie die Quellen, darunter
        if (kind === 'right' && srcBottom !== null) top = Math.max(top, srcBottom + L.srcColGap);
        const x0 = kind === 'resp' ? leftEdge - gridW : rightEdge;
        let yy = top + L.ruleSubLabel;
        for (let r = 0; r < rows; r++) {
          const row = list.slice(r * cols, (r + 1) * cols);
          // zum Block hin: die erste Karte der Zeile steht dem Block am nächsten
          row.forEach((it, c) => {
            const col = kind === 'resp' ? cols - 1 - c : c;
            it.n.x = x0 + col * (L.ruleW + L.ruleGap); it.n.cx = it.n.x + L.ruleW / 2; it.n.y = yy;
          });
          yy += rowH[r] + L.ruleGap;
        }
        groups.push({ kind, x: x0, y: top, w: gridW, h: gridH, rows, cols,
          label: (kind === 'right' ? 'Rechte' : 'Verantwortlichkeiten') + ' (' + list.length + ')' + (cols > 1 ? `  ${rows}×${cols}` : '') });
      }
    }

    // alles nach rechts schieben, falls links Verantwortlichkeiten stehen
    const minX = Math.min(L.margin, ...nodes.map(n => n.x));
    const dx = L.margin - minX;
    if (dx) {
      nodes.forEach(n => { n.x += dx; if (n.cx !== undefined) n.cx += dx; });
      bands.forEach(b => { b.x += dx; });
      groups.forEach(g => { g.x += dx; });
    }
    const right = Math.max(maxX + dx, ...nodes.map(n => n.x + n.w));
    const bottom = Math.max(blockBottom, ...groups.map(g => g.y + g.h), L.margin + 100);

    /* ---------------- Kanten ---------------- */
    for (const t of ouTree) edges.push({ type: 'tree', fromKey: t.from, toKey: t.to, d: t.pts() });
    const has = e => byKey.has(e.key);
    const V = []; // vertikale Kanten zwischen Bereichen: { up: Knoten oben, lo: Knoten unten, type, fromKey, toKey }
    if (lines.fills) for (const n of persons) n.entry.posts.filter(has).forEach(p => V.push({ type: 'fills', lo: n, up: byKey.get(p.key) }));
    if (lines.works) for (const n of persons) n.entry.units.filter(has).forEach(u => V.push({ type: 'works', lo: n, up: byKey.get(u.key) }));
    if (lines.roles) {
      for (const n of persons) n.entry.roles.filter(has).forEach(r => V.push({ type: 'hasrole', lo: n, up: byKey.get(r.key) }));
      for (const n of posts) n.entry.roles.filter(has).forEach(r => V.push({ type: 'hasrole', up: n, lo: byKey.get(r.key) }));
    }
    routeVertical(V);
    const S = []; // seitliche Kanten Regel-Karte ↔ Element im Block
    for (const n of rules) {
      n.entry.rel.filter(has).forEach(x => S.push({ type: n.kind, rule: n, el: byKey.get(x.key) }));
      if (lines.targets) n.entry.targets.filter(has).forEach(x => { const t = byKey.get(x.key); if (t.type !== 'rule') S.push({ type: 'target', rule: n, el: t }); });
    }
    for (const n of sources) n.links.forEach(l => S.push({ type: 'src', rule: n, el: l.node, label: l.type }));
    routeSide(S);
    S.forEach(v => edges.push({ type: v.type, fromKey: v.rule.key, toKey: v.el.key, d: v.d, label: v.label, lx: v.lx, ly: v.ly }));
    V.forEach(v => edges.push({ type: v.type, fromKey: v.lo.key, toKey: v.up.key, d: v.d }));
    // Hierarchien innerhalb einer Reihe: Baumkanten rechtwinklig, weitere Beziehungen (2. Vater, Zyklus) als Kurve
    if (lines.reports) for (const n of posts) if (n.entry.reportsTo && has(n.entry.reportsTo)) edges.push(inner('reports', byKey.get(n.entry.reportsTo.key), n));
    if (lines.roles) for (const n of roles) n.entry.roles.filter(has).forEach(r => edges.push(inner('rolerole', n, byKey.get(r.key))));

    return { nodes, byKey, edges, bands, groups, bounds: { x: 0, y: 0, w: right + L.margin, h: bottom + L.margin } };

    /** Name und Zusatz einer Quelle: über den Ordner aufgelöst, sonst der Verweis */
    function srcInfo(ref) {
      const t = M.resolve(ref);
      if (t) return { name: M.short(t), sub: OE.config.collections[t.coll].single, ok: true, local: true };
      if (M.parseListRef(ref)) return { name: ref, sub: '⚠ ganze Liste nicht erlaubt', ok: false };
      const r = M.parseRef(ref);
      if (r && r.local) return { name: ref, sub: 'nicht auflösbar', ok: false };
      const x = OE.ext.resolve(ref);
      if (x.status === 'ok') return { name: x.name, sub: (x.type || '') + ' · ' + x.file, ok: true, ext: x };
      const short = ref.replace(/\.json(?=#|$)/, '').replace('#/', ' › ');
      if (x.status === 'unscanned') return { name: short, sub: '↗ Ordner nicht gelesen', ok: true };
      return { name: short, sub: x.status === 'nofile' ? '⚠ Datei nicht im Ordner' : '⚠ Element fehlt', ok: false };
    }

    /** Text eines Ziel-Elements einer Regel: lokal → Typ: Name, extern → über den Ordner aufgelöst */
    function refText(ref) {
      if (typeof ref !== 'string') return { text: String(ref), ok: false };
      const t = M.resolve(ref);
      if (t) return { text: `${OE.config.collections[t.coll].single}: ${M.short(t)}`, ok: true };
      const l = OE.ext.listInfo(ref);
      if (l) {
        const ok = l.status === 'ok' || l.status === 'unscanned';
        return { text: (ok ? '' : '⚠ ') + l.text + (l.local ? '' : ' · ' + l.file), ok, ext: !l.local, all: true };
      }
      const r = M.parseRef(ref);
      if (r && r.local) return { text: '⚠ ' + ref, ok: false };
      const x = OE.ext.resolve(ref);
      if (x.status === 'ok') return { text: `${x.type}: ${x.name}`, ok: true, ext: true };
      const short = ref.replace(/\.json(?=#|$)/, '').replace('#/', ' › ');
      return { text: (x.status === 'unscanned' ? '↗ ' : '⚠ ') + short, ok: x.status === 'unscanned', ext: true };
    }
  }

  /**
   * Überlappungen auflösen: want = [{x: gewünschte Mitte, w: Breite}] sortiert; Abstand gap. Minimiert die Summe der
   * quadrierten Verschiebungen bei gleicher Reihenfolge (benachbarte Blöcke werden zusammengelegt und gemittelt).
   * Liefert die neuen Mitten.
   */
  function removeOverlap(want, gap) {
    const blocks = [];
    want.forEach(it => {
      let b = { items: [it], off: [it.w / 2], W: it.w };      // off = Mitte relativ zum Blockanfang
      b.start = it.x - it.w / 2;
      while (blocks.length) {
        const p = blocks[blocks.length - 1];
        if (p.start + p.W + gap <= b.start) break;
        const shift = p.W + gap;
        const items = p.items.concat(b.items), off = p.off.concat(b.off.map(o => o + shift));
        b = { items, off, W: p.W + gap + b.W };
        b.start = items.reduce((s, x, k) => s + x.x - off[k], 0) / items.length;
        blocks.pop();
      }
      blocks.push(b);
    });
    const out = [];
    for (const b of blocks) b.off.forEach(o => out.push(b.start + o));
    return out;
  }

  /**
   * Wald über einer Symbolreihe: parentsOf(entry) → mögliche Väter. Wurzeln = ohne (sichtbaren) Vater; Rest
   * (nur Zyklen) ab dem ersten Element in Dateireihenfolge. Jedes Symbol erhält depth und rel (Mitte in Zellen).
   */
  function forest(list, parentsOf) {
    const byEntry = new Map(list.map(n => [n.entry, n]));
    const kids = new Map(list.map(n => [n, []]));
    for (const n of list) for (const p of parentsOf(n.entry)) { const pn = byEntry.get(p); if (pn && pn !== n) kids.get(pn).push(n); }
    const hasParent = new Set([].concat(...[...kids.values()]));
    const seen = new Set(), trees = [];
    const grow = root => {
      const members = [];
      const visit = (n, d) => { seen.add(n); n.depth = d; n.tkids = []; members.push(n); for (const c of kids.get(n)) if (!seen.has(c)) { n.tkids.push(c); visit(c, d + 1); } };
      visit(root, 0);
      const place = (n, left) => {
        if (!n.tkids.length) { n.rel = left + 0.5; return 1; }
        let w = 0;
        for (const c of n.tkids) w += place(c, left + w);
        n.rel = (n.tkids[0].rel + n.tkids[n.tkids.length - 1].rel) / 2;
        return w;
      };
      const cells = place(root, 0);
      trees.push({ root, members, w: cells * L.iconCell, start: 0 });
    };
    list.filter(n => !hasParent.has(n)).forEach(grow);
    list.forEach(n => { if (!seen.has(n)) grow(n); });
    return { trees, width: trees.reduce((s, t) => s + t.w, 0) };
  }
  function setTree(t) { t.members.forEach(n => { n.cx = t.start + n.rel * L.iconCell; }); }

  /**
   * Kante innerhalb einer Reihe von Vater (oben) zu Kind: Baumkante rechtwinklig (unter dem Namen des Vaters →
   * Oberkante des Kindes); sonst (zweiter Vater, Zyklus) als gestrichelte Kurve.
   */
  function inner(type, parent, child) {
    const px = parent.x + parent.w / 2, py = parent.y + parent.h + 2;
    const cx = child.x + child.w / 2, cy = child.y - 2;
    if (child.depth === parent.depth + 1 && parent.tkids && parent.tkids.includes(child)) {
      const mid = py + (cy - py) / 2;
      return { type, fromKey: child.key, toKey: parent.key, d: `M${px},${py} V${mid} H${cx} V${cy}` };
    }
    const k = Math.max(40, Math.abs(cy - py) * 0.5);
    return { type: type + ' d-edge-x', fromKey: child.key, toKey: parent.key, d: `M${px},${py} C${px},${py + k} ${cx},${cy - k} ${cx},${cy}` };
  }

  /** Senkrechte Verbindungen: unten am oberen Knoten → oben am unteren Knoten; Ankerpunkte je Seite verteilt. */
  function routeVertical(V) {
    const side = new Map(); // node+side -> [{v, other}]
    const push = (n, s, v, other) => { const k = n.key + '|' + s; if (!side.has(k)) side.set(k, { n, s, list: [] }); side.get(k).list.push({ v, other }); };
    V.forEach(v => { push(v.up, 'b', v, v.lo); push(v.lo, 't', v, v.up); });
    for (const { n, s, list } of side.values()) {
      list.sort((a, b) => (a.other.x + a.other.w / 2) - (b.other.x + b.other.w / 2));
      const span = n.type === 'ou' || n.type === 'rule' ? n.w * 0.8 : 36;
      const step = list.length > 1 ? Math.min(12, span / (list.length - 1)) : 0;
      const cx = n.x + n.w / 2;
      const iconTop = n.type === 'post' || n.type === 'role' || n.type === 'person';
      list.forEach((it, i) => {
        const x = cx + (i - (list.length - 1) / 2) * step;
        // oben an Symbolen: Oberkante des Symbols; unten: unter dem Namen
        const y = s === 'b' ? n.y + n.h + 2 : n.y - (iconTop ? 2 : 0);
        if (s === 'b') it.v.p1 = { x, y }; else it.v.p2 = { x, y };
      });
    }
    V.forEach(v => {
      const { p1, p2 } = v;
      const k = Math.max(26, Math.abs(p2.y - p1.y) * 0.42);
      v.d = `M${p1.x},${p1.y} C${p1.x},${p1.y + k} ${p2.x},${p2.y - k} ${p2.x},${p2.y}`;
    });
  }

  /**
   * Seitliche Verbindungen der Regel-Karten: Rechte (rechts vom Block) docken links an der Karte an, Verantwortlichkeiten
   * (links vom Block) rechts. Am Element: die der Karte zugewandte Seite des Symbols bzw. der Org-Einheit.
   * Ankerpunkte je Kartenseite nach Höhe des Gegenübers verteilt.
   */
  function routeSide(S) {
    const byRule = new Map();
    S.forEach(v => { if (!byRule.has(v.rule)) byRule.set(v.rule, []); byRule.get(v.rule).push(v); });
    const anchor = (n, toRight) => {
      if (n.type === 'ou' || n.type === 'rule' || n.type === 'src') return { x: toRight ? n.x + n.w : n.x, y: n.y + n.h / 2 };
      return { x: n.x + n.w / 2 + (toRight ? 1 : -1) * L.iconSide, y: n.y + L.iconH / 2 };
    };
    for (const [r, list] of byRule) {
      const leftSide = r.kind === 'right' || r.kind === 'src';   // Karte steht rechts vom Block → Anker links an der Karte
      list.forEach(v => { v.p2 = anchor(v.el, leftSide); });
      list.sort((a, b) => a.p2.y - b.p2.y);
      const span = Math.max(0, r.h - 16), step = list.length > 1 ? Math.min(10, span / (list.length - 1)) : 0;
      list.forEach((v, i) => {
        const p1 = { x: leftSide ? r.x : r.x + r.w, y: r.y + r.h / 2 + (i - (list.length - 1) / 2) * step };
        const k = Math.max(30, Math.abs(p1.x - v.p2.x) * 0.4) * (leftSide ? -1 : 1);
        v.d = `M${p1.x},${p1.y} C${p1.x + k},${p1.y} ${v.p2.x - k},${v.p2.y} ${v.p2.x},${v.p2.y}`;
        // Beschriftung (derivationType) kurz vor der Karte, damit sie der richtigen Linie zuzuordnen ist
        if (v.label) { const t = 0.2, u = 1 - t;
          v.lx = u * u * u * p1.x + 3 * u * u * t * (p1.x + k) + 3 * u * t * t * (v.p2.x - k) + t * t * t * v.p2.x;
          v.ly = u * u * u * p1.y + 3 * u * u * t * p1.y + 3 * u * t * t * v.p2.y + t * t * t * v.p2.y; }
      });
    }
  }

  return { build, removeOverlap, BANDS, srcRefsOf };
})();
