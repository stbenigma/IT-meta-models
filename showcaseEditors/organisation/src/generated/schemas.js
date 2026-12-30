/* GENERIERT von build.py – nicht von Hand ändern. */
window.OE = window.OE || {};
OE.build = {
 "date": "2026-12-30T14:31:12",
 "schemas": {
  "Organisation-schema.json": "0.9",
  "GeneralStructures-schema.json": "0.9"
 }
};
OE.schemas = {
 "Organisation-schema.json": {
  "$id": "Organisation-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "version": "0.9",
  "type": "object",
  "description": "Structure of an organisation (oranisational units, posts, roles, persons, rights, responsibilites)",
  "allOf": [
   {
    "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
   },
   {
    "type": "object",
    "properties": {
     "modelType": {
      "$ref": "GeneralStructures-schema.json#/$defs/ModelType",
      "const": "OrganisationModel"
     },
     "OrgUnits": {
      "description": "list of organisation units building the hierarchical structure of this organisation",
      "type": "array",
      "items": {
       "$ref": "#/$defs/OrgUnit"
      }
     },
     "Posts": {
      "description": "list of posts (jobdescriptions) needed to fullfill the organisatinos goals hold by persons",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Post"
      }
     },
     "Roles": {
      "description": "list of roles (admissions, access) to govern access to any elements",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Role"
      }
     },
     "Persons": {
      "description": "list of (real) persons taking over roles or posts",
      "type": "array",
      "items": {
       "$ref": "#/$defs/Person"
      }
     },
     "Rights": {
      "type": "array",
      "description": "mapping of rights to roles",
      "items": {
       "$ref": "#/$defs/RightRule"
      }
     },
     "Responsibilities": {
      "type": "array",
      "description": "mapping of responsibilities (RACI+) on elements to orgUnits, posts and persons",
      "items": {
       "$ref": "#/$defs/ResponsibilityRule"
      }
     }
    },
    "required": [
     "modelType"
    ]
   }
  ],
  "unevaluatedProperties": false,
  "examples": [
   "foryouandyourcustomers",
   "BASF",
   "My Company"
  ],
  "$defs": {
   "OrgUnit": {
    "type": "object",
    "description": "Organisational unit of this company/project, Mono hierachical organized. A Org Unit can have 1 parent.",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "parent": {
        "description": "elementId of parent orgUnit",
        "allOf": [
         {
          "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
         },
         {
          "pattern": "^.*#/OrgUnits/.*$"
         }
        ]
       }
      }
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     {
      "elementId": "OU-FIN",
      "name": "Finance"
     },
     {
      "elementId": "OU-FIN-HIR",
      "name": "Hiring",
      "parent": "#/OrgUnits/OU-FIN"
     }
    ]
   },
   "Post": {
    "type": "object",
    "description": "Post, job, position to fullfil some tasks in the company\nhierachically organized, a post ran report to a (parent-)post",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "description": "communication channels, parent and assigned roles",
      "properties": {
       "eMail": {
        "description": "email address used to contact this person",
        "type": "string",
        "pattern": "^[^@]+@.+$"
       },
       "phone": {
        "description": "telefon number to contact person for business issues",
        "type": "string",
        "minLength": 8
       },
       "reportsTo": {
        "description": "Post a holder of this post is reporting to",
        "oneOf": [
         {
          "type": "null"
         },
         {
          "allOf": [
           {
            "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
           },
           {
            "pattern": "^.*#/Posts/.*$"
           }
          ]
         }
        ]
       },
       "hasRoles": {
        "description": "List of roles, assigned to this post and inherited by all persons holding this post",
        "type": "array",
        "items": {
         "allOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
          },
          {
           "pattern": "^.*#/Roles/.*$"
          }
         ]
        }
       }
      }
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     {
      "elementId": "ceo",
      "name": "Chief executive officer",
      "hasRoles": [
       "#/Roles/allReadAccess"
      ]
     },
     {
      "elementId": "cfo",
      "name": "Chief financial officer",
      "reportsTo": "#/Posts/ceo",
      "hasRoles": [
       "#/Roles/allFinanceRoles"
      ]
     }
    ]
   },
   "Role": {
    "type": "object",
    "description": "named role granted access rights for elements in the organisation.\n Roles can be assigned acces rights like c(reate), u(pdate), e(execure) an element",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "hasRoles": {
        "description": "specifying roles assigned to me, and therefore inherited by me: List of roles combined in this role.\nWhoever holds me, holds all of my children and grandchildren ",
        "type": "array",
        "items": {
         "allOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
          },
          {
           "pattern": "^.*#/Roles/.*$"
          }
         ]
        }
       }
      }
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     {
      "elementId": "FIN-BA-X-RW",
      "name": "read-write access to bank accounts on bank X",
      "hasRoles": [
       "#/Roles/FIN-READALL"
      ]
     }
    ]
   },
   "Person": {
    "type": "object",
    "description": "living person with name and firstname and contact information",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "firstName": {
        "type": "string",
        "minLength": 1
       },
       "alias": {
        "description": "short name, nickname to be used in document to reference author, contributor, addressee",
        "type": "string",
        "minLength": 1
       },
       "eMail": {
        "description": "email address used to contact this person",
        "type": "string",
        "pattern": "^[^@]+@.+$"
       },
       "phone": {
        "description": "telefon number to contact person for business issues",
        "type": "string",
        "minLength": 8
       },
       "worksIn": {
        "description": "List of orgUnits this person works for",
        "type": "array",
        "items": {
         "allOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
          },
          {
           "pattern": "^.*#/OrgUnits/.*$"
          }
         ]
        }
       },
       "fillsPosts": {
        "description": "List of posts (jobs) this person works in",
        "type": "array",
        "items": {
         "allOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
          },
          {
           "pattern": "^.*#/Posts/.*$"
          }
         ]
        }
       },
       "hasRoles": {
        "description": "List of roles, directly assigned to this person",
        "type": "array",
        "items": {
         "allOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
          },
          {
           "pattern": "^.*#/Roles/.*$"
          }
         ]
        }
       }
      }
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     {
      "elementId": "EMP00003",
      "name": "Doe",
      "firstName": "John",
      "worksIn": [
       "#/OrgUnits/OU1"
      ],
      "fillsPosts": [
       "#/Posts/cfo"
      ],
      "hasRoles": [
       "#/Roles/ReadAll"
      ]
     }
    ]
   },
   "RightRule": {
    "type": "object",
    "description": "defines a rule to give access rights to elements, Rights can only be assigned to roles.\n a right for a single person has to be defined over a a role for this person.",
    "properties": {
     "roles": {
      "type": "array",
      "items": {
       "allOf": [
        {
         "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
        },
        {
         "pattern": "^.*#/Roles/.*$"
        }
       ]
      },
      "minItems": 1,
      "uniqueItems": true
     },
     "elements": {
      "type": "array",
      "items": {
       "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
      },
      "minItems": 1,
      "uniqueItems": true
     },
     "access": {
      "type": "array",
      "description": "kind of data access granted to a role",
      "items": {
       "type": "string",
       "description": "c(reate), r(read), u(pdate), d(elete), a(dmin), e(xecute)",
       "enum": [
        "c",
        "r",
        "u",
        "d",
        "a",
        "e"
       ]
      },
      "minItems": 1,
      "uniqueItems": true
     }
    },
    "required": [
     "roles",
     "elements",
     "access"
    ],
    "unevaluatedProperties": false
   },
   "ResponsibilityRule": {
    "type": "object",
    "description": "RACI+ definition for dutys and rights on elements\nCan be given to OrgUnits, Posts and Persons",
    "properties": {
     "actors": {
      "type": "array",
      "items": {
       "allOf": [
        {
         "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
        },
        {
         "oneOf": [
          {
           "pattern": "^.*#/OrgUnits/.*$"
          },
          {
           "pattern": "^.*#/Posts/.*$"
          },
          {
           "pattern": "^.*#/Persons/.*$"
          }
         ]
        }
       ]
      },
      "minItems": 1,
      "uniqueItems": true
     },
     "elements": {
      "type": "array",
      "items": {
       "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
      },
      "minItems": 1,
      "uniqueItems": true
     },
     "responsibilities": {
      "type": "array",
      "items": {
       "type": "string",
       "description": "R(esponsible), A(ccountable), C(onsulted), I(nformed), V(erifyer), S(upporter)",
       "enum": [
        "R",
        "A",
        "C",
        "I",
        "V",
        "S"
       ]
      },
      "minItems": 1,
      "uniqueItems": true
     }
    },
    "required": [
     "actors",
     "elements",
     "responsibilities"
    ],
    "unevaluatedProperties": false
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
 }
};
OE.example = {
 "fileName": "test-organigram.json",
 "data": {
  "$id": "test-organigram.json",
  "$schema": "../../json-schemas/Organisation-schema.json",
  "elementId": "Org1",
  "name": "Test organigram json file",
  "description": "Testdatei für Organisation-schema.json. Deckt je Elementtyp minimale und vollständige Ausprägungen ab, Hierarchien über mehrere Ebenen, alle Varianten von reportsTo (fehlt, null, Verweis), Rollen-Vererbung (keine, leer, eine, mehrere, mehrstufig), alle access- und RACI+-Werte sowie Akteure aller drei Typen.",
  "modelType": "OrganisationModel",
  "version": "0.2",
  "status": "working",
  "tags": [
   "test",
   "organisation"
  ],
  "notes": [
   "Verweise in andere Dateien zeigen auf Elemente der Testdateien im selben Verzeichnis."
  ],
  "additionalProps": [
   {
    "owner": "IM-Standard"
   }
  ],
  "OrgUnits": [
   {
    "elementId": "OU1",
    "name": "Marketing&Sales"
   },
   {
    "elementId": "OU2",
    "name": "Marketing",
    "parent": "#/OrgUnits/OU1"
   },
   {
    "elementId": "OU3",
    "name": "Online Marketing",
    "description": "Dritte Hierarchieebene (OU1 > OU2 > OU3).",
    "parent": "#/OrgUnits/OU2"
   },
   {
    "elementId": "OU4",
    "name": "Finance",
    "description": "Zweite Wurzel-Einheit ohne parent.",
    "status": "accepted"
   },
   {
    "elementId": "OU5",
    "name": "Customs & Trade Compliance",
    "description": "Einheit mit allen MetaProperties.",
    "parent": "#/OrgUnits/OU4",
    "tags": [
     "compliance",
     "CH"
    ],
    "notes": [
     "Kostenstelle klären"
    ],
    "version": "2026.1",
    "status": "commited",
    "sourceRefs": [
     {
      "derivationType": "defines",
      "sourceElement": "testsources.json#/Sources/CH-ZG"
     }
    ],
    "additionalProps": [
     {
      "costCenter": "4711"
     },
     {
      "location": "Zürich"
     }
    ]
   }
  ],
  "Posts": [
   {
    "elementId": "CFO",
    "name": "Chief Financial Officer",
    "eMail": "cfo@mycompany.com",
    "phone": "+33 11312335",
    "reportsTo": null,
    "hasRoles": [],
    "sourceRefs": [
     {
      "derivationType": "explains",
      "sourceElement": "testsources.json#/Sources/ISO-3166-1"
     }
    ]
   },
   {
    "elementId": "CEO",
    "name": "Chief Executive Officer",
    "description": "reportsTo fehlt (Wurzel der Berichtslinie).",
    "eMail": "ceo@mycompany.com",
    "hasRoles": [
     "#/Roles/SUPER"
    ]
   },
   {
    "elementId": "CMO",
    "name": "Chief Marketing Officer",
    "reportsTo": "#/Posts/CEO",
    "hasRoles": [
     "#/Roles/MKT-ALL",
     "#/Roles/RO"
    ]
   },
   {
    "elementId": "MKT-MGR",
    "name": "Marketing Manager",
    "description": "Zweite Ebene der Berichtslinie (CEO > CMO > MKT-MGR).",
    "reportsTo": "#/Posts/CMO",
    "phone": "+41 44 123 45 67",
    "hasRoles": [
     "#/Roles/MKT-ALL"
    ]
   },
   {
    "elementId": "CUSTOMS",
    "name": "Zollverantwortliche:r",
    "description": "Minimaler Post mit Herleitung aus einer externen Quelle.",
    "status": "published",
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/CH-ZG"
     }
    ]
   }
  ],
  "Roles": [
   {
    "elementId": "RO",
    "name": "ReadOnly",
    "hasRoles": []
   },
   {
    "elementId": "Admin",
    "name": "Administrators",
    "hasRoles": []
   },
   {
    "elementId": "FIN-READ",
    "name": "Finance read",
    "description": "Rolle ohne hasRoles."
   },
   {
    "elementId": "FIN-RW",
    "name": "Finance read-write",
    "hasRoles": [
     "#/Roles/FIN-READ"
    ]
   },
   {
    "elementId": "MKT-ALL",
    "name": "Marketing all",
    "description": "Mehrere geerbte Rollen.",
    "hasRoles": [
     "#/Roles/RO",
     "#/Roles/FIN-READ"
    ]
   },
   {
    "elementId": "SUPER",
    "name": "Super user",
    "description": "Mehrstufige Vererbung: SUPER > FIN-RW > FIN-READ und SUPER > MKT-ALL > FIN-READ (Raute, kein Zyklus).",
    "hasRoles": [
     "#/Roles/FIN-RW",
     "#/Roles/MKT-ALL",
     "#/Roles/Admin"
    ]
   }
  ],
  "Persons": [
   {
    "elementId": "jdoe@mail.com",
    "name": "Doe",
    "firstName": "Jane",
    "alias": "janeD",
    "eMail": "jdoe@mail.com",
    "phone": "+33 11312335",
    "worksIn": [
     "#/OrgUnits/OU1"
    ],
    "fillsPosts": [],
    "hasRoles": []
   },
   {
    "elementId": "martin.muster@anymail.com",
    "name": "Muster",
    "firstName": "Martin",
    "eMail": "martin.muster@anymail.com",
    "phone": "+32 77 987123",
    "worksIn": [],
    "fillsPosts": [],
    "hasRoles": []
   },
   {
    "elementId": "P-MIN",
    "name": "Minimal"
   },
   {
    "elementId": "P-ROSSI",
    "name": "Rossi",
    "firstName": "Maria",
    "alias": "mro",
    "phone": "+41 79 555 66 77",
    "description": "Mehrere OrgUnits, Posts und direkte Rollen; ohne eMail.",
    "worksIn": [
     "#/OrgUnits/OU3",
     "#/OrgUnits/OU5"
    ],
    "fillsPosts": [
     "#/Posts/MKT-MGR",
     "#/Posts/CUSTOMS"
    ],
    "hasRoles": [
     "#/Roles/FIN-RW",
     "#/Roles/RO"
    ],
    "tags": [
     "teilzeit"
    ],
    "status": "accepted"
   },
   {
    "elementId": "P-CEO",
    "name": "Huber",
    "firstName": "Peter",
    "eMail": "p.huber@mycompany.com",
    "fillsPosts": [
     "#/Posts/CEO"
    ]
   }
  ],
  "Rights": [
   {
    "roles": [
     "#/Roles/Admin"
    ],
    "elements": [
     "test-systems.json#/Systems/SYST0001",
     "test-systems.json#/Categories/TopCat",
     "test-systemdiagram.json",
     "DataModelExtended-example.json#/DataObjects/Customer",
     "DataModelExtended-example.json#/DataAttributes/*"
    ],
    "access": [
     "c",
     "r",
     "u",
     "d",
     "a"
    ]
   },
   {
    "roles": [
     "#/Roles/RO"
    ],
    "elements": [
     "#/OrgUnits/OU1",
     "testsources.json#/Sources/ISO-3166-1",
     "testsources.json#/Organisations/ORG-GS1"
    ],
    "access": [
     "r"
    ]
   },
   {
    "roles": [
     "#/Roles/FIN-RW",
     "#/Roles/SUPER"
    ],
    "elements": [
     "testsources.json#/Sources/CH-ZG",
     "testsources.json#/Organisations/*",
     "#/Persons/P-ROSSI"
    ],
    "access": [
     "r",
     "u",
     "e"
    ]
   }
  ],
  "Responsibilities": [
   {
    "actors": [
     "#/Persons/jdoe@mail.com",
     "#/Posts/CFO"
    ],
    "elements": [
     "test-systems.json#/Systems/SYST0001",
     "test-systems.json#/Categories/TopCat",
     "test-systemdiagram.json",
     "DataModelExtended-example.json#/DataObjects/Customer",
     "DataModelExtended-example.json#/DataAttributes/*"
    ],
    "responsibilities": [
     "R",
     "A",
     "C",
     "I",
     "S",
     "V"
    ]
   },
   {
    "actors": [
     "#/OrgUnits/OU4"
    ],
    "elements": [
     "#/Roles/FIN-RW"
    ],
    "responsibilities": [
     "A"
    ]
   },
   {
    "actors": [
     "#/OrgUnits/OU5",
     "#/Posts/CUSTOMS",
     "#/Persons/P-ROSSI"
    ],
    "elements": [
     "testsources.json#/Sources/CH-ZG",
     "DataModelExtended-example.json#/DataObjects/Order"
    ],
    "responsibilities": [
     "R",
     "C"
    ]
   }
  ]
 }
};
