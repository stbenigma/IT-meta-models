#!/usr/bin/env python3
"""
json2excel.py – Converts a model JSON (e.g. InformationModel) into an Excel file.

Rules:
  * Top-level properties whose names begin with a capital letter
    (Entities, Attributes, Relations, etc.) each become their own tab.
      - List of objects -> one row per object; nested objects
        are flattened using dot notation (fwd.entity, etc.)
      - List of non-objects -> one row per element, ‘value’ column
      - Single object (e.g. ModelInfo) -> tab with property/value rows
      - Scalar -> tab with one property/value row
  * All other top-level properties appear as individual entries on the ‘Overview’ tab.
  * The “_meta” tab (hidden) contains the type information for lossless
    conversion back using excel2json.py.

Cell values:
  * Lists -> multi-line, one element per line
  * true/false -> as text “true”/“false”
  * null, empty list, empty string -> empty cell (Distinction is specified in _meta)
  * Data rows are coloured alternately

Tab selection:
  With --sheets Entities Relations (or “Entities,Relations”), only the
  specified top-level properties are given their own tab (case-insensitive).
  All other properties appear as entries on the “Overview” tab.
  Without --sheets, every property beginning with a capital letter gets its own tab.

Additional functions (only if Entities/Relations are present):
  * The ‘Entities’ tab includes a ‘Diagrams’ column: all diagrams (except
    ‘Overall Model’ or scope=all) in which the entity appears as a node.
  * Additional “Facts” tab: two statements per relation (both directions),
    columns: Entity 1 | Entity 2 | Statement
      “One <E1> [may|must] <Verb> [one|one or several] <E2>.”
    (may = entity not mandatory, must = mandatory; verb in base form,
     is -> be; cardinality from the other end; plural for “one or several”)
    Arcs (arcNumber): one statement per group “One X must <verb> either one A or one B.”
    Inheritance (relation end with inherits=true), same rule as in the editors
    (showcaseEditors/common/js/inherit.js), shown in the last column “Inheritance”:
      Subtype: 1:1, both ends mandatory; several subtypes need an arc at the supertype end,
        a single one does not. ‘One Sub must be one Super.’ and, per arc,
        ‘One Super must be either one A or one B or ...’ (single subtype: ‘must be one A’).
      Role: 1:1, inheriting end mandatory, other end optional.
        ‘One Role must be one X.’ and ‘One X may be one Role.’ (in an arc: ‘may be either ...’).
      Neither: ordinary statements for both directions, marked in column “Inheritance”.
    Old files (entityId): relation “is” 1:1 or entity-property supertypeId = subtype.
    German template (automatic if the verbs are German; --lang de|en forces it):
      ‘Every instance of <E1> <verb> <quantity> of <E2>.’
      Quantity: exactly one / at most one / one or more / any number of instances,
      inflected according to the preposition of the verb; Participles -> “is … <participle>”,
      separable verbs -> addition at the end of the sentence (“offers …”).
    Accepts old and new field names: entity/entityId, elementRef/ref, parent/parentId.
  * At the end of the Attributes tab (2 columns: Entity Diagrams, Entity Category),
    Relations and Facts (4 columns: Diagrams 1, Diagrams 2, Category 1, Category 2)
    contain diagrams (without the overall model) and the category of the entity or entities involved.
  Both additions are derived and are ignored by excel2json.py
  (_meta: column type “derived”, Facts tab “sheet:derived”).
  Diagrams: the visible tab is only an overview (sheet:derived); the complete
  diagrams are stored as JSON in the hidden tab “_json_Diagrams” (sheet:json), because
  nodes/edges exceed the Excel cell limit of 32,767 characters.

Command:
  python json2excel.py test-entities.json [-o out.xlsx] [--show-meta] [--sheets Entities Attributes] [--lang auto|de|en]
"""

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

OVERVIEW = "Overview"
META = "_meta"
META_HEADER = ["Sheet", "Field", "Row", "Type", "ItemType", "JsonKey"]
SHEET_KINDS = ["sheet:overview", "sheet:table", "sheet:array", "sheet:object", "sheet:scalar",
               "sheet:derived", "sheet:json"]
VALUE_TYPES = ["string", "number", "boolean", "null", "list", "json", "derived"]
# sheet:derived = nur Ansicht (Facts, Diagramm-Übersicht), wird von excel2json.py übersprungen
# sheet:json    = Wert einer Top-Level-Property als JSON-Text in Teilstücken (Spalte JSON),
#                 für Werte, die das Excel-Zelllimit sprengen (Diagrams)
# derived       = abgeleitete Spalte (Diagrams, Category ...), wird beim Rückweg ignoriert
EXCEL_CELL_MAX = 32767
JSON_CHUNK = 30000
DIAGRAMS_KEY = "Diagrams"
ITEM_TYPES = ["string", "number", "boolean", "json"]
META_HELP = {
    "Sheet": "Name des Reiters (exakt wie der Reitername).",
    "Field": "Spaltenname (Tabellen) bzw. Property-Pfad (Overview/Objekt-Reiter). "
             "Leer = Zeile beschreibt den ganzen Reiter.",
    "Row": "Excel-Zeilennummer für eine Ausnahme einer einzelnen Zelle. "
           "Leer = gilt für die ganze Spalte / das Feld.",
    "Type": "Reiter-Zeile: " + ", ".join(SHEET_KINDS) +
            "\nFeld/Zelle: " + ", ".join(VALUE_TYPES),
    "ItemType": "Nur bei Type=list: " + ", ".join(ITEM_TYPES) +
                "\njson = jede Textzeile ist ein JSON-Literal.",
    "JsonKey": "Nur Reiter-Zeile: Original-Property-Name im JSON, falls er vom "
               "Reiternamen abweicht (Default: Reitername).",
}

