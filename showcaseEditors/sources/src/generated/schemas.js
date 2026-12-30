/* GENERIERT von build.py – nicht von Hand ändern. */
window.SE = window.SE || {};
SE.build = {
 "date": "2026-12-30T14:07:05",
 "schemas": {
  "Sources-schema.json": "0.9",
  "GeneralStructures-schema.json": "0.9",
  "Category-schema.json": "0.9"
 }
};
SE.schemas = {
 "Sources-schema.json": {
  "$id": "Sources-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "version": "0.9",
  "type": "object",
  "description": "List of external Sources, relevant for this environment.",
  "allOf": [
   {
    "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
   },
   {
    "type": "object",
    "properties": {
     "modelType": {
      "allOf": [
       {
        "$ref": "GeneralStructures-schema.json#/$defs/ModelType"
       },
       {
        "const": "SourceModel"
       }
      ]
     },
     "Categories": {
      "description": "Cagegories to group sources",
      "type": "array",
      "items": {
       "$ref": "Category-schema.json",
       "properties": {
        "sourceRefs": false
       }
      }
     },
     "Sources": {
      "description": "List of external documentation elements, relevant for our environment ",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Source"
      }
     },
     "Organisations": {
      "description": "List of external organsiations providing standards, laws, etc.",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Organisation"
      }
     },
     "sourceRefs": false
    },
    "required": [
     "Sources",
     "modelType"
    ]
   }
  ],
  "unevaluatedProperties": false,
  "examples": [
   "SAP-systems",
   "Accounting",
   "external databases"
  ],
  "$defs": {
   "Source": {
    "description": "external Source, relevant for this environment.",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "externalReference": {
        "description": "uri (link to any kind of storage) identifying the source document, webpage...",
        "$ref": "GeneralStructures-schema.json#/$defs/URI"
       },
       "category": {
        "description": "elementId of a category this source is grouped in",
        "$ref": "Category-schema.json#/$defs/CategoryRef"
       },
       "organisation": {
        "description": "elementId of the organisation, responsible for this source",
        "$ref": "#/$defs/OrganisationRef"
       },
       "parent": {
        "description": "elementId of a parent source, e.g. for chapters",
        "$ref": "#/$defs/SourceRef"
       },
       "sourceRefs": false
      },
      "not": {
       "required": [
        "category",
        "parent"
       ]
      }
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     "ISO-4681",
     "CH-ZGB-P113",
     "Company UIX guidelines"
    ]
   },
   "Organisation": {
    "description": "external organisation, relevant for this environment.",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "webpage": {
        "description": "uri (link to electronical entry point for organisation) ",
        "$ref": "GeneralStructures-schema.json#/$defs/URI"
       },
       "category": {
        "description": "elementId of a category this organisation is grouped in",
        "$ref": "Category-schema.json#/$defs/CategoryRef"
       },
       "parent": {
        "description": "elementId of a parent organisation",
        "$ref": "#/$defs/OrganisationRef"
       },
       "sourceRefs": false
      },
      "not": {
       "required": [
        "category",
        "parent"
       ]
      }
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     "ISO",
     "Swiss Customs",
     "GS1"
    ]
   },
   "SourceRef": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "pattern": "^.*#/Sources/.*$"
     }
    ]
   },
   "OrganisationRef": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "pattern": "^.*#/Organisations/.*$"
     }
    ]
   }
  }
 },
 "GeneralStructures-schema.json": {
  "$id": "GeneralStructures-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "description": "General (meta) information elements. Used in several or all models",
  "version": "0.9",
  "$defs": {
   "ModelType": {
    "description": "Type of the model in one json-file",
    "type": "string",
    "enum": [
     "InformationModel",
     "DataModel",
     "SystemModel",
     "OrganisationModel",
     "SourceModel",
     "ArtefactModel"
    ]
   },
   "WeekMetaProperties": {
    "type": "object",
    "description": "Properties used many of the objects \n\nalways allow $-properties like $id, $version ",
    "patternProperties": {
     "^\\$": {
      "type": "string"
     }
    },
    "properties": {
     "elementId": {
      "description": "unique ID of the element for reference purposes",
      "type": "string",
      "pattern": "^[^\\s/#~](?:[^/#~]*[^\\s/#~])?$"
     },
     "name": {
      "description": "Name of the element for human references, uuniquenes must be stated in the object using this properties",
      "type": "string",
      "minLength": 1
     },
     "description": {
      "description": "text describing the element, its purpose, its audience",
      "type": "string"
     },
     "tags": {
      "description": "list of markers for this element",
      "$ref": "GeneralStructures-schema.json#/$defs/Tags"
     },
     "notes": {
      "description": "list of additional remarks for this element to be displayed on diagrams",
      "$ref": "GeneralStructures-schema.json#/$defs/Notes"
     },
     "version": {
      "type": "string"
     },
     "status": {
      "type": "string",
      "enum": [
       "working",
       "commited",
       "accepted",
       "published"
      ]
     },
     "sourceRefs": {
      "type": "array",
      "description": "List of semantic links to sources, explaining, defining, restricting this element. Not allowed on the elements of a source model (SourceModel).",
      "items": {
       "$ref": "#/$defs/SourceRef"
      }
     },
     "additionalProps": {
      "description": "additional properties (aka user defined properties udp) are  any properties of an this element  added by the current modeller. They serve as an extension to the predfefined element properties.",
      "$ref": "GeneralStructures-schema.json#/$defs/AdditionalProperties"
     }
    }
   },
   "MetaProperties": {
    "allOf": [
     {
      "$ref": "#/$defs/WeekMetaProperties"
     },
     {
      "properties": {
       "elementId": {
        "minLength": 1
       },
       "name": {
        "minLength": 1
       }
      },
      "required": [
       "elementId",
       "name"
      ]
     }
    ]
   },
   "SourceRef": {
    "type": "object",
    "description": "Links one element of any model to another in semantic terms. The source provides information for a more complete understanding of the meaning or purpose of the target.\n\nThis is model information. It concerns information for understanding elements, not data values carried by the elements . (See the Transformations for other mappings).\n\nSince derivation is part of the meta model, it is possible between all model elements.",
    "properties": {
     "derivationType": {
      "description": "Kind of information the source provides for the target",
      "type": "string",
      "enum": [
       "defines",
       "restricts",
       "explains",
       "supplements"
      ],
      "examples": [
       "defines",
       "restricts"
      ]
     },
     "sourceElement": {
      "description": "ID of any kind of source element",
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference",
      "examples": [
       "#/Entities/ENTI01",
       "sources.json#/Sources/ISO-LANG"
      ]
     },
     "additionalProps": {
      "description": "additional properties (aka user defined properties udp) are  any properties of an this element  added by the current modeller. They serve as an extension to the predfefined element properties.",
      "$ref": "GeneralStructures-schema.json#/$defs/AdditionalProperties"
     }
    },
    "required": [
     "sourceElement"
    ],
    "unevaluatedProperties": false
   },
   "AdditionalProperties": {
    "description": "additional properties (aka user defined properties udp) are any properties of an element added by the current modeller. They serve as an extension to the predfefined element properties.",
    "type": "array",
    "items": {
     "type": "object",
     "additionalProperties": {
      "type": [
       "integer",
       "string",
       "number",
       "array",
       "object",
       "boolean",
       "null"
      ]
     },
     "examples": [
      {
       "businessrule-id": 1134,
       "status": "over",
       "sources": [
        "a",
        "b",
        "c"
       ]
      },
      {
       "release-level": "published"
      },
      {
       "author": "Jon Doe"
      }
     ]
    }
   },
   "Examples": {
    "description": "List of examplevalues for this entity, attribute, domain or relationship",
    "type": "array",
    "items": {
     "type": [
      "array",
      "object",
      "integer",
      "string",
      "number",
      "boolean"
     ]
    }
   },
   "Tags": {
    "description": "List of markers (tags) characterizing an element for speical filtering, sorting, grouping",
    "type": "array",
    "items": {
     "type": "string"
    }
   },
   "Notes": {
    "description": "list of remarks to be added to an element and to be displayed on diagrams.\nThis remarks address ideas, project-, process-, toDo-issues. Ideally they vanish once the model is released.",
    "type": "array",
    "items": {
     "type": "string"
    },
    "examples": [
     "To be verified!",
     "examples missing",
     "crosscheck with element A00114"
    ]
   },
   "ColorCode": {
    "description": "Hexcode representing a color rgb-code",
    "type": [
     "string"
    ],
    "pattern": "^[A-Fa-f0-9]{6}$",
    "examples": [
     "FA3350"
    ]
   },
   "Size": {
    "type": "object",
    "description": "width and height of a area, the unit depends on the usage of the size\nif area is not rectangual, size of enveloping rectangual",
    "properties": {
     "width": {
      "type": "number"
     },
     "height": {
      "type": "number"
     }
    },
    "additionalProperties": false
   },
   "Position": {
    "type": "object",
    "description": "x and y position of the top left point of an element, the unit depends on the usage of the position ",
    "properties": {
     "x": {
      "type": "integer"
     },
     "y": {
      "type": "integer"
     }
    },
    "additionalProperties": false
   },
   "ModelReference": {
    "description": "ID of a model format: [<filename>|<url>]",
    "type": "string",
    "pattern": "^[^#]+$"
   },
   "IdReference": {
    "description": "ID of the element in an other model (other file)  format: [<filename>|<url>]#/<objectype>/<id>",
    "type": "string",
    "pattern": "^[^#]*(?:#(?:/(?:[^/~]|~[01])+)*)?$"
   },
   "TechnicalName": {
    "description": "Name in a restricted to be used in the target data definition language",
    "type": "string",
    "pattern": "^[a-zA-Z_$][a-zA-Z0-9_$]*$"
   },
   "URI": {
    "description": "A string in accordance with RFC 3986 (or RFC 8089 for files) that identifies a resource worldwide",
    "type": "string",
    "anyOf": [
     {
      "pattern": "^https?://[A-Za-z0-9.-]+(:[0-9]+)?(/[^\\s]*)?$"
     },
     {
      "pattern": "^urn:[a-zA-Z][a-zA-Z0-9-]{0,30}:[^\\s?#\"<>%\\\\^`{|}]+$"
     },
     {
      "pattern": "^file://(?:localhost|/[A-Za-z]:)?/[^\\s?#\"<>]+$"
     }
    ]
   }
  }
 },
 "Category-schema.json": {
  "$id": "Category-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "version": "0.9",
  "type": "object",
  "description": "Categories, grouping elements of one type (see categoryType) or other categories of the same type, for better overview and understanding of the whole picture",
  "allOf": [
   {
    "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
   },
   {
    "type": "object",
    "properties": {
     "categoryType": {
      "description": "Type of the elements this category may contain: only elements of this type may refer to the category (property 'category').\n\n**Entity**: entities of an information model\n\n**Domain**: domains (value ranges) of an information or data model\n\n**DataObject**: data objects of a data model\n\n**Source**: sources of a source model\n\n**Organisation**: organisations of a source model\n\n**System**: systems of a system landscape (applications, modules, platforms, hosts), also the from/to of dataflows\n\nA subcategory (parent) has the same categoryType as its parent. Category names are unique per categoryType and parent.",
      "type": "string",
      "enum": [
       "Entity",
       "Domain",
       "DataObject",
       "Source",
       "Organisation",
       "System"
      ]
     },
     "parent": {
      "description": "elementId of the category that this category belongs to (same categoryType)",
      "$ref": "#/$defs/CategoryRef"
     }
    },
    "required": [
     "categoryType"
    ]
   }
  ],
  "unevaluatedProperties": false,
  "examples": [
   {
    "elementId": "SAP",
    "name": "SAP-systems",
    "categoryType": "System"
   },
   {
    "elementId": "ACC",
    "name": "Accounting",
    "categoryType": "Entity"
   },
   {
    "elementId": "EXT-DB",
    "name": "external databases",
    "categoryType": "Source"
   }
  ],
  "$defs": {
   "CategoryRef": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "pattern": "^.*#/Categories/.*$"
     }
    ]
   }
  }
 }
};
SE.example = {
 "fileName": "testsources.json",
 "data": {
  "$id": "testsources.json",
  "$schema": "../../json-schemas/Sources-schema.json",
  "elementId": "TestSources",
  "name": "Testquellen Produktdaten und Handel",
  "description": "Beispiel eines SourceModel: externe Standards, Gesetze und Leitfäden, auf die sich Elemente anderer Modelle über sourceRefs beziehen können.",
  "modelType": "SourceModel",
  "version": "0.1",
  "status": "working",
  "tags": [
   "test",
   "sources"
  ],
  "notes": [],
  "Categories": [
   {
    "elementId": "CAT-STD",
    "name": "Standards",
    "categoryType": "Source"
   },
   {
    "elementId": "CAT-STD-ISO",
    "name": "ISO-Normen",
    "categoryType": "Source",
    "parent": "#/Categories/CAT-STD"
   },
   {
    "elementId": "CAT-STD-GS1",
    "name": "GS1-Standards",
    "categoryType": "Source",
    "parent": "#/Categories/CAT-STD"
   },
   {
    "elementId": "CAT-LAW",
    "name": "Gesetze und Verordnungen",
    "categoryType": "Source"
   },
   {
    "elementId": "CAT-LAW-CH",
    "name": "Schweizer Recht",
    "categoryType": "Source",
    "parent": "#/Categories/CAT-LAW"
   },
   {
    "elementId": "CAT-ORG",
    "name": "Herausgeber",
    "categoryType": "Organisation"
   },
   {
    "elementId": "CAT-INT",
    "name": "Interne Richtlinien",
    "categoryType": "Source"
   }
  ],
  "Sources": [
   {
    "elementId": "ISO-3166-1",
    "name": "ISO 3166-1 Ländercodes",
    "version": "2020",
    "description": "Codes für die Namen von Ländern und deren Untereinheiten, Teil 1: Ländercodes (alpha-2, alpha-3, numerisch).",
    "category": "#/Categories/CAT-STD-ISO",
    "externalReference": "https://www.iso.org/standard/72482.html",
    "status": "published",
    "organisation": "#/Organisations/ORG-ISO"
   },
   {
    "elementId": "ISO-4217",
    "name": "ISO 4217 Währungscodes",
    "version": "2015",
    "description": "Codes für Währungen und Fonds.",
    "category": "#/Categories/CAT-STD-ISO",
    "externalReference": "https://www.iso.org/iso-4217-currency-codes.html",
    "organisation": "#/Organisations/ORG-ISO"
   },
   {
    "elementId": "GS1-GenSpecs",
    "name": "GS1 General Specifications",
    "version": "24.0",
    "description": "Grundlegendes Regelwerk für GS1-Identifikationsschlüssel (GTIN, GLN, SSCC) und Datenträger.",
    "category": "#/Categories/CAT-STD-GS1",
    "externalReference": "https://www.gs1.org/standards/barcodes-epcrfid-id-keys/gs1-general-specifications",
    "organisation": "#/Organisations/ORG-GS1"
   },
   {
    "elementId": "GS1-GenSpecs-Ch3",
    "name": "GS1 General Specifications, Kapitel 3: GS1 Application Identifiers",
    "description": "Kapitel als Unterquelle: wird über parent zugeordnet und hat deshalb keine eigene Kategorie.",
    "parent": "#/Sources/GS1-GenSpecs"
   },
   {
    "elementId": "GTIN-Check-Digit",
    "name": "GS1 Prüfziffernrechner",
    "description": "Online-Werkzeug zur Berechnung der GTIN-Prüfziffer, erläutert den Algorithmus aus den General Specifications.",
    "category": "#/Categories/CAT-STD-GS1",
    "externalReference": "https://www.gs1.org/services/check-digit-calculator",
    "organisation": "#/Organisations/ORG-GS1"
   },
   {
    "elementId": "CH-ZG",
    "name": "Zollgesetz (ZG), SR 631.0",
    "version": "Stand 2025",
    "description": "Bundesgesetz über den Zoll und die Sicherheit im Grenzraum.",
    "category": "#/Categories/CAT-LAW-CH",
    "externalReference": "https://www.fedlex.admin.ch/eli/cc/2007/1/de",
    "organisation": "#/Organisations/ORG-BAZG"
   },
   {
    "elementId": "INT-UIX",
    "name": "Company UIX guidelines",
    "description": "Interne Gestaltungsrichtlinien; restringiert die Darstellung von Codes aus ISO 3166-1.",
    "category": "#/Categories/CAT-INT",
    "externalReference": "file:///Shared/Guidelines/UIX-guidelines.pdf",
    "additionalProps": [
     {
      "owner": "Design Office"
     }
    ]
   }
  ],
  "Organisations": [
   {
    "elementId": "ORG-ISO",
    "name": "ISO",
    "description": "International Organization for Standardization",
    "category": "#/Categories/CAT-ORG",
    "webpage": "https://www.iso.org"
   },
   {
    "elementId": "ORG-GS1",
    "name": "GS1",
    "description": "Global Standards One, Herausgeber der GS1-Standards",
    "category": "#/Categories/CAT-ORG",
    "webpage": "https://www.gs1.org"
   },
   {
    "elementId": "ORG-BAZG",
    "name": "Bundesamt für Zoll und Grenzsicherheit (BAZG)",
    "description": "Swiss Customs",
    "category": "#/Categories/CAT-ORG",
    "webpage": "https://www.bazg.admin.ch"
   },
   {
    "elementId": "ORG-SNV",
    "name": "Schweizerische Normen-Vereinigung (SNV)",
    "description": "Nationales Normungsinstitut der Schweiz, ISO-Mitglied; als Unterorganisation über parent zugeordnet und deshalb ohne eigene Kategorie.",
    "webpage": "https://www.snv.ch",
    "parent": "#/Organisations/ORG-ISO"
   },
   {
    "elementId": "ORG-GS1-CH",
    "name": "GS1 Switzerland",
    "description": "Nationale GS1-Mitgliedsorganisation.",
    "webpage": "https://www.gs1.ch",
    "parent": "#/Organisations/ORG-GS1"
   }
  ]
 }
};
