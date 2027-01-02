/*
 * editor.test.js – Funktionstest im echten Browser (Playwright/Chromium) gegen dist/Attribute-Editor.html.
 *
 *   node tests/editor.test.js            (nach build.py; braucht das npm-Paket playwright mit Chromium)
 *
 * Prüft: unverändertes Laden/Speichern ist byte-identisch (Verlag-Beispiel und eine Testdatei mit Domänen,
 * alter Name „derivations“ → „sourceRefs“ per Menüfunktion;
 * Gruppen-Domäne, Vererbung, Berechnung, displaySeq und unbekannter Eigenschaft); Filter nach Teilnamen und Entität;
 * Umhängen mit Rückfrage – entitätsgebundene Verweise (keys, key der Gruppe) werden entfernt, geleerte Schlüssel
 * gelöscht, Berechnungen bleiben, displaySeq ans Ende; Abbrechen ändert nichts; Umhängen ohne Betroffenes ohne Rückfrage;
 * ausserhalb des Erwarteten bleibt die Datei unverändert; Umbenennen zieht Verweise nach; Löschen mit Aufräumen;
 * Anlegen; Befunde (geerbtes Attribut im Schlüssel erlaubt, fremdes nicht); Layout (geerbte Zeilen, Obertyp oben);
 * Klick im Diagramm; Tooltip; Subtyp/Rolle/weder noch (Anzeige nach common/js/inherit.js); Undo bis zum Original; keine Skriptfehler.
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const HERE = __dirname;
const DIST = path.join(HERE, '..', 'dist', 'Attribute-Editor.html');
const TESTDIR = path.join(HERE, '..', '..', '..', 'metamodel-spec', 'testfiles', 'test-filesmodel');

function fixture(verlag) {
  const d = JSON.parse(verlag);
  d.$id = 'fixture.json';
  const A = id => d.Attributes.find(a => a.elementId === id);
  // vorhandene Domänen der Testdatei bleiben (Attribute verweisen darauf); zwei kommen dazu
  d.Domains = (d.Domains || []).concat([
    { elementId: 'D-TXT', name: 'Text 40', domainType: 'Text', maxLength: 40 },
    { elementId: 'D-TEL', name: 'Telefon', domainType: 'Group', key: '#/Attributes/G1' }]);
  A('A25').domain = '#/Domains/D-TXT';
  A('A4').unknownProp = 1;
  ['A11', 'A12', 'A13', 'A14'].forEach((id, i) => { A(id).displaySeq = i + 1; });
  A('A28').displaySeq = 10; A('A29').displaySeq = 20;
  d.Attributes.push(
    { elementId: 'G1', name: 'Ländervorwahl', parent: '#/Domains/D-TEL' },
    { elementId: 'G2', name: 'Nummer', parent: '#/Domains/D-TEL' },
    { elementId: 'A90', name: 'Kaufbetrag', parent: '#/Entities/E7', calculated: { formulae: 'Summe', elements: ['#/Attributes/A24'] } });
  // Privatkunde erbt von Kunde (nur ergänzen, wenn das Beispiel die Vererbung nicht schon enthält; ID frei wählen);
  // sein Schlüssel nutzt das geerbte Erstkaufdatum (erlaubt)
  const inh = (d.Relations || []).some(r => r.fwd && r.fwd.entity === '#/Entities/E8' && r.fwd.inherits === true && r.bwd && r.bwd.entity === '#/Entities/E7');
  if (!inh) {
    let n = 1; while (d.Relations.some(r => r.elementId === 'R-TEST-' + n)) n++;
    d.Relations.push({ elementId: 'R-TEST-' + n, fwd: { entity: '#/Entities/E8', cardinality: '1', mandatory: true, inherits: true }, bwd: { entity: '#/Entities/E7', cardinality: '1', mandatory: false } });
  }
  d.Entities.find(x => x.elementId === 'E8').keys = [{ name: 'E8-key', elements: ['#/Attributes/A26', '#/Attributes/A24'] }];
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
  const verlag = fs.readFileSync(path.join(TESTDIR, 'Verlag-Beispiel-aus-dem-Whitepaper.json'), 'utf8');
  const fix = fixture(verlag);

  const ev = (fn, arg) => p.evaluate(fn, arg);
  /** Umhängen über die Oberfläche; answer: 'ok' | 'cancel' | null (keine Rückfrage erwartet). Liefert den Text der Rückfrage. */
  async function move(attr, target, answer) {
    await ev(([a]) => AE.app.select(a), [attr]);
    await p.waitForTimeout(60);
    await p.selectOption('.insp select[data-f="move"]', target);
    await p.waitForTimeout(120);
    const modal = await p.$('.modal');
    if (!answer) { assert.strictEqual(modal, null, `${attr}: keine Rückfrage erwartet`); return null; }
    assert.ok(modal, `${attr}: Rückfrage erwartet`);
    const text = await modal.innerText();
    await p.click(`.modal [data-act="${answer}"]`);
    await p.waitForTimeout(120);
    return text;
  }

  const r0 = await ev(({ verlag, fix }) => {
    const out = {}, M = AE.model;
    // Befunde, die der Editor verantwortet: ohne Hinweise und ohne Befunde an Diagrammen (werden nur gelesen)
    const inScope = f => f.level !== 'hint' && !String(f.key || '').startsWith('#/Diagrams/');
    // unter dem Namen aus $id laden: die Prüfung „$id = Dateiname“ betrifft die Beispieldatei, nicht den Editor
    const vid = JSON.parse(verlag).$id;
    AE.io.parse(verlag, vid ? vid.split('/').pop() : 'Verlag-Beispiel-aus-dem-Whitepaper.json', null);
    out.verlagRoundtrip = AE.io.serialize() === verlag;
    // Testdatei verwendet evtl. noch den alten Namen „derivations“: umbenennen (ein Undo-Schritt), dann prüfen
    out.legacy = M.legacySourceRefs();
    out.migrated = M.migrateSourceRefs();
    AE.app.renderAll();
    out.verlagErrors = AE.app.findings().filter(inScope).map(f => f.message);
    AE.io.parse(fix, 'fixture.json', null);
    out.fixRoundtrip = AE.io.serialize() === fix;
    M.migrateSourceRefs();
    AE.app.renderAll();
    out.fixErrors = AE.app.findings().filter(inScope).map(f => f.message);
    // Filter
    Object.assign(AE.sidebar.state, { query: 'name', ent: 'kunde' });
    out.filter = AE.sidebar.filtered().map(a => M.qualified(a)).sort();
    Object.assign(AE.sidebar.state, { query: '', ent: '#/Entities/E4' });
    out.filterExact = AE.sidebar.filtered().map(a => a.id);
    Object.assign(AE.sidebar.state, { query: '', ent: '' });
    // Layout Privatkunde: geerbte Zeilen, Obertyp oben
    AE.app.showEntity('#/Entities/E8');
    const lay = AE.layout.build({ center: '#/Entities/E8' });
    out.inhRows = lay.main.rows.filter(r => r.type === 'attr' && r.inh).map(r => r.a.id);
    const sup = lay.nodes.find(n => n.type === 'nb' && n.key === '#/Entities/E7');
    out.superAbove = !!sup && sup.y + sup.h < lay.main.y;
    out.genEdges = lay.edges.filter(e => e.type === 'gen').length;
    return out;
  }, { verlag, fix });

  assert.strictEqual(r0.verlagRoundtrip, true, 'Verlag-Beispiel: Laden/Speichern byte-identisch');
  assert.strictEqual(r0.migrated, r0.legacy, 'alle „derivations“ umbenannt');
  assert.deepStrictEqual(r0.verlagErrors, [], 'Verlag-Beispiel ohne Fehler/Warnungen (nach Umbenennen derivations → sourceRefs)');
  assert.strictEqual(r0.fixRoundtrip, true, 'Testdatei byte-identisch');
  assert.deepStrictEqual(r0.fixErrors, ['Eigenschaft „unknownProp“ ist im Schema nicht vorgesehen'], 'nur der absichtliche Fehler (geerbtes Attribut im Schlüssel ist erlaubt)');
  assert.deepStrictEqual(r0.filter, ['Privatkunde.Nachname', 'Privatkunde.Vorname'], 'Filter Teilname + Teil des Entitätsnamens');
  assert.deepStrictEqual(r0.filterExact, ['A11', 'A12', 'A13', 'A14', 'A30'], 'Filter exakte Entität (A30 Land steht in der Testdatei bei E4)');
  assert.deepStrictEqual(r0.inhRows, ['A24', 'A25', 'A90'], 'geerbte Attribute von Kunde');
  assert.strictEqual(r0.superAbove, true, 'Obertyp oberhalb');
  assert.strictEqual(r0.genEdges, 1);

  const snapshot = () => ev(() => JSON.stringify(AE.model.state.doc));
  const base = JSON.parse(await snapshot());

  // 1) A1 Nachname: Autor → Lektor. E1-key verliert A1, bleibt mit Vorname, Geburtsdatum.
  let t = await move('#/Attributes/A1', '#/Entities/E3', 'ok');
  assert.match(t, /Schlüssel „E1-key“ der Entität „Autor“/, 'Rückfrage nennt den Schlüssel');
  assert.match(t, /bleibt mit Vorname, Geburtsdatum/);
  let d = JSON.parse(await snapshot());
  const exp = JSON.parse(JSON.stringify(base));
  exp.Attributes.find(a => a.elementId === 'A1').parent = '#/Entities/E3';
  exp.Entities.find(x => x.elementId === 'E1').keys[0].elements = ['#/Attributes/A2', '#/Attributes/A3'];
  assert.deepStrictEqual(d, exp, 'nur parent und der Schlüssel-Eintrag geändert');
  assert.strictEqual(await ev(() => AE.app.entity()), '#/Entities/E3', 'Mitte zeigt die neue Entität');

  // 2) Abbrechen ändert nichts
  await move('#/Attributes/A2', '#/Entities/E3', 'cancel');
  assert.deepStrictEqual(JSON.parse(await snapshot()), exp, 'Abbrechen ändert nichts');

  // 3) A11 Verlagsname (einziges Element von E4-2-key, displaySeq 1) → Buchhandlung (displaySeq 10, 20)
  t = await move('#/Attributes/A11', '#/Entities/E9', 'ok');
  assert.match(t, /E4-2-key.*wird gelöscht/, 'Rückfrage nennt den geleerten Schlüssel');
  assert.match(t, /displaySeq: 1 → 21/);
  d = JSON.parse(await snapshot());
  assert.deepStrictEqual(d.Entities.find(x => x.elementId === 'E4').keys.map(k => k.name), ['E4-1-key'], 'geleerter Schlüssel entfernt');
  assert.strictEqual(d.Attributes.find(a => a.elementId === 'A11').parent, '#/Entities/E9');
  assert.strictEqual(d.Attributes.find(a => a.elementId === 'A11').displaySeq, 21);

  // 4) A24 Erstkaufdatum: Kunde → Buchhandlung. Schlüssel von Privatkunde (geerbt) verliert den Eintrag; Berechnung bleibt.
  t = await move('#/Attributes/A24', '#/Entities/E9', 'ok');
  assert.match(t, /E8-key.*Privatkunde/);
  assert.match(t, /Bleibt erhalten[\s\S]*Kunde\.Kaufbetrag/i, 'Berechnung wird als „bleibt erhalten“ genannt');
  d = JSON.parse(await snapshot());
  assert.deepStrictEqual(d.Entities.find(x => x.elementId === 'E8').keys[0].elements, ['#/Attributes/A26']);
  assert.deepStrictEqual(d.Attributes.find(a => a.elementId === 'A90').calculated.elements, ['#/Attributes/A24'], 'Berechnung unverändert');

  // 5) ohne entitätsgebundene Verweise: keine Rückfrage
  await move('#/Attributes/A4', '#/Entities/E3', null);
  d = JSON.parse(await snapshot());
  assert.strictEqual(d.Attributes.find(a => a.elementId === 'A4').parent, '#/Entities/E3');
  assert.strictEqual(d.Attributes.find(a => a.elementId === 'A4').unknownProp, 1, 'unbekannte Eigenschaft bleibt');

  // 6) Teil einer Gruppen-Domäne, das ihr key ist → Entität: key der Gruppe wird entfernt
  t = await move('#/Attributes/G1', '#/Entities/E3', 'ok');
  assert.match(t, /key der Gruppen-Domäne „Telefon“/);
  d = JSON.parse(await snapshot());
  assert.strictEqual('key' in d.Domains.find(x => x.elementId === 'D-TEL'), false);

  const r1 = await ev(() => {
    const out = {}, M = AE.model;
    // Umbenennen zieht Schlüssel-Verweise nach
    out.rename = M.rename('#/Attributes/A2', 'A2x');
    out.keyRef = M.state.doc.Entities.find(x => x.elementId === 'E1').keys[0].elements;
    // Anlegen in Lektor
    AE.app.createAttribute('#/Entities/E3');
    const k = AE.app.selected();
    out.created = M.entry(k).obj;
    return out;
  });
  assert.strictEqual(r1.rename, null);
  assert.deepStrictEqual(r1.keyRef, ['#/Attributes/A2x', '#/Attributes/A3']);
  assert.strictEqual(r1.created.parent, '#/Entities/E3');

  // 7) Löschen mit Rückfrage: A3 Geburtsdatum (in E1-key)
  await ev(() => AE.app.select('#/Attributes/A3'));
  await p.waitForTimeout(60);
  await p.click('.insp .btn-del:not(.sel-add)');
  await p.waitForTimeout(100);
  t = await p.$eval('.modal', m => m.innerText);
  assert.match(t, /Eintrag im Schlüssel „E1-key“/);
  await p.click('.modal [data-act="ok"]');
  await p.waitForTimeout(100);
  d = JSON.parse(await snapshot());
  assert.ok(!d.Attributes.some(a => a.elementId === 'A3'), 'gelöscht');
  assert.deepStrictEqual(d.Entities.find(x => x.elementId === 'E1').keys[0].elements, ['#/Attributes/A2x']);

  // 8) Oberfläche: Klick auf Attributzeile, Tooltip
  await ev(() => AE.app.showEntity('#/Entities/E5'));
  await p.waitForTimeout(500);
  const row = await p.$('.d-row[data-key="#/Attributes/A16"]');
  const bb = await row.boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await p.waitForTimeout(150);
  assert.match(await p.$eval('.cv-tip', x => x.innerText), /Buch-Edition\.Titelnummer/, 'Tooltip');
  await p.mouse.down(); await p.mouse.up();
  await p.waitForTimeout(300);
  assert.strictEqual(await ev(() => AE.app.selected()), '#/Attributes/A16', 'Klick wählt das Attribut');
  assert.match(await p.$eval('.insp', x => x.innerText), /E5-key/, 'Abhängigkeiten nennen den Schlüssel');

  // 9) Undo bis zum Original
  const undo = await ev(() => { const M = AE.model; while (M.state.undo.length) M.undo(); return AE.io.serialize(); });
  assert.strictEqual(undo === fix, true, 'Undo bis zum Original');

  // 10) Subtyp, Rolle, weder noch
  const kinds = await ev(t => {
    const d = JSON.parse(t);
    const rel = (id, sub, sup, supMand) => ({ elementId: id, fwd: { entity: sub, assocText: 'ist', cardinality: '1', mandatory: true, inherits: true }, bwd: { entity: sup, assocText: null, cardinality: '1', mandatory: supMand } });
    d.Entities = ['S', 'A', 'B', 'C'].map(x => ({ elementId: x, name: x })); d.Attributes = []; d.Domains = []; delete d.Diagrams;
    const E = x => '#/Entities/' + x, run = rels => { d.Relations = rels; AE.io.parse(JSON.stringify(d), 'k.json', null); return AE.model.list('Relations').map(r => r.kind).join(); };
    return [run([rel('R1', E('A'), E('S'), true)]), run([rel('R1', E('A'), E('S'), true), rel('R2', E('B'), E('S'), true), rel('R3', E('C'), E('S'), false)])];
  }, fix);
  assert.deepStrictEqual(kinds, ['sub', 'open,open,role']);
  await ev(() => AE.app.showEntity('#/Entities/S')); await p.waitForTimeout(200);
  assert.deepStrictEqual(await p.$$eval('.d-edge-gen', x => x.map(e => e.getAttribute('class').split('k-')[1] + ':' + e.querySelector('text').textContent)), ['open:erbt, weder noch', 'open:erbt, weder noch', 'role:is Role of']);
  assert.match(await p.$eval('.insp', x => x.innerText), /has Roles[\s\S]*keinem Bogen/);
  assert.deepStrictEqual(errs, [], 'keine Skriptfehler');
  console.log('OK – alle Prüfungen bestanden');
  await b.close();
})().catch(e => { console.error('FEHLER:', e.message); process.exit(1); });
