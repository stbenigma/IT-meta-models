# Domains-Editor

Eigenständige HTML-Anwendung zum Öffnen, Anzeigen, Bearbeiten und Speichern der **Domänen** (`Domains`) eines
**InformationModel** gemäss `metamodel-spec/json-schemas/InformationModel-schema.json` (Domänen: `Domain-schema.json`,
Kategorien: `Category-schema.json`).

- **Benutzen:** `dist/Domains-Editor.html` im Browser öffnen (eine Datei, keine Abhängigkeiten, offline).
- **Entwickeln:** `src/index.html` direkt im Browser öffnen (lädt die Einzeldateien inkl. `../../common`), danach `python3 build.py`.

## Umfang

Gelesen und bearbeitet werden **ausschliesslich**

- `Domains` – alle Domänen der Datei,
- `Categories`, soweit eine Domäne sie verwendet (`category`), samt ihren übergeordneten Kategorien (`parent`) und
  den in dieser Sitzung neu angelegten.

Alles andere (Modell-Eigenschaften, `Entities`, `Attributes`, `Relations`, `Diagrams`, Kategorien nur für Entitäten,
unbekannte Eigenschaften) wird nicht angezeigt und beim Speichern **unverändert** zurückgeschrieben: 2 Leerzeichen
Einrückung, abschliessender Zeilenumbruch, Reihenfolge der Eigenschaften bleibt. Unverändertes Laden/Speichern von
`Basic Domains.json` und `Verlag-Beispiel-aus-dem-Whitepaper.json` ist byte-identisch (Test).

Zwei bewusste Ausnahmen, beide nur Verweis-Strings:

- **elementId ändern** zieht alle lokalen Verweise in der ganzen Datei nach (z. B. `Attributes.domain`,
  `Attributes.parent` bei Gruppen-Domänen, `Entities.category`). Ohne das wäre die Datei danach kaputt.
- **Löschen** einer Domäne/Kategorie, auf die ausserhalb von Domains/Categories verwiesen wird (Attribut, Entität,
  Modell), wird **abgelehnt** – mit Liste der Verwender. Der Editor ändert dafür keine Attribute oder Entitäten.

Das Diagramm wird bei jedem Laden und nach jeder Änderung neu berechnet und **nicht gespeichert**.

## Bedienung

| Bereich | Funktion |
|---|---|
| Kopfzeile | Modellmenü (Öffnen, Ordner öffnen, Speichern, Speichern unter, Neues Modell, Beispiel laden, Übersicht der Datei, Ordner für Verweise), Rückgängig/Wiederholen |
| Links | **Suchfeld oben** über Domänen und Kategorien (Name, ID, domainType, technicalName; Akzente und Gross-/Kleinschreibung egal). Reiter **Domänen** (alphabetisch, mit Typ und Anzahl Attribute), **Kategorien** (Baum über `parent`, Anzahl Domänen inkl. Unterkategorien), **Befunde**. Klick → Element wird gewählt und im Diagramm mittig gezeigt. Unten „+ Domäne“ (in der Kategorie der Auswahl), „+ Kategorie“. |
| Mitte | Diagramm. Ziehen = verschieben, Mausrad = zoomen, Klick = auswählen, Mouseover = Details, Esc = Auswahl aufheben, `f` = gewähltes Element zentrieren. Werkzeugleiste: Zoom, Einpassen, Fokus, Befunde markieren, **Linien „basiert auf“ ein/aus**, Verweise auflösen. |
| Rechts | Eigenschaften der gewählten Domäne bzw. Kategorie, ohne Auswahl eine Übersicht der Datei (nur lesen) und die Legende. Übernahme beim Verlassen des Feldes (ein Undo-Schritt je Feld). |

