/*
 * domaintypes.js – Domänentypen und ihre Eigenschaften, gelesen aus dem eingebetteten Domain-schema.json.
 *
 * Das Schema beschreibt jeden Typ als $defs/<X>Domain mit domainType.const = "<Typ>" (oneOf-Zweig). Die Eigenschaften
 * stehen direkt in properties oder in allOf-Teilen; bedingte Eigenschaften in if/then/else (z. B. Numeric: exact = true →
 * totalDigits/fractDigits, sonst floatPrecision). Bedingte Felder tragen cond = { prop, value, negate }.
 * Daraus entstehen hier:
 *   DE.types.list                 ['Numeric', 'Text', …] in Schema-Reihenfolge
 *   DE.types.fields(type)         [{ prop, schema, required, kind, cond }] – typspezifische Eigenschaften (ohne domainType)
 *   DE.types.active(f, e|obj)     gilt das Feld für die Domäne? (cond gegen eigenen, sonst geerbten Wert; fehlt beides,
 *                                 gilt wie im Schema der then-Zweig, d. h. "if" ist erfüllt)
 *   DE.types.dropOnSet(e, p, v)   Eigenschaften mit Wert, die nach o[p] = v nicht mehr gelten (Umschalten von exact)
 *   DE.types.condToWrite(e, p)    {prop, value}, wenn Feld p nur dank eines geerbten Bedingungswerts gilt: das Schema löst
 *                                 basedOn nicht auf, der Wert (z. B. exact: false) muss also in der Domäne selbst stehen
 *   DE.types.schemaActive(f, o)   gilt das Feld laut Schema (nur eigene Werte, ohne Vererbung)?
 *   DE.types.allSpecific          Set aller typspezifischen Eigenschaften (für „passt nicht zum Typ“)
 *   DE.types.common               Eigenschaften jeder Domäne (aus dem allOf-Teil des Schemas, ohne Typ-Platzhalter)
 *   DE.types.summary(e)           Kurzbeschreibung für das Diagramm („0 Nachkommastellen · ≥ 0“)
 *
 * kind: 'enum' | 'boolean' | 'integer' | 'number' | 'string' | 'date' | 'unit' | 'values' | 'ref' | 'json'
 */
window.DE = window.DE || {};

