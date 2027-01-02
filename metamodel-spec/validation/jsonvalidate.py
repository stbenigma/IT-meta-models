#!/usr/bin/env python3

import argparse
import json
import logging
import sys
from pathlib import Path
from urllib.parse import urlparse, urljoin
from urllib.request import url2pathname,urlopen

try:
    import jsonschema
    from jsonschema import Draft4Validator, Draft6Validator, Draft7Validator
    from jsonschema.validators import Draft201909Validator, Draft202012Validator
    import jsonschema.exceptions
except ImportError:
    sys.exit("ERROR: jsonschema not installed. Run: pip install jsonschema")

try:
    from referencing import Registry, Resource
    from referencing import exceptions as ref_exc
    import referencing.jsonschema as rjs

    _REFERENCING_AVAILABLE = True
except ImportError:
    _REFERENCING_AVAILABLE = False

DRAFT_MAP = {
    "4": Draft4Validator,
    "6": Draft6Validator,
    "7": Draft7Validator,
    "2019": Draft201909Validator,
    "2020": Draft202012Validator,
}
# Maps draft key → referencing specification constant (used in retrieve callback)
_DRAFT_SPEC_MAP = None  # populated lazily if referencing is available


def _get_draft_spec_map():
    global _DRAFT_SPEC_MAP
    if _DRAFT_SPEC_MAP is None and _REFERENCING_AVAILABLE:
        _DRAFT_SPEC_MAP = {
            "4": rjs.DRAFT4,
            "6": rjs.DRAFT6,
            "7": rjs.DRAFT7,
            "2019": rjs.DRAFT201909,
            "2020": rjs.DRAFT202012,
        }
    return _DRAFT_SPEC_MAP


# $schema URI fragments → draft key
SCHEMA_URI_HINTS = {
    "draft-04": "4",
    "draft-06": "6",
    "draft-07": "7",
    "draft/2019-09": "2019",
    "draft/2020-12": "2020",
}

STD_IM_PATH = Path(__file__).parent.parent
STD_SCHEMA_PATH = STD_IM_PATH / "json-schemas"


def _require_std_schema_path():
    """
    Validate the default schema directory lazily, at actual point of use
    (main()), instead of at module import time.

    Module-level `assert` has two problems:
      1. It is stripped entirely when Python runs with -O, silently
         disabling the check instead of failing fast.
      2. It makes the module unimportable (e.g. for tests, or as a
         library that always passes its own schema_dir and never
         touches STD_SCHEMA_PATH) whenever the expected directory layout
         isn't present, even though nothing in that import path needs it.
    """
    if not STD_IM_PATH.is_dir():
        sys.exit(f"ERROR: Directory does not exist: {STD_IM_PATH}")
    if not STD_SCHEMA_PATH.is_dir():
        sys.exit(f"ERROR: Directory does not exist: {STD_SCHEMA_PATH}")


def load_json(path: Path, label: str = "") -> object:
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as e:
        sys.exit(f"ERROR: Cannot read {label} '{path}': {e}")
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        sys.exit(f"ERROR: {label} '{path}' is not valid JSON: {e}")


def check_schema(schema,
                 draft: str,
                 quiet: bool) -> object:
    """
    select a validator according to draft or the $schma in schema if no draft given
    checks validity of schema-file
    :param schema: json-schema-file
    :param draft: number of the draft to be used
    :param quiet: don't print any warnings (output only — must NOT change control flow)
    :return: validator_cls: validator to be used to validate the json file, or None if
             the schema itself is invalid
            draft_label: info about the chosen draft
            schema_error: the SchemaError message if the schema is invalid, else None
    """
    # ── Select validator ──────────────────────────────────────────────────────
    validator_cls, draft_label = _pick_validator_class(schema=schema,
                                                       forced_draft=draft)

    # ── Validate schema itself (meta-validation) ──────────────────────────────
    # NOTE: quiet only suppresses printing, it must never change whether we
    # treat an invalid schema as invalid. Previously, with quiet=True this
    # exception was swallowed and validator_cls was returned anyway, silently
    # validating data against a broken schema.
    try:
        validator_cls.check_schema(schema)
    except jsonschema.exceptions.SchemaError as e:
        if not quiet:
            print(f"WARNING: The schema itself has an issue: {e.message}\n")
        return None, draft_label, e.message
    return validator_cls, draft_label, None