FONT_NAME = "Arial"
MAX_COL_WIDTH = 60
LINE_HEIGHT = 15  # pt pro Textzeile
INVALID_SHEET_CHARS = re.compile(r"[\[\]:*?/\\]")

HEADER_FONT = Font(name=FONT_NAME, bold=True, color="FFFFFF")
HEADER_FILL = PatternFill("solid", start_color="305496")
BAND_FILL = PatternFill("solid", start_color="DDEBF7")
BODY_FONT = Font(name=FONT_NAME)
WRAP_TOP = Alignment(vertical="top", wrap_text=True)


# --------------------------------------------------------------------------- #
# Typen und Werte
# --------------------------------------------------------------------------- #
def item_type(items):
    """Gemeinsamer Elementtyp einer Liste; 'json', wenn gemischt oder nicht als Klartext darstellbar."""
    if not items:
        return None
    kinds = set()
    for x in items:
        if isinstance(x, bool):
            kinds.add("boolean")
        elif isinstance(x, (int, float)):
            kinds.add("number")
        elif isinstance(x, str) and x and "\n" not in x:
            kinds.add("string")
        else:  # None, "", mehrzeiliger String, Objekt, Liste
            kinds.add("json")
    return kinds.pop() if len(kinds) == 1 else "json"


def type_of(v):
    """(Type, ItemType) eines Blattwerts."""
    if v is None:
        return ("null", None)
    if isinstance(v, bool):
        return ("boolean", None)
    if isinstance(v, (int, float)):
        return ("number", None)
    if isinstance(v, str):
        return ("string", None)
    if isinstance(v, list):
        return ("list", item_type(v))
    return ("json", None)  # nur leere dicts erreichen das Blatt


def encode_item(x, itype):
    if itype == "json":
        return json.dumps(x, ensure_ascii=False)
    if itype == "boolean":
        return "true" if x else "false"
    return str(x)


def cell_value(v):
    """JSON-Wert -> Zellwert."""
    t, it = type_of(v)
    if t == "null":
        return None
    if t == "boolean":
        return "true" if v else "false"
    if t == "number":
        return v
    if t == "string":
        return v or None
    if t == "list":
        return "\n".join(encode_item(x, it) for x in v) if v else None
    return json.dumps(v, ensure_ascii=False)


def flatten(obj, prefix=""):
    """Verschachtelte dicts -> Punkt-Pfade. Leere dicts bleiben Blätter."""
    out = {}
    for k, v in obj.items():
        k = str(k)
        if "." in k:
            print(f"Warnung: Key '{k}' enthält '.', wird beim Rückweg verschachtelt",
                  file=sys.stderr)
        key = f"{prefix}.{k}" if prefix else k
        if isinstance(v, dict) and v:
            out.update(flatten(v, key))
        else:
            out[key] = v
    return out


def ordered_union(dicts):
    seen = {}
    for d in dicts:
        for k in d:
            seen.setdefault(k, None)
    return list(seen)


# --------------------------------------------------------------------------- #
# Sheet-Hilfen
# --------------------------------------------------------------------------- #
def safe_sheet_name(name, used):
    """Excel: max. 31 Zeichen, keine []:*?/\\ , eindeutig (case-insensitive)."""
    base = INVALID_SHEET_CHARS.sub("_", name)[:31] or "Sheet"
    candidate, i = base, 2
    while candidate.lower() in used:
        suffix = f"_{i}"
        candidate = base[: 31 - len(suffix)] + suffix
        i += 1
    used.add(candidate.lower())
    return candidate


def append_row(ws, values):
    ws.append(values)
    for c in ws[ws.max_row]:
        if isinstance(c.value, str) and len(c.value) > EXCEL_CELL_MAX:
            print(f"Warnung: {ws.title}!{c.coordinate} hat {len(c.value)} Zeichen, Excel kürzt "
                  f"auf {EXCEL_CELL_MAX}; der Rückweg wird diesen Wert nicht korrekt lesen",
                  file=sys.stderr)
        # Strings mit führendem '=' sonst als Formel interpretiert
        if isinstance(c.value, str) and c.value.startswith("="):
            c.data_type = "s"


def write_header(ws, headers):
    ws.append(headers)
    for c in ws[1]:
        c.font = HEADER_FONT
        c.fill = HEADER_FILL
        c.alignment = Alignment(vertical="top")
    ws.freeze_panes = "A2"


def finish_sheet(ws):
    """Body-Font, Umbruch, Bänderung, Zeilenhöhen, Autofilter, Spaltenbreiten."""
    widths = {}
    for row in ws.iter_rows(min_row=1):
        lines_in_row = 1
        for c in row:
            if c.row > 1:
                c.font = BODY_FONT
                c.alignment = WRAP_TOP
                if c.row % 2 == 1:
                    c.fill = BAND_FILL
            if c.value is not None:
                lines = str(c.value).split("\n")
                lines_in_row = max(lines_in_row, len(lines))
                widths[c.column] = max(widths.get(c.column, 0), max(len(li) for li in lines))
        if lines_in_row > 1:
            ws.row_dimensions[row[0].row].height = lines_in_row * LINE_HEIGHT
    for col, w in widths.items():
        ws.column_dimensions[get_column_letter(col)].width = min(max(w + 2, 8), MAX_COL_WIDTH)
    if ws.max_row > 1:
        ws.auto_filter.ref = ws.dimensions


# --------------------------------------------------------------------------- #
# Reiter schreiben (liefern Meta-Zeilen)
# --------------------------------------------------------------------------- #
def write_key_value_sheet(ws, pairs):
    write_header(ws, ["Property", "Value"])
    meta = []
    for k, v in pairs:
        append_row(ws, [k, cell_value(v)])
        meta.append([ws.title, k, None, *type_of(v)])
    finish_sheet(ws)
    return meta


