# Organisations-Editor

Eigenständige HTML-Anwendung zum Öffnen, Anzeigen, Bearbeiten und Speichern von **OrganisationModel**-Dateien
gemäss `metamodel-spec/json-schemas/Organisation-schema.json`.

- **Benutzen:** `dist/Organisations-Editor.html` im Browser öffnen (eine Datei, keine Abhängigkeiten, offline).
- **Entwickeln:** `src/index.html` direkt im Browser öffnen (lädt die Einzeldateien inkl. `../../common`), danach `python3 build.py`.

Das Diagramm wird bei jedem Laden und nach jeder Änderung aus der Datei neu berechnet und **nicht gespeichert**.
Gespeichert wird ausschliesslich das JSON-Modell (2 Leerzeichen Einrückung, abschliessender Zeilenumbruch,
Reihenfolge der Eigenschaften bleibt; unverändertes Laden/Speichern von `test-organigram.json` ist byte-identisch).

## Bedienung

| Bereich | Funktion |
|---|---|
| Kopfzeile | Modellmenü (Öffnen, Ordner öffnen, Speichern, Speichern unter, Neues Modell, Beispiel laden, Modell-Eigenschaften, Ordner für Verweise), Rückgängig/Wiederholen |
| Links | **Suchfeld oben** durchsucht alle Typen (Einheiten, Stellen, Rollen, Personen, Regeln) und zeigt die Treffer nach Typ gruppiert; leeren oder Reiter anklicken führt zurück. Darunter Reiter **Einheiten** (Baum über `parent`), **Stellen** (Baum über `reportsTo`), **Rollen**, **Personen**, **Regeln** (Rechte und Verantwortlichkeiten), je mit Suche (Name, ID, bei Personen auch alias und E-Mail); Reiter **Befunde**. Klick → Element wird gewählt und im Diagramm mittig gezeigt. |
| Mitte | Diagramm. Ziehen = verschieben, Mausrad = zoomen, Klick = auswählen, Mouseover = Details, Esc = Auswahl aufheben, `f` = gewähltes Element zentrieren. |
| Rechts | Eigenschaften des gewählten Elements bzw. – ohne Auswahl – des Modells. Übernahme beim Verlassen des Feldes (ein Undo-Schritt je Feld). |

Tastatur: `Ctrl/Cmd+O`, `Ctrl/Cmd+S`, `Ctrl/Cmd+Shift+S`, `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z`, `Entf` löschen. Drag & Drop einer Datei aufs Fenster öffnet sie.
Speichern schreibt in Chrome/Edge direkt in die Datei (File System Access API), in Firefox/Safari als Download.

**Zuletzt benutzter Ordner:** In Chrome/Edge merkt sich der Editor die zuletzt geöffnete bzw. gespeicherte Datei oder den
zuletzt gewählten Ordner (Handle in IndexedDB, gemeinsam für alle Showcase-Editoren, übersteht Neuladen und Neustart).
Öffnen-, Speichern- und Ordnerdialog starten dort (`startIn`). Scheitert `startIn` (Datei verschoben, Ordner gelöscht,
Browser lehnt ab), öffnet sich der Dialog ohne `startIn`; zusätzlich tragen alle Dialoge eine feste `id`, zu der sich
Chromium den letzten Ordner selbst merkt. **Firefox und Safari** haben diese API nicht: dort bestimmt allein der Browser,
wo der Dialog startet (meist der zuletzt benutzte Ordner), die Seite kann das nicht beeinflussen.

## Diagramm

Fünf Bereiche von oben nach unten, jeder einzeln ausblendbar (Werkzeugleiste → Bereiche):

1. **Org-Einheiten** – Organigramm. Stufe 1 oben (Kästchen mit türkisem Balken). **Stufe 2** als Reihe nebeneinander,
   mit dem Vater über eine Sammellinie verbunden. **Ab Stufe 3** untereinander unter dem Vater, verbunden mit einer
   vertikalen Linie ganz links und kurzen Querstrichen zu den Kindern. Mehrere Wurzeln stehen nebeneinander.
2. **Stellen** – stilisierte Schreibtische, Name darunter. Unterstellte Stellen (`reportsTo`) stehen unter der Oberstelle,
   verbunden mit einer rechtwinkligen Linie (Baum, Kinder nebeneinander, Oberstelle mittig darüber).
