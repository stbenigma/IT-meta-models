/*
 * config.js – zentrale Konfiguration des System-Landscape-Editors.
 *
 * Alles, was man ohne Eingriff in die Logik anpassen will: Schema-Einstieg, Listen, Darstellung der Systemtypen
 * (Form, Linienart, Eckmarkierung) und der Beziehungen, Masse des Diagramms, Texte.
 * Fachliche Regeln (Eigenschaften, Pflichtfelder, Aufzählungen) kommen aus den eingebetteten Schemas; neue
 * Eigenschaften im Schema erscheinen nach build.py ohne Änderung hier im Formular (schemafields.js).
 */
window.SL = window.SL || {};

SL.config = {
  appName: 'System-Landscape-Editor',
  brand: 'foryouandyourcustomers',

  rootSchema: 'SystemLandscape-schema.json',
  modelType: 'SystemModel',

  /* Listen des SystemModels (Reihenfolge = Reihenfolge im Index). */
  collections: {
    Categories: { kind: 'cat', label: 'Kategorien',  single: 'Kategorie',  idPrefix: 'CAT-', newName: 'Neue Kategorie' },
    Systems:    { kind: 'sys', label: 'Systeme',     single: 'System',     idPrefix: 'SYS-', newName: 'Neues System' },
    DataFlows:  { kind: 'flow', label: 'Datenflüsse', single: 'Datenfluss', idPrefix: 'DF-', newName: 'Neuer Datenfluss' },
    Diagrams:   { kind: 'dia', label: 'Diagramme',   single: 'Diagramm',   idPrefix: 'DIA-', newName: 'Neues Diagramm' }
  },

  /* Reihenfolge neuer bzw. neu eingefügter Eigenschaften (bestehende bleiben, wo sie sind). */
  propertyOrder: ['$id', '$schema', 'modelType', 'elementId', 'name', 'description', 'diagramType', 'categoryType', 'systemType', 'platformType', 'parent',
    'category', 'environment', 'variantOf', 'protocol', 'isVirtual', 'operatingSystem', 'IPaddress', 'URL', 'location', 'from', 'to',
    'bidirectional', 'dataelements', 'transformations', 'bwdtransformations', 'systemRelations', 'implements',
    'scope', 'view', 'nodeTypeDefault', 'nodes', 'edges', 'version', 'status', 'tags', 'notes', 'sourceRefs', 'additionalProps',
    'Categories', 'Systems', 'DataFlows', 'Diagrams'],
  nodeOrder: ['elementRef', 'position', 'nodeType', 'size', 'setSize', 'collapsed'],
  edgeOrder: ['elementRef', 'startPoint', 'endPoint', 'route'],
  attachOrder: ['anchor', 'lineEndType', 'lineType', 'labelPos'],
  relationOrder: ['elementId', 'relationType', 'to', 'description', 'notes', 'additionalProps'],
  implementsOrder: ['data', 'dataRole', 'authoritative'],

  /*
   * Systemtypen: Form (shapes.js), Linienart, Eckmarkierung (Icon gleichen Namens), Diagram.nodeType für neue Knoten.
   *   parents   Systemtypen, in deren Kasten ein System dieses Typs liegen darf (parent)
   *   needsParent  parent ist laut Schema Pflicht (Module, Interface)
   *   layer     Reihenfolge in der automatischen Anordnung (0 = oben)
   *   meta      Eigenschaften, die als zweite Zeile im Kasten stehen
   */
  types: {
    ApplicationGroup: { label: 'ApplicationGroup', plural: 'Applikationsgruppen', hint: 'Doppelrahmen',        shape: 'double', dash: null, sw: 1,   nodeType: 'rectangle', parents: [], layer: 0, meta: ['environment', 'version'] },
    Application:      { label: 'Application',      plural: 'Applikationen',       hint: 'Rechteck, durchgezogen', shape: 'rect', dash: null, sw: 1.3, nodeType: 'rectangle', parents: ['ApplicationGroup', 'Application', 'Module'], layer: 0, meta: ['environment', 'version'] },
    Module:           { label: 'Module',           plural: 'Module',              hint: 'Rechteck, gestrichelt', shape: 'rect', dash: '6 3', sw: 1.1, nodeType: 'rectangle', parents: ['Application', 'Module', 'ApplicationGroup'], needsParent: true, layer: 0, meta: ['environment', 'version'] },
    Interface:        { label: 'Interface',        plural: 'Schnittstellen',      hint: 'Sechseck',            shape: 'hexagon', dash: null, sw: 1.1, nodeType: 'hexagon', parents: ['Application', 'Module', 'ApplicationGroup', 'Platform', 'Host', 'Datastore'], needsParent: true, layer: 1, meta: ['protocol', 'environment'] },
    Datastore:        { label: 'Datastore',        plural: 'Datenspeicher',       hint: 'Zylinder',            shape: 'cylinder', dash: null, sw: 1.1, nodeType: 'cylinder', parents: [], layer: 2, meta: ['environment', 'version'] },
    Platform:         { label: 'Platform',         plural: 'Plattformen',         hint: 'Abgeschrägte Ecken, Punkt-Strich', shape: 'chamfer', dash: '9 3 2 3', sw: 1.3, nodeType: 'rectangle', parents: [], layer: 3, meta: ['platformType', 'environment', 'version'] },
    Host:             { label: 'Host',             plural: 'Hosts',               hint: 'Quader',              shape: 'cube', dash: null, sw: 1.1, nodeType: 'cube', parents: [], layer: 4, meta: ['operatingSystem', 'environment'] }
  },
  /* Typ, den das Schema kennt, der hier aber (noch) nicht eingetragen ist */
  typeFallback: { hint: 'Rechteck, gepunktet', shape: 'rect', dash: '2 3', sw: 1.3, nodeType: 'rectangle', parents: [], layer: 2, meta: ['environment', 'version'] },
  categoryNodeType: 'rounded rectangle',

  /* Verbindungslinien: key → Beschriftung, Farbe, Strichart, Linienende (shapes.js), beim Start eingeblendet? */
  lines: {
    flow:     { label: 'Datenfluss',  text: '→',             color: '#252422', dash: null,  end: 'filled', on: true },
    runsOn:   { label: 'läuft auf',   text: 'läuft auf',     color: '#4F6F96', dash: '7 4', end: 'line',   on: false },
    uses:     { label: 'nutzt',       text: 'nutzt',         color: '#7A5C99', dash: '2 4', end: 'line',   on: false },
    replaces: { label: 'ersetzt',     text: 'ersetzt',       color: '#A8501B', dash: '10 4', end: 'hollow', on: false },
    variant:  { label: 'Variante von', text: 'Variante von', color: '#8A8A86', dash: '3 3', end: 'diamond', on: false }
  },
  lineFallback: { color: '#4F6F96', dash: '4 4', end: 'line', on: false },

  /* variantOf: diese Eigenschaften werden nie geerbt (Text im Schema) */
  neverInherited: ['elementId', 'name', 'environment', 'variantOf', 'IPaddress', 'URL', 'systemRelations'],

  /* Farbe der Kategorien: Schlüssel in additionalProps */
  colorProp: 'color',

  /* Typbezeichnung von Elementen anderer Modelle (Schlüssel = Liste im JSON) */
  elementTypes: {
    Entities: 'Entität', Attributes: 'Attribut', Relations: 'Beziehung', Domains: 'Domäne', Categories: 'Kategorie',
    DataObjects: 'Datenobjekt', DataAttributes: 'Datenattribut', Systems: 'System', DataFlows: 'Datenfluss',
    OrgUnits: 'Org-Einheit', Posts: 'Stelle', Roles: 'Rolle', Persons: 'Person', Rights: 'Recht', Responsibilities: 'Verantwortlichkeit',
    Sources: 'Source', Organisations: 'Organisation', Diagrams: 'Diagramm'
  },
  /* Listen, auf die implements.data und dataelements zeigen dürfen (Muster im Schema) */
  dataColls: ['DataObjects', 'DataAttributes', 'Entities', 'Attributes', 'Relations', 'Categories'],

  /* Beschriftung von Feldern; ohne Eintrag erscheint der Name aus dem Schema */
  fieldLabels: { environment: 'Umgebung (environment)', platformType: 'Plattform-Art (platformType)', protocol: 'Protokoll', URL: 'URL', isVirtual: 'Virtuell',
    operatingSystem: 'Betriebssystem', IPaddress: 'IP-Adresse', location: 'Standort (location)' },

  json: { indent: 2, finalNewline: true },

  /* Diagramm (Weltkoordinaten in Pixel) */
  diagram: {
    diagramType: 'System landscape model',
    leafW: 180, leafH: 60, lineH: 15,      // Kasten ohne Inhalt; je weitere Namenszeile + lineH
    catHead: 30, sysHead: 30, metaH: 14,   // Kopf eines Kastens mit Inhalt
    catRx: 12,                             // Eckenradius der Kategorien
    maxHeadW: 420,
    pad: 14, gap: 24, rootGap: 44,         // Innenabstand, Abstand der Kästen (innen / oberste Ebene)
    aspect: 1.7,                           // angestrebtes Seitenverhältnis der automatischen Anordnung
    toggleW: 24,
    keepMargin: 40,                        // so weit ausserhalb seines Kastens darf ein Element abgelegt werden und bleibt drin
    ownMargin: 14, snapPx: 24,
    stub: 18, routeMargin: 10, bendCost: 40, arcDist: 30,
    fan: 14,                               // seitlicher Abstand paralleler Linien
    maxAutoLabels: 40,                     // mehr sichtbare Linien: Namen nur bei Auswahl/Überfahren
    zoomMin: 0.05, zoomMax: 3,
    dim: 0.18,
    colors: { ink: '#252422', teal: '#3ECDBC', orange: '#F79724', yellow: '#FCCB30', line: '#E7E7E6', cat: '#B9B9B6' }
  },

  fonts: {
    name: '700 13px Mulish, Arial, sans-serif',
    cat: '800 13px Mulish, Arial, sans-serif',
    meta: '400 10.5px Mulish, Arial, sans-serif',
    label: '400 11px Mulish, Arial, sans-serif'
  },

  /* deutsche, numerische Sortierung nach Namen */
  collator: new Intl.Collator('de', { sensitivity: 'base', numeric: true })
};