def write_table_sheet(ws, rows, tail=(), derived=()):
    """rows: Liste von flachen dicts. Spaltentyp = häufigster Typ, Abweichungen als Zell-Meta.
    derived: abgeleitete Spalten; erhalten in _meta den Typ 'derived' und keine Zell-Zeilen."""
    headers = ordered_union(rows) or ["value"]
    headers = [h for h in headers if h not in tail] + [h for h in tail if h in headers]
    write_header(ws, headers)
    for r in rows:
        append_row(ws, [cell_value(r[h]) if h in r else None for h in headers])
    finish_sheet(ws)

    meta = []
    for h in headers:
        if h in derived:
            meta.append([ws.title, h, None, "derived", None])
            continue
        sigs = [(i, type_of(r[h])) for i, r in enumerate(rows) if h in r]
        if not sigs:
            continue
        col_sig = Counter(s for _, s in sigs).most_common(1)[0][0]
        meta.append([ws.title, h, None, *col_sig])
        for i, s in sigs:
            # leere Zellen brauchen immer eine Zell-Zeile, sonst gelten sie als "fehlt"
            empty = cell_value(rows[i][h]) is None
            if s != col_sig or empty:
                meta.append([ws.title, h, i + 2, *s])
    return meta


def write_meta_sheet(wb, sheet_rows, field_rows, show):
    ws = wb.create_sheet(META)
    write_header(ws, META_HEADER)
    for c in ws[1]:
        c.comment = Comment(META_HELP[c.value], "json2excel")
    for r in sheet_rows + field_rows:
        append_row(ws, r)
    finish_sheet(ws)

    # Dropdowns (auch für später von Hand ergänzte Zeilen)
    dv_type = DataValidation(type="list", formula1='"' + ",".join(SHEET_KINDS + VALUE_TYPES) + '"',
                             allow_blank=False, showErrorMessage=True)
    dv_item = DataValidation(type="list", formula1='"' + ",".join(ITEM_TYPES) + '"',
                             allow_blank=True, showErrorMessage=True)
    dv_row = DataValidation(type="whole", operator="greaterThanOrEqual", formula1="2",
                            allow_blank=True, showErrorMessage=True)
    ws.add_data_validation(dv_type)
    ws.add_data_validation(dv_item)
    ws.add_data_validation(dv_row)
    dv_type.add("D2:D5000")
    dv_item.add("E2:E5000")
    dv_row.add("C2:C5000")

    if not show:
        ws.sheet_state = "hidden"



# --------------------------------------------------------------------------- #
# Diagrams-Spalte und Reiter "Facts"
# --------------------------------------------------------------------------- #
SENTENCES = "Facts"
DIAGRAMS_COL = "Diagrams"


def _eid(end):
    """Entity-Referenz eines Relationsendes: 'entity' (aktuelles Schema) oder 'entityId' (alt)."""
    end = end or {}
    return end.get("entity") or end.get("entityId")


def _node_ref(n):
    """Referenz eines Diagramm-Nodes: 'elementRef' (aktuelles Schema) oder 'ref' (alt)."""
    return (n.get("elementRef") or n.get("ref")) if isinstance(n, dict) else None


def _attr_parent(a):
    """Besitzer-Entität eines Attributs: 'parent' (aktuelles Schema) oder 'parentId' (alt)."""
    return a.get("parent") or a.get("parentId")


def entity_diagrams(data):
    """{'#/Entities/E1': [Diagrammname, ...]} ohne Gesamtmodell."""
    out = {}
    for d in data.get("Diagrams") or []:
        if not isinstance(d, dict) or d.get("scope") == "all" or d.get("name") == "Gesamtmodell":
            continue
        for n in d.get("nodes") or []:
            ref = _node_ref(n)
            if ref and d.get("name") not in out.setdefault(ref, []):
                out[ref].append(d.get("name"))
    return out


def entity_categories(data):
    """{'#/Entities/E1': Kategoriename}; Category per '#/Categories/<elementId>' oder Category-id."""
    cats = {}
    for c in data.get("Categories") or []:
        if isinstance(c, dict):
            for k in (c.get("elementId") and "#/Categories/" + c["elementId"], c.get("id")):
                if k:
                    cats[k] = c.get("name") or k
    out = {}
    for e in data.get("Entities") or []:
        if isinstance(e, dict) and "elementId" in e:
            v = e.get("category") or (e.get("x-editor") or {}).get("category")
            if v:
                out["#/Entities/" + e["elementId"]] = cats.get(v, v)
    return out


def _union(ids, mapping):
    """Werte (Liste oder Einzelwert) für mehrere Entitäten, ohne Duplikate, Reihenfolge erhalten."""
    out = []
    for i in ids:
        v = mapping.get(i, [])
        for x in (v if isinstance(v, list) else [v]):
            if x not in out:
                out.append(x)
    return out


def _plural_word(w):
    if w.lower() in ("software", "information"):
        return w
    if "/" in w:
        return "/".join(_plural_word(x) for x in w.split("/"))
    if re.search("[^aeiou]y$", w):
        return w[:-1] + "ies"
    if re.search("(s|x|ch|sh|z)$", w):
        return w + "es"
    return w + "s"


def plural(name):
    """Mehrzahl des Entitätsnamens (Kopfnomen; vor 'of' bzw. letztes Wort; Klammerzusatz bleibt)."""
    m = re.match(r"^(.*?)(\s*\([^)]*\))?$", name)
    core, par = m.group(1), m.group(2) or ""
    t = core.split(" ")
    i = t.index("of") - 1 if "of" in t and t.index("of") > 0 else len(t) - 1
    t[i] = _plural_word(t[i])
    return " ".join(t) + par


def _base(x):
    if x == "is":
        return "be"
    if x == "has":
        return "have"
    if x.endswith("sses"):
        return x[:-2]
    if x.endswith(("ches", "shes", "xes")):
        return x[:-2]
    if x.endswith("ies"):
        return x[:-3] + "y"
    return x[:-1] if x.endswith("s") else x


