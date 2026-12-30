/*
 * validator.test.js – vergleicht den Browser-Validator (common/js/schemaValidator.js) mit Python jsonschema
 * (Draft202012Validator, Referenzimplementierung) an gezielt verfälschten Varianten von test-systems.json,
 * mit Schwerpunkt auf dem, was dieser Editor schreibt: Systems, systemRelations, DataFlows, Categories, Diagrams.
 *
 * Aufruf (nach build.py):  node tests/validator.test.js
 * Voraussetzung: python3 mit jsonschema >= 4.18 (wie metamodel-spec/validation).
 */
const path = require('path'), { execFileSync } = require('child_process');
global.window = global;
global.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) };
const load = p => require(path.join(__dirname, '..', p));
load('../common/js/util.js'); load('../common/js/schemaValidator.js'); load('src/generated/schemas.js');

const ROOT = 'SystemLandscape-schema.json';
const clone = o => JSON.parse(JSON.stringify(o));
const cases = [];
const mut = (name, fn) => { const d = clone(SL.example.data); fn(d); cases.push({ name, doc: d }); };
const sys = (d, t, f) => d.Systems.find(x => x.systemType === t && (!f || f(x)));
const rel = d => d.Systems.find(x => (x.systemRelations || []).length).systemRelations[0];
const impl = d => d.Systems.find(x => (x.implements || []).length).implements[0];
const flow = d => d.DataFlows[0];
const dia = d => d.Diagrams[0];
mut('Original', () => {});
mut('ohne Systems', d => { delete d.Systems; });
mut('System ohne systemType', d => { delete d.Systems[0].systemType; });
mut('systemType unbekannt', d => { d.Systems[0].systemType = 'Server'; });
mut('System unbekannte Eig.', d => { d.Systems[0].color = 'red'; });
mut('Module ohne parent', d => { delete sys(d, 'Module').parent; });
mut('Interface ohne parent', d => { delete sys(d, 'Interface').parent; });
mut('ApplicationGroup mit parent', d => { sys(d, 'ApplicationGroup').parent = '#/Systems/X'; });
mut('Application mit parent', d => { sys(d, 'Application').parent = '#/Systems/X'; });
mut('Host mit parent', d => { sys(d, 'Host').parent = '#/Systems/X'; });
mut('Datastore mit platformType', d => { sys(d, 'Datastore').platformType = 'database'; });
mut('platformType falsch', d => { sys(d, 'Platform').platformType = 'cloud'; });
mut('isVirtual Text', d => { sys(d, 'Host').isVirtual = 'ja'; });
mut('Application mit IPaddress', d => { sys(d, 'Application').IPaddress = '1.2.3.4'; });
mut('Interface protocol leer', d => { sys(d, 'Interface').protocol = ''; });
mut('category auf System', d => { d.Systems[0].category = '#/Systems/X'; });
mut('category extern', d => { d.Systems[0].category = 'x.json#/Categories/C1'; });
mut('variantOf auf Kategorie', d => { d.Systems[0].variantOf = '#/Categories/C'; });
mut('Beziehung ohne to', d => { delete rel(d).to; });
mut('Beziehung ohne Typ', d => { delete rel(d).relationType; });
mut('Beziehung Typ falsch', d => { rel(d).relationType = 'calls'; });
mut('Beziehung mit name', d => { rel(d).name = 'x'; });
mut('Beziehung mit elementId', d => { rel(d).elementId = 'R1'; });
mut('Beziehung auf Kategorie', d => { rel(d).to = '#/Categories/C'; });
mut('implements transient führend', d => { Object.assign(impl(d), { dataRole: 'transient', authoritative: true }); });
mut('implements transient', d => { const i = impl(d); i.dataRole = 'transient'; delete i.authoritative; });
mut('implements ohne data', d => { delete impl(d).data; });
mut('Fluss ohne from', d => { delete flow(d).from; });
mut('Fluss auf Kategorie', d => { flow(d).to = '#/Categories/C'; });
mut('Fluss auf Datenfluss', d => { flow(d).to = '#/DataFlows/C'; });
mut('Fluss bidirectional Text', d => { flow(d).bidirectional = 'yes'; });
mut('Fluss dataelements falsch', d => { flow(d).dataelements = ['#/Systems/X']; });
mut('Kategorie ohne categoryType', d => { delete d.Categories[0].categoryType; });
mut('Diagramm ohne scope', d => { delete dia(d).scope; });
mut('Diagramm ohne nodes', d => { delete dia(d).nodes; });
mut('Knoten nodeType falsch', d => { dia(d).nodes[0].nodeType = 'star'; });
mut('Knoten hexagon, collapsed', d => { Object.assign(dia(d).nodes[0], { nodeType: 'hexagon', collapsed: true }); });
mut('Knoten fremde Eig.', d => { dia(d).nodes[0].x = 3; });
mut('Kante gültig', d => { dia(d).edges = [{ elementRef: '#/DataFlows/X', startPoint: { anchor: { side: 'E', pos: 50, auto: true }, lineEndType: 'none', labelPos: { x: 1, y: 2 } }, endPoint: { anchor: { side: 'W', pos: 50, auto: true }, lineEndType: 'filled triangle arrow' }, route: [{ point: { x: 1, y: 2 }, lineType: 'solid' }] }]; });
mut('Kante ohne endPoint', d => { dia(d).edges = [{ elementRef: '#/DataFlows/X', startPoint: { anchor: { side: 'E', pos: 50 }, lineEndType: 'none' } }]; });

const v = FY.schemaValidator.create(Object.values(SL.schemas));
const js = cases.map(c => v.validate(c.doc, ROOT));
const py = `
import json, sys
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
data = json.load(sys.stdin)
reg = Registry().with_resources([(k, Resource.from_contents(s)) for k, s in data["schemas"].items()])
val = Draft202012Validator(data["schemas"]["${ROOT}"], registry=reg)
print(json.dumps([val.is_valid(c) for c in data["cases"]]))
`;
const pyRes = JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify({ schemas: SL.schemas, cases: cases.map(c => c.doc) }) }).toString());
let fail = 0;
cases.forEach((c, i) => {
  const jv = js[i].length === 0, pv = pyRes[i];
  if (jv !== pv) fail++;
  console.log(`${jv === pv ? 'OK  ' : 'FAIL'} ${c.name.padEnd(32)} js=${jv ? 'gültig' : 'ungültig'} py=${pv ? 'gültig' : 'ungültig'}` + (js[i].length ? `  | ${js[i].slice(0, 2).map(e => e.path + ': ' + e.message).join(' ; ').slice(0, 160)}` : ''));
});
console.log(`\n${cases.length - fail}/${cases.length} Fälle stimmen mit jsonschema überein`);
process.exit(fail ? 1 : 0);
