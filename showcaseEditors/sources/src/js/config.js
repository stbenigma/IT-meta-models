/*
 * config.js – zentrale Konfiguration des Sources-Editors.
 *
 * Alles, was man ohne Eingriff in die Logik anpassen will, steht hier:
 * Schema-Einstieg, Collections des Modells, Layout-Masse des Diagramms, ID-Präfixe, Texte.
 * Fachliche Regeln (Pflichtfelder, Muster, Status-Werte) kommen NICHT von hier,
 * sondern aus den eingebetteten JSON-Schemas (siehe generated/schemas.js).
 */
window.SE = window.SE || {};

SE.config = {
  appName: 'Sources-Editor',
  brand: 'foryouandyourcustomers',

  /* Einstieg in die Schema-Validierung: $id des Wurzelschemas. */
  rootSchema: 'Sources-schema.json',
  modelType: 'SourceModel',

  /* Collections des Modells. key = Eigenschaft im JSON, refPrefix = lokaler Verweis "#/<key>/<id>". */
  collections: {
    Categories:    { kind: 'cat', label: 'Kategorien',     single: 'Kategorie',    idPrefix: 'CAT-' },
    Organisations: { kind: 'org', label: 'Organisationen', single: 'Organisation', idPrefix: 'ORG-' },
    Sources:       { kind: 'src', label: 'Sources',        single: 'Source',       idPrefix: 'SRC-' }
  },

  /* Reihenfolge der Eigenschaften beim Anlegen neuer Elemente (bestehende behalten ihre Reihenfolge). */
  propertyOrder: ['elementId', 'name', 'version', 'description', 'category', 'parent', 'externalReference',
                  'webpage', 'organisation', 'status', 'tags', 'notes', 'derivations', 'additionalProps'],

  /* Vorschläge für derivationType (Schema erlaubt beliebige Texte). */
  derivationTypes: ['defines', 'restricts', 'explains'],

  /* Bezeichnung der Elementtypen referenzierender Modelle (Schlüssel = Liste im JSON). Unbekannte: Listenname. */
  elementTypes: {
    Entities: 'Entität', Attributes: 'Attribut', Relations: 'Beziehung', Domains: 'Domäne', Categories: 'Kategorie',
    DataObjects: 'Datenobjekt', DataAttributes: 'Datenattribut', Systems: 'System', DataFlows: 'Datenfluss',
    OrgUnits: 'Organisationseinheit', Posts: 'Stelle', Roles: 'Rolle', Persons: 'Person',
    Sources: 'Source', Organisations: 'Organisation', Diagrams: 'Diagramm', keys: 'Schlüssel'
  },

  /* JSON-Ausgabe beim Speichern */
  json: { indent: 2, finalNewline: true },

  /* Diagramm-Layout (Pixel in Weltkoordinaten) */
  layout: {
    leafWidth: 210,           // Breite eines Organisations-/Source-Kästchens ohne Kinder
    leafPadX: 10,
    leafPadY: 8,
    nameLine: 17,             // Zeilenhöhe Name
    metaLine: 15,             // Zeilenhöhe ID/Version
    maxNameLines: 3,
    containerPad: 12,         // Innenabstand von Containern (Kategorie, Element mit Kindern)
    catHeader: 26,            // Kopfzeile einer Kategorie
    gap: 14,                  // Abstand zwischen Geschwistern
    aspectOrg: 10,            // Seitenverhältnis (Breite/Höhe) in Containern des Organisations-Bandes:
                              //   hoch = Organisationen möglichst nebeneinander, Linien kommen von unten frei an
    aspectSrc: 2.6,           // Seitenverhältnis in Containern des Source-Bandes
    aspectUse: 8,             // Seitenverhältnis in Modell-Gruppen des Verwendungs-Bandes
    bandAspect: 4,            // angestrebtes Seitenverhältnis eines Bandes
    bandGap: 120,             // vertikaler Abstand zwischen Organisations- und Source-Band
    bandLabel: 34,            // Höhe der Band-Überschrift
    margin: 40,
    edgeBend: 60,             // Krümmung der Verbindungslinien
    zoomMin: 0.15,
    zoomMax: 3
  },

  fonts: {
    name: '700 13px Mulish, Arial, sans-serif',
    meta: '400 11px Mulish, Arial, sans-serif',
    cat: '800 12px Mulish, Arial, sans-serif'
  },

  /* Fokus: Deckkraft nicht betroffener Elemente */
  dimOpacity: 0.18
};
