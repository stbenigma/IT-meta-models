#!/usr/bin/env python3
"""
validate_semantics.py - prüft alle JSON-Dateien eines Verzeichnisses (oder eine einzelne Datei).

  python validate_semantics.py [directory|file ...] [-r] [-s json-schemas] [--no-schema]
                                          [--exclude GLOB ...] [--strict] [-q]
  directory|file  one or more targets (default: current directory); but only the specified ones are reported
  -r             Include subdirectories
  -s DIR         Alternative directory for schemas if ‘$schema’ cannot be found relative to the file
                 (Default: ../json-schemas relative to this script, i.e. metamodel-spec/json-schemas)
  --no-schema    Skip schema checking (checks 2–13 continue to run)
  --exclude GLOB Exclude files/directories (pattern based on name or relative path); multiple exclusions permitted
  --strict       Warnings also result in exit code 1
  -q             Only errors and warnings, no ‘OK’ lines
Exit code: 0 = no errors, 1 = errors (including warnings if --strict is used), 2 = invocation/directory problem.

Je Datei:
  1. Schema      Struktur gegen das Schema aus "$schema" (relativ zur Datei; Ersatz: gleichnamige Datei in
                 --schema-dir). Ist "$schema" ein http(s)-Link, wird nichts geladen, sondern die gleichnamige Datei in
                 --schema-dir verwendet; fehlt sie, ist das ein FEHLER. Ob ihr Stand dem Link (Tag, Branch)
                 entspricht, wird nicht geprüft. Schemadateien ("$schema" auf json-schema.org) werden übersprungen. Folgefehler
                 von unevaluatedProperties (korrekte Eigenschaften gelten als "unexpected", weil daneben oder darunter
                 etwas anderes fehlerhaft ist) werden unterdrückt; sie erscheinen wieder, wenn der Rest stimmt.
  2. elementId   in jeder Liste von Elementen (Typ, z. B. /Domains, /Categories) eindeutig.
                 (Eine Eigenschaft elementId, deren Wert selbst ein Verweis ist, z. B. in Diagrammen, zählt nicht
                 als Identifikator.)
  3. Verweise    jeder Text der Form "[datei]#/pfad/.../id" muss erfüllt sein: die Datei existiert (relativ zur
                 aktuellen Datei, ohne Dateiname = aktuelle Datei), der Pfad besteht aus Eigenschaften
                 (verschachtelten Objekten) bis zu einer Liste, und diese Liste enthält ein Element mit
                 elementId = id. Pfadteile verwenden JSON-Pointer-Maskierung (~1 = "/", ~0 = "~").
                 Listenverweis "[datei]#/Liste" (ohne id) = alle Elemente der Liste: nur in elements von Rights und
                 Responsibilities erlaubt, sonst FEHLER. Die Liste muss vorhanden sein und Elemente mit elementId
                 enthalten; ist sie leer, ist das eine WARNUNG. Den früheren Platzhalter "#/Liste/*" gibt es nicht mehr (FEHLER).
                 Verweise in Teilen eines Modells (z. B. eigenständige Diagrammdateien) lassen sich nur im
                 Kontext des ganzen Modells auflösen und melden hier Fehler; dafür gibt es --exclude.
  4. Zirkel      Verweise zwischen Elementen, die im Kreis laufen (A -> B -> A, auch längere), werden als
                 WARNUNG ausgegeben (Selbstverweise nicht). Kreise über reine Hierarchie-Eigenschaften
                 (parent, parents, parentId, supertypeId, basedOn, runsOn, ...) sind dagegen FEHLER; Hierarchie-Eigenschaften
                 zählen bei den Warnungen nicht mit (Enthaltensein ist kein Zirkel: Objekt -> Schlüssel -> Attribut ->
                 parent). Ebenso nicht Verweise aus Schlüsseln (keys[].elements / keyAttributes): eine Entität, deren
                 Schlüssel eine Beziehung zu einer anderen Entität enthält (identifizierende Beziehung), ist kein Zirkel.
  5. Doppelte    derselbe Verweis kommt in einer Liste mehrfach vor (z. B. zweimal dasselbe in sourceElements);
     Verweise    als gleich gelten auch verschieden geschriebene Verweise auf dasselbe Element. WARNUNG.
  6. name        "name" ist in jeder Liste von Elementen eindeutig, auch in Listen ohne elementId (Keys,
                 DataRelations, Constraints: eindeutig innerhalb ihres umgebenden Elements). Haben die Elemente eine
                 Eigenschaft "parent" oder "parentId", gilt die Eindeutigkeit je Elternteil (Attributnamen sind
                 nur innerhalb ihres Objekts eindeutig); Verweise auf denselben Parent gelten als gleich, auch wenn
                 einer den eigenen Dateinamen enthält. Haben die Elemente eine Eigenschaft "categoryType"
                 (Categories), gilt die Eindeutigkeit je categoryType und Elternteil; bei Personen zählt name
                 zusammen mit firstName. Verglichen wird ohne
                 Gross-/Kleinschreibung und ohne Leerzeichen am Rand (mehrere Leerzeichen = eines). Geprüft wird nur
                 innerhalb einer Datei (eines Modells), nie über Dateien hinweg. FEHLER.
  7. $id         "$id" (falls vorhanden) entspricht dem Dateinamen. WARNUNG.
  8. Import      Datei A verweist auf Datei B und B auf A (auch längere Ketten über mehrere Dateien). WARNUNG.
     zyklus
  9. DataModel   zusätzliche Regeln für Dateien mit DataModel-schema.json (Schlüssel, Fremdschlüssel, refKey,
                 Group-Domains, Objekt-Verweise, isA), siehe check_datamodel().
 10. Category-   ein Element darf nur Categories seines Typs referenzieren (categoryType, auch dateiübergreifend):
     Typ         Entities.category -> Entity, Domains.category -> Domain, DataObjects.category -> DataObject,
                 Sources.category -> Source, Organisations.category -> Organisation, Systems.category und
                 DataFlows.from/to -> System; Categories.parent -> gleicher categoryType wie die Unterkategorie.
                 Abweichung = FEHLER, fehlender categoryType am Ziel = WARNUNG. Siehe CATEGORY_TYPE_OF.
11. Verben     InformationModel (Relations mit fwd/bwd): Beziehung ohne Verb (assocText) in beiden Leserichtungen
                 = FEHLER, nur ein Verb (eine Leserichtung ohne assocText) = WARNUNG. Vererbungen (ein Ende mit
                 inherits) sind ausgenommen. Siehe check_relation_verbs().
12. exact       Numeric-Domänen: setzt eine Domäne totalDigits oder fractDigits, ohne selbst "exact" anzugeben, und
     geerbt      erbt sie über basedOn (mehrstufig, auch aus anderen Dateien) exact = false, ist das ein FEHLER. Das
                 Schema prüft basedOn nicht und wertet ein fehlendes exact wie true. Ein eigenes exact, das von der Basis
                 abweicht, wird nicht gemeldet. Siehe check_inherited_exact().
13. Transfor-   Transformations: jedes targetElement muss zum targetObject gehören, sonst FEHLER. Dazu gehören seine
     mationen    eigenen Attribute, die von Supertypen (isA bzw. inherits) geerbten und die Teilattribute von Group-Domains,
                 die eines dieser Attribute verwendet. Ohne targetObject (Schemafehler) entfällt diese Prüfung. Fehlende oder leere rule
                 bei einer Transformation ohne is1to1 = true ist eine WARNUNG. Siehe check_transformations().
"""
import argparse, fnmatch, json, re, sys, unicodedata
from pathlib import Path
from urllib.parse import unquote, urlparse
from jsonschema import Draft202012Validator
from referencing import Registry, Resource

