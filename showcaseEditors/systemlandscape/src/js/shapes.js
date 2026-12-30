/*
 * shapes.js – Aussehen: Formen der Systemtypen und der Kategorien, Eckmarkierungen (Icons), Linienenden.
 *
 *   SL.shapes.type(t)                  Darstellung eines systemType (config.types, sonst typeFallback)
 *   SL.shapes.line(kind)               Darstellung einer Linienart (config.lines, sonst lineFallback)
 *   SL.shapes.inset(shape)             Platz, den die Form am Rand braucht { l, r, t, b }
 *   SL.shapes.outline(shape, w, h, a)  SVG-Elemente der Form; a = { fill, stroke, sw, dash }
 *   SL.shapes.icon(t, x, y, color)     Eckmarkierung 14 × 14
 *   SL.shapes.end(kind, p, u, color)   Linienende am Punkt p, u zeigt vom Kasten weg entlang der Linie
 *   SL.shapes.sample(t) / .lineSample(kind)  kleine Vorschau (Legende, Seitenleiste)
 */
window.SL = window.SL || {};

SL.shapes = (function () {
  const { s } = FY.util;
  const cfg = SL.config;
  const type = t => cfg.types[t] || Object.assign({ label: t || '?', plural: t || '?' }, cfg.typeFallback);
  const line = k => cfg.lines[k] || Object.assign({ label: k, text: k }, cfg.lineFallback);

  const INSET = { rect: [0, 0, 0, 0], double: [4, 4, 4, 4], hexagon: [12, 12, 0, 0], cylinder: [0, 0, 9, 7], chamfer: [2, 2, 0, 0], cube: [0, 9, 9, 0], cat: [0, 0, 0, 0] };
  const inset = shape => { const [l, r, t, b] = INSET[shape] || INSET.rect; return { l, r, t, b }; };

  function outline(shape, w, h, a) {
    const base = { fill: a.fill, stroke: a.stroke, 'stroke-width': a.sw, 'stroke-dasharray': a.dash || null, 'stroke-linejoin': 'round', class: 'd-box' };
    const deco = Object.assign({}, base, { fill: 'none', class: null, 'pointer-events': 'none' });
    const path = d => s('path', Object.assign({ d }, base));
    switch (shape) {
      case 'cat': return [s('rect', Object.assign({ width: w, height: h, rx: cfg.diagram.catRx }, base))];
      case 'double': return [s('rect', Object.assign({ width: w, height: h }, base)), s('rect', Object.assign({}, deco, { x: 3.5, y: 3.5, width: w - 7, height: h - 7 }))];
      case 'hexagon': return [path(`M12,0H${w - 12}L${w},${h / 2}L${w - 12},${h}H12L0,${h / 2}Z`)];
      case 'chamfer': return [path(`M10,0H${w - 10}L${w},10V${h - 10}L${w - 10},${h}H10L0,${h - 10}V10Z`)];
      case 'cylinder': return [path(`M0,7A${w / 2},7 0 0 1 ${w},7V${h - 7}A${w / 2},7 0 0 1 0,${h - 7}Z`), s('path', Object.assign({}, deco, { d: `M0,7A${w / 2},7 0 0 0 ${w},7` }))];
      case 'cube': return [path(`M0,9L9,0H${w}V${h - 9}L${w - 9},${h}H0Z`), s('path', Object.assign({}, deco, { d: `M0,9H${w - 9}V${h}M${w - 9},9L${w},0` }))];
      default: return [s('rect', Object.assign({ width: w, height: h }, base))];
    }
  }

  /* Icons in einem Feld von 14 × 14 */
  const ICONS = {
    ApplicationGroup: 'M3.5,3.5V1.5H12.5V8.5H10.5M1.5,4.5H10.5V12.5H1.5ZM1.5,7H10.5',
    Application: 'M1.5,2.5H12.5V11.5H1.5ZM1.5,5.5H12.5M3.3,4H3.4M5.3,4H5.4',
    Module: 'M4,2H12.5V12H4ZM1.5,4H6V6.2H1.5ZM1.5,7.8H6V10H1.5Z',
    Interface: 'M1,7H6M9.5,3.5A3.5,3.5 0 1 0 9.5,10.5A3.5,3.5 0 1 0 9.5,3.5',
    Datastore: 'M2,3.2A5,2 0 0 1 12,3.2A5,2 0 0 1 2,3.2V10.8A5,2 0 0 0 12,10.8V3.2M2,7A5,2 0 0 0 12,7',
    Platform: 'M7,1.5L13,4.5L7,7.5L1,4.5ZM1,7L7,10L13,7M1,9.5L7,12.5L13,9.5',
    Host: 'M2,1.5H12V6H2ZM2,8H12V12.5H2ZM4,3.8H4.1M4,10.2H4.1M7.5,3.8H10M7.5,10.2H10'
  };
  const icon = (t, x, y, color) => s('g', { transform: `translate(${x},${y})`, class: 'd-icon', 'pointer-events': 'none' },
    ICONS[t] ? s('path', { d: ICONS[t], fill: 'none', stroke: color || cfg.diagram.colors.ink, 'stroke-width': 1.1, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })
      : s('text', { x: 7, y: 11, 'text-anchor': 'middle', class: 'd-qm' }, '?'));

  function end(kind, p, u, color) {
    const n = { x: -u.y, y: u.x };
    const at = (d, side) => `${p.x + u.x * d + n.x * side},${p.y + u.y * d + n.y * side}`;
    if (kind === 'filled') return s('path', { d: `M${at(0, 0)}L${at(9, 4.2)}L${at(9, -4.2)}Z`, fill: color, stroke: color, 'stroke-linejoin': 'round' });
    if (kind === 'hollow') return s('path', { d: `M${at(0, 0)}L${at(10, 5)}L${at(10, -5)}Z`, fill: '#fff', stroke: color, 'stroke-width': 1.2, 'stroke-linejoin': 'round' });
    if (kind === 'diamond') return s('path', { d: `M${at(0, 0)}L${at(6, 4)}L${at(12, 0)}L${at(6, -4)}Z`, fill: '#fff', stroke: color, 'stroke-width': 1.1, 'stroke-linejoin': 'round' });
    return s('path', { d: `M${at(8, 4.5)}L${at(0, 0)}L${at(8, -4.5)}`, fill: 'none', stroke: color, 'stroke-width': 1.3, 'stroke-linejoin': 'round' });
  }

  function sample(t) {
    const T = t === 'Category' ? { shape: 'cat', sw: 1, dash: null } : type(t);
    const col = t === 'Category' ? cfg.diagram.colors.cat : cfg.diagram.colors.ink;
    return s('svg', { viewBox: '-1 -1 50 28', class: 'lg-svg' }, outline(T.shape, 48, 26, { fill: '#fff', stroke: col, sw: T.sw, dash: T.dash }),
      t === 'Category' ? null : icon(t, 17 - inset(T.shape).r / 2, 6 + inset(T.shape).t / 3));
  }
  function lineSample(kind) {
    const l = line(kind);
    return s('svg', { viewBox: '0 0 50 14', class: 'lg-svg lg-line' }, s('path', { d: 'M2,7H46', stroke: l.color, 'stroke-width': 1.4, 'stroke-dasharray': l.dash, fill: 'none' }),
      end(l.end, { x: 48, y: 7 }, { x: -1, y: 0 }, l.color));
  }
  const iconSvg = t => s('svg', { viewBox: '0 0 14 14', class: 'ty-icon' }, icon(t, 0, 0));

  return { type, line, inset, outline, icon, end, sample, lineSample, iconSvg };
})();
