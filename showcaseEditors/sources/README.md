# Sources-Editor

Eigenständige HTML-Anwendung zum Öffnen, Anzeigen, Bearbeiten und Speichern von **SourceModel**-Dateien
gemäss `metamodel-spec/json-schemas/Sources-schema.json`.

- **Ausliefern / benutzen:** `dist/Sources-Editor.html` im Browser öffnen (eine Datei, keine Abhängigkeiten, offline).
- **Entwickeln:** `src/index.html` direkt im Browser öffnen (lädt die Einzeldateien), danach `python3 build.py`.

Das Diagramm wird **bei jedem Laden und nach jeder Änderung aus der Datei neu berechnet** und nicht gespeichert.
Gespeichert wird ausschliesslich das JSON-Modell.

## Bedienung

| Bereich | Funktion |
|---|---|
| Kopfzeile | Modellmenü (Öffnen, Ordner öffnen, Speichern, Speichern unter, Neues Modell, Beispiel laden, Modell-Eigenschaften, ggf. „derivations → sourceRefs umbenennen“, Ordner für Verweise wählen/neu einlesen), Rückgängig/Wiederholen, Status „ungespeicherte Änderungen“ |
| Links | Suche über alle Typen; Reiter **Kategorien / Organisationen / Sources** als Baum (parent-Hierarchie) mit Suche nach Name oder elementId; Reiter **Befunde** (Fehler, Warnungen, Hinweise). Klick → Element wird gewählt und im Diagramm mittig gezeigt. |
| Mitte | Diagramm. Ziehen = verschieben, Mausrad = zoomen, Klick = auswählen, Esc = Auswahl aufheben, `f` = gewähltes Element zentrieren. Schalter: Fokus, Quellen-Verweise, Befunde markieren, Einpassen, Ordner „Verweise auflösen …“. |
| Rechts | Eigenschaften des gewählten Elements bzw. – ohne Auswahl – des Modells. Übernahme beim Verlassen des Feldes (ein Undo-Schritt je Feld). |

Tastatur: `Ctrl/Cmd+O` öffnen, `Ctrl/Cmd+S` speichern, `Ctrl/Cmd+Shift+S` speichern unter, `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` rückgängig/wiederholen, `Entf` löschen.
Dateien können auch per Drag & Drop auf das Fenster gezogen werden.

**Speichern:** In Chrome/Edge schreibt „Speichern“ direkt in die geöffnete Datei (File System Access API).
Firefox und Safari kennen diese API nicht; dort wird als Download gespeichert.
Bei Fehlern im Modell wird vor dem Speichern nachgefragt – gespeichert werden kann trotzdem (kein Datenverlust durch Validierung).
Ausgabe: 2 Leerzeichen Einrückung, abschliessender Zeilenumbruch, Reihenfolge der Eigenschaften bleibt erhalten
(ein unverändertes Laden/Speichern von `testsources.json` ist byte-identisch).

## Diagramm

- **Bänder:** oben Organisationen, darunter Sources (Sources stehen immer unterhalb der Organisationen), optional darunter
  „Verwendung in Modellen“. Jedes Band lässt sich ausblenden.
- **Kategorien** sind gestrichelte Rechtecke; Unterkategorien liegen darin (Kästchen in Kästchen).
- **Organisationen** (Kästchen mit türkisem Rand links) und **Sources** (Kästchen) sind ebenfalls hierarchisch:
  Unterelemente (`parent`) liegen im Kästchen des übergeordneten Elements.
- **Source → Organisation** (`organisation`): Linie von der Oberkante der Source zur Unterkante der Organisation.
- **Quellen-Verweise** (`sourceRefs`, optional): gestrichelter orangefarbener Pfeil von `sourceElement` zum Element, beschriftet mit `derivationType`.
- Eine Kategorie, die sowohl Organisationen als auch Sources enthält, erscheint **in beiden Bändern** (gleicher Name).
  Anders ist „Sources unterhalb der Organisationen“ bei Kategorien mit gemischtem Inhalt nicht einzuhalten.
  Leere Kategorien stehen im Source-Band.
- **Fokus:** Ist ein Element gewählt, bleiben voll sichtbar: das Element, alle umhüllenden Kästchen (Vorfahren inkl. Kategorien),
  alle eingeschlossenen (Nachfahren), alle direkt verknüpften Elemente (Organisation ↔ Sources, sourceRefs in beide Richtungen)
  samt deren umhüllenden Kästchen. Alles andere wird abgeblendet.
- **Layout:** deterministisch, Reihenfolge = Reihenfolge in der Datei. Je Container zeilenweises Packen mit einstellbarem
  Seitenverhältnis (`config.js → layout.aspectOrg / aspectSrc`). Organisationen werden bevorzugt nebeneinander gelegt,
  damit die Linien von unten frei ankommen. Kanten liegen unter den Kästchen; die des gewählten bzw. überfahrenen Elements obenauf.

