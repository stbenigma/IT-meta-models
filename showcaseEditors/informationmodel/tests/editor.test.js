/*
 * editor.test.js – Funktionstest im echten Browser (Playwright/Chromium) gegen dist/informationmodel-Editor.html.
 *
 *   node tests/editor.test.js            (nach build.py; braucht das npm-Paket playwright mit Chromium)
 *
 * Prüft: Laden/Speichern des Verlag-Beispiels byte-identisch; gespeicherte Knotengrössen werden reproduziert;
 * Klick wählt aus; Verschieben ändert position und zieht gespeicherte labelPos mit; Subtyp aus dem Obertyp ziehen
 * (mit Rückfrage, Vererbungsbeziehung wird gelöscht); Subtyp in eine andere Entität ziehen (neue Beziehung mit
 * inherits/inboxArc, ohne Bogen); Subtyp/Rolle/offen aus den Beziehungen; Bogen entsteht und entfällt; Undo; neue Beziehung über den Verbindungsgriff; Löschen mit Aufräumen (Beziehungen, Attribute,
 * Knoten, Kanten); neues Diagramm um eine Entität; nach Abgleich schemagültig (Browser-Validator); keine Skriptfehler.
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const HERE = __dirname;
const DIST = path.join(HERE, '..', 'dist', 'informationmodel-Editor.html');
const FILE = path.join(HERE, '..', '..', '..', 'metamodel-spec', 'testfiles', 'test-filesmodel', 'Verlag-Beispiel-aus-dem-Whitepaper.json');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', d => d.accept('Umbenannt'));
  await p.goto('file://' + DIST);
  await p.waitForTimeout(400);
  const verlag = fs.readFileSync(FILE, 'utf8');
  const wait = ms => p.waitForTimeout(ms || 200);
  const doc = () => p.evaluate(() => JSON.parse(JSON.stringify(IM.model.state.doc)));
  // Bildschirmrechteck einer Entität (auch Container, deren Rechteck im Hintergrund-Layer liegt)
  const box = key => p.evaluate(k => {
    const b = IM.diagram.layout().boxes.get(k), m = document.querySelector('svg g.world');
    const ctm = m.getScreenCTM(), pt = (x, y) => new DOMPoint(x, y).matrixTransform(ctm);
    const a = pt(b.x, b.y), c = pt(b.x + b.w, b.y + b.h);
    return { x: a.x, y: a.y, width: c.x - a.x, height: c.y - a.y };
  }, key);
  const node = (d, k) => d.Diagrams[0].nodes.find(n => n.elementRef === k);
  const edge = (d, k) => d.Diagrams[0].edges.find(e => e.elementRef === k);
  async function drag(from, to) {
    await p.mouse.move(from.x, from.y); await p.mouse.down();
    await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
    await p.mouse.move(to.x, to.y, { steps: 6 }); await p.mouse.up();
    await wait(300);
  }
  const ok = m => console.log('OK  ', m);

  // Laden/Speichern, Grössen
  const r0 = await p.evaluate(t => {
    IM.io.parse(t, 'Verlag-Beispiel-aus-dem-Whitepaper.json', null);
    const L = IM.diagram.layout(), s = k => { const b = L.boxes.get(k); return [Math.round(b.w), Math.round(b.h)]; };
    return { same: IM.io.serialize() === t, e1: s('#/Entities/E1'), e7: s('#/Entities/E7'), edges: IM.diagram.geoms().length };
  }, verlag);
  await wait(500);
  assert.strictEqual(r0.same, true, 'Laden/Speichern byte-identisch'); ok('Roundtrip byte-identisch');
  assert.deepStrictEqual(r0.e1, [198, 122]); assert.deepStrictEqual(r0.e7, [451, 192]); ok('Knotengrössen wie gespeichert');
  assert.strictEqual(r0.edges, 7); ok('7 Beziehungen gezeichnet');

  // Auswahl per Klick
  let bb = await box('#/Entities/E1');
  await p.mouse.click(bb.x + bb.width / 2, bb.y + 10); await wait();
  assert.strictEqual(await p.evaluate(() => IM.app.selected()), '#/Entities/E1'); ok('Klick wählt aus');

  // Verschieben
  let d0 = await doc();
  const pos0 = node(d0, '#/Entities/E1').position, lab0 = edge(d0, '#/Relations/R1').startPoint.labelPos;
  await drag({ x: bb.x + 20, y: bb.y + 10 }, { x: bb.x + 120, y: bb.y + 60 });
  let d1 = await doc();
  const pos1 = node(d1, '#/Entities/E1').position, lab1 = edge(d1, '#/Relations/R1').startPoint.labelPos;
  assert.ok(Math.abs(pos1.x - pos0.x) > 50 && Math.abs(pos1.y - pos0.y) > 20, 'E1 verschoben');
  assert.ok(lab0 && lab1 && (lab1.x !== lab0.x || lab1.y !== lab0.y), 'labelPos folgt');
  ok('Verschieben; labelPos folgt');

  // Subtyp E8 aus Obertyp E7 herausziehen → Rückfrage, R8 gelöscht, Knoten absolut
  bb = await box('#/Entities/E8');
  const e7 = await box('#/Entities/E7');
  await drag({ x: bb.x + 20, y: bb.y + 10 }, { x: e7.x + 20, y: e7.y + e7.height + 220 });
  assert.ok(await p.$('.modal'), 'Rückfrage erwartet');
  await p.click('.modal [data-act=ok]'); await wait(300);
  let d2 = await doc();
  assert.ok(!d2.Relations.some(r => r.elementId === 'R8'), 'R8 gelöscht');
  assert.ok(!d2.Diagrams[0].edges.some(e => e.elementRef === '#/Relations/R8'));
  ok('Subtyp herausziehen löscht Vererbung');
  await p.keyboard.press('Control+z'); await wait(300);
  assert.ok((await doc()).Relations.some(r => r.elementId === 'R8'), 'Undo stellt R8 wieder her'); ok('Undo');

  // E6 in E4 ziehen → neue Vererbungsbeziehung
  const nRel = (await doc()).Relations.length;
  bb = await box('#/Entities/E6'); const t4 = await box('#/Entities/E4');
  await drag({ x: bb.x + 20, y: bb.y + 10 }, { x: t4.x + t4.width / 2, y: t4.y + t4.height / 2 });
  if (await p.$('.modal')) { await p.click('.modal [data-act=ok]'); await wait(300); }
  let d3 = await doc();
  const sr = d3.Relations.find(r => [r.fwd, r.bwd].some(e => e.inherits && e.entity === '#/Entities/E6'));
  assert.ok(sr, 'Vererbungsbeziehung E6 → E4');
  const subEnd = sr.fwd.inherits ? sr.fwd : sr.bwd, supEnd = sr.fwd.inherits ? sr.bwd : sr.fwd;
  assert.strictEqual(supEnd.entity, '#/Entities/E4');
  assert.strictEqual(d3.Relations.length, nRel + 1);
  assert.strictEqual(supEnd.inboxArc, true, 'Obertyp-Ende ist Hauptgruppe (inboxArc)');
  assert.ok(!('arcNumber' in supEnd), 'einziger Subtyp: kein Bogen');
  ok(`Subtyp hineinziehen erzeugt Vererbung ${sr.elementId} (inboxArc, ohne Bogen)`);
  await p.keyboard.press('Control+z'); await wait(300);
  assert.strictEqual((await doc()).Relations.length, nRel); ok('Undo');

  // Neue Beziehung über Verbindungsgriff E3 → E6
  bb = await box('#/Entities/E3');
  await p.mouse.click(bb.x + bb.width / 2, bb.y + 10); await wait();
  const hd = await p.locator('g.d-ent[data-key="#/Entities/E3"] .d-link rect').nth(1).boundingBox();
  const t6 = await box('#/Entities/E6');
  await drag({ x: hd.x + 5, y: hd.y + 5 }, { x: t6.x + 30, y: t6.y + 30 });
  let d4 = await doc();
  const nr = d4.Relations[d4.Relations.length - 1];
  assert.deepStrictEqual([nr.fwd.entity, nr.bwd.entity], ['#/Entities/E3', '#/Entities/E6']);
  assert.ok(edge(d4, '#/Relations/' + nr.elementId), 'Kante angelegt');
  await p.keyboard.type('prüft'); await p.keyboard.press('Tab'); await wait();
  assert.strictEqual((await doc()).Relations.slice(-1)[0].fwd.assocText, 'prüft');
  ok('Beziehung über Griff, Verb eingetippt');

  // Löschen E3 mit Aufräumen
  await p.evaluate(() => IM.app.select('#/Entities/E3'));
  await p.keyboard.press('Delete'); await wait();
  await p.click('.modal [data-act=ok]'); await wait();
  let d5 = await doc();
  const refs = JSON.stringify(d5);
  assert.ok(!d5.Entities.some(e => e.elementId === 'E3'));
  assert.ok(!refs.includes('"#/Entities/E3"'), 'keine Verweise auf E3 mehr');
  ok('Löschen räumt Beziehungen, Attribute, Knoten und Kanten auf');

  // Neues Diagramm um E5
  const nDia = d5.Diagrams.length;
  await p.evaluate(() => IM.app.newDiagram('around', '#/Entities/E5')); await wait(400);
  let d6 = await doc();
  assert.strictEqual(d6.Diagrams.length, nDia + 1);
  const nd = d6.Diagrams[nDia];
  assert.ok(nd.nodes.some(n => n.elementRef === '#/Entities/E5') && nd.nodes.length > 1 && (nd.edges || []).length > 0);
  ok(`Diagramm um E5 (${nd.nodes.length} Knoten, ${nd.edges.length} Kanten)`);

  // Abgleich + Schema
  const v = await p.evaluate(() => {
    IM.app.syncAll();
    const d = JSON.parse(IM.io.serialize());
    return FY.schemaValidator.create(Object.values(IM.schemas)).validate(d, IM.config.rootSchema).map(e => e.path + ': ' + e.message);
  });
  assert.deepStrictEqual(v, [], 'schemagültig nach Abgleich'); ok('schemagültig nach Abgleich');

  // Diagramm-Menü: echte Mausklicks (die Fläche zum Schliessen darf das Menü nicht verdecken)
  const nDia2 = (await doc()).Diagrams.length;
  await p.click('button[title^="Diagramme: neu"]'); await wait();
  const it = await p.locator('.cv-pop .mm-item', { hasText: 'Duplizieren' }).boundingBox();
  await p.mouse.click(it.x + 20, it.y + it.height / 2); await wait(400);
  assert.strictEqual((await doc()).Diagrams.length, nDia2 + 1, 'Diagramm-Menü: Duplizieren');
  await p.click('button[title^="Diagramme: neu"]'); await wait();
  await p.mouse.click(5, 990); await wait();
  assert.strictEqual(await p.locator('.cv-pop').count(), 0, 'Klick daneben schliesst das Menü');
  ok('Diagramm-Menü bedienbar');

  // Supertyp-Zyklus: nur echte Zyklen, unabhängig von inboxArc
  const cyc = await p.evaluate(() => {
    const E = ['A', 'B', 'C', 'D'].map(x => ({ elementId: x, name: x }));
    const inh = (sub, sup, box) => ({ elementId: `R-${sub}-${sup}`, fwd: { entity: '#/Entities/' + sub, assocText: 'ist', inherits: true, cardinality: '1', mandatory: true },
      bwd: Object.assign({ entity: '#/Entities/' + sup, assocText: null, cardinality: '1', mandatory: true }, box ? { inboxArc: true, arcNumber: 1 } : {}) });
    const run = rels => {
      IM.io.parse(JSON.stringify({ $id: 'z.json', $schema: 'InformationModel-schema.json', elementId: 'Z', name: 'Z', modelType: 'InformationModel', Entities: E, Relations: rels }), 'z.json', null);
      return IM.app.findings().filter(f => f.level === 'error' && /Supertyp-Zyklus/.test(f.message)).map(f => f.key.split('/').pop()).sort().join('');
    };
    const out = {};
    for (const box of [false, true]) {
      out['Baum' + box] = run([inh('A', 'B', box), inh('B', 'C', box), inh('D', 'C', box)]);
      out['Raute' + box] = run([inh('A', 'B', box), inh('A', 'C', box), inh('B', 'D', box), inh('C', 'D', box)]);
      out['Zyklus' + box] = run([inh('A', 'B', box), inh('B', 'C', box), inh('C', 'A', box), inh('D', 'A', box)]);
    }
    out.gemischt = run([inh('A', 'B', true), inh('B', 'A', false)]);
    return out;
  });
  assert.deepStrictEqual(cyc, { Baumfalse: '', Rautefalse: '', Zyklusfalse: 'ABC', Baumtrue: '', Rautetrue: '', Zyklustrue: 'ABC', gemischt: 'AB' });
  ok('Supertyp-Zyklus: nur echte Zyklen');

  // Subtyp / Rolle / weder noch: nur aus den Beziehungen
  const loadRels = rels => p.evaluate(rels => {
    const E = ['S', 'A', 'B', 'C', 'D'].map(x => ({ elementId: x, name: x }));
    IM.io.parse(JSON.stringify({ $id: 'z.json', $schema: 'InformationModel-schema.json', elementId: 'Z', name: 'Z', modelType: 'InformationModel', Entities: E,
      Relations: rels.map(([id, sub, sup, supMand, arc, box]) => ({ elementId: id, fwd: { entity: '#/Entities/' + sub, assocText: 'ist', cardinality: '1', mandatory: true, inherits: true },
        bwd: Object.assign({ entity: '#/Entities/' + sup, assocText: 'ist', cardinality: '1', mandatory: supMand }, arc ? { arcNumber: arc } : {}, box ? { inboxArc: true } : {}) })),
      Diagrams: [{ elementId: 'D1', name: 'G', diagramType: 'Information model', scope: 'all', nodes: E.map((e, i) => ({ elementRef: '#/Entities/' + e.elementId, nodeType: 'rounded rectangle', position: { x: i * 400, y: 0 } })) }] }), 'z.json', null);
  }, rels);
  const kinds = () => p.evaluate(() => Object.fromEntries(IM.model.list('Relations').map(r => [r.id, r.kind])));
  const supOf = async id => (await doc()).Relations.find(r => r.elementId === id).bwd;
  await loadRels([['R1', 'A', 'S', true]]);
  assert.deepStrictEqual(await kinds(), { R1: 'sub' });
  await loadRels([['R1', 'A', 'S', true, 1], ['R2', 'B', 'S', true, 1], ['R3', 'C', 'S', true], ['R4', 'D', 'S', false], ['R5', 'D', 'A', false, 1], ['R6', 'D', 'B', false, 0, true]]);
  assert.deepStrictEqual(await kinds(), { R1: 'sub', R2: 'sub', R3: 'open', R4: 'role', R5: 'role', R6: 'open' });
  assert.deepStrictEqual(await p.evaluate(() => IM.app.findings().filter(f => /weder Subtyp noch Rolle/.test(f.message)).map(f => f.key)), ['#/Relations/R3', '#/Relations/R6']);
  await p.evaluate(() => IM.app.select('#/Entities/S')); await wait();
  assert.strictEqual(await p.locator('#insp [data-f=super]').count(), 0, 'kein Auswahlfeld Supertyp');
  const info = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#insp .inh-row')].map(e => [e.dataset.kind, e.querySelector('.lbl').textContent + ':' + [...e.querySelectorAll('.chip')].map(c => c.textContent)])));
  assert.deepStrictEqual(Object.keys(info), ['superOf', 'hasRoles', 'openSubs']);
  assert.strictEqual(info.superOf, 'is Supertype of:A,B'); assert.strictEqual(info.hasRoles, 'has Roles:D');
  assert.deepStrictEqual(await p.$$eval('#insp .relc', x => x.map(e => (e.querySelector('.relc-s > .muted') || {}).textContent)), ['is Supertype of', 'is Supertype of', 'vererbt an (weder Subtyp noch Rolle)', 'has Roles']);
  ok('Subtyp, Rolle und offene Vererbung abgeleitet und angezeigt, kein Supertyp-Feld');

  // Bogen entsteht beim zweiten Subtyp und entfällt beim letzten; im Kasten bleibt inboxArc
  await loadRels([]);
  await p.evaluate(() => { IM.model.setSupertype('#/Entities/A', '#/Entities/S'); });
  let e1 = await supOf('R1'); assert.ok(e1.inboxArc === true && !('arcNumber' in e1));
  await p.evaluate(() => { IM.model.setSupertype('#/Entities/B', '#/Entities/S'); });
  e1 = await supOf('R1'); assert.ok(e1.arcNumber === 1 && (await supOf('R2')).arcNumber === 1, 'Bogen für beide');
  await p.evaluate(() => IM.model.undo()); assert.ok(!('arcNumber' in await supOf('R1')), 'ein Undo-Schritt');
  await p.evaluate(() => { IM.model.redo(); IM.model.removeElements(['#/Entities/B']); });
  e1 = await supOf('R1'); assert.ok(e1.inboxArc === true && !('arcNumber' in e1), 'letzter Subtyp: Bogen entfällt');
  assert.deepStrictEqual(await kinds(), { R1: 'sub' });
  assert.deepStrictEqual(await p.evaluate(() => IM.app.findings().filter(f => f.level === 'error' && /schema/i.test(f.source || '')).map(f => f.message)), []);
  ok('Bogen entsteht mit dem zweiten Subtyp und entfällt beim letzten');

  // Linie in den Kasten: dieselbe Beziehung, kein Duplikat; Häkchen „im Kasten“ aus: Beziehung und Bogen bleiben
  await loadRels([['R1', 'A', 'S', true, 7], ['R2', 'B', 'S', true, 7], ['R3', 'C', 'S', false]]);
  const fire = (key, into) => p.evaluate(([key, into]) => { const L = IM.diagram.layout(), b = L.boxes.get(into || key); IM.app.dropEntity(key, { into, x: b.x + 20, y: b.y + (into ? 20 : 900) }, L); }, [key, into]);
  await fire('#/Entities/A', '#/Entities/S'); await wait();
  await p.click('.modal [data-act=ok]'); await wait(300);
  let q = await doc(); assert.strictEqual(q.Relations.length, 3);
  assert.ok((await supOf('R1')).inboxArc === true && (await supOf('R1')).arcNumber === 7 && (await supOf('R2')).arcNumber === 7);
  await fire('#/Entities/C', '#/Entities/S'); await wait();
  assert.ok(/Rolle wird Subtyp/.test(await p.textContent('.modal')));
  await p.click('.modal [data-act=ok]'); await wait(300);
  const e3 = await supOf('R3'); assert.ok(e3.mandatory === true && e3.inboxArc === true && e3.arcNumber === 7); assert.strictEqual((await doc()).Relations.length, 3);
  await p.evaluate(() => IM.app.select('#/Relations/R1')); await wait();
  await p.click('#insp [data-f=boxed]'); await wait();
  e1 = await supOf('R1'); assert.ok(!('inboxArc' in e1) && e1.arcNumber === 7); assert.strictEqual((await kinds()).R1, 'sub');
  ok('Hineinziehen verwendet die vorhandene Beziehung; „im Kasten“ ausschalten behält sie');
  // Herausziehen: abbrechen lässt alles, bestätigen löscht die Beziehung
  const before = JSON.stringify((await doc()).Relations);
  await fire('#/Entities/C', null); await wait();
  await p.click('.modal [data-act=cancel]'); await wait(); assert.strictEqual(JSON.stringify((await doc()).Relations), before);
  await fire('#/Entities/C', null); await wait(); await p.click('.modal [data-act=ok]'); await wait(300);
  assert.ok(!(await doc()).Relations.some(r => r.elementId === 'R3')); ok('Herausziehen löscht nur nach Bestätigung');

  assert.deepStrictEqual(errs, [], 'keine Skriptfehler'); ok('keine Skriptfehler');
  await b.close();
  console.log('\nalle Editor-Tests bestanden');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