sys.setrecursionlimit(10000)

REF_RE = re.compile(r"^(?P<file>[^#\n]*)#(?P<path>(?:/[^/\n]+)+)$")
# Stellen (Position in der Datei), an denen ein Listenverweis "[datei]#/Liste" (alle Elemente) erlaubt ist.
# Gleiche Regel wie LIST_REF_AT in showcaseEditors/common/js/checks.js
LIST_REF_AT = re.compile(r"^/(Rights|Responsibilities)/\d+/elements/\d+$")
# Eigenschaften, deren Text nie ein Verweis ist (Freitext, Muster, Schemaverweise)
SKIP_KEYS = {"$schema", "$id", "$ref", "pattern", "description", "notes", "examples", "expression", "syntaxRule",
             "defaultValue", "displayValue", "toolTip", "shortDescr", "default", "const", "rule"}
# Eigenschaften, die eine Hierarchie ausdrücken (Zyklen = Fehler)
HIERARCHY = {"parent", "parents", "parentId", "parentIds", "supertypeId", "supertypeIds", "basedOn", "runsOn"}
# Verweise aus Schlüsseln: Teil der Identität eines Elements, kein Zirkel (keys[].elements, keys[].keyAttributes)
KEY_REF_RE = re.compile(r"/keys/\d+/(elements|keyAttributes)(/\d+)?$")
KEY_LABEL = "keys"
DEFAULT_EXCLUDES = [".git", "node_modules", "__pycache__"]
# Prüfung 10: (Liste des verweisenden Elements, Eigenschaft) -> erwarteter categoryType der referenzierten Category.
# None = derselbe categoryType wie das verweisende Element (Unterkategorie -> Oberkategorie).
CATEGORY_TYPE_OF = {
    ("Entities", "category"): "Entity",
    ("Domains", "category"): "Domain",
    ("DataObjects", "category"): "DataObject",
    ("Sources", "category"): "Source",
    ("Organisations", "category"): "Organisation",
    ("Systems", "category"): "System",
    ("DataFlows", "from"): "System",
    ("DataFlows", "to"): "System",
    ("Categories", "parent"): None,
}


def unescape(seg):
    return seg.replace("~1", "/").replace("~0", "~")


def escape(seg):
    return str(seg).replace("~", "~0").replace("/", "~1")


# ---------------------------------------------------------------------------------------------------------
# Dokumente laden und indizieren
# ---------------------------------------------------------------------------------------------------------
class Doc:
    def __init__(self, path, root):
        self.path = Path(path).resolve()
        try:
            self.label = str(self.path.relative_to(root))
        except ValueError:
            self.label = str(self.path)
        self.error = None
        self.data = None
        try:
            self.data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            self.error = "Datei nicht gefunden"
        except (OSError, UnicodeDecodeError) as e:
            self.error = f"nicht lesbar ({e})"
        except json.JSONDecodeError as e:
            self.error = f"kein gültiges JSON ({e})"
        self.coll = {}       # Listenpfad "/Domains" -> {elementId: Element}  (erstes Element je ID)
        self.node_of = {}    # id(Element-dict) -> (dateiname, Listenpfad, elementId)
        self.dups = []       # (Listenpfad, elementId, Anzahl)
        self.name_dups = []  # (Listenpfad, [Namen], parent oder None, categoryType oder None, [elementIds])
        if isinstance(self.data, dict):
            self._index(self.data, "")

    def _index(self, node, ptr):
        if isinstance(node, dict):
            for k, v in node.items():
                self._index(v, f"{ptr}/{escape(k)}")
        elif isinstance(node, list):
            self._names(node, ptr)
            items = [x for x in node if isinstance(x, dict) and is_identity(x.get("elementId"))]
            if items:
                seen = {}
                for x in items:
                    eid = x["elementId"]
                    seen[eid] = seen.get(eid, 0) + 1
                    self.coll.setdefault(ptr, {}).setdefault(eid, x)
                    self.node_of[id(x)] = (self.label, ptr, eid)
                self.dups += [(ptr, e, n) for e, n in seen.items() if n > 1]
            for i, v in enumerate(node):
                self._index(v, f"{ptr}/{i}")


    def _names(self, node, ptr):
        """Prüfung 6: name eindeutig in der Liste (je categoryType und Parent), normalisiert verglichen"""
        if any(unescape(s) in SKIP_KEYS for s in ptr.split("/")[1:]):
            return  # Beispiele, Freitext: keine Elemente
        by_name = {}
        for i, x in enumerate(node):
            if not isinstance(x, dict):
                continue
            nm = x.get("name")
            if not isinstance(nm, str) or not nm.strip():
                continue
            par = next((self._same_file_ref(x[k]) for k in ("parent", "parentId") if isinstance(x.get(k), str)), None)
            ctype = x.get("categoryType") if isinstance(x.get("categoryType"), str) else None
            fn = x.get("firstName") if isinstance(x.get("firstName"), str) else ""
            ident = x["elementId"] if is_identity(x.get("elementId")) else f"[{i}]"
            by_name.setdefault((ctype, par, norm_name(nm), norm_name(fn)), []).append((ident, f"{nm}, {fn}" if fn else nm))
        self.name_dups += [(ptr, list(dict.fromkeys(n for _, n in v)), par, ctype, [i for i, _ in v])
                           for (ctype, par, _, _), v in by_name.items() if len(v) > 1]

    def _same_file_ref(self, ref):
        """'eigeneDatei.json#/X/id' bzw. '<eigenes $id>#/X/id' -> '#/X/id' (gleicher Parent, anders geschrieben)"""
        m = REF_RE.match(ref)
        f = m.group("file") if m else ""
        own_id = self.data.get("$id") if isinstance(self.data, dict) else None
        if f and ((self.path.parent / f).resolve() == self.path or f == own_id):
            return "#" + m.group("path")
        return ref


