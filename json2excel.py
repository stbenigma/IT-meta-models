#!/usr/bin/env python3
"""
json2excel.py - Wandelt ein Modell-JSON (z.B. InformationModel) in eine Excel-Datei um.

Regeln:
  * Top-Level-Properties, deren Name mit einem Grossbuchstaben beginnt
    (Entities, Attributes, Relations, ...), werden je ein eigener Reiter.
      - Liste von Objekten -> eine Zeile pro Objekt, verschachtelte Objekte
        werden mit Punkt-Notation flachgeklopft (fwd.entityId, ...)
      - Liste von Nicht-Objekten -> eine Zeile pro Element, Spalte "value"
      - einzelnes Objekt (z.B. ModelInfo) -> Reiter mit Property/Value-Zeilen
      - Skalar -> Reiter mit einer Property/Value-Zeile
  * Alle anderen Top-Level-Properties erscheinen als Einzeleinträge auf "Overview".
  * Reiter "_meta" (versteckt) hält die Typinformation für den verlustfreien
    Rückweg mit excel2json.py.

Zellwerte:
  * Listen -> mehrzeilig, ein Element pro Zeile
  * true/false -> als Text "true"/"false"
  * null, leere Liste, leerer String -> leere Zelle (Unterscheidung steht in _meta)
  * Datenzeilen abwechselnd eingefärbt

Reiterauswahl:
  Mit --sheets Entities Relations (oder "Entities,Relations") erhalten nur die
  genannten Top-Level-Properties einen eigenen Reiter (Gross-/Kleinschreibung egal).
  Alle anderen Properties erscheinen als Einträge auf "Overview".
  Ohne --sheets bekommt jede Property mit Grossbuchstaben einen Reiter.

Zusatzfunktionen (nur wenn Entities/Relations vorhanden):
  * Reiter Entities erhält eine Spalte "Diagrams": alle Diagramme (ausser
    "Gesamtmodell" bzw. scope=all), in denen die Entität als Node vorkommt.
  * Zusätzlicher Reiter "Facts": je Relation zwei Sätze (beide Richtungen),
    Spalten: Entity 1 | Entity 2 | Satz
      "One <E1> [may|must] <Verb> [one|one or several] <E2>."
    (may = Entität nicht mandatory, must = mandatory; Verb in Grundform,
     is -> be; Kardinalität vom anderen Ende; Plural bei "one or several")
    Arcs (arcNumber): ein Satz je Gruppe "One X must <verb> either one A or one B."
    Subtypen (Relation is/ist 1:1 oder Entity-Property supertypeId):
    "One Sub must be one Super." und
    "One Super must be either one A or one B or ...".
  * Am Ende der Reiter Attributes (2 Spalten: Entity Diagrams, Entity Category),
    Relations und Facts (4 Spalten: Diagrams 1, Diagrams 2, Category 1, Category 2)
    stehen Diagramme (ohne Gesamtmodell) und Category der beteiligten Entität(en).
  Beide Ergänzungen sind abgeleitet und werden von excel2json.py ignoriert.

Aufruf:
  python json2excel.py test-entities.json [-o out.xlsx] [--show-meta] [--sheets Entities Attributes]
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
SHEET_KINDS = ["sheet:overview", "sheet:table", "sheet:array", "sheet:object", "sheet:scalar"]
VALUE_TYPES = ["string", "number", "boolean", "null", "list", "json"]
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


def write_table_sheet(ws, rows, tail=()):
    """rows: Liste von flachen dicts. Spaltentyp = häufigster Typ, Abweichungen als Zell-Meta."""
    headers = ordered_union(rows) or ["value"]
    headers = [h for h in headers if h not in tail] + [h for h in tail if h in headers]
    write_header(ws, headers)
    for r in rows:
        append_row(ws, [cell_value(r[h]) if h in r else None for h in headers])
    finish_sheet(ws)

    meta = []
    for h in headers:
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


def entity_diagrams(data):
    """{'#/Entities/E1': [Diagrammname, ...]} ohne Gesamtmodell."""
    out = {}
    for d in data.get("Diagrams") or []:
        if not isinstance(d, dict) or d.get("scope") == "all" or d.get("name") == "Gesamtmodell":
            continue
        for n in d.get("nodes") or []:
            ref = n.get("ref") if isinstance(n, dict) else None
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


def _is_subtype(r):
    """fwd 'is/ist' (mandatory, 1) auf bwd (1) ohne eigenes bwd-Verb: fwd = Subtyp, bwd = Supertyp."""
    f, b = r["fwd"], r["bwd"]
    return ((f.get("assocText") or "").lower() in ("is", "ist") and f.get("mandatory")
            and f.get("cardinality") == "1" and b.get("cardinality") == "1"
            and not b.get("assocText"))


def _modal(end):
    return "must" if end.get("mandatory") else "may"


def _verb(end, other):
    v = end.get("assocText") or other.get("assocText")
    return base_verb(v) if v else "<VERB FEHLT>"


def _target(other, names):
    n = names[other["entityId"]]
    return f"one {n}" if other.get("cardinality") == "1" else f"one or several {plural(n)}"


def sentence_rows(data):
    """Zeilen [Entity 1, Entity 2, Satz, ids1, ids2]: normale Relationen (beide Richtungen),
    Arc-Gruppen (either ... or) und Subtyp/Supertyp-Sätze."""
    names = {"#/Entities/" + e["elementId"]: e.get("name", "") for e in data.get("Entities") or []
             if isinstance(e, dict) and "elementId" in e}
    rels = [r for r in data.get("Relations") or []
            if r.get("fwd") and r.get("bwd")
            and r["fwd"].get("entityId") in names and r["bwd"].get("entityId") in names]

    subs, arcs = {}, {}      # supertype-id -> [Subtyp-ids]; (entity-id, arc) -> [(Relation, end, other)]
    for r in rels:
        f, b = r["fwd"], r["bwd"]
        if _is_subtype(r):
            subs.setdefault(b["entityId"], []).append(f["entityId"])
            continue
        for end, other in ((f, b), (b, f)):
            if end.get("arcNumber") is not None:
                arcs.setdefault((end["entityId"], end["arcNumber"]), []).append((r, end, other))
    # Subtypen auch über Entity-Property supertypeId (x-editor.supertypeId bzw. supertypeId)
    ent_subs = []
    for e in data.get("Entities") or []:
        if not isinstance(e, dict) or "elementId" not in e:
            continue
        sid = (e.get("x-editor") or {}).get("supertypeId") or e.get("supertypeId")
        eid = "#/Entities/" + e["elementId"]
        if sid in names and eid != sid:
            ent_subs.append((eid, sid))
            if eid not in subs.setdefault(sid, []):
                subs[sid].append(eid)
    arcs = {k: v for k, v in arcs.items() if len(v) > 1}
    arc_end = {(id(r), id(end)) for v in arcs.values() for r, end, _ in v}
    done_sup, done_arc, done_sub, rows = set(), set(), set(), []

    def subtype_sentences(sub, sup):
        if (sub, sup) in done_sub:
            return
        done_sub.add((sub, sup))
        rows.append([names[sub], names[sup], f"One {names[sub]} must be one {names[sup]}.", [sub], [sup]])
        if sup not in done_sup:
            done_sup.add(sup)
            alts = [f"one {names[i]}" for i in subs[sup]]
            rows.append([names[sup], ", ".join(names[i] for i in subs[sup]),
                         f"One {names[sup]} must be " +
                         ("either " + " or ".join(alts) if len(alts) > 1 else alts[0]) + ".",
                         [sup], list(subs[sup])])

    for r in rels:
        f, b = r["fwd"], r["bwd"]
        if _is_subtype(r):
            subtype_sentences(f["entityId"], b["entityId"])
            continue
        for end, other in ((f, b), (b, f)):
            n1, n2 = names[end["entityId"]], names[other["entityId"]]
            if (id(r), id(end)) in arc_end:
                key = (end["entityId"], end["arcNumber"])
                if key in done_arc:
                    continue
                done_arc.add(key)
                mem = arcs[key]
                verbs = {_verb(e, o) for _, e, o in mem}
                if len(verbs) == 1:
                    alts = " or ".join(_target(o, names) for _, _, o in mem)
                    body = f"{verbs.pop()} either {alts}"
                else:
                    body = "either " + " or ".join(f"{_verb(e, o)} {_target(o, names)}" for _, e, o in mem)
                rows.append([n1, ", ".join(names[o["entityId"]] for _, _, o in mem),
                             f"One {n1} {_modal(end)} {body}.",
                             [end["entityId"]], [o["entityId"] for _, _, o in mem]])
                continue
            rows.append([n1, n2, f"One {n1} {_modal(end)} {_verb(end, other)} {_target(other, names)}.",
                         [end["entityId"]], [other["entityId"]]])

    for sub, sup in ent_subs:
        subtype_sentences(sub, sup)
    return rows


def write_sentence_sheet(ws, rows, data):
    ed, ec = entity_diagrams(data), entity_categories(data)
    write_header(ws, ["Entity 1", "Entity 2", "Satz",
                      "Diagrams 1", "Diagrams 2", "Category 1", "Category 2"])
    for n1, n2, text, ids1, ids2 in rows:
        append_row(ws, [n1, n2, text,
                        "\n".join(_union(ids1, ed)) or None, "\n".join(_union(ids2, ed)) or None,
                        "\n".join(_union(ids1, ec)) or None, "\n".join(_union(ids2, ec)) or None])
    finish_sheet(ws)


# --------------------------------------------------------------------------- #
# Hauptlogik
# --------------------------------------------------------------------------- #
def convert(data, show_meta=False, sheets=None):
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

    overview_pairs, sheet_props = [], []
    for key, value in data.items():
        if key[:1].isupper() and (wanted is None or key.lower() in wanted):
            sheet_props.append((key, value))
        elif isinstance(value, dict) and value:
            overview_pairs.extend(flatten(value, key).items())
        else:
            overview_pairs.append((key, value))

    overview_pairs.append((".", ""))
    overview_pairs.append(("Categories", "count"))
    for key,value in sheet_props:
        overview_pairs.append((key, str(len(value))))

    sheet_meta = [[ws_over.title, None, None, "sheet:overview", None, None]]
    field_meta = write_key_value_sheet(ws_over, overview_pairs)

    for key, value in sheet_props:
        ws = wb.create_sheet(safe_sheet_name(key, used))
        if isinstance(value, list) and value and all(isinstance(x, dict) for x in value):
            kind = "sheet:table"
            rows = [flatten(x) for x in value]
            tail = ()
            ed = entity_diagrams(data)
            ec = entity_categories(data)
            if key == "Entities" and "Diagrams" in data:
                for row, x in zip(rows, value):
                    row[DIAGRAMS_COL] = ed.get("#/Entities/" + str(x.get("elementId")), [])
            elif key == "Attributes":
                tail = ("Entity Diagrams", "Entity Category")
                for row, x in zip(rows, value):
                    pid = x.get("parentId")
                    row["Entity Diagrams"] = ed.get(pid, [])
                    row["Entity Category"] = ec.get(pid)
            elif key == "Relations":
                tail = ("Diagrams 1", "Diagrams 2", "Category 1", "Category 2")
                for row, x in zip(rows, value):
                    i1 = (x.get("fwd") or {}).get("entityId")
                    i2 = (x.get("bwd") or {}).get("entityId")
                    row["Diagrams 1"], row["Diagrams 2"] = ed.get(i1, []), ed.get(i2, [])
                    row["Category 1"], row["Category 2"] = ec.get(i1), ec.get(i2)
            field_meta += write_table_sheet(ws, rows, tail)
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
        write_sentence_sheet(ws, sentence_rows(data), data)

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
    args = ap.parse_args(argv)
    sheets = [t.strip() for a in args.sheets for t in a.split(",") if t.strip()] \
        if args.sheets else None

    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f"Fehler beim Lesen von {args.input}: {e}")

    out = args.output or args.input.with_suffix(".xlsx")
    wb = convert(data, args.show_meta, sheets)
    wb.save(out)
    print(f"geschrieben: {out}  (Reiter: {', '.join(wb.sheetnames)})")


if __name__ == "__main__":
    main()
