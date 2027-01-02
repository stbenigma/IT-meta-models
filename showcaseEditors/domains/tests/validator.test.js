/*
 * validator.test.js – vergleicht den Browser-Validator (common/js/schemaValidator.js) mit Python jsonschema
 * (Draft202012Validator, Referenzimplementierung) an gezielt verfälschten Varianten von „Basic Domains.json“,
 * mit Schwerpunkt auf Domains (oneOf je domainType + unevaluatedProperties) und Categories.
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
const base = DE.example.data;
const clone = o => JSON.parse(JSON.stringify(o));
const dom = (d, id) => d.Domains.find(x => x.elementId === id);
const examples = (d, id) => { const x = dom(d, id); if (!Array.isArray(x.examples)) x.examples = []; return x.examples; };
// Numerische Fälle an DOMA-03 (Number); DOMA-01 gibt es in „Basic Domains.json“ nicht mehr.
const cases = [];
const mut = (name, fn) => { const d = clone(base); fn(d); cases.push({ name, doc: d }); };
mut('Original', () => {});
mut('ohne Entities', d => { delete d.Entities; });
mut('Domain ohne domainType', d => { delete dom(d, 'DOMA-02').domainType; });
mut('Domain domainType unbekannt', d => { dom(d, 'DOMA-02').domainType = 'String'; });
mut('Text mit maxLength', d => { dom(d, 'DOMA-02').maxLength = 40; });
mut('Text maxLength als Text', d => { dom(d, 'DOMA-02').maxLength = '40'; });
mut('Text mit minValue (fremd)', d => { dom(d, 'DOMA-02').minValue = 1; });
mut('Numeric mit maxLength (fremd)', d => { dom(d, 'DOMA-03').maxLength = 3; });
mut('Numeric floatPrecision Quad', d => { dom(d, 'DOMA-08').floatPrecision = 'Quad'; });
mut('Numeric unit Text', d => { dom(d, 'DOMA-03').unit = 'kg'; });
mut('Numeric unit Objekt', d => { dom(d, 'DOMA-03').unit = { symbol: 'kg', siUnit: 'kg' }; });
mut('Numeric unit ohne symbol', d => { dom(d, 'DOMA-03').unit = { siUnit: 'kg' }; });
mut('Numeric fractDigits 1.5', d => { dom(d, 'DOMA-01-1').fractDigits = 1.5; });
mut('Datetime ohne granularity', d => { delete dom(d, 'DOMA-05').granularity; });
mut('Datetime granularity falsch', d => { dom(d, 'DOMA-05').granularity = 'DAYS'; });
mut('Datetime timezone UTC', d => { dom(d, 'DOMA-06').timezone = 'UTC'; });
mut('Datetime minDate Text', d => { dom(d, 'DOMA-05').minDate = 'gestern'; });
mut('LOV Wert ohne value', d => { dom(d, 'DOMA-09').values.push({ displayValue: 'x' }); });
mut('LOV value leer', d => { dom(d, 'DOMA-09').values[0].value = ''; });
mut('LOV displayValue Objekt', d => { dom(d, 'DOMA-09').values[0].displayValue = { de: 'deutsch', en: 'German' }; });
mut('LOV Wert unbekannte Eig.', d => { dom(d, 'DOMA-09').values[0].code = 1; });
mut('Document ohne format', d => { d.Domains.push({ elementId: 'X1', name: 'Doc', domainType: 'Document' }); });
mut('Document mit format', d => { d.Domains.push({ elementId: 'X1', name: 'Doc', domainType: 'Document', format: 'JSON' }); });
mut('UUID mit version als Zahl (MetaProperties: Text)', d => { d.Domains.push({ elementId: 'X1', name: 'Id', domainType: 'UUID', version: 4 }); });
mut('basedOn auf Category', d => { dom(d, 'DOMA-01-1').basedOn = '#/Categories/DOMCAT-01'; });
mut('basedOn extern', d => { dom(d, 'DOMA-01-1').basedOn = 'other.json#/Domains/D1'; });
mut('category auf Domain', d => { dom(d, 'DOMA-02').category = '#/Domains/DOMA-03'; });
mut('Category parent auf Domain', d => { d.Categories[1].parent = '#/Domains/DOMA-03'; });
mut('Category unbekannte Eig.', d => { d.Categories[0].color = '#fff'; });
mut('Category ohne name', d => { delete d.Categories[0].name; });
mut('Category ohne categoryType', d => { delete d.Categories[0].categoryType; });
mut('Category categoryType nicht im enum', d => { d.Categories[0].categoryType = 'Attribute'; });
mut('Category categoryType Entity', d => { d.Categories[0].categoryType = 'Entity'; });
mut('examples gemischt', d => { examples(d, 'DOMA-03').push('x', [1], { a: 1 }, true); });
mut('examples null', d => { examples(d, 'DOMA-03').push(null); });
mut('technicalName', d => { dom(d, 'DOMA-03').technicalName = 'number_t'; });
mut('elementId mit Slash', d => { dom(d, 'DOMA-02').elementId = 'DOMA/02'; });
mut('status falsch', d => { dom(d, 'DOMA-02').status = 'draft'; });

const v = FY.schemaValidator.create(Object.values(DE.schemas));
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
const pyRes = JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify({ schemas: DE.schemas, cases: cases.map(c => c.doc) }) }).toString());
let fail = 0;
cases.forEach((c, i) => {
  const jv = js[i].length === 0, pv = pyRes[i].length === 0;
  if (jv !== pv) fail++;
  console.log(`${jv === pv ? 'OK  ' : 'FAIL'} ${c.name.padEnd(36)} js=${jv ? 'gültig' : 'ungültig'} py=${pv ? 'gültig' : 'ungültig'}` +
    (js[i].length ? `  | ${js[i].slice(0, 2).map(e => e.path + ': ' + e.message).join(' ; ')}` : ''));
});
console.log(`\n${cases.length - fail}/${cases.length} Fälle stimmen mit jsonschema überein`);
process.exit(fail ? 1 : 0);
