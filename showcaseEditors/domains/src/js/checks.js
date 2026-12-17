/*
 * checks.js – Befunde des Domains-Editors.
 *
 * Allgemein (common/js/checks.js): Schema (ganze Datei), eindeutige elementId, Verweise (lokal und – mit Ordner –
 * extern), doppelte derivations, Namen, $id = Dateiname.
 * Zusätzlich hier (nur Domains/Categories):
 *   Zyklus bzw. Selbstverweis in Categories.parent oder Domains.basedOn                        → Fehler
 *   Widersprüche: minValue > maxValue, minLength > maxLength, fractDigits > totalDigits,
 *                 minDate > maxDate (eigene oder geerbte Werte)                                   → Fehler
 *   LOV: Wert doppelt                                                                             → Fehler
 *   abgeleitete Domäne: anderer domainType als die Basis; lockert eine Einschränkung der Basis
 *                 (Schema: „More restrictions can be added for derived domains“); LOV-Wert, den
 *                 die Basis nicht kennt                                                           → Warnung
 *   Beispielwert (examples) verletzt Typ/Einschränkungen                                         → Warnung
 *   Eigenschaft eines anderen domainType (das Schema lässt sie wegen der Platzhalter {} durch);
 *   minDate/maxDate kein Datum (format prüft das Schema nicht)                                    → Warnung
 *   syntaxRule ist in JavaScript kein gültiger regulärer Ausdruck                                  → Hinweis
 *   Domäne wird nirgends verwendet; Kategorie (hier angelegt) ohne Domäne                          → Hinweis
 */
window.DE = window.DE || {};

