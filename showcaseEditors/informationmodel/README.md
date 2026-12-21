# Informationsmodell-Editor

Eigenständige HTML-Anwendung zum Öffnen, Anzeigen, Bearbeiten und Speichern eines **InformationModel** gemäss
`metamodel-spec/json-schemas/InformationModel-schema.json` (mit `Diagram-schema.json`, `GeneralStructures-schema.json`,
`Category-schema.json`, `Domain-schema.json`). Funktional entspricht er dem Editor in `previousversion/` (alte
Schema-Definition, TypeScript/Vite), ist aber auf die gemeinsame Struktur der Showcase-Editoren (`../common`) und das
neue Diagrammformat umgestellt. `previousversion/` ist unverändert.

- **Benutzen:** `dist/Informationsmodell-Editor.html` im Browser öffnen (eine Datei, keine Abhängigkeiten, offline).
  Beim Start ist `metamodel-spec/testfiles/test-filesmodel/Verlag-Beispiel-aus-dem-Whitepaper.json` geladen
  (Modellmenü „Beispiel laden“).
- **Entwickeln:** `src/index.html` direkt im Browser öffnen (lädt die Einzeldateien inkl. `../../common`), danach
  `python3 build.py` (schreibt `src/generated/schemas.js` und `dist/Informationsmodell-Editor.html`).
- **Testen:** `node tests/validator.test.js` (Browser-Validator gegen Python `jsonschema`, 34 Fälle zu Entitäten,
  Beziehungsenden, Knoten, Kanten), `node tests/editor.test.js` (Playwright gegen `dist/`).

## Aufbau

| Pfad | Inhalt |
|---|---|
| `build.py` | Build über `../common/build_lib.py`: Schemas + Beispiel einbetten, alles in eine HTML-Datei inlinen |
| `src/index.html` | Seitengerüst und Ladereihenfolge (common, dann `IM.*`) |
| `src/js/config.js` | `IM.config`: Sammlungen, ID-Präfixe, Eigenschaftsreihenfolgen, Diagrammkonstanten, Farben, Texte |
| `src/js/model.js` | `IM.model` auf `FY.docmodel`: Verknüpfung (Attribute, Beziehungen, Ober-/Subtypen, Bögen), Anlegen, Subtyp setzen, Löschen mit Aufräumen |
| `src/js/geom.js` | `IM.geom`: Geometrie (Ankerpunkte, Krähenfüsse, rechtwinklige Führung um Kästen, Bögen, Selbstbeziehungen) |
| `src/js/diagrams.js` | `IM.dg`: Diagramm-Daten ↔ Layout (Kasten-im-Kasten, Grössen), Kantengeometrie, Abgleich der abgeleiteten Zeichenangaben |
| `src/js/diagram.js` | `IM.diagram`: Zeichnen und Ziehen (Verschieben, Subtyp hinein/hinaus, Verbinden, Anker, Labels, Segmente, Grösse), Werkzeugleiste, Legende, PDF |
| `src/js/sidebar.js` | Reiter Entitäten (Baum nach Obertyp), Kategorien, Befunde |
| `src/js/inspector.js` | Formulare für Entität (inkl. Attribute, Schlüssel, Beziehungen, Bögen), Beziehung, Modell/Diagramm |
| `src/js/checks.js` | Modellierungsregeln zusätzlich zu `FY.checks` (Schema, Verweise); akzeptierte Befunde |
| `src/js/app.js` | `IM.app`: Auswahl, Bearbeitungsaktionen, Diagrammverwaltung, schreibgeschützte Kopie, Start |
| `src/styles/informationmodel.css` | Editorspezifische Stile (Basis: `../common/styles`) |
| `tests/` | siehe oben |

## Bedienung

| Bereich | Funktion |
|---|---|
| Kopfzeile | Modellmenü (Öffnen, Ordner öffnen, Speichern, Speichern unter, Neues Modell, Beispiel laden, Modell-Eigenschaften, Ordner für Verweise, Schreibgeschützte Kopie), Rückgängig/Wiederholen |
| Links | **Entitäten** als Baum (Subtypen unter dem Obertyp), Suche auch in Synonymen, Marken für Befunde, „+“ nimmt eine Entität in ein Ausschnitt-Diagramm auf. **Kategorien** (Name, Beschreibung, Farbe, ausblenden, anlegen, löschen). **Befunde** (Filter nach Stufe, akzeptieren ✓ / zurücknehmen ↺) |
| Mitte | Diagramm. Klick wählt, Klick auf leere Fläche hebt auf. Werkzeugleiste: Zoom, „+ Entität“, PDF; Diagrammauswahl und Menü (neu: Gesamtdiagramm / leerer Ausschnitt / Ausschnitt um gewählte Entität; duplizieren, umbenennen, Linien begradigen, löschen); Ansicht: Attribute (keine/beschreibende/Pflicht/alle), Beispiele, Befunde, Fokus, Legende |
| Rechts | Entität: Name, Obertyp, Kategorie, Beschreibung, Synonyme, Beispiele, **Attribute** (inline, Details aufklappbar), geerbte Attribute, **Schlüssel**, **Beziehungen** als Sätze mit „+ Beziehung zu …“, **Bögen**, Subtypen, Version/Status/Tags/Notizen/Quellen/additionalProps, eingehende Verweise, Befunde. Beziehung: Vorschau, beide Enden (Entität, Verb, 1/M, Pflicht, historisiert, bei 1:1 „erbt“ = `inherits`), Linienführung, Beschreibung, Beispiele. Nichts gewählt: Modell und aktuelles Diagramm |