def base_verb(verb):
    """3. Person -> Grundform; Partizipien (grouped in, described by) -> 'be ...'."""
    w = verb.split()
    if not w:
        return verb
    if w[0] in ("is", "ist"):
        w[0] = "be"
    elif w[0] == "really" and len(w) > 1:
        w[1] = _base(w[1])
    elif w[0].endswith("ed") or w[0] == "orderable":
        w = ["be"] + w
    else:
        w[0] = _base(w[0])
    return " ".join(w)


KIND_TEXT = {"sub": ("is Subtype of", "is Supertype of"), "role": ("is Role of", "has Roles"),
             "open": ("inherits (neither Subtype nor Role)", "inherited by (neither Subtype nor Role)")}


def _inherit_ends(r):
    """(erbendes Ende, anderes Ende) oder None. Aktuelles Schema: genau ein Ende mit inherits=true.
    Altes Schema (entityId): fwd 'is/ist' (mandatory, 1) auf bwd (1) ohne eigenes bwd-Verb."""
    f, b = r["fwd"], r["bwd"]
    fi, bi = f.get("inherits") is True, b.get("inherits") is True
    if fi != bi:
        return (f, b) if fi else (b, f)
    if (not fi and "entityId" in f and (f.get("assocText") or "").lower() in ("is", "ist") and f.get("mandatory")
            and f.get("cardinality") == "1" and b.get("cardinality") == "1"
            and not b.get("assocText")):
        return f, b
    return None


def _inherit_kinds(rels):
    """id(Relation) -> (Art, erbendes Ende, anderes Ende); Art: 'sub', 'role' oder 'open' (weder noch).
    Gleiche Regel wie showcaseEditors/common/js/inherit.js – bei Änderungen beide anpassen."""
    found = [(r, _inherit_ends(r)) for r in rels]
    found = [(r, *st) for r, st in found if st]

    def full(s, u):
        return (_eid(s) != _eid(u) and s.get("cardinality") == u.get("cardinality") == "1"
                and s.get("mandatory") is True and u.get("mandatory") is True)
    fulls = Counter(_eid(u) for _, s, u in found if full(s, u))
    out = {}
    for r, s, u in found:
        if "entityId" in s:                                  # altes Schema: kennt weder Rolle noch Bogenpflicht
            kind = "sub"
        elif full(s, u):
            kind = "sub" if u.get("arcNumber") is not None or fulls[_eid(u)] == 1 else "open"
        elif (_eid(s) != _eid(u) and s.get("cardinality") == u.get("cardinality") == "1"
                and s.get("mandatory") is True and u.get("inboxArc") is not True):
            kind = "role"
        else:
            kind = "open"
        out[id(r)] = (kind, s, u)
    return out


def _modal(end):
    return "must" if end.get("mandatory") else "may"


def _verb_text(end, other):
    """assocText des Endes, ersatzweise der Gegenseite (wie bisher); None, wenn keiner da ist."""
    return end.get("assocText") or other.get("assocText") or None


def _verb(end, other):
    v = _verb_text(end, other)
    return base_verb(v) if v else "<VERB FEHLT>"


def _target(other, names):
    n = names[_eid(other)]
    return f"one {n}" if other.get("cardinality") == "1" else f"one or several {plural(n)}"


# --------------------------------------------------------------------------- #
# Sprache der Verben und deutsche Satzschablone
# --------------------------------------------------------------------------- #
_DE_MARKERS = {"ist", "hat", "kann", "muss", "wird", "sein", "aus", "von", "zu", "mit", "durch",
               "für", "über", "auf", "an", "bei", "nach", "als", "gemäss", "gemäß", "mittels", "um"}
_EN_MARKERS = {"is", "has", "can", "may", "must", "be", "of", "by", "to", "with", "for", "from",
               "on", "at", "the", "as", "into"}


def detect_language(data):
    """'de' oder 'en', je nachdem, welche Sprache in den assocTexts der Relationen überwiegt.
    Je Text: Umlaut/ß oder deutsches Funktionswort -> de; englisches Funktionswort -> en;
    sonst entscheidet die Endung des ersten Worts (-t: de, -s: en)."""
    de = en = 0
    for r in data.get("Relations") or []:
        if not isinstance(r, dict):
            continue
        for side in ("fwd", "bwd"):
            t = ((r.get(side) or {}).get("assocText") or "").strip().lower()
            if not t:
                continue
            words = re.findall(r"[a-zäöüß]+", t)
            ws = set(words)
            if re.search("[äöüß]", t) or ws & _DE_MARKERS:
                de += 1
            elif ws & _EN_MARKERS:
                en += 1
            elif words and words[0].endswith("t"):
                de += 1
            elif words and words[0].endswith("s"):
                en += 1
    return "de" if de > en else "en"


DE_ITEM = "Exemplar"        # geschlechtsneutrales Bezugswort, damit kein Genus der Entitäten nötig ist

# Mengenangabe je (Kardinalität der Gegenseite ist 1?, eigenes Ende mandatory?) und Fall.
# mandatory+1: genau ein; optional+1: höchstens ein; mandatory+M: ein oder mehrere; optional+M: beliebig viele
DE_QUANT = {
    (True, True): {"nom": "genau ein Exemplar", "akk": "genau ein Exemplar",
                   "dat": "genau einem Exemplar", "gen": "genau eines Exemplars"},
    (True, False): {"nom": "höchstens ein Exemplar", "akk": "höchstens ein Exemplar",
                    "dat": "höchstens einem Exemplar", "gen": "höchstens eines Exemplars"},
    (False, True): {"nom": "ein oder mehrere Exemplare", "akk": "ein oder mehrere Exemplare",
                    "dat": "einem oder mehreren Exemplaren", "gen": "eines oder mehrerer Exemplare"},
    (False, False): {"nom": "beliebig viele Exemplare", "akk": "beliebig viele Exemplare",
                     "dat": "beliebig vielen Exemplaren", "gen": "beliebig vieler Exemplare"},
}

