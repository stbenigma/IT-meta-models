/*
 * editor.test.js – Funktionstest im echten Browser (Playwright/Chromium) gegen dist/Domains-Editor.html.
 *
 *   node tests/editor.test.js            (nach build.py; braucht das npm-Paket playwright mit Chromium)
 *
 * Prüft: unverändertes Laden/Speichern ist byte-identisch (Basic Domains.json und eine Datei mit Entities, Attributes,
 * Relations, Diagrams und unbekannten Eigenschaften); Bearbeiten ändert ausserhalb von Domains/Categories nichts
 * ausser nachgezogenen Verweisen beim Umbenennen; Löschen mit Aufräumen bzw. Ablehnen bei Verwendung durch Attribute;
 * domainType-Wechsel; numerische Domänen (Felder je nach exact, Umschalten mit Rückfrage, Undo); semantische Befunde; Layout (Raster ≤ 4, alphabetisch, „Ohne Kategorie“ darunter, basedOn-Linien
 * ausschaltbar); Fokus; Tooltip; Auswahl per Klick; Undo bis zum Original; keine Skriptfehler.
 * categoryType: neue Kategorien erhalten Domain, Kategorien anderen Typs (Entity) sind verborgen und nicht wählbar,
 * gleicher Name bei anderem Typ ist kein Duplikat, Entität mit Domain-Kategorie wird als Fehler gemeldet.
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const HERE = __dirname;
const DIST = path.join(HERE, '..', 'dist', 'Domains-Editor.html');
const TESTDIR = path.join(HERE, '..', '..', '..', 'metamodel-spec', 'testfiles', 'test-filesmodel');
// Erwartungen (Reihenfolge, Linien, Basis-Ketten) beziehen sich auf „Basic Domains.json“ mit DOMA-03 (Number) als Basis
// von DOMA-01-1 (Integer) → DOMA-01-2 (PositiveInteger) und DOM-18 (Double Float: exact false, floatPrecision Double).

/* Testdatei mit Teilen, die der Editor nicht bearbeiten darf */
function fixture(basic) {
  const d = JSON.parse(basic);
  d.$id = 'fixture.json';
  // E1 verweist absichtlich auf eine Domain-Kategorie (Fehler categoryType); ECAT-1 (Entity) heisst wie DOMCAT-01
  d.Entities = [{ elementId: 'E1', name: 'Kunde', category: '#/Categories/DOMCAT-01' }];
  d.Categories.push({ elementId: 'ECAT-1', name: d.Categories.find(c => c.elementId === 'DOMCAT-01').name, categoryType: 'Entity' });
  d.Attributes = [
    { elementId: 'A1', name: 'Alter', parent: '#/Entities/E1', domain: '#/Domains/DOMA-01-2' },
    { elementId: 'A2', name: 'Name', parent: '#/Entities/E1', domain: '#/Domains/DOMA-02' }];
  d.Relations = [];
  d.Diagrams = [{ elementId: 'D1', name: 'Übersicht', scope: 'all', nodes: [] }];
  d.Domains.push(
    { elementId: 'DOMA-10', name: 'Zahl 10', category: '#/Categories/DOMCAT-01', domainType: 'Numeric', unknownProp: 1 },
    { elementId: 'DOMA-11', name: 'Zahl 2', category: '#/Categories/DOMCAT-01', domainType: 'Numeric' });
  return JSON.stringify(d, null, 2) + '\n';
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', d => d.accept());
  await p.goto('file://' + DIST);
  await p.waitForTimeout(300);
  const basic = fs.readFileSync(path.join(TESTDIR, 'Basic Domains.json'), 'utf8');
  const verlag = fs.readFileSync(path.join(TESTDIR, 'Verlag-Beispiel-aus-dem-Whitepaper.json'), 'utf8');
  const fix = fixture(basic);

  const r = await p.evaluate(({ basic, verlag, fix }) => {
    const out = {}, M = DE.model;
    const outside = () => { const d = M.state.doc; return JSON.stringify(Object.keys(d).filter(k => k !== 'Domains' && k !== 'Categories').map(k => [k, d[k]])); };
    DE.io.parse(verlag, 'Verlag-Beispiel-aus-dem-Whitepaper.json', null);
    out.verlagRoundtrip = DE.io.serialize() === verlag;
    DE.io.parse(basic, 'Basic Domains.json', null);
    out.roundtrip = DE.io.serialize() === basic;
    out.errors = DE.app.findings().filter(f => f.level === 'error').map(f => f.message);

    DE.io.parse(fix, 'fixture.json', null);
    out.fixRoundtrip = DE.io.serialize() === fix;
    const before = outside();
    out.unknownWarn = DE.app.findings().some(f => f.key === '#/Domains/DOMA-10' && /unknownProp/.test(f.message));
    // categoryType: Entity-Kategorie verborgen, gleicher Name bei anderem Typ ist kein Duplikat
    out.ecatHidden = M.entry('#/Categories/ECAT-1').shown === false;
    out.nameDup = DE.app.findings().some(f => /doppelt/.test(f.message) && f.key.startsWith('#/Categories/'));
    DE.app.createCategory();
    out.newCatType = M.entry(DE.app.selected()).obj.categoryType;
    DE.app.createCategory({ parent: '#/Categories/DOMCAT-01' });
    out.newSubType = M.entry(DE.app.selected()).obj.categoryType;
    M.undo(); M.undo();

    // Layout: DOMCAT-01 – höchstens 4 Spalten, alphabetisch zeilenweise; Sprachen (ohne Kategorie) darunter
    DE.app.select(null);
    const lay = DE.layout.build({ lines: { based: true } });
    const inCat = lay.nodes.filter(n => n.type === 'dom' && n.entry.category && n.entry.category.id === 'DOMCAT-01');
    const sorted = inCat.slice().sort((a, b) => a.y - b.y || a.x - b.x).map(n => n.entry.obj.name);
    out.order = sorted;
    out.cols = new Set(inCat.map(n => n.x)).size;
    const cat = lay.byKey.get('#/Categories/DOMCAT-01'), sub = lay.byKey.get('#/Categories/DOMCAT-02');
    out.nested = sub.x > cat.x && sub.y > cat.y && sub.x + sub.w < cat.x + cat.w && sub.y + sub.h < cat.y + cat.h;
    const spr = lay.byKey.get('#/Domains/DOMA-09');
    out.looseBelow = spr.y > cat.y + cat.h;
    out.edges = lay.edges.length;
    out.edgesOff = DE.layout.build({ lines: { based: false } }).edges.length;

    // Umbenennen zieht Verweise nach (basedOn, Attributes.domain)
    out.rename = M.rename('#/Domains/DOMA-01-2', 'POSINT');
    out.attrRef = M.state.doc.Attributes[0].domain;
    // Löschen abgelehnt (Attribut verwendet die Domäne)
    const n0 = M.state.doc.Domains.length;
    DE.app.removeElement('#/Domains/POSINT');
    out.refused = M.state.doc.Domains.length === n0;
    // Löschen einer Basis: abgeleitete rückt hoch
    DE.app.removeElement('#/Domains/DOMA-01-1');
    out.movedUp = M.state.doc.Domains.find(x => x.elementId === 'POSINT').basedOn;
    // Kategorie löschen abgelehnt (Entität verwendet DOMCAT-01), DOMCAT-02 gelöscht → Domänen wandern hoch
    DE.app.removeElement('#/Categories/DOMCAT-01');
    out.catRefused = !!M.entry('#/Categories/DOMCAT-01');
    DE.app.removeElement('#/Categories/DOMCAT-02');
    out.catMoved = M.state.doc.Domains.find(x => x.elementId === 'POSINT').category;
    // Neue Domäne, Typwechsel Text → Datetime
    DE.app.createDomain({ category: '#/Categories/DOMCAT-01' });
    const nk = DE.app.selected();
    M.setProp(nk, 'maxLength', 20);
    DE.app.changeType(nk, 'Datetime');
    const no = M.entry(nk).obj;
    out.changed = { type: no.domainType, granularity: no.granularity, maxLength: no.maxLength };
    // Semantik: abgeleitete Domäne lockert die Basis
    M.setProp('#/Domains/DOMA-03', 'minValue', 0);
    M.setProp('#/Domains/POSINT', 'minValue', -5);
    out.looser = DE.checks.run().some(f => f.key === '#/Domains/POSINT' && /lockert/.test(f.message));
    M.setProp('#/Domains/DOMA-03', 'examples', [1, 'x']);
    out.exampleWarn = DE.checks.run().some(f => f.key === '#/Domains/DOMA-03' && /Beispiel "x"/.test(f.message));
    // ausserhalb unverändert – bis auf den nachgezogenen Verweis
    const after = JSON.parse(outside());
    const exp = JSON.parse(before);
    exp.find(([k]) => k === 'Attributes')[1][0].domain = '#/Domains/POSINT';
    out.outsideKept = JSON.stringify(after) === JSON.stringify(exp);
    out.errorsAfterEdits = DE.app.findings().filter(f => f.level === 'error').map(f => f.message);
    while (M.state.undo.length) M.undo();
    out.undoRoundtrip = DE.io.serialize() === fix;
    DE.io.parse(basic, 'Basic Domains.json', null);
    return out;
  }, { basic, verlag, fix });

  assert.strictEqual(r.verlagRoundtrip, true, 'Verlag-Beispiel: Laden/Speichern byte-identisch');
  assert.strictEqual(r.roundtrip, true, 'Basic Domains: Laden/Speichern byte-identisch');
  assert.deepStrictEqual(r.errors, [], 'Basic Domains fehlerfrei');
  assert.strictEqual(r.fixRoundtrip, true, 'Testdatei mit Entities usw.: byte-identisch');
  assert.strictEqual(r.unknownWarn, true, 'unbekannte Eigenschaft gemeldet');
  assert.strictEqual(r.ecatHidden, true, 'Kategorie vom Typ Entity verborgen');
  assert.strictEqual(r.nameDup, false, 'gleicher Kategoriename bei anderem categoryType ist kein Duplikat');
  assert.strictEqual(r.newCatType, 'Domain', 'neue Kategorie: categoryType Domain');
  assert.strictEqual(r.newSubType, 'Domain', 'neue Unterkategorie: categoryType Domain');
  assert.deepStrictEqual(r.order, ['Binary', 'Boolean', 'Date', 'DateTime', 'Float', 'Number', 'Text', 'UUID', 'Zahl 2', 'Zahl 10'], 'alphabetisch, numerisch');
  assert.strictEqual(r.cols, 4, 'höchstens 4 Spalten');
  assert.strictEqual(r.nested, true, 'Unterkategorie im Kästchen');
  assert.strictEqual(r.looseBelow, true, 'ohne Kategorie unterhalb');
  const based = JSON.parse(fix).Domains.filter(d => /^#\/Domains\//.test(d.basedOn || '')).map(d => d.elementId);
  assert.strictEqual(r.edges, based.length, 'basedOn-Linien (' + based.join(', ') + ')');
  assert.strictEqual(r.edgesOff, 0);
  assert.strictEqual(r.rename, null);
  assert.strictEqual(r.attrRef, '#/Domains/POSINT', 'Attributes.domain nachgezogen');
  assert.strictEqual(r.refused, true, 'Löschen bei Verwendung durch Attribut abgelehnt');
  assert.strictEqual(r.movedUp, '#/Domains/DOMA-03', 'abgeleitete Domäne erbt Basis der gelöschten');
  assert.strictEqual(r.catRefused, true, 'Kategorie mit Entität nicht gelöscht');
  assert.strictEqual(r.catMoved, '#/Categories/DOMCAT-01', 'Domänen wandern in die übergeordnete Kategorie');
  assert.deepStrictEqual(r.changed, { type: 'Datetime', granularity: 'MINUTE', maxLength: undefined });
  assert.strictEqual(r.looser, true, 'Lockerung gemeldet');
  assert.strictEqual(r.exampleWarn, true, 'falsches Beispiel gemeldet');
  assert.strictEqual(r.outsideKept, true, 'ausserhalb Domains/Categories unverändert');
  assert.deepStrictEqual(r.errorsAfterEdits.slice().sort(), ['Eigenschaft „unknownProp“ ist im Schema nicht vorgesehen',
    'category zeigt auf Kategorie „Base domains“ mit categoryType Domain, erwartet Entity'].sort(), 'nur die absichtlichen Fehler');
  assert.strictEqual(r.undoRoundtrip, true, 'Undo bis zum Original');

  // Kategorie-Auswahl einer Domäne: nur Kategorien vom Typ Domain
  await p.evaluate(fix => { DE.io.parse(fix, 'fixture.json', null); DE.app.select('#/Domains/DOMA-10'); }, fix);
  await p.waitForTimeout(150);
  const catOpts = await p.$$eval('#insp select[data-f="category"] option', os => os.map(o => o.value));
  assert.ok(catOpts.includes('#/Categories/DOMCAT-01') && !catOpts.includes('#/Categories/ECAT-1'), 'Auswahl ohne Entity-Kategorie: ' + catOpts.join(', '));
  await p.evaluate(basic => { DE.io.parse(basic, 'Basic Domains.json', null); DE.app.select(null); }, basic);

  // Numerische Domänen: Numeric in der Typauswahl; Felder je nach exact (Schema: if exact = true → totalDigits/fractDigits,
  // sonst floatPrecision); Umschalten von exact entfernt nicht mehr gültige Werte nur nach Rückfrage, Abbruch ändert nichts
  const dialogs = [];
  let answer = true;
  p.removeAllListeners('dialog');
  p.on('dialog', d => { dialogs.push(d.message()); answer ? d.accept() : d.dismiss(); });
  const fieldsOf = () => p.$$eval('#insp [data-f]', xs => xs.map(x => x.getAttribute('data-f')));
  await p.evaluate(basic => { DE.io.parse(basic, 'Basic Domains.json', null); DE.app.select('#/Domains/DOMA-03'); }, basic);
  await p.waitForTimeout(150);
  const num = await p.evaluate(() => ({ types: DE.types.list(), fields: [...new Set(DE.types.fields('Numeric').map(f => f.prop))] }));
  assert.ok(num.types.includes('Numeric'), 'Numeric in der Typliste: ' + num.types.join(', '));
  for (const f of ['exact', 'minValue', 'maxValue', 'roundValue', 'unit', 'totalDigits', 'fractDigits', 'floatPrecision'])
    assert.ok(num.fields.includes(f), 'Numeric-Feld ' + f);
  let fs1 = await fieldsOf();
  assert.ok(fs1.includes('exact') && fs1.includes('totalDigits') && fs1.includes('fractDigits') && !fs1.includes('floatPrecision'), 'exact fehlt → wie true: ' + fs1.join(','));
  // DOM-18 (exact false, Double): floatPrecision statt totalDigits/fractDigits
  await p.evaluate(() => DE.app.select('#/Domains/DOM-18')); await p.waitForTimeout(150);
  fs1 = await fieldsOf();
  assert.ok(fs1.includes('floatPrecision') && !fs1.includes('totalDigits'), 'exact false → floatPrecision: ' + fs1.join(','));
  assert.strictEqual(await p.$eval('#insp select[data-f="exact"]', s => s.value), 'false');
  // exact → true: floatPrecision entfiele → Rückfrage; Abbrechen ändert nichts
  answer = false;
  await p.selectOption('#insp select[data-f="exact"]', 'true'); await p.waitForTimeout(150);
  let o8 = await p.evaluate(() => DE.model.entry('#/Domains/DOM-18').obj);
  assert.strictEqual(dialogs.length, 1, 'Rückfrage beim Umschalten'); assert.match(dialogs[0], /floatPrecision/);
  assert.deepStrictEqual([o8.exact, o8.floatPrecision], [false, 'Double'], 'Abbrechen: unverändert');
  // Bestätigen: exact true, floatPrecision weg, ein Undo-Schritt stellt beides wieder her, Datei bleibt schemagültig
  answer = true;
  await p.selectOption('#insp select[data-f="exact"]', 'true'); await p.waitForTimeout(150);
  o8 = await p.evaluate(() => DE.model.entry('#/Domains/DOM-18').obj);
  assert.deepStrictEqual([o8.exact, o8.floatPrecision], [true, undefined], 'Bestätigen: floatPrecision entfernt');
  fs1 = await fieldsOf();
  assert.ok(fs1.includes('totalDigits') && !fs1.includes('floatPrecision'), 'nach Umschalten: totalDigits sichtbar');
  const errs8 = await p.evaluate(() => DE.app.findings().filter(f => f.level === 'error' && f.key === '#/Domains/DOM-18').map(f => f.message));
  assert.deepStrictEqual(errs8, [], 'nach Umschalten schemagültig');
  await p.evaluate(() => DE.model.undo()); await p.waitForTimeout(100);
  o8 = await p.evaluate(() => DE.model.entry('#/Domains/DOM-18').obj);
  assert.deepStrictEqual([o8.exact, o8.floatPrecision], [false, 'Double'], 'ein Undo stellt exact und floatPrecision wieder her');
  // Umschalten ohne betroffene Werte: keine Rückfrage
  const nDlg = dialogs.length;
  await p.evaluate(() => DE.app.setTypeProp('#/Domains/DOMA-03', 'exact', false));
  assert.strictEqual(dialogs.length, nDlg, 'keine Rückfrage ohne betroffene Werte');
  // ungültige Altlast (floatPrecision bei exact fehlt/true) wird angezeigt und lässt sich entfernen
  await p.evaluate(() => { DE.model.setProp('#/Domains/DOMA-03', 'exact', undefined); DE.model.setProp('#/Domains/DOMA-03', 'floatPrecision', 'Single'); DE.app.select('#/Domains/DOMA-03'); });
  await p.waitForTimeout(150);
  fs1 = await fieldsOf();
  assert.ok(fs1.includes('inactive-floatPrecision') && fs1.includes('drop-floatPrecision'), 'ungültiger Wert sichtbar markiert');
  assert.ok(await p.evaluate(() => DE.app.findings().some(f => f.level === 'error' && f.key === '#/Domains/DOMA-03')), 'Schemafehler gemeldet');
  await p.click('#insp [data-f="drop-floatPrecision"]'); await p.waitForTimeout(150);
  assert.strictEqual(await p.evaluate(() => DE.model.entry('#/Domains/DOMA-03').obj.floatPrecision), undefined, 'entfernen-Knopf');
  // neue numerische Domäne über den Typwechsel
  await p.evaluate(() => { DE.app.createDomain({ category: '#/Categories/DOMCAT-01' }); DE.app.changeType(DE.app.selected(), 'Numeric'); });
  assert.strictEqual(await p.evaluate(() => DE.model.entry(DE.app.selected()).obj.domainType), 'Numeric', 'neue Domäne auf Numeric umgestellt');
  // Abgeleitet von Float (DOMA-08, exact false): Das Schema löst basedOn nicht auf. floatPrecision setzen schreibt
  // exact: false im selben Schritt mit; steht floatPrecision schon ohne exact in der Datei, meldet das Schema einen Fehler
  // und der Editor bietet „exact: false eintragen“ an. Umgekehrt: totalDigits ohne eigenes exact erlaubt das Schema,
  // der Editor markiert es als Widerspruch zur Basis.
  const der = await p.evaluate(() => {
    const out = {}, M = DE.model;
    DE.app.createDomain({ category: '#/Categories/DOMCAT-01', domainType: 'Numeric', basedOn: '#/Domains/DOMA-08' });
    const k = DE.app.selected();
    out.offered = DE.types.fields('Numeric').filter(f => DE.types.active(f, M.entry(k))).map(f => f.prop);
    const nUndo = M.state.undo.length;
    DE.app.setTypeProp(k, 'floatPrecision', 'Single');
    out.obj = Object.assign({}, M.entry(k).obj);
    out.oneStep = M.state.undo.length === nUndo + 1;
    out.errors = DE.app.findings().filter(f => f.level === 'error' && f.key === k).map(f => f.message);
    M.undo();
    out.afterUndo = [M.entry(k).obj.exact, M.entry(k).obj.floatPrecision];
    return out;
  });
  assert.ok(der.offered.includes('floatPrecision') && !der.offered.includes('totalDigits'), 'abgeleitet von Float: floatPrecision angeboten');
  assert.deepStrictEqual([der.obj.exact, der.obj.floatPrecision], [false, 'Single'], 'exact: false mitgeschrieben');
  assert.strictEqual(der.oneStep, true, 'ein Undo-Schritt');
  assert.deepStrictEqual(der.errors, [], 'schemagültig');
  assert.deepStrictEqual(der.afterUndo, [undefined, undefined], 'Undo entfernt beides');
  const fixDer = (() => { const d = JSON.parse(basic); d.Domains.push(
    { elementId: 'F1', name: 'Float abgeleitet', category: '#/Categories/DOMCAT-01', domainType: 'Numeric', basedOn: '#/Domains/DOMA-08', floatPrecision: 'Single' },
    { elementId: 'F2', name: 'Dezimal von Float', category: '#/Categories/DOMCAT-01', domainType: 'Numeric', basedOn: '#/Domains/DOMA-08', totalDigits: 9, fractDigits: 2 });
    return JSON.stringify(d, null, 2) + '\n'; })();
  await p.evaluate(t => { DE.io.parse(t, 'derived.json', null); DE.app.select('#/Domains/F1'); }, fixDer);
  await p.waitForTimeout(150);
  assert.ok(await p.evaluate(() => DE.app.findings().some(f => f.level === 'error' && f.key === '#/Domains/F1' && /floatPrecision/.test(f.message))), 'F1: Schema lehnt floatPrecision ohne eigenes exact ab');
  assert.ok((await fieldsOf()).includes('setcond-floatPrecision'), 'F1: „exact: false eintragen“ angeboten');
  await p.click('#insp [data-f="setcond-floatPrecision"]'); await p.waitForTimeout(150);
  assert.strictEqual(await p.evaluate(() => DE.model.entry('#/Domains/F1').obj.exact), false, 'F1: exact eingetragen');
  assert.ok(!(await p.evaluate(() => DE.app.findings().some(f => f.level === 'error' && f.key === '#/Domains/F1'))), 'F1: danach schemagültig');
  await p.evaluate(() => DE.app.select('#/Domains/F2')); await p.waitForTimeout(150);
  const f2 = await fieldsOf();
  assert.ok(f2.includes('inactive-totalDigits') && f2.includes('inactive-fractDigits') && f2.includes('floatPrecision'), 'F2: totalDigits/fractDigits als Widerspruch markiert: ' + f2.join(','));
  assert.match(await p.$eval('#insp [data-f="inactive-totalDigits"]', x => x.textContent), /widerspricht der Basis/);
  const f2err = await p.evaluate(() => DE.app.findings().filter(f => f.level === 'error' && f.key === '#/Domains/F2').map(f => f.source + ': ' + f.message));
  assert.strictEqual(f2err.length, 1, 'F2: genau ein Fehler (Regel 12), kein Schemafehler: ' + f2err.join(' | '));
  assert.match(f2err[0], /^Semantik: .*totalDigits, fractDigits gesetzt, erbt aber exact = false von DOMA-08/);

  // Regel 12 mehrstufig und dateiübergreifend (wie validate_semantics.py): G1/G2 Fehler, G3 (eigenes exact) und G5 nicht
  const S = { $schema: '../../json-schemas/InformationModel-schema.json', modelType: 'InformationModel', Entities: [] };
  const baseFile = JSON.stringify(Object.assign({ $id: 'base.json', elementId: 'B', name: 'B' }, S, { Domains: [
    { elementId: 'FLOAT', name: 'Float', domainType: 'Numeric', exact: false, floatPrecision: 'Double' },
    { elementId: 'INT', name: 'Int', domainType: 'Numeric', fractDigits: 0 }] }));
  const dFile = JSON.stringify(Object.assign({ $id: 'd.json', elementId: 'D', name: 'D' }, S, { Domains: [
    { elementId: 'MID', name: 'Mid', domainType: 'Numeric', basedOn: 'base.json#/Domains/FLOAT' },
    { elementId: 'G1', name: 'G1', domainType: 'Numeric', basedOn: 'base.json#/Domains/FLOAT', totalDigits: 9 },
    { elementId: 'G2', name: 'G2', domainType: 'Numeric', basedOn: '#/Domains/MID', fractDigits: 2 },
    { elementId: 'G3', name: 'G3', domainType: 'Numeric', basedOn: 'base.json#/Domains/FLOAT', exact: true, totalDigits: 9 },
    { elementId: 'G5', name: 'G5', domainType: 'Numeric', basedOn: 'base.json#/Domains/INT', totalDigits: 9 },
    { elementId: 'L1', name: 'L1', domainType: 'Numeric', exact: false },
    { elementId: 'L2', name: 'L2', domainType: 'Numeric', basedOn: '#/Domains/L1' },
    { elementId: 'L3', name: 'L3', domainType: 'Numeric', basedOn: '#/Domains/L2', totalDigits: 5 }] }));
  const r12 = await p.evaluate(({ baseFile, dFile }) => {
    const hit = () => DE.app.findings().filter(f => /erbt aber exact = false/.test(f.message)).map(f => f.key.split('/').pop()).sort();
    DE.io.parse(dFile, 'd.json', null);
    const without = hit();
    DE.ext.load('t', [{ name: 'base.json', text: baseFile }, { name: 'd.json', text: dFile }], [], null);
    DE.app.renderAll && DE.app.renderAll();
    return { without, with: hit() };
  }, { baseFile, dFile });
  assert.deepStrictEqual(r12.without, ['L3'], 'ohne Ordner: nur die lokale Kette (L3 über L2 → L1)');
  assert.deepStrictEqual(r12.with, ['G1', 'G2', 'L3'], 'mit Ordner: auch über base.json, mehrstufig (G2 über MID)');
  p.removeAllListeners('dialog'); p.on('dialog', d => d.accept());
  await p.evaluate(basic => { DE.io.parse(basic, 'Basic Domains.json', null); DE.app.select(null); }, basic);

  // Oberfläche: Tooltip, Klick, Fokus
  await p.waitForTimeout(400);
  const bb = await (await p.$('.d-node[data-key="#/Domains/DOMA-01-1"]')).boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await p.waitForTimeout(150);
  assert.match(await p.$eval('.cv-tip', t => t.innerText), /Number/, 'Tooltip nennt die Basis');
  await p.mouse.down(); await p.mouse.up();
  await p.waitForTimeout(400);
  assert.strictEqual(await p.evaluate(() => DE.app.selected()), '#/Domains/DOMA-01-1');
  const dim = await p.evaluate(() => [...document.querySelectorAll('.d-node')].filter(n => n.getAttribute('opacity') !== '1').map(n => n.getAttribute('data-key')));
  assert.ok(dim.includes('#/Domains/DOMA-02') && !dim.includes('#/Domains/DOMA-03') && !dim.includes('#/Domains/DOMA-01-2') && !dim.includes('#/Categories/DOMCAT-01'), 'Fokus');
  assert.deepStrictEqual(errs, [], 'keine Skriptfehler');
  console.log('OK – alle Prüfungen bestanden');
  await b.close();
})().catch(e => { console.error('FEHLER:', e.message); process.exit(1); });