DE.checks = (function () {
  const M = DE.model;
  const T = DE.types;
  const base = FY.checks.create({ model: M, schemas: () => DE.schemas, rootSchema: DE.config.rootSchema, extrefs: () => DE.ext });

  /** eigener oder geerbter Wert */
  const eff = (e, p) => e.obj[p] !== undefined ? e.obj[p] : (M.inherited(e, p) || {}).value;
  const num = v => typeof v === 'number' && isFinite(v);
  const time = v => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return isNaN(t) ? null : t; };
  const decimals = v => { const s = String(v); if (/e-/i.test(s)) return Number(s.split(/e-/i)[1]) + ((s.split(/e/i)[0].split('.')[1] || '').length); return (s.split('.')[1] || '').length; };

  function run() {
    return base.run(add => {
      const P = (e, prop) => `/${e.coll}/${e.pos}` + (prop !== undefined ? '/' + prop : '');

      /* ---- Hierarchien ---- */
      for (const e of M.list('Categories')) {
        if (typeof e.obj.parent === 'string' && M.resolve(e.obj.parent) === e) add('error', e.key, 'parent verweist auf die Kategorie selbst', P(e, 'parent'));
        else if (e.cyclic) add('error', e.key, 'Zyklus in der parent-Hierarchie der Kategorien', P(e, 'parent'));
      }
      for (const e of M.list('Domains')) if (typeof e.obj.basedOn === 'string' && M.resolve(e.obj.basedOn) === e) add('error', e.key, 'basedOn verweist auf die Domäne selbst', P(e, 'basedOn'));
      FY.checks.cycles(M.list('Domains'), d => d.base ? [d.base] : [])
        .forEach(c => add('error', c[0].key, 'Zyklus in basedOn: ' + c.map(x => x.id).join(' → ') + ' → ' + c[0].id, P(c[0], 'basedOn')));
      for (const e of M.list('Domains')) {
        const r = M.resolve(e.obj.category);
        if (r && r.coll !== 'Categories') add('error', e.key, `category zeigt auf ${r.coll}, nicht auf eine Kategorie`, P(e, 'category'));
      }

      /* ---- Einschränkungen je Domäne ---- */
      for (const e of M.list('Domains')) {
        const o = e.obj, t = o.domainType;
        const pair = (lo, hi, cmp, text) => {
          const a = eff(e, lo), b = eff(e, hi);
          if (a !== undefined && b !== undefined && cmp(a, b)) add('error', e.key, `${text}: ${lo} ${JSON.stringify(a)} > ${hi} ${JSON.stringify(b)}`, P(e, o[lo] !== undefined ? lo : hi));
        };
        if (t === 'Numeric') {
          pair('minValue', 'maxValue', (a, b) => num(a) && num(b) && a > b, 'Widerspruch');
          pair('fractDigits', 'totalDigits', (a, b) => num(a) && num(b) && a > b, 'Widerspruch');
        }
        if (t === 'Text') pair('minLength', 'maxLength', (a, b) => num(a) && num(b) && a > b, 'Widerspruch');
        if (t === 'Datetime') pair('minDate', 'maxDate', (a, b) => time(a) !== null && time(b) !== null && time(a) > time(b), 'Widerspruch');
        // Eigenschaften anderer Typen: das Schema lässt sie durch (Platzhalter „{}“ im allOf werten sie als bekannt)
        if (T.info(t)) {
          const own = new Set(T.fields(t).map(f => f.prop));
          for (const k of Object.keys(o)) if (T.allSpecific.has(k) && !own.has(k) && !T.META.includes(k))
            add('warn', e.key, `${k} gehört nicht zum domainType „${t}“ (vom Schema wegen des Platzhalters „${k}: {}“ nicht erkannt)`, P(e, k));
        }
        if (t === 'Datetime') for (const k of ['minDate', 'maxDate'])
          if (o[k] !== undefined && time(o[k]) === null) add('warn', e.key, `${k} „${o[k]}“ ist kein Datum/Zeitpunkt (format wird vom Schema nicht geprüft)`, P(e, k));
        if (t === 'Text' && typeof o.syntaxRule === 'string') {
          try { new RegExp(o.syntaxRule); } catch (ex) { add('hint', e.key, `syntaxRule ist in JavaScript kein gültiger regulärer Ausdruck (${ex.message})`, P(e, 'syntaxRule')); }
        }
        if (t === 'LOV' && Array.isArray(o.values)) {
          const seen = new Map();
          o.values.forEach((v, i) => {
            if (!v || typeof v.value !== 'string') return;
            if (seen.has(v.value)) add('error', e.key, `LOV-Wert „${v.value}“ doppelt (Einträge ${seen.get(v.value) + 1} und ${i + 1})`, P(e, 'values/' + i + '/value'));
            else seen.set(v.value, i);
          });
        }

        /* abgeleitete Domäne: darf nur weiter einschränken */
        if (e.base) {
          const b = e.base;
          if (b.obj.domainType && t && b.obj.domainType !== t) add('warn', e.key, `domainType „${t}“ weicht von der Basis „${M.short(b)}“ (${b.obj.domainType}) ab`, P(e, 'domainType'));
          const looser = (prop, cmp, word) => {
            if (o[prop] === undefined) return;
            const inh = M.inherited(e, prop);
            if (inh && cmp(o[prop], inh.value)) add('warn', e.key, `${prop} ${JSON.stringify(o[prop])} lockert die Basis „${M.short(inh.from)}“ (${JSON.stringify(inh.value)}) – ${word}`, P(e, prop));
          };
          const lt = (a, b2) => num(a) && num(b2) && a < b2, gt = (a, b2) => num(a) && num(b2) && a > b2;
          if (t === 'Numeric') {
            looser('minValue', lt, 'abgeleitete Domänen dürfen nur weiter einschränken'); looser('maxValue', gt, 'abgeleitete Domänen dürfen nur weiter einschränken');
            looser('totalDigits', gt, 'mehr Stellen als die Basis'); looser('fractDigits', gt, 'mehr Nachkommastellen als die Basis');
          }
          if (t === 'Text') { looser('minLength', lt, 'kürzer als die Basis erlaubt'); looser('maxLength', gt, 'länger als die Basis erlaubt'); }
          if (t === 'Datetime') {
            looser('minDate', (a, c) => time(a) !== null && time(c) !== null && time(a) < time(c), 'früher als die Basis erlaubt');
            looser('maxDate', (a, c) => time(a) !== null && time(c) !== null && time(a) > time(c), 'später als die Basis erlaubt');
          }
          if (t === 'LOV' && Array.isArray(o.values)) {
            const inh = M.inherited(e, 'values');
            if (inh && Array.isArray(inh.value)) {
              const allowed = new Set(inh.value.map(v => v && v.value));
              o.values.forEach((v, i) => { if (v && typeof v.value === 'string' && !allowed.has(v.value)) add('warn', e.key, `LOV-Wert „${v.value}“ gibt es in der Basis „${M.short(inh.from)}“ nicht`, P(e, 'values/' + i)); });
            }
          }
        }

        /* Beispielwerte gegen Typ und Einschränkungen */
        if (Array.isArray(o.examples)) o.examples.forEach((x, i) => {
          const why = exampleProblem(e, t, x);
          if (why) add('warn', e.key, `Beispiel ${JSON.stringify(x)}: ${why}`, P(e, 'examples/' + i));
        });

        if (!e.attrs.length && !e.derived.length && !e.parts.length && !(DE.ext.loaded() && DE.ext.incomingFor(e.key).length))
          add('hint', e.key, `Domäne „${M.label(e)}“ wird von keinem Attribut und keiner Domäne verwendet`, P(e));
      }
      for (const c of M.list('Categories')) if (c.shown && !M.domainsDeep(c).length) add('hint', c.key, `Kategorie „${M.label(c)}“ enthält keine Domäne`, P(c));
    });
  }

  function exampleProblem(e, t, x) {
    if (t === 'Numeric') {
      if (!num(x)) return 'keine Zahl';
      const lo = eff(e, 'minValue'), hi = eff(e, 'maxValue'), fd = eff(e, 'fractDigits');
      if (num(lo) && x < lo) return `kleiner als minValue ${lo}`;
      if (num(hi) && x > hi) return `grösser als maxValue ${hi}`;
      if (num(fd) && decimals(x) > fd) return `mehr als ${fd} Nachkommastellen`;
    } else if (t === 'Text') {
      if (typeof x !== 'string') return 'kein Text';
      const lo = eff(e, 'minLength'), hi = eff(e, 'maxLength'), rule = eff(e, 'syntaxRule');
      if (num(lo) && x.length < lo) return `kürzer als minLength ${lo}`;
      if (num(hi) && x.length > hi) return `länger als maxLength ${hi}`;
      if (typeof rule === 'string') { try { if (!new RegExp(rule).test(x)) return 'passt nicht zur syntaxRule'; } catch (ex) { /* Befund syntaxRule */ } }
    } else if (t === 'Boolean') {
      if (typeof x !== 'boolean') return 'kein Wahrheitswert';
    } else if (t === 'Datetime') {
      if (time(x) === null) return 'kein Datum/Zeitpunkt';
      const lo = eff(e, 'minDate'), hi = eff(e, 'maxDate');
      if (time(lo) !== null && time(x) < time(lo)) return `vor minDate ${lo}`;
      if (time(hi) !== null && time(x) > time(hi)) return `nach maxDate ${hi}`;
    } else if (t === 'LOV') {
      const vals = eff(e, 'values');
      if (Array.isArray(vals) && vals.length && !vals.some(v => v && v.value === x)) return 'kein Wert der Werteliste';
    } else if (t === 'UUID') {
      if (typeof x !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)) return 'keine UUID';
    }
    return null;
  }

  return { run, keyForPath: base.keyForPath, exampleProblem };
})();
