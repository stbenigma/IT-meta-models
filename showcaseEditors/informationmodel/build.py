#!/usr/bin/env python3
"""
build.py – erzeugt den Informationsmodell-Editor als EINE eigenständige HTML-Datei.

  1. Ab InformationModel-schema.json alle per $ref erreichbaren Schemas aus metamodel-spec/json-schemas lesen und
     zusammen mit der Beispieldatei nach src/generated/schemas.js schreiben (der Editor validiert damit immer
     gegen den aktuellen Stand der Schemas im Repo).
  2. src/index.html lesen, alle Stylesheets und Skripte (eigene und ../../common/…) inline einsetzen,
     die Schrift Mulish als data:-URI einbetten.
  3. Ergebnis: dist/Informationsmodell-Editor.html

Aufruf:  python3 build.py [--schemas DIR] [--example DATEI] [--out DATEI] [--no-font]
"""
import argparse, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.dont_write_bytecode = True  # kein __pycache__ in common/
sys.path.insert(0, str(HERE.parent / "common"))
import build_lib  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description="Informationsmodell-Editor als Standalone-HTML bauen")
    ap.add_argument("--schemas", default=str(ROOT / "metamodel-spec" / "json-schemas"))
    ap.add_argument("--example", default=str(ROOT / "metamodel-spec" / "testfiles" / "test-filesmodel" / "Verlag-Beispiel-aus-dem-Whitepaper.json"))
    ap.add_argument("--out", default=str(HERE / "dist" / "Informationsmodell-Editor.html"))
    ap.add_argument("--no-font", action="store_true", help="Schrift Mulish nicht einbetten (Datei ~280 KB kleiner)")
    a = ap.parse_args()
    build_lib.build(HERE / "src", "IM", Path(a.schemas), "InformationModel-schema.json", Path(a.example), Path(a.out), not a.no_font)


if __name__ == "__main__":
    main()
