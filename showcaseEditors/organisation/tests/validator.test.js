/*
 * validator.test.js – vergleicht den Browser-Validator (common/js/schemaValidator.js) mit Python jsonschema
 * (Draft202012Validator, Referenzimplementierung) an gezielt verfälschten Varianten von test-organigram.json.
 *
 * Aufruf (nach build.py):  node tests/validator.test.js
 * Voraussetzung: python3 mit jsonschema >= 4.18 (wie metamodel-spec/validation).
 */
const path = require('path'), { execFileSync } = require('child_process');
global.window = global;
global.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) };
const load = p => require(path.join(__dirname, '..', p));
load('../common/js/util.js'); load('../common/js/schemaValidator.js'); load('src/generated/schemas.js');

const ROOT = 'Organisation-schema.json';
/* Testdatei verwendet evtl. noch den alten Namen „derivations“ (heute MetaProperties.sourceRefs): im Speicher umbenennen */
const migrate = o => Array.isArray(o) ? o.map(migrate) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k === 'derivations' && !('sourceRefs' in o) ? 'sourceRefs' : k, migrate(v)])) : o;
const base = migrate(OE.example.data);
const clone = o => JSON.parse(JSON.stringify(o));
const cases = [];
const mut = (name, fn, invalid) => { const d = clone(base); fn(d); cases.push({ name, doc: d, invalid }); };
mut('Original', () => {});
mut('ohne modelType', d => { delete d.modelType; });
mut('falscher modelType', d => { d.modelType = 'SourceModel'; });
mut('unbekannte Wurzeleigenschaft', d => { d.Foo = []; });
mut('alter Name Rightrules', d => { d.Rightrules = d.Rights; delete d.Rights; });
mut('OrgUnit parent auf Post', d => { d.OrgUnits[1].parent = '#/Posts/CEO'; });
mut('OrgUnit unbekannte Eigenschaft', d => { d.OrgUnits[0].posts = []; });
mut('Post reportsTo null', d => { d.Posts[2].reportsTo = null; });
mut('Post reportsTo auf Rolle', d => { d.Posts[2].reportsTo = '#/Roles/RO'; });
mut('Post reportsTo Zahl', d => { d.Posts[2].reportsTo = 3; });
mut('Post eMail ohne @', d => { d.Posts[0].eMail = 'cfo.mycompany.com'; });
mut('Post phone zu kurz', d => { d.Posts[0].phone = '1234'; });
mut('Post hasRoles auf Post', d => { d.Posts[1].hasRoles = ['#/Posts/CFO']; });
mut('Role ohne name', d => { delete d.Roles[0].name; });
mut('Role hasRoles kein Array', d => { d.Roles[3].hasRoles = '#/Roles/FIN-READ'; });
mut('Person alias leer', d => { d.Persons[0].alias = ''; });
mut('Person worksIn auf Post', d => { d.Persons[0].worksIn = ['#/Posts/CEO']; });
mut('Person fillsPosts extern', d => { d.Persons[0].fillsPosts = ['other.json#/Posts/X']; });
mut('Right ohne access', d => { delete d.Rights[0].access; });
mut('Right access leer', d => { d.Rights[1].access = []; });
mut('Right access unbekannt', d => { d.Rights[1].access = ['x']; });
mut('Right access doppelt', d => { d.Rights[1].access = ['r', 'r']; });
mut('Right roles auf Person', d => { d.Rights[1].roles = ['#/Persons/P-MIN']; });
mut('Right mit elementId', d => { d.Rights[1].elementId = 'R1'; });
mut('Resp actors auf Rolle', d => { d.Responsibilities[1].actors = ['#/Roles/RO']; });
mut('Resp RACI klein', d => { d.Responsibilities[1].responsibilities = ['a']; });
mut('Resp elements leer', d => { d.Responsibilities[1].elements = []; });
mut('elementId mit Slash', d => { d.Persons[2].elementId = 'P/MIN'; });
mut('sourceRef ohne sourceElement', d => { d.OrgUnits[4].sourceRefs[0] = { derivationType: 'defines' }; });
mut('derivationType nicht im enum', d => { d.OrgUnits[4].sourceRefs[0].derivationType = 'x'; });
mut('derivationType supplements', d => { d.OrgUnits[4].sourceRefs[0].derivationType = 'supplements'; });
mut('alter Name derivations', d => { d.OrgUnits[4].derivations = d.OrgUnits[4].sourceRefs; delete d.OrgUnits[4].sourceRefs; });
mut('Right elements ganze Liste', d => { d.Rights[0].elements = ['#/Roles', 'testsources.json#/Sources', 'testsources.json']; });
mut('Right elements Platzhalter extern', d => { d.Rights[0].elements = ['testsources.json#/Sources/*']; });
mut('Right elements Platzhalter lokal', d => { d.Rights[0].elements = ['#/Roles/*']; });
mut('Resp elements Platzhalter', d => { d.Responsibilities[0].elements = ['#/*']; });
mut('Right elements ID mit Stern', d => { d.Rights[0].elements = ['testsources.json#/Sources/A*']; });
mut('Right roles ganze Liste', d => { d.Rights[0].roles = ['#/Roles']; });
mut('Resp actors ganze Liste', d => { d.Responsibilities[0].actors = ['#/Persons']; });
mut('OrgUnit parent ganze Liste', d => { d.OrgUnits[1].parent = '#/OrgUnits'; });
mut('OrgUnit parent Platzhalter', d => { d.OrgUnits[1].parent = '#/OrgUnits/*'; });
/* Verweise auf ein Element verlangen genau eine ID nach der Liste – müssen ungültig sein */
for (const [art, v] of [['ohne ID', ''], ['nur Schrägstrich', '/'], ['tieferer Pfad', 'A/B'], ['zweites #', 'A#B']]) {
  mut('parent ' + art, d => { d.OrgUnits[1].parent = '#/OrgUnits/' + v; }, true);
  mut('reportsTo ' + art, d => { d.Posts[2].reportsTo = '#/Posts/' + v; }, true);
  mut('Right roles ' + art, d => { d.Rights[1].roles = ['#/Roles/' + v]; }, true);
  mut('Resp actors extern ' + art, d => { d.Responsibilities[1].actors = ['x.json#/Persons/' + v]; }, true);
}
mut('status falsch', d => { d.OrgUnits[3].status = 'draft'; });

const v = FY.schemaValidator.create(Object.values(OE.schemas));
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
const pyRes = JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify({ schemas: OE.schemas, cases: cases.map(c => c.doc) }) }).toString());
let fail = 0;
cases.forEach((c, i) => {
  const jv = js[i].length === 0, pv = pyRes[i].length === 0;
  const ok = jv === pv && !(c.invalid && jv);
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${c.name.padEnd(34)} js=${jv ? 'gültig' : 'ungültig'} py=${pv ? 'gültig' : 'ungültig'}` +
    (js[i].length ? `  | ${js[i].slice(0, 3).map(e => e.path + ': ' + e.message).join(' ; ')}` : ''));
});
console.log(`\n${cases.length - fail}/${cases.length} Fälle stimmen mit jsonschema überein`);
process.exit(fail ? 1 : 0);
