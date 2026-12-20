/*
 * editor.test.js – Funktionstest im echten Browser (Playwright/Chromium) gegen dist/Domains-Editor.html.
 *
 *   node tests/editor.test.js            (nach build.py; braucht das npm-Paket playwright mit Chromium)
 *
 * Prüft: unverändertes Laden/Speichern ist byte-identisch (Basic Domains.json und eine Datei mit Entities, Attributes,
 * Relations, Diagrams und unbekannten Eigenschaften); Bearbeiten ändert ausserhalb von Domains/Categories nichts
 * ausser nachgezogenen Verweisen beim Umbenennen; Löschen mit Aufräumen bzw. Ablehnen bei Verwendung durch Attribute;
 * domainType-Wechsel; semantische Befunde; Layout (Raster ≤ 4, alphabetisch, „Ohne Kategorie“ darunter, basedOn-Linien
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
// von DOMA-01-1 (Integer) → DOMA-01-2 (PositiveInteger) sowie UUID, DOM-14, DOM-16, DOM-17.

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
  assert.strictEqual(r.edges, 5, 'basedOn-Linien (DOMA-01-1, DOMA-01-2, DOM-14, DOM-16, DOM-17)');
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
