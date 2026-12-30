/*
 * viewport.js – Zeichenfläche mit Pan/Zoom, Einpassen, Zentrieren und Tooltip (für alle Showcase-Editoren).
 *
 *   const vp = FY.viewport.create(container, {
 *     zoomMin, zoomMax,
 *     onSelect(keyOrNull, ev),        Klick (ohne Ziehen) auf .d-node[data-key] bzw. .d-edge[data-from] oder ins Leere
 *     onHover(keyOrNull, ev),         Zeiger über einem Knoten
 *     tooltip(key) → [Node] | null    Inhalt des Tooltips
 *     hint: 'Text unten links'
 *   })
 *   vp.svg, vp.world (g mit Transformation), vp.tools (div für Werkzeugleiste)
 *   vp.fit(bounds), vp.centerOn(rect), vp.zoomBy(f), vp.zoomLabel(), vp.hideTip()
 *
 * Bedienung: Ziehen = verschieben, Mausrad = zoomen (um den Mauszeiger), Shift/Trackpad quer = seitlich schieben.
 */
window.FY = window.FY || {};

FY.viewport = (function () {
  function create(root, opts) {
    const { h, s } = FY.util;
    const o = Object.assign({ zoomMin: 0.1, zoomMax: 3 }, opts);
    const view = { x: 0, y: 0, k: 1 };
    let anim = null, zoomEl = null;
    const svg = s('svg', { class: 'canvas-svg' });
    const defs = s('defs');
    const world = s('g', { class: 'world' });
    svg.append(defs, world);
    const tools = h('div', { class: 'cv-tools' });
    const tip = h('div', { class: 'cv-tip' });
    root.append(svg, tools, tip, h('div', { class: 'cv-hint' }, o.hint || 'Ziehen: verschieben · Mausrad: zoomen · Klick: auswählen · Esc: Auswahl aufheben'));

    function apply() {
      world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
      if (zoomEl) zoomEl.textContent = Math.round(view.k * 100) + '%';
    }
    const clampK = k => Math.max(o.zoomMin, Math.min(o.zoomMax, k));
    function zoomBy(f, cx, cy) {
      const r = svg.getBoundingClientRect();
      if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
      const k = clampK(view.k * f);
      view.x = cx - (cx - view.x) * (k / view.k);
      view.y = cy - (cy - view.y) * (k / view.k);
      view.k = k;
      apply();
    }
    /** bounds {x,y,w,h}; topReserve: Platz für die Werkzeugleiste */
    function fit(b, topReserve) {
      const r = svg.getBoundingClientRect();
      if (!r.width || !b) return;
      const top = topReserve === undefined ? 92 : topReserve;
      const k = clampK(Math.min(1, Math.min((r.width - 20) / b.w, (r.height - top - 20) / b.h)));
      animateTo({ k, x: (r.width - b.w * k) / 2 - b.x * k, y: Math.max(top, (r.height - b.h * k) / 2 + top / 3) - b.y * k });
    }
    /** Rechteck {x,y,w,h} mittig zeigen; passt es nicht, wird herausgezoomt. */
    function centerOn(n) {
      if (!n) return;
      const r = svg.getBoundingClientRect();
      let k = view.k;
      const fitK = Math.min((r.width - 80) / n.w, (r.height - 140) / n.h);
      if (fitK < k) k = clampK(fitK);
      if (k < 0.6 && fitK >= 0.6) k = Math.min(1, fitK);
      animateTo({ k, x: r.width / 2 - (n.x + n.w / 2) * k, y: r.height / 2 + 30 - (n.y + n.h / 2) * k });
    }
    function animateTo(target) {
      cancelAnimationFrame(anim);
      const from = Object.assign({}, view);
      const t0 = performance.now();
      const tick = now => {
        const t = Math.min(1, (now - t0) / 260);
        const e = 1 - Math.pow(1 - t, 3);
        view.x = from.x + (target.x - from.x) * e;
        view.y = from.y + (target.y - from.y) * e;
        view.k = from.k + (target.k - from.k) * e;
        apply();
        if (t < 1) anim = requestAnimationFrame(tick);
      };
      anim = requestAnimationFrame(tick);
    }

    /* ---- Tooltip ---- */
    function showTip(key, ev) {
      if (!key || !o.tooltip) { tip.style.display = 'none'; delete tip.dataset.key; return; }
      const r = root.getBoundingClientRect();
      if (tip.dataset.key !== key) {
        const c = o.tooltip(key);
        if (!c || !c.length) { tip.style.display = 'none'; delete tip.dataset.key; return; }
        FY.util.clear(tip).append(...c);
        tip.dataset.key = key;
      }
      tip.style.display = 'block';
      const x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 16;
      tip.style.left = Math.max(4, Math.min(x, r.width - tip.offsetWidth - 8)) + 'px';
      tip.style.top = (y + tip.offsetHeight > r.height - 8 ? Math.max(4, ev.clientY - r.top - tip.offsetHeight - 10) : y) + 'px';
    }
    const hideTip = () => { tip.style.display = 'none'; delete tip.dataset.key; };

    /* ---- Zeiger ---- */
    let drag = null;
    svg.addEventListener('pointerdown', ev => {
      hideTip();
      if (ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, vx: view.x, vy: view.y, moved: false, id: ev.pointerId };
    });
    svg.addEventListener('pointermove', ev => {
      if (drag) {
        const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; svg.setPointerCapture(drag.id); svg.classList.add('panning'); }
        if (drag.moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; apply(); }
        return;
      }
      const node = ev.target.closest('.d-node');
      const key = node ? node.getAttribute('data-key') : null;
      if (o.onHover) o.onHover(key, ev);
      showTip(key, ev);
    });
    svg.addEventListener('pointerup', ev => {
      if (!drag) return;
      const wasDrag = drag.moved;
      drag = null;
      svg.classList.remove('panning');
      if (wasDrag || !o.onSelect) return;
      const node = ev.target.closest('.d-node');
      const edge = ev.target.closest('.d-edge');
      o.onSelect(node ? node.getAttribute('data-key') : edge ? edge.getAttribute('data-from') : null, ev);
    });
    svg.addEventListener('pointerleave', () => { if (o.onHover) o.onHover(null); hideTip(); });
    svg.addEventListener('wheel', ev => {
      ev.preventDefault();
      const r = svg.getBoundingClientRect();
      if (ev.ctrlKey || Math.abs(ev.deltaY) >= Math.abs(ev.deltaX)) {
        if (ev.shiftKey && !ev.ctrlKey) { view.x -= ev.deltaY; apply(); return; }
        zoomBy(Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)), ev.clientX - r.left, ev.clientY - r.top);
      } else { view.x -= ev.deltaX; apply(); }
    }, { passive: false });
    window.addEventListener('resize', apply);

    function zoomLabel() { zoomEl = h('span', { class: 'cv-zoom' }, Math.round(view.k * 100) + '%'); return zoomEl; }

    return { svg, defs, world, tools, tip, view, apply, zoomBy, fit, centerOn, zoomLabel, hideTip };
  }

  return { create };
})();