# Fall nach Präposition. Wechselpräpositionen: in/unter/vor/neben/hinter/zwischen -> Dativ (Lage),
# an/auf/über -> Akkusativ (Richtung); Ausnahmen in DE_CASE_PHRASE.
DE_CASE = {"aus": "dat", "bei": "dat", "mit": "dat", "nach": "dat", "von": "dat", "zu": "dat",
           "seit": "dat", "gemäss": "dat", "gemäß": "dat", "in": "dat", "unter": "dat", "vor": "dat",
           "neben": "dat", "hinter": "dat", "zwischen": "dat",
           "durch": "akk", "für": "akk", "gegen": "akk", "ohne": "akk", "um": "akk",
           "an": "akk", "auf": "akk", "über": "akk",
           "mittels": "gen", "wegen": "gen", "als": "nom"}
# Ausnahmen je vollständigem assocText (klein geschrieben)
DE_CASE_PHRASE = {"endet an": "dat", "startet an": "dat", "beteiligt an": "dat",
                  "arbeitet an": "dat", "basiert auf": "dat", "beruht auf": "dat", "unterteilt in": "akk", "aufgeteilt in": "akk"}
# Trennbare Verbzusätze, die keine Präposition sein können (wandern ans Satzende)
DE_PARTICLES = {"ab", "ein", "zusammen", "inne", "dar", "fest", "weg", "fort", "hinzu", "zurück",
                "her", "hin", "los", "frei", "vorbei", "heraus", "hinaus", "voran", "hervor",
                "herum", "weiter", "teil"}
# Mehrdeutige Fälle, bei denen der letzte Zusatz Verbpartikel statt Präposition ist
DE_SEPARABLE_PHRASE = {"bietet an", "gibt an", "gibt aus", "nimmt auf", "führt aus", "führt durch",
                       "baut auf", "sieht vor", "legt an", "stellt bereit"}
# Finite Verben mit Vorsilbe be-/ver-/er-/ent-, die vor Präposition NICHT Partizip sind
DE_FINITE = {"berichtet", "verfügt", "besteht", "beruht", "bezieht", "erstreckt", "entsteht",
             "verweist", "gehört", "gilt", "endet", "startet", "arbeitet", "dient", "läuft",
             "basiert", "existiert", "reagiert", "resultiert", "profitiert", "korrespondiert",
             "interagiert", "kommuniziert", "referenziert", "zeigt", "wirkt", "hängt", "passt"}
_DE_PREFIX_GE = re.compile(r"^(ab|an|auf|aus|bei|dar|ein|fest|fort|frei|her|hin|hinzu|los|mit|nach|"
                           r"um|vor|weg|zu|zurück|zusammen)ge\w+")
_DE_MODALS = {"kann", "muss", "darf", "soll", "wird", "will", "mag"}


def _de_is_participle(word, followed_by_prep):
    w = word.lower()
    if w in DE_FINITE or w in DE_PARTICLES or w in DE_CASE:
        return False
    if w.endswith("en") and not w.endswith("ien") and len(w) > 4:   # nicht: erschien, schien                      # beschrieben, betroffen, vergeben
        return True
    if _DE_PREFIX_GE.match(w) or (w.startswith("ge") and len(w) > 5):  # zugeordnet, genutzt
        return True
    if followed_by_prep == "passive" and w.endswith("t"):
        return True                                         # umkreist von, verantwortet durch
    if followed_by_prep and (w.endswith("iert") or re.match(r"^(be|ver|er|ent|zer|miss|unter|über|hinter|wider)\w+t$", w)):
        return True                                         # definiert für, verwaltet in
    return False


def _de_parts(text, other, mandatory):
    """Prädikat in Teilen: (finites Verb, Teile vor dem Objekt, Objekt, Satzende).
    Beispiele:  läuft in -> ('läuft', 'in', 'einem Exemplar von X', '')
                eingeschränkt durch -> ('ist', 'durch', 'ein Exemplar von X', 'eingeschränkt')
                bietet an -> ('bietet', '', 'ein Exemplar von X', 'an')
                trägt bei zu -> ('trägt', 'zu', 'einem Exemplar von X', 'bei')"""
    def obj(case, name):
        return f"{DE_QUANT[(other.get('cardinality') == '1', bool(mandatory))][case]} von {name}"

    phrase = (text or "").strip()
    low = phrase.lower()
    words = phrase.split()
    if not words:
        return lambda name: ("<VERB FEHLT>", "", obj("akk", name), "")

    def case_for(preps, default="akk"):
        if low in DE_CASE_PHRASE:
            return DE_CASE_PHRASE[low]
        for p in reversed(preps):
            if p.lower() in DE_CASE:
                return DE_CASE[p.lower()]
        return default

    # Partizip (ggf. mit Adverb davor): 'technisch verwaltet als' -> ist technisch als ... verwaltet
    for i, w in enumerate(words):
        rest = words[i + 1:]
        nxt = rest[-1].lower() if rest else ""
        fb = "passive" if nxt in ("von", "durch") else (nxt in DE_CASE)
        if _de_is_participle(w, fb) and low not in DE_SEPARABLE_PHRASE:
            if i == 0 or not _de_is_participle(words[0], False):
                pre = " ".join(words[:i] + rest)
                c = case_for(rest)
                return lambda name, pre=pre, c=c, w=w: ("ist", pre, obj(c, name), w)
            break
    finite, rest = words[0], words[1:]
    # Modalverb + Infinitiv: 'kann sein' -> kann ... sein
    if finite.lower() in _DE_MODALS and rest and rest[-1].lower() in ("sein", "werden"):
        pre = " ".join(rest[:-1])
        return lambda name, pre=pre, tail=rest[-1]: (finite, pre, obj("nom", name), tail)
    tail = ""
    if low in DE_SEPARABLE_PHRASE or (rest and rest[-1].lower() in DE_PARTICLES):
        tail, rest = rest[-1], rest[:-1]
    elif len(rest) >= 2 and rest[0].lower() in DE_PARTICLES | {"bei", "an", "auf", "aus", "mit", "vor", "zu", "nach"} \
            and rest[-1].lower() in DE_CASE:
        tail, rest = rest[0], rest[1:]                      # trägt bei zu -> trägt zu ... bei
    default = "nom" if finite.lower() in ("ist", "sind", "bleibt", "wird") else "akk"
    c = case_for(rest, default)
    pre = " ".join(rest)
    return lambda name, pre=pre, c=c, tail=tail: (finite, pre, obj(c, name), tail)


