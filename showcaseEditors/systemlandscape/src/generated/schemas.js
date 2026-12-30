/* GENERIERT von build.py – nicht von Hand ändern. */
window.SL = window.SL || {};
SL.build = {
 "date": "2026-12-27T19:53:34",
 "schemas": {
  "SystemLandscape-schema.json": "0.9",
  "GeneralStructures-schema.json": "0.9",
  "Mappings-schema.json": "0.9",
  "Diagram-schema.json": null,
  "Category-schema.json": "0.9"
 }
};
SL.schemas = {
 "SystemLandscape-schema.json": {
  "$id": "SystemLandscape-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "description": "System landscape is a list of systems with their categories and relations, and diagrams",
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
    "properties": {
     "modelType": {
      "$ref": "GeneralStructures-schema.json#/$defs/ModelType",
      "const": "SystemModel"
     },
     "Categories": {
      "description": "List of groups, grouping system or other groups",
      "type": "array",
      "items": {
       "$ref": "Category-schema.json"
      }
     },
     "Systems": {
      "description": "List of systems used in the environment",
      "type": "array",
      "items": {
       "$ref": "#/$defs/System"
      }
     },
     "DataFlows": {
      "description": "List of relations connecting dataflows between systems",
      "type": "array",
      "items": {
       "$ref": "#/$defs/DataFlow"
      }
     },
     "Diagrams": {
      "description": "List of diagerams displaying (parts of) system model ",
      "type": "array",
      "items": {
       "$ref": "Diagram-schema.json"
      }
     }
    }
   }
  ],
  "unevaluatedProperties": false,
  "required": [
   "Systems",
   "modelType"
  ],
  "$defs": {
   "System": {
    "type": "object",
    "description": "A system is an identifiable unit (Application, Platform, Host), typically with an owner, a provider, a location, a responsabilty etc.",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "category": {
        "description": "elementId of the category, categorizing this system",
        "allOf": [
         {
          "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
         },
         {
          "pattern": "^.*#/Categories/.*$"
         }
        ]
       },
       "systemType": {
        "description": "**ApplicationGroup**, **Application**, **Module**: identifiable SW package (or group of packages, or part of one) from one provider, offering a bunch of business functionality. A Module is part of an Application (parent required).\n\n**Platform**: Basic technical software that applications and datastores run on, without its own end-user purpose and without own data, e.g. a DBMS or an application server (see platformType).\n\n**Host**: Machine (physical or virtual) with operation system, executing any Software.\n**Interface**: offer for data consumption or changing for non specified systems\n**Datastore**: logical storage holding specific data (database, schema, file share), without business processes. Runs on a Platform or Host; the DBMS itself is a Platform.",
        "type": "string",
        "enum": [
         "ApplicationGroup",
         "Application",
         "Module",
         "Platform",
         "Host",
         "Interface",
         "Datastore"
        ]
       },
       "environment": {
        "description": "environment in the development process",
        "type": "string",
        "examples": [
         "prod",
         "dev",
         "test",
         "qa"
        ]
       },
       "variantOf": {
        "description": "the system is a variant of the referenced system. Meaning it shares many properties.\nAll properties present in the referenced system but missing in the variant are inherited from the referenced system. A property present in the variant replaces the inherited value completely (lists are not merged).\n\n**Never inherited**: `elementId`, `name`, `environment`, `variantOf`, `IPaddress`, `URL`, `systemRelations`. If one of these is missing in the variant, it is unknown or not set.\nDataFlows of the referenced system do not apply to the variant either.\n\n`variantOf` only goes one level deep and only applies to the same `systemType`.",
        "$ref": "#/$defs/SystemRef"
       },
       "systemRelations": {
        "description": "List of relations (other than data) from this system to other systems. The system containing the list is always the subject: this system runsOn / uses / replaces the system in `to`.",
        "type": "array",
        "items": {
         "$ref": "#/$defs/SystemRelation"
        }
       },
       "implements": {
        "description": "List of datamodels,-objects,-attributes, implemented on this system",
        "type": "array",
        "items": {
         "description": "data (model, object, attribute) implemented on this system and the role the system plays for it",
         "type": "object",
         "properties": {
          "dataRole": {
           "description": "How the data gets into this system.\n\n**origin**: data is recorded here.\n**copy**: a copy saved from another system.\n**transient**: only read or processed, not saved.",
           "type": "string",
           "enum": [
            "origin",
            "copy",
            "transient"
           ]
          },
          "authoritative": {
           "description": "true: this system holds the authoritative version of the data, decisive in case of contradictions (aka SPOT, single point of truth). Independent of origin or copy: a copy can be authoritative, e.g. in an MDM system. Not allowed for transient, since data that is not saved cannot be authoritative.\nfalse: explicitly not authoritative. Missing: not specified.",
           "type": "boolean"
          },
          "data": {
           "oneOf": [
            {
             "$ref": "GeneralStructures-schema.json#/$defs/ModelReference"
            },
            {
             "allOf": [
              {
               "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
              },
              {
               "pattern": ".*#/(DataObjects|DataAttributes|Entities|Attributes|Relations|Categories).*$"
              }
             ]
            }
           ]
          }
         },
         "required": [
          "data"
         ],
         "if": {
          "properties": {
           "dataRole": {
            "const": "transient"
           }
          },
          "required": [
           "dataRole"
          ]
         },
         "then": {
          "properties": {
           "authoritative": {
            "const": false
           }
          }
         },
         "unevaluatedProperties": false
        }
       }
      },
      "required": [
       "systemType"
      ]
     },
     {
      "oneOf": [
       {
        "$ref": "#/$defs/Application"
       },
       {
        "$ref": "#/$defs/Platform"
       },
       {
        "$ref": "#/$defs/Host"
       },
       {
        "$ref": "#/$defs/Interface"
       },
       {
        "$ref": "#/$defs/Datastore"
       }
      ]
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     "Oracle-DB",
     "ERP SAP",
     "API-xyz",
     "Storage device"
    ]
   },
   "SystemRef": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "pattern": ".*#/Systems/.*$"
     }
    ]
   },
   "Application": {
    "type": "object",
    "description": "Collections of runnable code (processes) providing some specific functionality\nApplication kinds: ApplicationGroup, Application, Module (Module requires parent)",
    "properties": {
     "systemType": {
      "enum": [
       "ApplicationGroup",
       "Application",
       "Module"
      ]
     },
     "parent": {
      "description": "elementId of the application this (sub-)application (function, module, usecase) is part of",
      "$ref": "#/$defs/SystemRef"
     }
    },
    "required": [
     "systemType"
    ],
    "allOf": [
     {
      "if": {
       "properties": {
        "systemType": {
         "const": "ApplicationGroup"
        }
       }
      },
      "then": {
       "properties": {
        "parent": false
       }
      }
     },
     {
      "if": {
       "properties": {
        "systemType": {
         "const": "Module"
        }
       }
      },
      "then": {
       "required": [
        "parent"
       ]
      }
     }
    ],
    "examples": [
     "ERP SAP",
     "accounting software",
     "online store",
     "ERP SAP",
     "API-xyz",
     "enterprise-data-bus"
    ]
   },
   "Interface": {
    "type": "object",
    "description": "Access point offered by exactly one system (parent) for reading or writing data. Exists independently of its consumers. Every DataFlow using it starts or ends at the interface instead of the offering system. One interface has one protocol: the same data offered by REST and OData are two interfaces.",
    "properties": {
     "systemType": {
      "const": "Interface"
     },
     "parent": {
      "description": "elementId of the system offering (publishing) this interface. For an API gateway this is the gateway, not the systems behind it.",
      "$ref": "#/$defs/SystemRef"
     },
     "protocol": {
      "$ref": "#/$defs/Protocol"
     },
     "URL": {
      "description": "address (endpoint) of the interface",
      "type": "string",
      "examples": [
       "https://api.example.com/customers/v1",
       "sftp://files.example.com/export"
      ]
     }
    },
    "required": [
     "systemType",
     "parent"
    ],
    "examples": [
     "customer API of the ERP",
     "article export (SFTP)",
     "ETIM-API"
    ]
   },
   "Protocol": {
    "description": "technology used to transfer the data",
    "type": "string",
    "minLength": 1,
    "examples": [
     "REST",
     "OData",
     "SOAP",
     "SFTP",
     "JDBC",
     "IDoc",
     "Kafka"
    ]
   },
   "Datastore": {
    "type": "object",
    "description": "Logical storage holding specific data: a database, schema or file share. Offers generic data manipulation (dml, ddl, triggers, constraints), but no business processes.\n\nThe software managing it (DBMS) is not a Datastore but a Platform with platformType `database`. The Datastore is linked to it by the systemRelation `runsOn`. Several Datastores can run on the same Platform.",
    "properties": {
     "systemType": {
      "const": "Datastore"
     }
    },
    "required": [
     "systemType"
    ],
    "examples": [
     "MDM-database",
     "customer database of the online store",
     "schema ERP_PROD",
     "file share product images"
    ]
   },
   "Platform": {
    "type": "object",
    "description": "Basic technical software that applications and datastores run on, without its own end-user purpose, e.g. DBMS, application server, web server.\n\nA Platform holds no specific data itself: the DBMS is a Platform, the database running on it is a Datastore. Virtual machines are Hosts.",
    "properties": {
     "systemType": {
      "const": "Platform"
     },
     "platformType": {
      "description": "kind of platform: database (DBMS), application (APP-server), webapp (WEB-server)",
      "type": "string",
      "enum": [
       "application",
       "webapp",
       "SAAS",
       "database"
      ]
     }
    },
    "required": [
     "systemType"
    ],
    "examples": [
     "Oracle Database 19c",
     "SAP HANA",
     "PostgreSQL",
     "Apache Tomcat",
     "nginx"
    ]
   },
   "Host": {
    "description": "Physical computers (iron) and virtual machines (VMs) running the operating system. ",
    "type": "object",
    "properties": {
     "systemType": {
      "const": "Host"
     },
     "isVirtual": {
      "type": "boolean"
     },
     "operatingSystem": {
      "type": "string"
     },
     "IPaddress": {
      "description": "IP to address system in the network. Must be unique",
      "type": "string"
     },
     "URL": {
      "description": "url to access main entry point of the system.",
      "type": "string"
     },
     "location": {
      "description": "geografical place, where a hardware is located.",
      "type": "string"
     }
    },
    "required": [
     "systemType"
    ]
   },
   "DataFlow": {
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "description": "logical Relations between systems or categories",
      "properties": {
       "from": {
        "description": "ID of the starting element in an other type of objects format: #<objectype>/<id>",
        "allOf": [
         {
          "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
         },
         {
          "pattern": "^.*#/(Systems|Categories)/.*$"
         }
        ]
       },
       "to": {
        "description": "ID of the target element in an other type of objects format: #<objectype>/<id>",
        "allOf": [
         {
          "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
         },
         {
          "pattern": "^.*#/(Systems|Categories)/.*$"
         }
        ]
       },
       "bidirectional": {
        "description": "only forward relation (false) or bidirectional (true). Default false",
        "type": "boolean",
        "default": false
       },
       "protocol": {
        "description": "technology used to transfer the data. Only for point-to-point dataflows: if from or to is a system of type Interface, the protocol of the interface applies and this property must not be used.",
        "$ref": "#/$defs/Protocol"
       },
       "dataelements": {
        "description": "Informal list of dataobjects making up this dataflow.\nCan be refined in transformations. If transformations are present, they override datadelements",
        "type": "array",
        "items": {
         "allOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
          },
          {
           "pattern": ".*#/(DataObjects|DataAttributes|Entities|Attributes|Relations|Categories).*$"
          }
         ]
        }
       },
       "transformations": {
        "description": "List of detailed transformations making up this dataflow.\n\nOverrides datadelements list.\nThe models and dataobjects referred to in all transformations must be in the list of 'implements' of the from/to-system",
        "type": "array",
        "items": {
         "anyOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/ModelReference"
          },
          {
           "$ref": "Mappings-schema.json#/$defs/Transformation"
          }
         ]
        }
       },
       "bwdtransformations": {
        "description": "List of transformations making up this dataflow in reverse direction.Only makes sens if bidirectional is true",
        "type": "array",
        "items": {
         "anyOf": [
          {
           "$ref": "GeneralStructures-schema.json#/$defs/ModelReference"
          },
          {
           "$ref": "Mappings-schema.json#/$defs/Transformation"
          }
         ]
        }
       }
      },
      "required": [
       "from",
       "to"
      ]
     }
    ],
    "unevaluatedProperties": false,
    "examples": [
     "dataflow erp-pim",
     "ETIM-API"
    ]
   },
   "SystemRelation": {
    "type": "object",
    "description": "logical (non data) relation from the system containing it (subject) to another system (`to`)",
    "properties": {
     "elementId": {
      "description": "ID of the relation for reference purposes (optional), unique within the system containing it",
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties/properties/elementId"
     },
     "relationType": {
      "description": "To be read as: <this system> <relationType> <to>.\n\n**runsOn**: this system is executed on the system in `to`, e.g. application on platform, platform on host, virtual host on physical host.\n**uses**: this system needs a service of the system in `to` to work, without a data flow of business data (e.g. authentication, message broker).\n**replaces**: this system is the new one, the system in `to` is the old one being replaced.",
      "type": "string",
      "enum": [
       "runsOn",
       "uses",
       "replaces"
      ]
     },
     "to": {
      "description": "elementId of the target system of this relation",
      "$ref": "#/$defs/SystemRef"
     },
     "description": {
      "description": "text describing the purpose, reason of the relation",
      "type": "string"
     },
     "notes": {
      "description": "list of additional remarks for this relation to be displayed on diagrams",
      "$ref": "GeneralStructures-schema.json#/$defs/Notes"
     },
     "additionalProps": {
      "description": "additional properties (aka user defined properties udp) are any properties of this relation added by the current modeller. They serve as an extension to the predefined properties.",
      "$ref": "GeneralStructures-schema.json#/$defs/AdditionalProperties"
     }
    },
    "required": [
     "relationType",
     "to"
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
     "ArtefactModel",
     "=DataProductModel mit DataContracts, DataPorts"
    ]
   },
   "MetaProperties": {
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
    },
    "required": [
     "name",
     "elementId"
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
 "Mappings-schema.json": {
  "$id": "Mappings-schema.json",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "version": "0.9",
  "type": "object",
  "patternProperties": {
   "^\\$": {
    "type": "string"
   }
  },
  "properties": {
   "transformations": {
    "type": "array",
    "items": {
     "$ref": "#/$defs/Transformation"
    }
   }
  },
  "$defs": {
   "Transformation": {
    "description": "A transformation describes how data values from a source are transformed into data values in the target (or vice versa if bwd is present).\n\nThe target elements must all be in the datamodel, this transformation is part of.",
    "allOf": [
     {
      "$ref": "GeneralStructures-schema.json#/$defs/MetaProperties"
     },
     {
      "type": "object",
      "properties": {
       "sourceElements": {
        "description": "List of elements, providing input to the transformation ",
        "$ref": "#/$defs/IdOrList"
       },
       "targetElements": {
        "description": "List of dataelements, filled by this transformation",
        "$ref": "#/$defs/IdOrList"
       },
       "is1to1": {
        "description": "1:1 transformations do not require a rule. And can only be true for 1 sourceelement transformed into 1 targetelement",
        "type": "boolean",
        "default": false
       },
       "rule": {
        "description": "formula, algorithm transformating source values into target values, mandatory for 'not is1to1'",
        "type": "string"
       }
      },
      "required": [
       "sourceElements",
       "targetElements"
      ]
     }
    ],
    "unevaluatedProperties": false
   },
   "IdOrList": {
    "description": "a single reference or a list of references",
    "oneOf": [
     {
      "description": "id of any element",
      "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
     },
     {
      "description": "a list of id's ",
      "type": "array",
      "items": {
       "$ref": "GeneralStructures-schema.json#/$defs/IdReference"
      },
      "minItems": 1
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
       "Data model",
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
SL.example = {
 "fileName": "test-systems.json",
 "data": {
  "$id": "test-systems.json",
  "$schema": "../../json-schemas/SystemLandscape-schema.json",
  "modelType": "SystemModel",
  "name": "test system catalogue",
  "elementId": "test system catalogue",
  "description": "Systemkatalog (Testversion) eines Handelsunternehmens mit Produktdaten-Management, E-Commerce und SAP-Backend. Zeigt alle Elemente des SystemLandscape-Schemas: verschachtelte Kategorien, alle systemTypes (ApplicationGroup, Application, Module, Platform, Host, Interface, Datastore), systemRelations (runsOn-Ketten bis zum physischen Host, uses, replaces), Umgebungen mit variantOf, implements mit dataRole und authoritative sowie Datenflüsse mit protocol, dataelements und transformations.",
  "version": "0.9",
  "status": "working",
  "tags": [
   "test",
   "beispiel"
  ],
  "notes": [
   "Testdatei: Firmen- und Produktnamen sind beispielhaft."
  ],
  "Categories": [
   {
    "elementId": "TopCat",
    "name": "Top category",
    "categoryType": "System",
    "description": "Wurzel aller Kategorien dieses Systemkatalogs."
   },
   {
    "elementId": "CATG0001",
    "name": "unsere Applikationen",
    "categoryType": "System",
    "parent": "#/Categories/TopCat"
   },
   {
    "elementId": "CATG0002",
    "name": "externe Applikationen",
    "categoryType": "System",
    "description": "Systeme, die von Dritten betrieben werden (SaaS, Partner, Behörden).",
    "parent": "#/Categories/CATG0001"
   },
   {
    "elementId": "CATG0003",
    "name": "interne Applikationen",
    "categoryType": "System",
    "description": "Systeme im eigenen Betrieb (Rechenzentrum oder eigene Cloud-Instanzen).",
    "parent": "#/Categories/CATG0001"
   },
   {
    "elementId": "CAT-BIZ",
    "name": "Geschäftsapplikationen",
    "categoryType": "System",
    "parent": "#/Categories/CATG0003"
   },
   {
    "elementId": "CAT-ERP",
    "name": "ERP und Finanzen",
    "categoryType": "System",
    "parent": "#/Categories/CAT-BIZ"
   },
   {
    "elementId": "CAT-PRODUCT",
    "name": "Produktdaten",
    "categoryType": "System",
    "description": "Produktinformation (PIM), Medien (DAM) und Lieferanten-Onboarding.",
    "parent": "#/Categories/CAT-BIZ"
   },
   {
    "elementId": "CAT-SALES",
    "name": "Vertrieb und E-Commerce",
    "categoryType": "System",
    "parent": "#/Categories/CAT-BIZ"
   },
   {
    "elementId": "CAT-HR",
    "name": "Personal",
    "categoryType": "System",
    "parent": "#/Categories/CAT-BIZ"
   },
   {
    "elementId": "CAT-ANALYTICS",
    "name": "Analytics und Reporting",
    "categoryType": "System",
    "parent": "#/Categories/CATG0003"
   },
   {
    "elementId": "CAT-INTEGRATION",
    "name": "Integration",
    "categoryType": "System",
    "description": "Middleware, EDI und Schnittstellen.",
    "parent": "#/Categories/CATG0003"
   },
   {
    "elementId": "CAT-SAAS",
    "name": "SaaS-Dienste",
    "categoryType": "System",
    "parent": "#/Categories/CATG0002"
   },
   {
    "elementId": "CAT-PARTNER",
    "name": "Partner- und Behördensysteme",
    "categoryType": "System",
    "parent": "#/Categories/CATG0002"
   },
   {
    "elementId": "CAT-INFRA",
    "name": "Infrastruktur",
    "categoryType": "System",
    "parent": "#/Categories/TopCat"
   },
   {
    "elementId": "CAT-PLATFORM",
    "name": "Plattformen",
    "categoryType": "System",
    "description": "Datenbank-, Applikations- und Web-Server.",
    "parent": "#/Categories/CAT-INFRA"
   },
   {
    "elementId": "CAT-DATA",
    "name": "Datenbestände",
    "categoryType": "System",
    "description": "Logische Datenbanken, Indizes und Dateiablagen (Datastores).",
    "parent": "#/Categories/CAT-INFRA"
   },
   {
    "elementId": "CAT-HOST",
    "name": "Hosts",
    "categoryType": "System",
    "parent": "#/Categories/CAT-INFRA"
   },
   {
    "elementId": "CAT-DC",
    "name": "Rechenzentrum Zürich",
    "categoryType": "System",
    "parent": "#/Categories/CAT-HOST"
   },
   {
    "elementId": "CAT-CLOUD",
    "name": "Public Cloud (Region Zürich)",
    "categoryType": "System",
    "parent": "#/Categories/CAT-HOST"
   }
  ],
  "Systems": [
   {
    "elementId": "SYST0001",
    "name": "System 1",
    "description": "Platzhalter-Applikation (wird von test-organigram.json referenziert).",
    "systemType": "Application",
    "category": "#/Categories/CATG0003"
   },
   {
    "elementId": "SYST0007",
    "name": "TQMI System",
    "description": "foryouandyourcustomers TQMI System\nWiki Beschreibung: https://foryouandyourcustomers.atlassian.net/wiki/spaces/coordination/overview?homepageId=123109383",
    "systemType": "Application",
    "category": "#/Categories/CATG0002",
    "tags": [
     "company"
    ]
   },
   {
    "elementId": "SYST0005",
    "name": "TQMI realsystem",
    "description": "foryouandyourcustomer TQMI Realsystem Ablage der Dokumente.",
    "systemType": "Module",
    "parent": "#/Systems/SYST0007"
   },
   {
    "elementId": "SYST0006",
    "name": "TQMI Mgt system",
    "description": "TQMI Management system Ablage der Dokumente in google drive",
    "systemType": "Module",
    "parent": "#/Systems/SYST0007"
   },
   {
    "elementId": "SYST0008",
    "name": "Abacus",
    "description": "Lohnbuchhaltung (Schweiz). Übergibt die Lohnbuchungen an die Finanzbuchhaltung in SAP FI/CO.",
    "systemType": "Application",
    "category": "#/Categories/CAT-ERP",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-MSSQL"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-ABACUS"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Employee",
      "dataRole": "copy",
      "authoritative": false
     }
    ],
    "tags": [
     "BA",
     "ZH"
    ]
   },
   {
    "elementId": "SYST0009",
    "name": "mite",
    "description": "Stundenbuchungssystem foryouandyourcustomers",
    "systemType": "Application",
    "category": "#/Categories/CAT-SAAS",
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Employee",
      "dataRole": "copy"
     }
    ],
    "tags": [
     "company"
    ],
    "additionalProps": [
     {
      "link": "https://foryouandyourcustomers.mite.de/"
     }
    ]
   },
   {
    "elementId": "SYST0010",
    "name": "personio",
    "description": "HR-System (SaaS): Mitarbeiterstamm, Abwesenheiten, Stundensaldi.",
    "systemType": "Application",
    "category": "#/Categories/CAT-SAAS",
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Employee",
      "dataRole": "origin",
      "authoritative": true
     }
    ],
    "tags": []
   },
   {
    "elementId": "SYS-SAP",
    "name": "SAP S/4HANA",
    "description": "ERP-Gesamtsystem. Gruppiert die SAP-Applikationen; selbst ohne parent (ApplicationGroup darf keinen parent haben).",
    "systemType": "ApplicationGroup",
    "category": "#/Categories/CAT-ERP",
    "version": "2023 FPS02",
    "status": "accepted",
    "tags": [
     "SAP",
     "kritisch"
    ],
    "additionalProps": [
     {
      "betreiber": "IT Basis"
     },
     {
      "SLA": "24x7",
      "RTO-Stunden": 4,
      "RPO-Minuten": 15
     }
    ]
   },
   {
    "elementId": "SYS-SAP-FI",
    "name": "SAP FI/CO",
    "description": "Finanzbuchhaltung und Controlling.",
    "systemType": "Application",
    "parent": "#/Systems/SYS-SAP",
    "category": "#/Categories/CAT-ERP",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-SAP-AS"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-S4"
     }
    ],
    "tags": [
     "SAP"
    ]
   },
   {
    "elementId": "SYS-SAP-SD",
    "name": "SAP SD",
    "description": "Vertrieb: Kundenaufträge, Lieferungen, Fakturen.",
    "systemType": "Application",
    "parent": "#/Systems/SYS-SAP",
    "category": "#/Categories/CAT-ERP",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-SAP-AS"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-S4"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Order",
      "dataRole": "copy",
      "authoritative": true
     },
     {
      "data": "DataModelExtended-example.json#/DataObjects/Customer",
      "dataRole": "copy",
      "authoritative": false
     },
     {
      "data": "DataModelExtended-example.json#/DataObjects/Party",
      "dataRole": "copy",
      "authoritative": false
     }
    ],
    "tags": [
     "SAP"
    ]
   },
   {
    "elementId": "SYS-SAP-SD-PRICE",
    "name": "Preisfindung",
    "description": "Konditionstechnik für Listen-, Kunden- und Aktionspreise.",
    "systemType": "Module",
    "parent": "#/Systems/SYS-SAP-SD",
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Order.total",
      "dataRole": "origin"
     }
    ]
   },
   {
    "elementId": "SYS-SAP-SD-ATP",
    "name": "Verfügbarkeitsprüfung",
    "description": "ATP-Prüfung (available to promise) für Shop und Aussendienst.",
    "systemType": "Module",
    "parent": "#/Systems/SYS-SAP-SD"
   },
   {
    "elementId": "SYS-SAP-MM",
    "name": "SAP MM",
    "description": "Materialwirtschaft: Artikelstamm (Grunddaten, Logistik), Einkauf, Bestände.",
    "systemType": "Application",
    "parent": "#/Systems/SYS-SAP",
    "category": "#/Categories/CAT-ERP",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-SAP-AS"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-S4"
     }
    ],
    "tags": [
     "SAP",
     "Master-Data"
    ]
   },
   {
    "elementId": "SYS-SAP-EWM",
    "name": "SAP EWM",
    "description": "Lagerverwaltung des Zentrallagers.",
    "systemType": "Application",
    "parent": "#/Systems/SYS-SAP",
    "category": "#/Categories/CAT-ERP",
    "status": "working",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-SAP-AS"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-S4"
     }
    ],
    "notes": [
     "Einführung geplant für Q3; bis dahin Lager in SAP MM (WM)."
    ]
   },
   {
    "elementId": "SYS-PIM",
    "name": "PIM",
    "description": "Product Information Management: führendes System für Marketing- und Klassifikationsdaten (ETIM, GS1-Attribute).",
    "systemType": "Application",
    "category": "#/Categories/CAT-PRODUCT",
    "environment": "prod",
    "version": "7.0",
    "status": "accepted",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-JAVA"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-PIM"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/SYS-IDP"
     },
     {
      "relationType": "replaces",
      "to": "#/Systems/SYS-PDB-OLD",
      "elementId": "REL-PIM-REPLACES-PDB",
      "description": "Ablösung der Eigenentwicklung durch das PIM.",
      "notes": [
       "Altsystem erst nach Abschluss der Datenmigration abschalten."
      ],
      "additionalProps": [
       {
        "geplantAuf": "2027-06-30"
       }
      ]
     }
    ],
    "tags": [
     "Master-Data"
    ],
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/GS1-GenSpecs"
     }
    ]
   },
   {
    "elementId": "SYS-PIM-ENRICH",
    "name": "Anreicherung",
    "description": "Workflows zur Pflege von Texten, Merkmalen und Übersetzungen.",
    "systemType": "Module",
    "parent": "#/Systems/SYS-PIM"
   },
   {
    "elementId": "SYS-PIM-SYND",
    "name": "Syndikation",
    "description": "Kanal-spezifische Exporte (Shop, GDSN, Kataloge als BMEcat).",
    "systemType": "Module",
    "parent": "#/Systems/SYS-PIM",
    "sourceRefs": [
     {
      "derivationType": "defines",
      "sourceElement": "testsources.json#/Sources/GS1-GenSpecs-Ch3"
     }
    ]
   },
   {
    "elementId": "SYS-DAM",
    "name": "Media-Datenbank (DAM)",
    "description": "Digital Asset Management für Produktbilder, Datenblätter und Videos.",
    "systemType": "Application",
    "category": "#/Categories/CAT-PRODUCT",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-WEB"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-DAM"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-MEDIA"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/SYS-IDP"
     }
    ],
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/INT-UIX"
     }
    ]
   },
   {
    "elementId": "SYS-SUPPLIER",
    "name": "Lieferantenportal",
    "description": "Lieferanten liefern Artikeldaten und Medien per Upload oder BMEcat an.",
    "systemType": "Application",
    "category": "#/Categories/CAT-PRODUCT",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-WEB"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-SUPPLIER"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/SYS-IDP"
     }
    ]
   },
   {
    "elementId": "SYS-SHOP",
    "name": "Online-Shop",
    "description": "B2B/B2C-Shop als Gruppe aus Frontend, Suche und Checkout.",
    "systemType": "ApplicationGroup",
    "category": "#/Categories/CAT-SALES",
    "tags": [
     "kritisch",
     "kundensichtbar"
    ]
   },
   {
    "elementId": "SYS-SHOP-FE",
    "name": "Shop-Frontend",
    "description": "Storefront (Headless) mit Warenkorb und Kundenkonto.",
    "systemType": "Application",
    "parent": "#/Systems/SYS-SHOP",
    "category": "#/Categories/CAT-SALES",
    "environment": "prod",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-WEB"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/SYS-IDP"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Order",
      "dataRole": "copy",
      "authoritative": false
     },
     {
      "data": "DataModelExtended-example.json#/DataObjects/Customer",
      "dataRole": "copy",
      "authoritative": false
     },
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Customer.email",
      "dataRole": "origin",
      "authoritative": false
     }
    ]
   },
   {
    "elementId": "SYS-SHOP-CHECKOUT",
    "name": "Checkout",
    "systemType": "Module",
    "parent": "#/Systems/SYS-SHOP-FE",
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Order.status",
      "dataRole": "origin",
      "authoritative": false
     },
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Order.total",
      "dataRole": "transient"
     },
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Order.shipTo",
      "dataRole": "origin",
      "authoritative": false
     }
    ]
   },
   {
    "elementId": "SYS-SHOP-SEARCH",
    "name": "Produktsuche",
    "description": "Volltext- und Facettensuche über den Produktkatalog.",
    "systemType": "Application",
    "parent": "#/Systems/SYS-SHOP",
    "category": "#/Categories/CAT-SALES",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-SEARCH"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-SEARCH"
     }
    ]
   },
   {
    "elementId": "SYS-CRM",
    "name": "CRM",
    "description": "Kundenbeziehungsmanagement (SaaS) für Aussendienst und Kundendienst.",
    "systemType": "Application",
    "category": "#/Categories/CAT-SAAS",
    "systemRelations": [
     {
      "relationType": "uses",
      "to": "#/Systems/SYS-IDP"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Customer",
      "dataRole": "origin",
      "authoritative": true
     },
     {
      "data": "DataModelExtended-example.json#/DataObjects/Party",
      "dataRole": "origin",
      "authoritative": true
     },
     {
      "data": "Verlag-Beispiel-aus-dem-Whitepaper.json#/Entities/E7",
      "dataRole": "origin"
     }
    ],
    "additionalProps": [
     {
      "betriebsmodell": "SaaS",
      "datenstandort": "EU"
     }
    ],
    "notes": [
     "Der Verweis auf die Entität «Kunde» im Verlag-Beispiel zeigt nur, dass implements auch auf ein Informationsmodell zeigen kann."
    ]
   },
   {
    "elementId": "SYS-EDI",
    "name": "EDI-Konverter",
    "description": "Konvertiert EDIFACT/XML-Nachrichten (ORDERS, DESADV, INVOIC) von und zu Handelspartnern.",
    "systemType": "Application",
    "category": "#/Categories/CAT-INTEGRATION",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-ESB"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Order",
      "dataRole": "transient"
     }
    ]
   },
   {
    "elementId": "PLT-ESB",
    "name": "Integrationsplattform",
    "description": "Middleware (Message Broker, API-Gateway). Technisch Träger der meisten Datenflüsse; die Datenflüsse in diesem Modell sind logisch und laufen nur dann über dieses Element, wenn es selbst ein Interface anbietet.",
    "systemType": "Platform",
    "platformType": "application",
    "category": "#/Categories/CAT-INTEGRATION",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-INT01"
     }
    ]
   },
   {
    "elementId": "SYS-DWH",
    "name": "Data Warehouse",
    "description": "Zentrale analytische Datenhaltung (Schichten: Staging, Core, Marts).",
    "systemType": "Application",
    "category": "#/Categories/CAT-ANALYTICS",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-DWH-DB"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-DWH"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json",
      "dataRole": "copy",
      "authoritative": false
     }
    ]
   },
   {
    "elementId": "SYS-BI",
    "name": "BI-Reporting",
    "description": "Dashboards und Standardberichte für Vertrieb, Einkauf und Finanzen.",
    "systemType": "Application",
    "category": "#/Categories/CAT-ANALYTICS",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-WEB"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/SYS-IDP"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Order",
      "dataRole": "transient"
     }
    ]
   },
   {
    "elementId": "SYS-GDSN",
    "name": "GS1 GDSN Datenpool",
    "description": "Externer Datenpool zum Austausch von Artikelstammdaten mit Handelspartnern.",
    "systemType": "Application",
    "category": "#/Categories/CAT-PARTNER",
    "sourceRefs": [
     {
      "derivationType": "defines",
      "sourceElement": "testsources.json#/Sources/GS1-GenSpecs"
     }
    ]
   },
   {
    "elementId": "SYS-ZOLL",
    "name": "Zollsystem BAZG",
    "description": "Elektronische Zollanmeldung beim Bundesamt für Zoll und Grenzsicherheit.",
    "systemType": "Application",
    "category": "#/Categories/CAT-PARTNER",
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/CH-ZG"
     }
    ]
   },
   {
    "elementId": "SYS-PSP",
    "name": "Payment Service Provider",
    "description": "Zahlungsabwicklung (Kreditkarte, TWINT, Rechnung).",
    "systemType": "Application",
    "category": "#/Categories/CAT-PARTNER",
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/ISO-4217"
     }
    ]
   },
   {
    "elementId": "PLT-HANA",
    "name": "SAP HANA",
    "description": "In-Memory-DBMS für S/4HANA.",
    "systemType": "Platform",
    "category": "#/Categories/CAT-PLATFORM",
    "version": "2.0 SPS07",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-HANA01"
     }
    ]
   },
   {
    "elementId": "PLT-SAP-AS",
    "name": "SAP Application Server",
    "description": "ABAP-Applikationsserver der S/4HANA-Instanz PRD.",
    "systemType": "Platform",
    "platformType": "application",
    "category": "#/Categories/CAT-PLATFORM",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-SAPAPP01"
     }
    ]
   },
   {
    "elementId": "PLT-PG",
    "name": "PostgreSQL-Cluster",
    "description": "DBMS für die Datenbanken von PIM, DAM und Lieferantenportal.",
    "systemType": "Platform",
    "category": "#/Categories/CAT-PLATFORM",
    "version": "16",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-DB01"
     }
    ]
   },
   {
    "elementId": "PLT-MSSQL",
    "name": "MS SQL Server",
    "description": "DBMS für die Abacus-Datenbank.",
    "systemType": "Platform",
    "category": "#/Categories/CAT-PLATFORM",
    "version": "2022",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-DB02"
     }
    ]
   },
   {
    "elementId": "PLT-JAVA",
    "name": "Java Application Server",
    "systemType": "Platform",
    "platformType": "application",
    "category": "#/Categories/CAT-PLATFORM",
    "environment": "prod",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-APP01"
     }
    ]
   },
   {
    "elementId": "PLT-WEB",
    "name": "Web-Server-Cluster",
    "description": "Reverse Proxy und Web-Applikationen (nginx, Node.js).",
    "systemType": "Platform",
    "platformType": "webapp",
    "category": "#/Categories/CAT-PLATFORM",
    "environment": "prod",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-WEB01"
     }
    ]
   },
   {
    "elementId": "PLT-SEARCH",
    "name": "OpenSearch",
    "description": "Such-Engine. Der Index selbst ist der Datastore DS-SEARCH.",
    "systemType": "Platform",
    "category": "#/Categories/CAT-PLATFORM",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-WEB02"
     }
    ]
   },
   {
    "elementId": "PLT-DWH-DB",
    "name": "Cloud-DBMS DWH",
    "description": "Spaltenorientiertes Cloud-DBMS (managed service, daher ohne runsOn).",
    "systemType": "Platform",
    "platformType": "SAAS",
    "category": "#/Categories/CAT-SAAS"
   },
   {
    "elementId": "HOST-ESX01",
    "name": "esx01",
    "description": "Virtualisierungs-Host, Blade 1.",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "isVirtual": false,
    "operatingSystem": "VMware ESXi 8.0",
    "IPaddress": "10.10.0.11",
    "location": "Zürich, Rechenzentrum"
   },
   {
    "elementId": "HOST-ESX02",
    "name": "esx02",
    "description": "Virtualisierungs-Host, Blade 2.",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "isVirtual": false,
    "operatingSystem": "VMware ESXi 8.0",
    "IPaddress": "10.10.0.12",
    "location": "Zürich, Rechenzentrum"
   },
   {
    "elementId": "HOST-HANA01",
    "name": "hana01",
    "description": "Zertifizierte HANA-Appliance (physisch, 2 TB RAM).",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "isVirtual": false,
    "operatingSystem": "SUSE Linux Enterprise Server for SAP 15 SP5",
    "IPaddress": "10.10.1.21",
    "location": "Zürich, Rechenzentrum"
   },
   {
    "elementId": "HOST-SAPAPP01",
    "name": "sapapp01",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "isVirtual": true,
    "operatingSystem": "SUSE Linux Enterprise Server for SAP 15 SP5",
    "IPaddress": "10.10.1.31",
    "location": "Zürich, Rechenzentrum",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-ESX01"
     }
    ]
   },
   {
    "elementId": "HOST-INT01",
    "name": "int01",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "isVirtual": true,
    "operatingSystem": "Red Hat Enterprise Linux 9",
    "IPaddress": "10.10.2.11",
    "location": "Zürich, Rechenzentrum",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-ESX01"
     }
    ]
   },
   {
    "elementId": "HOST-DB01",
    "name": "db01",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "isVirtual": true,
    "operatingSystem": "Ubuntu 24.04 LTS",
    "IPaddress": "10.10.3.11",
    "location": "Zürich, Rechenzentrum",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-ESX02"
     }
    ]
   },
   {
    "elementId": "HOST-DB02",
    "name": "db02",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "isVirtual": true,
    "operatingSystem": "Windows Server 2022",
    "IPaddress": "10.10.3.12",
    "location": "Zürich, Rechenzentrum",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-ESX02"
     }
    ]
   },
   {
    "elementId": "HOST-APP01",
    "name": "app01",
    "systemType": "Host",
    "category": "#/Categories/CAT-DC",
    "environment": "prod",
    "isVirtual": true,
    "operatingSystem": "Ubuntu 24.04 LTS",
    "IPaddress": "10.10.4.11",
    "location": "Zürich, Rechenzentrum",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-ESX02"
     }
    ],
    "additionalProps": [
     {
      "memoryGB": 64
     }
    ]
   },
   {
    "elementId": "HOST-WEB01",
    "name": "web01",
    "description": "Cloud-VM (Instanz im Auto-Scaling-Verbund).",
    "systemType": "Host",
    "category": "#/Categories/CAT-CLOUD",
    "environment": "prod",
    "isVirtual": true,
    "operatingSystem": "Ubuntu 24.04 LTS",
    "IPaddress": "10.20.0.11",
    "URL": "https://www.example.com",
    "location": "Zürich, Public Cloud"
   },
   {
    "elementId": "HOST-WEB02",
    "name": "web02",
    "systemType": "Host",
    "category": "#/Categories/CAT-CLOUD",
    "environment": "prod",
    "isVirtual": true,
    "operatingSystem": "Ubuntu 24.04 LTS",
    "IPaddress": "10.20.0.12",
    "location": "Zürich, Public Cloud"
   },
   {
    "elementId": "SYS-IDP",
    "name": "Identity Provider",
    "description": "Zentrale Anmeldung (Single Sign-on, OIDC). Tauscht keine Geschäftsdaten aus, daher uses statt DataFlow.",
    "systemType": "Application",
    "category": "#/Categories/CAT-SAAS",
    "tags": [
     "kritisch"
    ]
   },
   {
    "elementId": "SYS-PDB-OLD",
    "name": "Produktdatenbank (alt)",
    "description": "Eigenentwicklung, wird durch das PIM abgelöst.",
    "systemType": "Application",
    "category": "#/Categories/CAT-PRODUCT",
    "notes": [
     "Nur noch lesend in Betrieb."
    ]
   },
   {
    "elementId": "DS-S4",
    "name": "S/4HANA-Datenbank PRD",
    "description": "Gemeinsame Datenbank aller SAP-Applikationen. Welche Applikation für welche Daten führend ist, steht an den Applikationen.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-HANA"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Order"
     },
     {
      "data": "DataModelExtended-example.json#/DataObjects/Customer"
     },
     {
      "data": "DataModelExtended-example.json#/DataObjects/Party"
     }
    ]
   },
   {
    "elementId": "DS-PIM",
    "name": "PIM-Datenbank",
    "description": "Produktdaten des PIM.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "environment": "prod",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-PG"
     }
    ]
   },
   {
    "elementId": "DS-DAM",
    "name": "DAM-Metadaten",
    "description": "Metadaten und Artikelzuordnung der Medien. Läuft auf demselben DBMS wie die PIM-Datenbank.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-PG"
     }
    ]
   },
   {
    "elementId": "DS-SUPPLIER",
    "name": "Lieferantenportal-Datenbank",
    "description": "Angelieferte Artikeldaten vor der Übernahme ins PIM.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-PG"
     }
    ]
   },
   {
    "elementId": "DS-ABACUS",
    "name": "Abacus-Datenbank",
    "description": "Lohnbuchhaltung.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-MSSQL"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Employee"
     }
    ]
   },
   {
    "elementId": "DS-SEARCH",
    "name": "Produktindex",
    "description": "Volltextindex des Produktkatalogs, jederzeit aus dem PIM neu aufbaubar.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-SEARCH"
     }
    ]
   },
   {
    "elementId": "DS-DWH",
    "name": "DWH-Datenbank",
    "description": "Schichten Staging, Core und Marts.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-DWH-DB"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json"
     }
    ]
   },
   {
    "elementId": "DS-MEDIA",
    "name": "Medienablage",
    "description": "Dateiablage der Originalbilder und Videos: ein Datastore ohne DBMS, direkt auf einem Host.",
    "systemType": "Datastore",
    "category": "#/Categories/CAT-DATA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-WEB01"
     }
    ]
   },
   {
    "elementId": "IF-PIM-PRODUCT",
    "name": "Produkt-API",
    "description": "Eine Schnittstelle, mehrere Konsumenten (Shop-Frontend und Produktsuche).",
    "systemType": "Interface",
    "parent": "#/Systems/SYS-PIM-SYND",
    "category": "#/Categories/CAT-INTEGRATION",
    "protocol": "REST",
    "URL": "https://pim.example.com/api/products/v1"
   },
   {
    "elementId": "IF-PIM-BMECAT",
    "name": "Katalog-Export BMEcat",
    "description": "Zweite Schnittstelle desselben Anbieters mit anderem Protokoll. Sie wird angeboten, hat hier aber noch keinen Konsumenten, also auch keinen DataFlow.",
    "systemType": "Interface",
    "parent": "#/Systems/SYS-PIM-SYND",
    "category": "#/Categories/CAT-INTEGRATION",
    "protocol": "SFTP",
    "URL": "sftp://files.example.com/bmecat"
   },
   {
    "elementId": "IF-SD-ORDER",
    "name": "Auftrags-API",
    "description": "Aufträge anlegen und Status abfragen.",
    "systemType": "Interface",
    "parent": "#/Systems/SYS-SAP-SD",
    "category": "#/Categories/CAT-INTEGRATION",
    "protocol": "OData",
    "URL": "https://sap.example.com/odata/orders",
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Order",
      "dataRole": "transient"
     }
    ]
   },
   {
    "elementId": "IF-SD-PRICE",
    "name": "Preis-API",
    "description": "Kundenpreise und Verfügbarkeit pro Anfrage. Das Interface gehört zu einem Module.",
    "systemType": "Interface",
    "parent": "#/Systems/SYS-SAP-SD-PRICE",
    "category": "#/Categories/CAT-INTEGRATION",
    "protocol": "REST",
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Order.total",
      "dataRole": "transient"
     }
    ]
   },
   {
    "elementId": "IF-SD-ATP",
    "name": "Liefertermin-API",
    "description": "Synchrone Verfügbarkeitsprüfung.",
    "systemType": "Interface",
    "parent": "#/Systems/SYS-SAP-SD-ATP",
    "category": "#/Categories/CAT-INTEGRATION",
    "protocol": "REST"
   },
   {
    "elementId": "IF-PSP-PAY",
    "name": "Payment-API",
    "description": "Schnittstelle eines externen Anbieters.",
    "systemType": "Interface",
    "parent": "#/Systems/SYS-PSP",
    "category": "#/Categories/CAT-INTEGRATION",
    "protocol": "REST",
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Order.total",
      "dataRole": "transient"
     }
    ]
   },
   {
    "elementId": "SYS-PIM-DEV",
    "name": "PIM Dev",
    "description": "Entwicklungssystem. Erbt alles vom produktiven PIM ausser der Version.",
    "systemType": "Application",
    "environment": "dev",
    "variantOf": "#/Systems/SYS-PIM",
    "version": "7.1",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-JAVA-DEV"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/DS-PIM-DEV"
     }
    ]
   },
   {
    "elementId": "DS-PIM-DEV",
    "name": "PIM-Datenbank Dev",
    "description": "Eigene Datenbank auf demselben DBMS wie die produktive.",
    "systemType": "Datastore",
    "environment": "dev",
    "variantOf": "#/Systems/DS-PIM",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-PG"
     }
    ]
   },
   {
    "elementId": "PLT-JAVA-DEV",
    "name": "Java Application Server Dev",
    "description": "Eigene Instanz für die Entwicklung.",
    "systemType": "Platform",
    "environment": "dev",
    "variantOf": "#/Systems/PLT-JAVA",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-APP02"
     }
    ]
   },
   {
    "elementId": "HOST-APP02",
    "name": "app02",
    "description": "Erbt Betriebssystem, isVirtual und Standort von app01. Weniger Memory, eigene IP-Adresse.",
    "systemType": "Host",
    "environment": "dev",
    "variantOf": "#/Systems/HOST-APP01",
    "IPaddress": "10.10.4.12",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-ESX02"
     }
    ],
    "additionalProps": [
     {
      "memoryGB": 16
     }
    ]
   },
   {
    "elementId": "SYS-SHOP-FE-TEST",
    "name": "Shop-Frontend Test",
    "description": "Testsystem mit erweitertem Datenmodell (Order.labels). implements ersetzt die geerbte Liste vollständig, darum sind alle Einträge wiederholt.",
    "systemType": "Application",
    "environment": "test",
    "variantOf": "#/Systems/SYS-SHOP-FE",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/PLT-WEB-TEST"
     },
     {
      "relationType": "uses",
      "to": "#/Systems/SYS-IDP"
     }
    ],
    "implements": [
     {
      "data": "DataModelExtended-example.json#/DataObjects/Order",
      "dataRole": "copy",
      "authoritative": false
     },
     {
      "data": "DataModelExtended-example.json#/DataObjects/Customer",
      "dataRole": "copy",
      "authoritative": false
     },
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Customer.email",
      "dataRole": "origin",
      "authoritative": false
     },
     {
      "data": "DataModelExtended-example.json#/DataAttributes/Order.labels",
      "dataRole": "origin",
      "authoritative": false
     }
    ]
   },
   {
    "elementId": "PLT-WEB-TEST",
    "name": "Web-Server Test",
    "description": "Einzelner Web-Server statt Cluster.",
    "systemType": "Platform",
    "environment": "test",
    "variantOf": "#/Systems/PLT-WEB",
    "systemRelations": [
     {
      "relationType": "runsOn",
      "to": "#/Systems/HOST-WEB03"
     }
    ]
   },
   {
    "elementId": "HOST-WEB03",
    "name": "web03",
    "description": "Test-VM in der Public Cloud.",
    "systemType": "Host",
    "environment": "test",
    "variantOf": "#/Systems/HOST-WEB02",
    "IPaddress": "10.20.1.11"
   }
  ],
  "DataFlows": [
   {
    "elementId": "RELA0002",
    "name": "geleistete Stunden",
    "from": "#/Systems/SYST0009",
    "to": "#/Systems/SYST0010",
    "bidirectional": false,
    "dataelements": [
     "DataModelExtended-example.json#/DataObjects/Employee"
    ]
   },
   {
    "elementId": "RELA0003",
    "name": "Eingehende Datenflüsse",
    "description": "Gegenrichtung: Ausgehende Datenflüsse",
    "from": "#/Categories/CATG0003",
    "to": "#/Categories/CATG0002",
    "bidirectional": true
   },
   {
    "elementId": "DF-HR-ABACUS",
    "name": "Lohnrelevante Daten",
    "description": "Mitarbeiterstamm, Abwesenheiten und Stundensaldi für die Lohnabrechnung.",
    "from": "#/Systems/SYST0010",
    "to": "#/Systems/SYST0008",
    "bidirectional": false,
    "protocol": "REST",
    "dataelements": [
     "DataModelExtended-example.json#/DataObjects/Employee"
    ],
    "additionalProps": [
     {
      "frequenz": "monatlich"
     }
    ]
   },
   {
    "elementId": "DF-ABACUS-FI",
    "name": "Lohnbuchungen",
    "from": "#/Systems/SYST0008",
    "to": "#/Systems/SYS-SAP-FI",
    "bidirectional": false,
    "protocol": "SFTP",
    "additionalProps": [
     {
      "frequenz": "monatlich",
      "format": "CSV"
     }
    ]
   },
   {
    "elementId": "DF-MM-PIM",
    "name": "Artikel-Grunddaten",
    "description": "Artikelnummer, GTIN, Mengeneinheiten, Gewichte und Logistikdaten. SAP MM ist für diese Attribute führend.",
    "from": "#/Systems/SYS-SAP-MM",
    "to": "#/Systems/SYS-PIM",
    "bidirectional": false,
    "protocol": "IDoc",
    "tags": [
     "Master-Data"
    ],
    "sourceRefs": [
     {
      "derivationType": "defines",
      "sourceElement": "testsources.json#/Sources/GTIN-Check-Digit"
     }
    ],
    "additionalProps": [
     {
      "frequenz": "nahezu Echtzeit"
     }
    ]
   },
   {
    "elementId": "DF-SUPPLIER-PIM",
    "name": "Lieferanten-Artikeldaten",
    "from": "#/Systems/SYS-SUPPLIER",
    "to": "#/Systems/SYS-PIM-ENRICH",
    "bidirectional": false,
    "additionalProps": [
     {
      "format": "BMEcat 2005",
      "frequenz": "bei Upload"
     }
    ]
   },
   {
    "elementId": "DF-SUPPLIER-DAM",
    "name": "Lieferanten-Medien",
    "from": "#/Systems/SYS-SUPPLIER",
    "to": "#/Systems/SYS-DAM",
    "bidirectional": false
   },
   {
    "elementId": "DF-DAM-PIM",
    "name": "Medien-Verknüpfungen",
    "description": "PIM erhält Asset-IDs und Renditions; DAM erhält die Artikelzuordnung zurück.",
    "from": "#/Systems/SYS-DAM",
    "to": "#/Systems/SYS-PIM",
    "bidirectional": true
   },
   {
    "elementId": "DF-PIM-SEARCH",
    "name": "Produktkatalog für Suche",
    "from": "#/Systems/IF-PIM-PRODUCT",
    "to": "#/Systems/SYS-SHOP-SEARCH",
    "bidirectional": false,
    "additionalProps": [
     {
      "frequenz": "alle 15 Minuten",
      "format": "Delta-Export JSON"
     }
    ]
   },
   {
    "elementId": "DF-PIM-SHOP",
    "name": "Produktdetails",
    "description": "Texte, Merkmale und Medien-Links für die Produktdetailseite.",
    "from": "#/Systems/IF-PIM-PRODUCT",
    "to": "#/Systems/SYS-SHOP-FE",
    "bidirectional": false
   },
   {
    "elementId": "DF-PIM-GDSN",
    "name": "Artikelstammdaten GDSN",
    "from": "#/Systems/SYS-PIM-SYND",
    "to": "#/Systems/SYS-GDSN",
    "bidirectional": false,
    "protocol": "AS2",
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/GS1-GenSpecs"
     }
    ],
    "notes": [
     "Bestätigungsnachrichten (CIC) des Datenpools noch nicht modelliert."
    ]
   },
   {
    "elementId": "DF-PRICE-SHOP",
    "name": "Preise und Verfügbarkeit",
    "from": "#/Systems/IF-SD-PRICE",
    "to": "#/Systems/SYS-SHOP-FE",
    "bidirectional": false,
    "dataelements": [
     "DataModelExtended-example.json#/DataAttributes/Order.total"
    ],
    "additionalProps": [
     {
      "frequenz": "pro Anfrage"
     }
    ]
   },
   {
    "elementId": "DF-ATP-SHOP",
    "name": "Liefertermin-Anfrage",
    "from": "#/Systems/SYS-SHOP-CHECKOUT",
    "to": "#/Systems/IF-SD-ATP",
    "bidirectional": true
   },
   {
    "elementId": "DF-SHOP-SD",
    "name": "Bestellungen",
    "description": "Im Checkout abgeschlossene Bestellungen werden als Kundenauftrag angelegt.",
    "from": "#/Systems/SYS-SHOP-CHECKOUT",
    "to": "#/Systems/IF-SD-ORDER",
    "bidirectional": false,
    "transformations": [
     {
      "elementId": "TR-ORDER-SHIPTO",
      "name": "Lieferadresse übernehmen",
      "sourceElements": "DataModelExtended-example.json#/DataAttributes/Order.shipTo",
      "targetElements": "DataModelExtended-example.json#/DataAttributes/Order.shipTo",
      "is1to1": true
     },
     {
      "elementId": "TR-ORDER-STATUS",
      "name": "Status setzen",
      "sourceElements": [
       "DataModelExtended-example.json#/DataAttributes/Order.status"
      ],
      "targetElements": [
       "DataModelExtended-example.json#/DataAttributes/Order.status"
      ],
      "is1to1": false,
      "rule": "Shop-Status 'abgeschlossen' wird als OPEN angelegt, alle anderen werden nicht übertragen."
     }
    ],
    "tags": [
     "kritisch"
    ]
   },
   {
    "elementId": "DF-SD-SHOP",
    "name": "Auftragsstatus",
    "description": "Lieferung, Faktura und Sendungsverfolgung für das Kundenkonto.",
    "from": "#/Systems/IF-SD-ORDER",
    "to": "#/Systems/SYS-SHOP-FE",
    "bidirectional": false,
    "dataelements": [
     "DataModelExtended-example.json#/DataAttributes/Order.status"
    ]
   },
   {
    "elementId": "DF-SHOP-PSP",
    "name": "Zahlungen",
    "description": "Autorisierung und Rückmeldung (Callback) von Zahlungen.",
    "from": "#/Systems/SYS-SHOP-CHECKOUT",
    "to": "#/Systems/IF-PSP-PAY",
    "bidirectional": true,
    "dataelements": [
     "DataModelExtended-example.json#/DataAttributes/Order.total"
    ],
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/ISO-4217"
     }
    ]
   },
   {
    "elementId": "DF-CRM-SD",
    "name": "Kundenstamm",
    "description": "Neukunden aus dem CRM werden in SAP angelegt; Debitorennummer und Kreditlimit fliessen zurück.",
    "from": "#/Systems/SYS-CRM",
    "to": "#/Systems/SYS-SAP-SD",
    "bidirectional": true,
    "protocol": "REST",
    "transformations": [
     {
      "elementId": "TR-CUST-EMAIL",
      "name": "E-Mail übernehmen",
      "sourceElements": "DataModelExtended-example.json#/DataAttributes/Customer.email",
      "targetElements": "DataModelExtended-example.json#/DataAttributes/Customer.email",
      "is1to1": true
     },
     {
      "elementId": "TR-CUST-ADDR",
      "name": "Adressen zusammenführen",
      "sourceElements": [
       "DataModelExtended-example.json#/DataAttributes/Customer.addresses",
       "DataModelExtended-example.json#/DataAttributes/Customer.location"
      ],
      "targetElements": "DataModelExtended-example.json#/DataAttributes/Customer.addresses",
      "is1to1": false,
      "rule": "Dubletten über die Koordinaten (location) erkennen und nur einmal übernehmen."
     }
    ],
    "bwdtransformations": [
     {
      "elementId": "TR-CUST-ID",
      "name": "Debitorennummer zurückmelden",
      "sourceElements": "DataModelExtended-example.json#/DataAttributes/Party.id",
      "targetElements": "DataModelExtended-example.json#/DataAttributes/Party.id",
      "is1to1": true
     }
    ],
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/ISO-3166-1"
     }
    ]
   },
   {
    "elementId": "DF-EDI-MM",
    "name": "Einkaufsbelege EDI",
    "description": "Bestellungen (ORDERS) an Lieferanten; Lieferavis (DESADV) und Rechnungen (INVOIC) zurück.",
    "from": "#/Systems/SYS-SAP-MM",
    "to": "#/Systems/SYS-EDI",
    "bidirectional": true,
    "protocol": "IDoc"
   },
   {
    "elementId": "DF-SD-ZOLL",
    "name": "Zollanmeldung Export",
    "from": "#/Systems/SYS-SAP-SD",
    "to": "#/Systems/SYS-ZOLL",
    "bidirectional": false,
    "sourceRefs": [
     {
      "derivationType": "restricts",
      "sourceElement": "testsources.json#/Sources/CH-ZG"
     }
    ]
   },
   {
    "elementId": "DF-SD-FI",
    "name": "Debitorenbuchungen",
    "from": "#/Systems/SYS-SAP-SD",
    "to": "#/Systems/SYS-SAP-FI",
    "bidirectional": false
   },
   {
    "elementId": "DF-BIZ-DWH",
    "name": "Bewegungs- und Stammdaten",
    "description": "Nächtliche Extraktion aus allen Geschäftsapplikationen (Datenfluss auf Kategorie-Ebene).",
    "from": "#/Categories/CAT-BIZ",
    "to": "#/Systems/SYS-DWH",
    "bidirectional": false,
    "protocol": "JDBC",
    "dataelements": [
     "DataModelExtended-example.json#/DataObjects/Order",
     "DataModelExtended-example.json#/DataObjects/Customer",
     "DataModelExtended-example.json#/DataObjects/Party",
     "DataModelExtended-example.json#/DataObjects/Employee"
    ],
    "additionalProps": [
     {
      "frequenz": "täglich 02:00",
      "verfahren": "ELT"
     }
    ]
   },
   {
    "elementId": "DF-DWH-BI",
    "name": "Kennzahlen",
    "from": "#/Systems/SYS-DWH",
    "to": "#/Systems/SYS-BI",
    "bidirectional": false,
    "protocol": "JDBC",
    "dataelements": [
     "DataModelExtended-example.json#/DataObjects/Order"
    ]
   }
  ],
  "Diagrams": [
   {
    "elementId": "DIA-PRODUCT",
    "name": "Produktdaten zum Shop",
    "description": "Ausschnitt: ein Interface des PIM mit zwei Konsumenten.",
    "diagramType": "System landscape model",
    "scope": "selection",
    "nodeTypeDefault": "rounded rectangle",
    "nodes": [
     {
      "elementRef": "#/Systems/SYS-PIM",
      "position": {
       "x": 40,
       "y": 120
      },
      "nodeType": "rounded rectangle",
      "size": {
       "w": 180,
       "h": 60
      }
     },
     {
      "elementRef": "#/Systems/IF-PIM-PRODUCT",
      "position": {
       "x": 300,
       "y": 120
      },
      "nodeType": "hexagon",
      "size": {
       "w": 180,
       "h": 60
      }
     },
     {
      "elementRef": "#/Systems/SYS-SHOP-FE",
      "position": {
       "x": 560,
       "y": 40
      },
      "nodeType": "rounded rectangle",
      "size": {
       "w": 180,
       "h": 60
      }
     },
     {
      "elementRef": "#/Systems/SYS-SHOP-SEARCH",
      "position": {
       "x": 560,
       "y": 200
      },
      "nodeType": "rounded rectangle",
      "size": {
       "w": 180,
       "h": 60
      }
     },
     {
      "elementRef": "#/Systems/DS-PIM",
      "position": {
       "x": 40,
       "y": 280
      },
      "nodeType": "cylinder",
      "size": {
       "w": 180,
       "h": 60
      }
     }
    ],
    "edges": [
     {
      "elementRef": "#/DataFlows/DF-PIM-SHOP",
      "startPoint": {
       "anchor": {
        "side": "E",
        "pos": 50
       },
       "lineEndType": "none",
       "lineType": "solid"
      },
      "endPoint": {
       "anchor": {
        "side": "W",
        "pos": 50
       },
       "lineEndType": "filled triangle arrow"
      }
     },
     {
      "elementRef": "#/DataFlows/DF-PIM-SEARCH",
      "startPoint": {
       "anchor": {
        "side": "E",
        "pos": 50
       },
       "lineEndType": "none",
       "lineType": "solid"
      },
      "endPoint": {
       "anchor": {
        "side": "W",
        "pos": 50
       },
       "lineEndType": "filled triangle arrow"
      }
     }
    ]
   }
  ]
 }
};
