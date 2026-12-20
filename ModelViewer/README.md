# Modell-Viewer

Eigenständige HTML-Anwendung zum **Ansehen aller Modelle** eines Ordners (InformationModel, OrganisationModel,
SourceModel und alle weiteren Typen aus `GeneralStructures-schema.json#/$defs/ModelType`).
**Nur lesen:** Modelldateien werden nie verändert. Einzige Ausgabe sind Anmerkungen (Kommentar, Frage, ToDo) in einer
eigenen Datei je Person.

- **Benutzen:** `dist/Modell-Viewer.html` im Browser öffnen (eine Datei, keine Abhängigkeiten, offline).
- **Entwickeln:** `src/index.html` direkt im Browser öffnen (lädt die Einzeldateien inkl. `../../common`), danach `python3 build.py`.

## Bedienung

| Bereich | Funktion |
|---|---|
| Kopfzeile | Datenmenü (Ordner öffnen, zuletzt geöffneten Ordner erneut öffnen, neu einlesen, Dateien hinzufügen, Beispiele, Anmerkungen speichern/laden, Autor) · **Breadcrumb** Übersicht › Ebene › Modell › Kategorie … › Element – jede Stufe ist anklickbar · Status der Anmerkungen |
| Links | Alle Modelle mit Name, Typ und Tags, nach Ebene gruppiert; Tooltip = Name, Typ, Datei, Beschreibung. Einschränken über **Name** (während der Eingabe), **Tags** (eines genügt), **Modelltypen** (Schalter). Ab 2 Zeichen zusätzlich passende **Elemente** (Name oder elementId). Unten: Ordner öffnen, neu einlesen, Dateien, übersprungene Dateien (Tooltip). |
| Mitte | **Übersicht** (Startschirm) oder **Fokusansicht** (nach Klick), siehe unten. |
| Rechts | Ohne Auswahl: Bestand (Modelle, Elemente, Verbindungen, nicht auflösbare Verweise) und alle Anmerkungen mit Filter. Mit Auswahl: alle Eigenschaften (nur lesen; Verweise sind Links), Verbindungen ein-/ausgehend, enthaltene Elemente, **Anmerkungen** des Elements mit Erfassung. |

Tastatur: `Esc` Fokus → Übersicht, nochmals `Esc` Auswahl aufheben · `/` Suche · `Ctrl/Cmd+O` Ordner öffnen ·
`Ctrl/Cmd+S` Anmerkungen speichern · `Ctrl/Cmd+Enter` Anmerkung hinzufügen. Dateien lassen sich auf das Fenster ziehen.

### Übersicht: Ebenen und semantischer Zoom

Ebenen von oben nach unten (`config.js → layers`):

| Ebene | modelType |
|---|---|
| Informationsmodelle | InformationModel |
| Channels | ArtefactModel |
| Organisation | OrganisationModel |
| Assets | SourceModel, SystemModel |
| Datenmodelle | DataModel, DataProductModel |
| Sonstige (nur wenn vorhanden) | alles andere |

Leere Ebenen bleiben als Band sichtbar („keine Modelle dieses Typs geladen“). Jedes Modell ist eine Kachel.

**Zoomen zeigt mehr Inhalt.** Ein Kästchen zeigt seine Kinder, sobald es auf dem Bildschirm mindestens
`overview.expandPx` (210 px) breit ist:

1. Modell-Kachel: Name, Typ, Anzahl je Liste
2. Ebene 1: **Top-Kategorien** + **„Ohne Kategorie“** (nur wenn es Elemente ohne Kategorie gibt). Modelle ohne
   Kategorien (z. B. Organisation): eine Gruppe je Liste (Org-Einheiten, Stellen, Rollen, Personen)
3. Unterkategorien, Elemente, Unter-Elemente (Kästchen in Kästchen), Attribute als Zeilen in ihrer Entität

Hierarchie (`config.js → collections[…].contain`): `parent` bzw. `category`; Stellen über `reportsTo`;
Entitäten liegen in ihrem **Supertyp**, wenn eine Beziehung `inherits: true` hat (wie im Informationsmodell-Editor).

