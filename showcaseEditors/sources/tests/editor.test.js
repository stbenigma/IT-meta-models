/*
 * editor.test.js – Funktionstest im echten Browser (Playwright/Chromium) gegen dist/Sources-Editor.html.
 *
 *   node tests/editor.test.js            (nach build.py; braucht das npm-Paket playwright mit Chromium)
 *
 * Prüft: unverändertes Laden/Speichern ist byte-identisch, nur Kanten Source → Organisation bzw. „Verwendung“,
 * Umbenennen zieht Verweise nach, Löschen mit Aufräumen (Unterelemente rücken hoch, Unterkategorien erhalten die
 * übergeordnete Kategorie), Anlegen, Undo bis zum Original, Band „Verwendung“ aus einem simulierten Ordner, Tooltip,
 * Auswahl per Klick, keine Skriptfehler.
 * sourceRefs (im SourceModel nicht vorgesehen): kein Formular-Abschnitt, Schemafehler plus Hinweis, Menü
 * „sourceRefs entfernen“ bereinigt alle Objekte in einem Undo-Schritt, keine Umbenennung derivations → sourceRefs.
 * categoryType: neue Kategorie erbt den Typ der gewählten Kategorie bzw. passt zum gewählten Element, eine Source wird
 * nicht in eine Organisation-Kategorie gelegt, falscher Typ wird als Fehler gemeldet, Auswahl nur passender Kategorien.
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const HERE = __dirname;
const DIST = path.join(HERE, '..', 'dist', 'Sources-Editor.html');
const TESTDIR = path.join(HERE, '..', '..', '..', 'metamodel-spec', 'testfiles', 'test-filesmodel');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', d => d.accept());
  await p.goto('file://' + DIST);
  await p.waitForTimeout(300);
  const orig = fs.readFileSync(path.join(TESTDIR, 'testsources.json'), 'utf8');
  const files = fs.readdirSync(TESTDIR).filter(f => f.endsWith('.json')).map(f => ({ name: f, text: fs.readFileSync(path.join(TESTDIR, f), 'utf8') }));
  const r = await p.evaluate(({ orig, files }) => {
    const out = {}, M = SE.model;
    SE.io.parse(orig, 'testsources.json', null);
    out.roundtrip = SE.io.serialize() === orig;
    out.srCount = M.sourceRefCount();
    out.noMigrate = M.legacySourceRefs === undefined && M.migrateSourceRefs === undefined;
    SE.app.renderAll();
    out.errors = SE.app.findings().filter(f => f.level === 'error').map(f => f.message);
    // Ordner: andere Modelle, die per sourceRefs (oder noch derivations) auf diese Sources verweisen
    SE.ext.load('test-filesmodel', files, [], null);
    out.useItems = SE.usage.items().length;
    out.useFiles = [...new Set(SE.usage.items().map(it => it.file))].sort();
    out.useNodes = SE.layout.build({}).nodes.filter(n => n.type === 'use').length;
    out.edgeTypes = [...new Set(SE.layout.build({}).edges.map(e => e.type))].sort();
    const it = SE.usage.items()[0];
    SE.app.select(it.key);
    out.useSelected = SE.app.selected() === it.key;
    SE.app.select(null);
    out.rename = M.rename('#/Organisations/ORG-BAZG', 'ORG-BAZG2');
    out.oldRefs = JSON.stringify(M.state.doc).split('#/Organisations/ORG-BAZG"').length - 1;
    out.renamedRef = M.state.doc.Sources.find(x => x.elementId === 'CH-ZG').organisation;
    M.removeElement('#/Sources/GS1-GenSpecs');
    const ch3 = M.state.doc.Sources.find(x => x.elementId === 'GS1-GenSpecs-Ch3');
    out.ch3 = { parent: ch3.parent, category: ch3.category };
    M.removeElement('#/Categories/CAT-STD');
    out.isoCatParent = 'parent' in M.state.doc.Categories.find(x => x.elementId === 'CAT-STD-ISO');
    M.removeElement('#/Organisations/ORG-ISO');
    out.snvParent = 'parent' in M.state.doc.Organisations.find(x => x.elementId === 'ORG-SNV');
    out.snvCategory = M.state.doc.Organisations.find(x => x.elementId === 'ORG-SNV').category;
    out.isoOrg = 'organisation' in M.state.doc.Sources.find(x => x.elementId === 'ISO-4217');
    SE.app.select('#/Organisations/ORG-GS1');
    SE.app.createElement('Sources');
    const created = M.state.doc.Sources[M.state.doc.Sources.length - 1];
    out.created = { name: created.name, organisation: created.organisation };
    out.errorsAfterEdits = SE.app.findings().filter(f => f.level === 'error').map(f => f.message);
    // categoryType
    const last = coll => M.state.doc[coll][M.state.doc[coll].length - 1];
    SE.app.select('#/Categories/CAT-LAW');
    SE.app.createElement('Categories');
    out.subCat = { type: last('Categories').categoryType, parent: last('Categories').parent };
    SE.app.select('#/Organisations/ORG-GS1');
    SE.app.createElement('Categories');
    out.orgCat = { type: last('Categories').categoryType, parent: last('Categories').parent };
    SE.app.select('#/Categories/CAT-ORG');
    SE.app.createElement('Sources');
    out.srcInOrgCat = last('Sources').category;
    SE.app.select('#/Categories/CAT-ORG');
    SE.app.createElement('Organisations');
    out.orgInOrgCat = last('Organisations').category;
    M.setProp('#/Sources/ISO-4217', 'category', '#/Categories/CAT-ORG');
    out.typeError = SE.checks.run().filter(f => f.level === 'error' && f.key === '#/Sources/ISO-4217').map(f => f.message);
    while (M.state.undo.length) M.undo();
    out.undoRoundtrip = SE.io.serialize() === orig;
    return out;
  }, { orig, files });
  assert.strictEqual(r.roundtrip, true, 'Laden/Speichern byte-identisch');
  assert.strictEqual(r.srCount, 0, 'Testdatei ohne sourceRefs');
  assert.strictEqual(r.noMigrate, true, 'keine Umbenennung derivations → sourceRefs im Sources-Editor');
  assert.deepStrictEqual(r.errors, [], 'Testdatei fehlerfrei');
  assert.ok(r.useItems > 0, 'Band „Verwendung“: Elemente anderer Modelle gefunden');
  assert.strictEqual(r.useNodes, r.useItems);
  assert.ok(r.useFiles.includes('test-organigram.json'), 'Verwendung im Organigramm: ' + r.useFiles.join(', '));
  assert.strictEqual(r.useSelected, true, 'Element eines anderen Modells auswählbar');
  assert.deepStrictEqual(r.edgeTypes, ['org', 'use'], 'nur Kanten Source → Organisation und Verwendung');
  assert.strictEqual(r.rename, null);
  assert.strictEqual(r.oldRefs, 0, 'alle Verweise umbenannt');
  assert.strictEqual(r.renamedRef, '#/Organisations/ORG-BAZG2');
  assert.deepStrictEqual(r.ch3, { parent: undefined, category: '#/Categories/CAT-STD-GS1' }, 'Unterquelle rückt hoch, erhält die Kategorie');
  assert.strictEqual(r.isoCatParent, false, 'Unterkategorie wird oberste Ebene');
  assert.strictEqual(r.snvParent, false);
  assert.strictEqual(r.snvCategory, '#/Categories/CAT-ORG', 'Unterorganisation erhält die Kategorie');
  assert.strictEqual(r.isoOrg, false, 'organisation-Verweis entfernt');
  assert.deepStrictEqual(r.created, { name: 'Neue Source', organisation: '#/Organisations/ORG-GS1' });
  assert.deepStrictEqual(r.errorsAfterEdits, []);
  assert.deepStrictEqual(r.subCat, { type: 'Source', parent: '#/Categories/CAT-LAW' }, 'Unterkategorie erbt categoryType');
  assert.deepStrictEqual(r.orgCat, { type: 'Organisation', parent: undefined }, 'Kategorie bei gewählter Organisation: Typ Organisation');
  assert.strictEqual(r.srcInOrgCat, undefined, 'Source nicht in Organisation-Kategorie gelegt');
  assert.strictEqual(r.orgInOrgCat, '#/Categories/CAT-ORG', 'Organisation in Organisation-Kategorie gelegt');
  assert.deepStrictEqual(r.typeError, ['category zeigt auf Kategorie „Herausgeber“ mit categoryType Organisation, erwartet Source'], 'falscher categoryType gemeldet');
  assert.strictEqual(r.undoRoundtrip, true, 'Undo bis zum Original');

  // Kein Abschnitt „Quellen (sourceRefs)“ im Inspector, kein Schalter „Quellen-Verweise“ im Diagramm
  await p.evaluate(() => SE.app.select('#/Sources/GTIN-Check-Digit'));
  await p.waitForTimeout(200);
  assert.strictEqual(await p.$$eval('#insp summary[data-f="add-sourceRefs"]', x => x.length), 0, 'kein sourceRefs-Formular');
  assert.ok(!(await p.innerText('body')).includes('Quellen-Verweise'), 'kein Schalter „Quellen-Verweise“');
  await p.evaluate(() => SE.app.select(null));

  // Ältere Datei mit sourceRefs/derivations: Schemafehler + Hinweis, „Weitere Eigenschaften“, Menü entfernt alle (ein Undo-Schritt)
  const legacyDoc = JSON.parse(orig);
  legacyDoc.Sources[4].sourceRefs = [{ derivationType: 'explains', sourceElement: '#/Sources/GS1-GenSpecs' }];
  legacyDoc.Organisations[1].sourceRefs = [{ sourceElement: '#/Sources/ISO-3166-1' }];
  legacyDoc.Sources[6].derivations = [{ derivationType: 'restricts', sourceElement: '#/Sources/ISO-3166-1' }];
  const lg = await p.evaluate(text => {
    const out = {}, M = SE.model;
    SE.io.parse(text, 'testsources.json', null);
    SE.app.renderAll();
    out.count = M.sourceRefCount();
    const fs = SE.app.findings();
    out.schemaErrors = fs.filter(f => f.level === 'error').length;
    out.hint = fs.some(f => f.level === 'hint' && /sourceRefs entfernen/.test(f.message));
    out.edges = [...new Set(SE.layout.build({}).edges.map(e => e.type))];
    out.removed = M.removeSourceRefs();
    out.after = M.sourceRefCount();
    out.errorsAfter = SE.checks.run().filter(f => f.level === 'error').map(f => f.message);
    out.undoSteps = M.state.undo.length;
    M.undo();
    out.afterUndo = M.sourceRefCount();
    SE.app.select('#/Sources/GTIN-Check-Digit');
    return out;
  }, JSON.stringify(legacyDoc, null, 2) + '\n');
  await p.waitForTimeout(200);
  assert.strictEqual(lg.count, 3, 'drei Objekte mit sourceRefs/derivations');
  assert.ok(lg.schemaErrors >= 3, 'Schema meldet sourceRefs/derivations als Fehler: ' + lg.schemaErrors);
  assert.strictEqual(lg.hint, true, 'Hinweis aufs Menü „sourceRefs entfernen“');
  assert.deepStrictEqual(lg.edges, ['org'], 'sourceRefs werden nicht als Kanten gezeichnet');
  assert.strictEqual(lg.removed, 3);
  assert.strictEqual(lg.after, 0);
  assert.deepStrictEqual(lg.errorsAfter, [], 'nach dem Entfernen fehlerfrei');
  assert.strictEqual(lg.undoSteps, 1, 'ein Undo-Schritt');
  assert.strictEqual(lg.afterUndo, 3, 'Undo stellt sourceRefs wieder her');
  const unk = await p.innerText('#insp');
  assert.ok(/Weitere Eigenschaften/.test(unk) && /sourceRefs/.test(unk) && /nicht vorgesehen/.test(unk), 'sourceRefs unter „Weitere Eigenschaften“ mit Hinweis');
  await p.evaluate(text => { SE.io.parse(text, 'testsources.json', null); SE.app.select(null); }, orig);
  // Kategorie-Auswahl: bei Sources nur Source-, bei Organisationen nur Organisation-Kategorien
  const catOpts = async key => { await p.evaluate(k => SE.app.select(k), key); await p.waitForTimeout(100); return p.$$eval('#insp select[data-f="category"] option', os => os.map(o => o.value).filter(Boolean)); };
  const srcCats = await catOpts('#/Sources/ISO-4217'), orgCats = await catOpts('#/Organisations/ORG-GS1');
  assert.ok(srcCats.includes('#/Categories/CAT-STD-ISO') && !srcCats.includes('#/Categories/CAT-ORG'), 'Source-Kategorien: ' + srcCats.join(', '));
  assert.deepStrictEqual(orgCats, ['#/Categories/CAT-ORG'], 'Organisation-Kategorien');
  await p.evaluate(() => SE.app.select(null));

  await p.waitForTimeout(400);
  const bb = await (await p.$('.d-node[data-key="#/Sources/ISO-4217"]')).boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + 10);
  await p.waitForTimeout(150);
  assert.match(await p.$eval('.cv-tip', t => t.innerText), /Organisation/, 'Tooltip zeigt die Organisation');
  await p.mouse.down(); await p.mouse.up();
  await p.waitForTimeout(300);
  assert.strictEqual(await p.evaluate(() => SE.app.selected()), '#/Sources/ISO-4217');
  assert.strictEqual(await p.evaluate(() => SE.sidebar.state.tab), 'Sources');
  assert.deepStrictEqual(errs, [], 'keine Skriptfehler');
  console.log('OK – alle Prüfungen bestanden');
  await b.close();
})().catch(e => { console.error('FEHLER:', e.message); process.exit(1); });