def _de_join(*parts):
    return " ".join(p for p in parts if p)


def _de_subject(name):
    return f"Jedes {DE_ITEM} von {name}"


def de_sentence(n1, end, other, names):
    fin, pre, o, tail = _de_parts(_verb_text(end, other), other, end.get("mandatory"))(names[_eid(other)])
    return f"{_de_subject(n1)} {_de_join(fin, pre, o, tail)}."


def de_arc_sentence(n1, mem, names):
    """mem: [(Relation, end, other)]. Gleiches Verb: 'X läuft entweder in A oder in B.'
    Verschiedene Verben: 'X läuft entweder in A oder nutzt B.'"""
    parts = [_de_parts(_verb_text(e, o), o, e.get("mandatory"))(names[_eid(o)]) for _, e, o in mem]
    texts = {(_verb_text(e, o) or "").lower() for _, e, o in mem}
    if len(texts) == 1:
        fin, tail = parts[0][0], parts[0][3]
        body = " oder ".join(_de_join(p[1], p[2]) for p in parts)
        return f"{_de_subject(n1)} {_de_join(fin, 'entweder', body, tail)}."
    first = parts[0]
    alts = [_de_join(first[1], first[2], first[3])] + [_de_join(*p) for p in parts[1:]]
    return f"{_de_subject(n1)} {first[0]} entweder " + " oder ".join(alts) + "."


def sentence_rows(data, lang=None):
    """Zeilen [Entity 1, Entity 2, Satz, ids1, ids2, Vererbung]: normale Relationen (beide Richtungen),
    Arc-Gruppen (either ... or) und Sätze zu Subtypen und Rollen (Vererbung: Text aus KIND_TEXT, sonst None).
    lang: 'de', 'en' oder None (automatisch aus den Verben, siehe detect_language)."""
    lang = lang or detect_language(data)
    de = lang == "de"
    names = {"#/Entities/" + e["elementId"]: e.get("name", "") for e in data.get("Entities") or []
             if isinstance(e, dict) and "elementId" in e}
    rels = [r for r in data.get("Relations") or []
            if isinstance(r, dict) and r.get("fwd") and r.get("bwd")
            and _eid(r["fwd"]) in names and _eid(r["bwd"]) in names]

    # Vererbung braucht kein Verb: ohne assocText gilt „ist“ / „is“; „ist ein(e)“ passt nicht vor eine Mengenangabe
    def is_end(e, missing):
        text = (e.get("assocText") or "").strip()
        return {**e, "assocText": "ist" if de else "is"} if missing or text.lower() in ("ist ein(e)", "ist ein", "ist eine") else e
    for i, r in enumerate(rels):
        if _inherit_ends(r):
            missing = not _verb_text(r["fwd"], r["bwd"])
            rels[i] = {**r, "fwd": is_end(r["fwd"], missing), "bwd": is_end(r["bwd"], missing)}
    kinds = _inherit_kinds(rels)
    groups, arcs = {}, {}    # (Art, supertype-id, arc) -> [erbende ids]; (entity-id, arc) -> [(Relation, end, other)]

    def add_group(kind, sub, sup, arc):
        g = groups.setdefault((kind, sup, arc), [])
        if sub not in g:
            g.append(sub)

    for r in rels:
        f, b = r["fwd"], r["bwd"]
        kind, s, u = kinds.get(id(r), (None, None, None))
        if kind in ("sub", "role"):
            # Rollen ohne Bogen schliessen sich nicht aus: je Rolle eine eigene Gruppe; alte Dateien ohne Bogen: eine Gruppe
            arc = u.get("arcNumber")
            add_group(kind, _eid(s), _eid(u), (None, _eid(s)) if kind == "role" and arc is None else arc)
            continue
        for end, other in ((f, b), (b, f)):
            if end.get("arcNumber") is not None and not end.get("inboxArc"):
                arcs.setdefault((_eid(end), end["arcNumber"]), []).append((r, end, other))
    # Subtypen auch über Entity-Property supertypeId (x-editor.supertypeId bzw. supertypeId)
    ent_subs = []
    for e in data.get("Entities") or []:
        if not isinstance(e, dict) or "elementId" not in e:
            continue
        sid = (e.get("x-editor") or {}).get("supertypeId") or e.get("supertypeId")
        eid = "#/Entities/" + e["elementId"]
        if sid in names and eid != sid:
            ent_subs.append((eid, sid))
            add_group("sub", eid, sid, None)
    arcs = {k: v for k, v in arcs.items() if len(v) > 1}
    arc_end = {(id(r), id(end)) for v in arcs.values() for r, end, _ in v}
    done_sup, done_arc, done_sub, rows = set(), set(), set(), []

    def inherit_sentences(kind, sub, sup, arc):
        """Je erbende Entität ein Satz, je Gruppe (Bogen) ein Satz aus Sicht der anderen Seite"""
        if (kind, sub, sup) not in done_sub:
            done_sub.add((kind, sub, sup))
            text = f"{_de_subject(names[sub])} ist ein {DE_ITEM} von {names[sup]}." if de else \
                f"One {names[sub]} must be one {names[sup]}."
            rows.append([names[sub], names[sup], text, [sub], [sup], KIND_TEXT[kind][0]])
        key = (kind, sup, arc)
        if key in done_sup:
            return
        done_sup.add(key)
        mem = groups[key]
        if de:
            alts = [f"ein {DE_ITEM} von {names[i]}" for i in mem]
            body = "entweder " + " oder ".join(alts) if len(alts) > 1 else alts[0]
            text = f"{_de_subject(names[sup])} " + (f"kann {body} sein." if kind == "role" else f"ist {body}.")
        else:
            alts = [f"one {names[i]}" for i in mem]
            body = "either " + " or ".join(alts) if len(alts) > 1 else alts[0]
            text = f"One {names[sup]} {'may' if kind == 'role' else 'must'} be {body}."
        rows.append([names[sup], ", ".join(names[i] for i in mem), text, [sup], list(mem), KIND_TEXT[kind][1]])

    for r in rels:
        f, b = r["fwd"], r["bwd"]
        kind, s, u = kinds.get(id(r), (None, None, None))
        if kind in ("sub", "role"):
            arc = u.get("arcNumber")
            inherit_sentences(kind, _eid(s), _eid(u), (None, _eid(s)) if kind == "role" and arc is None else arc)
            continue
        for end, other in ((f, b), (b, f)):
            n1, n2 = names[_eid(end)], names[_eid(other)]
            if (id(r), id(end)) in arc_end:
                key = (_eid(end), end["arcNumber"])
                if key in done_arc:
                    continue
                done_arc.add(key)
                mem = arcs[key]
                if de:
                    text = de_arc_sentence(n1, mem, names)
                else:
                    verbs = {_verb(e, o) for _, e, o in mem}
                    if len(verbs) == 1:
                        alts = " or ".join(_target(o, names) for _, _, o in mem)
                        body = f"{verbs.pop()} either {alts}"
                    else:
                        body = "either " + " or ".join(f"{_verb(e, o)} {_target(o, names)}" for _, e, o in mem)
                    text = f"One {n1} {_modal(end)} {body}."
                rows.append([n1, ", ".join(names[_eid(o)] for _, _, o in mem), text,
                             [_eid(end)], [_eid(o) for _, _, o in mem], None])
                continue
            text = de_sentence(n1, end, other, names) if de else \
                f"One {n1} {_modal(end)} {_verb(end, other)} {_target(other, names)}."
            rows.append([n1, n2, text, [_eid(end)], [_eid(other)],
                         KIND_TEXT["open"][0 if end.get("inherits") is True else 1] if kind == "open" else None])

    for sub, sup in ent_subs:
        inherit_sentences("sub", sub, sup, None)
    return rows