## Bereiche und Verwendung in anderen Modellen

Die Werkzeugleiste hat eine zweite Zeile **Bereiche**: Organisationen, Sources und Verwendung lassen sich einzeln
aus- und einblenden. Linien zu einem ausgeblendeten Bereich entfallen.

**Verwendung:** Das Band unter den Sources zeigt Elemente anderer Modelle, die per `sourceRefs` auf Sources dieser Datei
verweisen (erkannt wird auch noch der alte Name `derivations`), je Modell (Datei) gruppiert. Jedes Kästchen zeigt den Typ (Entität, Attribut, Beziehung, Datenobjekt …, siehe
`config.js → elementTypes`) und den Namen, bei Attributen mit Elternteil zusätzlich „in &lt;Entität&gt;“, bei Beziehungen ohne Namen
„Entität Verb Entität“. Mouseover zeigt `shortDescr` (sonst `description`), die Beispiele (`examples`) und die
referenzierten Sources samt `derivationType`. Linie: Source → Element (blau).

- Gefunden wird jeder Verweis `<datei>#/Sources/<id>`, dessen Dateiname (ohne Pfad) gleich dem Namen der geöffneten Datei
  oder ihrem `$id` ist. Durchsucht werden alle `*.json` direkt im gewählten Ordner, keine Unterordner. Die Quelldatei selbst
  wird übersprungen, nicht lesbare Dateien erscheinen als Hinweis.
- Verweise auf Sources, die es in dieser Datei nicht (mehr) gibt, z. B. nach einer Umbenennung, erscheinen als Warnung.
  Andere Dateien werden nie verändert.
- **Ordnerzugriff:** Ein Browser darf den Ordner einer geöffneten Datei nicht von sich aus lesen. Der Ordner muss deshalb
  einmal gewählt werden:
  - **Menü → Ordner öffnen …**: Ordner wählen. Enthält er mehrere SourceModels, wählst du eines aus. Es wird geöffnet und
    die übrigen Dateien werden ausgewertet. In Chrome/Edge bleibt „Speichern“ dabei direkt in die Datei möglich.
  - **Verweise auflösen …** (Werkzeugleiste, oder Menü → Ordner wählen …) bei bereits geöffneter Datei. In Chrome/Edge
    startet der Dialog im Ordner der Datei, **↻** liest den Ordner ohne erneuten Dialog neu ein. Derselbe Ordner dient
    auch dazu, Verweise dieser Datei in andere Modelle aufzulösen und in der Auswahl für `sourceRefs` die Sources anderer
    Modelle anzubieten.
  - Firefox/Safari: Ordnerauswahl über `<input webkitdirectory>`. Neu einlesen heisst dort: Ordner erneut wählen.
- Das Band wird nicht gespeichert. Elemente daraus lassen sich auswählen und anzeigen (nur lesen), Fokus funktioniert in
  beide Richtungen.

## Prüfungen (Reiter „Befunde“)

1. **Schema:** Validierung gegen die echten Schemadateien des Repos (beim Build eingebettet) mit einem kompakten
   Draft-2020-12-Validator (`common/js/schemaValidator.js`, inkl. `$ref` über Dateien, `allOf/anyOf/not`, `unevaluatedProperties`).
   `tests/validator.test.js` vergleicht ihn an 31 gezielt verfälschten Modellen mit Python `jsonschema` (Draft202012Validator):
   alle Urteile stimmen überein.
2. **Semantik** (wie `metamodel-spec/validation/validate_semantics.py`, soweit in einer Datei prüfbar):
   elementId je Liste eindeutig (Fehler), lokale Verweise auflösbar (Fehler; externe Verweise: ohne Ordner Hinweis,
   mit Ordner Warnung, wenn Datei/Element fehlt), Zyklen über `parent` (Fehler) bzw. über `sourceRefs` (Warnung),
   doppelte Verweise in `sourceRefs` (Warnung), `name` je Liste und Elternteil eindeutig (Warnung), `$id` = Dateiname (Warnung),
   Verweise anderer Modelle im Ordner auf Sources, die es hier nicht gibt (Warnung).
   Noch `derivations` statt `sourceRefs` (alter Name): Schemafehler plus Hinweis; Menü bzw. Inspector bieten das Umbenennen an.

Fehlerhafte Dateien werden trotzdem geladen und angezeigt (Zyklen werden aufgebrochen, unauflösbare Verweise ignoriert).

## Bearbeitungsregeln

- **elementId ändern** zieht alle lokalen Verweise in der Datei nach (`#/Sources/ID`, auch `<$id>#/…`).
  Abgelehnt werden ungültige IDs (Muster aus `MetaProperties.elementId`) und bereits vergebene.
- **Einordnung:** `category` und `parent` schliessen sich gemäss Schema aus (`not: required [category, parent]`);
  der Inspector bietet deshalb einen Umschalter „Kategorie | Übergeordnete …“.