def norm_name(s):
    """Vergleichsform eines Namens: Unicode-NFC, ohne Gross-/Kleinschreibung, Leerzeichen zusammengefasst"""
    return " ".join(unicodedata.normalize("NFC", s).split()).casefold()


def is_identity(v):
    """elementId ist ein Identifikator, wenn es ein nicht leerer Text und kein Verweis ist"""
    return isinstance(v, str) and v != "" and not REF_RE.match(v)


class Docs:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.cache = {}

    def get(self, path):
        p = Path(path).resolve()
        if p not in self.cache:
            self.cache[p] = Doc(p, self.root)
        return self.cache[p]


# ---------------------------------------------------------------------------------------------------------
# Verweise
# ---------------------------------------------------------------------------------------------------------
def collect_refs(doc):
    """alle Verweise einer Datei -> ([(Besitzer-Knoten oder None, Eigenschaft, Verweistext, Position)],
                                      [(Listenposition, [Verweistexte])] für Listen mit mind. 2 Verweisen)"""
    out, lists = [], []

    def walk(node, ptr, owner, label):
        if isinstance(node, dict):
            own = owner
            if id(node) in doc.node_of:
                own = doc.node_of[id(node)]
            for k, v in node.items():
                if k in SKIP_KEYS:
                    continue
                walk(v, f"{ptr}/{escape(k)}", own, k)
        elif isinstance(node, list):
            refs = [v for v in node if isinstance(v, str) and REF_RE.match(v)]
            if len(refs) > 1:
                lists.append((ptr, refs))
            for i, v in enumerate(node):
                walk(v, f"{ptr}/{i}", owner, label)
        elif isinstance(node, str) and REF_RE.match(node):
            out.append((owner, label, node, ptr))

    walk(doc.data, "", None, None)
    return out, lists


def list_problem(data, name):
    """Ist data[name] eine Liste von Elementen? -> None oder Fehlertext (eine leere Liste ist gültig)"""
    if name not in data:
        return f"Liste '{name}' gibt es nicht"
    items = data[name]
    if not isinstance(items, list) or (items and not any(isinstance(x, dict) and is_identity(x.get("elementId")) for x in items)):
        return f"'{name}' ist keine Liste von Elementen mit elementId"
    return None


def resolve(doc, ref, docs):
    """-> (Zielknoten, None) oder (None, Fehlertext). Zielknoten = (dateiname, Listenpfad, elementId);
    bei einem Listenverweis ("[datei]#/Liste", alle Elemente) ist elementId None"""
    m = REF_RE.match(ref)
    fpart, path = m.group("file"), m.group("path")
    if path.endswith("/*"):
        return None, f"Platzhalter '/*' gibt es nicht mehr; alle Elemente einer Liste: '{ref[:-2]}'"
    if fpart:
        target = docs.get((doc.path.parent / fpart))
        if target.error:
            return None, f"Datei '{fpart}': {target.error}"
        if not isinstance(target.data, dict):
            return None, f"Datei '{fpart}' enthält kein JSON-Objekt"
    else:
        target = doc
    segs = [unescape(s) for s in path.split("/")[1:]]
    if len(segs) == 1:
        why = list_problem(target.data, segs[0])
        return ((target.label, path, None), None) if why is None else (None, why + (f" in {fpart}" if fpart else ""))
    *props, eid = segs
    cur, walked = target.data, ""
    for s in props:
        if not isinstance(cur, dict):
            return None, f"Pfad '{walked or '/'}' ist kein Objekt, Eigenschaft '{s}' nicht erreichbar"
        if s not in cur:
            return None, f"Pfad '{walked}/{s}' nicht vorhanden (Eigenschaft '{s}' fehlt{' in ' + fpart if fpart else ''})"
        cur, walked = cur[s], f"{walked}/{escape(s)}"
    if not isinstance(cur, list):
        return None, f"Pfad '{walked}' ist keine Liste von Elementen"
    elems = target.coll.get(walked)
    if not elems:
        return None, f"Pfad '{walked}' enthält keine Elemente mit elementId"
    if eid not in elems:
        return None, f"Element mit elementId '{eid}' fehlt in '{walked}'{' von ' + fpart if fpart else ''}"
    return (target.label, walked, eid), None


def list_of(doc, ref, docs):
    """Inhalt der Liste eines auflösbaren Listenverweises"""
    m = REF_RE.match(ref)
    target = docs.get(doc.path.parent / m.group("file")) if m.group("file") else doc
    return target.data[unescape(m.group("path")[1:])]


def last_seg(listptr):
    """'/Diagrams/0/nodes' -> 'nodes'"""
    return unescape(listptr.rsplit("/", 1)[-1])