3. **Rollen** – stilisierte Hüte, Name darunter. Enthaltene Rollen (`hasRoles` einer Rolle) stehen unter der Vaterrolle.
   Hat eine Rolle mehrere Väter (kreuzweise, z. B. FIN-READ in FIN-RW und MKT-ALL) oder gibt es einen Zyklus, gilt der
   zuerst gefundene Vater (Reihenfolge in der Datei); jede weitere Beziehung wird als gestrichelte Kurve gezeichnet.
   Bei Stellen gilt dasselbe für Zyklen in `reportsTo`.
4. **Personen** – Strichmännchen, `alias` darunter (fehlt er: Vorname Name).
**Rechte und Verantwortlichkeiten** stehen nicht als eigener Bereich unten, sondern neben dem ganzen Block aus
den Bereichen 1–4: **Verantwortlichkeiten links**, **Rechte rechts**. Karten: Art, Buchstaben (access bzw. RACI+),
Ziel-Elemente (lokal: Typ und Name; extern: über den Ordner aufgelöst, sonst der Verweis; ⚠ = nicht auflösbar).
Jede Seite ist ein Raster n×m: so viele Zeilen, wie in die Höhe des Blocks passen, daraus die Spaltenzahl, dann die
Zeilen ausgeglichen (z. B. 30 Rechte bei Platz für 16 Zeilen → 15×2). Die Karten sind zeilenweise nach der mittleren
Höhe ihrer Rollen bzw. Akteure geordnet, die erste Karte einer Zeile steht dem Block am nächsten; das Raster steht
senkrecht beim Schwerpunkt, innerhalb der Höhe des Blocks. Die Linien docken seitlich an.

**Quellen** (`sourceRefs` aller gezeigten Elemente, auch noch unter dem alten Namen `derivations`) stehen als eigene
Spalte **rechts neben den Org-Einheiten**, oben bündig; Schalter „Quellen“ unter Bereiche. Je `sourceElement` eine
Karte (Name und Typ über den eingelesenen Ordner aufgelöst, sonst der Verweis mit ↗; ⚠ = Datei bzw. Element fehlt),
auch wenn mehrere Elemente darauf zeigen („Quelle · 2×“). Die Linie Element → Quelle ist gestrichelt und trägt den
`derivationType` (defines, explains, restricts …). Raster n×m wie bei den Regeln, Höhe die der Org-Einheiten. Die
**Rechte** stehen in derselben Spalte darunter: So kreuzen sich die Linien der Quellen (meist zu Einheiten und Stellen
oben) und der Rechte (zu Rollen weiter unten) nicht, und beide bleiben kurz. Klick auf eine Quelle hebt sie und alle
verweisenden Elemente hervor (Fokus); ein gewähltes Element hebt seine Quellen mit hervor. Tooltip: Beschreibung,
Verweis, verantwortliche Organisation der Quelle, verwendet von (mit derivationType).

Linien zwischen den Bereichen (Werkzeugleiste → Linien, je ein-/ausschaltbar):
Person → Stelle (`fillsPosts`, türkis), Stelle/Person → Rolle (`hasRoles`, orange), Person → Org-Einheit (`worksIn`, blau gestrichelt),
Recht → Rolle (violett), Verantwortlichkeit → Akteur (grün), optional Regel → lokales Ziel-Element (grau punktiert).

**Kurze Verbindungswege:** Die x-Position von Stellen- und Rollen-Bäumen sowie Personen wird mit einem Barycenter-Verfahren
bestimmt – jeder Baum (als Ganzes) bzw. jede Person strebt zum Mittel der Partner seiner Mitglieder (Org-Einheiten sind
fest, die übrigen Reihen werden acht Runden lang abwechselnd nachgeführt). Überlappungen werden danach mit minimaler Gesamtverschiebung aufgelöst (Reihenfolge bleibt,
Blöcke werden gemittelt). Jede Regel-Karte steht unter dem Schwerpunkt ihrer Rollen bzw. Akteure. Das Layout ist
deterministisch; bei Gleichstand entscheidet die Reihenfolge in der Datei.

**Mouseover** zeigt je Typ: Beschreibung, Kontakt, Hierarchie (übergeordnet, Untereinheiten, unterstellt), Besetzung,
direkte und **wirksame Rollen** (Person: direkt + über Stellen + enthaltene Rollen), Rechte, Regeln, Quellen (sourceRefs),
Tags, Notizen, Verwendung in anderen Modellen und Befunde.