Tastatur: `Ctrl/Cmd+O`, `Ctrl/Cmd+S`, `Ctrl/Cmd+Shift+S`, `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z`, `Entf` löschen.
Drag & Drop einer Datei aufs Fenster öffnet sie. Speichern schreibt in Chrome/Edge direkt in die Datei (File System Access
API), in Firefox/Safari als Download. Zuletzt benutzter Ordner wie in den anderen Showcase-Editoren (`common/js/recent.js`).

## Diagramm

- **Kategorien** sind Kästchen; Unterkategorien (`parent`) stehen als **Kästchen im Kästchen**. Farbe aus
  `additionalProps` `{"color": "#3ccd68"}` (wie Informationsmodell-Editor; mit oder ohne `#`). Die oberste Ebene steht in
  einem **Raster** (Spalten: `layout.topCols`, 0 = automatisch ≈ √n, höchstens `topMaxCols` = 4).
- **Domänen** sind Kästchen **in ihrer Kategorie**, als Raster mit **höchstens 4 Spalten** (`layout.domCols`), darunter
  die Unterkategorien (Raster, höchstens `catCols` = 3). Linker Farbbalken = `domainType`, zweite Zeile = Typ und eigene
  Einschränkungen (z. B. `Numeric · (15,2) · CHF`, `Text · ≤ 40 Z.`).
- Domänen **ohne Kategorie** (oder mit nicht lokal auflösbarer) stehen **unterhalb** der Kategorien in einem eigenen Raster
  (mindestens `looseCols` = 4 Spalten, sonst so viele, wie in die Breite der Kategorien passen).
- **Reihenfolge überall alphabetisch nach Name**, aufsteigend von links nach rechts und von oben nach unten
  (deutsche Sortierung, Zahlen numerisch: „Zahl 2“ vor „Zahl 10“; bei gleichem Namen nach elementId).
- **basiert auf** (`basedOn`): Linie von der abgeleiteten Domäne zur Basis, offene Pfeilspitze an der Basis
  (Generalisierung). Benachbarte Kästchen: gerade Linie; gleiche Zeile/Spalte weiter weg: Bogen; sonst Kurve.
  Ausschaltbar. Liegt die Basis in einem anderen Modell, zeigt das Kästchen `↗`, ist sie nicht auflösbar `⚠`.
- **Fokus:** Domäne → sie selbst, ihre Basis-Kette, alle abgeleiteten Domänen und die umhüllenden Kategorien all dieser
  Domänen. Kategorie → sie selbst, umhüllende und eingeschlossene Kategorien und alle Domänen darin. Rest abgeblendet.
- **Mouseover:** Typ, technicalName, Kategoriepfad, Basis-Kette, abgeleitete Domänen, alle Einschränkungen (geerbte
  kursiv mit Herkunft), LOV-Werte, Beispiele, verwendende Attribute („Entität.Attribut“), Gruppen-Teile, Quellen (sourceRefs),
  Tags, Notizen, Verwendung in anderen Modellen, Befunde.

## Bearbeiten

- **domainType** als Auswahl aus dem Schema (oneOf-Zweige von `Domain-schema.json`). Beim Wechsel werden Eigenschaften,
  die der neue Typ nicht kennt, nach Rückfrage entfernt; Pflichtwerte werden ergänzt (Default aus dem Schema, z. B.
  `granularity: MINUTE`; sonst `config.requiredStart`, z. B. `format: JSON`).
- **Typspezifische Felder** werden aus dem Schema erzeugt (Enum → Auswahl, integer/number → Zahl mit Prüfung, sonst Text).
  Sonderfälle: `unit` als Text oder Objekt `{symbol, siUnit, description}`, `values` (LOV) als Tabelle
  value/displayValue/description/sortOrder (weitere Eigenschaften je Wert bleiben erhalten; displayValue darf JSON sein).
- **Geerbte Werte** einer abgeleiteten Domäne stehen als Platzhalter im Feld („geerbt: 0 (von Integer)“).
- **Kategorie** und **basedOn** als Auswahl; bei basedOn werden Domänen, die einen Zyklus erzeugten, nicht angeboten.
  Nach „Verweise auflösen …“ zusätzlich „Basis aus anderem Modell …“ (Auswahl Modell → Domäne, `FY.picker`).
