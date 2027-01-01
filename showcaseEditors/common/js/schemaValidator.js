/*
 * schemaValidator.js – kompakter JSON-Schema-Validator (Draft 2020-12) für den Browser.
 *
 * Validiert gegen die ECHTEN Schemadateien des Repos (beim Build eingebettet, siehe build.py).
 * Unterstützte Schlüsselwörter:
 *   $ref (dateiübergreifend, JSON-Pointer), $defs, allOf, anyOf, oneOf, not, if/then/else,
 *   type, enum, const, pattern, minLength, maxLength, minimum, maximum, exclusiveMinimum, exclusiveMaximum,
 *   multipleOf, properties, patternProperties, additionalProperties, unevaluatedProperties, required,
 *   dependentRequired, propertyNames, minProperties, maxProperties,
 *   items, prefixItems, minItems, maxItems, uniqueItems, contains.
 * Nicht ausgewertet (Annotation bzw. nicht benötigt): format, $dynamicRef, unevaluatedItems, contentMediaType.
 * Unbekannte Schlüsselwörter werden – wie in 2020-12 vorgesehen – ignoriert.
 *
 * Annotationen für unevaluatedProperties: Eigenschaften gelten als ausgewertet, wenn properties /
 * patternProperties / additionalProperties sie erfasst haben – in diesem Schemaobjekt oder in
 * angewandten Teilschemas ($ref, allOf, gültige anyOf/oneOf-Zweige, if/then/else). Abweichend von der
 * Spezifikation werden Eigenschaften auch dann als ausgewertet gezählt, wenn ihr Wert ungültig ist –
 * sonst würde jeder Wertfehler zusätzlich als „nicht erlaubte Eigenschaft“ gemeldet.
 */
window.FY = window.FY || {};

