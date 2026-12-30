/* GENERIERT von build.py – nicht von Hand ändern. */
window.DE = window.DE || {};
DE.build = {
 "date": "2026-12-30T14:24:30",
 "schemas": {
  "InformationModel-schema.json": "0.9",
  "GeneralStructures-schema.json": "0.9",
  "Category-schema.json": "0.9",
  "Diagram-schema.json": null,
  "Domain-schema.json": "0.9"
 }
};
DE.schemas = {
 "InformationModel-schema.json": {
  "$id": "InformationModel-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "description": "Informationmodel",
  "license": {
   "name": "Apache 2.0",
   "url": "https://www.apache.org/licenses/LICENSE-2.0.html"
  },
  "version": "0.9",
  "type": "object",
  "allOf": [
   {
    "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
   },
   {
    "type": "object",
    "description": "Here we define Information models and Artefact models as identical in structure. calculated in the former leads to a warning (canonical model does not have redundant attributes)\n in the latter not calcualted leads to a warning: artefact models are based on the canoncial model",
    "properties": {
     "modelType": {
      "$ref": "GeneralStructures-schema.json#/$defs/ModelType",
      "enum": [
       "InformationModel",
       "ArtefactModel"
      ]
     },
     "Entities": {
      "description": "List of Entities in this model",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Entity"
      }
     },
     "Categories": {
      "description": "List of groups, grouping entities or other groups",
      "type": "array",
      "items": {
       "$ref": "Category-schema.json"
      }
     },
     "Attributes": {
      "description": "List of attributes in this model",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Attribute"
      }
     },
     "Relations": {
      "description": "List of IM relations in this model",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Relation"
      }
     },
     "Domains": {
      "description": "List of domains defined for this model",
      "type": "array",
      "items": {
       "$ref": "Domain-schema.json"
      }
     },
     "Diagrams": {
      "description": "List of diagrams defined for this model",
      "type": "array",
      "items": {
       "$ref": "Diagram-schema.json"
      }
     }
    },
    "required": [
     "Entities",
     "modelType"
    ]
   }
  ],
  "unevaluatedProperties": false,
  "$defs": {
   "Entity": {
    "description": "Designates something that exists, a being, a tangible or abstract object with properties and relationships.\nThing of interest in the considered environment / mini-world.\nIt is an IT-system- and technology-independent and consolidated description of the structure and meaning of the thing of interest.\nAn entity  consist of individual parts (attributes, subentities, etc.).\nAn entity name is unique in the considered environment and the definition of the entity (attributes, description, rules, relationships,...) is the only valid definition expressed with this name.",
    "type": "object",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "category": {
        "description": "elementId of the category, categorizing this entity",
        "$ref": "Category-schema.json#/$defs/CategoryRef"
       },
       "shortDescr": {
        "description": "short description of element, to be used e.g. as tooltip",
        "type": "string"
       },
       "synonyms": {
        "description": "List of synonym names for this thing beeing used in old systems or out of habit. Not unique.",
        "type": "array",
        "items": {
         "type": "string"
        }
       },
       "examples": {
        "description": "list of example (names)  for this ",
        "$ref": "GeneralStructures-schema.json#/$defs/Examples"
       },
       "keys": {
        "description": "List of keys containing information to identify on instance of this entity.\nA key consist of one or several attributes and relationships, whose values in combination are unequivocal, no matter how many instances there are. There may be any number of keys for one entity.",
        "type": "array",
        "items": {
         "$ref": "#/$defs/Key"
        },
        "minItems": 1
       }
      }
     }
    ],
    "unevaluatedProperties": false
   },
   "Attribute": {
    "description": "carrier of a value. Property of an Entity.",
    "type": "object",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "shortDescr": {
        "description": "Short text to be displayed as help to understand the purpose of this attribute in user interfaces.",
        "type": "string"
       },
       "mandatory": {
        "description": "Must this attribute always have a value? ",
        "type": "boolean"
       },
       "parent": {
        "description": "ID of the parent, this attribute is a property of: Entity or Domain ",
        "allOf": [
         {
          "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
         },
         {
          "oneOf": [
           {
            "pattern": "^.*#/Entities/.*$"
           },
           {
            "pattern": "^.*#/Domains/.*$"
           }
          ]
         }
        ]
       },
       "displaySeq": {
        "description": "sequence number used to sort the attributes for display in an entity.",
        "type": "integer",
        "minimum": 0
       },
       "domain": {
        "description": "Reference to the domain, restricting the range of values for this attribute",
        "allOf": [
         {
          "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
         },
         {
          "pattern": "^.*#/Domains/.*$"
         }
        ]
       },
       "descriptive": {
        "description": "The attribute is an important property to understand the meaning of the entity. Key attributes are ususally descriptive.",
        "type": "boolean"
       },
       "defaultValue": {
        "description": "Value to be set, if a data entry is created and this attribute is not given an explicit value",
        "type": [
         "string",
         "number",
         "array",
         "object",
         "boolean"
        ]
       },
       "calculated": {
        "description": "The attribute value is not original. It is calculated from other values,\nexception in Informatino model, normal in ArtefactModel",
        "$ref": "#/$defs/Calculation"
       },
       "historicised": {
        "description": "Must a history be kept for the values of this attribute over time?\nThis implies that in the software / datsbase a mechanism must be built to keep many timestamped values for a single attribute.",
        "type": "boolean"
       },
       "translated": {
        "description": "This attribute value is multilingual i.e. can exist in several languages. How many and what languages is to be decided on a project/application level.\nMultilingual values of unique attributes must be unique in every language.\nThis falg implies that in the software / datsbase a mechanism must be built to keep many values (one for every language) for a single attribute.",
        "type": "boolean"
       },
       "repeated": {
        "description": "This attribute can have more than one value.\nThe sequence of the values is random and must not bear any semantic (otherwise the 1NF is violated)",
        "type": "boolean"
       },
       "encrypted": {
        "description": "The value for this attribute has to be encrypted in every storage environment",
        "type": "boolean"
       },
       "examples": {
        "description": "list of example (names)  for this ",
        "$ref": "GeneralStructures-schema.json#/$defs/Examples"
       }
      },
      "required": [
       "parent"
      ]
     }
    ],
    "unevaluatedProperties": false
   },
   "Relation": {
    "type": "object",
    "description": "semantical Relations between entities\n\ntelling what an instance on one side has to do with instance(s) on the other side.",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/WeekMetaProperties"
     },
     {
      "properties": {
       "elementId": {
        "minLength": 1
       }
      },
      "required": [
       "elementId"
      ]
     },
     {
      "properties": {
       "fwd": {
        "description": "forward: relationship end whrere we see relation starting. fwd/bwd arbitraray, i.e. carries no semantic. Both ends can point to the same entity, forming a recursive, self-referential relationship.\nThe relationtype influences the rules for the relationiship ends. See RelationEnd for details",
        "$ref": "#/$defs/RelationEnd"
       },
       "bwd": {
        "description": "backward: relationship end where we see relation ending. form/to are arbitraray. See RelationEnd for details",
        "$ref": "#/$defs/RelationEnd"
       },
       "examples": {
        "description": "list of example (names)  for this ",
        "$ref": "GeneralStructures-schema.json#/$defs/Examples"
       }
      },
      "required": [
       "elementId",
       "fwd",
       "bwd"
      ]
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     "One employee works for one company - One company employs many employees",
     "Employee is a Person - Person can be an Employee"
    ]
   },
   "RelationEnd": {
    "description": "one side of a relation starting or ending a relationship.\n\nRelation End has entity it ",
    "type": "object",
    "properties": {
     "entity": {
      "description": "ID of the entity, this relationshipend is attached to.",
      "$ref": "#/$defs/EntityRef"
     },
     "arcNumber": {
      "description": "relationship attached to this relation end is in exclusiv-or group\n\nexclusive relationship ends are grouped in a arc. All relationship ending in an arc must be attached to the same entity. An entity has at a given time only one of the relationships out of the grouped relationships.\nAre there several groups, an entity can have a relationship out of every group.\nIn a group all relationshipends must be mandataory or all must be optional. This means, an entity must or can have exactly one of the relationships",
      "type": "integer"
     },
     "inboxArc": {
      "description": "Indicator marking main subtype group. Usually displayed as entity-in-entity boxes. requires inherits and 1:1 relationships",
      "type": "boolean"
     },
     "assocText": {
      "description": "Verb (with or without a preposition), expressing, what this entity has to do with the entity on the other end.\nThis association expresses the meaning (semantic) of the relation from this entity to the other.",
      "type": [
       "string",
       "null"
      ],
      "examples": [
       "bought",
       "consists of",
       "leads to"
      ]
     },
     "cardinality": {
      "description": "how many instances of the entity at the other end can be connected with one instace of this entitiy. Any number (M) or at most 1 (1)",
      "type": "string",
      "enum": [
       "1",
       "M"
      ]
     },
     "mandatory": {
      "description": "Is a relationship to the other entity mandatory, meaning there is at least one relationship from the instance of this entity to an instance of the other one",
      "type": "boolean"
     },
     "inherits": {
      "description": "this end of the relationships inherits all attributes, keys and relationships from the other end",
      "type": "boolean"
     },
     "historicised": {
      "description": "is the relationship temporal. Meaning, we have to keep track of all older relationhips from this entity to the other one.\nHas to be resolved with a list of foreign keys or a extra  (intersection) table",
      "type": "boolean"
     }
    },
    "required": [
     "entity",
     "cardinality",
     "mandatory"
    ],
    "if": {
     "properties": {
      "inherits": {
       "const": true
      }
     },
     "required": [
      "inherits"
     ]
    },
    "then": {
     "properties": {
      "cardinality": {
       "const": "1"
      },
      "mandatory": {
       "const": true
      }
     }
    },
    "examples": [
     "Adress (ENTI0001) lies in exactly 1 Zip code area (ENTI007) - Zip code area contains optionally many Adresses"
    ],
    "unevaluatedProperties": false
   },
   "Key": {
    "description": "combination of attributes and (functional or 1:1) relationships whose combined values are unique over all instances of an entity",
    "type": "object",
    "properties": {
     "name": {
      "description": "name, identifying the key within the entity",
      "type": "string",
      "minLength": 1
     },
     "elements": {
      "description": "List id's of key elements ( attribute  or relationships)",
      "type": "array",
      "items": {
       "allOf": [
        {
         "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
        },
        {
         "pattern": "#/(Relations|Attributes)/[^/]+$"
        }
       ]
      },
      "minItems": 1,
      "examples": [
       [
        "#/Attributes/123",
        "#/Relations/RELA1"
       ],
       [
        "#/Attributes/ATTR1"
       ]
      ]
     }
    },
    "required": [
     "elements"
    ],
    "additionalProperties": false
   },
   "Calculation": {
    "description": "The attribute value is not original. It is calculated from other values,\nexception in Informatino model, normal in ArtefactModel",
    "oneOf": [
     {
      "type": "object",
      "properties": {
       "description": {
        "description": "explanation, purpose of the formulae/rule"
       },
       "formulae": {
        "type": "string"
       },
       "elements": {
        "type": "array",
        "items": {
         "allOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
          },
          {
           "type": "string",
           "pattern": "#/(Entities|Relations|Attributes)/[^/]+$"
          }
         ]
        }
       }
      }
     }
    ]
   },
   "AttributeRef": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "pattern": "^.*#/Attributes/.*$"
     }
    ]
   },
   "EntityRef": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "pattern": "^.*#/Entities/.*$"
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
 },
 "Diagram-schema.json": {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "Diagram-schema.json",
  "title": "Diagrams of any model",
  "description": "Drawing data for an information model (InformationModel-schema.json). Lives next to Entities/Attributes/Relations as the top-level property \"Diagrams\". Each diagram references model elements by JSON pointer (\"#/Entities/E1\", optionally prefixed with a file name: \"verlag.json#/Entities/E1\"); it never repeats their content. Coordinates are canvas pixels, origin top-left, y downwards.",
  "type": "object",
  "patternProperties": {
   "^\\$": {
    "type": "string"
   }
  },
  "allOf": [
   {
    "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
   },
   {
    "properties": {
     "diagramType": {
      "description": "type of diagram, used for layout options",
      "type": "string",
      "enum": [
       "Information model",
       "System landscape model",
       "Use case model"
      ]
     },
     "scope": {
      "description": "all: every entity of the model (new ones appear automatically). selection: only the entities in nodes; relationships to entities outside are not shown.",
      "type": "string",
      "enum": [
       "all",
       "selection"
      ]
     },
     "view": {
      "$ref": "#/$defs/View"
     },
     "nodeTypeDefault": {
      "description": "default value for all node without a nodeType property",
      "$ref": "#/$defs/NodeType"
     },
     "nodes": {
      "type": "array",
      "items": {
       "$ref": "#/$defs/Node"
      }
     },
     "edges": {
      "type": "array",
      "items": {
       "$ref": "#/$defs/Edge"
      }
     },
     "additionalProps": {
      "description": "additional properties (aka user defined properties udp) are  any properties of an this element  added by the current modeller. They serve as an extension to the predfefined element properties.",
      "$ref": "GeneralStructures-schema.json#/$defs/AdditionalProperties"
     }
    },
    "required": [
     "scope",
     "nodes"
    ]
   }
  ],
  "unevaluatedProperties": false,
  "$defs": {
   "Point": {
    "type": "object",
    "properties": {
     "x": {
      "type": "number"
     },
     "y": {
      "type": "number"
     }
    },
    "required": [
     "x",
     "y"
    ],
    "additionalProperties": false
   },
   "Size": {
    "type": "object",
    "properties": {
     "w": {
      "type": "number",
      "minimum": 0
     },
     "h": {
      "type": "number",
      "minimum": 0
     }
    },
    "required": [
     "w",
     "h"
    ],
    "additionalProperties": false
   },
   "View": {
    "description": "What entity boxes show; box siz-s in this diagram were computed for it.",
    "type": "object",
    "properties": {
     "attributes": {
      "enum": [
       "none",
       "descriptive",
       "mandatory",
       "all"
      ]
     },
     "examples": {
      "type": "boolean"
     }
    },
    "additionalProperties": false
   },
   "NodeType": {
    "description": "kind of node element to be drawn",
    "type": "string",
    "enum": [
     "rectangle",
     "rounded rectangle",
     "square",
     "circle",
     "ellipse",
     "oval",
     "diamond",
     "rhombus",
     "parallelogram",
     "trapezoid",
     "hexagon",
     "pentagon",
     "triangle",
     "cylinder",
     "cloud",
     "document",
     "arrow",
     "chevron",
     "stadium",
     "note",
     "cube",
     "star",
     "cross"
    ],
    "examples": [
     "rectangle",
     "note",
     "ellipse"
    ]
   },
   "Node": {
    "description": "How one entity is drawn.",
    "type": "object",
    "properties": {
     "elementRef": {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     "position": {
      "description": "Top-left point of the box as drawn (absolute for top level boxes, relative to position of Supertype type for nested elements.",
      "$ref": "#/$defs/Point"
     },
     "nodeType": {
      "$ref": "#/$defs/NodeType"
     },
     "size": {
      "description": "(automatically calcualated, rectangular enveloping Box width as drawn in this diagram's view.",
      "$ref": "#/$defs/Size"
     },
     "setSize": {
      "description": "Size set by the user; the box is never smaller than its content.",
      "$ref": "#/$defs/Size"
     },
     "collapsed": {
      "description": "Supertype drawn closed after opening, its subtypes hidden.",
      "type": "boolean"
     }
    },
    "required": [
     "elementRef"
    ],
    "additionalProperties": false
   },
   "Anchor": {
    "description": "Docking point on the box border: side (N, E, S, W) and position along it in percent (left→right, top→bottom). auto = chosen by the editor, not by the user.",
    "type": "object",
    "properties": {
     "side": {
      "enum": [
       "N",
       "E",
       "S",
       "W"
      ]
     },
     "pos": {
      "type": "number",
      "minimum": 0,
      "maximum": 100
     },
     "auto": {
      "type": "boolean"
     }
    },
    "required": [
     "side",
     "pos"
    ],
    "additionalProperties": false
   },
   "LineType": {
    "description": "",
    "type": "string",
    "enum": [
     "solid",
     "dashed",
     "dotted"
    ]
   },
   "LineEndType": {
    "type": "string",
    "enum": [
     "none",
     "round cap",
     "square cap",
     "filled triangle arrow",
     "hollow triangle arrow",
     "line arrow",
     "tealth arrow",
     "half arrow",
     "reverse arrow",
     "double arrow",
     "chevron",
     "filled diamond",
     "hollow diamond",
     "filled circle",
     "hollow circle,",
     "hollow square",
     "filled square",
     "bar",
     "slash tick",
     "architectural tick",
     "crow's foot",
     "crow's foot with bar",
     "crow's foot with circle",
     "hook",
     "half-circle",
     "lollipop",
     "ball"
    ]
   },
   "AttachPoint": {
    "type": "object",
    "properties": {
     "anchor": {
      "description": "anchor at starting node",
      "$ref": "#/$defs/Anchor"
     },
     "labelPos": {
      "$ref": "#/$defs/Point",
      "description": "Position of the fwd verb at starting or ending line part."
     },
     "lineEndType": {
      "description": "form of line end at the attachPoint",
      "$ref": "#/$defs/LineEndType"
     },
     "lineType": {
      "description": "Line type from starting (fwd) or ending (bwd) end",
      "$ref": "#/$defs/LineType"
     }
    },
    "required": [
     "anchor",
     "lineEndType"
    ]
   },
   "Edge": {
    "description": "How one relationship is drawn. fwd/bwd correspond to the relationship's fwd/bwd ends.",
    "type": "object",
    "properties": {
     "elementRef": {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     "startPoint": {
      "$ref": "#/$defs/AttachPoint"
     },
     "endPoint": {
      "description": "Attach point at target element. No lineType (it is taken from fwd or if there are route points from the last routepoint",
      "$ref": "#/$defs/AttachPoint"
     },
     "route": {
      "description": "bending points from start to end ",
      "type": "array",
      "items": {
       "type": "object",
       "properties": {
        "point": {
         "description": "absolut position of bending point on diagram",
         "$ref": "#/$defs/Point"
        },
        "lineType": {
         "description": "lineType from bending point towards next bending point or endPoint",
         "$ref": "#/$defs/LineType"
        }
       },
       "required": [
        "point",
        "lineType"
       ]
      },
      "minItems": 1
     }
    },
    "required": [
     "startPoint",
     "endPoint",
     "elementRef"
    ],
    "unevaluatedItems": false,
    "additionalProperties": false
   }
  }
 },
 "Domain-schema.json": {
  "$id": "Domain-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "version": "0.9",
  "description": "Description of the value range of one (or several) attribute(s) or column(s).  \nThe types numerical, text, time or enumeration are to be understood conceptually. \nThe real data types and, if applicable, formats (for numbers dates and times) and for storage are defined in the implementation. \nValue groups are attribute groups, i.e. several attributes that occur more than once together are combined under a new name for easier handling. Example telephone number consisting of country code and telephone number\n empty properties are workaournd for unevaluatedProperties: False",
  "type": "object",
  "allOf": [
   {
    "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
   },
   {
    "properties": {
     "technicalName": {
      "description": "unique technical name of the domain, as e.g. used in the database schema",
      "$ref": "GeneralStructures-schema.json#/$defs/TechnicalName"
     },
     "domainType": {},
     "basedOn": {
      "description": "Parent domain, defining the basic properties of the domain. More restrictions can be added for derived domains",
      "$ref": "#/$defs/DomainRef"
     },
     "category": {
      "description": "Category the domain is grouped in",
      "$ref": "Category-schema.json#/$defs/CategoryRef"
     },
     "examples": {
      "description": "some example values which are valid for this domain",
      "$ref": "GeneralStructures-schema.json#/$defs/Examples"
     }
    }
   },
   {
    "oneOf": [
     {
      "$ref": "#/$defs/NumericDomain"
     },
     {
      "$ref": "#/$defs/TextDomain"
     },
     {
      "$ref": "#/$defs/DatetimeDomain"
     },
     {
      "$ref": "#/$defs/BinaryDomain"
     },
     {
      "$ref": "#/$defs/LOVDomain"
     },
     {
      "$ref": "#/$defs/GroupDomain"
     },
     {
      "$ref": "#/$defs/BooleanDomain"
     },
     {
      "$ref": "#/$defs/UUIDDomain"
     },
     {
      "$ref": "#/$defs/DocumentDomain"
     }
    ]
   }
  ],
  "required": [
   "domainType"
  ],
  "unevaluatedProperties": false,
  "$defs": {
   "DomainRef": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "pattern": "^.*#/Domains/.*$"
     }
    ]
   },
   "DatetimeDomain": {
    "type": "object",
    "properties": {
     "domainType": {
      "const": "Datetime"
     },
     "minDate": {
      "description": "minimum datetime value",
      "type": "string",
      "anyOf": [
       {
        "format": "date-time"
       },
       {
        "format": "date"
       }
      ]
     },
     "maxDate": {
      "description": "maximum datetime value",
      "type": "string",
      "anyOf": [
       {
        "format": "date-time"
       },
       {
        "format": "date"
       }
      ]
     },
     "granularity": {
      "description": "Granularity of a DateTime entry. Describes to what detail level a datetime-value is rounded. ",
      "type": "string",
      "default": "MINUTE",
      "enum": [
       "NANOSECOND",
       "MICROSECOND",
       "MILLISECOND",
       "SECOND",
       "MINUTE",
       "HOUR",
       "DAY",
       "WEEK",
       "MONTH",
       "QUARTER",
       "SEMESTER",
       "YEAR",
       "DECADE",
       "CENTURY"
      ]
     },
     "timezone": {
      "description": "None: local wall-clock time without zone (default); UTC: instant, stored/normalized in UTC; Offset: value carries its own UTC offset or zone",
      "type": "string",
      "enum": [
       "None",
       "UTC",
       "Offset"
      ],
      "default": "None"
     }
    },
    "required": [
     "granularity"
    ]
   },
   "TextDomain": {
    "type": "object",
    "properties": {
     "domainType": {
      "const": "Text"
     },
     "minLength": {
      "type": "integer",
      "default": 0
     },
     "maxLength": {
      "type": "integer"
     },
     "syntaxRule": {
      "description": "Rule (usually regexppattern) for the rule a string must adhere to",
      "type": "string"
     }
    }
   },
   "NumericDomain": {
    "description": "Number. exact=true (default): fixed point, e.g. money, counts (totalDigits/fractDigits apply). exact=false: floating point, approximate, e.g. measurements (floatPrecision applies).",
    "type": "object",
    "allOf": [
     {
      "properties": {
       "domainType": {
        "const": "Numeric"
       },
       "exact": {
        "description": "value is an exact numeric value, deffined to all fractional digits, not floating point",
        "type": "boolean",
        "default": true
       },
       "minValue": {
        "description": "minimum numeric value",
        "type": "number"
       },
       "maxValue": {
        "description": "maximum numeric value",
        "type": "number"
       },
       "roundValue": {
        "description": "value to round the numeric value to\n1 : to the next integer\n10: to the next tenfold of the value\n100: to the next hundredfold\n0.1: to the 1 tenth of the value\n0.05: to the five hundreth of the value",
        "type": "number"
       },
       "unit": {
        "description": "short name of the physical unit the numeric value expresses",
        "oneOf": [
         {
          "type": "string"
         },
         {
          "$ref": "#/$defs/Unit"
         }
        ]
       }
      }
     },
     {
      "if": {
       "properties": {
        "exact": {
         "const": true
        }
       }
      },
      "then": {
       "properties": {
        "totalDigits": {
         "description": "maximum number of overall digits allowed to express the numeric value ",
         "type": "integer"
        },
        "fractDigits": {
         "description": "number of digits after the decimal point. Part of the totaldigits number",
         "type": "integer"
        }
       }
      },
      "else": {
       "properties": {
        "floatPrecision": {
         "description": "only with exact=false: Single (about 7 digits, 32 bit) or Double (about 15 digits, 64 bit)",
         "type": "string",
         "enum": [
          "Single",
          "Double"
         ]
        }
       }
      }
     }
    ]
   },
   "BinaryDomain": {
    "type": "object",
    "properties": {
     "domainType": {
      "const": "Binary"
     },
     "contentType": {
      "description": "Kind of content in binary data e.g. video, picture, sound",
      "type": "string",
      "examples": [
       "video",
       "picture",
       "sound",
       "MS-word",
       "Keynote"
      ]
     },
     "binaryFileType": {
      "description": "Kind of binary data, typically the fileextension of the data",
      "type": "string",
      "examples": [
       "pdf",
       "gif",
       "mp4",
       "tif"
      ]
     }
    }
   },
   "BooleanDomain": {
    "type": "object",
    "properties": {
     "domainType": {
      "const": "Boolean"
     }
    }
   },
   "GroupDomain": {
    "type": "object",
    "description": "Group domains have several (>1) domain attributes\nAttributes of a group domain are defined in \"Attributes\" with a parent reference do my domainId",
    "properties": {
     "domainType": {
      "const": "Group"
     },
     "key": {
      "description": "Key of the group: attributes (names of the group parts only) whose combination is unique within one list of groups of one owner. Required if used by a multiValue attribute.",
      "allOf": [
       {
        "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
       },
       {
        "pattern": "^.*#/(Attributes|DataAttributes)/.*$"
       }
      ]
     }
    }
   },
   "LOVDomain": {
    "type": "object",
    "properties": {
     "domainType": {
      "const": "LOV"
     },
     "values": {
      "description": "List of unique pairs of strings  (value,display).",
      "type": "array",
      "items": {
       "$ref": "#/$defs/LOVValue"
      }
     }
    }
   },
   "Unit": {
    "description": "Physical unit describing a typed integer value",
    "type": "object",
    "properties": {
     "symbol": {
      "description": "value used for the naming of the unit. Can contain more than just a SI unit.",
      "type": "string",
      "examples": [
       "10^6 km",
       "mm",
       "mile",
       "quantity in kilo ",
       "MB",
       "kWh"
      ]
     },
     "description": {
      "type": "string"
     },
     "siUnit": {
      "description": "units as defined in https://en.wikipedia.org/wiki/International_System_of_Units",
      "type": "string",
      "examples": [
       "kg",
       "km",
       "mile",
       "quantity",
       "kWh"
      ]
     }
    },
    "required": [
     "symbol"
    ]
   },
   "LOVValue": {
    "description": "Value that is a valid value for an enumerated value list. The attribute value is the physical (language-independent) value, which is the actual value in the conceptual model\n\nDefault values, also known as reference data, are values that belong to the model. They are typically used to control processes (status, type, category). They are stable; any change to a default value must be considered a model change and, accordingly, checked for effects throughout the entire software that uses this model.",
    "type": "object",
    "properties": {
     "value": {
      "description": "Code as it is stored or transmitted. Unique value within the value list",
      "type": "string",
      "minLength": 1
     },
     "displayValue": {
      "description": "The value displayed for users. Can be multilingual",
      "type": "string",
      "minLength": 1
     },
     "description": {
      "description": "Meaning, explanation of the value",
      "type": "string"
     },
     "sortOrder": {
      "description": "Ascending sort number of this value in this enumeration",
      "type": "integer"
     },
     "additionalProps": {
      "description": "additional properties (aka user defined properties udp) are  any properties of an this element  added by the current modeller. They serve as an extension to the predfefined element properties.",
      "$ref": "GeneralStructures-schema.json#/$defs/AdditionalProperties"
     }
    },
    "required": [
     "value"
    ],
    "examples": [
     {
      "value": "CH",
      "displayValue": {
       "de": "Schweiz",
       "fr": "Suisse",
       "it": "Svizzera",
       "en": "Switzerland"
      },
      "sortOrder": 1
     },
     {
      "value": "working"
     }
    ]
   },
   "UUIDDomain": {
    "type": "object",
    "description": "Universally unique identifier (RFC 9562), 128 bit.",
    "properties": {
     "domainType": {
      "const": "UUID"
     }
    }
   },
   "DocumentDomain": {
    "type": "object",
    "description": "Self-describing structured text document stored as one value (JSON, XML, YAML, ...). Differs from Binary (opaque content) and from Group (structure is modelled attribute by attribute). The structure of the content may be described by an external schema.",
    "properties": {
     "domainType": {
      "const": "Document"
     },
     "format": {
      "description": "serialization format",
      "type": "string",
      "examples": [
       "JSON",
       "XML",
       "YAML",
       "TOML",
       "RDF/XML",
       "Turtle",
       "JSON-LD",
       "CSV",
       "MarkDown"
      ]
     },
     "schemaRef": {
      "description": "URI or file of the schema the content must adhere to (JSON Schema, XSD, SHACL, OWL ontology, ...)",
      "type": "string"
     },
     "schemaType": {
      "description": "kind of the schema in schemaRef",
      "type": "string",
      "examples": [
       "JSON Schema",
       "JSON-LD",
       "XSD",
       "RelaxNG",
       "SHACL",
       "OWL"
      ]
     }
    },
    "required": [
     "format"
    ]
   }
  }
 }
};
DE.example = {
 "fileName": "Basic Domains.json",
 "data": {
  "$id": "Basic Domains.json",
  "$schema": "../../json-schemas/InformationModel-schema.json",
  "description": "Basic domains as a template for the domains in your environment",
  "name": "Basic Domains",
  "elementId": "Basic Domains",
  "modelType": "InformationModel",
  "Categories": [
   {
    "elementId": "DOMCAT-01",
    "name": "Base domains",
    "categoryType": "Domain",
    "description": "Basic unspecified  domains",
    "additionalProps": [
     {
      "color": "#3ccd68"
     }
    ]
   },
   {
    "elementId": "DOMCAT-02",
    "name": "Often used domains",
    "categoryType": "Domain",
    "parent": "#/Categories/DOMCAT-01",
    "description": "Basic often used domains",
    "additionalProps": [
     {
      "color": "#3ccd68"
     }
    ]
   },
   {
    "elementId": "CAT-3",
    "name": "Physical domains",
    "categoryType": "Domain",
    "parent": "#/Categories/DOMCAT-01",
    "additionalProps": [
     {
      "color": "#94e2f5"
     }
    ]
   }
  ],
  "Entities": [],
  "Domains": [
   {
    "elementId": "DOMA-01-1",
    "name": "Integer",
    "category": "#/Categories/DOMCAT-02",
    "basedOn": "#/Domains/DOMA-03",
    "domainType": "Numeric",
    "fractDigits": 0,
    "examples": [
     0,
     -1,
     1399861123
    ]
   },
   {
    "elementId": "DOMA-01-2",
    "name": "PositiveInteger",
    "category": "#/Categories/DOMCAT-02",
    "basedOn": "#/Domains/DOMA-01-1",
    "domainType": "Numeric",
    "fractDigits": 0,
    "minValue": 0,
    "examples": [
     0,
     100
    ]
   },
   {
    "elementId": "DOMA-02",
    "name": "Text",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "Text"
   },
   {
    "elementId": "DOMA-03",
    "name": "Number",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "Numeric"
   },
   {
    "elementId": "DOMA-04",
    "name": "Boolean",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "Boolean"
   },
   {
    "elementId": "DOMA-05",
    "name": "Date",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "Datetime",
    "granularity": "DAY"
   },
   {
    "elementId": "DOMA-06",
    "name": "DateTime",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "Datetime",
    "granularity": "SECOND"
   },
   {
    "elementId": "DOMA-07",
    "name": "Binary",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "Binary"
   },
   {
    "elementId": "DOMA-08",
    "name": "Float",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "Numeric",
    "exact": false,
    "floatPrecision": "Double"
   },
   {
    "elementId": "DOMA-09",
    "name": "Sprachen",
    "domainType": "LOV",
    "values": [
     {
      "value": "de",
      "displayValue": "deutsch",
      "sortOrder": 1
     },
     {
      "value": "en",
      "displayValue": "englisch",
      "sortOrder": 2
     }
    ]
   },
   {
    "elementId": "DOM-12",
    "name": "UUID",
    "category": "#/Categories/DOMCAT-01",
    "domainType": "UUID"
   },
   {
    "elementId": "DOM-14",
    "name": "Length",
    "category": "#/Categories/CAT-3",
    "basedOn": "#/Domains/DOMA-03",
    "domainType": "Numeric",
    "minValue": 0,
    "unit": "m",
    "examples": [
     27,
     0.001
    ]
   },
   {
    "elementId": "DOM-16",
    "name": "Nonempty string",
    "description": "String starting with at least one non-whitespace character",
    "category": "#/Categories/DOMCAT-02",
    "basedOn": "#/Domains/DOMA-02",
    "domainType": "Text",
    "minLength": 1,
    "syntaxRule": "^\\S[\\s\\S]*$"
   },
   {
    "elementId": "DOM-17",
    "name": "Name",
    "description": "Ein Name für die Bezeichnung von etwas.\nBeschränkte Länge (150).\nEr darf alle druckbaren Zeichen enthalten plus Leerzeichen. Nicht aber Tabulatoren, Zeilenumbrüchen (oder andere nichtdruckbare Zeichen)",
    "category": "#/Categories/DOMCAT-02",
    "basedOn": "#/Domains/DOM-16",
    "domainType": "Text",
    "maxLength": 150,
    "syntaxRule": "^\\S[\\S ]*$",
    "examples": [
     "a",
     "Information Modell",
     "$Ein-langer-name-mit_trennzeichen"
    ]
   }
  ]
 }
};