**Fokus:** gewähltes Element plus Hierarchie (Vorfahren/Nachfahren, Berichtslinie, enthaltene Rollen) und alle direkt
verknüpften Elemente samt Regeln; alles andere wird abgeblendet.

## Verweise in andere Modelle

Wie im Sources-Editor: Ein Browser darf den Ordner einer geöffneten Datei nicht von sich aus lesen, also wird er einmal gewählt.

- **Menü → Ordner öffnen …**: Ordner wählen, darin das OrganisationModel wählen; die übrigen `*.json` werden ausgewertet.
- **Verweise auflösen …** (Werkzeugleiste) bzw. Menü → Ordner wählen: bei bereits geöffneter Datei. **↻** liest neu ein (nur Chrome/Edge).
- Chrome/Edge: `showDirectoryPicker`. Der Dialog versucht im Ordner der Datei zu starten (`startIn`); lehnt der Browser das
  mit **irgendeinem** Fehler ab, wird er ohne `startIn` geöffnet. Nur ein Abbruch durch die Benutzerin beendet die Auswahl.
- Firefox/Safari: `<input webkitdirectory>`.
- Gelesen werden die `*.json` direkt im Ordner. Ein einzelner unlesbarer Eintrag (Alias, Paket, Rechte, Unterordner …)
  wird übersprungen und als Hinweis gemeldet; er bricht das Einlesen nie ab.

Aufgelöst werden `datei.json#/Liste/ID`, `datei.json` (ganzes Modell) und `datei.json#/Liste` (alle
Elemente der Liste, nur in `elements` von Rechten und Verantwortlichkeiten; lokal `#/Liste`). Eine fehlende Liste ist ein
**Fehler**, eine leere eine **Warnung**, lokal wie extern. `#/Liste/*` gibt es nicht mehr (**Fehler**). Die Datei wird über
Dateiname oder `$id` gefunden. Danach erscheinen fehlende Dateien/Elemente als **Warnung**, ohne Ordner als Hinweis.
Zusätzlich wird gesammelt, welche Elemente anderer Modelle auf Elemente **dieser** Datei zeigen (Inspector → „Verwendet in anderen Modellen“, Tooltip).
Andere Dateien werden nie verändert; nichts davon wird gespeichert.

## Prüfungen (Reiter „Befunde“)

1. **Schema** gegen die eingebetteten Schemadateien (kompakter Draft-2020-12-Validator aus `common`).
   `tests/validator.test.js` vergleicht ihn an 57 verfälschten Varianten von `test-organigram.json` mit Python `jsonschema`: alle Urteile stimmen überein.
2. **Semantik:** elementId je Liste eindeutig, lokale Verweise auflösbar, externe Verweise (mit Ordner), Zyklen in
   `OrgUnits.parent`, `Posts.reportsTo` und `Roles.hasRoles` (Fehler), Selbstverweise, doppelte Einträge in Verweislisten,
   doppelte Namen, `$id` = Dateiname. Hinweise: unbesetzte Stellen, unbenutzte Rollen.

## Bearbeitungsregeln

- **elementId ändern** zieht alle lokalen Verweise nach (auch in Regeln und Quellen (sourceRefs)).
- **reportsTo** kennt drei Zustände: fehlt, `null` (ausdrücklich niemand), Verweis. Alle drei bleiben erhalten.
- **Verweislisten** (`hasRoles`, `worksIn`, `fillsPosts`, `roles`, `actors`, `elements`): Chips mit ×, darunter
  „+ hinzufügen …“ mit der Auswahl **Modell → Elementtyp → Element** (`FY.picker`). Jede Liste hat ein Suchfeld, das
  beim Tippen einschränkt (Gross-/Kleinschreibung und Akzente egal); Enter übernimmt den ersten Treffer, Esc leert das
  Feld. Zur Wahl stehen dieses Modell und – nach „Ordner wählen …“ – die Modelle im Ordner, jeweils nur mit den
  erlaubten Listen (Rechte → Rollen; Akteure → Org-Einheiten, Stellen, Personen; `worksIn` → Org-Einheiten usw.).
  Ein Schritt mit nur einer Möglichkeit entfällt. Bei `elements` zusätzlich „alle …“ (`…#/Liste`) und
  „ganzes Modell“ (nur Dateiname); Freitext nur noch unter „Verweis von Hand eingeben“ (für Dateien ausserhalb des
  Ordners). Auswahl und Suchtext bleiben je Feld erhalten, so lassen sich mehrere Einträge nacheinander hinzufügen;
  bereits enthaltene sind mit ✓ markiert. Externe Verweise erscheinen als Chip mit Typ, Name und Datei.
  Angeboten werden nur passende Ziele; bei Rollen keine, die einen Zyklus erzeugen würden. Das Entfernen des letzten
  Eintrags lässt `[]` stehen (bei Regeln meldet das Schema dann `minItems`).
