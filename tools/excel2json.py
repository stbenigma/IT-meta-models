#!/usr/bin/env python3
"""
excel2json.py - Gegenstück zu json2excel.py: liest eine Excel-Datei und erzeugt JSON.

Mit Reiter "_meta" (von json2excel.py erzeugt oder von Hand gepflegt) ist der
Rückweg verlustfrei. Ohne _meta (oder für Reiter/Felder, die dort fehlen) wird
heuristisch gelesen.

_meta-Spalten: Sheet | Field | Row | Type | ItemType | JsonKey
  Reiter-Zeile  (Field leer, Row leer): Type = sheet:overview | sheet:table |
                sheet:array | sheet:object | sheet:scalar ; JsonKey optional
  Feld-Zeile    (Field gesetzt, Row leer): Typ der Spalte bzw. des Property-Pfads
  Zell-Zeile    (Field und Row gesetzt): Typ genau dieser Zelle (Ausnahme)
  Type (Feld/Zelle): string | number | boolean | null | list | json
  ItemType (bei list): string | number | boolean | json
  sheet:derived / Type derived: abgeleitet (Facts, Diagramm-Übersicht, Spalten Diagrams/Category),
                wird übersprungen
  sheet:json    : Spalte JSON, Teilstücke aneinandergehängt = JSON-Wert der Property JsonKey
                  (Diagrams, weil Knoten/Kanten das Zelllimit sprengen)

Zellregeln mit Typ:
  leere Zelle ohne Zell-Zeile in Tabellen -> Property fehlt
  leere Zelle + string/list/null          -> "" / [] / null
  list                                    -> ein Element pro Textzeile

Heuristik ohne Typ:
  "true"/"false" -> Boolean, {…}/[…] -> JSON, Felder in LIST_FIELDS -> Liste,
  leere Zelle in Property/Value -> null, in Tabellen -> fehlt

Aufruf:
  python excel2json.py test-entities.xlsx [-o out.json] [--list-fields a,b,c]

Default-Ausgabe: <inputfile ohne Endung>-reversed.json
Benötigt: openpyxl
"""

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

from openpyxl import load_workbook

OVERVIEW = "Overview"
META = "_meta"
KV_HEADER = ("Property", "Value")
SHEET_KINDS = {"sheet:overview", "sheet:table", "sheet:array", "sheet:object", "sheet:scalar",
               "sheet:derived", "sheet:json"}
VALUE_TYPES = {"string", "number", "boolean", "null", "list", "json", "derived"}

# Von json2excel.py abgeleitete Reiter/Spalten. Neue Dateien kennzeichnen sie in _meta
# (sheet:derived bzw. Typ derived); diese Listen gelten zusätzlich für ältere Excel-Dateien.
DERIVED_SHEETS = {"Facts"}
DERIVED_COLUMNS = {
    "Entities": {"Diagrams"},
    "Attributes": {"Entity Diagrams", "Entity Category"},
    "Relations": {"Diagrams 1", "Diagrams 2", "Category 1", "Category 2"},
}
ITEM_TYPES = {"string", "number", "boolean", "json"}

# nur für die Heuristik (ohne _meta): Array-Properties aus den Schemas
LIST_FIELDS = {
    "examples", "synonyms", "keys", "elements", "tags", "notes", "languages",
    "restrictedElements", "affectedElements", "values", "connections", "sections",
    "names", "hasRoles", "worksIn", "fillsPosts", "roles", "access", "actors",
    "responsibilities",
}


class ConvError(ValueError):
    pass