def _detect_draft(schema: dict) -> str | None:
    uri = schema.get("$schema", "")
    for fragment, draft in SCHEMA_URI_HINTS.items():
        if fragment in uri:
            return draft
    return None


def _pick_validator_class(schema: dict, forced_draft: str | None):
    draft = forced_draft or _detect_draft(schema)
    if draft:
        cls = DRAFT_MAP.get(draft)
        if cls is None:
            sys.exit(f"ERROR: Unknown draft '{draft}'. Valid: {', '.join(DRAFT_MAP)}")
        return cls, draft
    # Fall back to the jsonschema default (currently Draft-202012)
    return Draft202012Validator, "2020"


def format_error(err: jsonschema.exceptions.ValidationError, index: int) -> str:
    if isinstance(err, str): return err
    path = " → ".join(str(p) for p in err.absolute_path) or "(root)"
    schema_path = " → ".join(str(p) for p in err.absolute_schema_path)
    lines = [
        f"  [{index}] Path      : {path}",
        f"       Schema path: {schema_path}",
        f"       Message    : {err.message}",
    ]
    if err.context:
        lines.append(f"       Sub-errors : {len(err.context)}")
    return "\n".join(lines)


def _sort_key(e):
    """
    Sort key for a mix of str (schema-level error messages) and
    jsonschema ValidationError objects.

    absolute_path can contain both int (array index) and str (object key)
    segments, e.g. [0, "name"] vs ["title"]. Python 3 cannot compare int
    and str directly, so sorted() would raise TypeError as soon as two
    errors diverge in path *type* at the same position. Normalise every
    segment to str before comparing.
    """
    if isinstance(e, str):
        return (1, [e])  # plain error striings sort after real ValidationErrors, grouped together
    return (0, [str(p) for p in e.absolute_path])


def _make_local_registry(schema_dir: Path, draft: str):
    """
    Return a Registry with a retrieve callback for $ref targets.

    dovalidate() gives the root schema an absolute base URI (file:// URI of the
    schema file, or its http(s) URL). referencing then resolves every relative
    $ref against the URI of the schema in which the $ref stands, so retrieve()
    normally receives absolute URIs:
      1. file:// URI      → read the file
      2. http(s):// URI   → download
      3. relative path    → fallback only (no absolute base known):
                            resolved against schema_dir

    Note: retrieve() receives only the file part of a $ref — the JSON Pointer
    fragment (#/foo/bar) is stripped by referencing before calling retrieve().
    """
    if not _REFERENCING_AVAILABLE:
        return None

    spec = _get_draft_spec_map().get(draft, rjs.DRAFT202012)
    # Base URI must end with "/" so urljoin treats it as a directory, not a file.
    base_uri = schema_dir.resolve().as_uri() + "/"

    def retrieve(uri: str) -> Resource:
        parsed = urlparse(uri)
        if parsed.scheme in ("http", "https"):
            try:
                with urlopen(uri) as response:
                    content = json.loads(response.read().decode("utf-8"))
            except (OSError, ValueError) as e:
                raise ref_exc.NoSuchResource(ref=uri) from e
            return Resource.from_contents(content, default_specification=spec)
        if parsed.scheme == "file":
            # Already absolute file URI — use directly.
            candidate = Path(url2pathname(parsed.path)).resolve()
        else:
            # Relative ref, possibly with ".." segments.
            # urljoin resolves ".." correctly against the base directory URI.
            absolute_uri = urljoin(base_uri, uri)
            candidate = Path(url2pathname(urlparse(absolute_uri).path)).resolve()

        if not candidate.exists():
            raise ref_exc.NoSuchResource(ref=uri)

        try:
            content = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as e:
            raise ref_exc.NoSuchResource(ref=uri) from e

        return Resource.from_contents(content, default_specification=spec)

    return Registry(retrieve=retrieve)