**Linien zwischen Modellen:** Jede Verbindung zwischen zwei Elementen wird auf das tiefste *sichtbare* Kästchen beider
Enden hochgezogen und zusammengefasst; die Zahl an der Linie ist die Anzahl. Weit herausgezoomt sind das Linien
Modell ↔ Modell, hineingezoomt Kategorie ↔ Kategorie, Entität ↔ Source usw. Orange = modellübergreifend.
Linien, die eine andere Kachel kreuzen würden, laufen rechts darum herum. Klick auf eine Linie zoomt auf beide Enden.

Klick auf ein Kästchen → Fokusansicht. Doppelklick → hineinzoomen. Herausgefilterte Modelle werden abgeblendet.

### Fokusansicht

Das gewählte Element (auch Modell, Kategorie, Gruppe, Beziehung, Regel) steht in der Mitte, rundherum die **direkten
Nachbarn** als Kästchen mit Name und Tooltip:

- **oben** das umhüllende Kästchen (Kategorie, Supertyp, Org-Einheit, „Ohne Kategorie“, Modell)
- **unten** die eingeschlossenen (Unterkategorien, Attribute, Subtypen, Kapitel …)
- **links** verknüpfte Elemente im selben Modell, **rechts** in anderen Modellen (nach Ebene sortiert) und nicht
  auflösbare Verweise (gestrichelt; Datei nicht geladen bzw. Element fehlt)
- Beschriftung der Linien: Verb der Beziehung (`assocText`), `derivationType`, Eigenschaft (`organisation`, `domain`,
  `worksIn` …), RACI-/Rechte-Buchstaben
- **Verbindungen zwischen Nachbarn** (gestrichelt orange, mit Anzahl): sind Nachbarn Behälter und gibt es Verbindungen
  zwischen Elementen darin, wird das zwischen den Behältern angezeigt
- Modell in der Mitte: Nachbarn sind die verbundenen Modelle (mit Anzahl der Verbindungen)
- Je Seite höchstens `focus.maxPerSide` Nachbarn, der Rest als „+ n weitere“ (Tooltip mit Namen)

### Verbindungen (woraus sie abgeleitet werden)

Jeder Verweis in einem Element (`#/Liste/ID`, `datei.json#/Liste/ID`, `datei.json`, `datei.json#/Liste/*`) ist eine
Verbindung, ausser der Eigenschaft, die die Hierarchie bildet. Gefunden wird eine Datei über den Dateinamen (ohne Pfad)
oder über ihr `$id`. Sonderfälle:

- `Relations` (IM): Verbindung Entität ↔ Entität, beschriftet mit `assocText`; die Beziehung selbst ist wählbar
  (über die Linie bzw. „ⓘ“ im Inspector) und heisst „Entität Verb Entität“
- `Rights`, `Responsibilities` (Organisation): je Regel Verbindungen Rolle/Akteur × Element, beschriftet mit den Buchstaben
- `Diagrams` werden nicht gezeigt (reine Darstellung)
- Unbekannte Listen und Modelltypen funktionieren ohne Konfiguration (`parent`/`category` = Hierarchie)

## Anmerkungen

Zum gewählten Element (rechts, Abschnitt „Anmerkungen“): Art **Kommentar / Frage / ToDo**, Text, Hinzufügen.
ToDos lassen sich abhaken; eigene Anmerkungen lassen sich löschen. Kästchen mit Anmerkungen tragen eine gelbe Zahl
(zugeklappt: Summe aller Anmerkungen darin).

**Autor:** Ein Browser kann den Namen der angemeldeten Person nicht ermitteln (kein Zugriff aufs Betriebssystem-Konto).
Der Name wird beim ersten Mal erfragt und im Browser gespeichert.

**Datei je Person:** `Anmerkungen-<Autor>.json`

```json
{
  "annotationType": "ModelAnnotations",
  "version": "1.0",
  "author": "Stefan",
  "updated": "2026-12-18T17:40:00.000Z",
  "annotations": [
    {
      "id": "amj3k…", "kind": "todo", "text": "Gliederung prüfen", "author": "Stefan",
      "timestamp": "2026-12-18T17:39:12.000Z", "done": false,
      "modelName": "Testquellen Produktdaten und Handel", "modelFile": "testsources.json",
      "elementType": "Kategorie", "elementName": "ISO-Normen", "elementId": "CAT-STD-ISO",
      "ref": "testsources.json#/Categories/CAT-STD-ISO"
    }
  ]
}
```

