/*
 * config.js – zentrale Konfiguration des Organisations-Editors.
 *
 * Alles, was man ohne Eingriff in die Logik anpassen will, steht hier: Schema-Einstieg, Listen des Modells,
 * Layout-Masse, Farben der Linien, Texte. Fachliche Regeln (Pflichtfelder, Muster, Status-Werte, erlaubte
 * Buchstaben für access/RACI) kommen NICHT von hier, sondern aus den eingebetteten Schemas (generated/schemas.js).
 */
window.OE = window.OE || {};

OE.config = {
  appName: 'Organisations-Editor',
  brand: 'foryouandyourcustomers',

  rootSchema: 'Organisation-schema.json',
  modelType: 'OrganisationModel',

  /* Listen des Modells. key = Eigenschaft im JSON; noId = Einträge ohne elementId (Regeln). */
  collections: {
    OrgUnits:         { kind: 'ou',     label: 'Org-Einheiten',      single: 'Org-Einheit',   idPrefix: 'OU-',   newName: 'Neue Org-Einheit' },
    Posts:            { kind: 'post',   label: 'Stellen',            single: 'Stelle',        idPrefix: 'POST-', newName: 'Neue Stelle' },
    Roles:            { kind: 'role',   label: 'Rollen',             single: 'Rolle',         idPrefix: 'ROLE-', newName: 'Neue Rolle' },
    Persons:          { kind: 'person', label: 'Personen',           single: 'Person',        idPrefix: 'P-',    newName: 'Neue Person' },
    Rights:           { kind: 'right',  label: 'Rechte',             single: 'Recht',         noId: true },
    Responsibilities: { kind: 'resp',   label: 'Verantwortlichkeiten', single: 'Verantwortlichkeit', noId: true }
  },

  /* Reihenfolge der Eigenschaften neuer Elemente (bestehende behalten ihre Reihenfolge). */
  propertyOrder: ['elementId', 'name', 'firstName', 'alias', 'description', 'parent', 'eMail', 'phone', 'reportsTo',
    'worksIn', 'fillsPosts', 'hasRoles', 'roles', 'actors', 'elements', 'access', 'responsibilities',
    'version', 'status', 'tags', 'notes', 'sourceRefs', 'additionalProps'],

  /* Bedeutung der Buchstaben (Beschriftung; erlaubte Werte stehen im Schema) */
  accessText: { c: 'create', r: 'read', u: 'update', d: 'delete', a: 'admin', e: 'execute' },
  raciText: { R: 'Responsible', A: 'Accountable', C: 'Consulted', I: 'Informed', V: 'Verifier', S: 'Supporter' },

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
    // Quellen-Spalte rechts neben dem Block (oben), Rechte darunter
    srcW: 210, srcPad: 8, srcHead: 16, srcLine: 14, srcMaxLines: 2, srcGap: 12, srcColGap: 40,
    bandLabel: 30,          // Höhe der Bereichsüberschrift
    bandGap: 56,            // Abstand zwischen Bereichen
    treeRowGap: 34,         // vertikaler Abstand der Stufen in Stellen-/Rollen-Hierarchien
    // Bereich 1: Org-Einheiten
    ouW: 190,               // Breite eines Kästchens
    ouPadX: 10, ouPadY: 7, ouLine: 16, ouMeta: 14, ouMaxLines: 2,
    ouLevelGap: 44,         // Abstand Stufe 1 → Stufe 2 (Platz für Verbindungslinien)
    ouColGap: 22,           // Abstand der Spalten auf Stufe 2
    ouIndent: 26,           // Einzug ab Stufe 3 (vertikale Linie links, kurze Querstriche)
    ouRowGap: 10,           // vertikaler Abstand ab Stufe 3
    ouTreeGap: 60,          // Abstand zwischen mehreren Wurzeln
    // Bereiche 2–4: Symbole
    iconCell: 136,          // Mindestabstand der Mittelpunkte
    iconW: 120,             // Breite für den Text
    iconH: 46,              // Höhe des Symbols
    iconLabelLine: 14, iconMaxLines: 2,
    // Regel-Karten: Raster links (Verantwortlichkeiten) und rechts (Rechte) neben dem Block
    ruleW: 220, ruleSideGap: 90, ruleSubLabel: 26, iconSide: 24, rulePad: 8, ruleHead: 20, ruleLine: 15, ruleMaxLines: 5, ruleGap: 18,
    zoomMin: 0.1,
    zoomMax: 3
  },

  fonts: {
    name: '700 13px Mulish, Arial, sans-serif',
    meta: '400 11px Mulish, Arial, sans-serif',
    icon: '700 12px Mulish, Arial, sans-serif',
    rule: '400 11.5px Mulish, Arial, sans-serif',
    ruleAll: '800 11.5px Mulish, Arial, sans-serif'   // Verweis auf eine ganze Liste („alle Sources“)
  },

  dimOpacity: 0.14
};
