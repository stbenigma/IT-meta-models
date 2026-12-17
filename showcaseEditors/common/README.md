# common – gemeinsame Module der Showcase-Editoren

Fachneutrale Bausteine, die jeder Editor (Organisation, Domains, später Sources u. a.) per `<script src="../../common/…">`
einbindet; `build.py` des Editors setzt sie in die Einzeldatei ein. Namensraum: `window.FY`.

| Datei | Inhalt |
|---|---|
| `build_lib.py` | Build: Schemas ab Wurzelschema einsammeln, `src/generated/schemas.js` schreiben, CSS/JS/Schrift inline |
| `js/util.js` | DOM/SVG-Helfer, Text messen/umbrechen |
| `js/schemaValidator.js` | JSON-Schema-Validator (Draft 2020-12, Teilmenge, `$ref` über Dateien, `unevaluatedProperties`) |
| `js/docmodel.js` | `FY.bus`; `FY.docmodel.create(cfg)`: Index der Listen, Verweise, Undo/Redo, Eigenschaften setzen ohne Umsortieren, Umbenennen mit Nachziehen, Löschen mit Aufräumen |
| `js/checks.js` | Schema + allgemeine Semantik (IDs, Verweise lokal/extern, Namen, `$id`), Zyklensuche |
| `js/fileio.js` | Öffnen/Speichern (File System Access API, sonst Download), Drag & Drop |
| `js/recent.js` | zuletzt benutzte Datei/Ordner (Handle in IndexedDB) als `startIn` der Dialoge, mit Fallback ohne `startIn` (nur Chrome/Edge) |
| `js/folder.js` | Ordner wählen und `*.json` lesen; `startIn`-Fehler → ohne `startIn`; unlesbare Einträge werden übersprungen |
| `js/extrefs.js` | Verweise in andere Dateien auflösen (`datei#/Liste/ID`, `datei`, `…/*`) und eingehende Verweise sammeln |
| `js/viewport.js` | SVG-Zeichenfläche: Pan/Zoom, Einpassen, Zentrieren, Tooltip, Klick/Hover |
| `js/picker.js` + `styles/picker.css` | Verweis per Auswahl: Modell → Elementtyp → Element, je Liste mit Such-/Filterfeld; optional „* alle“ und „ganzes Modell“ |
| `js/forms.js` | Inspector-Bausteine: Feld, Abschnitt, Tags, Notizen, Status, Derivationen, additionalProps, unbekannte Eigenschaften, Fokus-Erhalt |
| `js/ui.js` | Kopfzeile mit Modellmenü, Meldungen, Auswahl-Dialog |
| `styles/*.css`, `assets/fonts/` | Tokens und Layout gemäss Informationsmodell-Editor.html, Zeichenfläche, Schrift Mulish (SIL OFL) |

Der Sources-Editor (`../sources`) nutzt diese Module noch nicht; er hat eigene Kopien der Vorläufer
(util, schemaValidator, Teile von model/fileio/refscan/diagram). Eine Umstellung ist möglich, aber nicht erfolgt.

**Korrektur `schemaValidator.js` (mit dem Domains-Editor):** Ausgewertete Eigenschaften eines Kind-Objekts (z. B. `color`
in einem Eintrag von `additionalProps`) wurden fälschlich dem Eltern-Objekt zugerechnet; dadurch blieb eine unbekannte
Eigenschaft gleichen Namens am Eltern-Objekt unentdeckt (`unevaluatedProperties`). Jetzt übernehmen properties,
patternProperties, additionalProperties, unevaluatedProperties, items und prefixItems vom Kind nur die Fehler.
Die Kopie im Sources-Editor (`sources/src/js/schemaValidator.js`) hat denselben Fehler noch.
