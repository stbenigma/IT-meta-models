# System-Landscape-Editor

Öffnet, zeigt, ändert und speichert System-Landschaften (JSON gemäss `SystemLandscape-schema.json`, `modelType: "SystemModel"`).
Eine einzige HTML-Datei ohne Server und ohne Internet: `dist/SystemLandscape-Editor.html` im Browser öffnen.
Direkt in die geöffnete Datei schreiben können nur Chrome und Edge; andere Browser speichern als Download.

## Darstellung

| Element | Kasten |
|---|---|
| Category | Rechteck mit abgerundeten Ecken (Farbe: `additionalProps.color`, vererbt an Unterkategorien) |
| ApplicationGroup | Doppelrahmen |
| Application | Rechteck, durchgezogen |
| Module | Rechteck, gestrichelt |
| Interface | Sechseck |
| Datastore | Zylinder |
| Platform | abgeschrägte Ecken, Punkt-Strich |
| Host | Quader |

Dazu trägt jeder Systemtyp oben rechts eine eigene Markierung. Alles steht in `src/js/config.js` (`types`, `lines`) und `src/js/shapes.js`.

- **Kasten im Kasten:** `parent` (Systeme, Kategorien) und `category`. Hat ein System beides, liegt es im Kasten von `parent`; weicht die Kategorie ab, steht das als Hinweis unter „Befunde“. Varianten (`variantOf`) ohne eigene Angabe liegen dort, wo das Original liegt.
- **Linien:** Datenflüsse, `systemRelations` (runsOn, uses, replaces) und `variantOf`, je mit eigener Farbe, Strichart und Linienende. Beim Start sind nur Datenflüsse eingeblendet. Am gewählten Kasten sind immer alle zu sehen.
- **Form und nodeType:** Die Form folgt dem `systemType`. `nodeType` in gespeicherten Diagrammen bleibt erhalten, wird aber nicht ausgewertet; neue Knoten bekommen den passenden Wert.

## Bedienung

| Aktion | Wirkung |
|---|---|
| Suche links, Klick auf einen Eintrag | wählen und im Diagramm einmitten |
| Doppelklick auf einen Kasten, „Fokus“ | nur dieser Kasten mit allem, was ihn umhüllt, darin liegt oder damit verbunden ist |
| Doppelklick auf freie Fläche (auch in einer Kategorie) | neues System oder neue Kategorie an dieser Stelle |
| Kasten ziehen | verschieben; in einen anderen Kasten: `parent` bzw. `category` ändern |
| ■ am Kasten ziehen | Verbindung zu einem anderen Kasten (Datenfluss, läuft auf, nutzt, ersetzt, Variante) |
| Linienende ○ ziehen | Andockpunkt verschieben oder auf einen anderen Kasten umhängen |
| Beschriftung des gewählten Datenflusses ziehen | Lage der Beschriftung |
| Ecke ◢ | Mindestgrösse |
| − / + | Inhalt ein-/ausklappen; Linien enden dann am eingeklappten Kasten und werden gebündelt („3 Datenflüsse“) |
| Entf | löschen (Rückfrage zeigt, was daran hängt) |
| F, Esc, Ctrl+Z, Ctrl+Shift+Z, Ctrl+S | zeigen, Auswahl aufheben, rückgängig, wiederholen, speichern |

Kategorien am Kopf ziehen; ihre Fläche verschiebt die Ansicht. Module und Interfaces brauchen laut Schema ein `parent` und lassen sich nicht ins Freie legen.

## Diagramme

- **Gesamtlandschaft (automatisch)** zeigt alle Systeme, die Anordnung wird berechnet und nicht gespeichert. Start-Ansicht, wenn die Datei kein Diagramm mit `scope: "all"` hat.
- Wer dort einen Kasten innerhalb seines Umfelds verschiebt oder eine Linie formt, legt damit ein gespeichertes Diagramm in `Diagrams` an (ein Undo-Schritt).
- **Ausschnitte** (`scope: "selection"`): leer oder um ein gewähltes Element; weitere Elemente über „+“ in der Seitenleiste.
- Positionen sind relativ zum umgebenden Kasten gespeichert, zuoberst absolut (wie im Informationsmodell-Editor). Position, Grösse und automatische Andockpunkte werden bei Änderungen und beim Speichern nachgeführt.
- `edges` enthält nur Datenflüsse, deren Linie von Hand geformt wurde. Linien von `systemRelations` und `variantOf` sind immer automatisch: `elementId` ist dort freiwillig, und `validate_semantics.py` kann Verweise wie `#/Systems/X/systemRelations/Y` nicht auflösen.
- Eingeblendete Linienarten und die Fokus-Ansicht werden nicht gespeichert; `Diagram-schema.json` hat dafür keinen Platz.

## Schema ändern

Schemas und Beispiel werden beim Bauen eingebettet. Nach einer Schema-Änderung genügt `python3 build.py`:

- Neue Eigenschaften erscheinen im Formular: Text, Auswahl (`enum`), ja/nein, Zahl, Textliste, Verweis (aus `pattern`), Objekt mit Feldern. Alles andere als JSON-Feld. Deutsche Beschriftung: `fieldLabels` in `config.js`.
- Ein neuer `systemType` ist sofort wählbar und wird gepunktet mit „?“ gezeichnet, bis er in `config.types` eine Form bekommt. Dort steht auch, in welchen Systemtypen er liegen darf (`parents`); das Schema legt das nicht fest.
- Unbekannte Eigenschaften einer Datei bleiben erhalten und stehen unter „Weitere Eigenschaften“.

## Speichern

Die Reihenfolge der Eigenschaften bleibt. Eingerückt wird mit 2 Leerzeichen; von Hand kompakt geschriebene Dateien (z. B. `test-systems.json`) werden beim ersten Speichern neu umbrochen, der Inhalt bleibt gleich.

## Löschen

Mit einem System verschwinden seine Module und Interfaces (parent ist Pflicht), alle Datenflüsse und Beziehungen daran, Knoten, Kanten und `sourceRefs` darauf. Enthaltene Applikationen und Unterkategorien rücken in den nächstäusseren Kasten. Varianten werden eigenständig und übernehmen die geerbten Eigenschaften.

## Aufbau

```
build.py                 Schemas + Beispiel einbetten, alles zu einer HTML-Datei zusammensetzen
src/index.html           Gerüst und Ladereihenfolge
src/styles/              eigene Stile (Grundlagen in ../common/styles)
src/js/config.js         Typen, Linien, Masse, Texte
src/js/schemafields.js   Eigenschaften je Systemtyp aus dem Schema lesen
src/js/shapes.js         Formen, Markierungen, Linienenden
src/js/model.js          Index, Kasten im Kasten, Vererbung, Umhängen, Löschen
src/js/checks.js         Befunde (Schema und fachliche Regeln, Liste im Dateikopf)
src/js/diagrams.js       Anordnung, Liniengeometrie, Diagrams nachführen
src/js/diagram.js        Zeichnen, Maus, Werkzeugleiste, PDF
src/js/sidebar.js, inspector.js, app.js
src/generated/           von build.py erzeugt
tests/                   validator.test.js (gegen Python jsonschema), editor.test.js (Playwright)
```

Gemeinsames kommt aus `../common`; neu dort ist `js/geom.js` (Liniengeometrie, aus dem Informationsmodell-Editor übernommen und um Linien zwischen Kasten und enthaltenem Kasten ergänzt). Der Informationsmodell-Editor nutzt weiterhin seine eigene Fassung.

```
python3 build.py
node tests/validator.test.js
node tests/editor.test.js
```
