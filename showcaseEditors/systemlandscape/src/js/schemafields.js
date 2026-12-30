/*
 * schemafields.js – liest aus dem eingebetteten Schema, welche Eigenschaften ein Element haben darf.
 *
 *   SL.fields.system(type)     Map Eigenschaft → { schema, type, enum, description, examples, properties, required } für einen systemType
 *   SL.fields.flow() / category() / relation()
 *   SL.fields.refTargets(d)    erlaubte Listen eines Verweises (aus pattern)
 *   SL.fields.systemTypes()    enum von systemType
 *   SL.fields.relationTypes()  enum von SystemRelation.relationType
 *
 * Damit erscheinen neue Eigenschaften (z. B. Anbieter, Lebenszyklus) nach build.py im Formular und beim Wechsel des
 * systemType ist bekannt, was der neue Typ nicht kennt – ohne dass der Editor angepasst werden muss.
 */
window.SL = window.SL || {};

SL.fields = (function () {
  const ROOT = SL.config.rootSchema;
  const cache = new Map();
  let resolver = null;
  const deref = (node, base) => {
    let n = node, b = base;
    for (let i = 0; n && n.$ref && i < 20; i++) {
      resolver = resolver || FY.schemaValidator.create(Object.values(SL.schemas));
      const r = resolver.resolve(n.$ref, b);
      n = r.schema; b = r.baseId;
    }
    return { node: n, base: b };
  };

  /** Beschreibende Schlüsselwörter eines Teilschemas zusammentragen ($ref und allOf verfolgen) */
  function describe(schema, base) {
    const out = { schema, base, required: false };
    const take = (s, b, depth) => {
      if (!s || typeof s !== 'object' || depth > 8) return;
      for (const k of ['description', 'type', 'enum', 'examples', 'pattern', 'default']) if (s[k] !== undefined && out[k] === undefined) out[k] = s[k];
      if ('const' in s && out.enum === undefined) out.enum = [s.const];
      if (s.properties) out.properties = Object.assign(out.properties || {}, Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, { schema: v, base: b }])));
      if (s.pattern !== undefined) (out.patterns = out.patterns || []).push(s.pattern);
      if (s.items && out.items === undefined) out.items = { schema: s.items, base: b };
      if (s.$ref) { const r = deref({ $ref: s.$ref }, b); take(r.node, r.base, depth + 1); }
      (s.allOf || []).forEach(x => take(x, b, depth + 1));
    };
    take(schema, base, 0);
    return out;
  }

  /** Listen, auf die ein Verweis zeigen darf, aus den Mustern „#/Systems/“ bzw. „#/(DataObjects|Entities)“; leer = kein Verweis */
  const refTargets = d => [...new Set((d.patterns || []).flatMap(p => [...p.matchAll(/#\/\(?([A-Z][A-Za-z|]+)\)?/g)].flatMap(m => m[1].split('|'))))];

  const matches = (cond, type) => {
    const p = cond && cond.properties && cond.properties.systemType;
    return !!p && (p.const === type || (Array.isArray(p.enum) && p.enum.includes(type)));
  };

  function collect(schema, base, type) {
    const out = new Map(), required = new Set(), forbidden = new Set();
    const walk = (s, b) => {
      if (!s || typeof s !== 'object') return;
      if (s.$ref) { const r = deref(s, b); walk(r.node, r.base); }
      for (const [k, v] of Object.entries(s.properties || {})) if (v === false) forbidden.add(k); else if (!out.has(k)) out.set(k, describe(v, b));
      (s.required || []).forEach(k => required.add(k));
      (s.allOf || []).forEach(x => walk(x, b));
      for (const alt of [...(s.oneOf || []), ...(s.anyOf || [])]) { const r = deref(alt, b); if (type === undefined || matches(r.node, type)) walk(r.node, r.base); }
      if (s.if) { if (type !== undefined && matches(s.if, type)) walk(s.then, b); else if (s.else) walk(s.else, b); }
    };
    walk(schema, base);
    forbidden.forEach(k => out.delete(k));
    for (const [k, v] of out) v.required = required.has(k);
    return out;
  }
  const memo = (key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
  const def = name => SL.schemas[ROOT].$defs[name];
  const enumOf = (map, prop, fallback) => { const f = map.get(prop); return f && Array.isArray(f.enum) && f.enum.length ? f.enum : fallback; };

  const systemTypes = () => memo('types', () => {
    const p = (def('System').allOf || []).map(x => x.properties && x.properties.systemType).find(Boolean);
    return p && Array.isArray(p.enum) ? p.enum : Object.keys(SL.config.types);
  });
  return {
    describe, refTargets,
    system: type => memo('sys:' + type, () => collect(def('System'), ROOT, type)),
    flow: () => memo('flow', () => collect(def('DataFlow'), ROOT)),
    relation: () => memo('rel', () => collect(def('SystemRelation'), ROOT)),
    category: () => memo('cat', () => collect(SL.schemas['Category-schema.json'], 'Category-schema.json')),
    systemTypes,
    relationTypes: () => enumOf(SL.fields.relation(), 'relationType', ['runsOn', 'uses', 'replaces'])
  };
})();