- **Löschen:** Unterelemente rücken eine Ebene hoch (erhalten `parent` bzw. `category` des gelöschten Elements),
  `organisation`-Verweise auf eine gelöschte Organisation werden entfernt, `sourceRefs`-Einträge auf das gelöschte Element gelöscht.
  Die Bestätigung nennt die Anzahl betroffener Verweise. Rückgängig ist möglich.
- **Quellen (`sourceRefs`):** `derivationType` als Auswahl aus dem Schema-enum (`defines`, `restricts`, `explains`,
  `supplements`); `sourceElement` per Auswahl Modell → Elementtyp → Element: dieses Modell (alle Listen) und – nach dem
  Einlesen des Ordners – die Sources der anderen Modelle. Von Hand eingeben geht weiterhin.
- **Unbekannte Eigenschaften** (nicht im Schema) werden angezeigt, als Befund gemeldet und unverändert gespeichert – nie stillschweigend entfernt.
- **additionalProps:** je Zeile ein Schlüssel; Werte, die als JSON lesbar sind (Zahl, true/false, null, `[…]`, `{…}`), werden als JSON gespeichert, sonst als Text.

## Aufbau

```
showcaseEditors/
├── common/                      gemeinsam mit den anderen Editoren (siehe common/README.md)
└── sources/
    ├── build.py                 Build → dist/Sources-Editor.html (nutzt common/build_lib.py)
    ├── dist/Sources-Editor.html Ergebnis (eine Datei)
    ├── tests/validator.test.js  Validator ↔ Python jsonschema
    ├── tests/editor.test.js     Funktionstest im Browser (Playwright)
    └── src/
        ├── index.html           Gerüst; lädt common/* und die Dateien unten (Entwicklung ohne Build)
        ├── generated/schemas.js GENERIERT: Schemas + Beispieldatei
        ├── styles/sources.css   nur Ergänzungen zu common/styles (Kategorien, Organisationen, Sources, Band „Verwendung“)
        └── js/
            ├── config.js        Konfiguration: Listen, ID-Präfixe, Layout-Masse, Typbezeichnungen
            ├── model.js         Beziehungen (parent, category, organisation), Umhüllende/Eingeschlossene, Löschen mit Aufräumen
            ├── usage.js         Verwendung: Verweise anderer Modelle im Ordner auf Sources dieser Datei
            ├── checks.js        sourcesspezifische Befunde
            ├── layout.js        Diagramm-Layout (Bänder, Packen, Kanten)
            ├── diagram.js       SVG-Darstellung, Fokus, Tooltips, Werkzeugleiste
            ├── sidebar.js       linke Spalte (Bäume, Suche, Befunde)
            ├── inspector.js     rechte Spalte (Formulare)
            └── app.js           Start, Auswahl, Anlegen/Löschen
```

Namensräume: `window.FY` (common), `window.SE` (dieser Editor). Klassische Skripte, keine ES-Module
(die funktionieren in einer per `file://` geöffneten Einzeldatei nicht zuverlässig).

## Build und Test

```bash
python3 build.py                      # Standard: Schemas aus ../../metamodel-spec/json-schemas
python3 build.py --no-font            # ohne eingebettete Schrift (~280 KB kleiner, Fallback Arial)
python3 build.py --schemas DIR --example DATEI --out ZIEL.html
node tests/validator.test.js          # braucht python3 mit jsonschema >= 4.18
node tests/editor.test.js             # braucht npm-Paket playwright mit Chromium
```

**Nach jeder Schemaänderung `build.py` erneut ausführen** – sonst validiert der Editor gegen den alten Stand.
Der Build-Zeitpunkt steht unten im Reiter „Befunde“.

## Grenzen (bewusst)

- Keine Umordnung per Drag & Drop im Diagramm (Einordnung über den Inspector).
- Verweise in andere Dateien (`datei.json#/…`) werden erst aufgelöst, wenn der Ordner gewählt wurde (Browser-Sicherheit).
- `format` wird (wie in Draft 2020-12 standardmässig) nicht geprüft; URIs prüft das Schema per `pattern`.
- Nur Deutsch; Texte stehen in den Modulen bzw. `config.js`.

## categoryType
Jede Kategorie hat einen `categoryType` (Pflicht, siehe `Category-schema.json`). Im SourceModel kommen `Source` und
`Organisation` vor. Neue Kategorien erhalten den Typ der gewählten Kategorie (als Unterkategorie) bzw. `Organisation`,
wenn eine Organisation gewählt ist, sonst `Source`. Die Auswahl „Kategorie“ bietet nur Kategorien passenden Typs an,
die Auswahl „Übergeordnete Kategorie“ nur Kategorien gleichen Typs. Ein Verweis auf eine Kategorie falschen Typs ist ein
Fehler (Regel 10, `common/js/checks.js`, wie `validate_semantics.py`); Kategorienamen sind je `categoryType` und
`parent` eindeutig.
