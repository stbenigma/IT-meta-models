# Attribute-Editor

Eigenständige HTML-Anwendung zum Öffnen, Anzeigen, Bearbeiten und Speichern der **Attribute** (`Attributes`) eines
**InformationModel** gemäss `metamodel-spec/json-schemas/InformationModel-schema.json` (`$defs/Attribute`, `$defs/Key`).

- **Benutzen:** `dist/Attribute-Editor.html` im Browser öffnen (eine Datei, keine Abhängigkeiten, offline).
- **Entwickeln:** `src/index.html` direkt im Browser öffnen (lädt die Einzeldateien inkl. `../../common`), danach `python3 build.py`.

## Umfang

Bearbeitet werden **Attribute** – Eigenschaften, Umhängen in eine andere Entität, Anlegen, Löschen.
Entitäten, Domänen, Kategorien, Beziehungen und Diagramme werden nur gelesen. Beim Speichern bleibt alles andere
**unverändert** (2 Leerzeichen Einrückung, abschliessender Zeilenumbruch, Reihenfolge der Eigenschaften). Unverändertes
Laden/Speichern von `Verlag-Beispiel-aus-dem-Whitepaper.json` und einer Testdatei mit Domänen, Gruppe, Vererbung,
Berechnung, displaySeq und unbekannter Eigenschaft ist byte-identisch (Test).

Ausnahmen ausserhalb von `Attributes`, alle nur Verweise und alle mit Rückfrage bzw. nachvollziehbar:

| Aktion | ändert ausserhalb von Attributes |
|---|---|
| elementId ändern | alle lokalen Verweise darauf (keys, calculated.elements, Quellen (sourceRefs), `key` einer Gruppen-Domäne) |
| **Umhängen** | Einträge in `Entities[].keys[].elements`, die danach entitätsfremd wären; Schlüssel, die dadurch leer werden, ganz; `key` einer Gruppen-Domäne, die auf das Attribut zeigt |
| Löschen | Einträge in keys (leer gewordene Schlüssel ganz), in calculated.elements anderer Attribute, `key` einer Gruppe, sourceRefs-Einträge darauf |

Das Diagramm wird bei jedem Laden und nach jeder Änderung neu berechnet und **nicht gespeichert**.

## Bedienung

Lesart der Anforderung („Liste rechts“, „Details rechts“): wie in den anderen Showcase-Editoren **Liste links,
Entität in der Mitte, Details rechts**.

| Bereich | Funktion |
|---|---|
| Kopfzeile | Modellmenü (Öffnen, Ordner öffnen, Speichern, Speichern unter, Neues Modell, Beispiel laden, Übersicht der Datei, Ordner für Verweise), Rückgängig/Wiederholen |
| Links | Reiter **Attribute**: Suche nach (Teil-)Namen (auch ID, shortDescr; Akzente und Gross-/Kleinschreibung egal) und nach **Entität** (Auswahl oder Teil des Entitätsnamens, z. B. „kunde“ → Kunde und Privatkunde); wahlweise nach Entität gruppiert, in der Gruppe nach displaySeq. Marken: `*` mandatory, `K` Teil eines Schlüssels, Befund. Reiter **Entitäten** (Klick zeigt die Entität), **Befunde**. Unten „+ Attribut“ (in der gezeigten Entität). |
| Mitte | Ohne Auswahl: **Übersicht** aller Entitäten mit ihren Attributzeilen (Raster, alphabetisch), danach Gruppen-Domänen und „Ohne Entität“. Mit Auswahl: **die Entität des Attributs** mit eigenen Attributen, geerbten Attributen je Obertyp und Schlüsseln; darum die Nachbarn (oben, wovon sie erbt, unten, was von ihr erbt, beschriftet als Subtyp, Rolle oder weder noch nach `../common/js/inherit.js`; übrige Beziehungen links/rechts mit Multiplizitäten und assocText). Klick auf eine Attributzeile wählt das Attribut, Klick auf Kopf/Nachbar zeigt die Entität. |
| Rechts | Attribut: alle Eigenschaften und **Abhängigkeiten** (Entität, vererbt an, Schlüssel mit Partnern, Domäne, berechnet aus, Grundlage für, key von Gruppe, Quellen (sourceRefs), weitere Verweise, Verwendung in anderen Modellen, Befunde). Nur Entität: Übersicht (nur lesen). Nichts: Datei und Legende. |