def check_category_type(doc, owner, label, ref, ptr, target, docs):
    """Prüfung 10 -> (None, None) | ("errors"|"warnings", Text). owner/target = (dateiname, Listenpfad, elementId)"""
    if last_seg(target[1]) != "Categories":
        return None, None
    key = (last_seg(owner[1]), label)
    if key not in CATEGORY_TYPE_OF:
        return None, None
    fpart = REF_RE.match(ref).group("file")
    tdoc = docs.get(doc.path.parent / fpart) if fpart else doc
    got = tdoc.coll.get(target[1], {}).get(target[2], {}).get("categoryType")
    expected = CATEGORY_TYPE_OF[key]
    if expected is None:  # parent einer Category: gleicher Typ wie die Unterkategorie
        expected = doc.coll.get(owner[1], {}).get(owner[2], {}).get("categoryType")
        if not isinstance(expected, str):
            return None, None  # fehlender categoryType der Unterkategorie wird bei ihrem eigenen Verweis/Schema gemeldet
    if not isinstance(got, str):
        return "warnings", f"Verweis '{ref}' in {ptr}: Kategorie '{target[2]}' hat keinen categoryType (erwartet '{expected}')"
    if got != expected:
        return "errors", (f"Verweis '{ref}' in {ptr}: Kategorie '{target[2]}' hat categoryType '{got}', "
                          f"'{key[0]}.{key[1]}' verlangt '{expected}'")
    return None, None


# ---------------------------------------------------------------------------------------------------------
# Zirkel
# ---------------------------------------------------------------------------------------------------------
def sccs(graph):
    """Tarjan: starke Zusammenhangskomponenten"""
    index, low, on, stack, res, n = {}, {}, set(), [], [], [0]

    def strong(v):
        index[v] = low[v] = n[0]
        n[0] += 1
        stack.append(v)
        on.add(v)
        for w in graph.get(v, {}):
            if w not in index:
                strong(w)
                low[v] = min(low[v], low[w])
            elif w in on:
                low[v] = min(low[v], index[w])
        if low[v] == index[v]:
            comp = []
            while True:
                w = stack.pop()
                on.discard(w)
                comp.append(w)
                if w == v:
                    break
            res.append(comp)

    for v in list(graph):
        if v not in index:
            strong(v)
    return res


def find_cycle(graph, comp):
    """ein Kreis innerhalb der Komponente als Knotenliste [a, b, c, a]"""
    cs = set(comp)
    start = min(comp)
    path, seen = [start], {start}

    def dfs(v):
        for w in sorted(graph.get(v, {})):
            if w not in cs:
                continue
            if w == start:
                return True
            if w not in seen:
                seen.add(w)
                path.append(w)
                if dfs(w):
                    return True
                path.pop()
        return False

    return path + [start] if dfs(start) else comp


def show(node, here):
    f, ptr, eid = node
    return f"{ptr}/{eid}" if f == here else f"{f}#{ptr}/{eid}"


def cycle_findings(edges_by_file):
    """edges_by_file: {datei: [(von, label, nach)]} -> (fehler, warnungen) je als [(datei, text)]"""
    errs, warns = [], []
    # Hierarchie: Zyklus = Fehler
    for kind, labels in (("hier", HIERARCHY), ("warn", None)):
        graph, lab = {}, {}
        for f, edges in edges_by_file.items():
            for a, label, b in edges:
                if kind == "hier" and label not in labels:
                    continue
                if kind == "warn" and (label in HIERARCHY or label == KEY_LABEL):
                    continue  # Hierarchie/Enthaltensein ist kein Zirkel (Zyklen darin meldet der Fehler-Durchlauf)
                graph.setdefault(a, {}).setdefault(b, set()).add(label)
                graph.setdefault(b, {})
        for comp in sccs(graph):
            selfloop = len(comp) == 1 and comp[0] in graph.get(comp[0], {})
            if len(comp) == 1 and not (kind == "hier" and selfloop):
                continue
            here = comp[0][0]
            if kind == "hier":
                cyc = find_cycle(graph, comp) if len(comp) > 1 else [comp[0], comp[0]]
                errs.append((here, "Hierarchie-Zyklus: " + " -> ".join(show(x, here) for x in cyc)))
            elif len(comp) == 2:
                a, b = sorted(comp)
                la, lb = ",".join(sorted(graph[a][b])), ",".join(sorted(graph[b][a]))
                warns.append((here, f"Zirkelbezug zwischen {show(a, here)} und {show(b, here)} "
                                    f"({show(a, here)} -{la}-> {show(b, here)}, {show(b, here)} -{lb}-> {show(a, here)})"))
            else:
                cyc = find_cycle(graph, comp)
                warns.append((here, f"Zirkelbezug über {len(comp)} Elemente: " + " -> ".join(show(x, here) for x in cyc)))
    return errs, warns


def file_targets(doc, docs):
    """Dateien, auf die diese Datei per Verweis "datei#/..." zeigt (ohne sich selbst, nur existierende JSON-Objekte)"""
    out = {}
    if not isinstance(doc.data, dict):
        return out
    for _, _, ref, _ in collect_refs(doc)[0]:
        f = REF_RE.match(ref).group("file")
        if f:
            t = docs.get(doc.path.parent / f)
            if t is not doc and not t.error and isinstance(t.data, dict):
                out[t.label] = t
    return out


def import_cycles(scanned, docs):
    """Importzyklen zwischen Dateien -> [(Datei, Text)], Datei = erste geprüfte Datei im Zyklus"""
    graph, todo, seen = {}, list(scanned), set()
    while todo:
        d = todo.pop()
        if d.label in seen:
            continue
        seen.add(d.label)
        tg = file_targets(d, docs)
        graph[d.label] = {t: {"import"} for t in tg}
        todo += [t for t in tg.values() if t.label not in seen]
    for v in list(graph.values()):
        for t in v:
            graph.setdefault(t, {})
    mine = {d.label for d in scanned}
    out = []
    for comp in sccs(graph):
        if len(comp) < 2:
            continue
        here = next((c for c in sorted(comp) if c in mine), None)
        if here is None:
            continue
        if len(comp) == 2:
            a, b = sorted(comp)
            out.append((here, f"Importzyklus: {a} verweist auf {b} und {b} auf {a}"))
        else:
            out.append((here, f"Importzyklus über {len(comp)} Dateien: " + " -> ".join(find_cycle(graph, comp))))
    return out


