"""
build_lib.py – gemeinsame Build-Schritte der Showcase-Editoren.

  collect_schemas(schema_dir, root_schema)   ab root_schema alle per $ref erreichbaren Schemadateien lesen
  write_generated(path, ns, schemas, example, example_name)
                                             src/generated/schemas.js schreiben (window.<ns>.build/.schemas/.example)
  inline(html, src_dir, embed_font)          <link rel="stylesheet" href> und <script src> inline einsetzen,
                                             Schriftdateien (url(…ttf)) als data:-URI einbetten
  build(...)                                 alles zusammen, wie es die build.py der Editoren aufruft

<ns>.build = { date, release }: release ist der Git-Tag aus der Umgebungsvariablen EDITOR_RELEASE (setzt die Release-Action),
bei einem lokalen Build null. Er gilt für Editor und eingebettete Schemas gemeinsam.

Pfade in src/index.html dürfen auf ../../common/… zeigen; sie werden relativ zu src_dir aufgelöst.
"""
import base64, datetime, json, os, re, sys
from pathlib import Path


def collect_schemas(schema_dir: Path, root_schema: str):
    todo, seen, out = [root_schema], set(), {}
    while todo:
        name = todo.pop()
        if name in seen:
            continue
        seen.add(name)
        path = schema_dir / name
        if not path.exists():
            sys.exit(f"Schema fehlt: {path}")
        text = path.read_text(encoding="utf-8")
        doc = json.loads(text)
        out[doc.get("$id", name)] = doc
        todo.extend(re.findall(r'"\$ref"\s*:\s*"([^"#]+)', text))
    return out


def js_json(obj):
    """JSON für die Einbettung in <script> (kein vorzeitiges </script>)."""
    return json.dumps(obj, ensure_ascii=False, indent=1).replace("</", "<\\/")


def write_generated(path: Path, ns: str, schemas, example, example_name):
    path.parent.mkdir(parents=True, exist_ok=True)
    build = {
        "date": datetime.datetime.now().isoformat(timespec="seconds"),
        "release": os.environ.get("EDITOR_RELEASE") or None,
    }
    ex = js_json({"fileName": example_name, "data": example}) if example is not None else "null"
    path.write_text(
        "/* GENERIERT von build.py – nicht von Hand ändern. */\n"
        f"window.{ns} = window.{ns} || {{}};\n"
        f"{ns}.build = {js_json(build)};\n"
        f"{ns}.schemas = {js_json(schemas)};\n"
        f"{ns}.example = {ex};\n",
        encoding="utf-8")


def inline(html: str, src_dir: Path, embed_font: bool) -> str:
    def css_repl(m):
        path = (src_dir / m.group(1)).resolve()
        css = path.read_text(encoding="utf-8")

        def font_repl(fm):
            if not embed_font:
                return 'url("")'
            data = base64.b64encode((path.parent / fm.group(1)).resolve().read_bytes()).decode("ascii")
            return f"url(data:font/ttf;base64,{data})"

        css = re.sub(r'url\("?([^")]+\.ttf)"?\)', font_repl, css)
        if not embed_font and "@font-face" in css:
            css = re.sub(r"@font-face\s*\{[^}]*\}", "", css)
        return f"<style>/* {m.group(1)} */\n{css}\n</style>"

    def js_repl(m):
        code = (src_dir / m.group(1)).resolve().read_text(encoding="utf-8").replace("</script", "<\\/script")
        return f"<script>/* {m.group(1)} */\n{code}\n</script>"

    html = re.sub(r'<link rel="stylesheet" href="([^"]+)"\s*/?>', lambda m: css_repl(m), html)
    html = re.sub(r'<script src="([^"]+)"></script>', lambda m: js_repl(m), html)
    return html


def build(src_dir: Path, ns: str, schema_dir: Path, root_schema: str, example_path: Path, out: Path, embed_font=True):
    schemas = collect_schemas(schema_dir, root_schema)
    example = json.loads(example_path.read_text(encoding="utf-8")) if example_path.exists() else None
    write_generated(src_dir / "generated" / "schemas.js", ns, schemas, example, example_path.name)
    html = inline((src_dir / "index.html").read_text(encoding="utf-8"), src_dir, embed_font)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print(f"Schemas: {', '.join(schemas)}")
    print(f"Beispiel: {example_path if example is not None else '(keins)'}")
    print(f"geschrieben: {out} ({out.stat().st_size // 1024} KB)")
