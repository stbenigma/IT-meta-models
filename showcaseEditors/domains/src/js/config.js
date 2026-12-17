/*
 * config.js – zentrale Konfiguration des Domains-Editors.
 *
 * Alles, was man ohne Eingriff in die Logik anpassen will, steht hier: Schema-Einstieg, Listen, Layout-Masse,
 * Farben, Texte. Fachliche Regeln (Domänentypen, typspezifische Eigenschaften, Pflichtfelder, Enums, Status-Werte)
 * kommen NICHT von hier, sondern aus den eingebetteten Schemas (generated/schemas.js, Domain-schema.json).
 */
window.DE = window.DE || {};

DE.config = {
  appName: 'Domains-Editor',
  brand: 'foryouandyourcustomers',

  rootSchema: 'InformationModel-schema.json',
  domainSchema: 'Domain-schema.json',
  modelType: 'InformationModel',

  /*
   * Listen des InformationModels. Bearbeitet werden nur Categories und Domains (edit: true). Die übrigen Listen werden
   * nur indexiert, damit Verweise darauf (z. B. Attributes.domain, Entities.category) geprüft und beim Umbenennen
   * nachgezogen werden können; ihr Inhalt wird nie angezeigt oder verändert.
   */
  collections: {
    Categories: { kind: 'cat',  label: 'Kategorien', single: 'Kategorie', idPrefix: 'CAT-', newName: 'Neue Kategorie', edit: true },
    Domains:    { kind: 'dom',  label: 'Domänen',    single: 'Domäne',    idPrefix: 'DOM-', newName: 'Neue Domäne', edit: true },
    Entities:   { kind: 'ext',  label: 'Entitäten',  single: 'Entität',   idPrefix: 'E-' },
    Attributes: { kind: 'ext',  label: 'Attribute',  single: 'Attribut',  idPrefix: 'A-' },
    Relations:  { kind: 'ext',  label: 'Beziehungen', single: 'Beziehung', idPrefix: 'R-' },
    Diagrams:   { kind: 'ext',  label: 'Diagramme',  single: 'Diagramm',  idPrefix: 'D-' }
  },

  /* Reihenfolge der Eigenschaften neuer Elemente bzw. neu eingefügter Eigenschaften (bestehende bleiben, wo sie sind). */
  propertyOrder: ['elementId', 'name', 'technicalName', 'description', 'parent', 'category', 'basedOn', 'domainType',
    'minValue', 'maxValue', 'totalDigits', 'fractDigits', 'roundValue', 'unit', 'floatPrecision',
    'minLength', 'maxLength', 'syntaxRule',
    'minDate', 'maxDate', 'granularity', 'timezone',
    'contentType', 'binaryFileType', 'format', 'schemaRef', 'schemaType', 'key', 'values',
    'examples', 'version', 'status', 'tags', 'notes', 'derivations', 'additionalProps'],

  /* Typ eines neuen Elements (domainType) */
  newDomainType: 'Text',
  /* Pflicht-Eigenschaften ohne Default im Schema: Startwert beim Anlegen bzw. Wechsel des domainType */
  requiredStart: { format: 'JSON' },

  /* Farbe der Kategorien: Schlüssel in additionalProps (wie Informationsmodell-Editor.html) */
  colorProp: 'color',

  /* Farbbalken der Domänen je domainType */
  typeColors: {
    Numeric: '#6C8EBF', Text: '#3ECDBC', Datetime: '#F79724', Boolean: '#8E6CBF', LOV: '#4E9A5B',
    Binary: '#9E9E9E', Group: '#C0504D', UUID: '#1C1B1A', Document: '#B8860B'
  },

  derivationTypes: ['defines', 'restricts', 'explains'],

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
    sectionLabel: 34,        // Höhe einer Bereichsüberschrift („Ohne Kategorie“)
    sectionGap: 56,          // Abstand Kategorien → Domänen ohne Kategorie
    // Domänen-Kästchen
    domW: 176,
    domPadX: 10, domPadY: 8, domLine: 16, domMeta: 14, domMaxLines: 2,
    domCols: 4,              // höchstens so viele Domänen nebeneinander (in einer Kategorie)
    domGapX: 12, domGapY: 12,
    looseCols: 4,            // Domänen ohne Kategorie: mindestens so viele Spalten …
    looseFill: true,         // … und so viele, wie in die Breite der Kategorien passen
    // Kategorie-Kästchen
    catPad: 12, catHead: 34, catGap: 18, catMinW: 200,
    catCols: 3,              // höchstens so viele Unterkategorien nebeneinander
    topCols: 0,              // oberste Ebene: 0 = automatisch (≈ Quadratwurzel der Anzahl, höchstens topMaxCols)
    topMaxCols: 4,
    topGap: 28,
    zoomMin: 0.1,
    zoomMax: 3
  },

  fonts: {
    name: '700 13px Mulish, Arial, sans-serif',
    meta: '400 11px Mulish, Arial, sans-serif',
    cat: '800 13.5px Mulish, Arial, sans-serif'
  },

  /* deutsche, numerische Sortierung nach Namen (alphabetisch, „Dom 2“ vor „Dom 10“) */
  collator: new Intl.Collator('de', { sensitivity: 'base', numeric: true }),

  dimOpacity: 0.14
};
