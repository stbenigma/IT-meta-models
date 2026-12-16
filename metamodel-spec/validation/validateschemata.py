#!/usr/bin/env python3
"""
validate_schemas_dir.py — Validate every JSON Schema file in a directory
against the JSON Schema meta-schema (i.e. "is this a syntactically and
structurally correct JSON Schema", not "does some data instance conform to
it").

This checks, per file:
  1. The file is valid JSON at all (a broken comma etc. is reported with
     exact line/column, not a generic downstream error).
  2. The schema conforms to the JSON Schema meta-schema for its draft
     (draft is auto-detected per file from "$schema", overridable with -d).
  3. (optional, --check-refs) every local "$ref" that points at another
     file (e.g. "Category-schema.json#/$defs/Foo") actually resolves to an
     existing file in the directory tree. Remote ($http(s)) and
     same-document (#/...) refs are skipped — this only catches the
     "I renamed/moved/mistyped a sibling schema file" class of bug.
  4. (optional, --check-ids) if a schema has a relative "$id" that looks
     like a bare filename (no scheme, no leading "/"), warn if it doesn't
     match the file's actual name — a relative "$id" is resolved against
     wherever the schema is retrieved from, so a mismatch here is usually
     a copy-paste leftover rather than a deliberate choice.

Exit code is 0 only if every checked file is fully valid; non-zero (1)
otherwise, so this is CI/pre-commit friendly.

Usage:
    python3 validate_schemas_dir.py <directory> [options]

Options:
    -p, --pattern PATTERN   Glob pattern for schema files (default: *.json)
    -r, --recursive         Recurse into subdirectories
    -d, --draft {4,6,7,2019,2020}
                            Force a specific JSON Schema draft for ALL files
                            instead of auto-detecting per file from "$schema"
    --check-refs            Also verify local $ref targets exist on disk
    --check-ids              Also warn about relative $id / filename mismatches
    -v, --verbose            Print one line per file, even if valid
    -q, --quiet               Only the exit code, no output at all
"""
import argparse
import json
import sys
from pathlib import Path
from urllib.parse import urlparse

try:
    import jsonschema
    from jsonschema import Draft4Validator, Draft6Validator, Draft7Validator
    from jsonschema.validators import Draft201909Validator, Draft202012Validator
except ImportError:
    sys.exit("ERROR: jsonschema not installed. Run: pip install jsonschema")


DRAFT_MAP = {
    "4": Draft4Validator,
    "6": Draft6Validator,
    "7": Draft7Validator,
    "2019": Draft201909Validator,
    "2020": Draft202012Validator,
}

# Substrings of the "$schema" URI that identify a draft. Checked in this
# order so more specific/newer fragments aren't shadowed by older ones.
SCHEMA_URI_HINTS = [
    ("draft-04", "4"),
    ("draft-06", "6"),
    ("draft-07", "7"),
    ("draft/2019-09", "2019"),
    ("draft/2020-12", "2020"),
]

DEFAULT_DRAFT = "2020"  # jsonschema's own current default


class FileResult:
    """Collected outcome for a single schema file."""

    def __init__(self, path: Path):
        self.path = path
        self.draft_label = None
        self.json_error = None       # str | None — file isn't valid JSON at all
        self.schema_errors = []      # list[str] — meta-schema validation errors
        self.ref_warnings = []       # list[str] — dangling local $ref targets
        self.id_warnings = []        # list[str] — $id / filename mismatches

    @property
    def ok(self) -> bool:
        return self.ok_strict(strict_refs=False)

    def ok_strict(self, strict_refs: bool) -> bool:
        # ref_warnings / id_warnings are advisory by default (best-effort,
        # can have false positives for legitimate remote/absolute $ids), so
        # they do NOT affect exit code by default — only json_error and
        # schema_errors do, since those are unambiguous correctness bugs.
        # With strict_refs=True (--strict-refs, intended for CI where
        # cross-file $refs are load-bearing), a dangling $ref also fails
        # the file — a missing referenced schema means the schema is
        # incomplete, not merely "advisory".
        base_ok = self.json_error is None and not self.schema_errors
        if strict_refs:
            return base_ok and not self.ref_warnings
        return base_ok


def detect_draft(schema: dict) -> str:
    uri = schema.get("$schema", "") if isinstance(schema, dict) else ""
    for fragment, draft in SCHEMA_URI_HINTS:
        if fragment in uri:
            return draft
    return DEFAULT_DRAFT


def collect_local_refs(node, refs=None):
    """
    Recursively collect every "$ref" string value in a schema that looks
    like a reference to ANOTHER file (has a non-empty file part before any
    "#" fragment) and isn't a remote URL. Same-document refs like
    "#/$defs/Foo" are skipped — nothing to check on disk for those.
    """
    if refs is None:
        refs = []
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "$ref" and isinstance(value, str):
                file_part = value.split("#", 1)[0]
                if file_part and not urlparse(value).scheme:
                    refs.append(value)
            else:
                collect_local_refs(value, refs)
    elif isinstance(node, list):
        for item in node:
            collect_local_refs(item, refs)
    return refs


def check_refs(schema: dict, schema_path: Path) -> list[str]:
    warnings = []
    for ref in collect_local_refs(schema):
        file_part = ref.split("#", 1)[0]
        candidate = (schema_path.parent / file_part).resolve()
        if not candidate.exists():
            warnings.append(f"$ref '{ref}' -> file not found: {candidate}")
    return warnings


