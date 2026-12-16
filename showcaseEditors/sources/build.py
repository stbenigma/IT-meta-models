#!/usr/bin/env python3
"""
build.py – erzeugt den Sources-Editor als EINE eigenständige HTML-Datei.

Schritte
  1. Schemas einsammeln: ab Sources-schema.json alle per $ref erreichbaren Schemadateien aus dem
     Schema-Verzeichnis lesen und – zusammen mit der Beispieldatei – nach src/generated/schemas.js
     schreiben. Damit validiert der Editor immer gegen den aktuellen Stand der Schemas im Repo.
  2. src/index.html lesen und alle <link rel="stylesheet" href="…"> und <script src="…"></script>
     inline einsetzen; Schriftdateien (url(…ttf)) als data:-URI einbetten.
  3. Ergebnis nach dist/Sources-Editor.html schreiben.

src/index.html ist auch ohne Build direkt im Browser lauffähig (Entwicklung), sofern
src/generated/schemas.js existiert (also mindestens einmal build.py gelaufen ist).

Aufruf
  python3 build.py [--schemas DIR] [--example DATEI] [--out DATEI] [--no-font]
"""
import argparse, base64, datetime, json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
ROOT_SCHEMA = "Sources-schema.json"


def collect_schemas(schema_dir: Path):
    todo, seen, out = [ROOT_SCHEMA], set(), {}
    while todo:
        name = todo.pop()
        if name in seen:
            continue
        seen.add(name)
        path = schema_dir / name
        if not path.exists():
            sys.exit(f"Schema fehlt: {path}")
        doc = json.loads(path.read_text(encoding="utf-8"))
        out[doc.get("$id", name)] = doc
        for ref in re.findall(r'"\$ref"\s*:\s*"([^"#]+)', path.read_text(encoding="utf-8")):
            todo.append(ref)
    return out


def js_json(obj):
    """JSON für die Einbettung in <script> (kein vorzeitiges </script>)."""
    return json.dumps(obj, ensure_ascii=False, indent=1).replace("</", "<\\/")


def write_generated(schemas, example, example_name):
    gen = SRC / "generated"
    gen.mkdir(exist_ok=True)
    build = {
        "date": datetime.datetime.now().isoformat(timespec="seconds"),
        "schemas": {k: v.get("version") for k, v in schemas.items()},
    }
    text = (
        "/* GENERIERT von build.py – nicht von Hand ändern. */\n"
        "window.SE = window.SE || {};\n"
        f"SE.build = {js_json(build)};\n"
        f"SE.schemas = {js_json(schemas)};\n"
        f"SE.example = {js_json({'fileName': example_name, 'data': example}) if example is not None else 'null'};\n"
    )
    (gen / "schemas.js").write_text(text, encoding="utf-8")


def inline(html: str, embed_font: bool) -> str:
    def css_repl(m):
        path = (SRC / m.group(1)).resolve()
        css = path.read_text(encoding="utf-8")

        def font_repl(fm):
            fpath = (path.parent / fm.group(1)).resolve()
            if not embed_font:
                return 'url("")'
            data = base64.b64encode(fpath.read_bytes()).decode("ascii")
            return f'url(data:font/ttf;base64,{data})'

        css = re.sub(r'url\("?([^")]+\.ttf)"?\)', font_repl, css)
        if not embed_font and "@font-face" in css:
            css = re.sub(r"@font-face\s*\{[^}]*\}", "", css)
        return f"<style>/* {m.group(1)} */\n{css}\n</style>"

    def js_repl(m):
        code = (SRC / m.group(1)).read_text(encoding="utf-8").replace("</script", "<\\/script")
        return f"<script>/* {m.group(1)} */\n{code}\n</script>"

    html = re.sub(r'<link rel="stylesheet" href="([^"]+)"\s*/?>', css_repl, html)
    html = re.sub(r'<script src="([^"]+)"></script>', js_repl, html)
    return html


def main():
    ap = argparse.ArgumentParser(description="Sources-Editor als Standalone-HTML bauen")
    ap.add_argument("--schemas", default=str(HERE.parent.parent / "metamodel-spec" / "json-schemas"))
    ap.add_argument("--example", default=str(HERE.parent.parent / "metamodel-spec" / "testfiles" / "test-filesmodel" / "testsources.json"))
    ap.add_argument("--out", default=str(HERE / "dist" / "Sources-Editor.html"))
    ap.add_argument("--no-font", action="store_true", help="Schrift Mulish nicht einbetten (Datei ~280 KB kleiner)")
    args = ap.parse_args()

    schemas = collect_schemas(Path(args.schemas))
    ex_path = Path(args.example)
    example = json.loads(ex_path.read_text(encoding="utf-8")) if ex_path.exists() else None
    write_generated(schemas, example, ex_path.name)

    html = inline((SRC / "index.html").read_text(encoding="utf-8"), not args.no_font)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print(f"Schemas: {', '.join(schemas)}")
    print(f"Beispiel: {ex_path if example is not None else '(keins)'}")
    print(f"geschrieben: {out} ({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
