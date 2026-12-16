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


def write_table_sheet(ws, rows):
    """rows: Liste von flachen dicts. Spaltentyp = häufigster Typ, Abweichungen als Zell-Meta."""
    headers = ordered_union(rows) or ["value"]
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
            field_meta += write_table_sheet(ws, [flatten(x) for x in value])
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
