# common – gemeinsame Module der Showcase-Editoren

Fachneutrale Bausteine, die jeder Editor (Organisation, Domains, Attribute, Sources) per `<script src="../../common/…">`
einbindet; `build.py` des Editors setzt sie in die Einzeldatei ein. Namensraum: `window.FY`.

| Datei | Inhalt |
|---|---|
| `build_lib.py` | Build: Schemas ab Wurzelschema einsammeln, `src/generated/schemas.js` schreiben, CSS/JS/Schrift inline |
| `js/util.js` | DOM/SVG-Helfer, Text messen/umbrechen |
| `js/schemaValidator.js` | JSON-Schema-Validator (Draft 2020-12, Teilmenge, `$ref` über Dateien, `unevaluatedProperties`) |
| `js/docmodel.js` | `FY.bus`; `FY.docmodel.create(cfg)`: Index der Listen, Verweise, Undo/Redo, Eigenschaften setzen ohne Umsortieren, Umbenennen mit Nachziehen, Löschen mit Aufräumen; `sourceRefs` (alter Name `derivations`: zählen, umbenennen) |
| `js/checks.js` | Schema + allgemeine Semantik (IDs, Verweise lokal/extern, doppelte `sourceRefs`, Namen, `$id`), Zyklensuche |
| `js/fileio.js` | Öffnen/Speichern (File System Access API, sonst Download), Drag & Drop |
| `js/recent.js` | zuletzt benutzte Datei/Ordner (Handle in IndexedDB) als `startIn` der Dialoge, mit Fallback ohne `startIn` (nur Chrome/Edge) |
| `js/folder.js` | Ordner wählen und `*.json` lesen; `startIn`-Fehler → ohne `startIn`; unlesbare Einträge werden übersprungen |
| `js/extrefs.js` | Verweise in andere Dateien auflösen (`datei#/Liste/ID`, `datei`, `datei#/Liste` = alle) und eingehende Verweise sammeln |
| `js/viewport.js` | SVG-Zeichenfläche: Pan/Zoom, Einpassen, Zentrieren, Tooltip, Klick/Hover |
| `js/picker.js` + `styles/picker.css` | Verweis per Auswahl: Modell → Elementtyp → Element, je Liste mit Such-/Filterfeld; optional „alle …“ (`#/Liste`) und „ganzes Modell“ |
| `js/forms.js` | Inspector-Bausteine: Feld, Abschnitt, Tags, Notizen, Status, elementId, Beispiele, additionalProps, unbekannte Eigenschaften, Fokus-Erhalt; Verweise (Einzelauswahl, Liste mit Picker, aus anderem Modell); `sourceRefs` (derivationType als Auswahl aus dem Schema-enum, sourceElement per Picker: dieses Modell bzw. Sources anderer Modelle); gemeinsamer Formular-Schluss (MetaProperties; `metaTail(…, { sourceRefs: false })` ohne Quellen-Abschnitt, so im Sources-Editor), Abschnitte „Verwendet in anderen Modellen“, „Befunde“, „Ordner“ |
| `js/ui.js` | Kopfzeile mit Modellmenü, Meldungen, Auswahl-Dialog, Rückfrage mit Liste |
| `js/shell.js` | Gerüst je Editor: Menü (inkl. „derivations → sourceRefs umbenennen“), Neues Modell/Beispiel, Ordner öffnen/wählen/neu einlesen mit Bericht, Tastatur, Ereignisse, Start nach dem Laden der Schrift |
| `js/sidepanel.js` | linke Spalte: Suche (ohne Akzente), Hervorhebung, Reiter, Suche über alle Typen, Reiter „Befunde“ |
| `js/inherit.js` | Vererbungen im InformationModel: Subtyp, Rolle oder weder noch, abgeleitet aus der Beziehung (`FY.inherit`; Informationsmodell- und Attribute-Editor) |
| `js/diagramkit.js` | Diagramm-Spalte: Werkzeugleiste (Zoom, Schalter, Ordner-Knöpfe), Befund-Marker, Tooltip-Gerüst und -Schluss, Verweis-Beschriftung, Linien-Hover, Leer-Ansicht |
| `styles/*.css`, `assets/fonts/` | Tokens und Layout gemäss Informationsmodell-Editor.html, Zeichenfläche, Schrift Mulish (SIL OFL) |

Alle vier Editoren nutzen diese Module; eigene Dateien enthalten nur noch das Fachspezifische (Beziehungen, Layout,
Formulare, editorspezifische Prüfungen). Elemente, die in mehreren Editoren gleich vorkamen (Menü/Ordner/Tastatur,
Seitenleiste, Werkzeugleiste/Tooltip, Formular-Bausteine, CSS), stehen hier.

**MetaProperties.sourceRefs** (früher `derivations`): Editoren schreiben nur noch `sourceRefs`. Dateien mit dem alten Namen
werden geladen und unverändert gespeichert; das Schema meldet `derivations` als nicht vorgesehene Eigenschaft, die Befunde
nennen den Grund, und Menü („derivations → sourceRefs umbenennen“) bzw. Inspector („Weitere Eigenschaften“) benennen um
(ein Undo-Schritt, Position der Eigenschaft bleibt).

**Korrektur `schemaValidator.js` (mit dem Domains-Editor):** Ausgewertete Eigenschaften eines Kind-Objekts (z. B. `color`
in einem Eintrag von `additionalProps`) wurden fälschlich dem Eltern-Objekt zugerechnet; dadurch blieb eine unbekannte
Eigenschaft gleichen Namens am Eltern-Objekt unentdeckt (`unevaluatedProperties`). Jetzt übernehmen properties,
patternProperties, additionalProperties, unevaluatedProperties, items und prefixItems vom Kind nur die Fehler.
Der Sources-Editor hatte eine eigene Kopie mit diesem Fehler; er nutzt jetzt ebenfalls `common/js/schemaValidator.js`.