Zeilen im Diagramm: Name (fett = mandatory, kursiv = geerbt), rechts Domäne · Merkmale · Schlüssel
(`*` mandatory, `D` descriptive, `H` historicised, `T` translated, `R` repeated, `V` encrypted, `ƒ` calculated, `K1` Schlüssel 1).
Schalter „Abhängigkeiten“ hebt die Schlüsselpartner und Berechnungspartner des gewählten Attributs hervor.
Schalter „Domäne/Quellen“ (an): Ist ein Attribut gewählt, erscheinen rechts **verknüpfte Kästchen** für seine Domäne
(`domain`) und die Sources, auf die es verweist, je mit gestrichelter Linie von der Attributzeile (Beschriftung `domain`
bzw. `derivationType`); in einer zweiten Spalte die Sources der Domäne, verbunden mit der Domäne. Verweise in andere
Dateien werden über den eingelesenen Ordner aufgelöst (Name, Domänentyp, Organisation der Source), sonst gestrichelt mit
ID und „Ordner nicht eingelesen“. Klick auf ein solches Kästchen ändert die Auswahl nicht; Tooltip zeigt Details.

Tastatur: `Ctrl/Cmd+O`, `Ctrl/Cmd+S`, `Ctrl/Cmd+Shift+S`, `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z`, `Entf` löschen,
`Esc` Attribut abwählen, nochmals `Esc` zurück zur Übersicht, `f` gewähltes Attribut zentrieren.

## Umhängen

Rechts „Umhängen nach …“ → Ziel-Entität wählen. Der Editor berechnet vorher (`AE.model.movePlan`), was passiert:

- **Wird entfernt** (entitätsgebunden): jeder Eintrag des Attributs in `keys[].elements` einer Entität, die das Attribut
  danach weder besitzt noch erbt – also alle Entitäten ausser der Ziel-Entität und ihren Untertypen (`inherits`).
  Das trifft die bisherige Entität und deren Untertypen, die das Attribut geerbt im Schlüssel hatten. Ein Schlüssel ohne
  verbleibende Elemente wird gelöscht, eine leere `keys`-Liste ebenfalls. War das Attribut Teil einer Gruppen-Domäne und
  deren `key`, wird `key` entfernt.
- **Wird geändert:** `parent`; `displaySeq` ans Ende der Ziel-Entität, falls Attribut und Ziel displaySeq verwenden.
- **Bleibt erhalten – bitte prüfen:** Berechnungen, die das Attribut verwenden oder aus denen es berechnet wird
  (`calculated.elements` darf entitätsübergreifend sein), Quellen (sourceRefs), gleichnamiges Attribut im Ziel.

Gibt es etwas zu entfernen oder einen Namenskonflikt, erscheint eine **Rückfrage mit dieser Liste**; sonst wird direkt
umgehängt (Meldung, Rückgängig mit Ctrl+Z). Die Ziel-Entität erscheint danach in der Mitte.

## Prüfungen (Reiter „Befunde“)

1. **Schema** der ganzen Datei (Validator aus `common`). Befunde ausserhalb Attribute/Schlüssel sind standardmässig
   ausgeblendet (Schalter im Reiter); beim Speichern zählen alle Fehler.
2. **Allgemein** (`common/js/checks.js`): elementId eindeutig, Verweise, doppelte sourceRefs, Name je Entität eindeutig, `$id`.
3. **Attribute/Schlüssel:** parent zeigt nicht auf Entität/Domäne, domain nicht auf Domäne (Fehler); parent ist eine
   Nicht-Gruppen-Domäne (Warnung); **Schlüssel enthält ein Attribut einer fremden Entität** (weder eigen noch geerbt)
   oder eine Beziehung, die nicht an der Entität hängt (Fehler); Element doppelt, Schlüssel leer, Schlüsselname doppelt,
   repeated-Attribut im Schlüssel, calculated verweist auf sich selbst, key einer Gruppe zeigt auf Nicht-Teil (Warnung);
   displaySeq doppelt, calculated ohne formulae/description, Attribut ohne domain (Hinweis).

`tests/validator.test.js` vergleicht den Validator an 33 verfälschten Varianten des Verlag-Beispiels (Attribute, keys)
mit Python `jsonschema`: alle Urteile stimmen überein.

## Befunde zum Schema (beim Bau aufgefallen, nicht geändert)

