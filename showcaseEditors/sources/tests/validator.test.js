/*
 * validator.test.js – vergleicht den Browser-Validator (common/js/schemaValidator.js) mit Python jsonschema
 * (Draft202012Validator, Referenzimplementierung) an einer Reihe gezielt verfälschter Modelle.
 *
 * Aufruf (nach build.py):  node tests/validator.test.js
 * Voraussetzung: python3 mit jsonschema >= 4.18 (wie metamodel-spec/validation).
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
global.window = global;
global.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) };
const load = p => require(path.join(__dirname, '..', p));
load('../common/js/util.js'); load('../common/js/schemaValidator.js'); load('src/generated/schemas.js');

const base = SE.example.data;
const clone = o => JSON.parse(JSON.stringify(o));
const cases = [];
const mut = (name, fn, invalid) => { const d = clone(base); fn(d); cases.push({ name, doc: d, invalid }); };
/* sourceRefs sind in einem SourceModel nicht vorgesehen (Sources-schema: sourceRefs: false) – müssen ungültig sein */
const SREF = [{ derivationType: 'explains', sourceElement: '#/Sources/GS1-GenSpecs' }];
mut('Original', d => {});
mut('ohne modelType', d => { delete d.modelType; });
mut('falscher modelType', d => { d.modelType = 'DataModel'; });
mut('ohne Sources', d => { delete d.Sources; });
mut('unbekannte Wurzeleigenschaft', d => { d.foo = 1; });
mut('$-Eigenschaft erlaubt', d => { d.$comment = 'x'; });
mut('$-Eigenschaft kein String', d => { d.$comment = 3; });
mut('Source ohne name', d => { delete d.Sources[0].name; });
mut('Source leerer name', d => { d.Sources[0].name = ''; });
mut('Source category und parent', d => { d.Sources[0].parent = '#/Sources/ISO-4217'; });
mut('Source unbekannte Eigenschaft', d => { d.Sources[0].webpage = 'https://x.ch'; });
mut('Org category und parent', d => { d.Organisations[3].category = '#/Categories/CAT-ORG'; });
mut('Org-Ref falsche Liste', d => { d.Sources[0].organisation = '#/Sources/ORG-ISO'; });
mut('Kategorie-Ref falsch', d => { d.Sources[0].category = '#/Kategorien/X'; });
mut('URI ungültig', d => { d.Sources[0].externalReference = 'www.iso.org'; });
mut('URI urn', d => { d.Sources[0].externalReference = 'urn:isbn:0451450523'; });
mut('URI file Windows', d => { d.Sources[0].externalReference = 'file:///C:/x/y.pdf'; });
mut('status falsch', d => { d.Sources[0].status = 'draft'; });
mut('elementId mit Slash', d => { d.Sources[0].elementId = 'A/B'; });
mut('elementId Leerzeichen am Rand', d => { d.Sources[0].elementId = 'A '; });
mut('tags kein Array', d => { d.tags = 'x'; });
mut('sourceRefs bei Source', d => { d.Sources[4].sourceRefs = SREF; }, true);
mut('leere sourceRefs bei Source', d => { d.Sources[4].sourceRefs = []; }, true);
mut('sourceRefs bei Organisation', d => { d.Organisations[1].sourceRefs = SREF; }, true);
mut('sourceRefs bei Kategorie', d => { d.Categories[2].sourceRefs = SREF; }, true);
mut('sourceRefs am Modell', d => { d.sourceRefs = SREF; }, true);
mut('alter Name derivations bei Source', d => { d.Sources[4].derivations = SREF; }, true);
mut('Kategorie unbekannte Eigenschaft', d => { d.Categories[0].color = 'FF0000'; });
mut('Kategorie ohne elementId', d => { delete d.Categories[0].elementId; });
mut('Kategorie ohne categoryType', d => { delete d.Categories[0].categoryType; });
mut('Kategorie categoryType nicht im enum', d => { d.Categories[0].categoryType = 'Sources'; });
mut('Kategorie categoryType Organisation', d => { d.Categories[0].categoryType = 'Organisation'; });
mut('additionalProps Objekt', d => { d.Sources[6].additionalProps = { a: 1 }; });
mut('version Zahl', d => { d.Sources[0].version = 2020; });
mut('notes mit Zahl', d => { d.notes = [1]; });

const v = FY.schemaValidator.create(Object.values(SE.schemas));
const js = cases.map(c => v.validate(c.doc, 'Sources-schema.json'));

const py = `
import json, sys
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
data = json.load(sys.stdin)
reg = Registry().with_resources([(k, Resource.from_contents(s)) for k, s in data["schemas"].items()])
val = Draft202012Validator(data["schemas"]["Sources-schema.json"], registry=reg)
print(json.dumps([sorted({"/" + "/".join(map(str, e.absolute_path)) for e in val.iter_errors(c)}) for c in data["cases"]]))
`;
const pyRes = JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify({ schemas: SE.schemas, cases: cases.map(c => c.doc) }) }).toString());

let fail = 0;
cases.forEach((c, i) => {
  const jv = js[i].length === 0, pv = pyRes[i].length === 0;
  const ok = jv === pv && !(c.invalid && jv);
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${c.name.padEnd(36)} js=${jv ? 'gültig' : 'ungültig'} py=${pv ? 'gültig' : 'ungültig'}` +
    (js[i].length ? `  | ${js[i].map(e => e.path + ': ' + e.message).join(' ; ')}` : ''));
});
console.log(`\n${cases.length - fail}/${cases.length} Fälle stimmen mit jsonschema überein (sourceRefs-Fälle zudem ungültig)`);
process.exit(fail ? 1 : 0);
