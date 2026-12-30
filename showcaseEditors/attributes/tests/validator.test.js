/*
 * validator.test.js – vergleicht den Browser-Validator (common/js/schemaValidator.js) mit Python jsonschema
 * (Draft202012Validator, Referenzimplementierung) an gezielt verfälschten Varianten des Verlag-Beispiels,
 * mit Schwerpunkt auf Attributes (allOf + unevaluatedProperties, Verweis-Muster) und Entities.keys.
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
const base = AE.example.data;
const clone = o => JSON.parse(JSON.stringify(o));
const att = (d, id) => d.Attributes.find(x => x.elementId === id);
const ent = (d, id) => d.Entities.find(x => x.elementId === id);
const cases = [];
const mut = (name, fn) => { const d = clone(base); fn(d); cases.push({ name, doc: d }); };
mut('Original', () => {});
mut('Attribut ohne parent', d => { delete att(d, 'A1').parent; });
mut('parent auf Relation', d => { att(d, 'A1').parent = '#/Relations/R1'; });
mut('parent auf Domäne', d => { att(d, 'A1').parent = '#/Domains/D1'; });
mut('parent extern', d => { att(d, 'A1').parent = 'other.json#/Entities/E1'; });
mut('parent ohne #', d => { att(d, 'A1').parent = 'E1'; });
mut('domain auf Entität', d => { att(d, 'A1').domain = '#/Entities/E1'; });
mut('domain extern', d => { att(d, 'A1').domain = 'Basic Domains.json#/Domains/DOMA-02'; });
mut('mandatory als Text', d => { att(d, 'A1').mandatory = 'ja'; });
mut('displaySeq -1', d => { att(d, 'A1').displaySeq = -1; });
mut('displaySeq 1.5', d => { att(d, 'A1').displaySeq = 1.5; });
mut('displaySeq 3', d => { att(d, 'A1').displaySeq = 3; });
mut('defaultValue null', d => { att(d, 'A1').defaultValue = null; });
mut('defaultValue Objekt', d => { att(d, 'A1').defaultValue = { a: 1 }; });
mut('defaultValue false', d => { att(d, 'A1').defaultValue = false; });
mut('calculated lokal', d => { att(d, 'A1').calculated = { formulae: 'x', elements: ['#/Attributes/A2'] }; });
mut('calculated extern', d => { att(d, 'A1').calculated = { elements: ['x.json#/Attributes/A2'] }; });
mut('calculated auf Domäne', d => { att(d, 'A1').calculated = { elements: ['#/Domains/D1'] }; });
mut('calculated fremde Eig.', d => { att(d, 'A1').calculated = { formulae: 'x', foo: 1 }; });
mut('calculated formulae Zahl', d => { att(d, 'A1').calculated = { formulae: 1 }; });
mut('Attribut unbekannte Eig.', d => { att(d, 'A1').color = 'red'; });
mut('Attribut $comment', d => { att(d, 'A1').$comment = 'x'; });
mut('Attribut ohne name', d => { delete att(d, 'A1').name; });
mut('shortDescr Zahl', d => { att(d, 'A1').shortDescr = 3; });
mut('examples null', d => { att(d, 'A1').examples.push(null); });
mut('Flags alle', d => { Object.assign(att(d, 'A1'), { descriptive: true, historicised: false, translated: true, repeated: false, encrypted: true }); });
mut('Key mit fremder Eig.', d => { ent(d, 'E1').keys[0].unique = true; });
mut('Key name leer', d => { ent(d, 'E1').keys[0].name = ''; });
mut('Key Element auf Entität', d => { ent(d, 'E1').keys[0].elements.push('#/Entities/E2'); });
mut('Key ohne elements', d => { delete ent(d, 'E1').keys[0].elements; });
mut('Key Element extern', d => { ent(d, 'E1').keys[0].elements.push('x.json#/Attributes/A9'); });
mut('elementId mit Slash', d => { att(d, 'A1').elementId = 'A/1'; });
mut('status falsch', d => { att(d, 'A1').status = 'draft'; });

const v = FY.schemaValidator.create(Object.values(AE.schemas));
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
const pyRes = JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify({ schemas: AE.schemas, cases: cases.map(c => c.doc) }) }).toString());
let fail = 0;
cases.forEach((c, i) => {
  const jv = js[i].length === 0, pv = pyRes[i].length === 0;
  if (jv !== pv) fail++;
  console.log(`${jv === pv ? 'OK  ' : 'FAIL'} ${c.name.padEnd(30)} js=${jv ? 'gültig' : 'ungültig'} py=${pv ? 'gültig' : 'ungültig'}` +
    (js[i].length ? `  | ${js[i].slice(0, 2).map(e => e.path + ': ' + e.message).join(' ; ')}` : ''));
});
console.log(`\n${cases.length - fail}/${cases.length} Fälle stimmen mit jsonschema überein`);
process.exit(fail ? 1 : 0);