def write_diagram_view(ws, diagrams, data):
    """Reiter Diagrams als reine Übersicht: je Diagramm eine Zeile mit Anzahl Knoten/Kanten und
    den Namen der dargestellten Elemente. Wird von excel2json.py nicht zurückgelesen."""
    names = {}
    for k in ("Entities", "Relations", "Domains", "Categories"):
        for e in data.get(k) or []:
            if isinstance(e, dict) and "elementId" in e:
                names[f"#/{k}/{e['elementId']}"] = e.get("name") or e["elementId"]
    write_header(ws, ["elementId", "name", "scope", "diagramType", "Nodes", "Edges", "Elements"])
    ws["A1"].comment = Comment("Nur Ansicht. Die Diagramme werden verlustfrei aus dem versteckten "
                               "Reiter _json_Diagrams zurückgelesen; Änderungen hier gehen verloren.",
                               "json2excel")
    for d in diagrams:
        if not isinstance(d, dict):
            continue
        nodes, edges = d.get("nodes") or [], d.get("edges") or []
        refs = [_node_ref(n) for n in nodes]
        append_row(ws, [d.get("elementId"), d.get("name"), d.get("scope"), d.get("diagramType"),
                        len(nodes), len(edges),
                        "\n".join(names.get(r, r) for r in refs if r) or None])
    finish_sheet(ws)