- **Löschen:** Unter-Einheiten bzw. unterstellte Stellen rücken eine Ebene hoch, Einträge in Verweislisten werden entfernt,
  sourceRefs-Einträge auf das Element gelöscht. Regeln, die dadurch keine Rolle/keinen Akteur oder kein Element mehr hätten,
  werden mitgelöscht. Die Rückfrage nennt alle Folgen; Rückgängig ist möglich.
- **Regeln** (Rights, Responsibilities) haben laut Schema keine elementId; sie werden über ihre Position identifiziert.
- Unbekannte Eigenschaften werden angezeigt, als Befund gemeldet und unverändert gespeichert.

## Quellen (`sourceRefs`)

`MetaProperties.sourceRefs` (früher `derivations`) bearbeitet der Inspector im Abschnitt „Quellen (sourceRefs)“:
`derivationType` als Auswahl aus dem Schema-enum (`defines`, `restricts`, `explains`, `supplements`), `sourceElement` per
Auswahl – dieses Modell oder, nach dem Einlesen des Ordners, die Sources anderer Modelle (Modell → Source). Dateien mit dem
alten Namen `derivations` werden geladen und unverändert gespeichert, das Schema meldet die Eigenschaft als Fehler;
Menü → „derivations → sourceRefs umbenennen“ (ein Undo-Schritt) behebt das.

## Aufbau

```
showcaseEditors/
├── common/                      gemeinsam mit weiteren Editoren (siehe common/README.md)
└── organisation/
    ├── build.py                 Build → dist/Organisations-Editor.html (nutzt common/build_lib.py)
    ├── dist/Organisations-Editor.html
    ├── tests/validator.test.js  Validator ↔ Python jsonschema
    ├── tests/editor.test.js     Funktionstest im Browser (Playwright)
    └── src/
        ├── index.html           Gerüst; lädt common/* und die Dateien unten
        ├── generated/schemas.js GENERIERT: Schemas + Beispieldatei
        ├── styles/organisation.css
        └── js/
            ├── config.js        Listen, Layout-Masse, Texte, Typbezeichnungen
            ├── model.js         Beziehungen (parent, reportsTo, hasRoles …), wirksame Rollen, Löschen mit Aufräumen
            ├── checks.js        organisationsspezifische Befunde
            ├── layout.js        fünf Bereiche, Organigramm, Barycenter, Kantenführung
            ├── diagram.js       SVG, Symbole, Fokus, Tooltips, Werkzeugleiste
            ├── sidebar.js       linke Spalte
            ├── inspector.js     rechte Spalte
            └── app.js           Start, Menü, Ordner, Tastatur
```

Namensräume: `window.FY` (common), `window.OE` (dieser Editor). Klassische Skripte, keine ES-Module
(die funktionieren in einer per `file://` geöffneten Einzeldatei nicht zuverlässig).

## Build und Test

```bash
python3 build.py                      # Schemas aus ../../metamodel-spec/json-schemas, Beispiel test-organigram.json
python3 build.py --no-font            # ohne eingebettete Schrift (~280 KB kleiner)
node tests/validator.test.js          # braucht python3 mit jsonschema >= 4.18
node tests/editor.test.js             # braucht npm-Paket playwright mit Chromium
```

Nach jeder Schemaänderung `build.py` erneut ausführen.

## Grenzen (bewusst)

- Das Schema kennt **keine Beziehung Stelle ↔ Org-Einheit**. Stellen hängen deshalb nicht an Einheiten; ihre Lage ergibt
  sich nur über Personen (`fillsPosts` + `worksIn`) und Rollen. Eine unbesetzte Stelle ohne Rollen steht ohne Bezug in Reihe 2.
- Bei sehr vielen Stellen/Personen werden die Reihen breit (eine Zeile je Bereich); umgebrochen wird nicht, weil das
  die kurzen Wege zerstören würde.
- Linien Personen → Org-Einheiten kreuzen zwangsläufig die Bereiche 2 und 3 (die Reihenfolge der Bereiche ist vorgegeben);
  sie sind einzeln abschaltbar.
- Keine Umordnung per Drag & Drop im Diagramm.
