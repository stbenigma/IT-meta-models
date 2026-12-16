/*
 * editor.test.js – Funktionstest im echten Browser (Playwright/Chromium) gegen dist/Organisations-Editor.html.
 *
 *   node tests/editor.test.js            (nach build.py; braucht das npm-Paket playwright mit Chromium)
 *
 * Prüft: unverändertes Laden/Speichern ist byte-identisch, Umbenennen zieht Verweise nach, Löschen mit
 * Aufräumen (Unterelemente rücken hoch, leere Regeln fallen weg), Anlegen, Undo bis zum Original,
 * Auflösen externer Verweise über einen simulierten Ordner, Tooltip, Auswahl per Klick, keine Skriptfehler.
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const HERE = __dirname;
const DIST = path.join(HERE, '..', 'dist', 'Organisations-Editor.html');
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
  const orig = fs.readFileSync(path.join(TESTDIR, 'test-organigram.json'), 'utf8');
  const files = fs.readdirSync(TESTDIR).filter(f => f.endsWith('.json')).map(f => ({ name: f, text: fs.readFileSync(path.join(TESTDIR, f), 'utf8') }));
  const r = await p.evaluate(({ orig, files }) => {
    const out = {}, M = OE.model;
    OE.io.parse(orig, 'test-organigram.json', null);
    out.roundtrip = OE.io.serialize() === orig;
    out.schemaErrors = OE.app.findings().filter(f => f.level === 'error').length;
    OE.ext.load('test-filesmodel', files, [{ name: 'kaputt.json', reason: 'NotReadableError: Test' }], null);
    out.extOk = OE.ext.resolve('test-systems.json#/Systems/SYST0001').name;
    out.extAll = OE.ext.resolve('DataModelExtended-example.json#/DataAttributes/*').kind;
    out.skippedHint = OE.app.findings().some(f => f.level === 'hint' && /kaputt\.json/.test(f.message));
    out.rename = M.rename('#/Roles/FIN-RW', 'FIN-WRITE');
    out.oldRefs = JSON.stringify(M.state.doc).split('#/Roles/FIN-RW"').length - 1;
    M.removeElement('#/OrgUnits/OU2');
    out.ou3parent = M.state.doc.OrgUnits.find(o => o.elementId === 'OU3').parent;
    M.removeElement('#/Posts/CMO');
    out.mgrReports = M.state.doc.Posts.find(o => o.elementId === 'MKT-MGR').reportsTo;
    const n = M.state.doc.Rights.length;
    M.removeElement('#/Roles/Admin');
    out.rightsDropped = n - M.state.doc.Rights.length;
    OE.app.createRule('Responsibilities', { actors: ['#/Persons/P-CEO'], elements: ['#/OrgUnits/OU1'] });
    out.created = M.state.doc.Responsibilities.length;
    out.errorsAfterEdits = OE.app.findings().filter(f => f.level === 'error').map(f => f.message);
    while (M.state.undo.length) M.undo();
    out.undoRoundtrip = OE.io.serialize() === orig;
    return out;
  }, { orig, files });
  assert.strictEqual(r.roundtrip, true, 'Laden/Speichern byte-identisch');
  assert.strictEqual(r.schemaErrors, 0, 'Testdatei fehlerfrei');
  assert.strictEqual(r.extOk, 'System 1');
  assert.strictEqual(r.extAll, 'all');
  assert.strictEqual(r.skippedHint, true, 'unlesbare Datei als Hinweis, kein Abbruch');
  assert.strictEqual(r.rename, null);
  assert.strictEqual(r.oldRefs, 0, 'alle Verweise umbenannt');
  assert.strictEqual(r.ou3parent, '#/OrgUnits/OU1');
  assert.strictEqual(r.mgrReports, '#/Posts/CEO');
  assert.strictEqual(r.rightsDropped, 1, 'Recht nur für Admin fällt weg');
  assert.strictEqual(r.created, 4);
  assert.deepStrictEqual(r.errorsAfterEdits, []);
  assert.strictEqual(r.undoRoundtrip, true, 'Undo bis zum Original');

  await p.waitForTimeout(300);
  const bb = await (await p.$('.d-node[data-key="#/Posts/CEO"]')).boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + 20);
  await p.waitForTimeout(150);
  assert.match(await p.$eval('.cv-tip', t => t.innerText), /Peter Huber/, 'Tooltip zeigt Besetzung');
  await p.mouse.down(); await p.mouse.up();
  await p.waitForTimeout(300);
  assert.strictEqual(await p.evaluate(() => OE.app.selected()), '#/Posts/CEO');
  assert.deepStrictEqual(errs, [], 'keine Skriptfehler');
  console.log('OK – alle Prüfungen bestanden');
  await b.close();
})().catch(e => { console.error('FEHLER:', e.message); process.exit(1); });