# ---------------------------------------------------------------------------------------------------------
# DataModel-spezifische Regeln
# ---------------------------------------------------------------------------------------------------------
def local_id(ref, *kinds):
    """'#/Kind/id' -> id, wenn Kind in kinds; None für externe oder andersartige Verweise"""
    if not isinstance(ref, str) or not ref.startswith("#/"):
        return None
    k, _, i = ref[2:].partition("/")
    return i if k in kinds else None


def check_datamodel(m):
    """Regeln über mehrere Elemente eines DataModels (Verweise/Eindeutigkeit prüft die generische Schicht)"""
    err = []
    kinds = {"DataObjects": {}, "Domains": {}, "Categories": {}, "DataAttributes": {}}
    for k, idx in kinds.items():
        for e in m.get(k, []):
            idx.setdefault(e["elementId"], e)
    objs, doms, aidx = kinds["DataObjects"], kinds["Domains"], kinds["DataAttributes"]

    def is_local(ref):
        return isinstance(ref, str) and ref.startswith("#/")

    oattrs, gattrs = {}, {}  # Objekt-/Gruppen-Attribute: id -> {name: attr}
    for a in m.get("DataAttributes", []):
        pref = a["parent"]
        if not is_local(pref):
            continue
        kind = "Domains" if pref.startswith("#/Domains/") else "DataObjects"
        pid = pref.split("/", 2)[-1]
        parent = kinds[kind].get(pid)
        if kind == "Domains" and parent and parent.get("domainType") != "Group":
            err.append(f"Attribut {a['elementId']}: parent {pid} ist keine Group-Domain")
        store = gattrs if kind == "Domains" else oattrs
        nm = a.get("technicalName", a["name"])
        if nm in store.setdefault(pid, {}):
            err.append(f"{kind[:-1]} {pid}: Attribut '{nm}' doppelt")
        store[pid][nm] = a

    cycles = set()

    def supers(oid, seen=()):
        out = []
        for r in objs.get(oid, {}).get("dataRelations", []):
            if r.get("isA"):
                s = local_id(r["refDataObject"], "DataObjects")
                if s is None or s not in objs:
                    continue
                if s == oid or s in seen:
                    cycles.add(" -> ".join(sorted({oid, s, *seen})))
                    continue
                out.append(s)
                out += supers(s, seen + (oid,))
        return out

    def all_attrs(oid):
        r = dict(oattrs.get(oid, {}))
        for s in supers(oid):
            for k, v in oattrs.get(s, {}).items():
                r.setdefault(k, v)
        return r

    def all_keys(oid):
        r = {}
        for s in [oid] + supers(oid):
            for k in objs.get(s, {}).get("keys", []):
                r.setdefault(k.get("name", f"{s}#{len(r)}"), k)
        return r

    refs_of = lambda x: [x] if isinstance(x, str) else x
    parent_id = lambda a: a["parent"].split("/", 2)[-1] if is_local(a["parent"]) else None

    for oid in objs:
        supers(oid)
    for c in sorted(cycles):
        err.append(f"isA-Zyklus zwischen {c.replace(' -> ', ', ')}")

    for oid, o in objs.items():
        av = all_attrs(oid)
        owners = {oid, *supers(oid)}
        if not all_keys(oid):
            err.append(f"Objekt {oid}: kein Schlüssel (weder eigene keys noch von einem isA-Supertyp geerbt)")
        for k in o.get("keys", []):
            for ref in refs_of(k["keyAttributes"]):
                if not is_local(ref):
                    continue
                aid = local_id(ref, "DataAttributes")
                a = aidx.get(aid)
                if a is not None and parent_id(a) not in owners:
                    err.append(f"Objekt {oid}: Key '{k.get('name')}': Attribut '{aid}' gehört weder zum Objekt noch zu einem isA-Supertyp")
        for r in o.get("dataRelations", []):
            tid = local_id(r["refDataObject"], "DataObjects")
            if tid not in objs:
                continue
            tav = all_attrs(tid)
            fks = r.get("fkAttributes", [])
            for p in fks:
                if p["fkAttribute"] not in av:
                    err.append(f"Objekt {oid}: Relation '{r['name']}': fkAttribute '{p['fkAttribute']}' unbekannt")
                ra = p.get("refAttribute", p["fkAttribute"])
                if ra not in tav:
                    err.append(f"Objekt {oid}: Relation '{r['name']}': refAttribute '{ra}' fehlt in {tid}")
                a = av.get(p["fkAttribute"])
                if a and local_id(a.get("refDataObject"), "DataObjects") == tid:
                    err.append(f"Objekt {oid}: '{p['fkAttribute']}' ist Objekt-Verweis auf {tid} und zugleich fkAttribute der Relation '{r['name']}' (doppelt deklariert)")
            if "refKey" in r:
                key = all_keys(tid).get(r["refKey"])
                if key is None:
                    err.append(f"Objekt {oid}: Relation '{r['name']}': refKey '{r['refKey']}' fehlt in {tid}")
                elif fks and len(fks) != len(refs_of(key["keyAttributes"])):
                    err.append(f"Objekt {oid}: Relation '{r['name']}': {len(fks)} fkAttributes, Key hat {len(refs_of(key['keyAttributes']))} Attribute")

    for a in m.get("DataAttributes", []):
        tid = local_id(a.get("refDataObject"), "DataObjects")
        if tid in objs:
            ks = all_keys(tid)
            if "refKey" in a:
                if a["refKey"] not in ks:
                    err.append(f"Attribut {a['elementId']}: refKey '{a['refKey']}' fehlt in {tid}")
            elif len(ks) > 1:
                err.append(f"Attribut {a['elementId']}: {tid} hat mehrere Schlüssel, refKey nötig")
        dm = doms.get(local_id(a.get("domain"), "Domains"))
        if dm and dm.get("domainType") == "Group" and a.get("multiValue") and not dm.get("key"):
            err.append(f"Attribut {a['elementId']}: Liste von Gruppen, aber Group-Domain {dm['elementId']} hat keinen Schlüssel (key)")

    for did, dm in doms.items():
        if dm.get("domainType") == "Group":
            parts = gattrs.get(did, {})
            if not parts:
                err.append(f"Group-Domain {did}: keine Teilattribute (parent = #/Domains/{did})")
            key = dm.get("key")
            if key and is_local(key):
                a = aidx.get(local_id(key, "DataAttributes", "Attributes"))
                if a is not None and parent_id(a) != did:
                    err.append(f"Group-Domain {did}: key '{key}' ist kein Teilattribut der Gruppe")
        elif did in gattrs:
            err.append(f"Domain {did}: hat Teilattribute, ist aber keine Group-Domain")
    return err