- **Arbeitskopie** im Browser (localStorage, je Autor) – nichts geht verloren, auch ohne Datei.
- **Speichern:** Chrome/Edge fragen beim ersten Mal nach dem Speicherort (Vorschlag: Ordner der Modelle) und schreiben
  danach bei jeder Änderung automatisch in dieselbe Datei. Firefox/Safari laden die Datei herunter.
- **Im Ordner gefundene Anmerkungsdateien** (erkannt an `annotationType`) werden mitgeladen: die eigene wird
  zusammengeführt (gleiche `id` → neuere Fassung), die anderer Personen werden nur angezeigt.
- Anmerkungen zu Elementen, die es nicht mehr gibt, zählen beim Modell.

## Aufbau

```
viewer/
├── build.py                 Build: Beispiele einbetten, alles inline → dist/Modell-Viewer.html
├── dist/Modell-Viewer.html  Ergebnis (eine Datei)
├── tests/graph.test.js      Graph aus den Testdateien (Node, ohne Browser)
├── tests/viewer.e2e.js      Bedienung im Browser (Playwright/Chromium)
├── tests/data/              Testmodelle (Verlag, Organigramm, Sources)
└── src/
    ├── index.html           Gerüst; lädt die Dateien unten (Entwicklung ohne Build)
    ├── generated/examples.js GENERIERT: Beispielmodelle
    ├── styles/viewer.css    Breadcrumb, Seitenleiste, Ebenen/Kacheln/Zoomstufen, Fokus, Anmerkungen
    └── js/
        ├── config.js        Ebenen, Modelltypen, Listen (Hierarchie, Verbindungslisten, Regeln), Masse, Texte
        ├── graph.js         alle Modelle → ein Graph: Knoten, Hierarchie, Verbindungen, unaufgelöste Verweise
        ├── layout.js        Geometrie: Übersicht (verschachteltes Packen) und Fokusansicht
        ├── viewport.js      Pan/Zoom mit Rückmeldung je Änderung (für den semantischen Zoom)
        ├── overview.js      Startschirm: Ebenen, Kacheln, Zoomstufen, zusammengefasste Linien
        ├── focus.js         Fokusansicht: Mitte, Nachbarn, Verbindungen zwischen Nachbarn
        ├── annotations.js   Anmerkungen: Arbeitskopie, Datei je Person, Zusammenführen
        ├── loader.js        Ordner/Dateien/Drag & Drop/Beispiele lesen, Modelle und Anmerkungsdateien erkennen
        ├── sidebar.js       linke Spalte
        ├── inspector.js     rechte Spalte
        └── app.js           Start, Kopfzeile mit Breadcrumb und Menü, Zusammenspiel, Tastatur
```

Aus `../common`: `util.js`, `recent.js`, `folder.js`, Styles und Schrift. Namensraum `window.MV`
(klassische Skripte, keine ES-Module – diese funktionieren in einer per `file://` geöffneten Einzeldatei nicht zuverlässig).

## Build und Test

```bash
python3 build.py                                   # Beispiele aus ../../metamodel-spec/testfiles/test-filesmodel
python3 build.py --examples a.json b.json          # andere Beispiele
python3 build.py --no-font                         # ohne eingebettete Schrift (~280 KB kleiner)
node tests/graph.test.js [ORDNER]                  # Standard: tests/data (Kopien der Testdateien)
node tests/viewer.e2e.js [ORDNER]                  # braucht playwright + chromium
```

## Grenzen (bewusst)

- **Keine Validierung.** Der Viewer zeigt auch fehlerhafte Dateien (Zyklen werden aufgebrochen, unauflösbare Verweise
  gelistet). Doppelte elementIds: nur das erste Element wird gezeigt (Hinweis im Bestand).
- Das Layout ist deterministisch (Reihenfolge der Datei), nicht frei verschiebbar; Diagramme aus `Diagrams` werden nicht
  übernommen.
- Die Grösse einer Kachel entspricht ihrem Inhalt; kleine Modelle sind neben grossen entsprechend klein (Name dann unter
  der Kachel).
- Für Artefakt-, System- und Datenmodelle gibt es noch keine Schemas im Repo; sie werden generisch dargestellt
  (Listen-Bezeichnungen in `config.js` sind Annahmen: Systems, DataObjects, DataAttributes, Artefacts …).
- Nur Deutsch; Texte stehen in den Modulen bzw. `config.js`.
