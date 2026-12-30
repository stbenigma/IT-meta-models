/*
 * validator.test.js – vergleicht den Browser-Validator (common/js/schemaValidator.js) mit Python jsonschema
 * (Draft202012Validator, Referenzimplementierung) an gezielt verfälschten Varianten des Verlag-Beispiels,
 * mit Schwerpunkt auf dem, was dieser Editor schreibt: Entities, Relations (RelationEnd) und Diagrams (Nodes, Edges).
 *
 * Aufruf (nach build.py):  node tests/validator.test.js
 * Voraussetzung: python3 mit jsonschema >= 4.18 (wie metamodel-spec/validation).
 */
const path = require('path'), { execFileSync } = require('child_process');
global.window = global;
global.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) };
const load = p => require(path.join(__dirname, '..', p));
load('../common/js/util.js'); load('../common/js/schemaValidator.js'); load('src/generated/schemas.js');

const ROOT = 'InformationModel-schema.json';
const base = IM.example.data;
const clone = o => JSON.parse(JSON.stringify(o));
const ent = (d, id) => d.Entities.find(x => x.elementId === id);
const rel = (d, id) => d.Relations.find(x => x.elementId === id);
const dia = d => d.Diagrams[0];
const cases = [];
const mut = (name, fn) => { const d = clone(base); fn(d); cases.push({ name, doc: d }); };
mut('Original', () => {});
mut('Entität ohne name', d => { delete ent(d, 'E1').name; });
mut('Entität unbekannte Eig.', d => { ent(d, 'E1').color = 'red'; });
mut('keys leer', d => { ent(d, 'E1').keys = []; });
mut('synonyms Zahl', d => { ent(d, 'E1').synonyms = [1]; });
mut('category extern', d => { ent(d, 'E1').category = 'x.json#/Categories/C1'; });
mut('Relation ohne bwd', d => { delete rel(d, 'R1').bwd; });
mut('Relation mit name', d => { rel(d, 'R1').name = 'schreibt'; });
mut('Ende cardinality N', d => { rel(d, 'R1').fwd.cardinality = 'N'; });
mut('Ende assocText null', d => { rel(d, 'R1').fwd.assocText = null; });
mut('Ende arcNumber 1.5', d => { rel(d, 'R1').fwd.arcNumber = 1.5; });
mut('Ende unbekannte Eig.', d => { rel(d, 'R1').fwd.color = 'red'; });
mut('Ende entity auf Attribut', d => { rel(d, 'R1').fwd.entity = '#/Attributes/A1'; });
mut('Ende historicised', d => { rel(d, 'R1').fwd.historicised = true; });
mut('Diagramm ohne scope', d => { delete dia(d).scope; });
mut('Diagramm ohne nodes', d => { delete dia(d).nodes; });
mut('Diagramm scope falsch', d => { dia(d).scope = 'some'; });
mut('view attributes falsch', d => { dia(d).view.attributes = 'keys'; });
mut('Knoten ohne elementRef', d => { delete dia(d).nodes[0].elementRef; });
mut('Knoten setSize', d => { dia(d).nodes[0].setSize = { w: 300, h: 200 }; });
mut('Knoten size negativ', d => { dia(d).nodes[0].size = { w: -1, h: 20 }; });
mut('Knoten collapsed', d => { dia(d).nodes[6].collapsed = true; });
mut('Knoten fremde Eig.', d => { dia(d).nodes[0].x = 3; });
mut('Kante ohne endPoint', d => { delete dia(d).edges[0].endPoint; });
mut('Kante anchor ohne pos', d => { delete dia(d).edges[0].startPoint.anchor.pos; });
mut('Kante anchor pos 120', d => { dia(d).edges[0].startPoint.anchor.pos = 120; });
mut('Kante anchor side X', d => { dia(d).edges[0].startPoint.anchor.side = 'X'; });
mut('Kante ohne lineEndType', d => { delete dia(d).edges[0].startPoint.lineEndType; });
mut('Kante lineType falsch', d => { dia(d).edges[0].startPoint.lineType = 'wavy'; });
mut('Kante route leer', d => { dia(d).edges[0].route = []; });
mut('Kante route ohne lineType', d => { dia(d).edges[0].route = [{ point: { x: 1, y: 2 } }]; });
mut('Kante route gültig', d => { dia(d).edges[0].route = [{ point: { x: 1, y: 2 }, lineType: 'dashed' }]; });
mut('Kante fremde Eig.', d => { dia(d).edges[0].bends = []; });
mut('additionalProps acceptedFindings', d => { d.additionalProps = [{ acceptedFindings: ['noEx:E7'] }]; });

const v = FY.schemaValidator.create(Object.values(IM.schemas));
const js = cases.map(c => v.validate(c.doc, ROOT));
const py = `
import json, sys
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
data = json.load(sys.stdin)
reg = Registry().with_resources([(k, Resource.from_contents(s)) for k, s in data["schemas"].items()])
val = Draft202012Validator(data["schemas"]["${ROOT}"], registry=reg)
print(json.dumps([sorted({"/" + "/".join(map(str, e.absolute_path)) for e in val.iter_errors(c)}) for c in data["cases"]]))
`;
const pyRes = JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify({ schemas: IM.schemas, cases: cases.map(c => c.doc) }) }).toString());
let fail = 0;
cases.forEach((c, i) => {
  const jv = js[i].length === 0, pv = pyRes[i].length === 0;
  if (jv !== pv) fail++;
  console.log(`${jv === pv ? 'OK  ' : 'FAIL'} ${c.name.padEnd(32)} js=${jv ? 'gültig' : 'ungültig'} py=${pv ? 'gültig' : 'ungültig'}` +
    (js[i].length ? `  | ${js[i].slice(0, 2).map(e => e.path + ': ' + e.message).join(' ; ')}` : ''));
});
console.log(`\n${cases.length - fail}/${cases.length} Fälle stimmen mit jsonschema überein`);
process.exit(fail ? 1 : 0);
