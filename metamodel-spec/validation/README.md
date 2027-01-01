# validation   

Python code to verify the definition of the system landscape spec.

It provides a function to validate a json-schema files.
It provides a test function to validate the json-data files against the system landscape spec

## python installation
Make sure, you have python3 with the package jsonschema installed.
python3 -m pip install "jsonschema>=4.18"

## jsonvalidate.py
pyhton file callable from operating system

Validate a JSON file against a JSON Schema file. 

Usage:<br> 
python3 jsonvalidate.py \<json_file\> [--schema \<schema_file or url\>] [options]

Options: 
- -v, --verbose Show all validation errors (default: stop at first) 
- -q, --quiet Exit code only, no output 
- -d, --draft {4,6,7,2019,2020}<br>
           Force a specific JSON Schema draft validator. <br>
          Auto-detected from $schema if omitted. <br>
         default 2020 
- -h, --help Show this help message

positional arguments:
-  json_file             Path to the JSON data file<br> 

`--schema` Path or url of the JSON Schema file to validate against. Default: `$schema` entry of the JSON data file

## validate_semantics.py
Prüft JSON-Modelldateien (eine Datei, mehrere Dateien oder Verzeichnisse) gegen ihr JSON-Schema (aus `$schema`)
und gegen semantische Regeln: elementId eindeutig, Verweise `datei#/Liste/id` auflösbar
(`datei#/Liste` = alle Elemente, nur in `elements` von Rights und Responsibilities), Zirkel (Warnung),
Hierarchie-Zyklen über `parent`/`basedOn` u. a. (Fehler), doppelte Verweise, name eindeutig (bei Categories je
`categoryType` und `parent`), `$id` = Dateiname, Importzyklen zwischen Dateien, DataModel-Regeln, Category-Typ (ein Element
referenziert nur Categories mit passendem `categoryType`), Transformationen (`targetElements` gehören zum `targetObject`;
fehlende `rule` ohne `is1to1` als Warnung). Details im Kopf der Datei.

Benötigt `pip install "jsonschema>=4.18"`.

Usage:<br>
python3 validate_semantics.py [verzeichnis|datei ...] [-r] [-s json-schemas] [--no-schema] [--exclude GLOB] [--strict] [-q]

Auf GitHub prüft der Workflow `.github/workflows/validate-json.yml` bei jedem Pull Request die geänderten JSON-Dateien;
manuell startbar unter Actions > "Validate JSON models" > Run workflow (mit frei wählbarem Pfad).