DE.types = (function () {
  const META = ['elementId', 'name', 'description', 'tags', 'notes', 'version', 'status', 'sourceRefs', 'additionalProps'];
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
      if (!def) continue;
      const { props, req } = collect(def);
      const dt = props.find(x => x.prop === 'domainType' && !x.cond);
      if (!dt || dt.schema.const === undefined) continue;
      const type = dt.schema.const;
      const seen = new Set();
      const fields = props.filter(x => x.prop !== 'domainType' && !seen.has(x.prop + '|' + JSON.stringify(x.cond || null)) && seen.add(x.prop + '|' + JSON.stringify(x.cond || null)))
        .map(({ prop, schema, cond }) => ({ prop, schema, cond, required: req.has(prop), kind: kindOf(prop, schema), metaClash: META.includes(prop) }));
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

  /** Eigenschaften eines Typs: properties, allOf (rekursiv), if/then/else (then/else-Teile mit Bedingung) */
  function collect(def, cond, out) {
    out = out || { props: [], req: new Set() };
    if (!def || typeof def !== 'object') return out;
    for (const [prop, schema] of Object.entries(def.properties || {})) out.props.push({ prop, schema, cond });
    if (!cond) for (const r of def.required || []) out.req.add(r);
    for (const part of def.allOf || []) collect(part, cond, out);
    if (def.if && (def.then || def.else)) {
      const ip = Object.entries(def.if.properties || {}).find(([, s]) => s && s.const !== undefined);
      if (ip) {
        if (def.then) collect(def.then, { prop: ip[0], value: ip[1].const, negate: false }, out);
        if (def.else) collect(def.else, { prop: ip[0], value: ip[1].const, negate: true }, out);
      }
    }
    return out;
  }

  /** Wert, der für die Bedingung zählt: eigener, sonst geerbter (basedOn); undefined = nicht gesetzt */
  function condValue(eOrObj, prop) {
    const obj = eOrObj && eOrObj.obj ? eOrObj.obj : eOrObj;
    if (obj && obj[prop] !== undefined) return obj[prop];
    if (eOrObj && eOrObj.obj && DE.model && DE.model.inherited) { const inh = DE.model.inherited(eOrObj, prop); if (inh) return inh.value; }
    return undefined;
  }
  /** Gilt das (evtl. bedingte) Feld? JSON-Schema-Semantik: fehlt der Wert, ist "if" erfüllt (then-Zweig). */
  function active(f, eOrObj, override) {
    if (!f.cond) return true;
    const v = override && f.cond.prop in override ? override[f.cond.prop] : condValue(eOrObj, f.cond.prop);
    const ifHolds = v === undefined || v === f.cond.value;
    return f.cond.negate ? !ifHolds : ifHolds;
  }

  /** Feld gilt laut Schema (nur eigene Werte der Domäne) */
  const schemaActive = (f, obj) => active(f, obj && obj.obj ? obj.obj : obj);
  function condToWrite(e, prop) {
    const obj = e.obj || e;
    for (const f of fields(obj.domainType)) {
      if (f.prop !== prop || !f.cond || obj[f.cond.prop] !== undefined) continue;
      if (active(f, e) && !schemaActive(f, obj)) return { prop: f.cond.prop, value: condValue(e, f.cond.prop) };
    }
    return null;
  }

  function kindOf(prop, sch) {
    if (prop === 'values') return 'values';
    if (prop === 'unit') return 'unit';
    if (prop === 'key') return 'ref';
    if (Array.isArray(sch.enum)) return 'enum';
    if (sch.type === 'boolean') return 'boolean';
    if (sch.type === 'integer') return 'integer';
    if (sch.type === 'number') return 'number';
    if (sch.type === 'string' && Array.isArray(sch.anyOf) && sch.anyOf.some(a => /date/.test(a.format || ''))) return 'date';
    if (sch.type === 'string') return 'string';
    return 'json';
  }

  const list = () => [...load().byType.keys()];
  const info = type => load().byType.get(type) || null;
  const fields = type => (info(type) || { fields: [] }).fields;

  /** Eigenschaften, die beim Wechsel von old auf neu wegfallen müssten (im neuen Typ nicht erlaubt bzw. nicht aktiv) */
  function dropOnChange(obj, newType) {
    const keep = new Set(fields(newType).filter(f => active(f, obj)).map(f => f.prop));
    return Object.keys(obj).filter(k => load().allSpecific.has(k) && !keep.has(k) && !META.includes(k));
  }
  /** Eigenschaften mit eigenem Wert, die nach o[prop] = value nicht mehr gelten (value undefined = entfernen) */
  function dropOnSet(e, prop, value) {
    const obj = e.obj || e, fs = fields(obj.domainType);
    const after = Object.assign({}, obj); if (value === undefined) delete after[prop]; else after[prop] = value;
    const ov = { [prop]: value !== undefined ? value : (e.obj && DE.model && DE.model.inherited ? (DE.model.inherited(e, prop) || {}).value : undefined) };
    const stillOk = p => fs.some(f => f.prop === p && active(f, e, ov));
    return fs.filter(f => f.cond && f.cond.prop === prop && obj[f.prop] !== undefined && !stillOk(f.prop)).map(f => f.prop)
      .filter((p, i, a) => a.indexOf(p) === i);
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

  return { load, list, info, fields, active, schemaActive, condToWrite, dropOnChange, dropOnSet, requiredStart, summary, META,
    get common() { return load().common; }, get allSpecific() { return load().allSpecific; } };
})();