def domain_of(doc, ref, docs):
    """Verweis auf eine Domäne -> (Doc, Domänen-Objekt) oder (None, None)"""
    if not isinstance(ref, str):
        return None, None
    m = REF_RE.match(ref)
    if not m:
        return None, None
    target = docs.get(doc.path.parent / m.group("file")) if m.group("file") else doc
    if target.error or not isinstance(target.data, dict):
        return None, None
    *props, eid = [unescape(x) for x in m.group("path").split("/")[1:]]
    obj = target.coll.get("/" + "/".join(escape(x) for x in props), {}).get(eid)
    return (target, obj) if isinstance(obj, dict) else (None, None)


def inherited_value(doc, dom, prop, docs):
    """Wert von prop entlang basedOn (ohne die Domäne selbst), zyklenfest -> (Wert, Doc, Domäne) oder None"""
    seen = {id(dom)}
    cur_doc, cur = doc, dom
    while True:
        cur_doc, cur = domain_of(cur_doc, cur.get("basedOn"), docs)
        if cur is None or id(cur) in seen:
            return None
        seen.add(id(cur))
        if prop in cur:
            return cur[prop], cur_doc, cur


def check_inherited_exact(doc, docs):
    """Prüfung 12 -> Fehlerliste"""
    err = []
    doms = doc.data.get("Domains") if isinstance(doc.data, dict) else None
    for i, dm in enumerate(doms if isinstance(doms, list) else []):
        if not isinstance(dm, dict) or dm.get("domainType") != "Numeric" or "exact" in dm:
            continue
        digits = [p for p in ("totalDigits", "fractDigits") if p in dm]
        if not digits or "basedOn" not in dm:
            continue
        inh = inherited_value(doc, dm, "exact", docs)
        if inh and inh[0] is False:
            _, bdoc, base = inh
            where = "" if bdoc is doc else f" in {bdoc.path.name}"
            err.append(f"Domäne {dm.get('elementId', i)}: {', '.join(digits)} gesetzt, erbt aber exact = false von "
                       f"{base.get('elementId')}{where} (exact hier nicht angegeben; das Schema prüft basedOn nicht) – "
                       f"{', '.join(digits)} entfernen oder exact in dieser Domäne angeben")
    return err


def find_element(doc, ref, docs):
    """Verweis -> (Doc, Knoten, Element) oder None, wenn er kein einzelnes Element trifft (das meldet Prüfung 3)"""
    if not isinstance(ref, str) or not REF_RE.match(ref):
        return None
    node, _ = resolve(doc, ref, docs)
    if node is None or node[2] is None:
        return None
    f = REF_RE.match(ref).group("file")
    tdoc = docs.get(doc.path.parent / f) if f else doc
    return tdoc, node, tdoc.coll[node[1]][node[2]]


def dict_items(node, prop):
    """alle Objekte der Liste node[prop]; leer, wenn die Eigenschaft fehlt oder keine Liste ist"""
    v = node.get(prop)
    return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []


def object_scope(found, docs):
    """Knoten, deren Attribute zu einem DataObject / einer Entity gehören: das Objekt selbst, seine Supertypen und die
    Group-Domains, die ein Attribut dieser Knoten verwendet (jeweils mehrstufig). found = Ergebnis von find_element()"""
    scope, todo = set(), [found]
    while todo:
        hit = todo.pop()
        if hit is None or hit[1] in scope:
            continue
        d, node, elem = hit
        scope.add(node)
        for r in dict_items(elem, "dataRelations"):
            if r.get("isA") is True:
                todo.append(find_element(d, r.get("refDataObject"), docs))
        for r in dict_items(d.data, "Relations"):
            for this, other in (("fwd", "bwd"), ("bwd", "fwd")):
                a, b = r.get(this), r.get(other)
                if isinstance(a, dict) and isinstance(b, dict) and a.get("inherits") is True:
                    sub = find_element(d, a.get("entity"), docs)
                    if sub and sub[1] == node:
                        todo.append(find_element(d, b.get("entity"), docs))
        for a in dict_items(d.data, "DataAttributes") + dict_items(d.data, "Attributes"):
            par = find_element(d, a.get("parent"), docs)
            if par and par[1] == node:
                dom = find_element(d, a.get("domain"), docs)
                if dom and dom[2].get("domainType") == "Group":
                    todo.append(dom)
    return scope


def check_transformations(doc, docs):
    """Prüfung 13 -> (errors, warnings)"""
    err, warn = [], []
    for i, t in enumerate(dict_items(doc.data, "Transformations")):
        tid = t.get("elementId", f"#{i}")
        rule = t.get("rule")
        if t.get("is1to1") is not True and not (isinstance(rule, str) and rule.strip()):
            warn.append(f"Transformation {tid}: rule fehlt (nur bei is1to1 = true entbehrlich)")
        target = find_element(doc, t.get("targetObject"), docs)
        if target is None:
            continue
        scope = object_scope(target, docs)
        refs = t.get("targetElements")
        for ref in refs if isinstance(refs, list) else [refs]:
            hit = find_element(doc, ref, docs)
            if hit is None:
                continue
            par = find_element(hit[0], hit[2].get("parent"), docs)
            if par is None or par[1] not in scope:
                err.append(f"Transformation {tid}: targetElement '{ref}' gehört nicht zum targetObject '{t['targetObject']}'")
    return err, warn