Im Diagramm:

- **Subtypen** liegen im Kasten des Obertyps. Eine Entität auf eine andere ziehen macht sie zum Subtyp (neue
  Beziehung mit `inherits: true` am Subtyp-Ende, Obertyp-Ende `inboxArc: true` mit gemeinsamer `arcNumber`), aus dem
  Kasten auf freie Fläche ziehen entfernt die Vererbung (mit Rückfrage). Bis 60 px ausserhalb bleibt der Subtyp
  drin. −/+ klappt die Subtypen ein. Jede Aktion ist ein Undo-Schritt.
- **Beziehungen**: Griff ■ an der gewählten Entität auf eine andere ziehen legt eine Beziehung an (fwd M/optional,
  bwd 1/Pflicht), danach direkt das Verb tippen. Bei gewählter Beziehung: Endpunkte ○ entlang des Rands
  verschieben oder auf eine andere Entität ziehen (umhängen), Verben frei verschieben, bei rechtwinkliger Führung die
  Segmente ▭ seitlich ziehen. Alles einzeln zurücksetzbar.
- Kästen per Eckgriff vergrössern (nie kleiner als der Inhalt); Kategorienlegende dient als Filter.
- **PDF**: Firma, Diagrammname, Datum, Dateiname; druckt nur das Diagramm über den Druckdialog.

Tastatur: `Ctrl/Cmd+O`, `Ctrl/Cmd+S`, `Ctrl/Cmd+Shift+S`, `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z`, `Entf` löschen
(mit Rückfrage, die alles Mitgelöschte auflistet), `Esc` abwählen, `f` Gewähltes zentrieren.

## Datenformat und Abbildung alt → neu

Speichern ändert nur, was bearbeitet wurde (Reihenfolge der Eigenschaften, 2 Leerzeichen, Zeilenumbruch am Ende);
Laden/Speichern des Verlag-Beispiels ist byte-identisch (Test).

| Alter Editor | Neues Schema |
|---|---|
| `parentId`, `entityId` | Verweise `#/Entities/<id>` (`parent`, `fwd.entity`, `bwd.entity`) |
| Subtyp-Gruppen am Obertyp | Beziehung mit `inherits: true` am Subtyp-Ende; Hauptgruppe = `inboxArc: true` + `arcNumber` am Obertyp-Ende |
| Exklusiver Bogen | gleiche `arcNumber` an mehreren Enden derselben Entität |
| Kategorie-Farbe | `additionalProps: [{ color: "#rrggbb" }]` der Kategorie (das Category-Schema kennt keine Farbe) |
| `acceptedFindings` | `additionalProps: [{ acceptedFindings: [...] }]` des Modells |
| Diagramm mit Offsets für Labels | `Diagrams[]`: Knoten `position` (absolut bzw. relativ zur linken oberen Ecke des Obertyps), `size`, `setSize`, `collapsed`; Kanten `startPoint` (= fwd) / `endPoint` (= bwd) mit `anchor {side, pos, auto}`, `lineEndType`, `lineType`, `labelPos` (absolut); `route` vorhanden = rechtwinklig |

Abgeleitete Zeichenangaben (`size`, automatische Anker, `lineEndType`, `lineType`) werden nach jeder Zeichenänderung
und beim Speichern abgeglichen; geschrieben wird nur, was sich tatsächlich unterscheidet. Gespeicherte `labelPos`
werden nie neu berechnet, sondern beim Verschieben um die Verschiebung der automatischen Position mitgeführt.

## Bewusste Abweichungen und offene Punkte

- **Kardinalität:** Wie im alten Editor und in den Beispieldaten gilt `cardinality: "M"` an Ende X als „viele X“
  (Krähenfuss an X) und `mandatory` an X als „X muss …“ (durchgezogene Hälfte an X). Die Beschreibung von
  `RelationEnd.cardinality` im Schema sagt das Gegenteil („wie viele Instanzen der Entität am anderen Ende“).
  Daten und Schema-Text widersprechen sich – das sollte im Schema geklärt werden.
- Nur Deutsch (der alte Editor hatte einen EN-Schalter).
- Eine automatisch rechtwinklige Führung und eine von Hand geformte sind im Format nicht unterscheidbar
  (`route` ist beides); geladene Routen werden als vom Benutzer gesetzt behandelt.
- `route[].lineType` wird pro Hälfte gesetzt; es werden keine zusätzlichen Punkte nur für den Wechsel
  gestrichelt/durchgezogen eingefügt.
- Mehrere Obertypen sind erlaubt (Befund „Hinweis“), gezeichnet wird der Subtyp nur im ersten.
- Attribute: Name, Pflicht, Domäne, Kurzbeschreibung, Beschreibung, Merkmale, displaySeq, Beispielwerte und
  Schlüssel sind hier bearbeitbar; Berechnung, Default, Quellen u. a. bleiben dem Attribute-Editor überlassen
  (werden unverändert erhalten).
- Die schreibgeschützte Kopie lässt sich nur aus `dist/` erzeugen (sie braucht den vollständig eingebetteten Code).
- Wie im alten Editor merkt sich der Browser die Datei (über `../common/js/fileio.js`), die Rückkehr zur Datei nach
  Neustart richtet sich nach dessen Möglichkeiten.