def write_json_sheet(wb, used, key, value, show):
    """Top-Level-Wert als JSON-Text in Teilstücken <= JSON_CHUNK Zeichen; liefert die _meta-Zeile."""
    ws = wb.create_sheet(safe_sheet_name("_json_" + key, used))
    write_header(ws, ["Part", "JSON"])
    text = json.dumps(value, ensure_ascii=False)
    for i in range(0, len(text), JSON_CHUNK):
        append_row(ws, [i // JSON_CHUNK + 1, text[i:i + JSON_CHUNK]])
    ws.column_dimensions["B"].width = MAX_COL_WIDTH
    if not show:
        ws.sheet_state = "hidden"
    return [ws.title, None, None, "sheet:json", None, key]


def write_sentence_sheet(ws, rows, data):
    ed, ec = entity_diagrams(data), entity_categories(data)
    write_header(ws, ["Entity 1", "Entity 2", "Satz",
                      "Diagrams 1", "Diagrams 2", "Category 1", "Category 2", "Inheritance"])
    for n1, n2, text, ids1, ids2, kind in rows:
        append_row(ws, [n1, n2, text,
                        "\n".join(_union(ids1, ed)) or None, "\n".join(_union(ids2, ed)) or None,
                        "\n".join(_union(ids1, ec)) or None, "\n".join(_union(ids2, ec)) or None, kind])
    finish_sheet(ws)


# --------------------------------------------------------------------------- #
# Hauptlogik
# --------------------------------------------------------------------------- #
def convert(data, show_meta=False, sheets=None, lang=None):
    if not isinstance(data, dict):
        raise ValueError("Top-Level des JSON muss ein Objekt sein.")

    wb = Workbook()
    used = {META.lower()}
    ws_over = wb.active
    ws_over.title = safe_sheet_name(OVERVIEW, used)

    wanted = None
    if sheets is not None:
        wanted = {t.lower() for t in sheets}
        unknown = sorted(wanted - {k.lower() for k in data})
        if unknown:
            print(f"Warnung: Begriffe nicht im JSON gefunden: {', '.join(unknown)}",
                  file=sys.stderr)

    overview_pairs, sheet_props, json_only = [], [], []
    for key, value in data.items():
        if key == DIAGRAMS_KEY and isinstance(value, list) and wanted is not None \
                and key.lower() not in wanted:
            json_only.append((key, value))      # kein sichtbarer Reiter, aber verlustfrei ablegen
        elif key[:1].isupper() and (wanted is None or key.lower() in wanted):
            sheet_props.append((key, value))
        elif isinstance(value, dict) and value:
            overview_pairs.extend(flatten(value, key).items())
        else:
            overview_pairs.append((key, value))

    n_data = len(overview_pairs)      # danach folgen nur Zählzeilen, die excel2json.py nicht liest
    overview_pairs.append((".", ""))
    overview_pairs.append(("Categories", "count"))
    for key,value in sheet_props:
        overview_pairs.append((key, str(len(value))))

    sheet_meta = [[ws_over.title, None, None, "sheet:overview", None, None]]
    # Meta nur für die Datenzeilen: die Zählzeile "Categories | count" würde sonst den Typ
    # einer gleichnamigen Overview-Property (z.B. Categories bei --sheets) überschreiben
    field_meta = write_key_value_sheet(ws_over, overview_pairs)[:n_data]

    for key, value in sheet_props:
        ws = wb.create_sheet(safe_sheet_name(key, used))
        if key == DIAGRAMS_KEY and isinstance(value, list):
            # Knoten/Kanten sprengen das Zelllimit: Übersicht (nur Ansicht) + JSON-Reiter
            write_diagram_view(ws, value, data)
            sheet_meta.append([ws.title, None, None, "sheet:derived", None,
                               key if key != ws.title else None])
            sheet_meta.append(write_json_sheet(wb, used, key, value, show_meta))
            continue
        if isinstance(value, list) and value and all(isinstance(x, dict) for x in value):
            kind = "sheet:table"
            rows = [flatten(x) for x in value]
            tail, derived = (), ()
            ed = entity_diagrams(data)
            ec = entity_categories(data)
            if key == "Entities" and "Diagrams" in data:
                derived = (DIAGRAMS_COL,)
                for row, x in zip(rows, value):
                    row[DIAGRAMS_COL] = ed.get("#/Entities/" + str(x.get("elementId")), [])
            elif key == "Attributes":
                tail = derived = ("Entity Diagrams", "Entity Category")
                for row, x in zip(rows, value):
                    pid = _attr_parent(x)
                    row["Entity Diagrams"] = ed.get(pid, [])
                    row["Entity Category"] = ec.get(pid)
            elif key == "Relations":
                tail = derived = ("Diagrams 1", "Diagrams 2", "Category 1", "Category 2")
                for row, x in zip(rows, value):
                    i1 = _eid(x.get("fwd"))
                    i2 = _eid(x.get("bwd"))
                    row["Diagrams 1"], row["Diagrams 2"] = ed.get(i1, []), ed.get(i2, [])
                    row["Category 1"], row["Category 2"] = ec.get(i1), ec.get(i2)
            field_meta += write_table_sheet(ws, rows, tail, derived)
        elif isinstance(value, list):
            kind = "sheet:array"
            field_meta += write_table_sheet(ws, [{"value": x} for x in value])
        elif isinstance(value, dict):
            kind = "sheet:object"
            field_meta += write_key_value_sheet(ws, flatten(value).items())
        else:
            kind = "sheet:scalar"
            field_meta += write_key_value_sheet(ws, [(key, value)])
        sheet_meta.append([ws.title, None, None, kind, None, key if key != ws.title else None])

    if data.get("Entities") and data.get("Relations") and \
            ("Relations" in [k for k, _ in sheet_props]):
        ws = wb.create_sheet(safe_sheet_name(SENTENCES, used))
        write_sentence_sheet(ws, sentence_rows(data, lang), data)
        sheet_meta.append([ws.title, None, None, "sheet:derived", None, None])

    for key, value in json_only:
        sheet_meta.append(write_json_sheet(wb, used, key, value, show_meta))

    write_meta_sheet(wb, sheet_meta, field_meta, show_meta)
    return wb


def main(argv=None):
    ap = argparse.ArgumentParser(formatter_class=argparse.RawDescriptionHelpFormatter,
                                 description=__doc__)
    ap.add_argument("input", type=Path, help="JSON-Eingabedatei")
    ap.add_argument("-o", "--output", type=Path, help="Excel-Ausgabedatei (Default: <input>.xlsx)")
    ap.add_argument("--show-meta", action="store_true", help="Reiter _meta sichtbar lassen")
    ap.add_argument("-s", "--sheets", nargs="+", metavar="BEGRIFF",
                    help="Liste der Top-Level-Begriffe, für die ein Reiter erstellt wird "
                         "(Leerzeichen oder Komma getrennt, z.B. Entities Relations). "
                         "Default: alle Properties mit Grossbuchstaben")
    ap.add_argument("--lang", choices=["auto", "de", "en"], default="auto",
                    help="Sprache der Sätze im Reiter Facts. auto (Default): deutsch, "
                         "wenn die assocTexts der Relationen überwiegend deutsch sind")
    args = ap.parse_args(argv)
    sheets = [t.strip() for a in args.sheets for t in a.split(",") if t.strip()] \
        if args.sheets else None

    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f"Fehler beim Lesen von {args.input}: {e}")

    out = args.output or args.input.with_suffix(".xlsx")
    wb = convert(data, args.show_meta, sheets, None if args.lang == "auto" else args.lang)
    wb.save(out)
    print(f"geschrieben: {out}  (Reiter: {', '.join(wb.sheetnames)})")


if __name__ == "__main__":
    main()