- **examples:** je Zeile ein Wert (Zahl, true/false, null, `[..]`, `{..}` als JSON, sonst Text); unpassende Werte
  werden markiert.
- **Kategorie:** Name, elementId, parent, Farbe (Farbwähler auf `additionalProps.color`), Meta-Eigenschaften;
  „+ Domäne hier“, „+ Unterkategorie“.
- **Löschen:** abgeleitete Domänen erben die Basis der gelöschten; Unterkategorien und Domänen einer gelöschten
  Kategorie wandern in deren übergeordnete Kategorie; sourceRefs-Einträge darauf werden entfernt. Abgelehnt, wenn ausserhalb
  verwendet (siehe oben). Rückgängig ist möglich.
- Unbekannte Eigenschaften (auch solche eines anderen domainType) werden angezeigt, gemeldet und unverändert gespeichert.

## Prüfungen (Reiter „Befunde“)

1. **Schema** der ganzen Datei gegen die eingebetteten Schemas (Validator aus `common`). Befunde ausserhalb
   Domains/Categories sind standardmässig ausgeblendet (Schalter im Reiter); beim Speichern zählen alle Fehler.
2. **Allgemein** (`common/js/checks.js`): elementId eindeutig, lokale/externe Verweise, doppelte sourceRefs, Namen, `$id`.
3. **Domänen:** Zyklus/Selbstverweis in `basedOn` und `Categories.parent` (Fehler); Widersprüche
   min > max (Wert, Länge, Datum), `fractDigits > totalDigits`, doppelter LOV-Wert (Fehler); abgeleitete Domäne mit
   anderem domainType, **lockert eine Einschränkung der Basis** (Schema: „More restrictions can be added for derived
   domains“) oder kennt einen LOV-Wert, den die Basis nicht hat (Warnung); Eigenschaft eines anderen domainType;
   minDate/maxDate kein Datum; Beispielwert verletzt Typ/Einschränkungen (Warnung); syntaxRule in JavaScript ungültig;
   Domäne unbenutzt; gezeigte Kategorie ohne Domäne (Hinweis).

`tests/validator.test.js` vergleicht den Validator an 35 verfälschten Varianten von `Basic Domains.json` mit Python
`jsonschema`: alle Urteile stimmen überein.

## Befunde zum Schema (beim Bau aufgefallen, nicht geändert)

- **Fremde Typ-Eigenschaften werden nicht abgewiesen:** Die leeren Platzhalter `"minValue": {}` usw. im `allOf` von
  `Domain-schema.json` gelten als „ausgewertet“; damit ist z. B. eine Text-Domäne mit `minValue` schema-gültig.
  Der Editor meldet das deshalb selbst (Warnung).
- **UUID `version`** (integer) kollidiert mit `MetaProperties.version` (string): Eine UUID-Domäne mit `version` kann nie
  gültig sein.
- **LOV `displayValue`** ist `type: string`, das Beispiel im Schema zeigt aber ein mehrsprachiges Objekt – das Objekt
  ist ungültig.
- **Group `key`**: Muster `^.*#/Attributes|DataAttributes/.*$` – die Alternation bindet schwächer als gedacht
  (`^.*#/Attributes` **oder** `DataAttributes/.*$`); gemeint ist vermutlich `^.*#/(Attributes|DataAttributes)/.*$`.
- **NumericDomain** beschreibt `exact=true/false`, die Eigenschaft `exact` gibt es im Schema aber nicht.
- `minDate`/`maxDate` nutzen `format`, das Draft 2020-12 nur als Annotation prüft – „gestern“ ist schema-gültig.

## Quellen (`sourceRefs`)

