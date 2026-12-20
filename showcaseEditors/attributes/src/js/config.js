/*
 * config.js – zentrale Konfiguration des Attribute-Editors.
 *
 * Alles, was man ohne Eingriff in die Logik anpassen will, steht hier: Schema-Einstieg, Listen, Layout-Masse,
 * Farben, Texte. Fachliche Regeln (Eigenschaften eines Attributs, Pflichtfelder, Enums, Status-Werte) kommen NICHT
 * von hier, sondern aus den eingebetteten Schemas (generated/schemas.js, InformationModel-schema.json#/$defs/Attribute).
 */
window.AE = window.AE || {};

AE.config = {
  appName: 'Attribute-Editor',
  brand: 'foryouandyourcustomers',

  rootSchema: 'InformationModel-schema.json',
  attributeDef: 'Attribute',          // $defs-Eintrag in rootSchema
  modelType: 'InformationModel',

  /*
   * Listen des InformationModels. Bearbeitet werden Attributes (edit: true). Entities werden angezeigt und nur an
   * einer Stelle verändert: beim Umhängen eines Attributs werden dessen Einträge aus den keys der bisherigen Entität
   * entfernt (nach Bestätigung). Die übrigen Listen werden nur indexiert, damit Verweise darauf geprüft und beim
   * Umbenennen nachgezogen werden können.
   */
  collections: {
    Attributes: { kind: 'att', label: 'Attribute',   single: 'Attribut',  idPrefix: 'A', newName: 'Neues Attribut', edit: true },
    Entities:   { kind: 'ent', label: 'Entitäten',   single: 'Entität',   idPrefix: 'E' },
    Domains:    { kind: 'dom', label: 'Domänen',     single: 'Domäne',    idPrefix: 'DOM-' },
    Categories: { kind: 'cat', label: 'Kategorien',  single: 'Kategorie', idPrefix: 'CAT-' },
    Relations:  { kind: 'rel', label: 'Beziehungen', single: 'Beziehung', idPrefix: 'R' },
    Diagrams:   { kind: 'ext', label: 'Diagramme',   single: 'Diagramm',  idPrefix: 'D' }
  },

  /* Reihenfolge der Eigenschaften neuer Attribute bzw. neu eingefügter Eigenschaften (bestehende bleiben, wo sie sind). */
  propertyOrder: ['elementId', 'name', 'parent', 'shortDescr', 'description', 'domain', 'displaySeq', 'mandatory',
    'descriptive', 'defaultValue', 'calculated', 'historicised', 'translated', 'repeated', 'encrypted', 'examples',
    'version', 'status', 'tags', 'notes', 'sourceRefs', 'additionalProps'],

  /* boolesche Merkmale eines Attributs: Eigenschaft → [Kürzel im Diagramm, Bezeichnung] */
  flags: {
    mandatory:    ['*', 'Pflicht (mandatory)'],
    descriptive:  ['D', 'beschreibend (descriptive)'],
    historicised: ['H', 'historisiert (historicised)'],
    translated:   ['T', 'übersetzt (translated)'],
    repeated:     ['R', 'mehrfach (repeated)'],
    encrypted:    ['V', 'verschlüsselt (encrypted)']
  },

  /* Farbe der Kategorien: Schlüssel in additionalProps (wie Informationsmodell-Editor.html) */
  colorProp: 'color',
  /* Farbbalken der Domäne je domainType (wie Domains-Editor) */
  typeColors: {
    Numeric: '#6C8EBF', Text: '#3ECDBC', Datetime: '#F79724', Boolean: '#8E6CBF', LOV: '#4E9A5B',
    Binary: '#9E9E9E', Group: '#C0504D', UUID: '#1C1B1A', Document: '#B8860B'
  },

  /* Farbbalken der verknüpften Kästchen (Domänen: typeColors) */
  linkColors: { source: '#3ECDBC', other: '#9E9E9E' },

  /* Typbezeichnung von Elementen anderer Modelle (Schlüssel = Liste im JSON) */
  elementTypes: {
    Entities: 'Entität', Attributes: 'Attribut', Relations: 'Beziehung', Domains: 'Domäne', Categories: 'Kategorie',
    DataObjects: 'Datenobjekt', DataAttributes: 'Datenattribut', Systems: 'System', DataFlows: 'Datenfluss',
    OrgUnits: 'Org-Einheit', Posts: 'Stelle', Roles: 'Rolle', Persons: 'Person', Rights: 'Recht', Responsibilities: 'Verantwortlichkeit',
    Sources: 'Source', Organisations: 'Organisation', Diagrams: 'Diagramm', keys: 'Schlüssel'
  },

  json: { indent: 2, finalNewline: true },

  /* Diagramm-Layout (Weltkoordinaten in Pixel) */
  layout: {
    margin: 40,
    // Entitäts-Kästchen mit Attributzeilen
    entW: 300,              // Breite in der Übersicht
    entWFocus: 380,         // Breite der gezeigten Entität
    entHead: 46,            // Kopf: Name + Kategorie
    rowH: 22,               // eine Attributzeile
    rowPadX: 10,
    subHead: 24,            // Zwischenkopf „geerbt von …“, „Schlüssel“
    boxPadB: 8,
    maxRowsOverview: 14,    // Übersicht: höchstens so viele Zeilen je Entität, dann „… n weitere“
    // Übersicht (keine Entität gewählt): Raster
    cols: 0,                // 0 = automatisch (≈ Quadratwurzel der Anzahl, höchstens maxCols)
    maxCols: 5,
    gapX: 28, gapY: 28,
    // Nachbarn der gezeigten Entität (über Relations)
    nbW: 190, nbH: 48, nbGapY: 22,
    nbDist: 170,            // waagrechter Abstand gezeigte Entität ↔ Nachbarspalte
    supDist: 90,            // senkrechter Abstand zu Ober-/Untertypen (inherits)
    // verknüpfte Domäne/Sources des gewählten Attributs (links.js), rechts neben dem Diagramm
    lnkW: 230, lnkH: 48, lnkGapY: 16,
    lnkDist: 150,           // Abstand gezeigte Entität ↔ Spalte, wenn rechts keine Nachbarn stehen
    lnkGapNb: 90,           // Abstand rechte Nachbarspalte ↔ Spalte
    lnkDist2: 110,          // Abstand Spalte 1 (Domäne, Sources des Attributs) ↔ Spalte 2 (Sources der Domäne)
    zoomMin: 0.1,
    zoomMax: 3
  },

  fonts: {
    ent: '800 14px Mulish, Arial, sans-serif',
    row: '600 12.5px Mulish, Arial, sans-serif',
    meta: '400 11px Mulish, Arial, sans-serif',
    nb: '700 13px Mulish, Arial, sans-serif'
  },

  /* deutsche, numerische Sortierung nach Namen */
  collator: new Intl.Collator('de', { sensitivity: 'base', numeric: true }),

  dimOpacity: 0.18
};