def check_id(schema: dict, schema_path: Path) -> list[str]:
    warnings = []
    schema_id = schema.get("$id") if isinstance(schema, dict) else None
    if not schema_id:
        return warnings
    parsed = urlparse(schema_id)
    looks_like_bare_filename = (
        not parsed.scheme
        and not schema_id.startswith("/")
        and "/" not in schema_id
    )
    if looks_like_bare_filename and schema_id != schema_path.name:
        warnings.append(
            f"$id '{schema_id}' does not match actual filename "
            f"'{schema_path.name}' — relative $id is resolved against "
            f"wherever this file is retrieved from, so a mismatch can "
            f"silently break sibling $ref resolution"
        )
    return warnings


def validate_one(path: Path, forced_draft: str | None,
                  do_check_refs: bool, do_check_ids: bool) -> FileResult:
    result = FileResult(path)

    try:
        text = path.read_text(encoding="utf-8")
    except OSError as e:
        result.json_error = f"Cannot read file: {e}"
        return result

    try:
        schema = json.loads(text)
    except json.JSONDecodeError as e:
        result.json_error = f"Not valid JSON: {e}"
        return result

    draft = forced_draft or detect_draft(schema)
    result.draft_label = draft
    validator_cls = DRAFT_MAP[draft]

    try:
        validator_cls.check_schema(schema)
    except jsonschema.exceptions.SchemaError as e:
        path_str = " -> ".join(str(p) for p in e.absolute_path) or "(root)"
        result.schema_errors.append(f"[{path_str}] {e.message}")
    except Exception as e:
        # Defensive: check_schema shouldn't raise anything else, but if the
        # loaded JSON is something check_schema can't even introspect (e.g.
        # a bare string or number instead of an object), don't let one bad
        # file kill the whole batch run.
        result.schema_errors.append(f"Unexpected error during meta-validation: {e}")

    if do_check_refs and isinstance(schema, dict):
        result.ref_warnings = check_refs(schema, path)
    if do_check_ids and isinstance(schema, dict):
        result.id_warnings = check_id(schema, path)

    return result


def find_schema_files(directory: Path, pattern: str, recursive: bool) -> list[Path]:
    glob_fn = directory.rglob if recursive else directory.glob
    return sorted(glob_fn(pattern))


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Validate every JSON Schema file in a directory against "
                    "the JSON Schema meta-schema.",
    )
    parser.add_argument("directory", type=Path, help="Directory containing schema files")
    parser.add_argument("-p", "--pattern", default="*.json",
                        help="Glob pattern for schema files (default: *.json)")
    parser.add_argument("-r", "--recursive", action="store_true",
                        help="Recurse into subdirectories")
    parser.add_argument("-d", "--draft", choices=DRAFT_MAP.keys(),
                        help="Force a specific draft for ALL files instead of "
                             "auto-detecting per file from $schema")
    parser.add_argument("--check-refs", action="store_true",
                        help="Also verify local $ref targets exist on disk")
    parser.add_argument("--strict-refs", action="store_true",
                        help="Implies --check-refs. Additionally makes a dangling "
                             "$ref an ERROR (affects exit code), not just a "
                             "warning. Use this in CI if your schemas rely on "
                             "cross-file $refs to be complete.")
    parser.add_argument("--check-ids", action="store_true",
                        help="Also warn about relative $id / filename mismatches")
    parser.add_argument("-v", "--verbose", action="store_true",
                        help="Print one line per file, even if valid")
    parser.add_argument("-q", "--quiet", action="store_true",
                        help="No output at all, exit code only")
    args = parser.parse_args(argv)

    directory = args.directory.resolve()
    if not directory.is_dir():
        if not args.quiet:
            print(f"ERROR: not a directory: {directory}")
        return 2

    files = find_schema_files(directory, args.pattern, args.recursive)
    if not files:
        if not args.quiet:
            print(f"No files matching '{args.pattern}' found in {directory}"
                  f"{' (recursively)' if args.recursive else ''}.")
        return 0

    do_check_refs = args.check_refs or args.strict_refs

    results = [
        validate_one(f, args.draft, do_check_refs, args.check_ids)
        for f in files
    ]

    def is_ok(r):
        return r.ok_strict(strict_refs=args.strict_refs)

    n_ok = sum(1 for r in results if is_ok(r))
    n_bad = len(results) - n_ok
    n_ref_warn = sum(1 for r in results if r.ref_warnings)
    n_id_warn = sum(1 for r in results if r.id_warnings)

    if not args.quiet:
        for r in results:
            rel = r.path.relative_to(directory)
            if is_ok(r):
                if args.verbose:
                    draft_str = f"draft {r.draft_label}" if r.draft_label else "?"
                    print(f"OK    {rel}  ({draft_str})")
            else:
                print(f"FAIL  {rel}")
                if r.json_error:
                    print(f"        JSON error: {r.json_error}")
                for err in r.schema_errors:
                    print(f"        Schema error: {err}")
                if args.strict_refs:
                    for w in r.ref_warnings:
                        print(f"        REF ERROR (--strict-refs): {w}")

            if not args.strict_refs:
                for w in r.ref_warnings:
                    print(f"        REF WARNING: {w}")
            for w in r.id_warnings:
                print(f"        ID WARNING: {w}")

        print()
        print(f"Checked {len(results)} file(s): {n_ok} OK, {n_bad} FAILED"
              + (f", {n_ref_warn} file(s) with dangling $ref" if do_check_refs else "")
              + (f", {n_id_warn} file(s) with $id/filename mismatch" if args.check_ids else ""))

    return 1 if n_bad else 0


if __name__ == "__main__":
    sys.exit(main())
