/*
 * editor.test.js – Funktionstest im echten Browser (Playwright/Chromium) gegen dist/SystemLandscape-Editor.html.
 *
 *   node tests/editor.test.js            (nach build.py; braucht das npm-Paket playwright mit Chromium)
 *
 * Prüft an test-systems.json: Laden/Speichern ohne inhaltliche Änderung (Reihenfolge der Eigenschaften bleibt, Einrückung 2); Kästen liegen geometrisch in ihrem parent bzw. ihrer
 * Kategorie und Geschwister überlappen nicht; Formen je Systemtyp verschieden; Auswahl, Fokus, Suche; Umhängen durch
 * Ziehen (automatisch und in gespeichertem Diagramm); verweigertes Ablegen; Anlegen per Doppelklick; Verbinden über den
 * Griff; Datenfluss umhängen; Andockpunkt; Umbenennen; Löschen mit Aufräumen; Varianten; Undo bis zum Ausgangszustand;
 * nach jeder Aktion schemagültig; keine Skriptfehler.
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const DIST = path.join(__dirname, '..', 'dist', 'SystemLandscape-Editor.html');
const FILE = path.join(__dirname, '..', '..', '..', 'metamodel-spec', 'testfiles', 'test-filesmodel', 'test-systems.json');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1700, height: 1050 } });
  p.setDefaultTimeout(5000);
  const errs = [];
  p.on('pageerror', e => errs.push(e.stack));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', d => d.accept('Umbenannt'));
  await p.goto('file://' + DIST);
  await p.waitForTimeout(400);
  const text = JSON.stringify(JSON.parse(fs.readFileSync(FILE, 'utf8')), null, 2) + '\n';   // die Datei selbst ist von Hand umbrochen
  const wait = ms => p.waitForTimeout(ms || 450);
  const doc = () => p.evaluate(() => JSON.parse(JSON.stringify(SL.model.state.doc)));
  const ok = m => console.log('OK  ', m);
  const sys = (d, id) => d.Systems.find(x => x.elementId === id);
  /** Schlüssel → Bildschirmrechteck */
  const box = key => p.evaluate(k => {
    const q = SL.diagram.layout().boxes.get(k), ctm = document.querySelector('svg g.world').getScreenCTM(), pt = (x, y) => new DOMPoint(x, y).matrixTransform(ctm);
    const a = pt(q.x, q.y), c = pt(q.x + q.w, q.y + q.h);
    return { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y, k: ctm.a };
  }, key);
  const show = async key => { await p.evaluate(k => SL.app.pick(k), key); await wait(); };
  const drag = async (a, z) => { await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + z.x) / 2, (a.y + z.y) / 2, { steps: 5 }); await p.mouse.move(z.x, z.y, { steps: 5 }); await p.mouse.up(); await wait(); };
  const valid = async what => {
    const v = await p.evaluate(() => FY.schemaValidator.create(Object.values(SL.schemas)).validate(JSON.parse(SL.io.serialize()), SL.config.rootSchema).map(e => e.path + ': ' + e.message));
    assert.deepStrictEqual(v, [], 'schemagültig: ' + what);
    const bad = await p.evaluate(() => SL.checks.run().filter(f => f.level === 'error').map(f => f.message));
    assert.deepStrictEqual(bad, [], 'keine Fehler: ' + what);
  };
  /** Geometrie des gezeigten Diagramms: Kinder im Kasten, Geschwister ohne Überlappung */
  const geometry = () => p.evaluate(() => {
    const L = SL.diagram.layout(), out = [], M = SL.model;
    const inside = (a, c) => c.x >= a.x && c.y >= a.y && c.x + c.w <= a.x + a.w && c.y + c.h <= a.y + a.h;
    const over = (a, c) => a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h;
    const groups = new Map();
    for (const k of L.order) { const x = M.entry(k), par = L.parentOf(x); if (par && L.boxes.has(par.key) && !inside(L.boxes.get(par.key), L.boxes.get(k))) out.push(`${k} ausserhalb von ${par.key}`); const g = par ? par.key : ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(k); }
    for (const list of groups.values()) list.forEach((a, i) => list.slice(i + 1).forEach(c => { if (over(L.boxes.get(a), L.boxes.get(c))) out.push(`${a} überlappt ${c}`); }));
    return out;
  });

  // Laden, Speichern, Anordnung, Formen
  assert.ok(!/null|undefined/.test(await p.evaluate(() => document.body.innerText))); ok('Startansicht ohne Modell');
  assert.strictEqual(await p.evaluate(t => { SL.io.parse(t, 'test-systems.json', null); return SL.io.serialize() === t; }, text), true); ok('Laden/Speichern identisch');
  await wait(700);
  const cnt = await p.evaluate(() => [SL.diagram.layout().boxes.size, SL.model.list('Systems').length + SL.model.shownCats().length]);
  assert.strictEqual(cnt[0], cnt[1]); assert.deepStrictEqual(await geometry(), []); ok(`${cnt[0]} Kästen, Kinder im Kasten, keine Überlappung`);
  const looks = await p.evaluate(() => SL.fields.systemTypes().map(t => { const s = SL.shapes.type(t); return s.shape + '|' + s.dash; }));
  assert.strictEqual(new Set(looks).size, 7); ok('7 Systemtypen, 7 verschiedene Darstellungen');
  assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.d-cbg:not(.d-node) rect[rx="12"]').length > 0), true); ok('Kategorien als Rechteck mit abgerundeten Ecken');

  // Auswahl per Klick, Suche, Fokus
  await show('#/Systems/SYS-PIM');
  let q = await box('#/Systems/SYS-PIM');
  await p.keyboard.press('Escape'); await p.mouse.click(q.x + 40, q.y + 15); await wait();
  assert.strictEqual(await p.evaluate(() => SL.app.selected()), '#/Systems/SYS-PIM'); ok('Klick wählt aus');
  const c0 = await p.evaluate(() => { const r = document.querySelector('.canvas-svg').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 + 30 }; });
  await p.fill('.side-search-inp', 'abacus'); await wait(100);
  assert.ok(await p.locator('.ent-item').count() >= 2);
  await p.locator('.ent-item').first().click(); await wait(600);
  q = await box(await p.evaluate(() => SL.app.selected()));
  assert.ok(Math.abs(q.x + q.w / 2 - c0.x) < 3 && Math.abs(q.y + q.h / 2 - c0.y) < 3); ok('Suche, Klick zentriert im Diagramm');
  await p.fill('.side-search-inp', ''); await show('#/Systems/SYS-PIM');
  q = await box('#/Systems/SYS-PIM'); await p.mouse.dblclick(q.x + 40, q.y + 15); await wait(700);
  const foc = await p.evaluate(() => { const d = SL.app.diagram(), M = SL.model, x = M.entry('#/Systems/SYS-PIM'), L = SL.diagram.layout(); return { focus: !!d.focus, all: [...M.inner(x), ...M.outer(x)].every(y => L.members.has(y)), n: L.members.size }; });
  assert.ok(foc.focus && foc.all && foc.n < cnt[0]); assert.deepStrictEqual(await geometry(), []); ok(`Doppelklick: Fokus zeigt ${foc.n} von ${cnt[0]} Kästen`);
  await p.evaluate(() => SL.app.setFocus(false)); await wait(700);
  assert.strictEqual(await p.evaluate(t => SL.io.serialize() === t, text), true); ok('Ansehen ändert die Datei nicht');

  // Automatische Ansicht: in anderen Kasten ziehen
  const step = async (name, fn) => { const undo = await p.evaluate(() => SL.model.state.undo.length); await fn(); await valid(name); assert.strictEqual(await p.evaluate(() => SL.model.state.undo.length), undo + 1, name + ': ein Undo-Schritt'); ok(name); };
  await show('#/Systems/SYS-DAM'); let pim = await box('#/Systems/SYS-PIM'), dam = await box('#/Systems/SYS-DAM');
  await step('Applikation in eine andere ziehen setzt parent', async () => {
    await drag({ x: dam.x + 30, y: dam.y + dam.h - 8 }, { x: pim.x + 8, y: pim.y + pim.h - 6 });
    const d = await doc(); assert.strictEqual(sys(d, 'SYS-DAM').parent, '#/Systems/SYS-PIM'); assert.strictEqual(d.Diagrams.length, 1);
  });
  assert.deepStrictEqual(await geometry(), []);
  await p.keyboard.press('Control+z'); await wait();
  assert.strictEqual(await p.evaluate(t => SL.io.serialize() === t, text), true); ok('Undo stellt die Datei wieder her');

  // Module ausserhalb ablegen: verweigert
  const mod = await p.evaluate(() => SL.model.list('Systems').find(x => x.type === 'Module' && x.container && x.container.id === 'SYS-PIM' && !x.kids.length).key);
  await show(mod); q = await box(mod); await p.keyboard.press('Escape');
  await p.evaluate(() => SL.diagram.fit()); await wait(); q = await box(mod);
  const lay = await box(await p.evaluate(() => SL.diagram.layout().order[0]));
  await drag({ x: q.x + 10, y: q.y + q.h - 5 }, { x: lay.x + lay.w / 2, y: lay.y - 25 });
  assert.strictEqual(await p.evaluate(t => SL.io.serialize() === t, text), true); ok('Module ohne parent wird verweigert');

  // Verschieben in der automatischen Ansicht → gespeichertes Diagramm
  await p.evaluate(() => SL.app.setFocus && SL.diagram.fit()); await show('#/Systems/SYS-DAM'); dam = await box('#/Systems/SYS-DAM');
  await step('Verschieben legt ein Diagramm an', async () => {
    await drag({ x: dam.x + 30, y: dam.y + dam.h - 8 }, { x: dam.x + 34, y: dam.y + dam.h + 2 });
    const d = await doc(); assert.strictEqual(d.Diagrams.length, 2); assert.strictEqual(d.Diagrams[1].nodes.length, cnt[0]);
    const now = await box('#/Systems/SYS-DAM'); assert.ok(Math.abs(now.x - dam.x - 4) < 2 && Math.abs(now.y - dam.y - 10) < 2, 'Kasten bleibt, wo er abgelegt wurde');
  });
  await step('Umhängen im gespeicherten Diagramm', async () => {
    dam = await box('#/Systems/SYS-DAM');
    pim = await box('#/Systems/SYS-PIM');
    await drag({ x: dam.x + 30, y: dam.y + dam.h - 8 }, { x: pim.x + pim.w - 6, y: pim.y + pim.h - 6 });
    assert.strictEqual(sys(await doc(), 'SYS-DAM').parent, '#/Systems/SYS-PIM');
  });
  assert.deepStrictEqual(await geometry(), []); ok('Nachbarn weichen dem gewachsenen Kasten aus');
  await step('Einklappen', async () => { await p.evaluate(() => SL.app.toggleCollapsed('#/Systems/SYS-PIM')); await wait(); assert.ok((await doc()).Diagrams[1].nodes.find(n => n.elementRef === '#/Systems/SYS-PIM').collapsed); });
  assert.ok(await p.evaluate(() => SL.diagram.geoms().some(g => g.a === '#/Systems/SYS-PIM' || g.b === '#/Systems/SYS-PIM'))); ok('Linien enden am eingeklappten Kasten');
  await p.keyboard.press('Control+z'); await wait();

  // Neues System per Doppelklick
  await show('#/Systems/SYS-DAM');
  const cat = await p.evaluate(() => SL.model.entry('#/Systems/SYS-PIM').container.key);
  await p.evaluate(k => SL.diagram.centerOn(k), cat); await wait();
  const cb = await box(cat);
  await p.keyboard.press('Escape');
  const n0 = (await doc()).Systems.length;
  await step('Neues System per Doppelklick', async () => {
    await p.mouse.dblclick(cb.x + 6 * cb.k, cb.y + cb.h - 30 * cb.k); await wait(200);
    await p.locator('.cv-pop .mm-item', { hasText: /^Application$/ }).click(); await wait(600);
    const d = await doc(); assert.strictEqual(d.Systems.length, n0 + 1); assert.strictEqual(d.Systems[n0].category, cat);
  });
  const neu = '#/Systems/' + (await doc()).Systems[n0].elementId;
  await p.keyboard.type('Preisrechner'); await p.keyboard.press('Tab'); await wait();
  assert.strictEqual((await doc()).Systems[n0].name, 'Preisrechner'); assert.deepStrictEqual(await geometry(), []); ok('Name getippt, keine Überlappung');

  // Verbinden über den Griff, mit Auswahl der Art
  const link = async (a, z, label) => {
    await p.evaluate(k => { SL.app.select(k); SL.diagram.fit(); }, a); await wait();
    const hd = await p.locator('.d-link rect').nth(1).boundingBox(), t = await box(z);
    await drag({ x: hd.x + hd.width / 2, y: hd.y + hd.height / 2 }, { x: t.x + t.w / 2, y: t.y + 8 * t.k });
    const pop = p.locator('.cv-pop .mm-item', { hasText: label }); if (await pop.count()) { await pop.first().click(); await wait(); }
  };
  await step('Datenfluss über den Griff', async () => { await link(neu, await p.evaluate(() => SL.model.list('Systems').find(x => x.obj.name === 'CRM').key), 'Datenfluss'); const f = (await doc()).DataFlows.at(-1); assert.strictEqual(f.from, neu); });
  const flowKey = '#/DataFlows/' + (await doc()).DataFlows.at(-1).elementId;
  await step('Beziehung „läuft auf“ über den Griff', async () => { await link(neu, await p.evaluate(() => SL.model.list('Systems').find(x => x.type === 'Platform' && !x.base).key), 'läuft auf'); assert.strictEqual(sys(await doc(), neu.slice(10)).systemRelations[0].relationType, 'runsOn'); });

  await step('parent im Formular ändern: Nachbarn weichen aus', async () => { await p.evaluate(k => SL.model.setProp(k, 'parent', '#/Systems/SYS-CRM'), neu); await wait(); assert.strictEqual(sys(await doc(), neu.slice(10)).parent, '#/Systems/SYS-CRM'); });
  assert.deepStrictEqual(await geometry(), []);

  // Datenfluss: Andockpunkt, umhängen an Interface (protocol fällt weg)
  await step('Andockpunkt setzen speichert eine Kante', async () => { await p.evaluate(k => SL.app.setLineEnd(k, 'a', null, { side: 'b', t: 0.25 }), flowKey); await wait(); const e = (await doc()).Diagrams[1].edges[0]; assert.deepStrictEqual([e.elementRef, e.startPoint.anchor.side, e.startPoint.anchor.pos], [flowKey, 'S', 25]); });
  await step('Rechtwinklige Führung', async () => { await p.evaluate(k => SL.app.setRouteMode(k, true), flowKey); await wait(); assert.ok((await doc()).Diagrams[1].edges[0].route.length); });
  await p.evaluate(k => SL.model.setProp(k, 'protocol', 'SFTP'), flowKey); await wait();
  await step('Umhängen an ein Interface entfernt protocol', async () => { await p.evaluate(k => SL.app.setLineEnd(k, 'b', SL.model.list('Systems').find(x => x.type === 'Interface').key, null), flowKey); await wait(); const f = (await doc()).DataFlows.at(-1); assert.ok(!('protocol' in f)); });

  // Umbenennen, Typ wechseln, Löschen
  await step('elementId ändern zieht Verweise nach', async () => { await p.evaluate(() => SL.model.rename('#/Systems/SYS-PIM', 'PIM-NEU')); await wait(); assert.ok(!JSON.stringify(await doc()).includes('#/Systems/SYS-PIM"')); });
  const before = await doc();
  const vari = before.Systems.filter(x => x.variantOf === '#/Systems/PIM-NEU').map(x => x.elementId);
  assert.ok(vari.length);
  await step('Löschen mit Modulen, Schnittstellen, Datenflüssen und Knoten', async () => {
    await p.evaluate(() => { SL.app.select('#/Systems/PIM-NEU'); }); await p.keyboard.press('Delete'); await wait(200);
    await p.click('.modal [data-act=ok]'); await wait();
    const d = await doc(); assert.ok(!JSON.stringify(d).includes('#/Systems/PIM-NEU'));
    assert.strictEqual(sys(d, 'SYS-DAM').parent, undefined, 'Applikation rückt nach aussen');
    assert.strictEqual(sys(d, vari[0]).description !== undefined, true, 'Variante übernimmt Geerbtes');
  });
  await p.evaluate(() => { SL.app.changeType(SL.model.list('Systems').find(x => x.type === 'Platform' && x.obj.platformType && !x.base && !x.variants.length).key, 'Datastore'); }); await wait(200);
  await p.click('.modal [data-act=ok]'); await wait(); await valid('Typ gewechselt'); ok('systemType wechseln entfernt typfremde Eigenschaften');

  // Ausschnitt, Aufnehmen und Entfernen
  await p.evaluate(() => SL.app.newDiagram('around', '#/Systems/SYS-DAM')); await wait(700); await valid('Ausschnitt'); assert.deepStrictEqual(await geometry(), []);
  const nd = (await doc()).Diagrams[2]; assert.ok(nd.nodes.length > 1 && nd.scope === 'selection'); ok(`Ausschnitt um ein System (${nd.nodes.length} Knoten)`);
  const miss = await p.evaluate(() => SL.model.list('Systems').find(x => !SL.dg.inDiagram(SL.app.diagram().obj, x)).key);
  await p.evaluate(k => SL.app.addToDiagram(k), miss); await wait(); await p.evaluate(k => SL.app.removeFromDiagram(k), miss); await wait();
  assert.strictEqual((await doc()).Diagrams[2].nodes.length, nd.nodes.length); ok('In den Ausschnitt aufnehmen und entfernen');

  // jedes Formular einmal zeichnen
  await p.evaluate(() => { for (const c of ['Systems', 'Categories', 'DataFlows', SL.model.REL]) SL.model.list(c).forEach(e => { SL.app.select(e.key); if (/\bnull\b|undefined|\[object/.test(document.querySelector('#insp').textContent)) throw new Error('Formular ' + e.key); }); SL.app.select(null); ['flows', 'findings', 'tree'].forEach(t => SL.sidebar.setTab(t)); });
  ok('Formulare aller Elemente');

  // Abgleich beim Speichern ist stabil; alles rückgängig
  assert.strictEqual(await p.evaluate(() => { SL.app.syncAll(); const a = SL.io.serialize(); SL.app.syncAll(); return a === SL.io.serialize(); }), true); await valid('Abgleich'); ok('Abgleich beim Speichern stabil');
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, await p.evaluate(() => SL.io.serialize()));
  assert.strictEqual(await p.evaluate(t => { while (SL.model.state.undo.length) SL.model.undo(); return SL.io.serialize() === t; }, text), true); ok('Alles rückgängig = Ausgangsdatei');
  await wait();
  assert.deepStrictEqual(errs, [], 'keine Skriptfehler'); ok('keine Skriptfehler');
  await b.close();
  console.log('\nalle Editor-Tests bestanden');
})().catch(e => { console.error('FAIL', e.stack); process.exit(1); });