`MetaProperties.sourceRefs` (früher `derivations`) bearbeitet der Inspector im Abschnitt „Quellen (sourceRefs)“:
`derivationType` als Auswahl aus dem Schema-enum (`defines`, `restricts`, `explains`, `supplements`), `sourceElement` per
Auswahl – dieses Modell oder, nach dem Einlesen des Ordners, die Sources anderer Modelle (Modell → Source). Dateien mit dem
alten Namen `derivations` werden geladen und unverändert gespeichert, das Schema meldet die Eigenschaft als Fehler;
Menü → „derivations → sourceRefs umbenennen“ (ein Undo-Schritt) behebt das.

## Aufbau

```
showcaseEditors/
├── common/                      gemeinsam mit den anderen Editoren (siehe common/README.md)
└── domains/
    ├── build.py                 Build → dist/Domains-Editor.html (nutzt common/build_lib.py)
    ├── dist/Domains-Editor.html
    ├── tests/validator.test.js  Validator ↔ Python jsonschema
    ├── tests/editor.test.js     Funktionstest im Browser (Playwright)
    └── src/
        ├── index.html           Gerüst; lädt common/* und die Dateien unten
        ├── generated/schemas.js GENERIERT: Schemas + Beispieldatei
        ├── styles/domains.css
        └── js/
            ├── config.js        Listen, Layout-Masse (Raster), Farben je domainType, Sortierung
            ├── model.js         Beziehungen (parent, category, basedOn, Attribute), sichtbare Kategorien, Löschen
            ├── domaintypes.js   domainTypes und ihre Eigenschaften aus Domain-schema.json, Kurzbeschreibung
            ├── checks.js        domänenspezifische Befunde
            ├── layout.js        Kästchen-in-Kästchen, Raster, alphabetisch, basedOn-Linien
            ├── diagram.js       SVG, Fokus, Tooltips, Werkzeugleiste
            ├── sidebar.js       linke Spalte
            ├── inspector.js     rechte Spalte (Formulare aus dem Schema)
            └── app.js           Start, Menü, Anlegen/Löschen, Typwechsel, Ordner, Tastatur
```

Namensräume: `window.FY` (common), `window.DE` (dieser Editor). Klassische Skripte, keine ES-Module.

## Build und Test

```bash
python3 build.py                      # Schemas aus ../../metamodel-spec/json-schemas, Beispiel „Basic Domains.json“
python3 build.py --no-font            # ohne eingebettete Schrift (~280 KB kleiner)
node tests/validator.test.js          # braucht python3 mit jsonschema >= 4.18
node tests/editor.test.js             # braucht npm-Paket playwright mit Chromium
```

Nach jeder Schemaänderung `build.py` erneut ausführen.

## Grenzen (bewusst)

- Kategorien, die nur Entitäten verwenden, erscheinen weder im Diagramm noch links. In den Auswahlen „Kategorie“ und
  „Übergeordnete Kategorie“ stehen dagegen alle Kategorien der Datei, damit man eine vorhandene wählen kann.
- Linien „basiert auf“ zwischen weit entfernten Kategorien kreuzen andere Kästchen; sie lassen sich ausschalten bzw. per
  Fokus/Mouseover hervorheben. Keine Kantenführung um Kästchen herum.
- Modell-Eigenschaften (Name, `$id`, Version …) werden nicht bearbeitet.
- Keine Umordnung per Drag & Drop (die Anordnung ist per Definition alphabetisch).

## categoryType
Jede Kategorie hat einen `categoryType` (Pflicht, siehe `Category-schema.json`). Der Editor bearbeitet Kategorien vom
Typ `Domain`: neue Kategorien erhalten diesen Typ, gezeigt und als Kategorie einer Domäne wählbar sind nur Kategorien
vom Typ `Domain` (Kategorien anderen Typs, die eine Domäne trotzdem verwendet, bleiben sichtbar und werden als Fehler
gemeldet). Kategorien vom Typ `Entity` derselben Datei bleiben unverändert. Kategorienamen sind je `categoryType` und
`parent` eindeutig.
