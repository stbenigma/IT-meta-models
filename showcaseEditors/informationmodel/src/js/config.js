/*
 * config.js – zentrale Konfiguration des Informationsmodell-Editors.
 *
 * Alles, was man ohne Eingriff in die Logik anpassen will, steht hier: Schema-Einstieg, Listen, Masse des
 * Diagramms, Farben, Texte der Leserichtungen, Prüfregeln. Fachliche Regeln (Eigenschaften, Pflichtfelder, Enums)
 * kommen aus den eingebetteten Schemas (generated/schemas.js, InformationModel-schema.json, Diagram-schema.json).
 */
window.IM = window.IM || {};

IM.config = {
  appName: 'Informationsmodell-Editor',
  brand: 'foryouandyourcustomers',

  rootSchema: 'InformationModel-schema.json',
  modelType: 'InformationModel',

  /* Listen des InformationModels (Reihenfolge = Reihenfolge im Index). */
  collections: {
    Entities:   { kind: 'ent', label: 'Entitäten',   single: 'Entität',   idPrefix: 'E', newName: 'Neue Entität' },
    Attributes: { kind: 'att', label: 'Attribute',   single: 'Attribut',  idPrefix: 'A', newName: 'Neues Attribut' },
    Relations:  { kind: 'rel', label: 'Beziehungen', single: 'Beziehung', idPrefix: 'R' },
    Categories: { kind: 'cat', label: 'Kategorien',  single: 'Kategorie', idPrefix: 'CAT-', newName: 'Neue Kategorie' },
    Domains:    { kind: 'dom', label: 'Domänen',     single: 'Domäne',    idPrefix: 'DOM-' },
    Diagrams:   { kind: 'dia', label: 'Diagramme',   single: 'Diagramm',  idPrefix: 'D', newName: 'Neues Diagramm' }
  },

  /* Reihenfolge der Eigenschaften neuer Elemente bzw. neu eingefügter Eigenschaften (bestehende bleiben, wo sie sind). */
  propertyOrder: ['$schema', '$id', 'elementId', 'name', 'modelType', 'diagramType', 'categoryType', 'parent', 'category', 'shortDescr',
    'description', 'synonyms', 'domain', 'displaySeq', 'mandatory', 'descriptive', 'defaultValue', 'calculated', 'historicised',
    'translated', 'repeated', 'encrypted', 'fwd', 'bwd', 'examples', 'keys', 'scope', 'view', 'nodeTypeDefault', 'nodes', 'edges',
    'version', 'status', 'tags', 'notes', 'sourceRefs', 'additionalProps',
    'Categories', 'Entities', 'Attributes', 'Relations', 'Domains', 'Diagrams'],

  /* Reihenfolge der Eigenschaften in Diagramm-Knoten, -Kanten und Beziehungsenden */
  nodeOrder: ['elementRef', 'nodeType', 'position', 'size', 'setSize', 'collapsed'],
  edgeOrder: ['elementRef', 'startPoint', 'endPoint', 'route'],
  attachOrder: ['anchor', 'lineEndType', 'lineType', 'labelPos'],
  endOrder: ['entity', 'assocText', 'cardinality', 'mandatory', 'inherits', 'arcNumber', 'inboxArc', 'historicised'],

  /* boolesche Merkmale eines Attributs: Eigenschaft → [Kürzel, Bezeichnung] */
  flags: {
    mandatory:    ['*', 'Pflicht'],
    descriptive:  ['D', 'beschreibend'],
    historicised: ['H', 'historisiert'],
    translated:   ['T', 'übersetzt'],
    repeated:     ['R', 'mehrfach'],
    encrypted:    ['V', 'verschlüsselt']
  },

  /* Leserichtung: Quantor aus (dieses Ende Pflicht?, anderes Ende „M“?) */
  quants: {
    '1':  'genau ein(e)',
    '1n': 'ein(e) oder mehrere',
    '01': 'kein(e) oder ein(e)',
    '0n': 'kein(e), ein(e) oder mehrere'
  },
  /* Vorgaben für eine neue Beziehung bzw. einen neuen Subtyp */
  newRelation: { fwd: { cardinality: 'M', mandatory: false }, bwd: { cardinality: '1', mandatory: true } },
  subtypeTexts: { sub: 'ist ein(e)', sup: 'kann sein' },
  /* Aus den Beziehungen abgeleitete Angaben an der Entität (r.kind); Texte gemeinsam für alle Editoren */
  inheritLabels: FY.inherit.LABELS,

  /* Schwache Verben (Whitepaper: beschreiben keinen präzisen Zustand) → Warnung */
  weakVerbs: ['hat', 'haben', 'ist', 'sind', 'gehört', 'gehört zu', 'gehören zu', 'verbunden mit', 'verknüpft mit', 'zugeordnet', 'zugeordnet zu',
    'bezieht sich auf', 'in beziehung mit', 'has', 'have', 'is', 'are', 'belongs to', 'belong to', 'linked to', 'linked with', 'associated to',
    'associated with', 'connected to', 'connected with', 'related to', 'relates to', 'assigned to'],
  /* „Egomaniac“: mehr Beziehungen bzw. Attribute als das gilt als Warnung */
  egoMaxRels: 10,
  egoMaxAttrs: 30,

  /* Farbe der Kategorien: Schlüssel in additionalProps */
  colorProp: 'color',
  /* Quittierte Befunde: Schlüssel in den additionalProps des Modells */
  acceptedProp: 'acceptedFindings',

  /* Typbezeichnung von Elementen anderer Modelle (Schlüssel = Liste im JSON) */
  elementTypes: {
    Entities: 'Entität', Attributes: 'Attribut', Relations: 'Beziehung', Domains: 'Domäne', Categories: 'Kategorie',
    DataObjects: 'Datenobjekt', DataAttributes: 'Datenattribut', Systems: 'System', DataFlows: 'Datenfluss',
    OrgUnits: 'Org-Einheit', Posts: 'Stelle', Roles: 'Rolle', Persons: 'Person', Rights: 'Recht', Responsibilities: 'Verantwortlichkeit',
    Sources: 'Source', Organisations: 'Organisation', Diagrams: 'Diagramm', keys: 'Schlüssel'
  },

  json: { indent: 2, finalNewline: true },

  /* Diagramm (Weltkoordinaten in Pixel). Grössen werden wie im bisherigen Editor über Zeichenbreiten geschätzt,
     damit die gespeicherten size-Werte nicht von der Schrift des Browsers abhängen. */
  diagram: {
    nodeType: 'rounded rectangle',
    diagramType: 'Information model',
    rx: 6,                 // Eckenradius der Kästen
    headH: 36, attrH: 19, exH: 18,
    minW: 170, maxW: 320,
    chName: 8.3, chText: 6.7, chSmall: 6,
    nestPad: 14, nestGap: 14, nestTop: 10, nestCols: 3, toggleW: 26,
    keepMargin: 60,        // so weit ausserhalb des Supertyps darf ein Subtyp abgelegt werden und bleibt drin
    ownMargin: 14,         // Linienende nahe am eigenen Kasten: Andockpunkt verschieben
    snapPx: 24,            // … nahe an einer anderen Entität (Bildschirmpixel): dorthin umhängen
    stub: 20, routeMargin: 12, bendCost: 40,
    fan: 26,               // seitlicher Abstand paralleler Beziehungen
    arcDist: 30,           // Abstand des Bogens vom Kasten
    gridGapX: 80, gridGapY: 70, gridCols: 4,   // Platz für Entitäten ohne Knoten (scope all)
    zoomMin: 0.1, zoomMax: 3,
    dim: 0.18,
    colors: { ink: '#252422', teal: '#3ECDBC', orange: '#F79724', yellow: '#FCCB30', line: '#E7E7E6' }
  },

  /* Ansicht: welche Attribute in den Kästen (Diagram-schema.json#/$defs/View) */
  viewModes: [['none', 'keine'], ['mandatory', 'Pflicht + Schlüssel'], ['descriptive', 'beschreibend + Schlüssel'], ['all', 'alle']],

  fonts: {
    name: '700 14px Mulish, Arial, sans-serif',
    attr: '400 12px Mulish, Arial, sans-serif'
  },

  /* deutsche, numerische Sortierung nach Namen */
  collator: new Intl.Collator('de', { sensitivity: 'base', numeric: true })
};