def check_relation_verbs(m):
    """Prüfung 11 -> (errors, warnings): Verben (assocText) an Beziehungen eines InformationModels"""
    err, warn = [], []
    names = {e.get("elementId"): e.get("name") or e.get("elementId") for e in m.get("Entities", []) if isinstance(e, dict)}
    def ent(end):
        i = local_id(end.get("entity"), "Entities")
        return names.get(i, i) if i is not None else str(end.get("entity", "?"))
    for i, r in enumerate(m.get("Relations", [])):
        if not isinstance(r, dict):
            continue
        fwd, bwd = r.get("fwd"), r.get("bwd")
        if not isinstance(fwd, dict) or not isinstance(bwd, dict):
            continue
        if fwd.get("inherits") is True or bwd.get("inherits") is True:
            continue
        verb = lambda e: e.get("assocText").strip() if isinstance(e.get("assocText"), str) else ""
        vf, vb = verb(fwd), verb(bwd)
        rid = r.get("elementId", f"#{i}")
        if not vf and not vb:
            err.append(f"Beziehung {rid} ({ent(fwd)} — {ent(bwd)}): kein Verb (assocText) in fwd und bwd")
        elif not vf or not vb:
            side, a, b = ("fwd", ent(fwd), ent(bwd)) if not vf else ("bwd", ent(bwd), ent(fwd))
            warn.append(f"Beziehung {rid} ({a} → {b}): nur ein Verb – {side}.assocText fehlt")
    return err, warn


# ---------------------------------------------------------------------------------------------------------
# Schema-Prüfung
# ---------------------------------------------------------------------------------------------------------
def is_url(s):
    return isinstance(s, str) and s.lower().startswith(("http://", "https://"))


def schema_basename(s):
    """Dateiname des Schemas aus "$schema" (Pfad oder http(s)-Link, dort ohne ?query und #fragment)"""
    if not isinstance(s, str):
        return ""
    return Path(unquote(urlparse(s).path) if is_url(s) else s).name


class Schemas:
    def __init__(self, fallback_dir):
        self.fallback = Path(fallback_dir)
        self.reg, self.val = {}, {}

    def locate(self, doc):
        s = doc.data.get("$schema")
        if not isinstance(s, str) or not s:
            return None, 'kein "$schema" angegeben'
        if not is_url(s):
            p = (doc.path.parent / s).resolve()
            if p.is_file():
                return p, None
        q = (self.fallback / schema_basename(s)).resolve()
        if q.is_file():
            return q, None
        return None, f"Schema '{s}' nicht auffindbar (auch nicht in {self.fallback})"

    def validator(self, path):
        if path not in self.val:
            try:
                d = path.parent
                if d not in self.reg:
                    r = Registry()
                    for f in d.glob("*.json"):
                        r = r.with_resource(f.name, Resource.from_contents(json.loads(f.read_text())))
                    self.reg[d] = r
                v = Draft202012Validator(json.loads(path.read_text()), registry=self.reg[d])
                self.val[path] = (v, None)
            except Exception as e:
                self.val[path] = (None, f"{type(e).__name__}: {str(e)[:200]}")
        return self.val[path]

    def errors(self, doc):
        """-> (Fehlerliste, Schemapfad | None, Hinweis | None)"""
        p, miss = self.locate(doc)
        if p is None:
            return [f"SCHEMA NICHT GEFUNDEN: {miss}"], None, None
        v, bad = self.validator(p)
        if v is None:
            return [f"SCHEMA NICHT LADBAR ({p.name}): {bad}"], p, None
        try:
            es = sorted(v.iter_errors(doc.data), key=lambda e: list(map(str, e.absolute_path)))
        except Exception as e:
            return [f"SCHEMA NICHT LADBAR ({p.name}): {type(e).__name__}: {str(e)[:200]}"], p, None
        note = f"Schema-Link nicht geladen, geprüft gegen {p}" if is_url(doc.data.get("$schema")) else None
        es = drop_followup_errors(es)
        return ["Schema: /" + "/".join(map(str, e.absolute_path)) + ": " + e.message[:150] for e in es], p, note


def drop_followup_errors(es):
    """unevaluatedProperties-Folgefehler entfernen: Scheitert ein Teilschema (allOf/oneOf) an einer Stelle, zählt
    jsonschema dessen Eigenschaften nicht als "evaluated" und meldet sie zusätzlich als "unexpected", auch wenn sie
    korrekt sind. Gibt es an derselben Stelle oder darunter einen anderen Fehler, wird diese Meldung daher
    unterdrückt (sie erscheint wieder, sobald die anderen Fehler behoben sind)."""
    paths = [tuple(map(str, e.absolute_path)) for e in es]
    out = []
    for i, (e, p) in enumerate(zip(es, paths)):
        if e.validator == "unevaluatedProperties" and any(
                j != i and q[:len(p)] == p and (len(q) > len(p) or es[j].validator != "unevaluatedProperties")
                for j, q in enumerate(paths)):
            continue
        out.append(e)
    return out


# ---------------------------------------------------------------------------------------------------------
# Hauptprogramm
# ---------------------------------------------------------------------------------------------------------
def find_files(target, recursive, excludes):
    t = Path(target)
    if t.is_file():
        return [t.resolve()]
    files = sorted(t.rglob("*.json") if recursive else t.glob("*.json"))
    out = []
    for f in files:
        rel = f.relative_to(t)
        parts = list(rel.parts)
        if any(p.startswith(".") for p in parts):
            continue
        if any(fnmatch.fnmatch(p, ex) or fnmatch.fnmatch(str(rel), ex) for ex in excludes for p in parts):
            continue
        out.append(f.resolve())
    return out


def is_schema_file(data):
    """JSON-Schema-Datei: "$schema" nennt einen Dialekt auf json-schema.org (Modelle dürfen andere Links haben)"""
    s = data.get("$schema") if isinstance(data, dict) else None
    return is_url(s) and urlparse(s).hostname in ("json-schema.org", "www.json-schema.org")


