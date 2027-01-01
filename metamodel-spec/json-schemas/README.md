# json-schema definitions

Defining all elemente of the metamodel.

# Content

## Models
InformationModel-schema.json

In development, not part of every release: DataModel-schema.json, SystemLandscape-schema.json, Mappings-schema.json

## Meta Information
GeneralStructures-schema.json
Domain-schema.json
Organisation-schema.json
Diagram-schema.json
Category-schema.json
Sources-schema.json

## Categories and categoryType
Every category has a mandatory `categoryType` (`Entity`, `Domain`, `DataObject`, `Source`, `Organisation`, `System`).
It states which type of element the category may contain:

Category types DataObject and System  are for future usage. Data- and Systenmodel are not yet part of the release.

| categoryType | referenced by |
|---|---|
| Entity | `Entities[].category` (InformationModel) |
| Domain | `Domains[].category` (InformationModel, DataModel) |
| DataObject | `DataObjects[].category` (DataModel) |
| Source | `Sources[].category` (SourceModel) |
| Organisation | `Organisations[].category` (SourceModel) |
| System | `Systems[].category`, `DataFlows[].from/to` (SystemModel) |

A subcategory (`parent`) has the same `categoryType` as its parent. Category names are unique per
`categoryType` and `parent`. Both rules are checked by `validation/validate_semantics.py` (rules 6 and 10).
