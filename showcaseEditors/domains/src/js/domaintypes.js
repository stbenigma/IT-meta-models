/*
 * domaintypes.js – Domänentypen und ihre Eigenschaften, gelesen aus dem eingebetteten Domain-schema.json.
 *
 * Das Schema beschreibt jeden Typ als $defs/<X>Domain mit properties.domainType.const = "<Typ>" (oneOf-Zweig).
 * Daraus entstehen hier:
 *   DE.types.list                 ['Numeric', 'Text', …] in Schema-Reihenfolge
 *   DE.types.fields(type)         [{ prop, schema, required, kind }] – typspezifische Eigenschaften (ohne domainType)
 *   DE.types.allSpecific          Set aller typspezifischen Eigenschaften (für „passt nicht zum Typ“)
 *   DE.types.common               Eigenschaften jeder Domäne (aus dem allOf-Teil des Schemas, ohne Typ-Platzhalter)
 *   DE.types.summary(e)           Kurzbeschreibung für das Diagramm („0 Nachkommastellen · ≥ 0“)
 *
 * kind: 'enum' | 'integer' | 'number' | 'string' | 'date' | 'unit' | 'values' | 'ref' | 'json'
 */
window.DE = window.DE || {};

DE.types = (function () {
  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', 'derivations', 'additionalProps'];
  let cache = null;

  function load() {
    if (cache) return cache;
    const S = (DE.schemas || {})[DE.config.domainSchema] || {};
    const defs = S.$defs || {};
    const byType = new Map();
    const one = ((S.allOf || []).find(x => x.oneOf) || {}).oneOf || [];
    for (const br of one) {
      const name = String(br.$ref || '').split('/').pop();
      const def = defs[name];
      if (!def || !def.properties || !def.properties.domainType) continue;
      const type = def.properties.domainType.const;
      const req = new Set(def.required || []);
      const fields = Object.entries(def.properties).filter(([p]) => p !== 'domainType').map(([prop, sch]) => ({
        prop, schema: sch, required: req.has(prop), kind: kindOf(prop, sch), metaClash: META.includes(prop)
      }));
      byType.set(type, { type, def: name, description: def.description || '', fields });
    }
    const common = [];
    for (const part of S.allOf || []) if (part.properties) for (const [p, sch] of Object.entries(part.properties))
      if (Object.keys(sch).length) common.push(p);   // leere {} sind nur Platzhalter für unevaluatedProperties
    const allSpecific = new Set();
    for (const t of byType.values()) for (const f of t.fields) allSpecific.add(f.prop);
    cache = { byType, common, allSpecific };
    return cache;
  }

  function kindOf(prop, sch) {
    if (prop === 'values') return 'values';
    if (prop === 'unit') return 'unit';
    if (prop === 'key') return 'ref';
    if (Array.isArray(sch.enum)) return 'enum';
    if (sch.type === 'integer') return 'integer';
    if (sch.type === 'number') return 'number';
    if (sch.type === 'string' && Array.isArray(sch.anyOf) && sch.anyOf.some(a => /date/.test(a.format || ''))) return 'date';
    if (sch.type === 'string') return 'string';
    return 'json';
  }

  const list = () => [...load().byType.keys()];
  const info = type => load().byType.get(type) || null;
  const fields = type => (info(type) || { fields: [] }).fields;

  /** Eigenschaften, die beim Wechsel von old auf neu wegfallen müssten (im neuen Typ nicht erlaubt) */
  function dropOnChange(obj, newType) {
    const keep = new Set(fields(newType).map(f => f.prop));
    return Object.keys(obj).filter(k => load().allSpecific.has(k) && !keep.has(k) && !META.includes(k));
  }
  /** Pflicht-Eigenschaften des Typs mit Startwert (Default aus dem Schema, sonst config.requiredStart) */
  function requiredStart(type) {
    const out = {};
    for (const f of fields(type)) if (f.required) {
      const v = f.schema.default !== undefined ? f.schema.default : DE.config.requiredStart[f.prop];
      if (v !== undefined) out[f.prop] = v;
    }
    return out;
  }

  /** Kurzbeschreibung der Einschränkungen (eigene Werte; geerbte in Klammern nicht – das zeigt der Tooltip) */
  function summary(e) {
    const o = e.obj, t = o.domainType, out = [];
    const has = p => o[p] !== undefined && o[p] !== null && o[p] !== '';
    const range = (min, max, fmt) => {
      if (has(min) && has(max)) out.push(`${fmt(o[min])} … ${fmt(o[max])}`);
      else if (has(min)) out.push(`≥ ${fmt(o[min])}`);
      else if (has(max)) out.push(`≤ ${fmt(o[max])}`);
    };
    const id = v => String(v);
    if (t === 'Numeric') {
      if (has('totalDigits')) out.push(has('fractDigits') ? `(${o.totalDigits},${o.fractDigits})` : `${o.totalDigits} Stellen`);
      else if (has('fractDigits')) out.push(o.fractDigits === 0 ? 'ganzzahlig' : `${o.fractDigits} NK`);
      if (has('floatPrecision')) out.push(o.floatPrecision);
      range('minValue', 'maxValue', id);
      if (has('unit')) out.push(typeof o.unit === 'string' ? o.unit : (o.unit && o.unit.symbol) || 'Einheit');
    } else if (t === 'Text') {
      if (has('minLength') && has('maxLength')) out.push(`${o.minLength}…${o.maxLength} Z.`);
      else if (has('maxLength')) out.push(`≤ ${o.maxLength} Z.`);
      else if (has('minLength')) out.push(`≥ ${o.minLength} Z.`);
      if (has('syntaxRule')) out.push('Muster');
    } else if (t === 'Datetime') {
      if (has('granularity')) out.push(o.granularity);
      if (has('timezone')) out.push(o.timezone);
      range('minDate', 'maxDate', id);
    } else if (t === 'LOV') out.push(`${Array.isArray(o.values) ? o.values.length : 0} Werte`);
    else if (t === 'Binary') { if (has('contentType')) out.push(o.contentType); if (has('binaryFileType')) out.push(o.binaryFileType); }
    else if (t === 'Document') { if (has('format')) out.push(o.format); }
    else if (t === 'Group') out.push(`${(e.parts || []).length} Teile`);
    return out.join(' · ');
  }

  return { load, list, info, fields, dropOnChange, requiredStart, summary, META,
    get common() { return load().common; }, get allSpecific() { return load().allSpecific; } };
})();