# --------------------------------------------------------------------------- #
# Hilfen
# --------------------------------------------------------------------------- #
def to_text(v):
    """Zellwert als Text (z.B. wenn Excel '42' beim Eintippen zur Zahl gemacht hat)."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    if isinstance(v, (dt.datetime, dt.date, dt.time)):
        return v.isoformat()
    return str(v)


def lines_of(v):
    return [l[:-1] if l.endswith("\r") else l for l in to_text(v).split("\n")]


def set_path(target, path, value):
    parts = path.split(".")
    node = target
    for p in parts[:-1]:
        nxt = node.setdefault(p, {})
        if not isinstance(nxt, dict):
            raise ConvError(f"Pfadkonflikt bei '{path}': '{p}' ist bereits ein Wert")
        node = nxt
    node[parts[-1]] = value


# --------------------------------------------------------------------------- #
# Typisierte Umwandlung
# --------------------------------------------------------------------------- #
def decode_item(line, itype):
    if itype in (None, "string"):
        return line
    if itype == "boolean":
        return decode_typed(line, "boolean", None)
    return json.loads(line)  # number, json


def decode_typed(v, t, it):
    if t == "null":
        return None
    if t == "string":
        return "" if v is None else to_text(v)
    if t == "list":
        return [] if v is None else [decode_item(l, it) for l in lines_of(v)]
    if v is None:
        raise ConvError(f"leere Zelle bei Type={t}")
    if t == "boolean":
        if isinstance(v, bool):
            return v
        s = to_text(v).strip().lower()
        if s in ("true", "false"):
            return s == "true"
        raise ConvError(f"'{v}' ist kein boolean")
    if t == "number":
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return v
        return json.loads(to_text(v).strip())
    if t == "json":
        return json.loads(to_text(v))
    raise ConvError(f"unbekannter Type '{t}'")


# --------------------------------------------------------------------------- #
# Heuristik (ohne _meta)
# --------------------------------------------------------------------------- #
def try_json(text):
    s = text.strip()
    if s[:1] in "{[":
        try:
            return json.loads(s)
        except json.JSONDecodeError:
            pass
    return text


def decode_heuristic(path, v, list_fields):
    if path.rsplit(".", 1)[-1] in list_fields:
        return None if v is None else [try_json(l) for l in lines_of(v)]
    if isinstance(v, (dt.datetime, dt.date, dt.time)):
        return v.isoformat()
    if isinstance(v, str):
        if v in ("true", "false"):
            return v == "true"
        return try_json(v)
    return v


# --------------------------------------------------------------------------- #
# _meta lesen
# --------------------------------------------------------------------------- #
class Meta:
    def __init__(self):
        self.sheets = {}   # sheet -> (kind, jsonkey)
        self.fields = {}   # (sheet, field) -> (type, itemtype)
        self.cells = {}    # (sheet, field, row) -> (type, itemtype)

    def field_type(self, sheet, field, row=None):
        if row is not None and (sheet, field, row) in self.cells:
            return self.cells[(sheet, field, row)], True
        return self.fields.get((sheet, field)), False


def norm(v):
    if v is None:
        return None
    s = to_text(v).strip()
    return s or None


def load_meta(wb):
    meta = Meta()
    if META not in wb.sheetnames:
        return meta
    rows = list(wb[META].iter_rows(values_only=True))
    if not rows:
        return meta
    idx = {norm(h): i for i, h in enumerate(rows[0]) if norm(h)}
    for need in ("Sheet", "Type"):
        if need not in idx:
            raise ConvError(f"_meta: Spalte '{need}' fehlt")

    def get(r, k):
        i = idx.get(k)
        return norm(r[i]) if i is not None and i < len(r) else None

    for n, r in enumerate(rows[1:], start=2):
        sheet, field, row, typ = get(r, "Sheet"), get(r, "Field"), get(r, "Row"), get(r, "Type")
        if sheet is None and typ is None:
            continue
        where = f"_meta Zeile {n}"
        if sheet is None or typ is None:
            raise ConvError(f"{where}: Sheet und Type sind Pflicht")
        typ = typ.lower()
        itype = (get(r, "ItemType") or "").lower() or None
        if field is None:
            if typ not in SHEET_KINDS:
                raise ConvError(f"{where}: Reiter-Zeile braucht Type sheet:…, nicht '{typ}'")
            meta.sheets[sheet] = (typ, get(r, "JsonKey"))
            continue
        if typ not in VALUE_TYPES:
            raise ConvError(f"{where}: unbekannter Type '{typ}'")
        if itype and (typ != "list" or itype not in ITEM_TYPES):
            raise ConvError(f"{where}: ItemType '{itype}' nur bei Type=list mit {sorted(ITEM_TYPES)}")
        if row is None:
            meta.fields[(sheet, field)] = (typ, itype)
        else:
            try:
                rown = int(float(row))
            except ValueError:
                raise ConvError(f"{where}: Row '{row}' ist keine Zahl") from None
            meta.cells[(sheet, field, rown)] = (typ, itype)
    return meta


# --------------------------------------------------------------------------- #
# Reiter lesen
# --------------------------------------------------------------------------- #
def sheet_rows(ws):
    """(header, [(excel_row, werte)]) ohne komplett leere Zeilen."""
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return [], []
    header = list(rows[0])
    while header and header[-1] is None:
        header.pop()
    data=[]
    for n, r in enumerate(rows[1:], start=2):
        if r[0]==".": break #TODO how to identiy list of counts
        data.append((n, list(r[: len(header)]) + [None] * (len(header) - len(r))))
    #data = [(n, list(r[: len(header)]) + [None] * (len(header) - len(r)))
    #        for n, r in enumerate(rows[1:], start=2)]
    return [to_text(h) for h in header], data


def value_for(sheet, field, row, v, meta, list_fields, kv):
    """Liefert (hat_wert, wert)."""
    tinfo, is_cell = meta.field_type(sheet, field, row)
    if tinfo:
        if v is None and not kv and not is_cell:
            return False, None          # Tabelle: leer ohne Zell-Ausnahme = fehlt
        return True, decode_typed(v, *tinfo)
    if v is None and not kv:
        return False, None
    return True, decode_heuristic(field, v, list_fields)


def read_kv(ws, meta, list_fields):
    _, data = sheet_rows(ws)
    obj = {}
    for n, (prop, val, *_) in data:
        if prop is None:
            continue
        prop = to_text(prop)
        try:
            _, value = value_for(ws.title, prop, None, val, meta, list_fields, kv=True)
        except (ConvError, json.JSONDecodeError) as e:
            raise ConvError(f"{ws.title}!B{n} ({prop}): {e}") from None
        set_path(obj, prop, value)
    return obj


def is_derived(meta, sheet, key, field):
    t = meta.fields.get((sheet, field))
    return (t is not None and t[0] == "derived") or field in DERIVED_COLUMNS.get(key, ())


def read_json_sheet(ws):
    """Teilstücke der Spalte JSON (nach Part sortiert) zusammensetzen und parsen."""
    header, data = sheet_rows(ws)
    if "JSON" not in header:
        raise ConvError(f"{ws.title}: Spalte 'JSON' fehlt")
    ip, ij = (header.index("Part") if "Part" in header else None), header.index("JSON")
    parts = sorted((float(r[ip]) if ip is not None and r[ip] is not None else n,
                    "" if r[ij] is None else str(r[ij])) for n, r in data)
    try:
        return json.loads("".join(p for _, p in parts))
    except json.JSONDecodeError as e:
        raise ConvError(f"{ws.title}: kein gültiges JSON ({e})") from None


def read_table(ws, meta, list_fields, array, key=None):
    header, data = sheet_rows(ws)
    skip = {h for h in header if is_derived(meta, ws.title, key or ws.title, h)}
    rows_with_meta = {r for (s, _, r) in meta.cells if s == ws.title}
    items = []
    for n, row in data:
        if all(c is None for c in row) and n not in rows_with_meta:
            continue
        obj = {}
        for col, (h, v) in enumerate(zip(header, row), start=1):
            if h in skip:
                continue
            try:
                present, value = value_for(ws.title, h, n, v, meta, list_fields, kv=False)
            except (ConvError, json.JSONDecodeError) as e:
                raise ConvError(f"{ws.title}!{ws.cell(n, col).coordinate} ({h}): {e}") from None
            if present:
                set_path(obj, h, value)
        items.append(obj.get("value") if array else obj)
    return items


def guess_kind(ws):
    if ws.title == OVERVIEW:
        return "sheet:overview"
    header, data = sheet_rows(ws)
    if tuple(header) == KV_HEADER:
        if len(data) == 1 and to_text(data[0][1][0]) == ws.title:
            return "sheet:scalar"
        return "sheet:object"
    if header == ["value"]:
        return "sheet:array"
    return "sheet:table"


def convert(wb, list_fields):
    meta = load_meta(wb)
    result = {}
    for name in wb.sheetnames:
        if name == META:
            continue
        ws = wb[name]
        if name in DERIVED_SHEETS and name not in meta.sheets:
            continue                                # ältere Dateien ohne _meta-Zeile für Facts
        kind, jkey = meta.sheets.get(name, (guess_kind(ws), None))
        key = jkey or name
        if kind == "sheet:derived":
            continue
        if kind == "sheet:json":
            result[key] = read_json_sheet(ws)
            continue
        if kind == "sheet:overview":
            result.update(read_kv(ws, meta, list_fields))
        elif kind == "sheet:object":
            result[key] = read_kv(ws, meta, list_fields)
        elif kind == "sheet:scalar":
            obj = read_kv(ws, meta, list_fields)
            if len(obj) != 1:
                raise ConvError(f"{name}: sheet:scalar braucht genau eine Zeile")
            result[key] = next(iter(obj.values()))
        else:
            result[key] = read_table(ws, meta, list_fields, array=(kind == "sheet:array"), key=key)
    return result


def main(argv=None):
    ap = argparse.ArgumentParser(formatter_class=argparse.RawDescriptionHelpFormatter,
                                 description=__doc__)
    ap.add_argument("input", type=Path, help="Excel-Eingabedatei (.xlsx)")
    ap.add_argument("-o", "--output", type=Path,
                    help="JSON-Ausgabedatei (Default: <input>-reversed.json)")
    ap.add_argument("--list-fields", default="",
                    help="zusätzliche Listen-Properties für die Heuristik, kommagetrennt")
    args = ap.parse_args(argv)

    list_fields = LIST_FIELDS | {f.strip() for f in args.list_fields.split(",") if f.strip()}

    try:
        wb = load_workbook(args.input, data_only=True)
    except Exception as e:  # openpyxl wirft diverse Typen
        sys.exit(f"Fehler beim Lesen von {args.input}: {e}")

    try:
        data = convert(wb, list_fields)
    except ConvError as e:
        sys.exit(f"Fehler: {e}")

    out = args.output or args.input.with_name(f"{args.input.stem}-reversed.json")
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"geschrieben: {out}")


if __name__ == "__main__":
    main()