FY.schemaValidator = (function () {
  const { deepEqual, isPlainObject } = FY.util;

  function typeOf(v) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return 'array';
    if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
    return typeof v; // string, boolean, object
  }
  function hasType(v, t) {
    const actual = typeOf(v);
    return actual === t || (t === 'number' && actual === 'integer');
  }
  const ptrEsc = s => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
  const ptrUnesc = s => s.replace(/~1/g, '/').replace(/~0/g, '~');

  const reCache = new Map();
  function regex(p) {
    if (!reCache.has(p)) reCache.set(p, new RegExp(p, 'u'));
    return reCache.get(p);
  }

  /**
   * @param {object[]} schemas  alle Schemadokumente (mit $id)
   * @returns {{validate(data, rootId): Array<{path,message,keyword,schemaPath}>}}
   */
  function create(schemas) {
    const registry = new Map();
    for (const sch of schemas) registry.set(sch.$id, sch);

    function resolve(ref, baseId) {
      const hashAt = ref.indexOf('#');
      const file = hashAt < 0 ? ref : ref.slice(0, hashAt);
      const frag = hashAt < 0 ? '' : ref.slice(hashAt + 1);
      const id = file || baseId;
      let node = registry.get(id);
      if (!node) throw new Error('Schema nicht gefunden: ' + id + ' (aus $ref ' + ref + ')');
      if (frag) {
        for (const seg of frag.split('/').slice(1)) {
          node = node[ptrUnesc(decodeURIComponent(seg))];
          if (node === undefined) throw new Error('$ref nicht auflösbar: ' + ref);
        }
      }
      return { schema: node, baseId: id };
    }

    function err(path, keyword, message, schemaPath, details) {
      return { path, keyword, message, schemaPath, details };
    }

    function v(schema, data, base, path, sp) {
      const errors = [];
      const ev = new Set();
      const merge = r => { errors.push(...r.errors); r.ev.forEach(k => ev.add(k)); };
      // Kind-Instanzen (Eigenschaften, Array-Einträge): nur Fehler übernehmen. Ihre ausgewerteten Eigenschaften gehören
      // zum Kind, nicht zu diesem Objekt (sonst gälte z. B. „color“ hier als ausgewertet, nur weil ein Kind es hat).
      const mergeChild = r => { errors.push(...r.errors); };
      if (schema === true || schema === undefined) return { errors, ev };
      if (schema === false) return { errors: [err(path, 'false', 'nicht erlaubt', sp)], ev };
      if (schema.$id && registry.has(schema.$id)) base = schema.$id;

      if (schema.$ref) {
        const r = resolve(schema.$ref, base);
        merge(v(r.schema, data, r.baseId, path, schema.$ref));
      }

      // ---- type / enum / const ----
      if (schema.type !== undefined) {
        const types = Array.isArray(schema.type) ? schema.type : [schema.type];
        if (!types.some(t => hasType(data, t))) {
          errors.push(err(path, 'type', `Typ ${typeOf(data)} statt ${types.join(' | ')}`, sp));
          return { errors, ev };
        }
      }
      if (schema.enum && !schema.enum.some(e => deepEqual(e, data)))
        errors.push(err(path, 'enum', `Wert ${JSON.stringify(data)} nicht erlaubt; erlaubt: ${schema.enum.map(e => JSON.stringify(e)).join(', ')}`, sp));
      if ('const' in schema && !deepEqual(schema.const, data))
        errors.push(err(path, 'const', `Wert muss ${JSON.stringify(schema.const)} sein`, sp));

      // ---- Zeichenketten ----
      if (typeof data === 'string') {
        const len = [...data].length;
        if (schema.minLength !== undefined && len < schema.minLength)
          errors.push(err(path, 'minLength', schema.minLength === 1 ? 'darf nicht leer sein' : `mindestens ${schema.minLength} Zeichen`, sp));
        if (schema.maxLength !== undefined && len > schema.maxLength)
          errors.push(err(path, 'maxLength', `höchstens ${schema.maxLength} Zeichen`, sp));
        if (schema.pattern !== undefined && !regex(schema.pattern).test(data))
          errors.push(err(path, 'pattern', `„${data}“ entspricht nicht dem Muster ${schema.pattern}`, sp));
      }

      // ---- Zahlen ----
      if (typeof data === 'number') {
        if (schema.minimum !== undefined && data < schema.minimum) errors.push(err(path, 'minimum', `kleiner als ${schema.minimum}`, sp));
        if (schema.maximum !== undefined && data > schema.maximum) errors.push(err(path, 'maximum', `grösser als ${schema.maximum}`, sp));
        if (schema.exclusiveMinimum !== undefined && data <= schema.exclusiveMinimum) errors.push(err(path, 'exclusiveMinimum', `muss grösser als ${schema.exclusiveMinimum} sein`, sp));
        if (schema.exclusiveMaximum !== undefined && data >= schema.exclusiveMaximum) errors.push(err(path, 'exclusiveMaximum', `muss kleiner als ${schema.exclusiveMaximum} sein`, sp));
        if (schema.multipleOf !== undefined && Math.abs(data / schema.multipleOf - Math.round(data / schema.multipleOf)) > 1e-9)
          errors.push(err(path, 'multipleOf', `kein Vielfaches von ${schema.multipleOf}`, sp));
      }

      // ---- Kombinatoren ----
      if (schema.allOf) schema.allOf.forEach((s, i) => merge(v(s, data, base, path, `${sp}/allOf/${i}`)));
      if (schema.anyOf) {
        const res = schema.anyOf.map((s, i) => v(s, data, base, path, `${sp}/anyOf/${i}`));
        const ok = res.filter(r => r.errors.length === 0);
        if (!ok.length) errors.push(err(path, 'anyOf', describeAlternatives(res), sp, res.map(r => r.errors)));
        else ok.forEach(r => r.ev.forEach(k => ev.add(k)));
      }
      if (schema.oneOf) {
        const res = schema.oneOf.map((s, i) => v(s, data, base, path, `${sp}/oneOf/${i}`));
        const ok = res.filter(r => r.errors.length === 0);
        if (ok.length !== 1) errors.push(err(path, 'oneOf', ok.length ? `passt zu ${ok.length} Alternativen statt genau einer (oneOf)` : describeAlternatives(res), sp));
        else ok[0].ev.forEach(k => ev.add(k));
      }
      if (schema.not !== undefined) {
        const r = v(schema.not, data, base, path, `${sp}/not`);
        if (r.errors.length === 0) errors.push(err(path, 'not', describeNot(schema.not), sp));
      }
      if (schema.if !== undefined) {
        const r = v(schema.if, data, base, path, `${sp}/if`);
        if (r.errors.length === 0) { r.ev.forEach(k => ev.add(k)); if (schema.then !== undefined) merge(v(schema.then, data, base, path, `${sp}/then`)); }
        else if (schema.else !== undefined) merge(v(schema.else, data, base, path, `${sp}/else`));
      }

      // ---- Objekte ----
      if (isPlainObject(data)) {
        const keys = Object.keys(data);
        if (schema.required) for (const k of schema.required)
          if (!(k in data)) errors.push(err(path, 'required', `Pflichteigenschaft „${k}“ fehlt`, sp));
        if (schema.dependentRequired) for (const [k, deps] of Object.entries(schema.dependentRequired))
          if (k in data) for (const d of deps) if (!(d in data)) errors.push(err(path, 'dependentRequired', `„${d}“ ist Pflicht, wenn „${k}“ gesetzt ist`, sp));
        if (schema.minProperties !== undefined && keys.length < schema.minProperties) errors.push(err(path, 'minProperties', `mindestens ${schema.minProperties} Eigenschaften`, sp));
        if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) errors.push(err(path, 'maxProperties', `höchstens ${schema.maxProperties} Eigenschaften`, sp));
        if (schema.propertyNames !== undefined) for (const k of keys) {
          const r = v(schema.propertyNames, k, base, path, `${sp}/propertyNames`);
          if (r.errors.length) errors.push(err(path, 'propertyNames', `Eigenschaftsname „${k}“ ungültig`, sp));
        }
        const local = new Set();
        if (schema.properties) for (const [k, s] of Object.entries(schema.properties)) {
          if (k in data) { mergeChild(v(s, data[k], base, `${path}/${ptrEsc(k)}`, `${sp}/properties/${k}`)); local.add(k); }
        }
        if (schema.patternProperties) for (const [p, s] of Object.entries(schema.patternProperties)) {
          for (const k of keys) if (regex(p).test(k)) { mergeChild(v(s, data[k], base, `${path}/${ptrEsc(k)}`, `${sp}/patternProperties`)); local.add(k); }
        }
        if (schema.additionalProperties !== undefined) {
          for (const k of keys) if (!local.has(k)) {
            if (schema.additionalProperties === false) errors.push(err(`${path}/${ptrEsc(k)}`, 'additionalProperties', `Eigenschaft „${k}“ ist nicht erlaubt`, sp));
            else mergeChild(v(schema.additionalProperties, data[k], base, `${path}/${ptrEsc(k)}`, `${sp}/additionalProperties`));
            local.add(k);
          }
        }
        local.forEach(k => ev.add(k));
        if (schema.unevaluatedProperties !== undefined) {
          for (const k of keys) if (!ev.has(k)) {
            if (schema.unevaluatedProperties === false) errors.push(err(`${path}/${ptrEsc(k)}`, 'unevaluatedProperties', `Eigenschaft „${k}“ ist im Schema nicht vorgesehen`, sp));
            else mergeChild(v(schema.unevaluatedProperties, data[k], base, `${path}/${ptrEsc(k)}`, `${sp}/unevaluatedProperties`));
            ev.add(k);
          }
        }
      }

      // ---- Arrays ----
      if (Array.isArray(data)) {
        const pre = schema.prefixItems || [];
        pre.forEach((s, i) => { if (i < data.length) mergeChild(v(s, data[i], base, `${path}/${i}`, `${sp}/prefixItems/${i}`)); });
        if (schema.items !== undefined)
          for (let i = pre.length; i < data.length; i++) mergeChild(v(schema.items, data[i], base, `${path}/${i}`, `${sp}/items`));
        if (schema.minItems !== undefined && data.length < schema.minItems) errors.push(err(path, 'minItems', `mindestens ${schema.minItems} Einträge`, sp));
        if (schema.maxItems !== undefined && data.length > schema.maxItems) errors.push(err(path, 'maxItems', `höchstens ${schema.maxItems} Einträge`, sp));
        if (schema.uniqueItems) {
          for (let i = 0; i < data.length; i++) for (let j = i + 1; j < data.length; j++)
            if (deepEqual(data[i], data[j])) errors.push(err(`${path}/${j}`, 'uniqueItems', `Eintrag doppelt (wie Nr. ${i + 1})`, sp));
        }
        if (schema.contains !== undefined && !data.some((x, i) => v(schema.contains, x, base, `${path}/${i}`, sp).errors.length === 0))
          errors.push(err(path, 'contains', 'kein Eintrag erfüllt die contains-Bedingung', sp));
      }
      return { errors, ev };
    }

    function describeAlternatives(results) {
      const flat = results.map(r => r.errors);
      if (flat.every(es => es.length && es.every(e => e.keyword === 'pattern'))) {
        const pats = flat.map(es => es.map(e => e.message.replace(/^.*Muster /, '')).join(' & '));
        const val = (flat[0][0].message.match(/^„(.*)“/) || [])[1];
        return `„${val}“ passt zu keinem der erlaubten Muster: ${pats.join('  |  ')}`;
      }
      return 'passt zu keiner der Alternativen (anyOf/oneOf)';
    }

    function describeNot(sub) {
      if (sub && Array.isArray(sub.required) && Object.keys(sub).length === 1)
        return `${sub.required.map(r => '„' + r + '“').join(' und ')} dürfen nicht gleichzeitig gesetzt sein`;
      if (sub && typeof sub.pattern === 'string' && Object.keys(sub).length === 1) return `Wert darf nicht dem Muster ${sub.pattern} entsprechen`;
      return 'Bedingung „not“ verletzt';
    }

    function validate(data, rootId) {
      const root = registry.get(rootId);
      if (!root) throw new Error('Wurzelschema fehlt: ' + rootId);
      return v(root, data, rootId, '', rootId).errors;
    }

    return { validate, resolve };
  }

  return { create };
})();