def readschemafile(schemapath):
    """
    Read schemafile from file or from  url
    check validity of schema file against standard json-schema
    :param schemafile: filepath or url to schema-json-file.
    :return: content of schema-file
    """
    if isinstance(schemapath,Path):
        #local path
        if schemapath.is_file():
            with Path(schemapath).open("r", encoding="utf-8") as f:
                schema = json.load(f)
        else:
            print(f"ERROR: schema file not found: {schemapath}")
            sys.exit(2)
    else:
        with urlopen(schemapath) as response:
            schema = json.loads(response.read().decode("utf-8"))
    return schema


def schema_base_uri(schemapath) -> str:
    """
    Absolute URI of a schema location: file:// URI for a local Path,
    the URL itself for http(s).
    """
    if isinstance(schemapath, Path):
        return schemapath.resolve().as_uri()
    return str(schemapath)


def dovalidate(data, schema, draft: str = None, quiet: bool = True,
               schema_dir: Path = STD_SCHEMA_PATH, base_uri: str | None = None):
    """
    Validate data against schema.
    base_uri: absolute URI where the schema was read from (see schema_base_uri()).
              Relative $id / $ref in the schema - and in every schema it references -
              are resolved against the location of the schema in which they stand.
              Without base_uri relative $refs are resolved against schema_dir.
    """
    validator_cls, draft_label, schema_error = check_schema(schema=schema,
                                                            draft=draft,
                                                            quiet=quiet)

    if validator_cls is None:
        # Schema itself is invalid — this must be reported as an error
        # regardless of --quiet, never silently treated as "valid".
        return [f"Schema invalid: {schema_error}"], draft_label

    registry = _make_local_registry(schema_dir=schema_dir, draft=draft_label)

    # ── Build validator ───────────────────────────────────────────────────────
    validator_kwargs = {}
    if registry is not None:
        validator_kwargs["registry"] = registry
    # ── Validate data ─────────────────────────────────────────────────────────
    if base_uri and isinstance(schema, dict):
        # A relative (or missing) $id is resolved against the schema's own location,
        # so the schema gets an absolute base URI for all its relative $refs.
        schema = {**schema, "$id": urljoin(base_uri, schema.get("$id", ""))}
    validator = validator_cls(schema=schema, **validator_kwargs)
    try:
        errors = [e for e in validator.iter_errors(data)]
    except Exception as exp:
        # This most commonly fires when $ref resolution fails (e.g. a
        # referenced schema file could not be found via the registry's
        # retrieve callback). Report it as a validation error — do NOT
        # print via logging here, since logging's last-resort handler
        # writes to stderr regardless of --quiet, breaking the "-q =
        # no output" contract. The caller (main) decides what to print.
        errors = [f"Validator error (likely unresolved $ref) in schema: {exp}"]
    errors = sorted(errors, key=_sort_key)
    return errors, draft_label