def main(argv=None):
    base = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("targets", nargs="*", default=["."])
    ap.add_argument("-r", "--recursive", action="store_true")
    ap.add_argument("-s", "--schema-dir", default=str(base.parent / "json-schemas"))
    ap.add_argument("--no-schema", action="store_true")
    ap.add_argument("--exclude", action="append", default=[])
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("-q", "--quiet", action="store_true")
    a = ap.parse_args(argv)

    files = []
    for tg in a.targets:
        t = Path(tg)
        if not t.exists():
            print(f"'{tg}' existiert nicht")
            return 2
        files += [f for f in find_files(t, a.recursive, DEFAULT_EXCLUDES + a.exclude) if f not in files]
    if not files:
        print(f"keine JSON-Dateien in {', '.join(repr(x) for x in a.targets)}")
        return 2

    t = Path(a.targets[0])
    root = (t if t.is_dir() else t.resolve().parent) if len(a.targets) == 1 else Path.cwd()
    docs, schemas = Docs(root), Schemas(a.schema_dir)
    result = {}  # Datei -> {"errors": [...], "warnings": [...], "notes": [...]}
    scanned = []
    for f in files:
        d = docs.get(f)
        r = result.setdefault(d.label, {"errors": [], "warnings": [], "notes": []})
        if d.error:
            r["errors"].append(d.error)
            continue
        if not isinstance(d.data, dict):
            r["notes"].append("übersprungen (kein JSON-Objekt)")
            continue
        if is_schema_file(d.data):
            r["notes"].append("übersprungen (JSON-Schema-Datei)")
            continue
        scanned.append(d)

    edges = {}
    for d in scanned:
        r = result[d.label]
        # 1. Schema
        schema_ok = None
        if not a.no_schema:
            errs, sp, note = schemas.errors(d)
            r["errors"] += errs
            if note:
                r["notes"].append(note)
            schema_ok = sp is not None and not errs
        # 2. elementId eindeutig
        for ptr, eid, n in d.dups:
            r["errors"].append(f"elementId '{eid}' in '{ptr}' {n}x vorhanden")
        # 3. Verweise
        file_edges = []
        found, ref_lists = collect_refs(d)
        for owner, label, ref, ptr in found:
            target, why = resolve(d, ref, docs)
            is_list = target is not None and target[2] is None
            if is_list and not LIST_REF_AT.match(ptr):
                why = "meint eine ganze Liste, hier ist nur ein einzelnes Element erlaubt (#/Liste/elementId)"
            if why:
                r["errors"].append(f"Verweis '{ref}' in {ptr}: {why}")
            elif is_list:  # alle Elemente: kein einzelnes Ziel, zählt nicht für Zirkel
                if not list_of(d, ref, docs):
                    r["warnings"].append(f"Verweis '{ref}' in {ptr}: Liste ist leer, der Verweis meint zurzeit kein Element")
            elif owner is not None and target is not None:
                file_edges.append((owner, KEY_LABEL if KEY_REF_RE.search(ptr) else label, target))
                # 10. Category-Typ
                level, text = check_category_type(d, owner, label, ref, ptr, target, docs)
                if text:
                    r[level].append(text)
        edges[d.label] = file_edges
        # 5. doppelte Verweise in einer Liste
        for ptr, refs in ref_lists:
            groups = {}
            for ref in refs:
                tgt, _ = resolve(d, ref, docs)
                groups.setdefault(tgt if tgt is not None else ref, []).append(ref)
            for key, rs in groups.items():
                if len(rs) > 1:
                    same = rs[0] if len(set(rs)) == 1 else " / ".join(dict.fromkeys(rs))
                    r["warnings"].append(f"Verweis '{same}' {len(rs)}x in der Liste {ptr}")
        # 6. name eindeutig
        for ptr, nms, par, ctype, ids in d.name_dups:
            where = "".join([f" (categoryType {ctype})" if ctype else "", f" (parent {par})" if par else ""])
            shown = " / ".join(f"'{n}'" for n in nms)
            r["errors"].append(f"name {shown} in '{ptr}'{where} {len(ids)}x vergeben (elementId/Position: {', '.join(ids)})")
        # 7. $id = Dateiname
        did = d.data.get("$id")
        if isinstance(did, str) and urlparse(did).path.rsplit("/", 1)[-1] != d.path.name:
            r["warnings"].append(f"$id '{did}' entspricht nicht dem Dateinamen '{d.path.name}'")
        # 9. DataModel-spezifisch
        schema_name = schema_basename(d.data.get("$schema"))
        is_dm = schema_name == "DataModel-schema.json" or (not d.data.get("$schema") and "DataObjects" in d.data)
        if is_dm:
            if schema_ok is False:
                r["notes"].append("DataModel-Regeln übersprungen (zuerst Schemafehler beheben)")
            else:
                try:
                    r["errors"] += check_datamodel(d.data)
                except (KeyError, TypeError, AttributeError) as e:
                    r["errors"].append(f"DataModel-Regeln nicht prüfbar (Struktur unvollständig: {type(e).__name__} {e})")
        # 11. Verben an Beziehungen (InformationModel)
        if schema_name == "InformationModel-schema.json" or (not d.data.get("$schema") and "Relations" in d.data and "Entities" in d.data):
            ve, vw = check_relation_verbs(d.data)
            r["errors"] += ve
            r["warnings"] += vw
        # 12. totalDigits/fractDigits gegen geerbtes exact = false
        r["errors"] += check_inherited_exact(d, docs)
        # 13. Transformationen
        te, tw = check_transformations(d, docs)
        r["errors"] += te
        r["warnings"] += tw
    # 8. Importzyklen zwischen Dateien
    for f, text in import_cycles(scanned, docs):
        result[f]["warnings"].append(text)
    # 4. Zirkel (über alle Dateien)
    cerr, cwarn = cycle_findings(edges)
    for f, text in cerr:
        result[f]["errors"].append(text)
    for f, text in cwarn:
        result[f]["warnings"].append(text)

    n_err = n_warn = 0
    for name, r in result.items():
        n_err += len(r["errors"])
        n_warn += len(r["warnings"])
        if r["errors"] or r["warnings"] or not a.quiet:
            status = "FEHLER" if r["errors"] else ("WARNUNG" if r["warnings"] else "OK")
            tail = [] if not (r["errors"] or r["warnings"]) else [f"{len(r['errors'])} Fehler", f"{len(r['warnings'])} Warnungen"]
            print(f"{status:8} {name}" + (f"  ({', '.join(tail)})" if tail else ""))
            for x in r["errors"]:
                print(f"    FEHLER   {x}")
            for x in r["warnings"]:
                print(f"    WARNUNG  {x}")
            for x in r["notes"]:
                print(f"    Hinweis  {x}")
    print(f"\n{len(scanned)} Dateien geprüft ({len(result) - len(scanned)} übersprungen/unlesbar): {n_err} Fehler, {n_warn} Warnungen")
    return 1 if (n_err or (a.strict and n_warn)) else 0


if __name__ == "__main__":
    sys.exit(main())