- **`calculated.elements`** erlaubt nur lokale Verweise (`^#/(Entities|Relations|Attributes)/[^/]+$`), alle anderen
  Verweise im Schema dürfen einen Dateinamen tragen. Umgekehrt erlaubt **`Key.elements`** Verweise in andere Dateien –
  ein Schlüssel aus Attributen eines anderen Modells ist fachlich kaum sinnvoll.
- **`Key`** hat kein `required`: ein Schlüssel ohne `elements` (oder ohne `name`) ist schema-gültig. Der Editor warnt.
- **`calculated`** hat weder `additionalProperties: false` noch `unevaluatedProperties: false` (anders als der Rest);
  `calculated.description` hat keinen Typ.
- Ob ein Schlüssel nur eigene/geerbte Attribute enthält, kann das Schema nicht ausdrücken – deshalb die semantische Prüfung.
- **Arbeitskopie `Domain-schema.json` ist zurzeit kein gültiges JSON** (Komma nach `"const": "UUID"` }, Zeile 386/387).
  Damit scheitert `build.py` aller Editoren. `dist/` und `src/generated/schemas.js` wurden mit einer Kopie gebaut, in der
  nur dieses Komma fehlt.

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
└── attributes/
    ├── build.py                 Build → dist/Attribute-Editor.html (nutzt common/build_lib.py)
    ├── dist/Attribute-Editor.html
    ├── tests/validator.test.js  Validator ↔ Python jsonschema
    ├── tests/editor.test.js     Funktionstest im Browser (Playwright)
    └── src/
        ├── index.html           Gerüst; lädt common/* und die Dateien unten
        ├── generated/schemas.js GENERIERT: Schemas + Beispieldatei
        ├── styles/attributes.css
        └── js/
            ├── config.js        Listen, Merkmale, Layout-Masse, Farben
            ├── model.js         Beziehungen (owner, keys, calculated, inherits, Relations), movePlan/moveAttribute, Anlegen, Löschen
            ├── checks.js        attribut-/schlüsselspezifische Befunde
            ├── layout.js        Übersicht (Raster) bzw. Entität mit Zeilen, Nachbarn, Multiplizitäten
            ├── links.js         verknüpfte Domäne/Sources des gewählten Attributs (Kästchen, Linien, Tooltip)
            ├── diagram.js       SVG, Hervorhebung, Tooltips, Werkzeugleiste
            ├── sidebar.js       linke Spalte (Filter Name + Entität, Entitäten, Befunde)
            ├── inspector.js     rechte Spalte (Formular aus dem Schema, Abhängigkeiten, Umhängen)
            └── app.js           Start, Menü, Auswahl, Umhängen mit Rückfrage, Anlegen/Löschen, Ordner, Tastatur
```

Namensräume: `window.FY` (common), `window.AE` (dieser Editor). Klassische Skripte, keine ES-Module.

Genutzt aus `common/`: alle JS-Module (util, schemaValidator, docmodel, checks, recent, fileio, folder, extrefs,
viewport, forms, picker, ui, shell, sidepanel, diagramkit) und alle Stylesheets. Menü, Ordner, Tastatur (`shell.js`),
Reiter/Suche/Befunde (`sidepanel.js`), Werkzeugleiste und Tooltip-Schluss (`diagramkit.js`), `metaTail`, `examplesEditor`
und `confirmList` (`forms.js` bzw. `ui.js`) sind nicht mehr dupliziert.

## Build und Test

```bash
python3 build.py                      # Schemas aus ../../metamodel-spec/json-schemas, Beispiel Verlag-Beispiel-aus-dem-Whitepaper.json
python3 build.py --no-font            # ohne eingebettete Schrift (~280 KB kleiner)
node tests/validator.test.js          # braucht python3 mit jsonschema >= 4.18
node tests/editor.test.js             # braucht npm-Paket playwright mit Chromium
```

## Grenzen (bewusst)

- Entitäten, ihre Schlüssel und Beziehungen werden nicht bearbeitet (nur die beschriebenen Verweis-Aufräumarbeiten).
- Umhängen nur in Entitäten, nicht in Gruppen-Domänen.
- Kein Umhängen per Drag & Drop; keine Umordnung der Attribute per Maus (Reihenfolge über displaySeq).
- Nachbarn werden um die gezeigte Entität angeordnet, ohne Kantenführung um Kästchen herum.
- Merkmale: Abwählen entfernt die Eigenschaft (Ausnahme `mandatory`: wird auf `false` gesetzt).