def main(args=None):
    parser = argparse.ArgumentParser(
        description="""
validate_json.py — Validate a JSON file against a JSON Schema file.

Usage:
    python validate_json.py <json_file> <schema_file> [options]

Options:
    -v, --verbose       Show all validation errors (default: stop at first)
    -q, --quiet         Exit code only, no output
    -e, --errors        show errors even in quiet mode
    --draft {4,6,7,2019,2020}
                        Force a specific JSON Schema draft validator.
                        Auto-detected from $schema if omitted.
                        default 2020
    -h, --help          Show this help message

""",
        add_help=True,
    )
    parser.add_argument("json_file", type=Path, help="Path to the JSON data file")

    parser.add_argument(
        "--schema",
        type=str,
        default=None,
        help="Path or url to the JSON Schema file. Default: $schema entry in json datafile"
    )
    parser.add_argument(
        "-v", "--verbose",
        action="store_true",
        help="Collect and show ALL validation errors (default: stop at first)",
    )
    parser.add_argument(
        "-q", "--quiet",
        action="store_true",
        help="Suppress all output; communicate result via exit code only",
    )
    parser.add_argument(
        "-e", "--errors",
        action="store_true",
        help="show errors even in quiet mode",
    )
    parser.add_argument(
        "-d", "--draft",
        choices=DRAFT_MAP.keys(),
        metavar="{" + ",".join(DRAFT_MAP) + "}",
        help="Force a specific JSON Schema draft (auto-detected from $schema if omitted, defaulted to 2020 if none found)",
    )
    args = parser.parse_args(args)

    jsoninputfile = args.json_file.resolve()
    data = load_json(jsoninputfile, "JSON data file")
    if data.get("$id") is not None and data.get("$id") != args.json_file.name:
        if not args.quiet:
            print(f"WARNING: Filename in datafile.$id ({data.get('$id')}) does not correspond to filename ({args.json_file.name})")


    schemapath = None
    if args.schema is None:
        #check datafile for $schema
        if data.get("$schema") is not None:
            schemapath = data.get("$schema")
            if schemapath.startswith(("http://", "https://")):
                pass  # string is file for url
            elif schemapath.startswith("file:"):
                schemapath = Path(url2pathname(urlparse(schemapath).path)).resolve()
            else:
                # relative path: anchored to the directory of the datafile
                # (not to the current working directory), e.g. "../../json-schemas/x.json"
                schemapath = (jsoninputfile.parent / url2pathname(schemapath)).resolve()
    elif args.schema.startswith(("http://", "https://")):
        schemapath=args.schema #URL read in readdatafile
    elif Path(args.schema).is_file():
        schemapath = Path(args.schema).resolve() #get full path
    
    if schemapath is None:
        if not args.quiet and not args.errors:
            print(f"ERROR: schema file: not in datafile ($schema) nor URL nor path given: {args.schema}")
        sys.exit(2)
    schema = readschemafile(schemapath=schemapath)

    # ── Load files ────────────────────────────────────────────────────────────
    errors, draft_label = dovalidate(data=data, schema=schema,
                                     draft=args.draft,
                                     quiet=args.quiet,
                                     schema_dir=schemapath.parent if isinstance(schemapath, Path) else STD_SCHEMA_PATH,
                                     base_uri=schema_base_uri(schemapath))

    if not args.quiet or (args.errors and errors):
        print ("="*50)
        print(f"Validator  : JSON Schema Draft {draft_label}")
        print(f"Data file  : {Path(args.json_file).parent.name}/{Path(args.json_file).name}")
        print(f"Schema file: {schemapath}")
        print()

    if args.verbose:
        if not errors:
            if not args.quiet:
                print("✓ VALID — no errors found.")
            sys.exit(0)
        if not args.quiet or args.errors:
            print(f"✗ INVALID — {len(errors)} error(s) found:\n")
            for i, err in enumerate(errors, 1):
                print(format_error(err, i))
                print()
        sys.exit(1)
    else:
        if errors:
            if not args.quiet or args.errors:
                print("✗ INVALID — first error:\n")
                print(format_error(errors[0], 1))
                print()
                print("Tip: use -v / --verbose to see all errors.")
            sys.exit(1)
        else:
            if not args.quiet:
                print("✓ VALID — no errors found.")
        sys.exit(0)
    return


if __name__ == "__main__":
    # Deferred check (see _require_std_schema_path docstring): only enforced
    # when running as a script, not on plain module import.
    _require_std_schema_path()
    main()