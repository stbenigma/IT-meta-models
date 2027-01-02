/*
 * util.js – kleine, fachneutrale Hilfsfunktionen (DOM, SVG, Text messen, Vergleich).
 */
window.FY = window.FY || {};

FY.util = (function () {
  const SVGNS = 'http://www.w3.org/2000/svg';

  /** HTML-Element erzeugen: h('div', {class:'x', onclick: fn}, kind1, 'text', ...) */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    applyAttrs(el, attrs);
    append(el, children);
    return el;
  }

  /** SVG-Element erzeugen, gleiche Signatur wie h(). */
  function s(tag, attrs, ...children) {
    const el = document.createElementNS(SVGNS, tag);
    applyAttrs(el, attrs);
    append(el, children);
    return el;
  }

  function applyAttrs(el, attrs) {
    if (!attrs) return;
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' && 'value' in el) el.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }

  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c === undefined || c === null || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

  function deepEqual(a, b) {
    if (a === b) return true;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }

  function debounce(fn, ms) {
    let t = null;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  /* ---- Text messen und umbrechen (für das SVG-Diagramm) ---- */
  const ctx = document.createElement('canvas').getContext('2d');
  function textWidth(text, font) { ctx.font = font; return ctx.measureText(text).width; }

  /** Bricht Text an Leerzeichen um; harte Kürzung mit … nach maxLines. */
  function wrap(text, font, maxWidth, maxLines) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? cur + ' ' + w : w;
      if (textWidth(next, font) <= maxWidth || !cur) cur = next;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    // einzelne überlange Wörter kürzen
    for (let i = 0; i < lines.length; i++) lines[i] = ellipsize(lines[i], font, maxWidth);
    if (lines.length > maxLines) {
      const cut = lines.slice(0, maxLines);
      cut[maxLines - 1] = ellipsize(cut[maxLines - 1] + ' …', font, maxWidth, true);
      return cut;
    }
    return lines.length ? lines : [''];
  }

  function ellipsize(t, font, maxWidth, force) {
    if (!force && textWidth(t, font) <= maxWidth) return t;
    let s = t.replace(/\s*…$/, '');
    while (s.length > 1 && textWidth(s + '…', font) > maxWidth) s = s.slice(0, -1);
    return s + '…';
  }

  function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  return { h, s, clear, clone, deepEqual, debounce, textWidth, wrap, isPlainObject };
})();
